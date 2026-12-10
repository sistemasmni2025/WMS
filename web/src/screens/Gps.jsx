import { useEffect, useMemo, useRef, useState } from 'react'
import maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { Search, X, ChevronLeft, Crosshair, Route, MapPin, Package, Mountain, Globe2, TrafficCone } from 'lucide-react'
import { SUCURSAL, SUCURSALES_REALES } from '../data'
import { coordSuc } from '../carrusel'
import { situacion, estadoUnidad, visto, COLOR, sucursalDeUnidad, km, anda, vehiculoDe, tramo, motor, velocidadDe } from '../gps'

// Módulo GPS: dónde está cada unidad en este momento. Búsqueda por nombre, modelo o placa; al elegir una se sigue en vivo.
const BASE = import.meta.env.BASE_URL
const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
export const minuscula = (t) => t.charAt(0).toLowerCase() + t.slice(1)
const fmt = (n) => Math.round(n).toLocaleString('es-MX')
const ORDEN = { en: 0, detenida: 1, sinsenal: 2 }
const FILTROS = [['todas', 'Todas'], ['en', 'En movimiento'], ['detenida', 'Detenidas'], ['sinsenal', 'Sin señal']]
export const camionSvg = (t) => `<svg width="${t}" height="${t}" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/></svg>`

// Última posición de todas las unidades; se vuelve a pedir cada minuto
export function useFlota(cada = 60e3) {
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

export default function Gps({ elegida }) {
  const flota = useFlota()
  const [q, setQ] = useState('')
  const [filtro, setFiltro] = useState('todas')
  const [suc, setSuc] = useState('')
  const [seguir, setSeguir] = useState(true)
  const [verRecorrido, setVerRecorrido] = useState(true)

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
  const elegir = (id) => { location.hash = id ? `#/gps/${id}` : '#/gps' }

  return (
    <div className="relative flex flex-col gap-4 lg:block lg:h-[calc(100vh-4.5rem)] lg:rounded-2xl lg:overflow-hidden lg:border lg:border-linea">
      <MapaGps unidades={lista} sel={sel} recorrido={verRecorrido ? recorrido : []} seguir={seguir} onElegir={elegir} onMover={() => setSeguir(false)} />
      <section className="flex flex-col min-h-0 bg-white rounded-2xl border border-linea overflow-hidden lg:absolute lg:left-3 lg:top-3 lg:bottom-3 lg:w-[370px] lg:bg-white/95 lg:backdrop-blur lg:shadow-2xl lg:shadow-black/30 lg:border-white/60 z-10">
        {sel ? <Detalle u={sel} recorrido={recorrido} seguir={seguir} setSeguir={setSeguir} verRecorrido={verRecorrido} setVerRecorrido={setVerRecorrido} volver={() => elegir(null)} /> : (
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

function Detalle({ u, recorrido, seguir, setSeguir, verRecorrido, setVerRecorrido, volver }) {
  const s = situacion(u), v = vehiculoDe(u.modelo)
  const recorridoKm = recorrido.reduce((t, p, i) => (i ? t + km(recorrido[i - 1], p) : 0), 0)
  const datos = [
    ['Velocidad', s === 'sinsenal' ? '—' : `${fmt(velocidadDe(u))} km/h`],
    ['Motor', motor(u) == null ? 'Sin dato' : motor(u) ? 'Encendido' : 'Apagado'],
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
        <button aria-pressed={seguir} onClick={() => setSeguir(!seguir)} className={`h-10 px-3.5 rounded-lg border text-sm font-semibold inline-flex items-center gap-1.5 ${seguir ? 'bg-azul text-white border-azul' : 'bg-white border-linea hover:border-azul'}`}><Crosshair size={16} />Seguir en el mapa</button>
        <button aria-pressed={verRecorrido} onClick={() => setVerRecorrido(!verRecorrido)} className={`h-10 px-3.5 rounded-lg border text-sm font-semibold inline-flex items-center gap-1.5 ${verRecorrido ? 'bg-azul text-white border-azul' : 'bg-white border-linea hover:border-azul'}`}><Route size={16} />Recorrido de hoy</button>
      </div>
    </div>
  )
}

// Con relieve no se puede acercar más: las alturas llegan hasta el nivel 12 y más de 3 niveles encima se pierden (pantalla oscura)
const CERCA_3D = 15

// ---- Mapa 3D: globo terráqueo con imagen satelital, relieve, tráfico y cámara que sigue a la unidad ----
const ORIGEN = typeof location !== 'undefined' ? location.origin : ''
const RUMBOS = ['norte', 'noreste', 'este', 'sureste', 'sur', 'suroeste', 'oeste', 'noroeste']
const rumboTxt = (g) => (g == null ? '' : RUMBOS[Math.round(((g % 360) + 360) % 360 / 45) % 8])
const lado = (u) => [u.lng, u.lat]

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
      relieve: { type: 'raster-dem', tiles: [`${api}/relieve/{z}/{x}/{y}`], encoding: 'terrarium', tileSize: 512, maxzoom: 12, attribution: '© Mapterhorn' }, // en México hay relieve hasta el nivel 12; más cerca se estira
      rastro: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
    },
    layers: [
      { id: 'fondo', type: 'background', paint: { 'background-color': '#0a1633' } },
      { id: 'plano', type: 'raster', source: 'plano', layout: { visibility: satelite ? 'none' : 'visible' } },
      { id: 'satelite', type: 'raster', source: 'satelite', layout: { visibility: satelite ? 'visible' : 'none' } },
      { id: 'calles', type: 'raster', source: 'calles', minzoom: 5, layout: { visibility: satelite ? 'visible' : 'none' } },
      { id: 'trafico', type: 'raster', source: 'trafico', layout: { visibility: 'none' }, paint: { 'raster-opacity': 0.9 } },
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

function MapaGps({ unidades, sel, recorrido, seguir, onElegir, onMover }) {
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
      const f = Math.min(1, (t - x.t0) / x.dur), p = [x.de[0] + (x.a[0] - x.de[0]) * f, x.de[1] + (x.a[1] - x.de[1]) * f]
      x.mk.setLngLat(p)
      if (id === cb.current.selId) {
        if (cb.current.seguir && !m.isMoving() && m.getZoom() > 10) m.jumpTo({ center: p })
        if (t - (x.pinto || 0) > 120 || f === 1) { x.pinto = t; pintarRastro(p, x.a) }
      }
      if (f === 1) anim.current.delete(id)
    }
    if (anim.current.size) ref.current.raf = requestAnimationFrame(cuadro)
  }
  const mover = (id, mk, a, dur) => {
    const d = mk.getLngLat()
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { anim.current.delete(id); return mk.setLngLat(a) }
    anim.current.set(id, { mk, de: [d.lng, d.lat], a, t0: performance.now(), dur })
    if (!ref.current.raf) ref.current.raf = requestAnimationFrame(cuadro)
  }
  const [listo, setListo] = useState(false)
  const [tresD, setTresD] = useState(false) // plano por defecto: va más ligero; el botón 3D lo inclina
  const [satelite, setSatelite] = useState(true)
  const [trafico, setTrafico] = useState(false)
  const [haySat, setHaySat] = useState(true)

  useEffect(() => {
    const m = new maplibregl.Map({ container: caja.current, style: estilo(true), center: [-101, 21], zoom: 1.6, pitch: 0, maxPitch: 80, attributionControl: { compact: true } })
    m.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'bottom-right')
    if (innerWidth >= 1024) m.setPadding({ left: 390, top: 0, right: 0, bottom: 0 }) // el panel de la lista tapa la izquierda
    m.on('dragstart', () => cb.current.onMover())
    m.on('load', () => { m.setTerrain({ source: 'relieve', exaggeration: 1.4 }); setListo(true) })
    // Si el relieve no llega, se quita (sin alturas el mapa se vería vacío); el mapa sigue inclinado
    // Al terminar un vuelo la cámara conserva la altura del terreno de donde salió; si el suelo quedó por encima se vería todo oscuro
    let ultimoAjuste = 0
    const ajustarAltura = () => {
      if (!m.getTerrain() || m.isMoving() || Date.now() - ultimoAjuste < 1500) return // freno: el salto también dispara 'moveend'
      const suelo = m.queryTerrainElevation(m.getCenter())
      // de cerca, suelo 0 = las alturas de aquí no se pidieron porque la cámara quedó "bajo tierra": un salto mínimo las vuelve a calcular;
      // al recalcular, el mapa corre su centro para no mover la cámara, así que luego se regresa al punto donde estaba
      if (m.getZoom() >= 13 && (!suelo || Math.abs(suelo - m.transform.elevation) > 30)) { ultimoAjuste = Date.now(); const c = m.getCenter(), z = m.getZoom(); m.jumpTo({ zoom: z - 0.01 }); m.once('idle', () => { if (m.isMoving()) return; ultimoAjuste = Date.now(); m.jumpTo({ center: c, zoom: z }) }) }
    }
    m.on('moveend', ajustarAltura)
    m.on('sourcedata', (e) => { if (e.sourceId === 'relieve' && e.isSourceLoaded) ajustarAltura() })
    let fallos = 0
    m.on('error', (e) => { if (e.sourceId === 'relieve' && ++fallos === 3) { ref.current.sinRelieve = true; m.setTerrain(null) } })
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

  // Capas: satélite o plano, tráfico, 3D (inclinación y relieve)
  useEffect(() => {
    const { m } = ref.current
    if (!listo) return
    m.setLayoutProperty('satelite', 'visibility', satelite ? 'visible' : 'none')
    m.setLayoutProperty('calles', 'visibility', satelite ? 'visible' : 'none')
    m.setLayoutProperty('plano', 'visibility', satelite ? 'none' : 'visible')
    m.setLayoutProperty('trafico', 'visibility', trafico ? 'visible' : 'none')
  }, [listo, satelite, trafico])
  useEffect(() => {
    const { m } = ref.current
    if (!listo) return
    m.setTerrain(tresD && !ref.current.sinRelieve ? { source: 'relieve', exaggeration: 1.4 } : null)
    m.setMaxZoom(tresD ? CERCA_3D : 19)
    m.easeTo({ pitch: tresD ? (m.getZoom() > 9 ? 62 : 40) : 0, duration: 900 })
  }, [listo, tresD])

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
      if (mk.destino && (mk.destino[0] !== a[0] || mk.destino[1] !== a[1])) mover(u.unidad, mk, a, elegida && anda(v) ? tramo(mk.ts, v.ts) : 2500) // si ya se detuvo, llega rápido a donde paró: no se ve andando mientras dice detenida
      else if (!anim.current.has(u.unidad)) mk.setLngLat(mk.destino ? mk.getLngLat() : a) // pintarUnidad reescribe el estilo y borra la posición: se vuelve a aplicar
      mk.destino = a; mk.ts = v.ts
    }
    if (sel && !vivos.has(sel.unidad)) vivos.add(sel.unidad) // la elegida aunque el filtro la oculte
    for (const [id, mk] of marcas) if (!vivos.has(id)) { mk.remove(); marcas.delete(id) }
  }, [unidades, sel])

  // Llegada: del globo a la flota (una sola vez); al regresar a la lista, vista de todas
  const id = sel?.unidad, primera = useRef(true)
  useEffect(() => {
    const { m } = ref.current
    if (!listo) return
    if (sel) {
      // En dos tiempos: vuela a la zona, espera el relieve de ahí y baja inclinada hasta la unidad (si no, la cámara queda bajo el terreno)
      const rumbo = anda(sel) && sel.rumbo != null ? sel.rumbo : m.getBearing(), destino = lado(sel), vuelo = ++ref.current.vuelo || (ref.current.vuelo = 1)
      if (!tresD) { m.flyTo({ center: destino, zoom: 16.2, pitch: 0, bearing: 0, duration: primera.current ? 3500 : 2200, essential: true }); primera.current = false; return } // plano: un solo vuelo
      m.flyTo({ center: destino, zoom: Math.min(m.getZoom() > 11 ? m.getZoom() : 12, 12), pitch: 45, bearing: rumbo, duration: primera.current ? 3500 : 2200, essential: true })
      m.once('moveend', () => m.once('idle', () => {
        if (ref.current.vuelo !== vuelo) return // ya eligieron otra
        m.easeTo({ center: destino, zoom: tresD ? CERCA_3D : 16.2, pitch: tresD ? 62 : 0, bearing: rumbo, duration: 1800, essential: true })
      }))
    } else if (unidades.length > 1) {
      const b = new maplibregl.LngLatBounds()
      unidades.forEach((u) => b.extend(lado(u)))
      const cam = m.cameraForBounds(b, { padding: 60 })
      if (cam) m.flyTo({ ...cam, zoom: cam.zoom - (tresD ? 0.4 : 0), pitch: tresD ? 35 : 0, bearing: 0, duration: primera.current ? 4500 : 2000, essential: true })
    } else return
    primera.current = false
  }, [id, listo, unidades.length > 1]) // eslint-disable-line react-hooks/exhaustive-deps
  // Lejos (zoom ≤ 10) todavía va el vuelo de llegada: no se interrumpe.
  // Mientras se sigue, la cámara acompaña a la unidad y gira hacia donde va
  useEffect(() => {
    const { m } = ref.current
    if (listo && sel && seguir && !m.isMoving() && m.getZoom() > 10) m.easeTo({ center: ref.current.marcas.get(sel.unidad)?.getLngLat() || lado(sel), bearing: tresD && anda(sel) && sel.rumbo != null ? sel.rumbo : m.getBearing(), duration: 1500 }) // en plano no gira el mapa
  }, [sel?.lat, sel?.lng, seguir]) // eslint-disable-line react-hooks/exhaustive-deps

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
        <Boton on={tresD} set={setTresD} titulo="Inclinar el mapa y ver el relieve"><Mountain size={16} />3D</Boton>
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
            <div className={`font-bold text-lg leading-tight capitalize-first ${anda(sel) ? 'text-[#5BE08F]' : ''}`}>{anda(sel) ? (sel.rumbo != null ? rumboTxt(sel.rumbo) : 'En movimiento') : 'Detenida'}</div>
          </div>
          <div className="px-4 py-2">
            <div className="text-[11px] text-white/60">Motor</div>
            <div className={`font-bold text-lg leading-tight ${motor(sel) ? 'text-[#5BE08F]' : ''}`}>{motor(sel) == null ? '—' : motor(sel) ? 'Encendido' : 'Apagado'}</div>
          </div>
        </div>
      )}
    </div>
  )
}
