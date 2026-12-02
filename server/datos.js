// Lectura de lo que viene del ERP (archivos que renueva WMS/datos/actualizar.py cada 30 min) y del plano guardado.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { db } from './db.js'
import { especiales, ubicacionesValidas } from '../web/src/bodega/reglas.js'
import { nombreLibre, nombreBU } from '../web/src/claves.js'
export { nombreBU }

const AQUI = path.dirname(fileURLToPath(import.meta.url))
const REALES = process.env.WMS_REALES || path.join(AQUI, '..', 'web', 'public', 'reales')
const cache = new Map()

function leer(nombre) {
  const f = path.join(REALES, `${nombre}.json`)
  let m
  try { m = fs.statSync(f).mtimeMs } catch { return null }
  const c = cache.get(nombre)
  if (c?.m === m) return c.d
  try {
    const d = JSON.parse(fs.readFileSync(f, 'utf8'))
    cache.set(nombre, { m, d })
    return d
  } catch { return c?.d ?? null } // archivo a medio escribir: se queda lo anterior
}

export const sucursales = () => (leer('indice') || []).map(({ clave, nombre }) => ({ clave, nombre }))
export const esSucursal = (c) => /^[A-Z0-9]{2,6}$/.test(c || '') && sucursales().some((s) => s.clave === c)
export const datosDe = (c) => (esSucursal(c) ? leer(c) : null)
// Igual que la plataforma (screens/Documentos.jsx nombreLugar): clave de sucursal a su nombre; si no, texto libre del ERP
export const lugar = (t) => sucursales().find((s) => s.clave.toLowerCase() === String(t).toLowerCase())?.nombre || nombreLibre(t)


// ---- Ubicaciones del plano (reglas compartidas con la plataforma: web/src/bodega/reglas.js) ----
const _ubic = new Map()
export function ubicaciones(sucursal) {
  const r = db.prepare('SELECT plano, actualizado FROM layout WHERE sucursal = ?').get(sucursal)
  if (!r) return { plano: null, lista: [], porCodigo: new Map(), esp: especiales(null, sucursal) }
  const c = _ubic.get(sucursal)
  if (c?.txt === r.plano) return c
  const plano = JSON.parse(r.plano), lista = ubicacionesValidas(plano, sucursal)
  const v = { txt: r.plano, plano, lista, porCodigo: new Map(lista.map((u) => [u.codigo, u])), esp: especiales(plano, sucursal) }
  _ubic.set(sucursal, v)
  return v
}

// ---- Búsqueda de artículos por código escaneado, clave, MSPN o medida ----
export const normal = (s) => String(s || '').toUpperCase().replace(/[\s\-_.]/g, '')
const soloDigitos = (s) => String(s || '').replace(/\D/g, '')

export function buscarArticulos(d, q) {
  const n = normal(q)
  if (!n) return []
  const vinculado = db.prepare('SELECT clave FROM articulo_codigo WHERE codigo = ?').get(n)?.clave
  const dig = soloDigitos(q), txt = String(q).toUpperCase().trim()
  const res = []
  for (const a of Object.values(d.articulos)) {
    const clave = normal(a.clave), mspn = normal(a.mspn)
    let p = 0
    if (a.clave === vinculado || clave === n || (mspn && mspn === n)) p = 4
    else if (mspn.length >= 5 && (n.includes(mspn) || (n.length >= 5 && mspn.includes(n)))) p = 3
    else if (dig.length >= 6 && soloDigitos(a.medida) === dig) p = 2
    else if (txt.length >= 3 && (String(a.desc || '').toUpperCase().includes(txt) || clave.includes(n))) p = 1
    if (p) res.push({ a, p })
  }
  const erp = new Map(d.existencias.map((e) => [e.clave, e]))
  return res.sort((x, y) => y.p - x.p || (erp.get(y.a.clave)?.erp || 0) - (erp.get(x.a.clave)?.erp || 0)).slice(0, 20).map((x) => x.a)
}

// Código escaneado a artículo: vinculado, clave, MSPN o el código contiene el MSPN. Nunca por descripción.
export function resolverCodigo(d, codigo) {
  const n = normal(codigo)
  if (!n) return []
  const vinculado = db.prepare('SELECT clave FROM articulo_codigo WHERE codigo = ?').get(n)?.clave
  if (vinculado && d.articulos[vinculado]) return [d.articulos[vinculado]]
  const exactos = [], contiene = []
  for (const a of Object.values(d.articulos)) {
    const clave = normal(a.clave), mspn = normal(a.mspn)
    if (clave === n || (mspn && mspn === n)) exactos.push(a)
    else if (mspn.length >= 5 && n.includes(mspn)) contiene.push(a)
  }
  return exactos.length ? exactos : contiene
}
