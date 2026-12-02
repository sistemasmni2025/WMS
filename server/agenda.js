// Agenda de trabajo: lo que se programa a mano (citas de embarque, recepciones, conteos…) y lo que ya se sabe
// del ERP y de las Zebra (pedidos facturados, traspasos en camino, salidas, cotejos y embarques terminados).
// shortcut: la plataforma aún no tiene login; quién programa se manda como texto (`por`). Con login, sale de la sesión.
import { db } from './db.js'
import { datosDe, esSucursal, lugar } from './datos.js'

db.exec(`CREATE TABLE IF NOT EXISTS agenda_evento (
  id INTEGER PRIMARY KEY, sucursal TEXT NOT NULL, tipo TEXT NOT NULL, titulo TEXT NOT NULL,
  inicio TEXT NOT NULL, fin TEXT, todo_dia INTEGER NOT NULL DEFAULT 0, folio TEXT, responsable TEXT, notas TEXT,
  estado TEXT NOT NULL DEFAULT 'programado' CHECK (estado IN ('programado', 'hecho', 'cancelado')),
  creado_por TEXT, creado TEXT NOT NULL DEFAULT (datetime('now', 'localtime')), actualizado TEXT)`)
db.exec('CREATE INDEX IF NOT EXISTS agenda_suc ON agenda_evento (sucursal, inicio)')

export const TIPOS_AGENDA = ['Recepción', 'Embarque', 'Salida', 'Traspaso', 'Conteo cíclico', 'Acomodo', 'Mantenimiento', 'Otro']
const FECHA = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2})?)?$/
const fecha = (f) => String(f || '').slice(0, 10)
const dentro = (f, d, h) => (!d || f >= d) && (!h || f <= h)

// Lo que ya pasó o está por pasar según el ERP y el WMS (solo lectura; no se edita desde la agenda)
function automaticos(suc, desde, hasta) {
  const d = datosDe(suc), out = []
  if (!d) return out
  const add = (e) => { if (e.inicio && FECHA.test(e.inicio) && dentro(fecha(e.inicio), desde, hasta)) out.push({ origen: 'erp', editable: false, todoDia: true, ...e }) }
  for (const x of d.entradas) {
    const piezas = x.lineas.reduce((t, l) => t + l.virtual, 0), lug = lugar(x.origen)
    const fac = /^Factura (\d{4}-\d{2}-\d{2})/.exec(x.llegada || '')?.[1]
    if (/roveedor/.test(x.tipo)) {
      if (x.estado === 'Por recibir' && fac && fac >= '2000') add({ id: `erp-fac-${x.folio}`, tipo: 'Pedido facturado', titulo: `${lug}: ${x.folio} facturado (${piezas} pzas)`, piezas, inicio: fac, folio: x.folio, enlace: `#/entradas/${x.folio}` })
      else if (x.estado !== 'Por recibir') add({ id: `erp-rec-${x.folio}`, tipo: 'Recibido', titulo: `Se recibió ${x.folio} de ${lug} (${piezas} pzas)`, piezas, inicio: fecha(x.llegada), folio: x.folio, enlace: `#/entradas/${x.folio}` })
    } else if (/raspaso/.test(x.tipo)) {
      if (x.estado === 'Por recibir' || /parcial/i.test(x.estado)) add({ id: `erp-cam-${x.folio}`, tipo: 'En camino', titulo: `Llega de ${lug}: ${x.folio} (${piezas} pzas)`, piezas, inicio: fecha(x.enviado || x.llegada), folio: x.folio, enlace: `#/traspasos/e-${x.folio}` })
      else add({ id: `erp-rec-${x.folio}`, tipo: 'Recibido', titulo: `Se recibió ${x.folio} de ${lug} (${piezas} pzas)`, piezas, inicio: fecha(x.llegada), folio: x.folio, enlace: `#/traspasos/e-${x.folio}` })
    }
  }
  for (const x of d.salidas) {
    if (x.estado === 'Cancelado') continue
    const piezas = x.lineas.reduce((t, l) => t + l.virtual, 0), lug = lugar(x.origen)
    add({ id: `erp-sal-${x.folio}`, tipo: /Generado/.test(x.estado) ? 'Por surtir' : 'Salió', titulo: `${/Generado/.test(x.estado) ? 'Por surtir' : 'Salió'} a ${lug}: ${x.folio} (${piezas} pzas)`, piezas, inicio: fecha(x.llegada), folio: x.folio, enlace: `#/traspasos/s-${x.folio}` })
  }
  // Lo que se hizo con las Zebra
  for (const x of db.prepare('SELECT tipo, folio, terminado_en, resultado, embarcado_en FROM documento WHERE sucursal = ?').all(suc)) {
    const ruta = `#/${x.tipo === 'ENTRADA' ? 'entradas' : 'salidas'}/${x.folio}`
    if (x.terminado_en && dentro(fecha(x.terminado_en), desde, hasta)) out.push({ id: `wms-fin-${x.tipo}-${x.folio}`, origen: 'wms', editable: false, todoDia: false, tipo: 'Cotejo terminado', titulo: `Cotejo ${x.folio} ${x.resultado || ''}`.trim(), inicio: x.terminado_en.replace(' ', 'T'), folio: x.folio, enlace: ruta })
    if (x.embarcado_en && dentro(fecha(x.embarcado_en), desde, hasta)) out.push({ id: `wms-emb-${x.folio}`, origen: 'wms', editable: false, todoDia: false, tipo: 'Embarcado', titulo: `Embarque cerrado ${x.folio}`, inicio: x.embarcado_en.replace(' ', 'T'), folio: x.folio, enlace: `#/traspasos/s-${x.folio}` })
  }
  return out
}

const programado = (r) => ({ id: r.id, origen: 'agenda', editable: r.estado === 'programado', tipo: r.tipo, titulo: r.titulo, inicio: r.inicio, fin: r.fin, todoDia: !!r.todo_dia,
  folio: r.folio, responsable: r.responsable, notas: r.notas, estado: r.estado, creadoPor: r.creado_por, creado: r.creado, actualizado: r.actualizado,
  enlace: null }) // la plataforma busca el folio en entradas y salidas

function validar(b, parcial) {
  const e = {}
  if (!parcial || b.tipo !== undefined) { if (!TIPOS_AGENDA.includes(b.tipo)) return [null, `Tipo: ${TIPOS_AGENDA.join(', ')}`]; e.tipo = b.tipo }
  if (!parcial || b.titulo !== undefined) { const t = String(b.titulo || '').trim(); if (!t || t.length > 120) return [null, 'Escribe un título (máximo 120 letras)']; e.titulo = t }
  if (!parcial || b.inicio !== undefined) { if (!FECHA.test(String(b.inicio || ''))) return [null, 'Fecha de inicio no válida']; e.inicio = b.inicio }
  if (b.fin !== undefined) { if (b.fin && !FECHA.test(String(b.fin))) return [null, 'Fecha de fin no válida']; e.fin = b.fin || null }
  if (e.inicio && e.fin && e.fin < e.inicio) return [null, 'El fin no puede ser antes del inicio']
  if (b.todoDia !== undefined) e.todo_dia = b.todoDia ? 1 : 0
  for (const k of ['folio', 'responsable', 'notas']) if (b[k] !== undefined) e[k] = b[k] ? String(b[k]).slice(0, k === 'notas' ? 500 : 60) : null
  if (b.estado !== undefined) { if (!['programado', 'hecho', 'cancelado'].includes(b.estado)) return [null, 'Estado no válido']; e.estado = b.estado }
  return [e, null]
}

export function rutasAgenda(r, { err }) {
  r.get('/agenda/:sucursal', (q, res) => {
    const suc = q.params.sucursal
    if (!esSucursal(suc)) return err(res, 404, 'Sucursal desconocida')
    const desde = q.query.desde ? fecha(q.query.desde) : null, hasta = q.query.hasta ? fecha(q.query.hasta) : null
    const prog = db.prepare(`SELECT * FROM agenda_evento WHERE sucursal = ? AND estado != 'cancelado' ${desde ? 'AND substr(COALESCE(fin, inicio), 1, 10) >= ?' : ''} ${hasta ? 'AND substr(inicio, 1, 10) <= ?' : ''} ORDER BY inicio`)
      .all(...[suc, desde, hasta].filter(Boolean)).map(programado)
    // Folios que ya tienen cita (en cualquier fecha): la plataforma ya no los ofrece en "Por agendar"
    const agendados = db.prepare(`SELECT DISTINCT folio FROM agenda_evento WHERE sucursal = ? AND estado != 'cancelado' AND folio IS NOT NULL`).all(suc).map((r) => r.folio)
    // Citas cuya fecha ya pasó y siguen "programado": pendientes de seguimiento
    const ahora = new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 16)
    const vencidos = db.prepare(`SELECT * FROM agenda_evento WHERE sucursal = ? AND estado = 'programado'
      AND ((todo_dia = 1 AND substr(COALESCE(fin, inicio), 1, 10) < ?) OR (todo_dia = 0 AND COALESCE(fin, inicio) < ?)) ORDER BY inicio DESC`).all(suc, ahora.slice(0, 10), ahora).map(programado)
    res.json({ tipos: TIPOS_AGENDA, eventos: [...prog, ...automaticos(suc, desde, hasta)], agendados, vencidos })
  })

  r.post('/agenda/:sucursal', (q, res) => {
    const suc = q.params.sucursal
    if (!esSucursal(suc)) return err(res, 404, 'Sucursal desconocida')
    const [e, error] = validar(q.body || {}, false)
    if (error) return err(res, 400, error)
    const { lastInsertRowid } = db.prepare('INSERT INTO agenda_evento (sucursal, tipo, titulo, inicio, fin, todo_dia, folio, responsable, notas, creado_por) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(suc, e.tipo, e.titulo, e.inicio, e.fin ?? null, e.todo_dia ?? 0, e.folio ?? null, e.responsable ?? null, e.notas ?? null, String(q.body?.por || '').slice(0, 60) || null)
    res.json(programado(db.prepare('SELECT * FROM agenda_evento WHERE id = ?').get(lastInsertRowid)))
  })

  // Editar, mover (arrastrar en el calendario), marcar como hecho o cancelar. Nada se borra.
  r.put('/agenda/evento/:id', (q, res) => {
    const actual = db.prepare('SELECT * FROM agenda_evento WHERE id = ?').get(Number(q.params.id))
    if (!actual) return err(res, 404, 'No existe ese evento')
    const [e, error] = validar(q.body || {}, true)
    if (error) return err(res, 400, error)
    const fin = e.fin !== undefined ? e.fin : actual.fin, ini = e.inicio || actual.inicio
    if (fin && fin < ini) return err(res, 400, 'El fin no puede ser antes del inicio')
    const campos = Object.keys(e)
    if (campos.length) db.prepare(`UPDATE agenda_evento SET ${campos.map((k) => `${k} = ?`).join(', ')}, actualizado = datetime('now', 'localtime') WHERE id = ?`).run(...campos.map((k) => e[k]), actual.id)
    res.json(programado(db.prepare('SELECT * FROM agenda_evento WHERE id = ?').get(actual.id)))
  })
}
