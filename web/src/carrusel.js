// Carrusel, fase 1 (solo consulta): desde qué sucursales puede salir una llanta hacia donde se necesita, por qué ruta y cuándo llegaría.
// Rutas: viajes reales de los últimos 180 días (WMS/datos/viajes.py). Tiempo de manejo: el de la ruta para camión cuando ya se calculó;
// si no, km / velocidad promedio. En fase 2 desde aquí se pedirá el traspaso.
import { LUGARES } from './screens/Traspasos'
import { SUCURSALES_REALES } from './data'

// Reglas de operación.
// shortcut: valores sacados de las facturas de traslado (salen de 8 a 17 h, la mayoría entre 11 y 12 h) mientras logística
//           confirma horarios de corte, preparación y recepción; al tenerlos se cambian aquí.
export const AJUSTES = {
  corte: 12, // pedido antes de esta hora sale el mismo día
  corteSabado: 11,
  preparacion: 2, // horas para surtir y cargar
  abre: 9, // hora en que se empieza a recibir
  recibeHasta: 19, // lo que llega después se recibe a la mañana siguiente
  kmh: 60, // promedio del camión en carretera, cuando no hay ruta calculada
}

export const nombreSuc = (c) => SUCURSALES_REALES.find((s) => s.clave === c)?.nombre || c
const LADO = { arriba: 'top', abajo: 'bottom', izquierda: 'left', derecha: 'right' }
export const coordSuc = (c) => { const p = LUGARES[nombreSuc(c)]; return p && { lat: p[0], lng: p[1], nombre: nombreSuc(c), lado: LADO[p[2]] || 'top' } }

const laborable = (d) => d.getDay() !== 0
const horaDe = (d) => d.getHours() + d.getMinutes() / 60
const conHora = (d, h) => { const x = new Date(d); x.setHours(Math.floor(h), Math.round((h % 1) * 60), 0, 0); return x }
const siguiente = (d) => { const x = new Date(d); do x.setDate(x.getDate() + 1); while (!laborable(x)); return x }

// Cuándo sale: hoy si se pide antes del corte (a la hora en que suele salir esa ruta, si ya da tiempo de surtir); si no, el siguiente día hábil
export function salidaDe(ahora, horaTipica) {
  const corte = ahora.getDay() === 6 ? AJUSTES.corteSabado : AJUSTES.corte
  const h = horaDe(ahora)
  if (laborable(ahora) && h <= corte) return conHora(ahora, Math.max(h + AJUSTES.preparacion, horaTipica ?? 0))
  return conHora(siguiente(ahora), Math.max(AJUSTES.abre + AJUSTES.preparacion, horaTipica ?? 0))
}

// Cuándo se recibe: si llega fuera de horario o en domingo, a la siguiente apertura
export function llegadaDe(salida, horas) {
  const t = new Date(+salida + horas * 36e5), h = horaDe(t)
  if (laborable(t) && h >= AJUSTES.abre && h <= AJUSTES.recibeHasta) return { llegada: t, espera: false }
  return { llegada: conHora(laborable(t) && h < AJUSTES.abre ? t : siguiente(t), AJUSTES.abre), espera: true }
}

function kmEntre(a, b, rutas) {
  const r = rutas?.[a]?.[b]?.km || rutas?.[b]?.[a]?.km
  if (r) return r
  const p = coordSuc(a), q = coordSuc(b)
  if (!p || !q) return null
  const rad = Math.PI / 180, x = Math.sin(((q.lat - p.lat) * rad) / 2) ** 2 + Math.cos(p.lat * rad) * Math.cos(q.lat * rad) * Math.sin(((q.lng - p.lng) * rad) / 2) ** 2
  return Math.round(2 * 6371 * Math.asin(Math.sqrt(x)) * 1.3) // línea recta + 30 % por carretera
}

const principal = (u) => Object.entries(u || {}).sort((a, b) => b[1] - a[1])[0]?.[0] || null

// Cada sucursal que tiene la llanta, con su ruta hacia el destino y cuándo llegaría. Primero lo que llega antes;
// a la misma hora, las rutas que ya tienen viajes frecuentes (se aprovecha el viaje) y luego las más cercanas.
export function opciones({ red, destino, rutas, dias = 180, exactas = {}, ahora = new Date() }) {
  return Object.entries(red || {}).filter(([s, n]) => s !== destino && n >= 1).map(([suc, n]) => {
    const r = rutas?.[suc]?.[destino], ex = exactas[`${suc}>${destino}`]
    const km = ex?.km ?? kmEntre(suc, destino, rutas)
    const base = { suc, piezas: Math.floor(n), viajes: r?.viajes || 0, semana: r ? (r.viajes / dias) * 7 : 0, unidad: principal(r?.unidades), dias: r?.dias, fletera: r?.fletera || 0 }
    if (km == null) return { ...base, km: null } // sin ubicación ni viajes: no se puede estimar
    const horas = ex?.horas ?? km / AJUSTES.kmh, salida = salidaDe(ahora, r?.hora)
    return { ...base, km, horas, exacta: !!ex, salida, ...llegadaDe(salida, horas) }
  }).sort((a, b) => (a.llegada ?? Infinity) - (b.llegada ?? Infinity) || (b.semana >= 1) - (a.semana >= 1) || (a.km ?? 1e9) - (b.km ?? 1e9))
}

// Dos planes: lo más rápido (junta de varias sucursales) y con menos envíos (una sola si alcanza)
export function planes(ops, cantidad, local = 0) {
  const falta = Math.max(0, cantidad - Math.max(0, Math.floor(local)))
  const tomar = (lista) => {
    let r = falta
    const tramos = []
    for (const o of lista) {
      if (r <= 0) break
      tramos.push({ ...o, toma: Math.min(r, o.piezas) })
      r -= Math.min(r, o.piezas)
    }
    return { tramos, faltan: r, llegada: tramos.length ? new Date(Math.max(...tramos.map((t) => +t.llegada))) : null }
  }
  const validas = ops.filter((o) => o.llegada)
  const rapido = tomar(validas)
  // Menos envíos: cuántas sucursales hacen falta como mínimo (tomando de las que más tienen) y, con ese número, la combinación que llega antes
  const porPiezas = [...validas].sort((a, b) => b.piezas - a.piezas || a.llegada - b.llegada)
  let k = 0
  for (let suma = 0; k < porPiezas.length && suma < falta; k++) suma += porPiezas[k].piezas
  let mejor = null
  const combinar = (ini, elegidas, suma) => {
    if (elegidas.length === k) {
      const t = Math.max(...elegidas.map((o) => +o.llegada))
      if (suma >= falta && (!mejor || t < mejor.t)) mejor = { t, lista: elegidas }
      return
    }
    for (let i = ini; i < validas.length; i++) combinar(i + 1, [...elegidas, validas[i]], suma + validas[i].piezas)
  }
  if (k <= 4) combinar(0, [], 0) // shortcut: hasta 4 envíos se prueban todas las combinaciones (máx. ~1,800 con 16 sucursales)
  const pocos = tomar(mejor?.lista || porPiezas)
  const iguales = rapido.tramos.map((t) => t.suc).join() === pocos.tramos.map((t) => t.suc).join()
  return { local: Math.min(cantidad, Math.max(0, Math.floor(local))), falta, rapido, pocos, iguales }
}

// Fecha como la dice la gente: "hoy 13:30", "mañana 10:00", "jueves 11 dic., 10:00"
export function cuando(d, ahora = new Date()) {
  if (!d) return '—'
  const hora = d.toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit' })
  const dd = Math.round((new Date(d).setHours(0, 0, 0, 0) - new Date(ahora).setHours(0, 0, 0, 0)) / 864e5)
  if (dd === 0) return `hoy ${hora}`
  if (dd === 1) return `mañana ${hora}`
  return `${d.toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'short' })}, ${hora}`
}

// Comprobaciones con fechas fijas: 8 dic 2026 es martes, 12 sábado, 14 lunes
{
  const mar10 = new Date(2026, 11, 8, 10, 0) // martes 10:00
  const s1 = salidaDe(mar10, 11), s2 = salidaDe(new Date(2026, 11, 8, 15, 0), 11), s3 = salidaDe(new Date(2026, 11, 12, 14, 0), null) // sábado 14:00
  console.assert(s1.getDate() === 8 && horaDe(s1) === 12, 'antes del corte sale hoy cuando ya está surtido')
  console.assert(s2.getDate() === 9 && horaDe(s2) === 11, 'después del corte sale mañana a su hora')
  console.assert(s3.getDate() === 14 && horaDe(s3) === 11, 'sábado tarde: el lunes')
  const l1 = llegadaDe(new Date(2026, 11, 8, 17, 0), 4)
  console.assert(l1.espera && l1.llegada.getDate() === 9 && horaDe(l1.llegada) === 9, 'llega de noche: se recibe a las 9')
  const op = (suc, piezas, h) => ({ suc, piezas, llegada: new Date(2026, 11, 9, h) })
  const p = planes([op('A', 2, 10), op('B', 3, 12), op('C', 6, 15)], 4, 1)
  console.assert(p.falta === 3 && p.rapido.tramos.map((t) => t.suc).join() === 'A,B' && p.rapido.tramos[1].toma === 1, 'rápido junta A y B')
  console.assert(p.pocos.tramos.length === 1 && p.pocos.tramos[0].suc === 'B', 'menos envíos: la primera que alcanza sola')
  console.assert(planes([op('A', 1, 10)], 4).rapido.faltan === 3, 'no alcanza en la red')
  const q = planes([op('A', 2, 10), op('D', 5, 11), op('B', 3, 12), op('C', 6, 15)], 7)
  console.assert(q.pocos.tramos.map((t) => t.suc).join() === 'A,D', 'menos envíos: con 2 envíos, la pareja que llega antes')
}
