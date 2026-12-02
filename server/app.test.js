// Prueba de punta a punta del cotejo (docs/10) con base en memoria y los datos reales de BCE:  npm test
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

test('recibir a zona muerta, acomodar, surtir a embarque y terminar', async (t) => {
  t.after(() => srv.close())
  const d = datosDe('BCE')
  // Una entrada con una partida de llanta que tenga MSPN, y una salida con partidas
  const ent = d.entradas.find((x) => x.lineas.some((l) => d.articulos[l.clave]?.mspn?.length >= 5 && d.articulos[l.clave]?.medida))
  const lin = ent.lineas.find((l) => d.articulos[l.clave]?.mspn?.length >= 5 && d.articulos[l.clave]?.medida)
  const a = d.articulos[lin.clave], esperado = ent.lineas.filter((l) => l.clave === a.clave).reduce((s, l) => s + l.virtual, 0)
  const otro = Object.values(d.articulos).find((x) => x.mspn?.length >= 5 && !ent.lineas.some((l) => l.clave === x.clave) && x.medida && x.medida !== a.medida)

  const plano = { elementos: [
    { tipo: 'zona', uso: 'recepcion', codigo: 'REC', nombre: 'Recepción', x: 0, y: 0, w: 10, h: 6, rot: 0 },
    { tipo: 'zona', uso: 'embarque', codigo: 'EMB', nombre: 'Embarque', x: 12, y: 0, w: 10, h: 6, rot: 0 },
    { tipo: 'zona', uso: 'almacenaje', codigo: 'J', nombre: 'Desborde', x: 0, y: 10, w: 7, h: 30, rot: 0, pisos: 1, filas: 6, cols: 1, capSeccion: 40, altoPila: 2, guardaMedidas: { tipo: 'cualquiera', valores: [] } },
  ] }
  await api('PUT', '/layout/BCE', { plano })
  token = (await api('POST', '/auth/login', { sucursal: 'BCE', usuario: 'prueba', pin: '4321' })).j.token
  assert.ok(token)
  const ub = (await api('GET', '/ubicaciones')).j.map((u) => u.codigo)
  assert.ok(ub.includes('BCE-REC') && ub.includes('BCE-EMB') && ub.includes('BCE-DAN') && ub.includes('BCE-J-L01'))

  // Recibir: la llanta del documento va a zona muerta y trae a dónde se acomoda
  const e1 = await api('POST', '/cotejo/escaneo', { uuid: id(), tipo: 'entrada', folio: ent.folio, codigo: a.mspn })
  assert.equal(e1.j.resultado, esperado > 1 ? 'ok' : 'sobra'); assert.equal(e1.j.linea.hecho, 1); assert.ok(e1.j.destino.codigo.startsWith('BCE-J-L'))
  const u2 = id()
  await api('POST', '/cotejo/escaneo', { uuid: u2, tipo: 'entrada', folio: ent.folio, codigo: a.clave })
  const dup = await api('POST', '/cotejo/escaneo', { uuid: u2, tipo: 'entrada', folio: ent.folio, codigo: a.clave })
  assert.equal(dup.j.duplicado, true); assert.equal(dup.j.linea.hecho, 2)
  assert.equal((await api('POST', '/cotejo/escaneo', { uuid: id(), tipo: 'entrada', folio: ent.folio, codigo: 'ZZZ-NO-EXISTE' })).j.resultado, 'no_reconocido')

  // No viene en el documento: primero pregunta; con forzar entra como sobrante
  assert.equal((await api('POST', '/cotejo/escaneo', { uuid: id(), tipo: 'entrada', folio: ent.folio, codigo: otro.mspn })).j.resultado, 'fuera')
  assert.equal((await api('POST', '/cotejo/escaneo', { uuid: id(), tipo: 'entrada', folio: ent.folio, codigo: otro.mspn, forzar: true })).j.resultado, 'sobra')

  // Dañada: de zona muerta al apartado; "Quitar 1" regresa una
  assert.equal((await api('POST', '/cotejo/danada', { uuid: id(), tipo: 'entrada', folio: ent.folio, clave: a.clave, motivo: 'Ponchada o cortada' })).s, 200)
  assert.equal((await api('POST', '/cotejo/quitar', { uuid: id(), tipo: 'entrada', folio: ent.folio, clave: a.clave })).s, 200) // la otra que seguía en zona muerta
  assert.equal((await api('POST', '/cotejo/quitar', { uuid: id(), tipo: 'entrada', folio: ent.folio, clave: a.clave })).s, 409) // la que queda está en dañadas
  const det = (await api('GET', `/cotejo/entrada/${ent.folio}`)).j.lineas.find((l) => l.clave === a.clave)
  assert.equal(det.hecho, 1); assert.equal(det.danadas, 1)

  // Acomodo por tandas: tareas desde zona muerta; otro lote con otra medida se rechaza
  const ac = (await api('GET', '/acomodo')).j
  const ta = ac.tareas.find((x) => x.clave === otro.clave)
  assert.ok(ta && ta.cantidad === 1)
  assert.equal((await api('POST', '/acomodo', { uuid: id(), clave: otro.clave, cantidad: 1, destino: ta.destino })).s, 200)
  const tb = (await api('GET', '/acomodo')).j.tareas.find((x) => x.clave === a.clave)
  if (tb) assert.equal((await api('POST', '/acomodo', { uuid: id(), clave: a.clave, cantidad: tb.cantidad, destino: ta.destino })).s, 409) // otra medida en ese lote
  assert.equal((await api('GET', `/ubicaciones/${ta.destino}`)).j.contenido[0].clave, otro.clave)

  // Terminar: si faltan pide motivo
  if (esperado > 1) assert.equal((await api('POST', `/cotejo/entrada/${ent.folio}/terminar`, {})).s, 400)
  const fin = await api('POST', `/cotejo/entrada/${ent.folio}/terminar`, { motivo: 'Llegan en otro envío' })
  assert.equal(fin.j.resultado, 'con diferencias')
  assert.equal((await api('POST', '/cotejo/escaneo', { uuid: id(), tipo: 'entrada', folio: ent.folio, codigo: a.clave })).s, 409)

  // Surtir: toma del lote donde se acomodó y lo pasa a embarque; de más se rechaza
  const sal = d.salidas.find((x) => x.lineas.length)
  const ls = sal.lineas[0], as = d.articulos[ls.clave], esps = sal.lineas.filter((l) => l.clave === ls.clave).reduce((s, l) => s + l.virtual, 0)
  const s1 = await api('POST', '/cotejo/escaneo', { uuid: id(), tipo: 'salida', folio: sal.folio, codigo: as.clave, cantidad: esps })
  assert.equal(s1.j.resultado, 'ok'); assert.equal(s1.j.linea.hecho, esps)
  assert.equal((await api('POST', '/cotejo/escaneo', { uuid: id(), tipo: 'salida', folio: sal.folio, codigo: as.clave })).j.resultado, 'error')

  const est = (await api('GET', '/estado/BCE')).j
  assert.equal(est.documentos.entradas[ent.folio].danadas[a.clave], 1)
  assert.equal(est.documentos.entradas[ent.folio].resultado, 'con diferencias')
  assert.equal(est.especiales.rec, 'BCE-REC')
  assert.ok(est.existencia.some((x) => x.ubicacion === 'BCE-DAN' && x.clave === a.clave))
  assert.throws(() => db.prepare('DELETE FROM movimiento').run(), /inmutable/)
})
