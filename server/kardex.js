// Kardex del WMS: cada movimiento se registra junto con la existencia por ubicación, en una sola transacción.
import { db } from './db.js'

export class Rechazo extends Error { constructor(code, m) { super(m); this.code = code } }
export const hay = (suc, ubic, clave) => db.prepare('SELECT cantidad FROM existencia WHERE sucursal = ? AND ubicacion = ? AND clave = ?').get(suc, ubic, clave)?.cantidad || 0
export const existenciaDe = (suc) => db.prepare('SELECT ubicacion, clave, cantidad FROM existencia WHERE sucursal = ? AND cantidad > 0').all(suc)
export const yaRegistrado = (uuid) => !!db.prepare('SELECT 1 FROM movimiento WHERE uuid = ?').get(uuid)
export const uuidValido = (u) => /^[A-Za-z0-9-]{8,64}$/.test(String(u || ''))

// Pasa n piezas de origen a destino (cualquiera puede ser null); n negativo regresa. Nunca deja existencia negativa.
export function mover(suc, clave, n, origen, destino, nombres) {
  for (const [u, signo] of [[origen, -1], [destino, 1]]) {
    if (!u) continue
    const queda = hay(suc, u, clave) + signo * n
    if (queda < 0) throw new Rechazo(409, `En ${nombres?.get(u)?.nombre || u} no hay ${Math.abs(n)} de ${clave}`)
    db.prepare('INSERT INTO existencia (sucursal, ubicacion, clave, cantidad) VALUES (?, ?, ?, ?) ON CONFLICT DO UPDATE SET cantidad = excluded.cantidad').run(suc, u, clave, queda)
  }
}
export function insertar(q, m) {
  db.prepare('INSERT INTO movimiento (uuid, sucursal, tipo, clave, cantidad, origen, destino, folio, doc, motivo, fuera_doc, usuario_id, dispositivo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(m.uuid, q.u.sucursal, m.tipo, m.clave, m.cantidad, m.origen || null, m.destino || null, m.folio || null, m.doc || null, m.motivo || null, m.fuera ? 1 : 0, q.u.id, String(q.get('user-agent') || '').slice(0, 120))
}
export const registrar = db.transaction((q, m, nombres) => { insertar(q, m); mover(q.u.sucursal, m.clave, m.cantidad, m.origen, m.destino, nombres) })

export const art = (a) => a && { clave: a.clave, desc: a.desc, medida: a.medida || '', marca: a.marca || '', mspn: a.mspn || '', rin: a.rin || null }
