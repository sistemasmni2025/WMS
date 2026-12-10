// wms-api: recibe lo que escanean las Zebra y se lo da a la plataforma. Contrato: WMS/docs/09-api-zebra.md
// El ERP nunca se toca: documentos y artículos vienen de los archivos que renueva la tarea programada.
import express from 'express'
import crypto from 'node:crypto'
import { db } from './db.js'
import { sucursales, esSucursal, datosDe, lugar, ubicaciones, buscarArticulos, resolverCodigo, normal, nombreBU } from './datos.js'
import { planAcomodo, mejorLugar, lugaresGuarda, acepta, capacidadSeccion, CAP_RACK, RACK_TIPO } from '../web/src/bodega/reglas.js'
import { verificarPin } from './pin.js'
import { Rechazo, hay, existenciaDe, yaRegistrado, uuidValido, registrar, art } from './kardex.js'
import { rutasOperacion } from './operacion.js'
import { rutasMapas } from './mapas.js'
import { rutasAvitec } from './avitec.js'
import { rutasAgenda } from './agenda.js'
import { rutasErp, conErp } from './erp.js'

const SESION_MS = 12 * 3600e3, INTENTOS = 5, BLOQUEO_MS = 5 * 60e3
const r = express.Router()
const err = (res, code, error) => res.status(code).json({ error })

// ---- Acceso ----
r.get('/sucursales', (_q, res) => res.json(sucursales()))

r.post('/auth/login', (q, res) => {
  const { sucursal, usuario, pin } = q.body || {}
  if (!esSucursal(sucursal) || typeof usuario !== 'string' || !/^\d{4}$/.test(String(pin || ''))) return err(res, 400, 'Escribe sucursal, usuario y PIN de 4 dígitos')
  const u = db.prepare('SELECT * FROM usuario WHERE sucursal = ? AND usuario = ? AND activo = 1').get(sucursal, usuario.trim().toLowerCase())
  if (!u) return err(res, 401, 'Usuario o PIN incorrecto')
  if (u.bloqueado_hasta > Date.now()) return err(res, 429, `Demasiados intentos. Espera ${Math.ceil((u.bloqueado_hasta - Date.now()) / 60e3)} min`)
  if (!verificarPin(String(pin), u.pin)) {
    const f = u.fallos + 1
    db.prepare('UPDATE usuario SET fallos = ?, bloqueado_hasta = ? WHERE id = ?').run(f >= INTENTOS ? 0 : f, f >= INTENTOS ? Date.now() + BLOQUEO_MS : 0, u.id)
    return err(res, 401, 'Usuario o PIN incorrecto')
  }
  db.prepare('UPDATE usuario SET fallos = 0, bloqueado_hasta = 0 WHERE id = ?').run(u.id)
  const token = crypto.randomBytes(32).toString('hex')
  db.prepare('INSERT INTO sesion (token, usuario_id, dispositivo, visto) VALUES (?, ?, ?, ?)').run(token, u.id, String(q.get('user-agent') || '').slice(0, 120), Date.now())
  res.json({ token, usuario: { usuario: u.usuario, nombre: u.nombre, sucursal: u.sucursal, sucursalNombre: sucursales().find((s) => s.clave === u.sucursal)?.nombre } })
})

function conSesion(q, res, next) {
  const token = /^Bearer ([a-f0-9]{64})$/.exec(q.get('authorization') || '')?.[1]
  const s = token && db.prepare('SELECT s.token, s.visto, u.* FROM sesion s JOIN usuario u ON u.id = s.usuario_id WHERE s.token = ? AND u.activo = 1').get(token)
  if (!s || Date.now() - s.visto > SESION_MS) return err(res, 401, 'Tu sesión terminó. Vuelve a entrar')
  db.prepare('UPDATE sesion SET visto = ? WHERE token = ?').run(Date.now(), token)
  q.u = s
  q.d = conErp(datosDe(s.sucursal), s.sucursal) // incluye lo que el ERP mandó por el intercambio
  if (!q.d) return err(res, 503, 'No hay datos de esta sucursal todavía')
  next()
}

// ---- Documentos ----
const TIPOS = { entrada: { lista: 'entradas', mov: 'ENTRADA' }, salida: { lista: 'salidas', mov: 'SALIDA' } }
// Piezas por partida: entrada = recibidas (RECIBIR); salida = surtidas (SURTIR) menos las que salieron dañadas al surtir
const DANADAS_SQL = "SELECT clave, SUM(cantidad) n FROM movimiento WHERE sucursal = ? AND doc = ? AND folio = ? AND tipo = 'DANADA' GROUP BY clave"
function hechoPorClave(suc, mov, folio) {
  const h = Object.fromEntries(db.prepare('SELECT clave, SUM(cantidad) n FROM movimiento WHERE sucursal = ? AND doc = ? AND folio = ? AND tipo = ? GROUP BY clave').all(suc, mov, folio, mov === 'ENTRADA' ? 'RECIBIR' : 'SURTIR').map((x) => [x.clave, x.n]))
  if (mov === 'SALIDA') for (const x of db.prepare(DANADAS_SQL).all(suc, mov, folio)) h[x.clave] = (h[x.clave] || 0) - x.n
  return h
}
const danadasPorClave = (suc, mov, folio) => Object.fromEntries(db.prepare(DANADAS_SQL).all(suc, mov, folio).map((x) => [x.clave, x.n]))
const terminado = (suc, mov, folio) => db.prepare('SELECT terminado_en FROM documento WHERE sucursal = ? AND tipo = ? AND folio = ?').get(suc, mov, folio)?.terminado_en || null
// Mismas reglas que Movimientos en la plataforma (web/src/screens/Documentos.jsx), para que la Zebra y la pantalla empaten
const PENDIENTE = new Set(['Por recibir', 'Por surtir', 'Generado', 'En cotejo', 'Surtiendo', 'Programado', 'En tránsito'])

function porRin(d, arts) {
  const m = new Map()
  for (const l of d.lineas) { const a = arts[l.clave], k = a?.llanta !== false && a?.rin ? `R${+a.rin}` : 'Otros'; m.set(k, (m.get(k) || 0) + l.virtual) }
  return [...m].sort((a, b) => b[1] - a[1])
}

function resumenDoc(q, t, doc) {
  const hecho = hechoPorClave(q.u.sucursal, t.mov, doc.folio), fin = terminado(q.u.sucursal, t.mov, doc.folio)
  const esperado = {}
  for (const l of doc.lineas) esperado[l.clave] = (esperado[l.clave] || 0) + l.virtual
  return {
    folio: doc.folio, tipo: doc.tipo, lugar: lugar(doc.origen), factura: doc.factura || null,
    crossdock: doc.crossdock ? nombreBU(doc.crossdock) : null,
    estado: String(doc.estado).replace(/ en ERP$/, ''), pendiente: PENDIENTE.has(doc.estado),
    fecha: String(doc.llegada || '').slice(-10), facturado: /^Factura/.test(doc.llegada || ''), terminado: fin,
    piezas: doc.lineas.reduce((s, l) => s + l.virtual, 0), hechas: Object.values(hecho).reduce((s, n) => s + n, 0), partidas: doc.lineas.length,
    difs: Object.keys({ ...esperado, ...hecho }).filter((c) => (hecho[c] || 0) > 0 && (hecho[c] || 0) !== (esperado[c] || 0)).length,
    rines: porRin(doc, q.d.articulos),
  }
}

// Todos los documentos que ve la plataforma, en el mismo orden; la Zebra agrupa y filtra igual que la pantalla
r.get('/documentos', conSesion, (q, res) => {
  const t = TIPOS[q.query.tipo]
  if (!t) return err(res, 400, 'tipo debe ser entrada o salida')
  res.json(q.d[t.lista].map((x) => resumenDoc(q, t, x)))
})

function buscarDoc(q, folio) {
  for (const [k, t] of Object.entries(TIPOS)) {
    const doc = q.d[t.lista].find((x) => x.folio === folio)
    if (doc && (!q.query.tipo || q.query.tipo === k)) return { doc, t }
  }
  return {}
}

function detalleDoc(q, t, doc) {
  const hecho = hechoPorClave(q.u.sucursal, t.mov, doc.folio)
  const claves = [...new Set([...doc.lineas.map((l) => l.clave), ...Object.keys(hecho)])]
  const esperado = Object.fromEntries(doc.lineas.map((l) => [l.clave, (doc.lineas.filter((m) => m.clave === l.clave).reduce((s, m) => s + m.virtual, 0))]))
  return {
    ...resumenDoc(q, t, doc),
    lineas: claves.map((c) => { const a = q.d.articulos[c] || {}; return { clave: c, desc: a.desc || c, mspn: a.mspn || '', medida: a.medida || '', marca: a.marca || '', esperado: esperado[c] || 0, hecho: hecho[c] || 0 } }),
  }
}

r.get('/documentos/:folio', conSesion, (q, res) => {
  const { doc, t } = buscarDoc(q, q.params.folio)
  if (!doc) return err(res, 404, `No encuentro el documento ${q.params.folio}`)
  res.json(detalleDoc(q, t, doc))
})

// ---- Artículos y ubicaciones ----
const enUbicaciones = (suc, clave) => db.prepare('SELECT ubicacion codigo, cantidad FROM existencia WHERE sucursal = ? AND clave = ? AND cantidad > 0 ORDER BY ubicacion').all(suc, clave)

r.get('/articulos/buscar', conSesion, (q, res) => {
  const erp = new Map(q.d.existencias.map((e) => [e.clave, e])), u = ubicaciones(q.u.sucursal)
  res.json(buscarArticulos(q.d, String(q.query.q || '').slice(0, 60)).map((a) => {
    const ub = enUbicaciones(q.u.sucursal, a.clave).map((x) => ({ ...x, nombre: u.porCodigo.get(x.codigo)?.nombre || x.codigo }))
    return { clave: a.clave, desc: a.desc, mspn: a.mspn, medida: a.medida, marca: a.marca, existencia: erp.get(a.clave)?.erp || 0, acomodadas: ub.reduce((s, x) => s + x.cantidad, 0), ubicaciones: ub, red: Object.fromEntries(Object.entries(erp.get(a.clave)?.red || {}).filter(([k]) => k !== q.u.sucursal)) }
  }))
})

r.post('/articulos/:clave/codigos', conSesion, (q, res) => {
  const codigo = normal(q.body?.codigo)
  if (!q.d.articulos[q.params.clave]) return err(res, 404, 'Ese artículo no existe en esta sucursal')
  if (codigo.length < 4 || codigo.length > 60) return err(res, 400, 'Código no válido')
  db.prepare('INSERT INTO articulo_codigo (codigo, clave, usuario_id) VALUES (?, ?, ?) ON CONFLICT (codigo) DO UPDATE SET clave = excluded.clave, usuario_id = excluded.usuario_id').run(codigo, q.params.clave, q.u.id)
  res.json({ ok: true })
})

r.get('/ubicaciones', conSesion, (q, res) => res.json(ubicaciones(q.u.sucursal).lista))

r.get('/ubicaciones/:codigo', conSesion, (q, res) => {
  const u = ubicaciones(q.u.sucursal).porCodigo.get(String(q.params.codigo).toUpperCase())
  if (!u) return err(res, 404, `${q.params.codigo} no es una ubicación del plano de ${q.u.sucursal}`)
  const contenido = db.prepare('SELECT clave, cantidad FROM existencia WHERE sucursal = ? AND ubicacion = ? AND cantidad > 0 ORDER BY cantidad DESC').all(q.u.sucursal, u.codigo)
    .map((x) => ({ ...x, desc: q.d.articulos[x.clave]?.desc || x.clave, medida: q.d.articulos[x.clave]?.medida || '' }))
  res.json({ codigo: u.codigo, nombre: u.nombre, contenido })
})

// ---- Cotejo con la Zebra: recibir, surtir, dañadas, terminar y acomodo (reglas: docs/10-reglas-cotejo.md) ----
const MOTIVOS_DANO = ['Ponchada o cortada', 'Golpe o deformación', 'Rin o talón dañado', 'Mojada o sucia', 'Otro']

// Documento + lugares de la sucursal; valida tipo y que exista
function abrir(q, res, tipo, folio, { abierto = false } = {}) {
  const t = TIPOS[tipo]
  if (!t) { err(res, 400, 'tipo debe ser entrada o salida'); return null }
  const { doc } = buscarDoc({ ...q, query: { tipo } }, String(folio || ''))
  if (!doc) { err(res, 404, `No encuentro el documento ${folio}`); return null }
  if (abierto && terminado(q.u.sucursal, t.mov, doc.folio)) { err(res, 409, `${doc.folio} ya se terminó; ya no admite escaneos`); return null }
  return { t, doc, u: ubicaciones(q.u.sucursal) }
}
const esperadoDe = (doc) => { const e = {}; for (const l of doc.lineas) e[l.clave] = (e[l.clave] || 0) + l.virtual; return e }

// Lotes de donde tomar para surtir: primero lo que lleva más tiempo ahí; la zona muerta al final
function origenes(suc, clave, u) {
  const fuera = [u.esp.emb?.codigo, u.esp.dan.codigo].filter(Boolean)
  return db.prepare(`SELECT e.ubicacion codigo, e.cantidad, MIN(m.creado) desde FROM existencia e
      LEFT JOIN movimiento m ON m.sucursal = e.sucursal AND m.destino = e.ubicacion AND m.clave = e.clave
      WHERE e.sucursal = ? AND e.clave = ? AND e.cantidad > 0 GROUP BY e.ubicacion`).all(suc, clave)
    .filter((x) => !fuera.includes(x.codigo))
    .sort((x, y) => (x.codigo === u.esp.rec?.codigo) - (y.codigo === u.esp.rec?.codigo) || String(x.desde).localeCompare(String(y.desde)))
    .map((x) => ({ codigo: x.codigo, nombre: u.porCodigo.get(x.codigo)?.nombre || x.codigo, cantidad: x.cantidad }))
}

// Dónde va cada artículo que está (o estaría) en zona muerta, según el plan de acomodo por tandas
function destinos(q, u) {
  const plan = planAcomodo(u.plano, q.u.sucursal, existenciaDe(q.u.sucursal), q.d.articulos)
  return { plan, de: (clave) => {
    const ts = plan.tareas.filter((t) => t.clave === clave), d = ts[ts.length - 1]
    if (d) return { codigo: d.destino, nombre: d.nombre, motivo: d.motivo }
    const m = mejorLugar(plan.lugares, plan.ocup, q.d.articulos[clave], q.d.articulos) // aún no está en zona muerta: a dónde iría
    return m ? { codigo: m.codigo, nombre: m.nombre, motivo: m.motivo } : null
  } }
}

function lineasCotejo(q, t, doc, u) {
  const suc = q.u.sucursal, hecho = hechoPorClave(suc, t.mov, doc.folio), dan = danadasPorClave(suc, t.mov, doc.folio), esp = esperadoDe(doc)
  const claves = [...new Set([...doc.lineas.map((l) => l.clave), ...Object.keys(hecho).filter((c) => hecho[c])])]
  const ds = t.mov === 'ENTRADA' && u.plano ? destinos(q, u) : null
  return claves.map((c) => {
    const a = q.d.articulos[c] || { clave: c, desc: c }
    const l = { ...art(a), esperado: esp[c] || 0, hecho: hecho[c] || 0, danadas: dan[c] || 0, fueraDoc: !esp[c] }
    if (ds) l.destino = ds.de(c)
    if (t.mov === 'SALIDA') l.tomarDe = origenes(suc, c, u)
    return l
  })
}

r.get('/cotejo/:tipo/:folio', conSesion, (q, res) => {
  const x = abrir(q, res, q.params.tipo, q.params.folio)
  if (!x) return
  res.json({ ...resumenDoc(q, x.t, x.doc), zonaMuerta: x.u.esp.rec, embarque: x.u.esp.emb, danadas: x.u.esp.dan, lineas: lineasCotejo(q, x.t, x.doc, x.u) })
})

r.post('/cotejo/escaneo', conSesion, (q, res) => {
  const b = q.body || {}, n = b.cantidad == null ? 1 : Number(b.cantidad)
  if (!uuidValido(b.uuid)) return err(res, 400, 'Falta el identificador del escaneo')
  if (!Number.isInteger(n) || n < 1 || n > 999) return err(res, 400, 'Cantidad no válida')
  const x = abrir(q, res, b.tipo, b.folio, { abierto: !yaRegistrado(b.uuid) })
  if (!x) return
  const { t, doc, u } = x, suc = q.u.sucursal, esp = esperadoDe(doc)
  const cands = resolverCodigo(q.d, b.codigo)
  if (!cands.length) return res.json({ resultado: 'no_reconocido', mensaje: `Código no reconocido: ${b.codigo}`, codigo: b.codigo })
  const a = cands.find((c) => esp[c.clave]) || cands[0]
  const linea = () => ({ esperado: esp[a.clave] || 0, hecho: hechoPorClave(suc, t.mov, doc.folio)[a.clave] || 0, danadas: danadasPorClave(suc, t.mov, doc.folio)[a.clave] || 0 })
  const dup = yaRegistrado(b.uuid)
  try {
    if (t.mov === 'ENTRADA') {
      if (!u.esp.rec) return err(res, 409, 'El plano no tiene zona de Recepción (zona muerta). Dibújala en el Área de trabajo')
      const fuera = !esp[a.clave]
      if (fuera && !b.forzar && !dup) return res.json({ resultado: 'fuera', mensaje: `No viene en ${doc.folio}`, articulo: art(a), linea: linea() })
      const antes = linea().hecho
      if (!dup) registrar(q, { uuid: b.uuid, tipo: 'RECIBIR', clave: a.clave, cantidad: n, destino: u.esp.rec.codigo, folio: doc.folio, doc: 'ENTRADA', fuera }, u.porCodigo)
      const l = linea(), d = destinos(q, u).de(a.clave)
      const sobra = fuera || (!dup && antes + n > l.esperado)
      return res.json({ resultado: sobra ? 'sobra' : 'ok', duplicado: dup, articulo: art(a), linea: l, destino: d, sinLugar: !d,
        mensaje: fuera ? 'Sobrante: no viene en el documento' : sobra ? `Sobra: ya llegaron las ${l.esperado}` : `${l.hecho} de ${l.esperado}` })
    }
    // SALIDA
    if (!esp[a.clave]) return res.json({ resultado: 'error', mensaje: `No viene en ${doc.folio}; regrésala`, articulo: art(a), linea: linea() })
    if (!dup && linea().hecho + n > esp[a.clave]) return res.json({ resultado: 'error', mensaje: `Ya están las ${esp[a.clave]}; regresa esta llanta`, articulo: art(a), linea: linea() })
    let origen = null
    if (b.ubicacion) {
      origen = u.porCodigo.get(String(b.ubicacion).toUpperCase())
      if (!origen) return err(res, 404, `${b.ubicacion} no es una ubicación del plano de ${suc}`)
      if (!dup && hay(suc, origen.codigo, a.clave) < n) return res.json({ resultado: 'error', mensaje: `En ${origen.nombre} no hay ${n} de esta llanta`, articulo: art(a), linea: linea() })
    } else origen = origenes(suc, a.clave, u).find((o) => o.cantidad >= n) || null
    if (!dup) registrar(q, { uuid: b.uuid, tipo: 'SURTIR', clave: a.clave, cantidad: n, origen: origen?.codigo, destino: u.esp.emb?.codigo, folio: doc.folio, doc: 'SALIDA' }, u.porCodigo)
    const l = linea()
    res.json({ resultado: 'ok', duplicado: dup, articulo: art(a), linea: l, origen: origen && { codigo: origen.codigo, nombre: origen.nombre }, sinUbicacion: !origen,
      mensaje: `${l.hecho} de ${l.esperado}${origen ? '' : ' (sin ubicación registrada)'}` })
  } catch (e) {
    if (e instanceof Rechazo) return err(res, e.code, e.message)
    throw e
  }
})

// "Quitar 1": movimiento inverso del último escaneo de esa partida
r.post('/cotejo/quitar', conSesion, (q, res) => {
  const b = q.body || {}
  if (!uuidValido(b.uuid)) return err(res, 400, 'Falta el identificador del escaneo')
  const x = abrir(q, res, b.tipo, b.folio, { abierto: !yaRegistrado(b.uuid) })
  if (!x) return
  const { t, doc, u } = x, suc = q.u.sucursal, clave = String(b.clave || '')
  if (yaRegistrado(b.uuid)) return res.json({ ok: true, duplicado: true })
  if (!(hechoPorClave(suc, t.mov, doc.folio)[clave] > 0)) return err(res, 409, 'No hay piezas que quitar de esa partida')
  try {
    if (t.mov === 'ENTRADA') {
      if (hay(suc, u.esp.rec?.codigo, clave) < 1) return err(res, 409, 'Esa llanta ya salió de zona muerta (se acomodó o se marcó dañada); no se puede quitar desde aquí')
      registrar(q, { uuid: b.uuid, tipo: 'RECIBIR', clave, cantidad: -1, destino: u.esp.rec.codigo, folio: doc.folio, doc: 'ENTRADA' }, u.porCodigo)
    } else {
      const ult = db.prepare("SELECT origen FROM movimiento WHERE sucursal = ? AND doc = 'SALIDA' AND folio = ? AND clave = ? AND tipo = 'SURTIR' AND cantidad > 0 ORDER BY creado DESC, rowid DESC LIMIT 1").get(suc, doc.folio, clave)
      registrar(q, { uuid: b.uuid, tipo: 'SURTIR', clave, cantidad: -1, origen: ult?.origen, destino: u.esp.emb?.codigo, folio: doc.folio, doc: 'SALIDA' }, u.porCodigo)
    }
    res.json({ ok: true, linea: lineasCotejo(q, t, doc, u).find((l) => l.clave === clave) })
  } catch (e) {
    if (e instanceof Rechazo) return err(res, e.code, e.message)
    throw e
  }
})

// Dañada: la pieza ya escaneada pasa al apartado de dañadas (desde zona muerta al recibir, desde embarque al surtir)
r.post('/cotejo/danada', conSesion, (q, res) => {
  const b = q.body || {}, n = b.cantidad == null ? 1 : Number(b.cantidad)
  if (!uuidValido(b.uuid)) return err(res, 400, 'Falta el identificador del escaneo')
  if (!MOTIVOS_DANO.includes(b.motivo)) return err(res, 400, `Motivo: ${MOTIVOS_DANO.join(', ')}`)
  if (!Number.isInteger(n) || n < 1 || n > 999) return err(res, 400, 'Cantidad no válida')
  const x = abrir(q, res, b.tipo, b.folio, { abierto: !yaRegistrado(b.uuid) })
  if (!x) return
  const { t, doc, u } = x, clave = String(b.clave || '')
  if (yaRegistrado(b.uuid)) return res.json({ ok: true, duplicado: true })
  const origen = t.mov === 'ENTRADA' ? u.esp.rec?.codigo : u.esp.emb?.codigo
  if (!origen) return err(res, 409, `El plano no tiene zona de ${t.mov === 'ENTRADA' ? 'Recepción' : 'Embarque'}`)
  try {
    registrar(q, { uuid: b.uuid, tipo: 'DANADA', clave, cantidad: n, origen, destino: u.esp.dan.codigo, folio: doc.folio, doc: t.mov, motivo: b.motivo }, u.porCodigo)
    res.json({ ok: true, mensaje: `Apartada en ${u.esp.dan.nombre}`, linea: lineasCotejo(q, t, doc, u).find((l) => l.clave === clave) })
  } catch (e) {
    if (e instanceof Rechazo) return err(res, 409, `Escanea primero la llanta; ${e.message.charAt(0).toLowerCase()}${e.message.slice(1)}`)
    throw e
  }
})

r.post('/cotejo/:tipo/:folio/terminar', conSesion, (q, res) => {
  const x = abrir(q, res, q.params.tipo, q.params.folio)
  if (!x) return
  const { t, doc, u } = x, ls = lineasCotejo(q, t, doc, u), motivo = String(q.body?.motivo || '').trim().slice(0, 120)
  const faltan = ls.filter((l) => l.hecho < l.esperado), sobran = ls.filter((l) => l.hecho > l.esperado), danadas = ls.filter((l) => l.danadas > 0)
  const ya = terminado(q.u.sucursal, t.mov, doc.folio)
  if (!ya && faltan.length && !motivo) return res.status(400).json({ error: `Faltan ${faltan.reduce((s, l) => s + l.esperado - l.hecho, 0)} piezas: indica por qué`, faltan })
  const resultado = faltan.length || sobran.length || danadas.length ? 'con diferencias' : 'completo'
  db.prepare("INSERT INTO documento (sucursal, tipo, folio, terminado_por, terminado_en, resultado, motivo) VALUES (?, ?, ?, ?, datetime('now', 'localtime'), ?, ?) ON CONFLICT DO NOTHING")
    .run(q.u.sucursal, t.mov, doc.folio, q.u.id, resultado, motivo || null)
  res.json({ ok: true, resultado, resumen: { cuadran: ls.filter((l) => l.hecho === l.esperado && !l.danadas).length, faltan, sobran, danadas } })
})

// ---- Acomodo por tandas: de zona muerta a su lugar ----
r.get('/acomodo', conSesion, (q, res) => {
  const u = ubicaciones(q.u.sucursal)
  if (!u.plano || !u.esp.rec) return res.json({ zonaMuerta: u.esp.rec, enZonaMuerta: 0, tareas: [], sinLugar: [] })
  const plan = planAcomodo(u.plano, q.u.sucursal, existenciaDe(q.u.sucursal), q.d.articulos)
  const conArt = (x) => ({ ...art(q.d.articulos[x.clave] || { clave: x.clave, desc: x.clave }), ...x })
  res.json({ zonaMuerta: u.esp.rec, enZonaMuerta: db.prepare('SELECT COALESCE(SUM(cantidad), 0) n FROM existencia WHERE sucursal = ? AND ubicacion = ?').get(q.u.sucursal, u.esp.rec.codigo).n,
    tareas: plan.tareas.map(conArt), sinLugar: plan.sinLugar.map(conArt) })
})

r.post('/acomodo', conSesion, (q, res) => {
  const b = q.body || {}, n = Number(b.cantidad), suc = q.u.sucursal, u = ubicaciones(suc)
  if (!uuidValido(b.uuid)) return err(res, 400, 'Falta el identificador del escaneo')
  if (yaRegistrado(b.uuid)) return res.json({ ok: true, duplicado: true })
  if (!Number.isInteger(n) || n < 1 || n > 999) return err(res, 400, 'Cantidad no válida')
  const a = q.d.articulos[b.clave]
  if (!a) return err(res, 404, `El artículo ${b.clave} no existe en esta sucursal`)
  if (!u.esp.rec) return err(res, 409, 'El plano no tiene zona de Recepción (zona muerta)')
  const destino = String(b.destino || '').toUpperCase(), l = lugaresGuarda(u.plano, suc).find((x) => x.codigo === destino)
  if (!l) return err(res, 404, `${b.destino} no es un lote o rack del plano`)
  const rack = l.e.tipo === 'rack'
  if (rack ? RACK_TIPO[l.e.almacenaje] !== a.tipo : acepta(l.e, a) < 0) return err(res, 409, `${l.nombre} no guarda ${a.medida || a.desc}`)
  const dentro = db.prepare('SELECT clave, cantidad FROM existencia WHERE sucursal = ? AND ubicacion = ? AND cantidad > 0').all(suc, destino)
  const otra = dentro.find((x) => (q.d.articulos[x.clave]?.medida || x.clave) !== (a.medida || a.clave))
  if (otra) return err(res, 409, `${l.nombre} ya tiene ${q.d.articulos[otra.clave]?.medida || otra.clave}; va una medida por lote`)
  const cap = rack ? CAP_RACK[l.e.almacenaje] : a.medida ? capacidadSeccion(l.e, a.medida) : l.e.capSeccion
  const libre = cap - dentro.reduce((s, x) => s + x.cantidad, 0)
  if (n > libre) return err(res, 409, libre > 0 ? `En ${l.nombre} solo caben ${libre} más` : `${l.nombre} está lleno`)
  try {
    registrar(q, { uuid: b.uuid, tipo: 'ACOMODAR', clave: a.clave, cantidad: n, origen: u.esp.rec.codigo, destino }, u.porCodigo)
    res.json({ ok: true, mensaje: `${n} acomodadas en ${l.nombre}` })
  } catch (e) {
    if (e instanceof Rechazo) return err(res, 409, `En zona muerta no hay ${n} de ${a.clave}`)
    throw e
  }
})

rutasOperacion(r, { conSesion, err, buscarDoc, hechoPorClave, terminado }) // Contar, Embarcar, historial y supervisión
rutasMapas(r, { err }) // tráfico e incidentes de TomTom (con clave en server/.env)
rutasAvitec(r, { err }) // GPS de las unidades (AVITEC, con usuario en server/.env)
rutasAgenda(r, { err }) // agenda de trabajo
rutasErp(r) // intercambio de check-in y check-out con el ERP (XML)

// ---- Para la plataforma (red interna; la plataforma aún no tiene login) ----
r.get('/estado/:sucursal', (q, res) => {
  const suc = q.params.sucursal
  if (!esSucursal(suc)) return err(res, 404, 'Sucursal desconocida')
  const docs = { entradas: {}, salidas: {} }
  const g = (doc, folio) => (docs[doc === 'ENTRADA' ? 'entradas' : 'salidas'][folio] ||= { hecho: {}, danadas: {}, terminado: null })
  for (const x of db.prepare('SELECT doc, folio, clave, tipo, SUM(cantidad) n FROM movimiento WHERE sucursal = ? AND folio IS NOT NULL AND doc IS NOT NULL GROUP BY doc, folio, clave, tipo').all(suc)) {
    const d = g(x.doc, x.folio)
    if (x.tipo === 'DANADA') { d.danadas[x.clave] = x.n; if (x.doc === 'SALIDA') d.hecho[x.clave] = (d.hecho[x.clave] || 0) - x.n }
    else if ((x.doc === 'ENTRADA' && x.tipo === 'RECIBIR') || (x.doc === 'SALIDA' && x.tipo === 'SURTIR')) d.hecho[x.clave] = (d.hecho[x.clave] || 0) + x.n
  }
  for (const x of db.prepare('SELECT d.tipo, d.folio, d.terminado_en, d.resultado, d.motivo, u.nombre FROM documento d LEFT JOIN usuario u ON u.id = d.terminado_por WHERE d.sucursal = ?').all(suc))
    Object.assign(g(x.tipo, x.folio), { terminado: x.terminado_en, por: x.nombre, resultado: x.resultado, motivo: x.motivo })
  const esp = ubicaciones(suc).esp
  // Desde cuándo hay llantas esperando en zona muerta: la recepción más vieja que sigue sin acomodar (aproximado por fecha)
  const enRec = esp.rec && db.prepare('SELECT COALESCE(SUM(cantidad), 0) n FROM existencia WHERE sucursal = ? AND ubicacion = ?').get(suc, esp.rec.codigo).n
  const desde = enRec ? db.prepare("SELECT MIN(creado) f FROM movimiento WHERE sucursal = ? AND tipo = 'RECIBIR' AND destino = ? AND cantidad > 0 AND creado >= COALESCE((SELECT MAX(creado) FROM movimiento WHERE sucursal = ? AND tipo = 'ACOMODAR' AND origen = ?), '')").get(suc, esp.rec.codigo, suc, esp.rec.codigo).f : null
  res.json({ existencia: existenciaDe(suc), documentos: docs,
    especiales: { rec: esp.rec?.codigo || null, emb: esp.emb?.codigo || null, dan: esp.dan.codigo }, zonaMuerta: { piezas: enRec || 0, desde } })
})

r.get('/layout/:sucursal', (q, res) => {
  const x = esSucursal(q.params.sucursal) && db.prepare('SELECT plano, actualizado FROM layout WHERE sucursal = ?').get(q.params.sucursal)
  if (!x) return err(res, 404, 'Sin plano guardado')
  res.json({ plano: JSON.parse(x.plano), actualizado: x.actualizado })
})

r.put('/layout/:sucursal', (q, res) => {
  const suc = q.params.sucursal, plano = q.body?.plano
  if (!esSucursal(suc)) return err(res, 404, 'Sucursal desconocida')
  if (!plano || !Array.isArray(plano.elementos) || plano.elementos.length > 5000) return err(res, 400, 'Plano no válido')
  const { guardado, ...resto } = plano // la hora de guardado del navegador no cuenta como cambio
  const txt = JSON.stringify(resto)
  const antes = db.prepare('SELECT plano FROM layout WHERE sucursal = ?').get(suc)?.plano
  if (antes !== txt) {
    db.transaction(() => {
      db.prepare("INSERT INTO layout (sucursal, plano, actualizado) VALUES (?, ?, datetime('now', 'localtime')) ON CONFLICT DO UPDATE SET plano = excluded.plano, actualizado = excluded.actualizado").run(suc, txt)
      db.prepare('INSERT INTO layout_historial (sucursal, plano) VALUES (?, ?)').run(suc, txt)
      db.prepare("DELETE FROM layout_historial WHERE sucursal = ? AND creado < datetime('now', 'localtime', '-90 days')").run(suc)
    })()
  }
  res.json({ ok: true, cambio: antes !== txt })
})

export function crearApp() {
  const app = express()
  app.disable('x-powered-by')
  app.use(express.json({ limit: '3mb' }))
  // shortcut: CORS abierto porque solo escucha en la red interna; en Multi2 lo cubre Apache en el mismo dominio
  app.use('/wms/api', (q, res, next) => {
    res.set({ 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS' })
    if (q.method === 'OPTIONS') return res.sendStatus(204)
    next()
  })
  app.use('/wms/api', r)
  app.use('/wms/api', (_q, res) => err(res, 404, 'Ruta no encontrada'))
  app.use((e, _q, res, _n) => { console.error(e); err(res, e.status === 400 ? 400 : 500, e.status === 400 ? 'Datos mal formados' : 'No se pudo completar; intenta de nuevo') })
  return app
}
