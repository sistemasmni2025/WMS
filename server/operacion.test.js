// Contar, Embarcar, historial y supervisión, con base en memoria y datos reales de BCE:  npm test
process.env.WMS_DB = ':memory:'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'

const { db } = await import('./db.js')
const { hashPin } = await import('./pin.js')
const { crearApp } = await import('./app.js')
const { datosDe } = await import('./datos.js')

db.prepare('INSERT INTO usuario (sucursal, usuario, nombre, pin) VALUES (?, ?, ?, ?)').run('BCE', 'prueba', 'Operador de prueba', hashPin('4321'))
const srv = crearApp().listen(0)
const base = `http://127.0.0.1:${srv.address().port}/wms/api`
let token
const api = async (m, p, body) => {
  const r = await fetch(base + p, { method: m, headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) }, body: body && JSON.stringify(body) })
  return { s: r.status, j: await r.json() }
}
const id = () => crypto.randomUUID()

test('contar con aprobación, embarcar, historial y supervisión', async (t) => {
  t.after(() => srv.close())
  const d = datosDe('BCE')
  const sal = d.salidas.find((x) => x.lineas.length && d.articulos[x.lineas[0].clave]?.medida)
  const a = d.articulos[sal.lineas[0].clave], esp = sal.lineas.filter((l) => l.clave === a.clave).reduce((s, l) => s + l.virtual, 0)
  const ent = d.entradas.find((x) => x.lineas.length)
  await api('PUT', '/layout/BCE', { plano: { elementos: [
    { tipo: 'zona', uso: 'recepcion', codigo: 'REC', x: 0, y: 0, w: 10, h: 6, rot: 0 },
    { tipo: 'zona', uso: 'embarque', codigo: 'EMB', x: 12, y: 0, w: 10, h: 6, rot: 0 },
    { tipo: 'zona', uso: 'almacenaje', codigo: 'J', x: 0, y: 10, w: 7, h: 30, rot: 0, pisos: 1, filas: 6, cols: 1, capSeccion: 40, altoPila: 2, guardaMedidas: { tipo: 'cualquiera', valores: [] } },
  ] } })
  token = (await api('POST', '/auth/login', { sucursal: 'BCE', usuario: 'prueba', pin: '4321' })).j.token

  // Llegan llantas (como sobrante de una entrada) y se acomodan en J-L01
  await api('POST', '/cotejo/escaneo', { uuid: id(), tipo: 'entrada', folio: ent.folio, codigo: a.clave, cantidad: esp + 2, forzar: true })
  const tarea = (await api('GET', '/acomodo')).j.tareas.find((x) => x.clave === a.clave)
  assert.equal((await api('POST', '/acomodo', { uuid: id(), clave: a.clave, cantidad: tarea.cantidad, destino: 'BCE-J-L01' })).s, 200)
  assert.equal((await api('GET', `/articulos/codigo/${encodeURIComponent(a.clave)}`)).j.articulo.clave, a.clave)

  // Levantamiento: el primer conteo del lote carga la existencia (sin aprobación); un segundo conteo se rechaza
  const info = (await api('GET', '/conteo/BCE-J-L01')).j
  assert.equal(info.nombre, 'Zona J, lote 1'); assert.equal(info.sistema, undefined); assert.equal(info.modo, 'arranque')
  const c1 = (await api('POST', '/conteo', { uuid: id(), ubicacion: 'BCE-J-L01', lineas: [{ clave: a.clave, contado: esp + 2 }] })).j
  assert.equal(c1.tipo, 'arranque'); assert.equal(c1.estado, 'aprobado')
  const l2 = (await api('POST', '/conteo', { uuid: id(), ubicacion: 'BCE-J-L02', lineas: [{ clave: a.clave, contado: 3 }] })).j // lote vacío en el sistema: carga 3
  assert.equal(l2.lineas[0].diferencia, 3)
  assert.equal((await api('GET', '/ubicaciones/BCE-J-L02')).j.contenido[0].cantidad, 3)
  assert.equal((await api('GET', '/conteo/BCE-J-L01')).j.modo, 'cerrado')
  assert.equal((await api('POST', '/conteo', { uuid: id(), ubicacion: 'BCE-J-L01', lineas: [] })).s, 409)
  const lev = (await api('GET', '/levantamiento/BCE')).j
  assert.equal(lev.total, 6); assert.equal(lev.levantados, 2); assert.equal(lev.pendientes.length, 4)
  // Reconteo solo si el jefe reabre el lote; con diferencia espera aprobación
  assert.equal((await api('POST', '/conteos/lote/BCE/BCE-J-L01/reabrir', { por: 'Jefe' })).s, 200)
  const c2 = (await api('POST', '/conteo', { uuid: id(), ubicacion: 'BCE-J-L01', lineas: [{ clave: a.clave, contado: esp + 1 }] })).j
  assert.equal(c2.estado, 'por aprobar'); assert.equal(c2.lineas[0].diferencia, -1)
  assert.equal((await api('GET', '/conteos/BCE?estado=por%20aprobar')).j.length, 1)
  assert.equal((await api('POST', `/conteos/${c2.id}/aprobar`, { por: 'Jefe' })).j.estado, 'aprobado')
  assert.equal((await api('GET', '/ubicaciones/BCE-J-L01')).j.contenido[0].cantidad, esp + 1)

  // Surtir y embarcar: no se puede embarcar antes de terminar el surtido; cada llanta sube una vez
  await api('POST', '/cotejo/escaneo', { uuid: id(), tipo: 'salida', folio: sal.folio, codigo: a.clave, cantidad: esp })
  for (const l of sal.lineas.filter((x) => x.clave !== a.clave)) await api('POST', '/cotejo/escaneo', { uuid: id(), tipo: 'salida', folio: sal.folio, codigo: l.clave, cantidad: l.virtual })
  assert.equal((await api('POST', `/embarque/${sal.folio}/cerrar`, {})).s, 409)
  await api('POST', `/cotejo/salida/${sal.folio}/terminar`, { motivo: 'Se completa después' })
  assert.ok((await api('GET', '/embarque')).j.some((x) => x.folio === sal.folio))
  const e1 = await api('POST', '/embarque/escaneo', { uuid: id(), folio: sal.folio, codigo: a.clave })
  assert.equal(e1.j.resultado, 'ok'); assert.equal(e1.j.linea.embarcado, 1)
  if (esp === 1) assert.equal((await api('POST', '/embarque/escaneo', { uuid: id(), folio: sal.folio, codigo: a.clave })).j.resultado, 'error')
  assert.equal((await api('POST', `/embarque/${sal.folio}/cerrar`, {})).s, esp > 1 || sal.lineas.length > 1 ? 400 : 200)
  const cerrado = await api('POST', `/embarque/${sal.folio}/cerrar`, { motivo: 'Se va en otro viaje' })
  assert.ok(cerrado.j.embarcado)
  assert.equal((await api('POST', '/embarque/escaneo', { uuid: id(), folio: sal.folio, codigo: a.clave })).s, 409)

  // Historial: quién movió qué
  const h = (await api('GET', `/historial/BCE?clave=${encodeURIComponent(a.clave)}`)).j
  assert.ok(h.some((x) => x.tipo === 'AJUSTE') && h.some((x) => x.tipo === 'EMBARCAR' && x.usuario === 'Operador de prueba'))
  assert.ok((await api('GET', '/historial/BCE?ubicacion=BCE-J-L01')).j.length >= 2)

  // Supervisión del día
  const sup = (await api('GET', '/supervision/BCE')).j
  assert.equal(sup.operadores[0].nombre, 'Operador de prueba'); assert.ok(sup.hoy.embarcadas >= 1)
  assert.equal(sup.conteos.porAprobar, 0); assert.equal(sup.exactitud, 0) // el único reconteo tuvo diferencia

  // Cerrar el levantamiento: ya no se cuenta ni se reabre
  assert.equal((await api('POST', '/levantamiento/BCE/cerrar', { por: 'Jefe' })).j.cerrado.levantados, 2)
  assert.equal((await api('GET', '/levantamiento/BCE?resumen=1')).j.cerrado, true)
  assert.equal((await api('GET', '/conteo/BCE-J-L03')).j.modo, 'cerrado')
  assert.equal((await api('POST', '/conteo', { uuid: id(), ubicacion: 'BCE-J-L03', lineas: [] })).s, 409)
  assert.equal((await api('POST', '/conteos/lote/BCE/BCE-J-L01/reabrir', { por: 'Jefe' })).s, 409)
  assert.equal((await api('POST', '/levantamiento/BCE/cerrar', {})).s, 409)

  // GPS (preparado): sin la clave no entra; con la clave guarda y se consulta por folio
  process.env.WMS_GPS_CLAVE = 'clave-de-prueba'
  const gps = (h, body) => fetch(base + '/gps', { method: 'POST', headers: { 'Content-Type': 'application/json', ...h }, body: JSON.stringify(body) }).then(async (r) => ({ s: r.status, j: await r.json() }))
  assert.equal((await gps({}, { unidad: 'U1', lat: 20.5, lng: -100.8 })).s, 401)
  assert.equal((await gps({ 'X-Clave-GPS': 'clave-de-prueba' }, [{ unidad: 'U1', sucursal: 'BCE', folio: sal.folio, lat: 20.5, lng: -100.8 }, { unidad: 'U1', lat: 999, lng: 0 }])).j.guardadas, 1)
  assert.equal((await api('GET', `/gps/BCE/${sal.folio}`)).j.length, 1)
})

test('agenda: programar, mover, marcar hecho y ver lo del ERP', async () => {
  const s2 = crearApp().listen(0), b2 = `http://127.0.0.1:${s2.address().port}/wms/api`
  const j = async (m, p, body) => { const r = await fetch(b2 + p, { method: m, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }); return { s: r.status, j: await r.json() } }
  try {
    assert.equal((await j('POST', '/agenda/BCE', { tipo: 'Nada', titulo: 'x', inicio: '2026-12-02' })).s, 400)
    const e = (await j('POST', '/agenda/BCE', { tipo: 'Embarque', titulo: 'Cita Querétaro', inicio: '2026-12-02T09:00', fin: '2026-12-02T10:00', por: 'Jefe' })).j
    assert.equal(e.editable, true)
    assert.equal((await j('PUT', `/agenda/evento/${e.id}`, { inicio: '2026-12-03T09:00', fin: '2026-12-03T08:00' })).s, 400)
    assert.equal((await j('PUT', `/agenda/evento/${e.id}`, { inicio: '2026-12-03T09:00', fin: '2026-12-03T11:00' })).j.inicio, '2026-12-03T09:00')
    assert.equal((await j('PUT', `/agenda/evento/${e.id}`, { estado: 'hecho' })).j.editable, false)
    const lista = (await j('GET', '/agenda/BCE?desde=2026-01-01&hasta=2027-12-31')).j
    assert.ok(lista.eventos.some((x) => x.id === e.id) && lista.eventos.some((x) => x.origen === 'erp'))
    assert.ok(lista.eventos.filter((x) => x.origen === 'erp').every((x) => Number.isInteger(x.piezas)))
    await j('POST', '/agenda/BCE', { tipo: 'Recepción', titulo: 'Recibir pedido', inicio: '2026-12-04T09:00', folio: 'PED-PRUEBA' })
    assert.ok((await j('GET', '/agenda/BCE?desde=2026-12-01&hasta=2026-12-01')).j.agendados.includes('PED-PRUEBA'))
    const vieja = (await j('POST', '/agenda/BCE', { tipo: 'Conteo cíclico', titulo: 'Contar zona A', inicio: '2020-01-02T09:00', fin: '2020-01-02T10:00' })).j
    const dia = (await j('POST', '/agenda/BCE', { tipo: 'Otro', titulo: 'Todo el día', inicio: '2020-01-03', todoDia: true })).j
    let v = (await j('GET', '/agenda/BCE?desde=2026-12-01&hasta=2026-12-01')).j.vencidos.map((x) => x.id)
    assert.ok(v.includes(vieja.id) && v.includes(dia.id) && !v.includes(e.id))
    await j('PUT', `/agenda/evento/${vieja.id}`, { estado: 'hecho' })
    v = (await j('GET', '/agenda/BCE?desde=2026-12-01&hasta=2026-12-01')).j.vencidos.map((x) => x.id)
    assert.ok(!v.includes(vieja.id) && v.includes(dia.id))
  } finally { s2.close() }
})
