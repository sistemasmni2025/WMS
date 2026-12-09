import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { Play, Square, TrafficCone } from 'lucide-react'

// Mapa real del traspaso o pedido: calles de OpenStreetMap (se mueve, hace zoom y muestra nombres de calles al acercarse)
// y dos rutas PARA CAMIÓN calculadas con Valhalla: por cuota y evitando casetas, con km y tiempo de cada una.
// shortcut: tiles de OpenStreetMap y valhalla1.openstreetmap.de son servicios públicos de uso ligero; para producción,
//           un proveedor con contrato. Tráfico y accidentes/obras: TomTom (plan gratuito) por el servidor, si tiene TOMTOM_KEY.
// GPS: si llegan posiciones reales (prop `posiciones`), el camión se dibuja ahí con su rastro; sin GPS no se inventa.
const TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
const ATRIB = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · rutas <a href="https://valhalla.github.io/valhalla/">Valhalla</a>'
const VALHALLA = 'https://valhalla1.openstreetmap.de/route'
const API = `${import.meta.env.BASE_URL}api`

// Incidentes de TomTom (por el servidor): icono por tipo
const ICONO_INC = { 1: ['💥', '#E32323'], 6: ['🐢', '#F2A900'], 7: ['⛔', '#F2A900'], 8: ['⛔', '#E32323'], 9: ['🚧', '#F2A900'], 14: ['⚠️', '#F2A900'], 11: ['🌊', '#27509B'] }
const incidente = (cat) => {
  const [e] = ICONO_INC[cat] || ['⚠️']
  // Todo lo que pasa en la carretera, en rojo para que se vea de inmediato
  return L.divIcon({ className: '', iconSize: [0, 0], html: `<div style="transform:translate(-50%,-50%);width:32px;height:32px;border-radius:50%;background:#E32323;border:3px solid #fff;display:grid;place-items:center;font-size:15px;box-shadow:0 0 0 2px #E32323,0 4px 12px -2px rgba(227,35,35,.7)">${e}</div>` })
}
const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

const punto = (color, txt) => L.divIcon({
  className: '',
  iconSize: [0, 0],
  html: `<div style="transform:translate(-50%,-100%);display:flex;flex-direction:column;align-items:center">
    <div style="background:#fff;border:2px solid ${color};border-radius:10px;padding:3px 8px;font:700 13px Saira,system-ui;color:#0F1E3D;white-space:nowrap;box-shadow:0 4px 12px -4px rgba(15,30,61,.4)">${txt}</div>
    <div style="width:14px;height:14px;border-radius:50%;background:${color};border:3px solid #fff;margin-top:4px;box-shadow:0 2px 6px rgba(15,30,61,.4)"></div></div>`,
})
const camion = L.divIcon({
  className: '',
  iconSize: [0, 0],
  html: `<div style="transform:translate(-50%,-50%);width:40px;height:40px;border-radius:50%;background:#27509B;border:3px solid #FCE500;display:grid;place-items:center;box-shadow:0 6px 16px -4px rgba(15,30,61,.6)">
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/></svg></div>`,
})

// Polilínea codificada de Valhalla (precisión 6)
export function decodificar(txt, prec = 6) {
  const out = [], f = 10 ** prec
  let i = 0, lat = 0, lng = 0
  while (i < txt.length) {
    for (const k of [0, 1]) {
      let b, r = 0, s = 0
      do { b = txt.charCodeAt(i++) - 63; r |= (b & 31) << s; s += 5 } while (b >= 32)
      const d = r & 1 ? ~(r >> 1) : r >> 1
      if (k === 0) lat += d; else lng += d
    }
    out.push([lat / f, lng / f])
  }
  return out
}
console.assert(JSON.stringify(decodificar('_p~iF~ps|U_ulLnnqC_mqNvxq`@', 5)) === JSON.stringify([[38.5, -120.2], [40.7, -120.95], [43.252, -126.453]]), 'polyline')

export const ruta = (puntos, tolls, signal) => fetch(`${VALHALLA}?json=${encodeURIComponent(JSON.stringify({
  locations: puntos.map(([lat, lon]) => ({ lat, lon })), costing: 'truck', costing_options: { truck: { use_tolls: tolls } }, units: 'kilometers', directions_type: 'none',
}))}`, { signal }).then((r) => (r.ok ? r.json() : Promise.reject(new Error('sin ruta')))).then((j) => {
  const legs = j.trip?.legs || []
  if (!legs.length) throw new Error('sin ruta')
  return { coords: legs.flatMap((l) => decodificar(l.shape)), km: j.trip.summary.length, horas: j.trip.summary.time / 3600, peaje: j.trip.summary.has_toll }
})

export const tiempo = (h) => (h == null ? '' : h < 1 ? `${Math.round(h * 60)} min` : `${Math.floor(h)} h ${String(Math.round((h % 1) * 60)).padStart(2, '0')} min`)

export default function MapaRuta({ origen, destino, escala, etapa, posiciones }) {
  const caja = useRef(null), ref = useRef({})
  const [rutas, setRutas] = useState(null) // { cuota, libre } o { recta }
  const [ver, setVer] = useState('cuota')
  const [anda, setAnda] = useState(false)
  const [trafico, setTrafico] = useState(null) // null = sin clave de TomTom; true/false = capa prendida
  const [incidentes, setIncidentes] = useState([])

  useEffect(() => {
    const mapa = L.map(caja.current, { zoomControl: false, scrollWheelZoom: true })
    L.control.zoom({ position: 'bottomright' }).addTo(mapa)
    L.control.scale({ imperial: false, position: 'bottomright' }).addTo(mapa)
    L.tileLayer(TILES, { attribution: ATRIB, maxZoom: 19 }).addTo(mapa)
    const a = [origen.lat, origen.lng], b = [destino.lat, destino.lng], e = escala && [escala.lat, escala.lng]
    const todos = [a, ...(e ? [e] : []), b]
    L.marker(a, { icon: punto('#27509B', origen.nombre) }).addTo(mapa)
    if (e) L.marker(e, { icon: punto('#27509B', escala.nombre) }).addTo(mapa)
    L.marker(b, { icon: punto('#E0B800', destino.nombre) }).addTo(mapa)
    // Si el mapa se dibuja oculto (sin tamaño), el encuadre se hace en cuanto tenga tamaño
    let pendiente = null
    const encuadre = (pts) => {
      if (!caja.current?.clientWidth) { pendiente = pts; return }
      pendiente = null
      mapa.fitBounds(L.latLngBounds(pts), { paddingTopLeft: [40, 150], paddingBottomRight: [60, 60] })
    }
    const obs = new ResizeObserver(() => { mapa.invalidateSize(); if (pendiente) encuadre(pendiente) })
    obs.observe(caja.current)
    encuadre(todos)

    const gps = (posiciones || []).filter((p) => p.lat && p.lng)
    if (gps.length) { // posiciones reales: rastro y camión en la última
      L.polyline(gps.map((p) => [p.lat, p.lng]), { color: '#1E9E5A', weight: 4 }).addTo(mapa)
      L.marker([gps.at(-1).lat, gps.at(-1).lng], { icon: camion, zIndexOffset: 800 }).addTo(mapa)
    } else {
      if (etapa === 'embarque') L.marker(a, { icon: camion, zIndexOffset: 500 }).addTo(mapa)
      if (etapa === 'recibido') L.marker(b, { icon: camion, zIndexOffset: 500 }).addTo(mapa)
    }

    const capas = {}
    ref.current = { mapa, capas }
    const ctl = new AbortController()
    Promise.allSettled([ruta(todos, 1, ctl.signal), ruta(todos, 0, ctl.signal)]).then(([c, l]) => {
      if (ctl.signal.aborted) return
      const cuota = c.status === 'fulfilled' ? c.value : null
      let libre = l.status === 'fulfilled' ? l.value : null
      if (cuota && libre && Math.abs(libre.km - cuota.km) < 0.5) libre = null // misma ruta: no hay alternativa libre
      if (!cuota && !libre) { // sin servicio de rutas: línea directa punteada
        capas.recta = L.polyline(todos, { color: '#27509B', weight: 4, dashArray: '10 10' }).addTo(mapa)
        setRutas({ recta: { km: todos.slice(1).reduce((t, p, i) => t + mapa.distance(todos[i], p), 0) / 1000 } })
        return
      }
      if (libre) capas.libre = L.polyline(libre.coords, { color: '#5B6B82', weight: 5, dashArray: '2 9', lineCap: 'round' }).addTo(mapa)
      if (cuota) {
        // Ruta en amarillo con orilla oscura: resalta sobre cualquier fondo del mapa
        capas.halo = L.polyline(cuota.coords, { color: '#0F1E3D', weight: 11, opacity: 0.75 }).addTo(mapa)
        capas.cuota = L.polyline(cuota.coords, { color: '#FCE500', weight: 6, className: etapa === 'transito' && !gps.length ? 'ruta-viva' : '' }).addTo(mapa)
      }
      encuadre([...(cuota?.coords || []), ...(libre?.coords || [])])
      setRutas({ cuota, libre })
      // Tráfico en vivo y accidentes/obras a lo largo de la ruta (solo si el servidor tiene clave de TomTom)
      fetch(`${API}/mapa/estado`).then((r) => r.json()).then(async (est) => {
        if (!est.trafico || ctl.signal.aborted) return
        capas.trafico = L.tileLayer(`${API}/mapa/trafico/{z}/{x}/{y}.png`, { opacity: 0.85, maxZoom: 19, zIndex: 5 }).addTo(mapa)
        setTrafico(true)
        const bb = L.latLngBounds([...(cuota?.coords || []), ...(libre?.coords || [])]).pad(0.05)
        const todosInc = await fetch(`${API}/mapa/incidentes?bbox=${[bb.getWest(), bb.getSouth(), bb.getEast(), bb.getNorth()].join(',')}`, { signal: ctl.signal }).then((r) => (r.ok ? r.json() : []))
        // Solo lo que está sobre la ruta (a menos de 300 m de la cuota o de la libre); los cierres de calles de la ciudad no le importan al camión
        const traza = [...(cuota?.coords || []), ...(libre?.coords || [])].filter((_, i) => i % 2 === 0)
        const inc = todosInc.filter((i) => traza.some((p) => mapa.distance(p, [i.lat, i.lng]) < 300))
        capas.incidentes = L.layerGroup(inc.map((i) => L.marker([i.lat, i.lng], { icon: incidente(i.categoria), zIndexOffset: 400 })
          .bindPopup(`<b>${esc(i.tipo)}</b>${i.carretera ? ` · ${esc(i.carretera)}` : ''}<br>${esc(i.descripcion)}${i.desde ? `<br><small>De ${esc(i.desde)} a ${esc(i.hasta)}</small>` : ''}${i.retrasoMin ? `<br><b>Retraso: ${i.retrasoMin} min</b>` : ''}`))).addTo(mapa)
        setIncidentes(inc)
      }).catch(() => {})
      if (!cuota) setVer('libre')
    })
    return () => { ctl.abort(); obs.disconnect(); clearInterval(ref.current.anim); mapa.remove() }
  }, [origen.lat, origen.lng, destino.lat, destino.lng, origen.nombre, destino.nombre, escala?.lat, escala?.lng, escala?.nombre, etapa, posiciones])

  // Resalta la ruta elegida
  useEffect(() => {
    const { capas } = ref.current
    if (!capas || !rutas) return
    capas.cuota?.setStyle({ opacity: ver === 'cuota' ? 1 : 0.35 })
    capas.halo?.setStyle({ opacity: ver === 'cuota' ? 0.75 : 0.2 })
    capas.libre?.setStyle({ color: ver === 'libre' ? '#0F1E3D' : '#5B6B82', weight: ver === 'libre' ? 6 : 5, opacity: ver === 'libre' ? 1 : 0.7 })
    if (ver === 'libre') capas.libre?.bringToFront(); else capas.cuota?.bringToFront()
  }, [ver, rutas])

  // Prender o apagar la capa de tráfico y los incidentes
  useEffect(() => {
    const { mapa, capas } = ref.current
    if (!mapa || trafico === null) return
    for (const k of ['trafico', 'incidentes']) if (capas[k]) trafico ? capas[k].addTo(mapa) : capas[k].remove()
  }, [trafico])

  // "Ver recorrido": el camión avanza por la ruta elegida. Es una simulación hasta que haya GPS.
  const recorrer = () => {
    const r = ref.current, pts = rutas?.[ver]?.coords
    clearInterval(r.anim); r.movil?.remove()
    if (anda || !pts?.length) { setAnda(false); return }
    setAnda(true)
    r.movil = L.marker(pts[0], { icon: camion, zIndexOffset: 900 }).addTo(r.mapa)
    const paso = Math.max(1, Math.floor(pts.length / 300)) // ~10 s sin importar lo larga que sea la ruta
    let i = 0
    r.anim = setInterval(() => {
      i = Math.min(i + paso, pts.length - 1)
      r.movil.setLatLng(pts[i])
      if (i >= pts.length - 1) { clearInterval(r.anim); setAnda(false) }
    }, 33)
  }

  const op = (k, txt, x) => x && (
    <button type="button" onClick={() => setVer(k)} aria-pressed={ver === k}
      className={`pointer-events-auto text-left rounded-xl px-3 py-2 shadow border-2 transition-colors ${ver === k ? 'bg-white border-azul' : 'bg-white/90 border-transparent'}`}>
      <div className="flex items-center gap-2 text-xs font-bold text-gris">
        <span className={`inline-block w-6 h-1.5 rounded-full ${k === 'cuota' ? 'bg-etiqueta ring-2 ring-negro' : 'bg-[repeating-linear-gradient(90deg,#0F1E3D_0_3px,transparent_3px_8px)]'}`} />{txt}
      </div>
      <div className="font-bold"><span className="num">{Math.round(x.km).toLocaleString('es-MX')} km</span>, {tiempo(x.horas)}</div>
      {k === 'libre' && x.peaje && <div className="text-[11px] text-exceso font-semibold">Aún cruza algún tramo de cuota</div>}
    </button>
  )
  const dif = rutas?.cuota && rutas?.libre ? rutas.libre.horas - rutas.cuota.horas : null
  return (
    <div className="relative">
      <div ref={caja} className="h-[460px] md:h-[540px] rounded-xl overflow-hidden z-0" />
      <div className="absolute z-[500] top-3 left-3 right-3 flex flex-wrap items-start gap-2 pointer-events-none">
        {rutas?.recta ? <span className="rounded-lg bg-white/95 shadow px-3 py-1.5 text-sm font-semibold">En línea recta: <span className="num">{Math.round(rutas.recta.km)} km</span> (sin servicio de rutas)</span> : <>
          {op('cuota', 'Por cuota (camión)', rutas?.cuota)}
          {op('libre', 'Evitando casetas', rutas?.libre)}
          {dif != null && <span className="self-center rounded-lg bg-white/95 shadow px-3 py-1.5 text-sm text-gris">La libre tarda <b className="text-tinta">{tiempo(Math.abs(dif))}</b> {dif >= 0 ? 'más' : 'menos'}</span>}
          {!rutas && <span className="rounded-lg bg-white/95 shadow px-3 py-1.5 text-sm text-gris">Calculando rutas…</span>}
        </>}
      </div>
      <div className="absolute z-[500] bottom-3 left-3 flex flex-wrap items-center gap-2">
        {rutas && !rutas.recta && (
          <button type="button" onClick={recorrer} className="h-10 px-3.5 rounded-lg bg-azul text-white text-sm font-bold inline-flex items-center gap-2 shadow">
            {anda ? <Square size={15} /> : <Play size={15} />}{anda ? 'Detener' : 'Ver recorrido'}
          </button>
        )}
        {trafico !== null && (
          <button type="button" onClick={() => setTrafico((t) => !t)} aria-pressed={trafico} className={`h-10 px-3.5 rounded-lg text-sm font-bold inline-flex items-center gap-2 shadow ${trafico ? 'bg-etiqueta text-negro' : 'bg-white text-tinta'}`}>
            <TrafficCone size={15} />Tráfico{incidentes.length ? ` · ${incidentes.length} ${incidentes.length === 1 ? 'incidente' : 'incidentes'}` : ''}
          </button>
        )}
        <span className="rounded-lg bg-white/95 shadow px-3 py-1.5 text-xs text-gris max-w-[340px]">{(posiciones || []).length ? 'Ubicación del GPS en vivo' : 'Sin GPS: el recorrido es una simulación; con GPS se verá el camión en vivo'}</span>
      </div>
    </div>
  )
}
