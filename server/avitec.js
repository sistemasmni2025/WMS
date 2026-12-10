// GPS de las unidades desde AVITEC (solo lectura). Cada minuto una sola consulta trae la última posición de todas las unidades.
// Usuario y contraseña en server/.env como AVITEC_USER y AVITEC_PASS; sin ellos no se consulta nada. Nunca se escriben en el registro.
import { db } from './db.js'
import { datosDe, sucursales, lugar } from './datos.js'
import { unidadDelViaje, fechaGps, km, LUGARES } from '../web/src/gps.js'

const URL_API = 'https://mongol.brono.com/mongol/api.php'

db.exec(`CREATE TABLE IF NOT EXISTS gps_unidad (unidad TEXT PRIMARY KEY, nombre TEXT, lat REAL, lng REAL, velocidad REAL, rumbo REAL,
  encendida INTEGER, km REAL, voltaje REAL, ts TEXT, consultado TEXT NOT NULL DEFAULT (datetime('now', 'localtime')))`)
// Del catálogo de AVITEC (get_units): modelo, placa y color (para el dibujo), para buscar la unidad y ligarla con el viaje cuando no trae número de serie
for (const c of ['modelo', 'placa', 'color']) if (!db.prepare('SELECT 1 FROM pragma_table_info(?) WHERE name = ?').get('gps_unidad', c)) db.exec(`ALTER TABLE gps_unidad ADD COLUMN ${c} TEXT`)

// Campo ausente o vacío = no disponible (null), nunca cero
const num = (v) => (v === undefined || v === null || String(v).trim() === '' ? null : Number.isFinite(Number(v)) ? Number(v) : null)
// 'YYYYMMDDHHMMSS' en la zona horaria de la cuenta -> 'YYYY-MM-DD HH:MM:SS'
const fecha = (v) => { const m = String(v || '').match(/^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)$/); return m ? `${m[1]}-${m[2]}-${m[3]} ${m[4]}:${m[5]}:${m[6]}` : null }

// La respuesta puede venir como lista, como objeto con una lista adentro o como un solo registro
export function leerTransmisiones(texto) {
  const t = String(texto || '').trim()
  if (/^ERROR/i.test(t)) throw new Error(t.slice(0, 200))
  if (!t || /^No matching data/i.test(t)) return []
  const j = JSON.parse(t)
  const lista = Array.isArray(j) ? j : j?.unitnumber != null ? [j] : Object.values(j || {}).find(Array.isArray) || Object.values(j || {}).filter((x) => x?.unitnumber != null)
  return lista.filter((x) => x?.unitnumber != null).map((x) => {
    const lat = num(x.latitude), lng = num(x.longitude), ign = num(x.ignition)
    return { unidad: String(x.unitnumber), nombre: String(x.name || x.unitnumber).trim().slice(0, 60),
      lat: lat >= -90 && lat <= 90 && lat !== 0 ? lat : null, lng: lng >= -180 && lng <= 180 && lng !== 0 ? lng : null,
      velocidad: num(x.velocity), rumbo: num(x.heading), encendida: ign === null ? null : ign ? 1 : 0, km: num(x.mileage), voltaje: num(x.main_voltage),
      ts: fecha(x.datetime_utc) || fecha(x.datetime_actual) }
  })
}

// Guarda la última de cada unidad y agrega al historial solo si la posición es nueva (misma unidad y misma fecha = repetida)
export function guardar(lista) {
  const previa = db.prepare('SELECT ts FROM gps_unidad WHERE unidad = ?')
  const poner = db.prepare(`INSERT INTO gps_unidad (unidad, nombre, lat, lng, velocidad, rumbo, encendida, km, voltaje, ts, consultado)
    VALUES (@unidad, @nombre, @lat, @lng, @velocidad, @rumbo, @encendida, @km, @voltaje, @ts, datetime('now', 'localtime'))
    ON CONFLICT (unidad) DO UPDATE SET nombre = excluded.nombre, consultado = excluded.consultado,
      lat = COALESCE(excluded.lat, lat), lng = COALESCE(excluded.lng, lng), velocidad = excluded.velocidad, rumbo = excluded.rumbo,
      encendida = excluded.encendida, km = COALESCE(excluded.km, km), voltaje = excluded.voltaje, ts = CASE WHEN excluded.lat IS NULL THEN ts ELSE COALESCE(excluded.ts, ts) END`) // la fecha va con la posición que se conserva
  const rastro = db.prepare('INSERT INTO gps_posicion (unidad, lat, lng, velocidad, rumbo, ts) VALUES (?, ?, ?, ?, ?, ?)')
  let nuevas = 0
  db.transaction(() => {
    for (const u of lista) {
      const antes = previa.get(u.unidad)?.ts
      poner.run(u)
      if (u.lat !== null && u.lng !== null && u.ts && u.ts !== antes) { rastro.run(u.unidad, u.lat, u.lng, u.velocidad, u.rumbo, u.ts); nuevas++ }
    }
  })()
  return nuevas
}

export const estado = { consultado: null, error: null, unidades: 0 }
let ocupado = false, catalogo = 0

// Una llamada a la API; el error nunca lleva la dirección (trae la contraseña)
async function pedir(params) {
  const user = process.env.AVITEC_USER, pass = process.env.AVITEC_PASS
  let r
  try { r = await fetch(`${URL_API}?${new URLSearchParams({ ...params, user, pass, format: 'json' })}`, { signal: AbortSignal.timeout(30000) }) } catch { throw new Error('Sin respuesta de AVITEC') }
  if (!r.ok) throw new Error(`AVITEC respondió ${r.status}`)
  return r.text()
}

export function guardarCatalogo(texto) {
  const t = String(texto || '').trim()
  if (!t.startsWith('[') && !t.startsWith('{')) return 0
  const j = JSON.parse(t), lista = Array.isArray(j) ? j : Object.values(j).find(Array.isArray) || []
  const poner = db.prepare('UPDATE gps_unidad SET modelo = ?, placa = ?, color = ? WHERE unidad = ?')
  const txt = (v) => String(v ?? '').trim() || null
  db.transaction(() => { for (const u of lista) if (u?.unitnumber != null) poner.run(txt(u.vehiclemodel), txt(u.platenumber), txt(u.vehiclecolor), String(u.unitnumber)) })()
  return lista.length
}

export async function consultar() {
  const pass = process.env.AVITEC_PASS
  if (!process.env.AVITEC_USER || !pass || ocupado) return
  ocupado = true
  try {
    const lista = leerTransmisiones(await pedir({ commandname: 'get_last_transmits' })), nuevas = guardar(lista)
    if (Date.now() - catalogo > 6 * 3600e3) { guardarCatalogo(await pedir({ commandname: 'get_units' })); catalogo = Date.now() } // el catálogo casi no cambia
    Object.assign(estado, { consultado: new Date().toISOString(), error: null, unidades: lista.length })
    console.log(`${new Date().toLocaleString('sv-SE')} avitec ${lista.length} unidades, ${nuevas} posiciones nuevas`)
  } catch (e) {
    estado.error = String(e.message || e).split(pass).join('(oculta)')
    console.error(`${new Date().toLocaleString('sv-SE')} avitec ${estado.error}`)
    setTimeout(() => consultar(), 60e3).unref() // un reintento al minuto; si falla otra vez, espera a la siguiente vuelta
  } finally { ocupado = false }
}

// Consulta individual de una unidad, para seguirla en vivo desde el módulo GPS. Máximo una vez cada 30 s por unidad.
const individual = new Map()
export async function consultarUnidad(unidad) {
  if (!process.env.AVITEC_USER || !process.env.AVITEC_PASS) return
  if (Date.now() - (individual.get(unidad) || 0) < 30e3) return
  individual.set(unidad, Date.now())
  guardar(leerTransmisiones(await pedir({ commandname: 'get_last_transmit', unitnumber: unidad })))
}

export function iniciarAvitec() {
  if (!process.env.AVITEC_USER || !process.env.AVITEC_PASS) return
  const min = Math.max(1, Number(process.env.AVITEC_MINUTOS) || 1) // andando, el GPS manda cada 2 min
  setTimeout(() => consultar(), 5e3).unref()
  setInterval(() => consultar(), min * 60e3).unref()
}

const COLS = 'unidad, nombre, modelo, placa, color, lat, lng, velocidad, rumbo, encendida, km, ts'
// Velocidad promedio entre sus dos últimas señales (de los últimos 20 min): la velocidad que manda AVITEC es la del instante
// y un camión en un semáforo marca 0 aunque venga andando. Solo cuenta si en la señal anterior iba andando: si ya venía parado, o se
// estacionó a mitad de esas dos señales, el promedio sale alto aunque ya no se mueva
const ULTIMAS = db.prepare(`SELECT unidad, lat, lng, velocidad, ts FROM (SELECT unidad, lat, lng, velocidad, ts, ROW_NUMBER() OVER (PARTITION BY unidad ORDER BY ts DESC) n
  FROM gps_posicion WHERE ts >= datetime('now', 'localtime', '-20 minutes')) WHERE n <= 2 ORDER BY unidad, ts`)
export function avances(filas = ULTIMAS.all()) {
  const out = {}
  for (let i = 1; i < filas.length; i++) {
    const a = filas[i - 1], b = filas[i], s = (fechaGps(b.ts) - fechaGps(a.ts)) / 1000
    if (a.unidad === b.unidad && (a.velocidad || 0) >= 5 && s >= 20 && km(a, b) >= 0.15) out[b.unidad] = Math.round((km(a, b) / s) * 3600) // menos de 150 m puede ser el brinco normal del GPS estacionado
  }
  return out
}
const unidades = () => { const av = avances(); return db.prepare(`SELECT ${COLS} FROM gps_unidad WHERE lat IS NOT NULL ORDER BY nombre`).all().map((u) => ({ ...u, avance: av[u.unidad] ?? null })) }

// Ya no va a ese destino: desde el día del viaje el GPS la vio a 15 km o menos de él (ya entregó, aunque el traspaso siga "por recibir"),
// ya regresó al origen (salió a más de 30 km y volvió, o seguía en el origen dos días después: la carta porte a veces es de la víspera),
// o en su última hora se alejó más de 10 km del destino (va a otro lado)
const punto = (nombre) => { const c = LUGARES[nombre]; return c && { lat: c[0], lng: c[1] } }
export function yaNoVa(puntos, nombre, origen, fecha) {
  const d = punto(nombre), o = punto(origen), dosDias = fecha && new Date(new Date(`${fecha}T00:00`).getTime() + 2 * 864e5)
  if (!d || !puntos.length) return false
  let salio = false
  for (const p of puntos) {
    if (km(p, d) <= 15) return true
    if (!o) continue
    const enOrigen = km(p, o) <= 15
    if (enOrigen && (salio || (dosDias && fechaGps(p.ts) >= dosDias))) return true
    if (km(p, o) > 30) salio = true
  }
  const ult = puntos.at(-1), antes = puntos.find((p) => fechaGps(ult.ts) - fechaGps(p.ts) <= 3600e3)
  return km(ult, d) - km(antes, d) > 10
}
const PASO = db.prepare('SELECT lat, lng, ts FROM gps_posicion WHERE unidad = ? AND ts >= ? ORDER BY ts')

// Qué traspasos lleva cada unidad: viajes de los últimos 3 días de todas las sucursales (factura de traslado con su número de serie),
// sin los que ya entregó
export function cargas(lista = unidades()) {
  const out = {}, desde = new Date(Date.now() - 3 * 864e5).toLocaleDateString('sv-SE'), paso = {}
  for (const { clave } of sucursales()) {
    for (const x of datosDe(clave)?.salidas || []) {
      if (!x.viaje || String(x.viaje.fecha) < desde) continue
      const u = unidadDelViaje(x.viaje, lista)
      if (!u) continue
      const destino = lugar(x.enDestino ? x.enDestino.suc : x.origen), f = String(x.viaje.fecha).slice(0, 10)
      if (yaNoVa(paso[u.unidad + f] ||= PASO.all(u.unidad, f), destino, lugar(clave), f)) continue
      ;(out[u.unidad] ||= []).push({ sucursal: clave, origen: lugar(clave), folio: x.folio, destino, fecha: x.viaje.fecha, estado: x.enDestino?.estado || x.estado })
    }
  }
  return out
}

// Chofer de cada unidad: el operador de su último traslado (carta porte) en cualquier sucursal. No es en vivo: es quien la llevó la última vez.
export function choferes(lista = unidades()) {
  const out = {}, desde = new Date(Date.now() - 60 * 864e5).toLocaleDateString('sv-SE') // más viejo ya no dice quién la trae
  for (const { clave } of sucursales()) {
    for (const c of datosDe(clave)?.choferes || []) {
      const u = String(c.fecha) >= desde && unidadDelViaje(c, lista)
      if (u && (!out[u.unidad] || String(c.fecha) > String(out[u.unidad].fecha))) out[u.unidad] = { chofer: c.chofer, fecha: String(c.fecha).slice(0, 10) }
    }
  }
  return out
}

export function rutasAvitec(r, { err }) {
  // Última posición de cada unidad y lo que lleva (carrusel y módulo GPS)
  r.get('/unidades', (_q, res) => {
    const lista = unidades(), lleva = cargas(lista), quien = choferes(lista)
    res.json({ activo: !!(process.env.AVITEC_USER && process.env.AVITEC_PASS), consultado: estado.consultado, falla: !!estado.error,
      unidades: lista.map((u) => ({ ...u, lleva: lleva[u.unidad] || [], chofer: quien[u.unidad] || null })) })
  })
  // Una unidad al momento (pide su última transmisión a AVITEC)
  r.get('/unidades/:unidad', async (q, res) => {
    const id = String(q.params.unidad)
    if (!/^\d{1,15}$/.test(id)) return err(res, 400, 'Unidad no válida')
    let falla = false
    try { await consultarUnidad(id) } catch { falla = true } // si AVITEC no responde se queda con la última que se tiene
    const u = db.prepare(`SELECT ${COLS} FROM gps_unidad WHERE unidad = ?`).get(id)
    if (!u) return err(res, 404, 'No encuentro esa unidad')
    res.json({ ...u, avance: avances()[id] ?? null, lleva: cargas()[id] || [], chofer: choferes()[id] || null, falla })
  })
  // Recorrido de una unidad en un día
  r.get('/unidades/:unidad/recorrido', (q, res) => {
    const dia = /^\d{4}-\d\d-\d\d$/.test(String(q.query.dia)) ? q.query.dia : new Date().toLocaleDateString('sv-SE')
    res.json(db.prepare("SELECT lat, lng, velocidad, rumbo, ts FROM gps_posicion WHERE unidad = ? AND ts >= ? AND ts < date(?, '+1 day') ORDER BY ts LIMIT 2000")
      .all(q.params.unidad, dia, dia))
  })
}

// Recorrido de la unidad que lleva un traspaso: desde el día del viaje, hasta 3 días
export function recorridoDelViaje(viaje) {
  const u = unidadDelViaje(viaje, unidades())
  if (!u) return []
  return db.prepare("SELECT lat, lng, velocidad, rumbo, ts, ? unidad, ? nombre FROM gps_posicion WHERE unidad = ? AND ts >= ? AND ts < date(?, '+3 day') ORDER BY ts LIMIT 2000")
    .all(u.nombre, u.nombre, u.unidad, String(viaje.fecha), String(viaje.fecha))
}
