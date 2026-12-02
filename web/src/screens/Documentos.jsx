import { useMemo, useState } from 'react'
import { ChevronRight, Factory, Truck, CornerUpRight, Search, PackageOpen, X } from 'lucide-react'
import { BarraCotejo, EstadoDoc, Titulo, resumen } from '../comun'
import { ARTICULOS, SUCURSALES_REALES } from '../data'
import { nombreBU, nombreLibre } from '../claves'

// Entradas y salidas: lo pendiente arriba en tarjetas grandes; lo ya movido en el ERP abajo, agrupado por día.
const PENDIENTE = new Set(['Por recibir', 'Por surtir', 'Generado', 'En cotejo', 'Surtiendo', 'Programado', 'En tránsito'])
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']

const fechaDe = (d) => (d.llegada || '').slice(-10)
const diasDesde = (f) => Math.round((new Date().setHours(0, 0, 0, 0) - new Date(f + 'T00:00').getTime()) / 864e5)
function textoDia(f) {
  const n = diasDesde(f), d = new Date(f + 'T00:00')
  const largo = `${DIAS[d.getDay()]} ${d.getDate()} ${MESES[d.getMonth()]}`
  return n === 0 ? `Hoy, ${largo}` : n === 1 ? `Ayer, ${largo}` : largo[0].toUpperCase() + largo.slice(1)
}
// "Cel" o "BCE" del ERP se muestran con el nombre de la sucursal
export const nombreLugar = (t) => SUCURSALES_REALES.find((s) => s.clave.toLowerCase() === String(t).toLowerCase())?.nombre || nombreLibre(t)

// Piezas por rin (lo que más importa en el piso); lo que no es llanta va en "Otros"
export function porRin(d) {
  const m = new Map()
  for (const l of d.lineas) {
    const a = ARTICULOS[l.clave], k = a?.llanta !== false && a?.rin ? `R${+a.rin}` : 'Otros'
    m.set(k, (m.get(k) || 0) + l.virtual)
  }
  return [...m].sort((a, b) => b[1] - a[1])
}
export const ChipsRin = ({ d, max = 4 }) => {
  const r = porRin(d)
  return (
    <div className="flex flex-wrap gap-1.5">
      {r.slice(0, max).map(([k, n]) => (
        <span key={k} className="inline-flex items-stretch rounded-md overflow-hidden border border-linea text-xs font-bold num">
          <span className={`px-1.5 py-0.5 ${k === 'Otros' ? 'bg-panel2 text-gris' : 'bg-tinta text-white'}`}>{k}</span>
          <span className="px-1.5 py-0.5 bg-white">{n.toLocaleString('es-MX')}</span>
        </span>
      ))}
      {r.length > max && <span className="text-xs text-gris self-center">+{r.length - max} rines</span>}
    </div>
  )
}

export function Icono({ d, grande }) {
  const I = d.crossdock ? CornerUpRight : /raspaso/.test(d.tipo) ? Truck : Factory
  const c = d.crossdock ? 'bg-etiqueta text-negro' : /raspaso/.test(d.tipo) ? 'bg-azul/10 text-luz' : 'bg-azul text-white'
  return <span className={`${grande ? 'size-12 rounded-xl' : 'size-10 rounded-lg'} grid place-items-center shrink-0 ${c}`}><I size={grande ? 24 : 20} /></span>
}
const CrossDock = ({ d }) => d.crossdock && (
  <span title={`Cross-dock: llega aquí y se reenvía a ${nombreBU(d.crossdock)} (${d.crossdock}) sin acomodarse en zonas`} className="inline-flex items-center gap-1 text-xs font-bold px-2 py-0.5 rounded-md bg-etiqueta text-negro whitespace-nowrap">
    <CornerUpRight size={13} />Pasa a {nombreBU(d.crossdock)}
  </span>
)

export default function Documentos({ tipo, docs, todos }) {
  const entrada = tipo === 'entradas'
  const [q, setQ] = useState('')

  // Sin filtros de tipo (Proveedor, Cross-dock, Traspasos): en piso no se entendían. Solo la búsqueda.
  const lista = useMemo(() => {
    const t = q.trim().toLowerCase()
    return docs.filter((d) => !t || [d.folio, d.origen, nombreLugar(d.origen), d.factura, d.crossdock, d.crossdock && nombreBU(d.crossdock)].some((x) => x && String(x).toLowerCase().includes(t)))
  }, [docs, q])

  const pendientes = lista.filter((d) => PENDIENTE.has(d.estado))
  const dias = useMemo(() => {
    const m = new Map()
    for (const d of lista.filter((x) => !PENDIENTE.has(x.estado)).sort((a, b) => fechaDe(b).localeCompare(fechaDe(a)))) {
      const f = fechaDe(d); if (!m.has(f)) m.set(f, []); m.get(f).push(d)
    }
    return [...m]
  }, [lista])

  return (
    <>
      <Titulo sub={entrada ? 'Lo que llega a la bodega desde proveedores y otras sucursales.' : 'Lo que sale de la bodega. Nada sale sin escanear.'}
        accion={
          <label className="relative w-full sm:w-72">
            <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-gris" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={entrada ? 'Folio, proveedor o factura' : 'Folio o destino'} aria-label="Buscar"
              className="w-full h-11 pl-10 pr-9 rounded-xl border border-linea bg-white focus:border-azul outline-none" />
            {q && <button onClick={() => setQ('')} className="absolute right-2 top-1/2 -translate-y-1/2 size-7 grid place-items-center rounded-md hover:bg-panel2" aria-label="Limpiar búsqueda"><X size={16} /></button>}
          </label>
        }>
        Movimientos
      </Titulo>

      {/* Pestañas: entradas y salidas, con lo pendiente de cada una */}
      <div role="tablist" aria-label="Tipo de movimiento" className="grid grid-cols-2 gap-1 p-1 mb-4 rounded-xl bg-panel2 sm:max-w-sm">
        {[['entradas', 'Entradas'], ['salidas', 'Salidas']].map(([k, t]) => {
          const on = tipo === k, n = (todos?.[k] || []).filter((d) => PENDIENTE.has(d.estado)).length
          return (
            <a key={k} href={`#/${k}`} role="tab" aria-selected={on}
              className={`h-10 rounded-lg text-sm font-semibold flex items-center justify-center gap-2 ${on ? 'bg-white text-azul shadow-sm' : 'text-gris hover:text-tinta'}`}>
              {t}<span className={`num text-xs rounded-full px-1.5 ${on ? 'bg-azul text-white' : 'bg-linea text-gris'}`}>{n}</span>
            </a>
          )
        })}
      </div>

      <div className="mb-6" />

      {/* Pendientes: tarjetas grandes */}
      {pendientes.length > 0 && (
        <section className="mb-8">
          <h2 className="ancha font-extrabold text-xl mb-3">{entrada ? 'Por recibir' : 'Por surtir'} <span className="text-gris font-semibold text-base num">{pendientes.length}</span></h2>
          <div className="grid sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-3">
            {pendientes.map((d) => {
              const r = resumen(d), f = fechaDe(d), n = diasDesde(f)
              return (
                <a key={d.folio} href={`#/${tipo}/${d.folio}`} className="group rounded-2xl bg-white border-2 border-linea hover:border-azul p-4 flex flex-col gap-3 transition-colors">
                  <div className="flex items-start gap-3">
                    <Icono d={d} grande />
                    <div className="min-w-0 flex-1">
                      <div className="font-bold leading-snug line-clamp-2">{nombreLugar(d.origen)}</div>
                      <div className="text-sm text-gris">{d.folio}{d.factura ? `, factura ${d.factura}` : ''}</div>
                    </div>
                  </div>
                  <div className="flex items-end justify-between gap-3">
                    <div>
                      {d.lineas.length ? <div className="num font-extrabold text-3xl leading-none">{r.virtual.toLocaleString('es-MX')}<span className="text-base font-semibold text-gris"> pzas</span></div>
                        : <div className="font-semibold text-gris">Aún sin partidas</div>}
                      <div className={`text-sm mt-1 ${n > 3 ? 'text-rojo font-semibold' : 'text-gris'}`}>{/^Factura/.test(d.llegada) ? 'Facturado' : entrada ? 'Enviado' : 'Generado'} {n <= 0 ? 'hoy' : n === 1 ? 'ayer' : `hace ${n} días`}</div>
                    </div>
                    <CrossDock d={d} />
                  </div>
                  <ChipsRin d={d} />
                  {r.fisico > 0 && <BarraCotejo virtual={r.virtual} fisico={r.fisico} />}
                  <span className="mt-auto h-11 rounded-xl bg-azul text-white font-bold inline-flex items-center justify-center gap-2 group-hover:bg-azul-hondo transition-colors">
                    <PackageOpen size={18} />{r.fisico > 0 ? 'Seguir cotejo' : entrada ? 'Recibir' : 'Surtir'}
                  </span>
                </a>
              )
            })}
          </div>
        </section>
      )}

      {/* Ya movidas en el ERP, por día */}
      {dias.map(([f, ds]) => (
        <section key={f} className="mb-6">
          <h2 className="flex items-baseline gap-2 mb-2"><span className="font-bold">{textoDia(f)}</span><span className="text-sm text-gris num">{ds.length} {entrada ? (ds.length === 1 ? 'factura' : 'facturas') : (ds.length === 1 ? 'traspaso' : 'traspasos')}, {ds.reduce((s, d) => s + resumen(d).virtual, 0).toLocaleString('es-MX')} pzas</span></h2>
          <ul className="bg-white rounded-2xl border border-linea divide-y divide-linea overflow-hidden">
            {ds.map((d) => {
              const r = resumen(d)
              return (
                <li key={d.folio}>
                  <a href={`#/${tipo}/${d.folio}`} className="flex items-center gap-3 md:gap-4 px-3 md:px-4 py-3 hover:bg-panel2/60 transition-colors">
                    <Icono d={d} />
                    <div className="min-w-0 flex-1 grid md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-x-4 gap-y-1.5 items-center">
                      <div className="min-w-0">
                        <div className="font-semibold truncate">{nombreLugar(d.origen)}</div>
                        <div className="text-sm text-gris flex items-center gap-2 flex-wrap">{d.folio}{d.factura ? `, factura ${d.factura}` : ''}<CrossDock d={d} /></div>
                      </div>
                      <ChipsRin d={d} max={3} />
                    </div>
                    <div className="text-right shrink-0 w-24">
                      <div className="num font-extrabold text-xl leading-none">{r.virtual.toLocaleString('es-MX')}</div>
                      <div className="text-xs text-gris mt-0.5">pzas</div>
                      {r.difs > 0 && <div className="text-xs text-rojo font-semibold">{r.difs} con diferencia</div>}
                    </div>
                    <span className="hidden lg:block w-36 text-right"><EstadoDoc estado={d.estado} /></span>
                    <ChevronRight className="text-gris shrink-0" size={20} />
                  </a>
                </li>
              )
            })}
          </ul>
        </section>
      ))}

      {!lista.length && <p className="text-center text-gris py-16 rounded-2xl border-2 border-dashed border-linea">No hay {entrada ? 'entradas' : 'salidas'}{q ? ` con "${q}"` : ''}.</p>}
    </>
  )
}
