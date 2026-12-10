import { useEffect, useMemo, useState } from 'react'
import { ArrowUpRight, ArrowDownLeft, ChevronRight, ClipboardCheck, Truck, MapPinned } from 'lucide-react'
import MapaRuta from '../bodega/MapaRuta'
import { Foto } from '../fotos'
import { ARTICULOS, ENTRADAS, SALIDAS, SUCURSAL } from '../data'
import { resumen, Regresar, estadoVisible } from '../comun'
import { nombreLugar, ChipsRin } from './Documentos'
import { useFlota, useUnidadViva, cercaDe, minuscula } from './Gps'
import { unidadDelViaje, estadoUnidad, situacion, COLOR } from '../gps'

// Traspasos de esta sucursal con las demás: lo que sale, lo que llega y si ya se recibió del otro lado.
// "Recibido en destino" sale de cruzar el folio con la entrada de la otra sucursal (WMS/datos/complementos.py).
const fechaDe = (d) => String(d.llegada || '').slice(-10)
const diasDesde = (f) => (f ? Math.round((new Date().setHours(0, 0, 0, 0) - new Date(f + 'T00:00').getTime()) / 864e5) : 0)
const RETRASO = 2 // días en camino sin recibirse
// Unidad que lleva el traspaso, según la factura de traslado; null si no hay viaje registrado
const unidadDe = (d, flota) => (d.viaje ? { u: unidadDelViaje(d.viaje, flota), fletera: d.viaje.fletera } : null)
function TextoUnidad({ v }) {
  if (!v) return null
  if (!v.u) return <span className="inline-flex items-center gap-1"><Truck size={14} aria-hidden />{v.fletera ? 'Va con fletera' : 'Unidad sin GPS'}</span>
  return <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-full" style={{ background: COLOR[situacion(v.u)] }} aria-hidden /><b className="num font-semibold text-tinta">{v.u.nombre}</b>{estadoUnidad(v.u).split(',')[0]}</span>
}

export function filas() {
  const out = []
  for (const d of SALIDAS) {
    if (!/raspaso/.test(d.tipo || 'Traspaso')) continue
    const dest = d.enDestino?.estado
    const estado = /Generado|Por surtir|Surtiendo/.test(d.estado) ? 'Por surtir' : dest === 'Recibido en ERP' ? 'Recibido' : dest ? 'En camino' : 'Enviado'
    out.push({ d, sale: true, lugar: nombreLugar(d.origen), estado, ruta: `#/traspasos/s-${d.folio}` })
  }
  for (const d of ENTRADAS) {
    if (!/raspaso/.test(d.tipo)) continue
    const estado = /Recibido en ERP|Cerrad/.test(d.estado) ? 'Recibido' : /parcial/i.test(d.estado) ? 'Parcial' : 'En camino'
    out.push({ d, sale: false, lugar: nombreLugar(d.origen), estado, ruta: `#/traspasos/e-${d.folio}` })
  }
  return out.map((x) => {
    const dias = diasDesde(fechaDe(x.d)), camino = x.estado === 'En camino' || x.estado === 'Enviado' || x.estado === 'Parcial'
    return { ...x, dias, camino, retraso: camino && dias >= RETRASO, piezas: resumen(x.d).virtual }
  }).sort((a, b) => fechaDe(b.d).localeCompare(fechaDe(a.d)) || b.d.folio.localeCompare(a.d.folio))
}

const ESTADO = {
  'En camino': ['En tránsito', 'bg-etiqueta text-negro'],
  Enviado: ['Sin confirmar', 'bg-panel2 text-tinta'],
  Parcial: ['Recibido parcial', 'bg-exceso/15 text-exceso'],
  Recibido: ['Recibido', 'bg-cuadre/12 text-cuadre'],
  'Por surtir': ['En embarque', 'bg-panel2 text-gris'],
}

export default function Traspasos() {
  const todas = useMemo(filas, [])
  const flota = useFlota()
  const [filtro, setFiltro] = useState(null) // sin filtro elegido se ven todos

  // Etapas del traspaso; tocar la elegida otra vez la quita y vuelven a verse todos
  const FILTROS = [['embarque', 'En embarque', (x) => x.estado === 'Por surtir'], ['transito', 'En tránsito', (x) => x.camino],
    ['recibidos', 'Recibidos', (x) => x.estado === 'Recibido'], ['retraso', 'Con retraso', (x) => x.retraso]]
  const f = FILTROS.find((x) => x[0] === filtro)?.[2] || (() => true)
  const lista = todas.filter(f)


  return (
    <>
      {/* Fijo arriba (en pantallas grandes): encabezado y filtros; solo se desplaza la lista */}
      <div className="lg:sticky lg:top-0 z-20 lg:-mx-8 lg:px-8 lg:-mt-8 lg:pt-6 pb-3 mb-3 bg-noche lg:border-b lg:border-linea lg:shadow-[0_8px_16px_-14px_rgba(15,30,61,.35)]">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 mb-3">
        <div>
          <h1 className="ancha font-extrabold text-2xl md:text-3xl leading-none">Traslados y Traspasos</h1>
          <p className="text-xs text-gris mt-1">{SUCURSAL.nombre}</p>
        </div>
      </div>

          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtrar por etapa">
            {FILTROS.map(([k, t, fn]) => {
              const n = todas.filter(fn).length, on = filtro === k
              return (
                <button key={k} aria-pressed={on} onClick={() => setFiltro(on ? null : k)}
                  className={`h-10 px-3.5 rounded-xl border text-sm font-semibold whitespace-nowrap inline-flex items-center gap-2 transition-colors ${on ? 'bg-azul text-white border-azul' : 'bg-white border-linea hover:border-azul/60'}`}>
                  {t}<span className={`num text-xs rounded-full px-1.5 py-0.5 ${on ? 'bg-white/20' : k === 'retraso' ? 'bg-rojo/10 text-rojo' : 'bg-panel2 text-gris'}`}>{n}</span>
                </button>
              )
            })}
          </div>
      </div>

          <ul className="bg-white rounded-2xl border border-linea divide-y divide-linea overflow-hidden">
            {lista.map((x) => {
              const [txt, cls] = ESTADO[x.estado]
              return (
                <li key={x.ruta}>
                  <a href={x.ruta} className="flex items-center gap-3 px-3 md:px-4 py-3 hover:bg-panel2/60 transition-colors">
                    <span className={`size-10 rounded-lg grid place-items-center shrink-0 ${x.sale ? 'bg-azul text-white' : 'bg-cuadre/12 text-cuadre'}`}>{x.sale ? <ArrowUpRight size={20} /> : <ArrowDownLeft size={20} />}</span>
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold truncate"><span className="text-gris font-normal">{x.sale ? 'Sale a ' : 'Llega de '}</span>{x.lugar}</div>
                      <div className="text-sm text-gris flex flex-wrap items-center gap-x-2 gap-y-1 mt-0.5">
                        <span className="num">{x.d.folio}</span>
                        <span className={x.retraso ? 'text-rojo font-semibold' : ''}>{x.dias <= 0 ? 'hoy' : x.dias === 1 ? 'ayer' : `hace ${x.dias} días`}</span>
                        <span className="hidden sm:inline-flex"><ChipsRin d={x.d} max={3} /></span>
                        <TextoUnidad v={unidadDe(x.d, flota)} />
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="num font-extrabold text-xl leading-none">{x.piezas.toLocaleString('es-MX')}</div>
                      <div className="text-xs text-gris mt-0.5">pzas</div>
                    </div>
                    <span className={`hidden md:inline-flex w-32 justify-center text-xs font-bold px-2 py-1 rounded-md ${cls}`} title={x.estado === 'Enviado' ? 'La sucursal destino no tiene base entre las 16 o todavía no aparece la entrada' : undefined}>{txt}</span>
                    <ChevronRight className="text-gris shrink-0" size={20} />
                  </a>
                </li>
              )
            })}
            {!lista.length && <li className="text-center text-gris py-14">No hay traspasos con ese filtro.</li>}
          </ul>
    </>
  )
}

// Ubicación aproximada de cada sucursal (lat, lng) y hacia dónde va su nombre para no encimarse
export const LUGARES = {
  Celaya: [20.52, -100.81, 'abajo'], 'Bodega Celaya': [20.56, -100.86, 'arriba'], Querétaro: [20.59, -100.39, 'derecha'], 'Bodega Querétaro': [20.66, -100.44, 'arriba'],
  'San Juan del Río': [20.39, -100.0, 'derecha'], Silao: [20.95, -101.43, 'izquierda'], 'Bodega Central León': [21.12, -101.68, 'arriba'], Irapuato: [20.68, -101.35, 'abajo'],
  'Irapuato Centro': [20.7, -101.4, 'izquierda'], Aguascalientes: [21.88, -102.3, 'arriba'], 'San Luis Potosí': [22.15, -100.98, 'arriba'], Guadalajara: [20.66, -103.35, 'abajo'],
  Tlalnepantla: [19.54, -99.2, 'izquierda'], 'La Viga': [19.4, -99.12, 'derecha'], Altamira: [22.39, -97.94, 'abajo'], 'Bodega Altamira': [22.45, -97.9, 'arriba'],
}
// Seguimiento de un traspaso: mapa real con la ruta, sus datos y lo que trae. El cotejo vive en Movimientos.
export const coordenadas = (nombre) => { const c = LUGARES[nombre]; return c && { lat: c[0], lng: c[1], nombre } }
const fechaLarga = (f) => (f && /^\d{4}-\d{2}-\d{2}/.test(f) ? new Date(f.slice(0, 10) + 'T12:00').toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' }) : '—')

export function SeguimientoTraspaso({ clave }) {
  const x = useMemo(() => filas().find((f) => (f.sale ? 's-' : 'e-') + f.d.folio === clave), [clave])
  const [gps, setGps] = useState() // posiciones del GPS de la unidad, cuando las haya
  const flota = useFlota()
  const v = x && unidadDe(x.d, flota)
  // Mientras va en camino, la unidad se sigue al momento y su rastro se vuelve a pedir con cada señal nueva
  const enCamino = x && x.estado !== 'Por surtir' && x.estado !== 'Recibido'
  const [vivo] = useUnidadViva(enCamino ? v?.u?.unidad : null)
  useEffect(() => {
    if (!x) return
    fetch(`${import.meta.env.BASE_URL}api/gps/${SUCURSAL.clave}/${x.d.folio}`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null).then((p) => setGps(p?.length ? p : undefined))
  }, [x, vivo?.ts])
  if (!x) return <p className="text-gris">No encuentro el traspaso {clave.slice(2)}.</p>
  const [txt, cls] = ESTADO[x.estado]
  const d = x.d, aqui = SUCURSAL.nombre
  const origen = coordenadas(x.sale ? aqui : x.lugar), destino = coordenadas(x.sale ? x.lugar : aqui)
  const etapa = x.estado === 'Por surtir' ? 'embarque' : x.estado === 'Recibido' ? 'recibido' : 'transito'
  const datos = [
    ['Folio aquí', d.folio],
    [x.sale ? 'Folio en destino' : 'Folio en origen', x.sale ? d.enDestino?.folio || '—' : d.folioOrigen ? `TRA-${d.folioOrigen}` : '—'],
    [x.sale ? 'Salió' : 'Enviado', fechaLarga(d.enviado || d.llegada)],
    ['Unidad', !d.viaje ? 'Sin viaje registrado' : v?.u?.nombre || (d.viaje.fletera ? 'Fletera' : 'Sin GPS')],
    ['Partidas', d.lineas.length],
    ['Piezas', x.piezas.toLocaleString('es-MX')],
    [x.sale ? 'En destino' : 'Aquí', x.sale ? (d.enDestino ? estadoVisible(d.enDestino.estado) : 'Sin confirmar') : estadoVisible(d.estado)],
  ]
  const lineas = d.lineas.map((l) => ({ ...l, a: ARTICULOS[l.clave] || { clave: l.clave, desc: l.clave } }))
  return (
    <>
      <Regresar porDefecto="#/traspasos" texto="Traslados y Traspasos" />
      <header className="flex flex-wrap items-end justify-between gap-4 mb-4">
        <div>
          <h1 className="ancha font-extrabold text-3xl leading-none">{d.folio}</h1>
          <p className="text-gris mt-1.5">{x.sale ? 'Sale a ' : 'Llega de '}<b className="text-tinta">{x.lugar}</b>, {x.dias <= 0 ? 'hoy' : x.dias === 1 ? 'ayer' : `hace ${x.dias} días`}{x.retraso ? <span className="text-rojo font-semibold">, con retraso</span> : ''}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span className={`text-sm font-bold px-2.5 py-1 rounded-md ${cls}`}>{txt}</span>
          <a href={`#/${x.sale ? 'salidas' : 'entradas'}/${d.folio}`} className="h-10 px-3.5 rounded-lg border border-linea bg-white text-sm font-semibold inline-flex items-center gap-1.5 hover:border-azul"><ClipboardCheck size={16} />Ver cotejo</a>
        </div>
      </header>

      <section className="bg-white rounded-2xl border border-linea p-2 md:p-3 mb-4">
        <UnidadEnVivo v={vivo ? { ...v, u: { ...v.u, ...vivo } } : v} />
        {origen && destino
          ? <MapaRuta origen={origen} destino={destino} etapa={etapa} posiciones={gps} unidad={vivo}
            sinGps={!d.viaje ? 'Sin viaje registrado: el recorrido es una simulación' : d.viaje.fletera ? 'Va con fletera, sin GPS: el recorrido es una simulación' : null} />
          : <p className="p-6 text-gris">No hay ubicación en el mapa para {[!origen && (x.sale ? aqui : x.lugar), !destino && (x.sale ? x.lugar : aqui)].filter(Boolean).join(' ni ')}.</p>}
      </section>

      <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-4">
        <section className="bg-white rounded-2xl border border-linea p-4 md:p-5">
          <h2 className="font-bold mb-3">Datos del traspaso</h2>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
            {datos.map(([t, v]) => <div key={t}><dt className="text-xs text-gris">{t}</dt><dd className="font-semibold capitalize-first num">{v}</dd></div>)}
          </dl>
          <div className="mt-4"><dt className="text-xs text-gris mb-1">Por rin</dt><ChipsRin d={d} max={10} /></div>
        </section>
        <section className="bg-white rounded-2xl border border-linea overflow-hidden">
          <h2 className="font-bold p-4 pb-2">Qué trae <span className="text-gris font-semibold num">{lineas.length} partidas, {x.piezas.toLocaleString('es-MX')} pzas</span></h2>
          <ul className="divide-y divide-linea">
            {lineas.map((l, i) => (
              <li key={l.clave + i} className="flex items-center gap-3 px-4 py-2.5">
                <Foto a={l.a} tam="size-12" />
                <div className="min-w-0 flex-1">
                  <div className="font-semibold truncate">{l.a.medida || l.a.desc}<span className="text-gris font-normal"> {l.a.marca || ''}</span></div>
                  <div className="text-xs text-gris truncate">{l.a.desc}, clave {l.clave}</div>
                </div>
                <div className="text-right"><div className="num font-extrabold text-xl leading-none">{l.virtual}</div><div className="text-xs text-gris">pzas</div></div>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  )
}

// Dónde va la unidad que lleva el traspaso, con enlace al módulo GPS para seguirla
function UnidadEnVivo({ v }) {
  if (!v?.u) return null
  const u = v.u
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-2 pt-1 pb-3">
      <span className="size-9 rounded-lg grid place-items-center text-white shrink-0" style={{ background: COLOR[situacion(u)] }}><Truck size={18} aria-hidden /></span>
      <div className="min-w-0 flex-1">
        <div className="font-semibold">Va en <span className="num">{u.nombre}</span></div>
        <div className="text-sm text-gris">{estadoUnidad(u)}, {minuscula(cercaDe(u))}</div>
      </div>
      <a href={`#/gps/${u.unidad}`} className="h-10 px-3.5 rounded-lg border border-linea bg-white text-sm font-semibold inline-flex items-center gap-1.5 hover:border-azul"><MapPinned size={16} />Seguir en GPS</a>
    </div>
  )
}
