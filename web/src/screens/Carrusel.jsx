import { useEffect, useMemo, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { Search, X, Minus, Plus, Truck, PackageCheck, AlertTriangle, ArrowRight, Route } from 'lucide-react'
import { SUCURSAL, SUCURSALES_REALES, normMedida } from '../data'
import { Foto } from '../fotos'
import { ruta, tiempo } from '../bodega/MapaRuta'
import { opciones, planes, cuando, nombreSuc, coordSuc, AJUSTES } from '../carrusel'
import { estadoUnidad, anda, situacion, COLOR } from '../gps'
import { useFlota, camionSvg } from './Gps'

// Carrusel (fase 1, solo consulta): busca una llanta en toda la red, arma de qué sucursales saldría, por qué ruta y cuándo llega.
// Pedir el traspaso desde aquí es la fase 2.
const BASE = import.meta.env.BASE_URL
const leer = (f) => fetch(`${BASE}reales/${f}.json`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null)
const GUARDADAS = 'wms.carrusel.rutas' // km y horas de las rutas para camión ya calculadas
const trazos = new Map() // forma de cada ruta en el mapa (solo en memoria)
const DIAS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo']
const total = (red) => Object.values(red || {}).reduce((s, n) => s + Math.floor(n), 0)
const fmt = (n) => Math.floor(n).toLocaleString('es-MX')
const diasHasta = (d) => Math.round((new Date(d).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 864e5)
const enCuanto = (d) => { const n = diasHasta(d); return n <= 0 ? 'hoy mismo' : n === 1 ? 'mañana' : `en ${n} días` }

export default function Carrusel() {
  const [red, setRed] = useState()
  const [viajes, setViajes] = useState()
  const [q, setQ] = useState('')
  const [destino, setDestino] = useState(SUCURSAL.clave)
  const [cantidad, setCantidad] = useState(1)
  const [sel, setSel] = useState(null)
  const [modo, setModo] = useState('rapido')
  const [exactas, setExactas] = useState(() => { try { return JSON.parse(localStorage.getItem(GUARDADAS)) || {} } catch { return {} } })
  const plan$ = useRef(null)

  useEffect(() => {
    leer('red').then((d) => setRed(d || []))
    leer('viajes').then((v) => {
      setViajes(v)
      // Desde una bodega lo natural es ver hacia dónde surte: arranca con la sucursal a la que más viajes manda
      const top = Object.entries(v?.rutas?.[SUCURSAL.clave] || {}).sort((a, b) => b[1].viajes - a[1].viajes)[0]?.[0]
      if (/^Bodega/.test(SUCURSAL.nombre) && top) setDestino((d) => (d === SUCURSAL.clave ? top : d))
    })
  }, [])

  // + y - en cualquier parte de la pantalla (menos mientras se escribe en un campo) suman o restan piezas
  useEffect(() => {
    const tecla = (e) => {
      const d = e.key === '+' ? 1 : e.key === '-' ? -1 : 0
      if (!d || e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName)) return
      e.preventDefault(); setCantidad((c) => Math.max(1, Math.min(999, c + d)))
    }
    addEventListener('keydown', tecla)
    return () => removeEventListener('keydown', tecla)
  }, [])

  const lista = useMemo(() => {
    const t = q.trim().toLowerCase(), n = normMedida(q)
    if (!red || t.length < 2) return []
    return red.filter((a) => [a.desc, a.clave, a.mspn, a.marca, a.medida].some((x) => x && String(x).toLowerCase().includes(t)) || (n.length >= 5 && normMedida(a.medida || '').startsWith(n)))
      .sort((a, b) => total(b.red) - total(a.red)).slice(0, 40)
  }, [red, q])

  const art = sel && red?.find((a) => a.clave === sel)
  const ops = useMemo(() => art ? opciones({ red: art.red, destino, rutas: viajes?.rutas, dias: viajes?.dias, exactas }) : [], [art, destino, viajes, exactas])
  const plan = useMemo(() => art && planes(ops, cantidad, art.red[destino] || 0), [art, ops, cantidad, destino])
  const elegido = plan && (plan.iguales ? plan.rapido : plan[modo])

  // Ruta real para camión de cada envío elegido: corrige km y horas, y dibuja el camino en el mapa
  useEffect(() => {
    if (!elegido) return
    for (const t of elegido.tramos) {
      const k = `${t.suc}>${destino}`, a = coordSuc(t.suc), b = coordSuc(destino)
      if (trazos.has(k) || !a || !b) continue
      trazos.set(k, null) // en camino: no repetir
      ruta([[a.lat, a.lng], [b.lat, b.lng]], 1).then((r) => {
        trazos.set(k, r.coords) // se guarda aunque el plan ya haya cambiado: sirve para la siguiente vez
        setExactas((e) => {
          const n = { ...e, [k]: { km: Math.round(r.km), horas: +r.horas.toFixed(2) } }
          try { localStorage.setItem(GUARDADAS, JSON.stringify(n)) } catch { /* sin almacenamiento */ }
          return n
        })
      }).catch(() => trazos.delete(k))
    }
  }, [elegido, destino])

  const elegir = (c) => {
    setSel(c); setModo('rapido')
    if (matchMedia('(max-width: 1023px)').matches) setTimeout(() => plan$.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50)
  }

  return (
    <>
      <div className="md:sticky md:top-0 z-20 -mx-4 md:-mx-8 px-4 md:px-8 -mt-5 md:-mt-8 pt-3 md:pt-5 pb-3 mb-5 bg-noche border-b border-linea shadow-[0_8px_16px_-14px_rgba(15,30,61,.35)]">
        <div className="flex flex-wrap items-end gap-x-5 gap-y-3">
          <div className="mr-2">
            <h1 className="ancha font-extrabold text-2xl md:text-3xl leading-none">Carrusel</h1>
            <p className="text-xs text-gris mt-1">Encuentra una llanta en toda la red y cuándo puede llegar</p>
          </div>
          <label className="relative flex-1 min-w-[260px]">
            <span className="sr-only">Buscar llanta</span>
            <Search size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gris" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Medida (205 55 16), clave, marca o descripción" autoFocus
              className="w-full h-12 pl-10 pr-10 text-base rounded-xl border border-linea bg-white focus:border-azul outline-none" />
            {q && <button onClick={() => setQ('')} className="absolute right-2 top-1/2 -translate-y-1/2 size-8 grid place-items-center rounded-md hover:bg-panel2" aria-label="Limpiar búsqueda"><X size={16} /></button>}
          </label>
          <div className="flex gap-3 w-full sm:w-auto items-end">
          {/* De dónde consulta y para quién: tú estás en una sucursal y la llanta puede hacer falta en otra */}
          <div className="hidden sm:block">
            <span className="block text-[11px] text-gris mb-0.5">Consultas desde</span>
            <div className="h-12 px-3 rounded-xl bg-panel2 font-semibold flex items-center whitespace-nowrap" title="Tu sucursal">{SUCURSAL.clave} {SUCURSAL.nombre}</div>
          </div>
          <ArrowRight size={18} className="hidden sm:block text-gris mb-3.5 shrink-0" aria-hidden />
          <label className="block flex-1 min-w-0">
            <span className="block text-[11px] text-gris mb-0.5">Se necesita en</span>
            <select value={destino} onChange={(e) => setDestino(e.target.value)} className="w-full sm:w-auto h-12 pl-3 pr-8 rounded-xl border border-linea bg-white font-semibold focus:border-azul outline-none sm:max-w-[220px]">
              {SUCURSALES_REALES.map((s) => <option key={s.clave} value={s.clave}>{s.nombre}{s.clave === SUCURSAL.clave ? ' (aquí)' : ''}</option>)}
            </select>
          </label>
          <div>
            <span className="block text-[11px] text-gris mb-0.5" id="pzas">Piezas</span>
            <div className="h-12 flex items-center rounded-xl border border-linea bg-white" role="group" aria-labelledby="pzas">
              <button onClick={() => setCantidad((c) => Math.max(1, c - 1))} className="size-11 grid place-items-center text-gris hover:text-azul" aria-label="Una pieza menos"><Minus size={18} /></button>
              <input value={cantidad} onChange={(e) => setCantidad(Math.max(1, Math.min(999, +e.target.value.replace(/\D/g, '') || 1)))} inputMode="numeric" aria-label="Piezas"
                onKeyDown={(e) => { // flechas o + y - para sumar o restar
                  const d = e.key === 'ArrowUp' || e.key === '+' ? 1 : e.key === 'ArrowDown' || e.key === '-' ? -1 : 0
                  if (d) { e.preventDefault(); setCantidad((c) => Math.max(1, Math.min(999, c + d))) }
                }}
                className="num w-12 text-center text-xl font-extrabold outline-none bg-transparent" />
              <button onClick={() => setCantidad((c) => Math.min(999, c + 1))} className="size-11 grid place-items-center text-gris hover:text-azul" aria-label="Una pieza más"><Plus size={18} /></button>
            </div>
          </div>
          </div>
        </div>
      </div>

      {red && !red.length ? (
        <p className="text-center text-gris py-16 rounded-2xl border-2 border-dashed border-linea">Todavía no hay existencias de la red. Aparecen con la siguiente actualización de datos.</p>
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(300px,380px)_minmax(0,1fr)] gap-5 items-start">
          <Resultados q={q} lista={lista} sel={sel} destino={destino} onElegir={elegir} cargando={!red} />
          <div ref={plan$} className="scroll-mt-16 md:scroll-mt-40 min-w-0">
            {art ? <Plan art={art} plan={plan} elegido={elegido} ops={ops} modo={modo} setModo={setModo} destino={destino} cantidad={cantidad} />
              : <Panorama destino={destino} viajes={viajes} />}
          </div>
        </div>
      )}
    </>
  )
}

function Resultados({ q, lista, sel, destino, onElegir, cargando }) {
  if (q.trim().length < 2) {
    return (
      <aside className="rounded-2xl border-2 border-dashed border-linea p-6 text-gris lg:sticky lg:top-[108px]">
        <Search className="mb-3 text-azul" size={26} />
        <p className="font-semibold text-tinta">Escribe la medida o la marca</p>
        <p className="text-sm mt-1">Se busca en las {SUCURSALES_REALES.length} bodegas y sucursales a la vez. Con solo los números también encuentra: 2055516.</p>
      </aside>
    )
  }
  if (cargando) return <p className="text-gris p-6">Cargando existencias de la red…</p>
  if (!lista.length) return <p className="text-center text-gris py-12 rounded-2xl border-2 border-dashed border-linea">Ninguna llanta con existencia coincide con "{q}".</p>
  return (
    <ul className="space-y-2 lg:sticky lg:top-[108px] lg:max-h-[calc(100vh-128px)] lg:overflow-y-auto lg:pr-1 sin-barra" aria-label="Llantas encontradas">
      {lista.map((a) => {
        const on = a.clave === sel, aqui = Math.floor(a.red[destino] || 0), n = Object.keys(a.red).length
        return (
          <li key={a.clave}>
            <button onClick={() => onElegir(a.clave)} aria-pressed={on}
              className={`w-full text-left flex gap-3 items-center p-2.5 rounded-2xl border-2 bg-white transition-colors ${on ? 'border-azul shadow-[0_8px_20px_-14px_rgba(39,80,155,.8)]' : 'border-linea hover:border-azul/50'}`}>
              <Foto a={{ ...a, llanta: true }} tam="size-14" />
              <div className="min-w-0 flex-1">
                <div className="font-extrabold leading-tight truncate">{a.medida || a.desc}</div>
                <div className="text-sm text-gris truncate"><span className="font-semibold text-tinta">{a.marca}</span> {a.desc}</div>
                <div className="text-xs mt-1 flex flex-wrap gap-1.5">
                  <span className={`px-1.5 py-0.5 rounded-md font-semibold ${aqui ? 'bg-cuadre/12 text-cuadre' : 'bg-panel2 text-gris'}`}>{aqui ? `${fmt(aqui)} aquí` : 'No hay aquí'}</span>
                  <span className="px-1.5 py-0.5 rounded-md bg-panel2 text-gris">{n} {n === 1 ? 'sucursal' : 'sucursales'}</span>
                </div>
              </div>
              <div className="text-right shrink-0"><div className="num font-extrabold text-2xl leading-none">{fmt(total(a.red))}</div><div className="text-[11px] text-gris">en la red</div></div>
            </button>
          </li>
        )
      })}
    </ul>
  )
}

// Sin llanta elegida: qué rutas llegan de verdad a la sucursal elegida (viajes de los últimos 6 meses)
function Panorama({ destino, viajes }) {
  const llegan = useMemo(() => Object.entries(viajes?.rutas || {}).map(([suc, r]) => r[destino] && { suc, ...r[destino], semana: (r[destino].viajes / (viajes.dias || 180)) * 7 })
    .filter(Boolean).sort((a, b) => b.viajes - a.viajes), [viajes, destino])
  return (
    <section className="bg-white rounded-2xl border border-linea overflow-hidden">
      <header className="p-4 md:p-5 pb-3">
        <h2 className="ancha font-extrabold text-xl">Rutas que llegan a {nombreSuc(destino)}</h2>
        <p className="text-sm text-gris mt-0.5">Viajes reales de los últimos 6 meses. Elige una llanta para ver de dónde saldría y cuándo llega.</p>
      </header>
      <MapaRed destino={destino} frecuentes={llegan} />
      {llegan.length ? (
        <ul className="divide-y divide-linea">
          {llegan.map((r) => (
            <li key={r.suc} className="grid grid-cols-[1fr_auto] sm:grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-4 gap-y-1 px-4 md:px-5 py-3">
              <div className="min-w-0">
                <div className="font-semibold truncate">{nombreSuc(r.suc)}</div>
                <div className="text-xs text-gris">{r.km ? `${fmt(r.km)} km` : 'Distancia sin registrar'}{Object.keys(r.unidades || {})[0] ? `, suele ir en ${Object.keys(r.unidades)[0]}` : ''}</div>
              </div>
              <DiasRuta dias={r.dias} />
              <div className="text-right sm:w-28"><div className="num font-extrabold text-lg leading-none">{r.semana >= 1 ? Math.round(r.semana) : r.viajes}</div><div className="text-[11px] text-gris">{r.semana >= 1 ? 'viajes por semana' : 'viajes en 6 meses'}</div></div>
            </li>
          ))}
        </ul>
      ) : <p className="px-5 pb-5 text-gris">No hay viajes registrados hacia esta sucursal en los últimos 6 meses.</p>}
    </section>
  )
}

// Días en que suele salir la ruta: más intenso el día con más viajes
function DiasRuta({ dias }) {
  if (!dias) return <span className="text-xs text-gris">Sin días habituales</span>
  const max = Math.max(...dias, 1)
  return (
    <ol className="flex gap-1" aria-label={`Sale más los ${dias.map((n, i) => [n, DIAS[i]]).filter(([n]) => n >= max * 0.6).map(([, d]) => d).join(', ')}`}>
      {dias.map((n, i) => (
        <li key={i} aria-hidden="true" className={`size-6 rounded-md grid place-items-center text-[11px] font-bold ${n === 0 ? 'bg-panel2 text-gris/60' : n >= max * 0.6 ? 'bg-azul text-white' : 'bg-azul/20 text-azul'}`}>{'LMMJVSD'[i]}</li>
      ))}
    </ol>
  )
}

function Plan({ art, plan, elegido, ops, modo, setModo, destino, cantidad }) {
  const { local, falta } = plan
  const todoAqui = falta === 0
  const envios = elegido.tramos.length
  const traen = elegido.tramos.reduce((s, t) => s + t.toma, 0)
  return (
    <div className="space-y-4">
      {/* Promesa: lo único grande de la pantalla */}
      <section className="relative overflow-hidden rounded-2xl text-white bg-[linear-gradient(135deg,#2d5cad_0%,#27509b_45%,#1b3c7d_100%)] shadow-[0_18px_40px_-22px_rgba(15,30,61,.8)]">
        <svg aria-hidden="true" className="absolute -right-16 -top-10 w-80 h-80 opacity-[.08]" viewBox="0 0 200 200">
          <circle cx="100" cy="100" r="88" fill="none" stroke="#fff" strokeWidth="22" strokeDasharray="14 9" />
          <circle cx="100" cy="100" r="48" fill="none" stroke="#fff" strokeWidth="6" />
        </svg>
        <div className="relative p-5 md:p-6 flex flex-wrap items-end gap-x-8 gap-y-4">
          <div className="flex items-center gap-3 min-w-0 basis-full">
            <Foto a={{ ...art, llanta: true }} tam="size-12" />
            <div className="min-w-0"><div className="font-bold truncate">{art.medida} {art.marca}</div><div className="text-sm text-white/75 truncate">{art.desc}, clave {art.clave}</div></div>
          </div>
          <div className="min-w-0">
            <p className="text-white/80 text-sm">{todoAqui ? `Ya está en ${nombreSuc(destino)}` : elegido.tramos.length ? `Llega a ${nombreSuc(destino)}` : 'No se puede surtir'}</p>
            <p className="ancha font-extrabold text-3xl md:text-[42px] leading-[1.05] mt-1 first-letter:uppercase">
              {todoAqui ? `${fmt(art.red[destino])} piezas disponibles` : elegido.llegada ? elegido.llegada.toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' }) : 'Sin existencia en la red'}
            </p>
            {todoAqui ? <p className="text-lg text-white/90 mt-1">No hace falta traspaso.</p>
              : elegido.llegada && <p className="text-lg text-white/90 mt-1">desde las {elegido.llegada.toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit' })}, {enCuanto(elegido.llegada)}</p>}
          </div>
          {!todoAqui && (
            <dl className="flex gap-2 ml-auto">
              {[[local, 'aquí'], [traen, envios === 1 ? 'en 1 envío' : `en ${envios} envíos`]].filter(([n]) => n > 0).map(([n, t]) => (
                <div key={t} className="rounded-xl bg-white/12 border border-white/15 px-3.5 py-2 text-center"><dd className="num font-extrabold text-2xl leading-none">{fmt(n)}</dd><dt className="text-xs text-white/80 mt-0.5">{t}</dt></div>
              ))}
            </dl>
          )}
          {!plan.iguales && !todoAqui && (
            <div className="basis-full flex flex-wrap gap-1.5 p-1 rounded-xl bg-black/15 w-fit" role="radiogroup" aria-label="Cómo surtir">
              {[['rapido', 'Lo más rápido', plan.rapido], ['pocos', 'Menos envíos', plan.pocos]].map(([k, t, p]) => (
                <button key={k} role="radio" aria-checked={modo === k} onClick={() => setModo(k)}
                  className={`h-10 px-3.5 rounded-lg text-sm font-bold transition-colors ${modo === k ? 'bg-etiqueta text-negro' : 'text-white/85 hover:bg-white/10'}`}>
                  {t}<span className="font-semibold opacity-75">, {p.tramos.length} {p.tramos.length === 1 ? 'envío' : 'envíos'}, {cuando(p.llegada)}</span>
                </button>
              ))}
            </div>
          )}
        </div>
        {elegido.faltan > 0 && (
          <p className="relative flex items-center gap-2 px-5 md:px-6 py-2.5 bg-etiqueta text-negro text-sm font-semibold"><AlertTriangle size={16} />En toda la red solo hay {fmt(local + traen)} de {fmt(cantidad)}. Faltan {fmt(elegido.faltan)}.</p>
        )}
      </section>

      {!todoAqui && elegido.tramos.length > 0 && <>
        <section className="bg-white rounded-2xl border border-linea overflow-hidden">
          <h2 className="font-bold px-4 md:px-5 pt-4 pb-2 flex items-center gap-2"><Route size={17} />Ruta de {envios === 1 ? 'el envío' : `los ${envios} envíos`}</h2>
          <MapaRed destino={destino} existencia={art.red} tramos={elegido.tramos} />
        </section>
        <ul className={`grid gap-3 ${elegido.tramos.length > 1 ? 'xl:grid-cols-2' : ''}`}>
          {elegido.tramos.map((t) => <Tramo key={t.suc} t={t} destino={destino} />)}
        </ul>
      </>}

      <section className="bg-white rounded-2xl border border-linea overflow-hidden">
        <header className="px-4 md:px-5 pt-4 pb-2 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-bold">Dónde hay</h2>
          <span className="text-sm text-gris num">{fmt(total(art.red))} piezas en {Object.keys(art.red).length} {Object.keys(art.red).length === 1 ? 'sucursal' : 'sucursales'}</span>
        </header>
        {(todoAqui || !elegido.tramos.length) && <MapaRed destino={destino} existencia={art.red} />}
        <ul className="divide-y divide-linea">
          {local > 0 && (
            <li className="flex items-center gap-3 px-4 md:px-5 py-2.5 bg-cuadre/5">
              <PackageCheck size={18} className="text-cuadre shrink-0" />
              <span className="flex-1 font-semibold">{nombreSuc(destino)} <span className="text-gris font-normal">(aquí)</span></span>
              <span className="num font-extrabold">{fmt(art.red[destino])}</span>
              <span className="shrink-0 sm:w-40 text-right text-xs sm:text-sm text-cuadre font-semibold">Disponible ya</span>
            </li>
          )}
          {ops.map((o) => {
            const usa = elegido.tramos.find((t) => t.suc === o.suc)
            return (
              <li key={o.suc} className={`flex items-center gap-3 px-4 md:px-5 py-2.5 ${usa ? 'bg-azul/5' : ''}`}>
                <span className={`size-2.5 rounded-full shrink-0 ${usa ? 'bg-azul' : 'bg-linea'}`} aria-hidden="true" />
                <span className="flex-1 min-w-0 truncate"><span className={usa ? 'font-bold' : 'font-semibold'}>{nombreSuc(o.suc)}</span>{usa && <span className="text-azul text-sm font-semibold">, se toman {usa.toma}</span>}</span>
                <span className="num font-extrabold">{fmt(o.piezas)}</span>
                <span className="shrink-0 w-24 sm:w-40 text-right text-xs sm:text-sm text-gris">{o.llegada ? `llega ${cuando(o.llegada)}` : 'Sin ruta conocida'}</span>
              </li>
            )
          })}
        </ul>
      </section>
      <p className="text-xs text-gris px-1">Horario de envío usado: pedidos antes de las {AJUSTES.corte}:00 salen el mismo día (sábado antes de las {AJUSTES.corteSabado}:00), {AJUSTES.preparacion} h para surtir y cargar, se recibe de {AJUSTES.abre}:00 a {AJUSTES.recibeHasta}:00. Es una consulta: el traspaso se pide como siempre.</p>
    </div>
  )
}

function Tramo({ t, destino }) {
  const ruta = t.semana >= 1 ? `Ruta frecuente: unos ${Math.round(t.semana)} viajes por semana` : t.viajes ? `${t.viajes} ${t.viajes === 1 ? 'viaje' : 'viajes'} en 6 meses: se programa por demanda` : 'Sin viajes en 6 meses: se programa el viaje'
  const datos = [
    [Truck, 'Sale', cuando(t.salida)],
    [PackageCheck, 'Llega', `${cuando(t.llegada)}${t.espera ? ', se recibe al abrir' : ''}`],
    [Route, 'Camino', `${fmt(t.km)} km, ${tiempo(t.horas)}${t.exacta ? '' : ' aprox.'}`],
  ]
  return (
    <li className="bg-white rounded-2xl border border-linea p-4">
      <div className="flex items-center gap-2 font-bold">
        <span className="truncate">{nombreSuc(t.suc)}</span><ArrowRight size={16} className="text-gris shrink-0" /><span className="truncate text-gris font-semibold">{nombreSuc(destino)}</span>
        <span className="ml-auto num text-sm rounded-md px-2 py-0.5 bg-azul text-white shrink-0">{t.toma} de {fmt(t.piezas)}</span>
      </div>
      <dl className="grid grid-cols-3 gap-2 mt-3">
        {datos.map(([I, k, v]) => <div key={k} className="min-w-0"><dt className="text-[11px] text-gris flex items-center gap-1"><I size={13} />{k}</dt><dd className="text-sm font-semibold leading-snug first-letter:uppercase">{v}</dd></div>)}
      </dl>
      <div className="mt-3 pt-3 border-t border-linea flex flex-wrap items-center justify-between gap-2">
        <div className="text-sm min-w-0">
          <div className={t.semana >= 1 ? 'font-semibold text-cuadre' : 'font-semibold text-exceso'}>{ruta}</div>
          {t.unidad && <div className="text-xs text-gris">Suele ir en {t.unidad}{t.fletera > t.viajes * 0.3 ? ', a veces con fletera' : ''}</div>}
        </div>
        <DiasRuta dias={t.dias} />
      </div>
    </li>
  )
}

// Mapa de la red: sucursales (más grandes entre más piezas tienen), destino en amarillo y los envíos con su ruta para camión.
// Sin llanta elegida dibuja las rutas que llegan al destino, más gruesas entre más viajes.
const MAPA = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
// Nombre fijo junto al punto, hacia el lado que no se encima con las vecinas (LUGARES en Traspasos.jsx)
const rotulo = (capa, c, txt, destino) => capa.addLayer(L.tooltip({ permanent: true, direction: c.lado, offset: { top: [0, -10], bottom: [0, 10], left: [-10, 0], right: [10, 0] }[c.lado], className: destino ? 'tip-red tip-destino' : 'tip-red' }).setLatLng([c.lat, c.lng]).setContent(txt))

function MapaRed({ destino, existencia, tramos = [], frecuentes = [] }) {
  const caja = useRef(null), ref = useRef(null)
  useEffect(() => {
    const m = L.map(caja.current, { zoomControl: false, scrollWheelZoom: false, attributionControl: true })
    L.control.zoom({ position: 'bottomright' }).addTo(m)
    L.tileLayer(MAPA, { attribution: '&copy; OpenStreetMap', maxZoom: 18, opacity: 0.75 }).addTo(m)
    ref.current = { m, capa: L.layerGroup().addTo(m) }
    const obs = new ResizeObserver(() => m.invalidateSize())
    obs.observe(caja.current)
    return () => { obs.disconnect(); m.remove() }
  }, [])

  const firma = JSON.stringify([destino, existencia, tramos.map((t) => [t.suc, t.toma, !!trazos.get(`${t.suc}>${destino}`)]), frecuentes.map((f) => [f.suc, f.viajes])])
  useEffect(() => {
    const { m, capa } = ref.current
    capa.clearLayers()
    const d = coordSuc(destino), pts = []
    const max = Math.max(1, ...Object.values(existencia || {}))
    if (frecuentes.length && d) {
      const top = Math.max(...frecuentes.map((f) => f.viajes))
      for (const f of frecuentes) {
        const o = coordSuc(f.suc)
        if (!o) continue
        L.polyline([[o.lat, o.lng], [d.lat, d.lng]], { color: '#27509B', weight: 2 + (f.viajes / top) * 8, opacity: 0.55, lineCap: 'round' }).addTo(capa)
        pts.push([o.lat, o.lng])
      }
    }
    for (const t of tramos) {
      const o = coordSuc(t.suc)
      if (!o || !d) continue
      const forma = trazos.get(`${t.suc}>${destino}`)
      if (forma) {
        L.polyline(forma, { color: '#0F1E3D', weight: 9, opacity: 0.7 }).addTo(capa)
        L.polyline(forma, { color: '#FCE500', weight: 5 }).addTo(capa)
      } else L.polyline([[o.lat, o.lng], [d.lat, d.lng]], { color: '#27509B', weight: 4, dashArray: '8 8' }).addTo(capa)
      pts.push(...(forma || [[o.lat, o.lng]]))
    }
    for (const s of SUCURSALES_REALES) {
      const c = coordSuc(s.clave)
      if (!c || s.clave === destino) continue
      const n = existencia?.[s.clave] || 0, usa = tramos.some((t) => t.suc === s.clave)
      if (existencia && !n) { L.circleMarker([c.lat, c.lng], { radius: 4, color: '#56657d', weight: 1, fillColor: '#d9e1ec', fillOpacity: 1 }).addTo(capa); continue }
      L.circleMarker([c.lat, c.lng], { radius: existencia ? 6 + Math.sqrt(n / max) * 14 : 6, color: '#fff', weight: 2, fillColor: usa ? '#27509B' : '#5d7fbf', fillOpacity: usa ? 0.95 : 0.6 })
        .bindTooltip(`${s.nombre}${existencia ? `: ${fmt(n)} pzas` : ''}`).addTo(capa)
      if (usa) rotulo(capa, c, `${s.nombre}, ${tramos.find((t) => t.suc === s.clave).toma} pzas`)
      if (existencia && !tramos.length) pts.push([c.lat, c.lng]) // con envíos el encuadre es solo de los envíos
    }
    if (d) {
      L.circleMarker([d.lat, d.lng], { radius: 9, color: '#0F1E3D', weight: 3, fillColor: '#FCE500', fillOpacity: 1 }).addTo(capa)
      rotulo(capa, d, d.nombre, true)
      pts.push([d.lat, d.lng])
    }
    if (pts.length > 1) m.fitBounds(L.latLngBounds(pts), { padding: [50, 70], maxZoom: 9 })
    else if (d) m.setView([d.lat, d.lng], 7)
  }, [firma]) // eslint-disable-line react-hooks/exhaustive-deps

  // Unidades con GPS encima de la red (se pinta aparte para no recalcular el encuadre)
  const flota = useFlota()
  useEffect(() => {
    const { m } = ref.current
    ref.current.flota?.remove()
    ref.current.flota = L.layerGroup(flota.map((u) => L.marker([u.lat, u.lng], { icon: iconoUnidad(u), zIndexOffset: 900, keyboard: false })
      .bindTooltip(`<b>${esc(u.nombre)}</b><br>${esc(estadoUnidad(u))}${u.lleva?.length ? `<br>Lleva ${esc(u.lleva.map((x) => `${x.folio} a ${x.destino}`).join(', '))}` : ''}`, { direction: 'top', offset: [0, -12] })
      .on('click', () => { location.hash = `#/gps/${u.unidad}` }))).addTo(m)
  }, [flota])

  const andando = flota.filter((u) => anda(u)).length
  return (
    <>
      <div ref={caja} className="h-[300px] md:h-[360px] z-0 border-y border-linea" role="img" aria-label="Mapa de sucursales, rutas y unidades" />
      {flota.length > 0 && (
        <p className="flex items-center gap-2 px-4 md:px-5 py-2 text-xs text-gris border-b border-linea">
          <Truck size={14} className="text-azul shrink-0" aria-hidden />
          {flota.length} unidades con GPS, {andando} en movimiento. Toca una para seguirla en <a href="#/gps" className="font-semibold text-azul hover:underline">GPS</a>.
        </p>
      )}
    </>
  )
}

const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

// Marcador de una unidad: color por situación; la elegida más grande, con aro amarillo y flecha hacia donde va
function iconoUnidad(u, elegida = false) {
  const t = elegida ? 38 : 24, color = COLOR[situacion(u)]
  const flecha = elegida && anda(u) && u.rumbo != null
    ? `<div style="position:absolute;inset:-12px;transform:rotate(${u.rumbo}deg)"><div style="margin:0 auto;width:0;height:0;border-left:7px solid transparent;border-right:7px solid transparent;border-bottom:10px solid ${color}"></div></div>` : ''
  return L.divIcon({ className: '', iconSize: [0, 0], html: `<div style="position:relative;transform:translate(-50%,-50%);width:${t}px;height:${t}px">${flecha}<div style="width:100%;height:100%;border-radius:50%;background:${color};border:${elegida ? 3 : 2}px solid ${elegida ? '#FCE500' : '#fff'};display:grid;place-items:center;box-shadow:0 3px 10px -2px rgba(15,30,61,.6)">${camionSvg(elegida ? 19 : 13)}</div></div>` })
}

