import { useEffect, useMemo, useRef, useState } from 'react'
import maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { Search, X, ChevronLeft, Crosshair, Route, MapPin, Package, Globe2, TrafficCone, Flag, Maximize2 } from 'lucide-react'
import { SUCURSAL, SUCURSALES_REALES } from '../data'
import { coordSuc } from '../carrusel'
import { coordenadas } from './Traspasos'
import { ruta, tiempo, ajustarACalle } from '../bodega/MapaRuta'
import { situacion, estadoUnidad, visto, COLOR, sucursalDeUnidad, km, anda, vehiculoDe, tramo, motor, velocidadDe } from '../gps'

// Módulo GPS: dónde está cada unidad en este momento. Búsqueda por nombre, modelo o placa; al elegir una se sigue en vivo.
const BASE = import.meta.env.BASE_URL
const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
export const minuscula = (t) => t.charAt(0).toLowerCase() + t.slice(1)
const fmt = (n) => Math.round(n).toLocaleString('es-MX')
const ORDEN = { en: 0, encendida: 1, apagada: 2, sinsenal: 3 }
const FILTROS = [['todas', 'Todas'], ['en', 'En movimiento'], ['encendida', 'Paradas con motor'], ['apagada', 'Apagadas'], ['sinsenal', 'Sin señal']]
export const camionSvg = (t) => `<svg width="${t}" height="${t}" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/></svg>`

// Última posición de todas las unidades; se vuelve a pedir cada minuto
export function useFlota(cada = 30e3) { // el servidor consulta cada minuto; andando, el GPS manda cada 2 min
  const [flota, setFlota] = useState([])
  useEffect(() => {
    let vivo = true
    const pedir = () => fetch(`${BASE}api/unidades`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null)
      .then((d) => vivo && d && setFlota((d.unidades || []).filter((u) => u.lat != null && u.lng != null)))
    pedir()
    const t = setInterval(pedir, cada)
    return () => { vivo = false; clearInterval(t) }
  }, [cada])
  return flota
}

// Una unidad al momento y su recorrido de hoy, cada 30 s (al servidor le pide su última señal a AVITEC)
export function useUnidadViva(id) {
  const [detalle, setDetalle] = useState(null)
  const [recorrido, setRecorrido] = useState([])
  useEffect(() => {
    setDetalle(null); setRecorrido([])
    if (!id) return
    let vivo = true
    const pedir = () => {
      fetch(`${BASE}api/unidades/${id}`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null).then((d) => vivo && d && setDetalle(d))
      fetch(`${BASE}api/unidades/${id}/recorrido`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : [])).catch(() => []).then((p) => vivo && setRecorrido(p || []))
    }
    pedir()
    const t = setInterval(pedir, 30e3)
    return () => { vivo = false; clearInterval(t) }
  }, [id])
  return [detalle, recorrido]
}

// Sucursal más cercana: "En Celaya" o "A 12 km de Celaya"
export function cercaDe(u) {
  let mejor = null
  for (const s of SUCURSALES_REALES) {
    const c = coordSuc(s.clave)
    if (!c) continue
    const d = km(u, c)
    if (!mejor || d < mejor.d) mejor = { d, nombre: s.nombre }
  }
  return !mejor ? '' : mejor.d < 1.5 ? `En ${mejor.nombre}` : `A ${fmt(mejor.d)} km de ${mejor.nombre}`
}

// A dónde va: el traspaso más reciente que lleva y todavía no se recibe (si van varios al mismo lugar, se juntan)
export function destinoDe(u) {
  const pend = (u?.lleva || []).filter((x) => !/recibido/i.test(x.estado || '')).sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)))
  const c = pend[0] && coordenadas(pend[0].destino)
  return c ? { ...c, folios: pend.filter((x) => x.destino === pend[0].destino).map((x) => x.folio) } : null
}
const horaLlegada = (h) => {
  const f = new Date(Date.now() + h * 3600e3), hoy = f.toDateString() === new Date().toDateString()
  return `${hoy ? '' : f.toLocaleDateString('es-MX', { weekday: 'long' }) + ' '}${f.toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit' })}`
}

export default function Gps({ elegida }) {
  const flota = useFlota()
  const [q, setQ] = useState('')
  const [filtro, setFiltro] = useState('todas')
  const [suc, setSuc] = useState('')
  const [seguir, setSeguir] = useState(true)
  const [verRecorrido, setVerRecorrido] = useState(false)
  const [camino, setCamino] = useState(null) // ruta de donde va a su destino: { km, horas }
  const [enfoque, setEnfoque] = useState(null) // 'ruta' o 'unidad': mueve la cámara

  const [detalle, recorrido] = useUnidadViva(elegida)
  useEffect(() => setSeguir(true), [elegida])

  const todas = useMemo(() => flota.map((u) => (detalle && u.unidad === detalle.unidad ? { ...u, ...detalle } : u)), [flota, detalle])
  const sucs = useMemo(() => [...new Set(todas.map(sucursalDeUnidad))].sort(), [todas])
  const cuenta = useMemo(() => Object.fromEntries(FILTROS.map(([k]) => [k, todas.filter((u) => (!suc || sucursalDeUnidad(u) === suc) && (k === 'todas' || situacion(u) === k)).length])), [todas, suc])
  const lista = useMemo(() => {
    const t = q.trim().toLowerCase().replace(/[\s-]+/g, '')
    return todas.filter((u) => (!suc || sucursalDeUnidad(u) === suc) && (filtro === 'todas' || situacion(u) === filtro)
      && (!t || [u.nombre, vehiculoDe(u.modelo).nombre, u.placa, u.chofer?.chofer].some((x) => x && x.toLowerCase().replace(/[\s-]+/g, '').includes(t))))
      .sort((a, b) => ORDEN[situacion(a)] - ORDEN[situacion(b)] || a.nombre.localeCompare(b.nombre))
  }, [todas, q, filtro, suc])
  const sel = elegida && todas.find((u) => u.unidad === elegida)
  const destino = useMemo(() => destinoDe(sel), [sel?.unidad, JSON.stringify(sel?.lleva)]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => setCamino(null), [elegida, destino?.nombre])
  const elegir = (id) => { location.hash = id ? `#/gps/${id}` : '#/gps' }

  return (
    <div className="relative flex flex-col gap-4 lg:block lg:h-[calc(100vh-4.5rem)] lg:rounded-2xl lg:overflow-hidden lg:border lg:border-linea">
      <MapaGps unidades={lista} sel={sel} recorrido={verRecorrido ? recorrido : []} previa={recorrido.at(-2)} seguir={seguir} onElegir={elegir} onMover={() => setSeguir(false)}
        destino={destino} camino={camino} onCamino={setCamino} enfoque={enfoque} />
      <section className="flex flex-col min-h-0 bg-white rounded-2xl border border-linea overflow-hidden lg:absolute lg:left-3 lg:top-3 lg:bottom-3 lg:w-[370px] lg:bg-white/95 lg:backdrop-blur lg:shadow-2xl lg:shadow-black/30 lg:border-white/60 z-10">
        {sel ? <Detalle u={sel} recorrido={recorrido} destino={destino} camino={camino} enfocar={(k) => { setEnfoque({ k, n: Date.now() }); setSeguir(k === 'unidad') }} seguir={seguir} setSeguir={setSeguir} verRecorrido={verRecorrido} setVerRecorrido={setVerRecorrido} volver={() => elegir(null)} /> : (
          <>
            <header className="p-4 pb-3 border-b border-linea space-y-3">
              <div>
                <h1 className="ancha font-extrabold text-2xl leading-none">GPS</h1>
                <p className="text-xs text-gris mt-1">Dónde está cada unidad en este momento</p>
              </div>
              <label className="relative block">
                <span className="sr-only">Buscar unidad</span>
                <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-gris" />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Unidad, modelo, placa o chofer"
                  className="w-full h-11 pl-10 pr-9 rounded-xl border border-linea bg-white focus:border-azul outline-none" />
                {q && <button onClick={() => setQ('')} className="absolute right-1.5 top-1/2 -translate-y-1/2 size-8 grid place-items-center rounded-md hover:bg-panel2" aria-label="Limpiar búsqueda"><X size={16} /></button>}
              </label>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtrar por situación">
                {FILTROS.map(([k, t]) => (
                  <button key={k} aria-pressed={filtro === k} onClick={() => setFiltro(k)}
                    className={`h-9 px-3 rounded-lg border text-sm font-semibold inline-flex items-center gap-1.5 ${filtro === k ? 'bg-azul text-white border-azul' : 'bg-white border-linea hover:border-azul/60'}`}>
                    {k !== 'todas' && <span className="size-2.5 rounded-full" style={{ background: COLOR[k] }} aria-hidden />}{t}<span className="num text-xs opacity-75">{cuenta[k]}</span>
                  </button>
                ))}
              </div>
              <label className="flex items-center gap-2 text-sm">
                <span className="text-gris">Sucursal</span>
                <select value={suc} onChange={(e) => setSuc(e.target.value)} className="h-9 pl-2 pr-7 rounded-lg border border-linea bg-white font-semibold focus:border-azul outline-none">
                  <option value="">Todas</option>
                  {sucs.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </label>
            </header>
            <ul className="flex-1 min-h-0 overflow-y-auto divide-y divide-linea max-h-[60vh] lg:max-h-none">
              {lista.map((u) => (
                <li key={u.unidad}>
                  <button onClick={() => elegir(u.unidad)} className="w-full text-left flex items-start gap-3 px-4 py-3 hover:bg-panel2/60">
                    <span className="mt-1.5 size-3 rounded-full shrink-0" style={{ background: COLOR[situacion(u)] }} aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-2"><b className="num truncate">{u.nombre}</b><span className="text-xs text-gris shrink-0">{visto(u).replace(/^Sin señal desde el /, 'desde ')}</span></span>
                      <span className="block text-sm text-gris truncate">{vehiculoDe(u.modelo).nombre || 'Modelo sin registrar'}{u.chofer && <> · {u.chofer.chofer}</>}</span>
                      <span className="block text-sm truncate">{estadoUnidad(u).split(',')[0]}, <span className="text-gris">{minuscula(cercaDe(u))}</span></span>
                      {u.lleva?.length > 0 && <span className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-azul"><Package size={13} aria-hidden />Lleva {u.lleva.map((x) => x.folio).join(', ')}</span>}
                    </span>
                  </button>
                </li>
              ))}
              {!lista.length && <li className="p-8 text-center text-gris">{flota.length ? 'Ninguna unidad con ese filtro.' : 'Todavía no hay posiciones de las unidades.'}</li>}
            </ul>
            <p className="px-4 py-2 text-xs text-gris border-t border-linea">{lista.length} de {todas.length} unidades. Las posiciones se actualizan cada 10 minutos; la unidad elegida, cada 30 segundos.</p>
          </>
        )}
      </section>
    </div>
  )
}

const iniciales = (t) => t.split(',')[0].trim().split(/\s+/).slice(0, 2).map((p) => p[0]).join('').toUpperCase()
const fechaCorta = (f) => new Date(f + 'T12:00').toLocaleDateString('es-MX', { day: 'numeric', month: 'short' })

function Detalle({ u, recorrido, destino, camino, enfocar, seguir, setSeguir, verRecorrido, setVerRecorrido, volver }) {
  const s = situacion(u), v = vehiculoDe(u.modelo)
  const recorridoKm = recorrido.reduce((t, p, i) => (i ? t + km(recorrido[i - 1], p) : 0), 0)
  const datos = [
    ['Velocidad', s === 'sinsenal' ? '—' : `${fmt(velocidadDe(u))} km/h`],
    ['Motor', s === 'sinsenal' ? '—' : motor(u) == null ? 'Sin dato' : motor(u) ? 'Encendido' : 'Apagado'],
    ['Última señal', visto(u)],
    ['Kilometraje', u.km != null ? `${fmt(u.km)} km` : 'Sin dato'],
    ['Hoy recorrió', recorrido.length > 1 ? `${fmt(recorridoKm)} km aprox.` : 'Sin recorrido'],
    ['Placa', u.placa ? u.placa.split('-').pop() : '—'],
  ]
  return (
    <div className="flex flex-col min-h-0 overflow-y-auto">
      <div className="p-4 border-b border-linea">
        <button onClick={volver} className="-ml-1 mb-2 h-9 pr-2 inline-flex items-center gap-1 text-sm font-semibold text-azul hover:underline"><ChevronLeft size={18} />Todas las unidades</button>
        {v.foto && (
          <figure className="-mx-4 mb-3 px-6 pt-1 pb-2 bg-gradient-to-b from-[#eef3f8] to-white">
            {v.credito
              ? <img src={`${BASE}vehiculos/${v.foto}`} alt={v.nombre} className="w-full h-40 object-cover rounded-xl shadow-md" />
              : <img src={`${BASE}vehiculos/${v.foto}`} alt={v.nombre} className={`mx-auto mix-blend-multiply object-contain ${v.logo ? 'h-20 my-4 opacity-80' : 'w-full max-h-40'}`} />}
            {!v.logo && <figcaption className="text-[11px] text-gris text-center mt-1">Foto de referencia del modelo{v.credito && <>. Foto: {v.credito}</>}</figcaption>}
          </figure>
        )}
        <h1 className="ancha font-extrabold text-2xl leading-tight num break-all">{u.nombre}</h1>
        <p className="text-gris text-sm">{[v.nombre, u.color && minuscula(u.color.trim())].filter(Boolean).join(', ') || 'Modelo sin registrar'}</p>
        {u.chofer && (
          <p className="mt-3 flex items-center gap-2.5">
            <span className="size-9 rounded-full bg-azul text-white grid place-items-center text-sm font-bold shrink-0" aria-hidden>{iniciales(u.chofer.chofer)}</span>
            <span className="min-w-0"><b className="block leading-tight">{u.chofer.chofer}</b><span className="text-xs text-gris">Chofer en su último traslado, {fechaCorta(u.chofer.fecha)}</span></span>
          </p>
        )}
        <p className="mt-3 inline-flex items-center gap-2 font-semibold"><span className="size-3 rounded-full" style={{ background: COLOR[s] }} aria-hidden />{estadoUnidad(u)}</p>
        <p className="mt-1 text-sm text-gris flex items-center gap-1.5"><MapPin size={15} aria-hidden />{cercaDe(u)}</p>
        {destino && (
          <div className="mt-3 rounded-xl bg-[#0F1E3D] text-white p-3">
            <div className="flex items-start gap-2.5">
              <span className="size-9 rounded-lg bg-etiqueta text-negro grid place-items-center shrink-0"><Flag size={18} aria-hidden /></span>
              <div className="min-w-0 flex-1">
                <div className="text-[11px] text-white/60">Va a</div>
                <div className="font-bold text-lg leading-tight">{destino.nombre}</div>
                <div className="text-sm text-white/80 num">{!camino ? 'Calculando ruta…' : camino.km < 1 ? 'Ya está llegando' : <>Faltan {fmt(camino.km)} km, {tiempo(camino.horas)}. Llega aprox. <b className="text-etiqueta">{horaLlegada(camino.horas)}</b></>}</div>
                <div className="text-xs text-white/50 mt-0.5 truncate">Lleva {destino.folios.join(', ')}</div>
              </div>
            </div>
            <button onClick={() => enfocar('ruta')} className="mt-2.5 h-9 px-3 rounded-lg bg-white/10 hover:bg-white/20 text-sm font-semibold inline-flex items-center gap-1.5"><Maximize2 size={15} />Ver ruta completa</button>
          </div>
        )}
        {u.falla && <p className="mt-2 text-xs text-exceso">No se pudo consultar al momento; se muestra la última posición conocida.</p>}
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 p-4 border-b border-linea">
        {datos.map(([t, v]) => <div key={t}><dt className="text-xs text-gris">{t}</dt><dd className="font-semibold num">{v}</dd></div>)}
      </dl>
      <div className="p-4 border-b border-linea">
        <h2 className="font-bold mb-2">Lo que lleva</h2>
        {u.lleva?.length ? (
          <ul className="space-y-2">
            {u.lleva.map((x) => {
              const aqui = x.sucursal === SUCURSAL.clave
              const txt = <><b className="num">{x.folio}</b> de {x.origen} a {x.destino}<span className="block text-xs text-gris">Viaje del {new Date(x.fecha + 'T12:00').toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'short' })}</span></>
              return <li key={x.sucursal + x.folio} className="text-sm">{aqui ? <a href={`#/traspasos/s-${x.folio}`} className="block hover:text-azul">{txt}</a> : txt}</li>
            })}
          </ul>
        ) : <p className="text-sm text-gris">No tiene traspasos registrados en los últimos 3 días.</p>}
      </div>
      <div className="p-4 flex flex-wrap gap-2">
        <button aria-pressed={seguir} onClick={() => (seguir ? setSeguir(false) : enfocar('unidad'))} className={`h-10 px-3.5 rounded-lg border text-sm font-semibold inline-flex items-center gap-1.5 ${seguir ? 'bg-azul text-white border-azul' : 'bg-white border-linea hover:border-azul'}`}><Crosshair size={16} />Seguir en el mapa</button>
        <button aria-pressed={verRecorrido} onClick={() => setVerRecorrido(!verRecorrido)} className={`h-10 px-3.5 rounded-lg border text-sm font-semibold inline-flex items-center gap-1.5 ${verRecorrido ? 'bg-azul text-white border-azul' : 'bg-white border-linea hover:border-azul'}`}><Route size={16} />Recorrido de hoy</button>
      </div>
    </div>
  )
}

// ---- Mapa: globo terráqueo con imagen satelital, tráfico y cámara que sigue a la unidad ----
const ORIGEN = typeof location !== 'undefined' ? location.origin : ''
const RUMBOS = ['norte', 'noreste', 'este', 'sureste', 'sur', 'suroeste', 'oeste', 'noroeste']
const rumboTxt = (g) => (g == null ? '' : RUMBOS[Math.round(((g % 360) + 360) % 360 / 45) % 8])
const lado = (u) => [u.lng, u.lat]
// Camino con su largo acumulado, y el punto a una fracción de él (para caminar a velocidad pareja por las calles)
function medir(pts) {
  const acum = [0]
  for (let i = 1; i < pts.length; i++) acum.push(acum[i - 1] + km({ lng: pts[i - 1][0], lat: pts[i - 1][1] }, { lng: pts[i][0], lat: pts[i][1] }))
  return { pts, acum, largo: acum.at(-1) }
}
function puntoEn({ pts, acum, largo }, f) {
  const d = largo * f
  let i = 1
  while (i < pts.length - 1 && acum[i] < d) i++
  const t = acum[i] > acum[i - 1] ? Math.min(1, Math.max(0, (d - acum[i - 1]) / (acum[i] - acum[i - 1]))) : 1
  return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t]
}
console.assert(JSON.stringify(puntoEn(medir([[0, 0], [0, 1], [0, 2]]), 0.5)) === JSON.stringify([0, 1]) && puntoEn(medir([[0, 0], [0, 1]]), 1)[1] === 1, 'punto en el camino')

function estilo(satelite) {
  const api = `${ORIGEN}${BASE}api/mapa`
  return {
    version: 8,
    projection: { type: 'globe' },
    sources: {
      satelite: { type: 'raster', tiles: [`${api}/satelite/{z}/{x}/{y}`], tileSize: 256, maxzoom: 19, attribution: '© TomTom' },
      calles: { type: 'raster', tiles: [`${api}/calles/{z}/{x}/{y}`], tileSize: 256, maxzoom: 19 },
      plano: { type: 'raster', tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'], tileSize: 256, maxzoom: 19, attribution: '© OpenStreetMap' },
      trafico: { type: 'raster', tiles: [`${api}/trafico/{z}/{x}/{y}.png`], tileSize: 256, minzoom: 6, maxzoom: 18 },
      camino: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
      rastro: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
    },
    layers: [
      { id: 'fondo', type: 'background', paint: { 'background-color': '#0a1633' } },
      { id: 'plano', type: 'raster', source: 'plano', layout: { visibility: satelite ? 'none' : 'visible' } },
      { id: 'satelite', type: 'raster', source: 'satelite', layout: { visibility: satelite ? 'visible' : 'none' } },
      { id: 'calles', type: 'raster', source: 'calles', minzoom: 5, layout: { visibility: satelite ? 'visible' : 'none' } },
      { id: 'trafico', type: 'raster', source: 'trafico', layout: { visibility: 'none' }, paint: { 'raster-opacity': 0.9 } },
      { id: 'camino-orilla', type: 'line', source: 'camino', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#0F1E3D', 'line-width': 10, 'line-opacity': 0.8 } },
      { id: 'camino', type: 'line', source: 'camino', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#3B8BFF', 'line-width': 5.5 } },
      { id: 'rastro-sombra', type: 'line', source: 'rastro', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#0F1E3D', 'line-width': 9, 'line-opacity': 0.45 } },
      { id: 'rastro', type: 'line', source: 'rastro', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#3BE07E', 'line-width': 4.5 } },
    ],
    sky: { 'sky-color': '#5d8fd6', 'horizon-color': '#c9defa', 'fog-color': '#e8f0fb', 'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 1, 5, 1, 8, 0] },
  }
}

// Marcador HTML de una unidad (se reutiliza: solo cambia su contenido y posición)
function pintarUnidad(el, u, elegida) {
  const t = elegida ? 44 : 26, color = COLOR[situacion(u)]
  const flecha = anda(u) && u.rumbo != null
    ? `<div style="position:absolute;inset:${elegida ? -14 : -9}px;transform:rotate(${u.rumbo}deg);pointer-events:none"><div style="margin:0 auto;width:0;height:0;border-left:${elegida ? 8 : 5}px solid transparent;border-right:${elegida ? 8 : 5}px solid transparent;border-bottom:${elegida ? 12 : 8}px solid ${elegida ? '#FCE500' : color}"></div></div>` : ''
  const rotulo = elegida ? `<div style="position:absolute;left:50%;bottom:calc(100% + 16px);transform:translateX(-50%);white-space:nowrap;font:800 13px Saira,system-ui;color:#0F1E3D;background:#FCE500;border:2px solid #0F1E3D;border-radius:8px;padding:2px 8px;box-shadow:0 6px 16px -6px rgba(0,0,0,.6)">${esc(u.nombre)}</div>` : ''
  el.style.cssText = `width:${t}px;height:${t}px;cursor:pointer;z-index:${elegida ? 5 : 1}`
  el.innerHTML = `${rotulo}${flecha}<div style="width:100%;height:100%;border-radius:50%;background:${color};border:${elegida ? 3 : 2}px solid ${elegida ? '#FCE500' : '#fff'};display:grid;place-items:center;box-shadow:0 0 0 ${elegida ? 6 : 0}px ${color}55,0 4px 12px -2px rgba(0,0,0,.65)">${camionSvg(elegida ? 22 : 14)}</div>`
  el.setAttribute('aria-label', `${u.nombre}: ${estadoUnidad(u)}`)
}

function MapaGps({ unidades, sel, recorrido, previa, seguir, onElegir, onMover, destino, camino, onCamino, enfoque }) {
  const caja = useRef(null), ref = useRef({ marcas: new Map() }), cb = useRef({})
  cb.current = { onElegir, onMover, seguir, recorrido, selId: sel?.unidad }
  // Avance suave: cada marcador camina de donde está a su nueva posición. La elegida tarda lo mismo que tardó su señal
  // en llegar (1 a 2 min), así se ve en movimiento continuo; la cámara la acompaña y el recorrido se dibuja detrás.
  const anim = useRef(new Map())
  const pintarRastro = (p, hasta) => {
    const pts = cb.current.recorrido.map(lado), u = pts.at(-1)
    if (u && u[0] === hasta[0] && u[1] === hasta[1]) pts.pop()
    if (pts.length) pts.push(p)
    ref.current.m.getSource('rastro')?.setData({ type: 'FeatureCollection', features: pts.length > 1 ? [{ type: 'Feature', geometry: { type: 'LineString', coordinates: pts } }] : [] })
  }
  const cuadro = (t) => {
    ref.current.raf = 0
    const { m } = ref.current
    for (const [id, x] of anim.current) {
      const f = Math.min(1, (t - x.t0) / x.dur), p = x.calle ? puntoEn(x.calle, f) : [x.de[0] + (x.a[0] - x.de[0]) * f, x.de[1] + (x.a[1] - x.de[1]) * f]
      x.mk.setLngLat(p)
      if (id === cb.current.selId) {
        if (cb.current.seguir && !m.isMoving() && m.getZoom() > 10) m.jumpTo({ center: p })
        if (t - (x.pinto || 0) > 120 || f === 1) { x.pinto = t; pintarRastro(p, x.a) }
      }
      if (f === 1) anim.current.delete(id)
    }
    if (anim.current.size) ref.current.raf = requestAnimationFrame(cuadro)
  }
  // calle: el camino por calles entre las dos señales ([lng, lat]); sin él, en línea recta
  const mover = (id, mk, a, dur, calle) => {
    const d = mk.getLngLat(), de = [d.lng, d.lat]
    if (calle) a = calle.at(-1)
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { anim.current.delete(id); return mk.setLngLat(a) }
    anim.current.set(id, { mk, de, a, t0: performance.now(), dur, calle: calle && medir([de, ...calle]) })
    if (!ref.current.raf) ref.current.raf = requestAnimationFrame(cuadro)
  }
  // La elegida, si va andando, camina por las calles por donde pasó entre su señal anterior y la nueva (no encima de las casas)
  const porCalle = (id, mk, de, a, dur) => {
    ref.current.calle?.abort()
    const ctl = (ref.current.calle = new AbortController()), recta = km({ lng: de[0], lat: de[1] }, { lng: a[0], lat: a[1] })
    ajustarACalle([[de[1], de[0]], [a[1], a[0]]], ctl.signal)
      .then(({ coords, km: largo }) => { if (largo > recta * 2.5 + 0.3) throw new Error('rodeo'); mover(id, mk, a, dur, coords.map(([la, ln]) => [ln, la])) }) // un rodeo largo es un mal ajuste
      .catch(() => { if (!ctl.signal.aborted) mover(id, mk, a, dur) })
  }
  const [listo, setListo] = useState(false)
  const [satelite, setSatelite] = useState(true)
  const [trafico, setTrafico] = useState(false)
  const [haySat, setHaySat] = useState(true)

  useEffect(() => {
    const m = new maplibregl.Map({ container: caja.current, style: estilo(true), center: [-101, 21], zoom: 1.6, pitch: 0, maxPitch: 0, dragRotate: false, pitchWithRotate: false, attributionControl: { compact: true } })
    m.touchZoomRotate.disableRotation()
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right')
    if (innerWidth >= 1024) m.setPadding({ left: 390, top: 0, right: 0, bottom: 0 }) // el panel de la lista tapa la izquierda
    m.on('dragstart', () => cb.current.onMover())
    m.on('load', () => setListo(true))
    const popup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 18, className: 'pop-gps' })
    // Sucursales: punto amarillo y su nombre al acercarse
    const marcasSuc = SUCURSALES_REALES.map((s) => {
      const c = coordSuc(s.clave)
      if (!c) return null
      const el = document.createElement('div')
      el.className = 'suc-gps'
      el.innerHTML = `<span></span><b>${esc(s.nombre)}</b>`
      return new maplibregl.Marker({ element: el, anchor: 'left', offset: [-6, 0] }).setLngLat([c.lng, c.lat]).addTo(m)
    }).filter(Boolean)
    const zoom = () => caja.current?.classList.toggle('cerca', m.getZoom() >= 8)
    m.on('zoom', zoom)
    ref.current = { ...ref.current, m, popup, marcasSuc }
    if (import.meta.env.DEV) window.__mapaGps = m
    fetch(`${BASE}api/mapa/estado`).then((r) => r.json()).then((e) => { if (!e.trafico) { setHaySat(false); setSatelite(false) } }).catch(() => {})
    const obs = new ResizeObserver(() => (m.isMoving() ? m.once('moveend', () => m.resize()) : m.resize())) // resize() detiene el vuelo en curso: se espera a que termine
    obs.observe(caja.current)
    return () => { cancelAnimationFrame(ref.current.raf); anim.current.clear(); obs.disconnect(); m.remove(); ref.current.marcas.clear() }
  }, [])

  // Capas: satélite o plano y tráfico
  useEffect(() => {
    const { m } = ref.current
    if (!listo) return
    m.setLayoutProperty('satelite', 'visibility', satelite ? 'visible' : 'none')
    m.setLayoutProperty('calles', 'visibility', satelite ? 'visible' : 'none')
    m.setLayoutProperty('plano', 'visibility', satelite ? 'none' : 'visible')
    m.setLayoutProperty('trafico', 'visibility', trafico ? 'visible' : 'none')
  }, [listo, satelite, trafico])
  // Unidades como marcadores HTML (se mueven sin volver a crearse)
  useEffect(() => {
    const { m, marcas, popup } = ref.current
    const vivos = new Set()
    for (const u of unidades) {
      vivos.add(u.unidad)
      const elegida = sel?.unidad === u.unidad, v = elegida ? sel : u
      let mk = marcas.get(u.unidad)
      if (!mk) {
        const el = document.createElement('div')
        el.addEventListener('click', (e) => { e.stopPropagation(); cb.current.onElegir(el.dataset.id) })
        el.addEventListener('mouseenter', () => { if (el.dataset.sel !== '1') popup.setLngLat(mk.getLngLat()).setHTML(el.dataset.pop).addTo(m) })
        el.addEventListener('mouseleave', () => popup.remove())
        mk = new maplibregl.Marker({ element: el, anchor: 'center' }).setLngLat(lado(v)).addTo(m)
        marcas.set(u.unidad, mk)
      }
      const el = mk.getElement()
      el.dataset.id = u.unidad
      el.dataset.sel = elegida ? '1' : ''
      el.dataset.pop = `<b>${esc(v.nombre)}</b><br>${esc(estadoUnidad(v))}${v.lleva?.length ? `<br>Lleva ${esc(v.lleva.map((x) => x.folio).join(', '))}` : ''}`
      pintarUnidad(el, v, elegida)
      const a = lado(v)
      if (mk.destino && (mk.destino[0] !== a[0] || mk.destino[1] !== a[1])) {
        if (elegida && anda(v)) porCalle(u.unidad, mk, mk.destino, a, tramo(mk.ts, v.ts))
        else mover(u.unidad, mk, a, 2500) // si ya se detuvo, llega rápido a donde paró: no se ve andando mientras dice detenida
      }
      else if (!anim.current.has(u.unidad)) mk.setLngLat(mk.destino ? mk.getLngLat() : a) // pintarUnidad reescribe el estilo y borra la posición: se vuelve a aplicar
      mk.destino = a; mk.ts = v.ts
    }
    if (sel && !vivos.has(sel.unidad)) vivos.add(sel.unidad) // la elegida aunque el filtro la oculte
    for (const [id, mk] of marcas) if (!vivos.has(id)) { mk.remove(); marcas.delete(id) }
  }, [unidades, sel])

  // Al elegirla andando, su posición va sobre la calle: el final del tramo por calles desde su señal anterior
  const calleIni = useRef('')
  useEffect(() => {
    const mk = sel && ref.current.marcas.get(sel.unidad), k = `${sel?.unidad}|${sel?.ts}`
    if (!listo || !mk || !previa || !anda(sel) || calleIni.current === k || anim.current.has(sel.unidad)) return
    calleIni.current = k
    const ctl = new AbortController(), id = sel.unidad, a = lado(sel)
    ajustarACalle([[previa.lat, previa.lng], [a[1], a[0]]], ctl.signal)
      .then(({ coords }) => { const [la, ln] = coords.at(-1); if (km({ lat: la, lng: ln }, sel) < 0.08 && !anim.current.has(id)) mover(id, mk, [ln, la], 600) }) // solo un ajuste chico, al lado
      .catch(() => {})
    return () => ctl.abort()
  }, [listo, sel?.unidad, sel?.ts, previa?.ts])

  // Llegada: del globo a la flota (una sola vez); al regresar a la lista, vista de todas
  const id = sel?.unidad, primera = useRef(true)
  useEffect(() => {
    const { m } = ref.current
    if (!listo) return
    if (sel) {
      if (destino) encuadrarRuta([lado(sel), [destino.lng, destino.lat]], primera.current ? 3500 : 2200) // con destino: la ruta completa, como en las apps de viaje
      else m.flyTo({ center: lado(sel), zoom: 16.2, pitch: 0, bearing: 0, duration: primera.current ? 3500 : 2200, essential: true })
    } else if (unidades.length > 1) {
      const b = new maplibregl.LngLatBounds()
      unidades.forEach((u) => b.extend(lado(u)))
      const cam = m.cameraForBounds(b, { padding: 60 })
      if (cam) m.flyTo({ ...cam, pitch: 0, bearing: 0, duration: primera.current ? 4500 : 2000, essential: true })
    } else return
    primera.current = false
  }, [id, listo, unidades.length > 1, destino?.nombre]) // eslint-disable-line react-hooks/exhaustive-deps
  // Lejos (zoom ≤ 10) todavía va el vuelo de llegada o se ve la ruta completa: no se interrumpe.
  // Mientras se sigue, la cámara acompaña a la unidad
  useEffect(() => {
    const { m } = ref.current
    if (listo && sel && seguir && !m.isMoving() && m.getZoom() > 10) m.easeTo({ center: ref.current.marcas.get(sel.unidad)?.getLngLat() || lado(sel), duration: 1500 })
  }, [sel?.lat, sel?.lng, seguir]) // eslint-disable-line react-hooks/exhaustive-deps

  // Botones del panel: ver la ruta completa o acercarse a la unidad
  useEffect(() => {
    const { m } = ref.current
    if (!listo || !sel || !enfoque) return
    if (enfoque.k === 'ruta' && destino) encuadrarRuta(ref.current.caminoPts || [lado(sel), [destino.lng, destino.lat]], 1500)
    else m.flyTo({ center: ref.current.marcas.get(sel.unidad)?.getLngLat() || lado(sel), zoom: 16.2, duration: 1800, essential: true })
  }, [enfoque]) // eslint-disable-line react-hooks/exhaustive-deps

  // Destino: bandera en el lugar al que va
  useEffect(() => {
    const { m } = ref.current
    if (!listo) return
    ref.current.meta?.remove(); ref.current.meta = null
    if (!sel || !destino) { m.getSource('camino').setData({ type: 'FeatureCollection', features: [] }); ref.current.caminoDe = null; ref.current.caminoPts = null; return }
    const el = document.createElement('div')
    el.className = 'meta-gps'
    el.innerHTML = `<b>${esc(destino.nombre)}</b><svg width="34" height="46" viewBox="0 0 24 32" aria-hidden="true"><path d="M12 0C5.4 0 0 5.3 0 11.9 0 20.8 12 32 12 32s12-11.2 12-20.1C24 5.3 18.6 0 12 0z" fill="#E32323" stroke="#fff" stroke-width="1.5"/><circle cx="12" cy="11.5" r="4.5" fill="#fff"/></svg>` // pin rojo de siempre: la punta marca el lugar
    ref.current.meta = new maplibregl.Marker({ element: el, anchor: 'bottom' }).setLngLat([destino.lng, destino.lat]).addTo(m)
  }, [listo, sel?.unidad, destino?.nombre]) // eslint-disable-line react-hooks/exhaustive-deps
  // Ruta para camión de donde va hasta su destino: se recalcula cada 3 min o si avanzó más de 1 km (lo que falta, como en las apps de viaje)
  useEffect(() => {
    const r = ref.current
    if (!listo || !sel || !destino || sel.lat == null) return
    const clave = `${sel.unidad}>${destino.nombre}`, previo = r.caminoDe
    if (previo?.clave === clave && Date.now() - previo.t < 180e3 && km(previo, sel) < 1) return
    r.caminoDe = { clave, t: Date.now(), lat: sel.lat, lng: sel.lng }
    const ctl = new AbortController()
    const pintar = (pts, x) => {
      r.caminoPts = pts
      r.m.getSource('camino').setData({ type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'LineString', coordinates: pts } }] })
      onCamino(x)
    }
    ruta([[sel.lat, sel.lng], [destino.lat, destino.lng]], 1, ctl.signal)
      .then((x) => pintar(x.coords.map(([la, ln]) => [ln, la]), { km: x.km, horas: x.horas }))
      .catch(() => { if (!ctl.signal.aborted) { const d = km(sel, destino); pintar([lado(sel), [destino.lng, destino.lat]], { km: d, horas: d / 60 }) } }) // sin servicio de rutas: línea recta a 60 km/h
    return () => { ctl.abort(); if (r.caminoDe?.clave === clave && Date.now() - r.caminoDe.t < 500) r.caminoDe = null }
  }, [listo, sel?.unidad, sel?.lat, sel?.lng, destino?.nombre]) // eslint-disable-line react-hooks/exhaustive-deps
  const encuadrarRuta = (pts, duration) => {
    const b = new maplibregl.LngLatBounds()
    pts.forEach((p) => b.extend(p))
    ref.current.m.fitBounds(b, { padding: { top: 110, bottom: 120, left: 70, right: 110 }, maxZoom: 15, duration, essential: true })
  }

  useEffect(() => {
    const { m } = ref.current
    if (!listo || anim.current.has(sel?.unidad)) return // mientras camina, el recorrido lo dibuja la animación
    m.getSource('rastro').setData({ type: 'FeatureCollection', features: recorrido.length > 1 ? [{ type: 'Feature', geometry: { type: 'LineString', coordinates: recorrido.map(lado) } }] : [] })
  }, [listo, recorrido])

  const Boton = ({ on, set, children, titulo }) => (
    <button aria-pressed={on} onClick={() => set(!on)} title={titulo}
      className={`h-10 px-3.5 text-sm font-bold inline-flex items-center gap-1.5 transition-colors ${on ? 'bg-etiqueta text-negro' : 'bg-white/90 text-tinta hover:bg-white'}`}>{children}</button>
  )
  return (
    <div className="relative h-[60vh] lg:h-auto lg:absolute lg:inset-0 rounded-2xl lg:rounded-none overflow-hidden bg-[#0a1633] mapa-gps">
      <div ref={caja} style={{ position: 'absolute', inset: 0 }} role="region" aria-label="Mapa de las unidades" />{/* estilo en línea: la hoja del mapa le pone position: relative */}
      <div className="absolute top-3 right-3 z-10 flex rounded-xl overflow-hidden shadow-lg shadow-black/30 divide-x divide-linea" role="group" aria-label="Vista del mapa">
        {haySat && <Boton on={satelite} set={setSatelite} titulo="Imagen satelital o plano de calles"><Globe2 size={16} />Satélite</Boton>}
        {haySat && <Boton on={trafico} set={setTrafico} titulo="Tráfico en vivo"><TrafficCone size={16} />Tráfico</Boton>}
      </div>
      {sel && (
        <div className="absolute left-1/2 -translate-x-1/2 bottom-4 lg:left-[calc(50%+195px)] z-10 flex items-stretch rounded-2xl overflow-hidden shadow-2xl shadow-black/40 bg-[#0F1E3D]/90 backdrop-blur text-white" aria-live="polite">
          <div className="px-4 py-2 border-r border-white/15">
            <div className="text-[11px] text-white/60">Velocidad</div>
            <div className="ancha font-extrabold text-3xl leading-none num">{situacion(sel) === 'sinsenal' ? '—' : fmt(velocidadDe(sel))}<span className="text-sm font-bold text-white/70 ml-1">km/h</span></div>
          </div>
          <div className="px-4 py-2 border-r border-white/15">
            <div className="text-[11px] text-white/60 whitespace-nowrap">{anda(sel) && sel.rumbo != null ? 'Va hacia el' : 'Situación'}</div>
            <div className={`font-bold text-lg leading-tight capitalize-first ${anda(sel) ? 'text-[#5BE08F]' : ''}`}>{anda(sel) ? (sel.rumbo != null ? rumboTxt(sel.rumbo) : 'En movimiento') : situacion(sel) === 'sinsenal' ? 'Sin señal' : 'Detenida'}</div>
          </div>
          {destino && camino && camino.km >= 1 && (
            <div className="px-4 py-2 border-r border-white/15">
              <div className="text-[11px] text-white/60 whitespace-nowrap">Llega a {destino.nombre}</div>
              <div className="font-bold text-lg leading-tight text-etiqueta num whitespace-nowrap">{horaLlegada(camino.horas)}</div>
            </div>
          )}
          <div className="px-4 py-2">
            <div className="text-[11px] text-white/60">Motor</div>
            <div className={`font-bold text-lg leading-tight ${situacion(sel) === 'sinsenal' ? '' : motor(sel) ? 'text-[#5BE08F]' : motor(sel) === false ? 'text-[#FF6B6B]' : ''}`}>{motor(sel) == null || situacion(sel) === 'sinsenal' ? '—' : motor(sel) ? 'Encendido' : 'Apagado'}</div>
          </div>
        </div>
      )}
    </div>
  )
}
