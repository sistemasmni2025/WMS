// Intercambio de check-in y check-out con el ERP (GeneXus 9) por web service SOAP. WSDL: /wms/api/erp/ws?wsdl
// 1-2. El ERP manda movimientos (uno o varios; cada uno con uno o varios pedidos) y el WMS acusa al momento.
// 3.   En piso: un movimiento de varios pedidos se coteja y acomoda como uno solo (REC-<id> / SAL-<id>).
// 4.   Al terminar, el WMS le manda el resultado al web service del ERP (WmsRecibirResultados) y reintenta si no lo alcanza.
//      Respaldo: el ERP puede consultarlo (ConsultarResultados) y confirmarlo (ConfirmarResultados).
// Contrato: WMS/docs/11-intercambio-erp-wms.html · Código GeneXus: WMS/docs/genexus9/
import crypto from 'node:crypto'
import fs from 'node:fs'
import express from 'express'
import { db } from './db.js'
import { esSucursal, ubicaciones } from './datos.js'
import { UNIDADES } from '../web/src/claves.js'

// La versión 0.2 (un pedido por movimiento, consecutivo por sucursal) solo tuvo datos de prueba
if (db.prepare("SELECT 1 FROM pragma_table_info('erp_movimiento') WHERE name = 'id_consecutivo'").get() && !db.prepare("SELECT 1 FROM pragma_table_info('erp_movimiento') WHERE name = 'intentos'").get())
  db.exec('DROP TABLE IF EXISTS erp_renglon; DROP TABLE IF EXISTS erp_movimiento')
// El ERP usa el consecutivo de cada sucursal (Querétaro va en 32 mil y tantos): el número es único por sucursal, no general
if (/id_consecutivo INTEGER NOT NULL UNIQUE/.test(db.prepare("SELECT sql FROM sqlite_master WHERE name = 'erp_movimiento'").get()?.sql || '')) {
  db.pragma('foreign_keys = OFF')
  db.transaction(() => {
    const sql = db.prepare("SELECT sql FROM sqlite_master WHERE name = 'erp_movimiento'").get().sql
    db.exec(sql.replace('erp_movimiento', 'erp_movimiento_n').replace('id_consecutivo INTEGER NOT NULL UNIQUE', 'id_consecutivo INTEGER NOT NULL').replace(/\)\s*$/, ', UNIQUE (sucursal, id_consecutivo))'))
    db.exec('INSERT INTO erp_movimiento_n SELECT * FROM erp_movimiento; DROP TABLE erp_movimiento; ALTER TABLE erp_movimiento_n RENAME TO erp_movimiento')
  })()
  db.pragma('foreign_keys = ON')
}
db.exec(`
CREATE TABLE IF NOT EXISTS erp_movimiento (
  id INTEGER PRIMARY KEY, id_consecutivo INTEGER NOT NULL, sucursal TEXT NOT NULL, unidad TEXT NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('CHECKIN', 'CHECKOUT')), folio TEXT NOT NULL, fecha_programada TEXT, usuario TEXT NOT NULL, observaciones TEXT,
  estado TEXT NOT NULL DEFAULT 'recibido' CHECK (estado IN ('recibido', 'terminado', 'cancelado')),
  resultado TEXT, recibido_en TEXT NOT NULL DEFAULT (datetime('now', 'localtime')), terminado_en TEXT, confirmado_en TEXT, cancelado_en TEXT,
  intentos INTEGER NOT NULL DEFAULT 0, siguiente_intento TEXT, ultimo_error TEXT, UNIQUE (sucursal, id_consecutivo));
CREATE INDEX IF NOT EXISTS erp_mov_estado ON erp_movimiento (estado, sucursal);
CREATE TABLE IF NOT EXISTS erp_documento (
  movimiento_id INTEGER NOT NULL REFERENCES erp_movimiento(id), orden INTEGER NOT NULL, folio TEXT NOT NULL, contraparte TEXT, PRIMARY KEY (movimiento_id, orden));
CREATE INDEX IF NOT EXISTS erp_doc_folio ON erp_documento (folio);
CREATE TABLE IF NOT EXISTS erp_renglon (
  movimiento_id INTEGER NOT NULL REFERENCES erp_movimiento(id), orden INTEGER NOT NULL, num INTEGER NOT NULL, tipo_producto TEXT NOT NULL, clave TEXT NOT NULL,
  mspn TEXT, descripcion TEXT NOT NULL, medida TEXT, cantidad INTEGER NOT NULL, PRIMARY KEY (movimiento_id, orden, num));
`)

// ---- XML: lo justo para SOAP y SDT.ToXml() (elementos, texto, entidades, CDATA, prefijos de namespace) ----
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
const desescapar = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => (e[0] === '#' ? String.fromCodePoint(/x/i.test(e[1]) ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e] ?? m))
// Sin prefijo de namespace ni el "SDT." que a veces antepone GeneXus a los elementos de una colección
const local = (n) => String(n).replace(/^.*[:.]/, '').toLowerCase()
export function leerXml(txt) {
  const raiz = { nombre: '', attrs: '', hijos: [], texto: '' }, pila = [raiz]
  const re = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!DOCTYPE[^>]*>|<!\[CDATA\[([\s\S]*?)\]\]>|<\/\s*([^\s>]+)\s*>|<([^\s/>!?]+)([^>]*?)(\/?)>|([^<]+)/g
  let m
  while ((m = re.exec(txt))) {
    const top = pila.at(-1)
    if (m[1] !== undefined) top.texto += m[1]
    else if (m[2]) {
      if (pila.length < 2 || top.nombre.replace(/^.*:/, '') !== m[2].replace(/^.*:/, '')) throw new Error(`XML mal formado cerca de </${m[2]}>`)
      pila.pop()
    } else if (m[3]) {
      const n = { nombre: m[3], attrs: m[4] || '', hijos: [], texto: '' }
      top.hijos.push(n)
      if (!m[5]) pila.push(n)
    } else if (m[6]) top.texto += desescapar(m[6])
  }
  if (pila.length !== 1 || !raiz.hijos.length) throw new Error('XML incompleto o vacío')
  return raiz
}
const hijo = (n, nombre) => n?.hijos.find((h) => local(h.nombre) === nombre.toLowerCase())
// GeneXus 9 envuelve cada elemento de una colección dos veces (<Documento><Documento>…</Documento></Documento>)
const desenvolver = (n) => { while (n.hijos.length === 1 && local(n.hijos[0].nombre) === local(n.nombre)) n = n.hijos[0]; return n }
const val = (n, nombre) => (hijo(n, nombre)?.texto ?? '').trim()
// Busca elementos por nombre a cualquier profundidad, sin entrar en los que ya encontró
const buscar = (n, nombre, out = []) => { for (const h of n?.hijos || []) { if (local(h.nombre) === nombre) out.push(h); else buscar(h, nombre, out) } return out }

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c])
// Nodo = [nombre, texto] o [nombre, [nodos]]
const nodo = ([n, v]) => (Array.isArray(v) ? `<${n}>${v.map(nodo).join('')}</${n}>` : `<${n}>${esc(v)}</${n}>`)
const fechaXml = (s) => (s ? String(s).replace(' ', 'T').slice(0, 19) : '')
const SOAP = 'http://schemas.xmlsoap.org/soap/envelope/', NS = 'WMS'
const sobre = (cuerpo) => `<?xml version="1.0" encoding="UTF-8"?>\n<soap:Envelope xmlns:soap="${SOAP}"><soap:Body>${cuerpo}</soap:Body></soap:Envelope>`

// Clave compartida (WMS_ERP_CLAVE): viene en el parámetro Clave de cada operación
function problemaClave(dada) {
  const clave = process.env.WMS_ERP_CLAVE
  if (!clave) return 'El intercambio no está activado en el WMS'
  dada = String(dada || '')
  return dada.length === clave.length && crypto.timingSafeEqual(Buffer.from(dada), Buffer.from(clave)) ? '' : 'Clave incorrecta'
}

// Para la bitácora: en qué no coincide una clave rechazada, sin escribir la clave
export function pistaClave(dada, clave = process.env.WMS_ERP_CLAVE || '') {
  dada = String(dada || '')
  if (!dada) return 'llegó vacía (revisar el parámetro Clave)'
  if (dada === 'PEDIR-A-SISTEMAS') return 'llegó el texto de ejemplo, no la clave'
  if (dada.length < clave.length && clave.startsWith(dada)) return `llegó cortada: ${dada.length} de ${clave.length} caracteres (la variable es más corta que la clave)`
  if (dada.toLowerCase() === clave.toLowerCase()) return 'difiere solo en mayúsculas y minúsculas'
  return `no coincide: llegaron ${dada.length} caracteres, la clave tiene ${clave.length}`
}

// Sucursal como la manda el ERP (SMN18) o como la usa el WMS (BCE)
const sucursalDe = (s) => { const t = String(s || '').trim().toUpperCase(), c = UNIDADES.find((u) => u.bu === t)?.clave || t; return esSucursal(c) ? c : null }

// ---- Validación de un movimiento ----
const LIM = { mov: 100, docs: 50, renglones: 500 }
function validar(m) {
  const id = val(m, 'IdConsecutivo'), unidad = val(m, 'Sucursal').toUpperCase(), tipo = val(m, 'Tipo').toUpperCase(), fecha = val(m, 'FechaProgramada')
  const v = { id: Number(id), unidad, suc: sucursalDe(unidad), tipo, usuario: val(m, 'Usuario'), obs: val(m, 'Observaciones').slice(0, 200) || null, docs: [],
    fecha: /^\d{4}-\d{2}-\d{2}/.test(fecha) && !fecha.startsWith('0000') ? fecha.replace(' ', 'T').slice(0, 19) : null }
  if (!/^\d{1,10}$/.test(id) || !v.id) return [v, 'IdConsecutivo debe ser un número mayor a cero']
  if (!v.suc) return [v, `Sucursal desconocida: ${unidad || '(vacía)'}`]
  if (!['CHECKIN', 'CHECKOUT'].includes(tipo)) return [v, 'Tipo debe ser CHECKIN o CHECKOUT']
  if (!v.usuario || v.usuario.length > 30) return [v, 'Usuario obligatorio (máximo 30)']
  const docs = (hijo(m, 'Documentos')?.hijos || []).map(desenvolver)
  if (!docs.length) return [v, 'El movimiento no trae Documentos']
  if (docs.length > LIM.docs) return [v, `Máximo ${LIM.docs} documentos por movimiento`]
  let total = 0
  for (const [i, dn] of docs.entries()) {
    const folio = val(dn, 'Folio'), donde = `Documento ${folio || i + 1}`, items = (hijo(dn, 'Renglones')?.hijos || []).map(desenvolver)
    if (!folio || folio.length > 20) return [v, `${donde}: Folio obligatorio (máximo 20)`]
    if (v.docs.some((x) => x.folio === folio)) return [v, `${donde}: viene repetido en el movimiento`]
    if (!items.length) return [v, `${donde}: no trae renglones`]
    if ((total += items.length) > LIM.renglones) return [v, `Máximo ${LIM.renglones} renglones por movimiento`]
    const renglones = [], vistos = new Set()
    for (const r of items) {
      const num = val(r, 'NumRenglon'), cant = val(r, 'Cantidad'), en = `${donde}, renglón ${num || '?'}`
      const x = { num: Number(num), tipo: val(r, 'TipoProducto').toUpperCase(), clave: val(r, 'Clave'), mspn: val(r, 'Mspn').slice(0, 30) || null, desc: val(r, 'Descripcion').slice(0, 120), medida: val(r, 'Medida').slice(0, 30) || null, cant: Number(cant) }
      if (!/^\d{1,4}$/.test(num) || !x.num || vistos.has(x.num)) return [v, `${en}: NumRenglon debe ser único y mayor a cero`]
      if (!x.tipo || x.tipo.length > 20) return [v, `${en}: TipoProducto obligatorio`]
      if (!x.clave || x.clave.length > 20) return [v, `${en}: Clave obligatoria (máximo 20)`]
      if (!x.desc) return [v, `${en}: Descripcion obligatoria`]
      if (!/^\d{1,8}$/.test(cant) || !x.cant) return [v, `${en}: Cantidad debe ser un entero mayor a cero`]
      vistos.add(x.num)
      renglones.push(x)
    }
    v.docs.push({ folio, contraparte: val(dn, 'Contraparte').slice(0, 80) || null, renglones })
  }
  // Un pedido: la Zebra lo ve con su folio. Varios: un solo documento que se coteja y acomoda junto.
  v.folio = v.docs.length === 1 ? v.docs[0].folio : `${tipo === 'CHECKIN' ? 'REC' : 'SAL'}-${v.id}`
  return [v, null]
}

const guardar = db.transaction((v) => {
  const { lastInsertRowid: mid } = db.prepare('INSERT INTO erp_movimiento (id_consecutivo, sucursal, unidad, tipo, folio, fecha_programada, usuario, observaciones) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .run(v.id, v.suc, v.unidad, v.tipo, v.folio, v.fecha, v.usuario, v.obs)
  const doc = db.prepare('INSERT INTO erp_documento (movimiento_id, orden, folio, contraparte) VALUES (?, ?, ?, ?)')
  const ren = db.prepare('INSERT INTO erp_renglon (movimiento_id, orden, num, tipo_producto, clave, mspn, descripcion, medida, cantidad) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
  v.docs.forEach((d, i) => {
    doc.run(mid, i + 1, d.folio, d.contraparte)
    for (const r of d.renglones) ren.run(mid, i + 1, r.num, r.tipo, r.clave, r.mspn, r.desc, r.medida, r.cant)
  })
})

function recibir(m) {
  const [v, problema] = validar(m)
  const acuse = (estado, mensaje = '') => ['Acuse', [['IdConsecutivo', val(m, 'IdConsecutivo')], ['Sucursal', val(m, 'Sucursal')], ['Estado', estado], ['Mensaje', mensaje]]]
  if (problema) return acuse('RECHAZADO', problema)
  const ya = db.prepare('SELECT folio FROM erp_movimiento WHERE sucursal = ? AND id_consecutivo = ?').get(v.suc, v.id)
  if (ya) return acuse('DUPLICADO', ya.folio === v.folio ? 'Ya se había recibido' : `Ese IdConsecutivo ya se usó en esta sucursal (${ya.folio})`)
  const abierto = db.prepare("SELECT m.id_consecutivo FROM erp_documento d JOIN erp_movimiento m ON m.id = d.movimiento_id WHERE d.folio = ? AND m.tipo = ? AND m.sucursal = ? AND m.estado = 'recibido'")
  for (const d of v.docs) {
    const a = abierto.get(d.folio, v.tipo, v.suc)
    if (a) return acuse('RECHAZADO', `El folio ${d.folio} ya está en un movimiento abierto (IdConsecutivo ${a.id_consecutivo})`)
  }
  guardar(v)
  return acuse('RECIBIDO', v.docs.length > 1 ? `En piso se atiende como ${v.folio}` : '')
}

// ---- Resultado: lo que hicieron las Zebra con el movimiento ----
const MOV = { CHECKIN: 'ENTRADA', CHECKOUT: 'SALIDA' }
const sumaPor = (suc, doc, folio, tipo) => Object.fromEntries(db.prepare('SELECT clave, SUM(cantidad) n FROM movimiento WHERE sucursal = ? AND doc = ? AND folio = ? AND tipo = ? GROUP BY clave').all(suc, doc, folio, tipo).map((x) => [x.clave, x.n]))
// Reparte un total entre renglones de la misma clave en orden (pedido por pedido); el último se queda con lo que sobre
function repartir(total, topes) {
  let queda = total
  return topes.map((t, i) => { const n = i === topes.length - 1 ? queda : Math.min(t, Math.max(queda, 0)); queda -= n; return n })
}
console.assert(JSON.stringify(repartir(5, [2, 2])) === '[2,3]' && JSON.stringify(repartir(1, [2, 2])) === '[1,0]' && JSON.stringify(repartir(0, [3])) === '[0]', 'repartir')

function resultadoDe(m) {
  const doc = MOV[m.tipo], d = db.prepare('SELECT d.*, u1.usuario t_por, u2.usuario e_por FROM documento d LEFT JOIN usuario u1 ON u1.id = d.terminado_por LEFT JOIN usuario u2 ON u2.id = d.embarcado_por WHERE d.sucursal = ? AND d.tipo = ? AND d.folio = ?').get(m.sucursal, doc, m.folio)
  const fin = m.tipo === 'CHECKIN' ? d?.terminado_en : d?.embarcado_en
  if (!fin) return null // todavía se está trabajando en piso
  const hecho = sumaPor(m.sucursal, doc, m.folio, m.tipo === 'CHECKIN' ? 'RECIBIR' : 'EMBARCAR'), dan = sumaPor(m.sucursal, doc, m.folio, 'DANADA')
  const inicio = db.prepare('SELECT MIN(creado) f FROM movimiento WHERE sucursal = ? AND doc = ? AND folio = ?').get(m.sucursal, doc, m.folio).f
  const motivosDano = Object.fromEntries(db.prepare("SELECT clave, GROUP_CONCAT(DISTINCT motivo) m FROM movimiento WHERE sucursal = ? AND doc = ? AND folio = ? AND tipo = 'DANADA' GROUP BY clave").all(m.sucursal, doc, m.folio).map((x) => [x.clave, x.m]))
  const u = ubicaciones(m.sucursal)
  const lugar = (clave) => {
    if (m.tipo === 'CHECKOUT') return u.esp.emb?.codigo || 'EMBARQUE'
    const ac = db.prepare("SELECT destino FROM movimiento WHERE sucursal = ? AND tipo = 'ACOMODAR' AND clave = ? AND cantidad > 0 AND creado >= ? ORDER BY creado DESC, rowid DESC LIMIT 1").get(m.sucursal, clave, inicio || '')
    return ac?.destino || u.esp.rec?.codigo || 'RECEPCION'
  }
  const docs = db.prepare('SELECT * FROM erp_documento WHERE movimiento_id = ? ORDER BY orden').all(m.id)
  const renglones = db.prepare('SELECT * FROM erp_renglon WHERE movimiento_id = ? ORDER BY orden, num').all(m.id), out = []
  for (const clave of [...new Set(renglones.map((r) => r.clave))]) {
    const rs = renglones.filter((r) => r.clave === clave), fis = repartir(hecho[clave] || 0, rs.map((r) => r.cantidad)), ds = repartir(dan[clave] || 0, fis)
    rs.forEach((r, i) => {
      // Check-in: lo que llegó (buenas + dañadas) contra lo esperado. Check-out: lo que subió al camión contra lo esperado.
      const llego = fis[i]
      out.push({ orden: r.orden, num: r.num, clave, esperada: r.cantidad, real: m.tipo === 'CHECKIN' ? llego - ds[i] : llego, danadas: ds[i], dif: llego - r.cantidad, ubic: lugar(clave),
        nota: [ds[i] ? `Dañadas: ${motivosDano[clave]}` : '', llego !== r.cantidad && d.motivo ? d.motivo : ''].filter(Boolean).join('. ').slice(0, 120) })
    })
  }
  const sobrantes = Object.keys(hecho).filter((c) => hecho[c] > 0 && !renglones.some((r) => r.clave === c)) // llegó o salió algo que no venía en ningún documento
    .map((clave) => ({ num: 0, clave, esperada: 0, real: hecho[clave] - (m.tipo === 'CHECKIN' ? dan[clave] || 0 : 0), danadas: dan[clave] || 0, dif: hecho[clave], ubic: lugar(clave), nota: 'No venía en el movimiento' }))
  return { estado: !sobrantes.length && out.every((r) => !r.dif && !r.danadas) ? 'TERMINADO' : 'CON_DIFERENCIAS', inicio: inicio || fin, fin, atendio: (m.tipo === 'CHECKIN' ? d.t_por : d.e_por) || '',
    documentos: docs.map((x) => ({ folio: x.folio, renglones: out.filter((r) => r.orden === x.orden) })), sobrantes }
}

// Congela el resultado de lo que ya terminó en piso (lo que se entregue no cambia después)
function actualizar() {
  for (const m of db.prepare("SELECT * FROM erp_movimiento WHERE estado = 'recibido'").all()) {
    const r = resultadoDe(m)
    if (r) db.prepare("UPDATE erp_movimiento SET estado = 'terminado', resultado = ?, terminado_en = datetime('now', 'localtime') WHERE id = ? AND estado = 'recibido'").run(JSON.stringify(r), m.id)
  }
}

const nodoRenglon = (x) => [['NumRenglon', x.num], ['Clave', x.clave], ['CantidadEsperada', x.esperada], ['CantidadReal', x.real], ['Danadas', x.danadas], ['Diferencia', x.dif], ['Ubicacion', x.ubic], ['Nota', x.nota]]
const nodoResultado = (m) => {
  const r = JSON.parse(m.resultado)
  return ['Resultado', [['IdConsecutivo', m.id_consecutivo], ['Sucursal', m.unidad], ['Tipo', m.tipo], ['Estado', r.estado],
    ['FechaInicio', fechaXml(r.inicio)], ['FechaFin', fechaXml(r.fin)], ['Atendio', r.atendio],
    ['Documentos', r.documentos.map((d) => ['Documento', [['Folio', d.folio], ['Renglones', d.renglones.map((x) => ['Renglon', nodoRenglon(x)])]]])],
    ['Sobrantes', r.sobrantes.map((x) => ['Sobrante', nodoRenglon(x)])]]]
}
const porEntregar = (extra = '') => db.prepare(`SELECT * FROM erp_movimiento WHERE estado = 'terminado' AND confirmado_en IS NULL ${extra} ORDER BY terminado_en, id LIMIT 50`).all()

// ---- Paso 4: el WMS le manda los resultados al web service del ERP ----
// WMS_ERP_AVISO_URL: dirección del web service (procedimiento WmsRecibirResultados expuesto como web service)
// WMS_ERP_AVISO_NS: namespace de la KB del ERP · WMS_ERP_AVISO_PROC: nombre del procedimiento si no es WmsRecibirResultados
const ACEPTADO = new Set(['CONFIRMADO', 'RECIBIDO', 'APLICADO', 'OK'])
let avisando = false
export async function avisarResultados() {
  const url = process.env.WMS_ERP_AVISO_URL, clave = process.env.WMS_ERP_CLAVE
  if (!url || !clave || avisando) return { enviados: 0 }
  avisando = true
  try {
    actualizar()
    const lista = porEntregar("AND (siguiente_intento IS NULL OR siguiente_intento <= datetime('now', 'localtime'))")
    if (!lista.length) return { enviados: 0 }
    const ns = process.env.WMS_ERP_AVISO_NS || NS, proc = process.env.WMS_ERP_AVISO_PROC || 'WmsRecibirResultados'
    // El resultado va como texto XML (lo lee &Resultados.FromXml() del lado del ERP): no depende de cómo GeneXus nombre los parámetros SDT
    const interno = `<WmsResultados xmlns="${esc(ns)}">${lista.map((m) => nodo(nodoResultado(m))).join('')}</WmsResultados>`
    const acuses = new Map(), acuseDe = (m) => acuses.get(`${m.sucursal}|${m.id_consecutivo}`) || acuses.get(`|${m.id_consecutivo}`)
    let falla = ''
    try {
      const r = await fetch(url, { method: 'POST', signal: AbortSignal.timeout(30e3),
        headers: { 'Content-Type': 'text/xml; charset=utf-8', SOAPAction: `"${ns}action/A${proc.toUpperCase()}.Execute"` },
        body: sobre(`<${proc}.Execute xmlns="${esc(ns)}"><Clave>${esc(clave)}</Clave><Resultados>${esc(interno)}</Resultados></${proc}.Execute>`) })
      const x = leerXml(await r.text()), fault = buscar(x, 'faultstring')[0]
      if (fault) throw new Error(fault.texto.trim())
      if (!r.ok) throw new Error(`El ERP respondió ${r.status}`)
      const resp = buscar(x, 'respuesta')[0]?.texto.trim()
      for (const a of buscar(resp ? leerXml(resp) : x, 'acuse')) acuses.set(`${sucursalDe(val(a, 'Sucursal')) || ''}|${Number(val(a, 'IdConsecutivo'))}`, [val(a, 'Estado').toUpperCase(), val(a, 'Mensaje')])
      if (!acuses.size) throw new Error('El ERP no regresó acuses')
    } catch (e) { falla = String(e.message || e).slice(0, 200) }
    db.transaction(() => {
      for (const m of lista) {
        const [estado, mensaje] = acuseDe(m) || []
        if (ACEPTADO.has(estado)) db.prepare("UPDATE erp_movimiento SET confirmado_en = datetime('now', 'localtime'), ultimo_error = NULL WHERE id = ?").run(m.id)
        else db.prepare(`UPDATE erp_movimiento SET intentos = intentos + 1, ultimo_error = ?, siguiente_intento = datetime('now', 'localtime', '+' || MIN(1 << intentos, 60) || ' minutes') WHERE id = ?`)
          .run(falla || `${estado || 'Sin acuse'}${mensaje ? `: ${mensaje}` : ''}`.slice(0, 200), m.id)
      }
    })()
    return { enviados: lista.length, aceptados: lista.filter((m) => ACEPTADO.has(acuseDe(m)?.[0])).length, falla }
  } finally { avisando = false }
}
export function iniciarAvisos() {
  setInterval(() => avisarResultados().catch((e) => console.error('Aviso de resultados:', e)), 60e3).unref()
}

// ---- Lo que ve la Zebra: movimientos que el ERP mandó (los de varios pedidos, como uno solo) ----
export function conErp(d, suc) {
  if (!d) return d
  // Los terminados siguen visibles unos días para que no reaparezcan sus pedidos sueltos
  const movs = db.prepare("SELECT * FROM erp_movimiento WHERE sucursal = ? AND estado <> 'cancelado' AND recibido_en >= datetime('now', 'localtime', '-7 days')").all(suc)
  if (!movs.length) return d
  const docsDe = db.prepare('SELECT * FROM erp_documento WHERE movimiento_id = ? ORDER BY orden'), renDe = db.prepare('SELECT * FROM erp_renglon WHERE movimiento_id = ? ORDER BY orden, num')
  const lista = movs.map((m) => [m, docsDe.all(m.id)]), ocultar = new Set(lista.flatMap(([, ds]) => (ds.length > 1 ? ds.map((x) => x.folio) : [])))
  const ya = new Set([...d.entradas, ...d.salidas].map((x) => x.folio))
  const articulos = { ...d.articulos }, entradas = d.entradas.filter((x) => !ocultar.has(x.folio)), salidas = d.salidas.filter((x) => !ocultar.has(x.folio))
  for (const [m, ds] of lista) {
    if (ya.has(m.folio)) continue // un solo pedido que ya viene en los datos de la sucursal
    const rs = renDe.all(m.id), entra = m.tipo === 'CHECKIN'
    for (const r of rs) articulos[r.clave] ||= { clave: r.clave, desc: r.descripcion, mspn: r.mspn || '', medida: r.medida || '', tipo: r.tipo_producto, llanta: r.tipo_producto === 'LLANTA' }
    const doc = { folio: m.folio, tipo: ds.length > 1 ? `${entra ? 'Recepción' : 'Salida'} de ${ds.length} pedidos: ${ds.map((x) => x.folio).join(', ')}` : entra ? 'Pedido a proveedor' : 'Traspaso saliente',
      origen: [...new Set(ds.map((x) => x.contraparte).filter(Boolean))].join(' / '), llegada: String(m.fecha_programada || m.recibido_en).slice(0, 10),
      estado: m.estado === 'recibido' ? (entra ? 'Por recibir' : 'Por surtir') : entra ? 'Recibido' : 'Embarcado', anden: '—', erp: 'intercambio',
      lineas: rs.map((r) => ({ clave: r.clave, virtual: r.cantidad, fisico: 0, dot: null, ubic: null })) }
    ;(entra ? entradas : salidas).unshift(doc)
  }
  return { ...d, articulos, entradas, salidas }
}

// ---- Web service SOAP (document/literal) que consume el ERP ----
// Cada <Id> trae IdConsecutivo y Sucursal; sin Sucursal se acepta solo si ese número existe en una sola sucursal
function porIds(x, accion) {
  const ids = buscar(hijo(x, 'Ids') || x, 'id').map(desenvolver).map((n) => ({ id: val(n, 'IdConsecutivo'), unidad: val(n, 'Sucursal') })).filter((i) => i.id)
  if (!ids.length || ids.length > 500) return { error: 'Manda de 1 a 500 IdConsecutivo' }
  return { lista: ids.map((i) => {
    const ms = db.prepare('SELECT * FROM erp_movimiento WHERE id_consecutivo = ?').all(Number(i.id)), suc = sucursalDe(i.unidad)
    const m = i.unidad ? ms.find((x) => x.sucursal === suc) : ms.length === 1 ? ms[0] : null
    const r = !i.unidad && ms.length > 1 ? [['Estado', 'RECHAZADO'], ['Mensaje', 'Ese IdConsecutivo existe en varias sucursales; manda también la Sucursal']]
      : !m ? [['Estado', 'RECHAZADO'], ['Mensaje', 'No existe ese IdConsecutivo en esa sucursal']] : accion(m)
    return ['Acuse', [['IdConsecutivo', i.id], ['Sucursal', i.unidad || m?.unidad || ''], ...r]]
  }) }
}
const OPS = {
  EnviarMovimientos: { sale: 'Acuses', hacer: (x) => {
    const movs = buscar(hijo(x, 'Movimientos') || x, 'movimiento').map(desenvolver)
    if (!movs.length) return { error: 'No vino ningún Movimiento' }
    if (movs.length > LIM.mov) return { error: `Máximo ${LIM.mov} movimientos por envío` }
    return { lista: movs.map(recibir) }
  } },
  ConsultarResultados: { sale: 'Resultados', hacer: () => { actualizar(); return { lista: porEntregar().map(nodoResultado) } } },
  ConfirmarResultados: { sale: 'Acuses', hacer: (x) => porIds(x, (m) => {
    if (m.estado !== 'terminado') return [['Estado', 'RECHAZADO'], ['Mensaje', m.estado === 'cancelado' ? 'Está cancelado' : 'Todavía no se termina en piso']]
    db.prepare("UPDATE erp_movimiento SET confirmado_en = COALESCE(confirmado_en, datetime('now', 'localtime')) WHERE id = ?").run(m.id)
    return [['Estado', 'CONFIRMADO'], ['Mensaje', '']]
  }) },
  CancelarMovimientos: { sale: 'Acuses', hacer: (x) => porIds(x, (m) => {
    if (m.estado === 'cancelado') return [['Estado', 'CANCELADO'], ['Mensaje', 'Ya estaba cancelado']]
    const empezado = db.prepare('SELECT 1 FROM movimiento WHERE sucursal = ? AND doc = ? AND folio = ? LIMIT 1').get(m.sucursal, MOV[m.tipo], m.folio)
    if (m.estado !== 'recibido' || empezado) return [['Estado', 'RECHAZADO'], ['Mensaje', 'Ya se empezó a atender en piso; no se puede cancelar']]
    db.prepare("UPDATE erp_movimiento SET estado = 'cancelado', cancelado_en = datetime('now', 'localtime') WHERE id = ?").run(m.id)
    return [['Estado', 'CANCELADO'], ['Mensaje', '']]
  }) },
}

function wsdl(url) {
  const s = (n, t = 'xs:string', opc) => `<xs:element name="${n}" type="${t}"${opc ? ' minOccurs="0"' : ''}/>`
  const tipo = (n, ...campos) => `<xs:complexType name="${n}"><xs:sequence>${campos.join('')}</xs:sequence></xs:complexType>`
  const arr = (n, item, t) => tipo(n, `<xs:element name="${item}" type="tns:${t}" minOccurs="0" maxOccurs="unbounded"/>`)
  const ren = [s('NumRenglon', 'xs:int'), s('Clave'), s('CantidadEsperada', 'xs:int'), s('CantidadReal', 'xs:int'), s('Danadas', 'xs:int'), s('Diferencia', 'xs:int'), s('Ubicacion'), s('Nota')]
  const op = (n, entra, sale) => `<xs:element name="${n}"><xs:complexType><xs:sequence>${entra}</xs:sequence></xs:complexType></xs:element><xs:element name="${n}Response"><xs:complexType><xs:sequence>${sale}${s('Error')}</xs:sequence></xs:complexType></xs:element>`
  const ops = Object.keys(OPS)
  return `<?xml version="1.0" encoding="UTF-8"?>
<wsdl:definitions name="WmsIntercambio" targetNamespace="${NS}" xmlns:tns="${NS}" xmlns:wsdl="http://schemas.xmlsoap.org/wsdl/" xmlns:soap="http://schemas.xmlsoap.org/wsdl/soap/" xmlns:xs="http://www.w3.org/2001/XMLSchema">
<wsdl:types><xs:schema targetNamespace="${NS}" elementFormDefault="qualified">
${tipo('Renglon', s('NumRenglon', 'xs:int'), s('TipoProducto'), s('Clave'), s('Mspn', undefined, 1), s('Descripcion'), s('Medida', undefined, 1), s('Cantidad', 'xs:int'))}
${arr('ArrayOfRenglon', 'Renglon', 'Renglon')}
${tipo('Documento', s('Folio'), s('Contraparte', undefined, 1), s('Renglones', 'tns:ArrayOfRenglon'))}
${arr('ArrayOfDocumento', 'Documento', 'Documento')}
${tipo('Movimiento', s('IdConsecutivo', 'xs:long'), s('Sucursal'), s('Tipo'), s('FechaProgramada', 'xs:dateTime', 1), s('Usuario'), s('Observaciones', undefined, 1), s('Documentos', 'tns:ArrayOfDocumento'))}
${arr('ArrayOfMovimiento', 'Movimiento', 'Movimiento')}
${tipo('Acuse', s('IdConsecutivo', 'xs:long'), s('Sucursal'), s('Estado'), s('Mensaje'))}
${arr('ArrayOfAcuse', 'Acuse', 'Acuse')}
${tipo('RenglonResultado', ...ren)}
${arr('ArrayOfRenglonResultado', 'Renglon', 'RenglonResultado')}
${arr('ArrayOfSobrante', 'Sobrante', 'RenglonResultado')}
${tipo('DocumentoResultado', s('Folio'), s('Renglones', 'tns:ArrayOfRenglonResultado'))}
${arr('ArrayOfDocumentoResultado', 'Documento', 'DocumentoResultado')}
${tipo('Resultado', s('IdConsecutivo', 'xs:long'), s('Sucursal'), s('Tipo'), s('Estado'), s('FechaInicio', 'xs:dateTime'), s('FechaFin', 'xs:dateTime'), s('Atendio'), s('Documentos', 'tns:ArrayOfDocumentoResultado'), s('Sobrantes', 'tns:ArrayOfSobrante'))}
${arr('ArrayOfResultado', 'Resultado', 'Resultado')}
${tipo('Id', s('IdConsecutivo', 'xs:long'), s('Sucursal', undefined, 1))}
${arr('ArrayOfId', 'Id', 'Id')}
${op('EnviarMovimientos', s('Clave') + s('Movimientos', 'tns:ArrayOfMovimiento'), s('Acuses', 'tns:ArrayOfAcuse'))}
${op('ConsultarResultados', s('Clave'), s('Resultados', 'tns:ArrayOfResultado'))}
${op('ConfirmarResultados', s('Clave') + s('Ids', 'tns:ArrayOfId'), s('Acuses', 'tns:ArrayOfAcuse'))}
${op('CancelarMovimientos', s('Clave') + s('Ids', 'tns:ArrayOfId'), s('Acuses', 'tns:ArrayOfAcuse'))}
</xs:schema></wsdl:types>
${ops.map((n) => `<wsdl:message name="${n}SoapIn"><wsdl:part name="parameters" element="tns:${n}"/></wsdl:message><wsdl:message name="${n}SoapOut"><wsdl:part name="parameters" element="tns:${n}Response"/></wsdl:message>`).join('\n')}
<wsdl:portType name="WmsIntercambioSoapPort">${ops.map((n) => `<wsdl:operation name="${n}"><wsdl:input message="tns:${n}SoapIn"/><wsdl:output message="tns:${n}SoapOut"/></wsdl:operation>`).join('')}</wsdl:portType>
<wsdl:binding name="WmsIntercambioSoapBinding" type="tns:WmsIntercambioSoapPort"><soap:binding style="document" transport="http://schemas.xmlsoap.org/soap/http"/>${ops.map((n) => `<wsdl:operation name="${n}"><soap:operation soapAction="${NS}action/${n}" style="document"/><wsdl:input><soap:body use="literal"/></wsdl:input><wsdl:output><soap:body use="literal"/></wsdl:output></wsdl:operation>`).join('')}</wsdl:binding>
<wsdl:service name="WmsIntercambio"><wsdl:port name="WmsIntercambioSoapPort" binding="tns:WmsIntercambioSoapBinding"><soap:address location="${esc(url)}"/></wsdl:port></wsdl:service>
</wsdl:definitions>`
}

export function rutasErp(r) {
  r.get('/erp/ws', (q, res) => res.type('text/xml; charset=utf-8').send(wsdl(`${q.protocol}://${q.get('host')}${q.baseUrl}/erp/ws`)))
  r.post('/erp/ws', express.text({ type: () => true, limit: '5mb' }), (q, res) => {
    const enviar = (code, cuerpo) => res.status(code).type('text/xml; charset=utf-8').send(sobre(cuerpo))
    // Bitácora (datos/servidor.log): cada llamada del ERP con su resultado, para revisar el intercambio sin tocar nada. Nunca la clave.
    const anotar = (txt) => console.log(`${new Date().toLocaleString('sv-SE')} erp/ws ${q.ip} ${txt}`)
    const falla = (msg) => { anotar(`RECHAZADA: ${msg}`); return enviar(500, `<soap:Fault><faultcode>soap:Client</faultcode><faultstring>${esc(msg)}</faultstring></soap:Fault>`) }
    // Copia de la última llamada para revisar lo que mandó el ERP; la clave se tapa
    const clave = process.env.WMS_ERP_CLAVE
    fs.writeFile(new URL('./datos/erp-ultima-llamada.xml', import.meta.url), clave ? String(q.body || '').split(clave).join('(oculta)') : String(q.body || ''), () => {})
    let x
    try { x = leerXml(String(q.body || '')) } catch (e) { return falla(e.message) }
    const op = (buscar(x, 'body')[0] || x).hijos[0], nombre = Object.keys(OPS).find((n) => n.toLowerCase() === local(op?.nombre || ''))
    if (!nombre) return falla(`Operación desconocida: ${op?.nombre || '(ninguna)'}`)
    const problema = problemaClave(val(op, 'Clave') || q.get('x-clave-erp')), { lista = [], error = '' } = problema ? { error: problema } : OPS[nombre].hacer(op)
    anotar(`${nombre}: ${error ? `error "${error}"${error === 'Clave incorrecta' ? `, ${pistaClave(val(op, 'Clave') || q.get('x-clave-erp'))}${val(op, 'Clave') ? '' : `; campos recibidos: ${op.hijos.map((h) => h.nombre).join(', ') || '(ninguno)'}`}` : ''}` : `ok, ${lista.length} ${lista.length === 1 ? 'elemento' : 'elementos'}${lista.filter(([n]) => n === 'Acuse').map(([, c]) => { const x = Object.fromEntries(c); return ` | Id ${x.IdConsecutivo || '?'}${x.Sucursal ? ` ${x.Sucursal}` : ''}: ${x.Estado}${x.Mensaje ? ` (${x.Mensaje})` : ''}` }).join('')}`}`)
    enviar(200, `<${nombre}Response xmlns="${NS}">${nodo([OPS[nombre].sale, lista])}${nodo(['Error', error])}</${nombre}Response>`)
  })
}
