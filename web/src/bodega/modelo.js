// Modelo del "área de trabajo" de una bodega: dimensiones + elementos colocados en metros.
// Las ubicaciones se generan solas: zona-piso-sección para zonas de apilado, rack-nivel-bahía para racks.
import { useSyncExternalStore } from 'react'
import { ARTICULOS, EXISTENCIAS, SUCURSAL, MODO_DATOS } from '../data'
import { nombreBU } from '../claves'
import { USOS_ZONA, guarda, FAMILIAS, acepta, geometria, capacidadSeccion, caja, CAP_RACK, RACK_TIPO, sugerirLugar } from './reglas'
export { USOS_ZONA, guarda, FAMILIAS, acepta, geometria, capacidadSeccion, caja } // reglas compartidas con wms-api

export const TIPOS = {
  zona: { txt: 'Zona', w: 8, h: 6 },
  tapanco: { txt: 'Tapanco', w: 8, h: 6 },
  pasillo: { txt: 'Pasillo', w: 12, h: 3 },
  rack: { txt: 'Rack', w: 6, h: 1.2 },
  anden: { txt: 'Andén', w: 4, h: 3 },
  muro: { txt: 'Muro', w: 6, h: 0.3 },
  columna: { txt: 'Columna', w: 0.5, h: 0.5 },
}


export const ALMACENAJE = { llanta: 'Llanta auto/camioneta', camion: 'Llanta camión (tarima)', bateria: 'Baterías', refaccion: 'Refacciones' }

let n = 0
const id = () => `e${Date.now().toString(36)}${(n++).toString(36)}`
export const nuevoId = id

export function nuevaZona(extra = {}) {
  return { id: id(), tipo: 'zona', uso: 'almacenaje', nombre: 'Zona nueva', codigo: 'A', pisos: 1, filas: 2, cols: 3, capSeccion: 40, altoPiso: 2.6, altoPila: 2, escalera: 'der', guardaMedidas: { tipo: 'cualquiera', valores: [] }, rot: 0, ...extra }
}
const rack = (pasillo, num, x, y, extra = {}) => ({
  id: id(), tipo: 'rack', x, y, w: 6, h: 1.2, rot: 0, pasillo, numero: num, niveles: 4, bahias: 3, altoNivel: 0.9, almacenaje: 'llanta', ...extra,
})

// Bodega nueva: lienzo vacío; el admin captura medidas y dibuja todo
export const bodegaVacia = () => ({ clave: SUCURSAL.clave, nombre: SUCURSAL.nombre, ancho: 40, largo: 25, nueva: true, elementos: [] })

// Ejemplo de BCE para pruebas: zonas de apilado con pisos, pasillos y algunos racks
export function bodegaEjemplo() {
  const els = [
    nuevaZona({ uso: 'recepcion', nombre: 'Recepción', codigo: 'REC', x: 1, y: 1, w: 11, h: 6 }),
    nuevaZona({ uso: 'embarque', nombre: 'Embarque', codigo: 'EMB', x: 32, y: 1, w: 12, h: 6 }),
    nuevaZona({ uso: 'oficina', nombre: 'Oficina', codigo: 'OF', x: 15, y: 1, w: 8, h: 4 }),
    nuevaZona({ nombre: 'Camión', codigo: 'A', x: 1, y: 11, w: 14, h: 10, pisos: 2, filas: 3, cols: 4, escalera: 'abajo', guardaMedidas: { tipo: 'familia', valores: ['camion'] } }),
    nuevaZona({ nombre: 'Auto rin 13 a 16', codigo: 'B', x: 18, y: 11, w: 10, h: 10, pisos: 1, filas: 3, cols: 3, guardaMedidas: { tipo: 'rin', valores: [13, 14, 15, 16] } }),
    nuevaZona({ uso: 'baterias', nombre: 'Baterías', codigo: 'BAT', x: 38, y: 21, w: 6, h: 8, filas: 2, cols: 2, capSeccion: 30, altoPiso: 1.5 }),
    nuevaZona({ uso: 'cuarentena', nombre: 'Garantías', codigo: 'GAR', x: 1, y: 24, w: 8, h: 5, filas: 1, cols: 2 }),
    nuevaZona({ nombre: 'Desborde', codigo: 'DES', x: 10, y: 24, w: 8, h: 5, filas: 1, cols: 3 }),
    { id: id(), tipo: 'pasillo', nombre: 'Principal', x: 1, y: 7.6, w: 43, h: 3, rot: 0 },
    { id: id(), tipo: 'pasillo', nombre: '1', x: 15.2, y: 11, w: 2.6, h: 10, rot: 0 },
    { id: id(), tipo: 'pasillo', nombre: '2', x: 28.4, y: 11, w: 2.6, h: 13, rot: 0 },
    { id: id(), tipo: 'anden', nombre: 'Andén 1', x: 2, y: -0.5, w: 4, h: 2, rot: 0 },
    { id: id(), tipo: 'anden', nombre: 'Andén 2', x: 7, y: -0.5, w: 4, h: 2, rot: 0 },
    { id: id(), tipo: 'anden', nombre: 'Andén 3', x: 33, y: -0.5, w: 4, h: 2, rot: 0 },
    { id: id(), tipo: 'anden', nombre: 'Andén 4', x: 38.5, y: -0.5, w: 4, h: 2, rot: 0 },
  ]
  for (let i = 0; i < 2; i++) els.push(rack('2', i + 1, 31.4, 11.5 + i * 6.2, { rot: 90, niveles: 2, bahias: 2, almacenaje: 'camion', altoNivel: 1.4, h: 1.6 }))
  for (const [x, y] of [[16.3, 6.8], [29.4, 6.8], [16.3, 21.5], [29.4, 24.5]]) els.push({ id: id(), tipo: 'columna', x, y, w: 0.5, h: 0.5, rot: 0 })
  return { clave: SUCURSAL.clave, nombre: SUCURSAL.nombre, ancho: 45, largo: 30, nueva: false, elementos: els }
}

export const codigoRack = (r, clave = SUCURSAL.clave) => `${clave}-${r.pasillo}-${String(r.numero).padStart(2, '0')}`
// Ubicación alfanumérica: zona (letra), tapanco si aplica y lote. BCE-A-L01 = zona A, lote 1; BCE-A-T1-L05 = zona A, tapanco 1, lote 5
export const codigoZona = (z, piso, sec, clave = SUCURSAL.clave) => `${clave}-${z.codigo}${piso > 1 ? `-T${piso - 1}` : ''}-L${String(sec).padStart(2, '0')}`
export const letraZona = (n) => (n < 26 ? String.fromCharCode(65 + n) : letraZona(Math.floor(n / 26) - 1) + String.fromCharCode(65 + (n % 26))) // 0 = A, 25 = Z, 26 = AA
export const nombreLote = (cod) => { const m = /-([A-Z0-9]+)(?:-T(\d+))?-L(\d+)$/.exec(cod || ''); return m ? `Zona ${m[1]}${m[2] ? `, tapanco ${m[2]}` : ''}, lote ${+m[3]}` : cod }
export const ubicacionesDe = (e) => (e.tipo === 'rack' ? e.niveles * e.bahias : guarda(e) ? e.pisos * e.filas * e.cols : 0)

// El plano se guarda en el navegador y en wms-api (las Zebra validan ahí las ubicaciones; docs/09).
// shortcut: si este navegador tiene plano, manda el suyo; si no, toma el del servidor. Dos navegadores editando a la vez: gana el último.
const LLAVE = `wms.bodega.v2.${SUCURSAL.clave}` // un diseño por bodega o sucursal
const API_LAYOUT = `${import.meta.env.BASE_URL}api/layout/${SUCURSAL.clave}`
let enviando
const subirPlano = (p) => {
  clearTimeout(enviando)
  enviando = setTimeout(() => fetch(API_LAYOUT, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ plano: p }) }).catch(() => {}), 800)
}
let estado = await (async () => {
  try {
    const s = JSON.parse(localStorage.getItem(LLAVE) || (SUCURSAL.clave === 'BCE' ? localStorage.getItem('wms.bodega.v2') : null))
    if (s?.elementos) { subirPlano(s); return s }
  } catch { /* sin almacenamiento */ }
  const srv = await fetch(API_LAYOUT, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null)
  return srv?.plano?.elementos ? srv.plano : bodegaVacia()
})()
const subs = new Set()
// Historial de deshacer/rehacer: se guarda junto al plano para que sobreviva a recargar o cerrar la página.
// shortcut: en el navegador (máximo 40 pasos, se recorta si falta espacio); en el servidor pasa a wms_layout_historial
const LLAVE_H = `${LLAVE}.historial`, MAX_PASOS = 40
const { antes, despues } = (() => {
  try { const h = JSON.parse(localStorage.getItem(LLAVE_H)); if (Array.isArray(h?.antes)) return { antes: h.antes, despues: h.despues || [] } } catch { /* sin historial */ }
  return { antes: [], despues: [] }
})()
let ultimoCambio = 0
function guardarHistorial() {
  for (let intento = 0; intento < 4; intento++) {
    try { localStorage.setItem(LLAVE_H, JSON.stringify({ antes, despues })); return } catch {
      if (!antes.length && !despues.length) return
      antes.splice(0, Math.ceil(antes.length / 2)); despues.splice(0, Math.ceil(despues.length / 2)) // sin espacio: se quedan los pasos más recientes
    }
  }
}
function guardar(nuevo) {
  estado = { ...nuevo, guardado: Date.now() }
  try { localStorage.setItem(LLAVE, JSON.stringify(estado)) } catch { /* sin almacenamiento */ }
  subirPlano(estado)
  guardarHistorial()
  subs.forEach((s) => s())
}
// Cada cambio se guarda solo (no hay que publicar). Los cambios a menos de 0.6 s del anterior (un arrastre) se juntan en uno.
export function setBodega(f) {
  const nuevo = typeof f === 'function' ? f(estado) : f
  const ahora = Date.now()
  if (ahora - ultimoCambio > 600 || !antes.length) { antes.push(estado); if (antes.length > MAX_PASOS) antes.shift() }
  ultimoCambio = ahora
  despues.length = 0
  guardar(nuevo)
}
export function deshacer() { if (antes.length) { despues.push(estado); ultimoCambio = 0; guardar(antes.pop()) } }
export function rehacer() { if (despues.length) { antes.push(estado); ultimoCambio = 0; guardar(despues.pop()) } }
export const puedeDeshacer = () => antes.length > 0
export const puedeRehacer = () => despues.length > 0
export const useBodega = () => useSyncExternalStore((s) => (subs.add(s), () => subs.delete(s)), () => estado)

// ---- Acomodo por medida (docs/06) ----
// Qué guarda una zona: cualquier medida (desborde), ciertos rines, medidas exactas o una familia.
export function textoGuarda(z) {
  const g = z.guardaMedidas
  if (!g || g.tipo === 'cualquiera' || !g.valores.length) return 'Cualquier medida'
  if (g.tipo === 'rin') return `Rin ${g.valores.join(', ')}`
  if (g.tipo === 'familia') return g.valores.map((f) => FAMILIAS[f]?.txt).join(', ')
  return g.valores.join(', ')
}

export const capacidadZona = (z, m) => capacidadSeccion(z, m) * z.filas * z.cols * z.pisos

// Existencia real (ERP) agrupada por medida
let _porMedida
export function existenciaPorMedida() {
  if (_porMedida) return _porMedida
  const g = {}
  for (const { clave, erp } of EXISTENCIAS) {
    const a = ARTICULOS[clave]
    if (!a || a.tipo === 'Otro' || !a.medida) continue
    const x = (g[a.medida] ||= { medida: a.medida, rin: a.rin, art: a, pzas: 0 })
    x.pzas += erp
  }
  return (_porMedida = Object.values(g).sort((a, b) => b.pzas - a.pzas))
}

// Cobertura: para cada medida en existencia, cuánto espacio le asigna el diseño y en qué zonas
export function cobertura(b) {
  const zonas = b.elementos.filter(guarda)
  return existenciaPorMedida().map((m) => {
    const propias = zonas.filter((z) => acepta(z, m.art) > 0), libres = zonas.filter((z) => acepta(z, m.art) === 0)
    return { ...m, zonas: propias.map((z) => z.codigo), desborde: libres.map((z) => z.codigo),
             capacidad: propias.reduce((s, z) => s + capacidadZona(z, m.medida), 0) }
  })
}

// Contenido por ubicación: solo con los datos de ejemplo se simula (determinista por código). En Fase 2 viene de wms_existencia.
const hash = (s) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7)
const POR_TIPO = {
  llanta: Object.values(ARTICULOS).filter((a) => a.tipo === 'Llanta'),
  camion: Object.values(ARTICULOS).filter((a) => a.tipo === 'Camión'),
  bateria: Object.values(ARTICULOS).filter((a) => a.tipo === 'Batería'),
}
// Con datos reales aún no hay levantamiento con los Zebra: cada ubicación muestra un acomodo PROPUESTO hecho con la
// existencia real de la sucursal (artículo y piezas reales; el lugar es el que sugiere el sistema; sin DOT).
// Mismas reglas que sugerirUbicacion: zona de su medida, rin o familia, luego racks de su tipo, al final desborde.
// Lo que escanearon las Zebra (real) por código de ubicación; manda sobre la propuesta.
const juntar = (cod, cap, dentro, extra) => {
  const medidas = new Set(dentro.map((x) => x.art.medida)), cant = dentro.reduce((s, x) => s + x.cant, 0)
  const art = dentro.length > 1 ? { ...dentro[0].art, desc: medidas.size === 1 ? `${dentro[0].art.medida}, ${dentro.length} artículos` : `${dentro.length} artículos` } : dentro[0].art
  return { cod, cap: Math.max(cap || 0, cant), cant, art, arts: dentro, dot: null, ...extra }
}
let _real
function real() {
  if (_real) return _real
  const porUbic = new Map()
  for (const e of EXISTENCIAS) for (const u of e.ubicaciones || []) if (u.cant > 0 && ARTICULOS[e.clave]) {
    if (!porUbic.has(u.ubic)) porUbic.set(u.ubic, [])
    porUbic.get(u.ubic).push({ art: ARTICULOS[e.clave], cant: u.cant })
  }
  return (_real = porUbic)
}
const acomodadasDe = (clave) => (EXISTENCIAS.find((e) => e.clave === clave)?.ubicaciones || []).reduce((s, u) => s + u.cant, 0)

const _propuesta = new WeakMap()
function propuesta(b) {
  if (_propuesta.has(b)) return _propuesta.get(b)
  const m = new Map(), sig = new Map() // elemento -> siguiente ubicación libre (se llenan en orden, una medida por ubicación)
  const ocupada = real()
  const zonas = b.elementos.filter(guarda), racks = b.elementos.filter((e) => e.tipo === 'rack' && CAP_RACK[e.almacenaje])
  const grupos = new Map()
  for (const e of EXISTENCIAS) {
    const a = ARTICULOS[e.clave]
    const falta = (e.erp || 0) - acomodadasDe(e.clave) // lo ya escaneado en una ubicación no se vuelve a proponer
    if (!(falta > 0) || !a || a.tipo === 'Otro') continue
    const k = `${a.tipo}|${a.medida || a.clave}`
    if (!grupos.has(k)) grupos.set(k, { a, n: 0, arts: [] })
    const g = grupos.get(k); g.n += falta; g.arts.push({ art: a, cant: falta })
  }
  const lista = [...grupos.values()].sort((x, y) => x.a.tipo.localeCompare(y.a.tipo) || (x.a.rin || 0) - (y.a.rin || 0) || String(x.a.medida).localeCompare(String(y.a.medida)))
  for (let { a, n, arts } of lista) {
    arts.sort((x, y) => y.cant - x.cant)
    let ia = 0, resto = arts[0].cant // artículo de la medida que se está acomodando y lo que le falta
    const tomar = (cap) => { // reparte la capacidad de una ubicación entre los artículos de la medida, en orden
      const dentro = []
      while (cap > 0 && ia < arts.length) { const c = Math.min(cap, resto); dentro.push({ art: arts[ia].art, cant: c }); cap -= c; resto -= c; if (!resto && ++ia < arts.length) resto = arts[ia].cant }
      return dentro
    }
    const cand = [
      ...zonas.filter((z) => acepta(z, a) > 0).sort((x, y) => acepta(y, a) - acepta(x, a)),
      ...racks.filter((r) => RACK_TIPO[r.almacenaje] === a.tipo),
      ...zonas.filter((z) => acepta(z, a) === 0),
    ]
    for (const e of cand) {
      const rack = e.tipo === 'rack', total = rack ? e.niveles * e.bahias : e.pisos * e.filas * e.cols
      const cap = rack ? CAP_RACK[e.almacenaje] : a.medida ? capacidadSeccion(e, a.medida) : e.capSeccion
      if (!cap) continue
      for (let i = sig.get(e) || 0; n > 0 && i < total; i++) {
        const cod = rack ? `${codigoRack(e)}-${Math.floor(i / e.bahias) + 1}-${(i % e.bahias) + 1}` : codigoZona(e, Math.floor(i / (e.filas * e.cols)) + 1, (i % (e.filas * e.cols)) + 1)
        sig.set(e, i + 1)
        if (ocupada.has(cod)) continue // ahí ya hay llantas escaneadas
        const cant = Math.min(n, cap)
        m.set(cod, juntar(cod, cap, tomar(cant), { propuesto: true }))
        n -= cant
      }
      if (n <= 0) break
    }
  }
  _propuesta.set(b, m)
  return m
}

function simular(cod, cap, clase, lista = POR_TIPO[clase] || POR_TIPO.llanta, capDe) {
  if (MODO_DATOS === 'reales') { const r = real().get(cod); return r ? juntar(cod, cap, r) : propuesta(estado).get(cod) || { cod, cap, cant: 0 } }
  const h = hash(cod)
  if (!lista.length || h % 7 === 0) return { cod, cap, cant: 0 }
  const art = lista[h % lista.length]
  if (capDe) cap = capDe(art) || cap
  const cant = Math.min(cap, 2 + (h % Math.max(1, cap - 1)))
  const sem = String(1 + (h % 52)).padStart(2, '0'), anio = 22 + (h % 4)
  return { cod, cap, cant, art, dot: art.tipo === 'Batería' ? null : `${sem}${anio}` }
}
export function contenido(r, nivel, bahia) {
  return simular(`${codigoRack(r)}-${nivel}-${bahia}`, r.almacenaje === 'camion' ? 6 : r.almacenaje === 'bateria' ? 10 : 16, r.almacenaje)
}
// Lo simulado en una zona respeta las medidas que tiene asignadas y su capacidad real por medida
const _listas = new Map()
function listaZona(z) {
  const k = z.uso + JSON.stringify(z.guardaMedidas)
  if (!_listas.has(k)) _listas.set(k, Object.values(ARTICULOS).filter((a) => a.tipo !== 'Otro' && acepta(z, a) >= 0))
  return _listas.get(k)
}
export function contenidoZona(z, piso, sec) {
  return simular(codigoZona(z, piso, sec), z.capSeccion, null, listaZona(z), (a) => capacidadSeccion(z, a.medida))
}

// Sugerencia de acomodo (docs/06 sección 3): zona más específica para la medida y, dentro, la sección
// con el mismo artículo; si no, la de la misma medida; si no, la más libre.
export function sugerirUbicacion(b, a, crossdock) {
  if (crossdock) {
    const e = b.elementos.find((z) => z.tipo === 'zona' && z.uso === 'embarque')
    return { cod: e ? `${SUCURSAL.clave}-${e.codigo}` : 'Embarque', motivo: `Cross-dock: va a embarque para ${nombreBU(crossdock)}` }
  }
  if (!b.elementos.some(guarda)) return { cod: null, motivo: 'Diseña el área de trabajo' }
  // Misma regla y misma ocupación (lo escaneado por las Zebra) que usa wms-api: la pantalla y la Zebra dicen el mismo lugar
  const existencia = EXISTENCIAS.flatMap((e) => (e.ubicaciones || []).map((u) => ({ ubicacion: u.ubic, clave: e.clave, cantidad: u.cant })))
  const d = sugerirLugar(b, SUCURSAL.clave, existencia, ARTICULOS, a)
  if (!d) return { cod: null, motivo: `Sin espacio para ${a.medida || a.desc}: revisa el desborde` }
  return { cod: d.codigo, motivo: `${d.e.nombre || d.zona} (${d.motivo}); caben ${d.libre} más` }
}

export function ocupacionRack(r) {
  let c = 0, cap = 0
  for (let nv = 1; nv <= r.niveles; nv++) for (let b = 1; b <= r.bahias; b++) { const x = contenido(r, nv, b); c += x.cant; cap += x.cap }
  return cap ? c / cap : 0
}
export function ocupacionZona(z, soloPiso) {
  let c = 0, cap = 0
  for (let p = 1; p <= z.pisos; p++) if (!soloPiso || p === soloPiso) for (let s = 1; s <= z.filas * z.cols; s++) { const x = contenidoZona(z, p, s); c += x.cant; cap += x.cap }
  return cap ? c / cap : 0
}
// Totales de una zona (piezas, capacidad y medidas distintas), para las tarjetas del explorador
export function resumenZona(z) {
  let cant = 0, cap = 0; const medidas = new Set()
  for (let p = 1; p <= z.pisos; p++) for (let s = 1; s <= z.filas * z.cols; s++) { const k = contenidoZona(z, p, s); cant += k.cant; cap += k.cap; if (k.cant && k.art?.medida) medidas.add(k.art.medida) }
  return { cant, cap, medidas: medidas.size }
}
export const ocupacion = (e) => (e.tipo === 'rack' ? ocupacionRack(e) : guarda(e) ? ocupacionZona(e) : 0)

const cruza = (a, b) => a.x < b.x + b.w - 0.01 && b.x < a.x + a.w - 0.01 && a.y < b.y + b.h - 0.01 && b.y < a.y + a.h - 0.01
// Escaleras de los tapancos: un tramo por tapanco, por fuera de la zona y pegado al lado elegido.
// Cada tramo sube hasta la losa del siguiente piso; huella 28 cm y peralte de 18 cm como máximo.
export const ANCHO_ESCALERA = 1.1
export function escaleraDe(z) {
  if (!guarda(z) || z.pisos < 2) return []
  const c = caja(z), lado = z.escalera || 'der', vert = lado === 'der' || lado === 'izq'
  const L = +Math.min(Math.ceil(z.altoPiso / 0.18) * 0.28, vert ? c.h : c.w).toFixed(2)
  return Array.from({ length: z.pisos - 1 }, (_, k) => {
    const a = ANCHO_ESCALERA
    if (lado === 'der') return { x: c.x + c.w + k * a, y: c.y, w: a, h: L, vert, piso: k + 1 }
    if (lado === 'izq') return { x: c.x - (k + 1) * a, y: c.y, w: a, h: L, vert, piso: k + 1 }
    if (lado === 'abajo') return { x: c.x, y: c.y + c.h + k * a, w: L, h: a, vert, piso: k + 1 }
    return { x: c.x, y: c.y - (k + 1) * a, w: L, h: a, vert, piso: k + 1 }
  })
}

export const nombreDe = (e) => (e.tipo === 'rack' ? codigoRack(e) : e.tipo === 'pasillo' ? `Pasillo ${e.nombre}` : e.nombre || TIPOS[e.tipo].txt)

// Reglas de diseño: fuera de muros, traslapes, pasillos obstruidos y llanta junto a baterías (ozono)
export function validar(b) {
  const avisos = {}
  const add = (id, txt) => (avisos[id] ||= []).push(txt)
  for (const e of b.elementos) {
    const c = caja(e)
    if (e.tipo !== 'anden' && (c.x < -0.01 || c.y < -0.01 || c.x + c.w > b.ancho + 0.01 || c.y + c.h > b.largo + 0.01)) add(e.id, 'Queda fuera de los muros de la bodega')
  }
  const solidos = b.elementos.filter((e) => e.tipo === 'rack' || e.tipo === 'columna' || e.tipo === 'muro' || guarda(e))
  for (let i = 0; i < solidos.length; i++) for (let j = i + 1; j < solidos.length; j++) {
    const [p, q] = [solidos[i], solidos[j]]
    if (p.tipo === 'zona' && q.tipo === 'rack' || q.tipo === 'zona' && p.tipo === 'rack') continue // un rack puede estar dentro de una zona
    if (cruza(caja(p), caja(q))) { add(p.id, 'Se encima con otro elemento'); add(q.id, 'Se encima con otro elemento') }
  }
  for (const p of b.elementos.filter((e) => e.tipo === 'pasillo')) {
    for (const e of solidos) if (cruza(caja(p), caja(e))) add(e.id, `Obstruye el pasillo ${p.nombre}`)
  }
  const pasillos = b.elementos.filter((e) => e.tipo === 'pasillo')
  for (const z of b.elementos) for (const t of escaleraDe(z)) {
    if (t.x < -0.01 || t.y < -0.01 || t.x + t.w > b.ancho + 0.01 || t.y + t.h > b.largo + 0.01) add(z.id, 'La escalera queda fuera de los muros: cámbiala de lado')
    for (const p of pasillos) if (cruza(t, caja(p))) add(z.id, `La escalera obstruye el pasillo ${p.nombre}`)
    for (const e of solidos) if (e.id !== z.id && cruza(t, caja(e))) { add(z.id, 'La escalera choca con otro elemento'); add(e.id, 'Choca con la escalera de un tapanco') }
  }
  const bat = b.elementos.filter((e) => e.tipo === 'zona' && e.uso === 'baterias').map(caja)
  const conLlanta = b.elementos.filter((e) => (e.tipo === 'rack' && e.almacenaje !== 'bateria') || (guarda(e) && e.uso !== 'baterias' && e.uso !== 'cascos'))
  for (const r of conLlanta) {
    const c = caja(r), cerca = { x: c.x - 2, y: c.y - 2, w: c.w + 4, h: c.h + 4 }
    if (bat.some((z) => cruza(cerca, z))) add(r.id, 'Llanta a menos de 2 m de baterías: el ozono de la carga daña el hule')
  }
  return avisos
}

// Autoverificación mínima de reglas (se ejecuta en desarrollo)
if (import.meta.env?.DEV) {
  const z = nuevaZona({ x: 0, y: 0, w: 5, h: 5 })
  const p = { id: 'p', tipo: 'pasillo', nombre: 'A', x: 4, y: 0, w: 2, h: 5, rot: 0 }
  const bt = nuevaZona({ uso: 'baterias', x: 6.5, y: 0, w: 3, h: 3 })
  const a = validar({ ancho: 10, largo: 10, elementos: [z, p, bt] })
  console.assert(a[z.id]?.some((t) => t.startsWith('Obstruye')), 'zona sobre pasillo debe avisar')
  console.assert(a[z.id]?.some((t) => t.includes('ozono')), 'llanta junto a baterías debe avisar')
  console.assert(ubicacionesDe(nuevaZona({ pisos: 2, filas: 2, cols: 3 })) === 12, 'ubicaciones de zona')
  console.assert(Math.abs(geometria('205/55R16').diam - 0.632) < 0.001 && Math.abs(geometria('11R22.5').diam - 1.074) < 0.002, 'geometría por medida')
  const zc = nuevaZona({ x: 0, y: 0, w: 3.5, h: 3.3, filas: 1, cols: 1, altoPila: 2.2 })
  console.assert(capacidadSeccion(zc, '205/55R16') === 200 && capacidadSeccion(zc, '175/70R13') === 300, 'capacidad como en docs/06')
  const camion = { tipo: 'Camión', rin: 22.5, medida: '11R22.5' }, auto = { tipo: 'Llanta', rin: 16, medida: '205/55R16' }
  console.assert(acepta(nuevaZona({ guardaMedidas: { tipo: 'familia', valores: ['camion'] } }), camion) === 1 && acepta(nuevaZona({ guardaMedidas: { tipo: 'rin', valores: [16] } }), camion) === -1, 'familia camión')
  console.assert(acepta(nuevaZona({ guardaMedidas: { tipo: 'medida', valores: ['205/55R16'] } }), auto) === 3 && acepta(nuevaZona(), auto) === 0, 'prioridad por medida')
  const tp = nuevaZona({ pisos: 3, x: 1, y: 1, w: 6, h: 6 })
  console.assert(escaleraDe(tp).length === 2 && escaleraDe(tp)[1].x === 8.1, 'dos tramos a la derecha')
  console.assert(validar({ ancho: 7.5, largo: 10, elementos: [tp] })[tp.id]?.some((t) => t.includes('fuera')), 'escalera fuera de muros')
}

if (import.meta.env?.DEV) console.assert(letraZona(0) === 'A' && letraZona(25) === 'Z' && letraZona(26) === 'AA' && nombreLote('BCE-A-T1-L05') === 'Zona A, tapanco 1, lote 5', 'códigos alfanuméricos')
