// GPS de AVITEC: lectura de la respuesta, campos vacíos, repetidas y consulta completa contra un servidor falso.  npm test
process.env.WMS_DB = ':memory:'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const { db } = await import('./db.js')
const { leerTransmisiones, guardar, consultar, estado, recorridoDelViaje } = await import('./avitec.js')
const { unidadDelViaje, vehiculoDe, tramo } = await import('../web/src/gps.js')

const EJEMPLO = { unitnumber: '123456', name: 'Unidad 21', longitude: -99.0576, latitude: 19.5299, velocity: '17', heading: '314', ignition: '0', datetime_utc: '20260825105922', datetime_actual: '20260825105922' }

test('lee lista, objeto con lista y un solo registro; vacío no es cero', () => {
  const [u] = leerTransmisiones(JSON.stringify([EJEMPLO]))
  assert.deepEqual(u, { unidad: '123456', nombre: 'Unidad 21', lat: 19.5299, lng: -99.0576, velocidad: 17, rumbo: 314, encendida: 0, km: null, voltaje: null, ts: '2026-08-25 10:59:22' })
  assert.equal(leerTransmisiones(JSON.stringify({ units: [EJEMPLO, EJEMPLO] })).length, 2)
  assert.equal(leerTransmisiones(JSON.stringify(EJEMPLO)).length, 1)
  assert.equal(leerTransmisiones(JSON.stringify([{ ...EJEMPLO, velocity: '', ignition: '' }]))[0].velocidad, null)
  assert.equal(leerTransmisiones(JSON.stringify([{ ...EJEMPLO, latitude: '0', longitude: '0' }]))[0].lat, null)
  assert.deepEqual(leerTransmisiones('No matching data'), [])
  assert.throws(() => leerTransmisiones('ERROR: invalid user'), /invalid user/)
})

test('guarda la última y no repite posiciones de la misma fecha', () => {
  const l = leerTransmisiones(JSON.stringify([EJEMPLO]))
  assert.equal(guardar(l), 1)
  assert.equal(guardar(l), 0) // misma transmisión otra vez
  assert.equal(guardar(leerTransmisiones(JSON.stringify([{ ...EJEMPLO, latitude: 19.6, datetime_utc: '20260825110922' }]))), 1)
  // sin posición nueva: conserva la última válida
  guardar(leerTransmisiones(JSON.stringify([{ ...EJEMPLO, latitude: '', longitude: '', datetime_utc: '' }])))
  const u = db.prepare('SELECT * FROM gps_unidad WHERE unidad = ?').get('123456')
  assert.equal(u.lat, 19.6)
  assert.equal(u.ts, '2026-08-25 11:09:22')
  assert.equal(db.prepare("SELECT COUNT(*) n FROM gps_posicion WHERE unidad = '123456'").get().n, 2)
})

test('consulta completa: la contraseña no aparece en el error', async () => {
  const fetchReal = globalThis.fetch
  process.env.AVITEC_USER = 'u'
  process.env.AVITEC_PASS = 'secreta-123'
  try {
    globalThis.fetch = async (url) => /get_units/.test(url)
      ? new Response(JSON.stringify([{ unitnumber: '777', vehiclemodel: 'Nissan - NP300', platenumber: 'CEL-NP3-SW3618E' }]))
      : new Response(JSON.stringify([{ ...EJEMPLO, unitnumber: '777', name: 'CEL-NP3-806017' }]))
    await consultar()
    assert.equal(estado.error, null)
    assert.equal(estado.unidades, 1)
    assert.equal(db.prepare("SELECT modelo FROM gps_unidad WHERE unidad = '777'").get().modelo, 'Nissan - NP300')
    globalThis.fetch = async () => new Response('ERROR: bad pass secreta-123')
    await consultar()
    assert.ok(!estado.error.includes('secreta-123'))
  } finally { globalThis.fetch = fetchReal; delete process.env.AVITEC_USER; delete process.env.AVITEC_PASS }
})

test('liga el viaje con su unidad por número de serie o por placa', () => {
  const us = [{ nombre: 'CEL-NP3-806017', placa: 'CEL-NP3-SW3618E' }, { nombre: 'MRT-NP3-K827355', placa: '' }]
  assert.equal(unidadDelViaje({ vin: '3N6AD35A5TK806017' }, us), us[0])
  assert.equal(unidadDelViaje({ vin: null, placa: 'SW-3618-E' }, us), us[0])
  assert.equal(unidadDelViaje({ vin: '3N6XXXXXXK827355' }, us), us[1])
  assert.equal(unidadDelViaje({ vin: 'JAAN1R755D7901944' }, us), null)
  assert.equal(unidadDelViaje(null, us), null)
  // el recorrido del viaje sale de las posiciones guardadas de esa unidad
  assert.equal(recorridoDelViaje({ vin: '3N6AD35A5TK806017', fecha: '2026-08-25' }).length, 1)
})

test('modelo del GPS: nombre limpio y foto, sin el nombre del chofer', () => {
  assert.deepEqual(vehiculoDe('Chevrolet - Tornado MARTIN'), { nombre: 'Chevrolet Tornado', foto: 'chevrolet_tornado_2021.webp', logo: false, credito: null })
  assert.equal(vehiculoDe('Chevrolet - TORNADO VAN').nombre, 'Chevrolet Tornado Van')
  assert.equal(vehiculoDe('Nissan - NP 300 HECTOR P.').nombre, 'Nissan NP300')
  assert.deepEqual(vehiculoDe('Fotón - Aumark'), { nombre: 'Foton Aumark', foto: 'foto_foton_aumark.webp', logo: false, credito: 'JustAnotherCarDesigner, CC0' })
  assert.equal(vehiculoDe('Ford - Pickup').logo, true)
  assert.equal(vehiculoDe('Hino - 500').foto, 'foto_hino_500.webp')
  assert.equal(vehiculoDe('Chevrolet - S10').nombre, 'Chevrolet S10')
  assert.deepEqual(vehiculoDe('Marca - Modelo Fulano'), { nombre: 'Marca', foto: null, logo: false, credito: null })
  assert.equal(vehiculoDe('0').nombre, '')
  assert.equal(vehiculoDe(null).nombre, '')
})

test('avance suave: dura lo que tardó la señal nueva, con tope', () => {
  assert.equal(tramo('2026-12-09 10:00:00', '2026-12-09 10:01:30'), 90000)
  assert.equal(tramo('2026-12-09 10:00:00', '2026-12-09 10:20:00'), 150000)
  assert.equal(tramo('2026-12-09 10:00:00', '2026-12-09 10:00:01'), 3000)
  assert.equal(tramo(null, '2026-12-09 10:00:00'), 3000)
  assert.equal(tramo('2026-12-09 10:05:00', '2026-12-09 10:00:00'), 3000)
})

test('en movimiento por velocidad o por avance entre señales; si anda, motor encendido', async () => {
  const { anda, motor, velocidadDe } = await import('../web/src/gps.js')
  const ahora = new Date(Date.now() - 60e3).toLocaleString('sv-SE')
  const semaforo = { velocidad: 0, avance: 42, encendida: 1, ts: ahora }
  assert.equal(anda(semaforo), true)
  assert.equal(anda({ ...semaforo, encendida: 0 }), false) // ya se estacionó: aunque haya avanzado, dice motor apagado
  assert.equal(motor(semaforo), true)
  assert.equal(velocidadDe(semaforo), 42)
  const parada = { velocidad: 3, avance: 4, encendida: 0, ts: ahora }
  assert.equal(anda(parada), false)
  assert.equal(motor(parada), false)
  assert.equal(motor({ velocidad: 0, encendida: null, ts: ahora }), null)
  assert.equal(anda({ velocidad: 80, ts: '2020-01-01 10:00:00' }), false) // señal vieja
  const { sinSenal, situacion } = await import('../web/src/gps.js')
  const hace = (m) => new Date(Date.now() - m * 60e3).toLocaleString('sv-SE')
  assert.equal(situacion({ velocidad: 109, encendida: 1, ts: hace(21) }), 'sinsenal') // iba andando y dejó de mandar: sin cobertura
  assert.equal(situacion({ velocidad: 109, encendida: 1, ts: hace(2) }), 'en')
  assert.equal(sinSenal({ velocidad: 0, encendida: 0, ts: hace(50) }), false) // parada manda cada hora: es normal
})

test('avances: km/h entre las dos últimas señales de cada unidad', async () => {
  const { avances } = await import('./avitec.js')
  const r = avances([
    { unidad: '1', lat: 20.5, lng: -100.8, velocidad: 60, ts: '2026-12-09 10:00:00' },
    { unidad: '1', lat: 20.5 + 0.009, lng: -100.8, ts: '2026-12-09 10:01:00' }, // ~1 km en 1 min
    { unidad: '2', lat: 20.5, lng: -100.8, ts: '2026-12-09 10:00:00' },
    { unidad: '3', lat: 20.5, lng: -100.8, velocidad: 0, ts: '2026-12-09 10:00:00' },
    { unidad: '3', lat: 20.5 + 0.009, lng: -100.8, ts: '2026-12-09 10:01:00' }, // venía parada: no cuenta
  ])
  assert.ok(r['1'] > 55 && r['1'] < 65, String(r['1']))
  assert.equal(r['2'], undefined)
  assert.equal(r['3'], undefined)
})

test('yaNoVa: ya pasó por el destino o se va alejando de él', async () => {
  const { yaNoVa } = await import('./avitec.js')
  const p = (lat, lng, ts) => ({ lat, lng, ts: `2026-12-10 ${ts}` })
  assert.equal(yaNoVa([p(22.40, -97.89, '08:00:00'), p(23.72, -99.08, '09:00:00')], 'Altamira'), true) // estuvo en Altamira y se fue
  assert.equal(yaNoVa([p(23.62, -98.96, '08:50:00'), p(23.72, -99.08, '09:15:00')], 'Altamira'), true) // se aleja 16 km en 25 min
  assert.equal(yaNoVa([p(23.72, -99.08, '08:50:00'), p(23.62, -98.96, '09:15:00')], 'Altamira'), false) // se acerca
  assert.equal(yaNoVa([], 'Altamira'), false)
  const leon = [{ lat: 21.12, lng: -101.68, ts: '2026-12-09 08:00:00' }]
  assert.equal(yaNoVa(leon, 'Querétaro', 'Bodega Central León', '2026-12-07'), true) // dos días después seguía en León
  assert.equal(yaNoVa(leon, 'Querétaro', 'Bodega Central León', '2026-12-08'), false) // carta porte de la víspera: apenas va a salir
  const vuelta = [{ lat: 21.12, lng: -101.68, ts: '2026-12-08 08:00:00' }, { lat: 20.95, lng: -101.43, ts: '2026-12-08 09:00:00' }, { lat: 21.12, lng: -101.68, ts: '2026-12-08 12:00:00' }]
  assert.equal(yaNoVa(vuelta, 'Querétaro', 'Bodega Central León', '2026-12-08'), true) // fue a Silao y volvió
})
