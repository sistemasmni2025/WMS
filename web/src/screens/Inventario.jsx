import { useEffect, useMemo, useState } from 'react'
import { Search, X, ChevronDown, Warehouse, MapPin, History, ShoppingCart } from 'lucide-react'
import { ARTICULOS, EXISTENCIAS, SUCURSAL, SUCURSALES_REALES, normMedida } from '../data'
import { Rack, Dot, Paginador } from '../comun'
import { Foto, familia } from '../fotos'

// Inventario de la bodega: qué hay, cuánto, dónde está acomodado y quién más en la red lo tiene (para pedir traspaso).
// Orden: una sección por clase de llanta (la del grupo del artículo en el ERP) y al final los accesorios y demás.
const GRUPOS = ['Auto-Camioneta', 'Camión', 'Agrícola', 'Industrial', 'Muevetierra', 'Motocicleta', 'Accesorios']
const POR_CLASE = { 'Auto y camioneta': 0, Camión: 1, Agrícola: 2, Industrial: 3, 'Industrial y OTR': 4, Motocicleta: 5 }
// Dentro de cada tipo: Michelin, BFGoodrich, Uniroyal y luego las demás marcas; después, más piezas primero
const MARCA_PRIMERO = { Michelin: 0, BFGoodrich: 1, Uniroyal: 2 }
const rangoMarca = (a) => MARCA_PRIMERO[a.marca] ?? 3
const grupoDe = (a) => (familia(a) > 0 ? 6 : POR_CLASE[a.clase] ?? (a.tipo === 'Camión' ? 1 : 0))
const POR_PAGINA = 30 // divisible entre 2 y 3 columnas

const rinDe = (a) => (a.llanta !== false && a.rin ? `R${+a.rin}` : null)
const nombreSuc = (c) => SUCURSALES_REALES.find((s) => s.clave === c)?.nombre || c
// DOT "SSAA" -> "AASS" para ordenar del más viejo al más nuevo (FEFO)
const dotOrden = (dot) => (dot ? dot.slice(2) + dot.slice(0, 2) : '9999')

export default function Inventario() {
  const [q, setQ] = useState('')
  const [clase, setClase] = useState('todas')
  const [pagina, setPagina] = useState(1)
  const [compras, setCompras] = useState(null) // promedio de ventas, pedidos y cobertura de toda la red (WMS/datos/compras.py)
  useEffect(() => { fetch(`${import.meta.env.BASE_URL}reales/compras.json`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null).then((d) => setCompras(d?.claves || null)) }, [])
  const irA = (p) => { setPagina(p); window.scrollTo({ top: 0 }) }

  const filas = useMemo(() => EXISTENCIAS.map((e) => {
    const a = ARTICULOS[e.clave] || { clave: e.clave, desc: e.clave }
    return { ...e, a, fam: grupoDe(a), ubicado: e.ubicaciones.reduce((s, u) => s + u.cant, 0) }
  }).sort((x, y) => x.fam - y.fam || rangoMarca(x.a) - rangoMarca(y.a) || y.erp - x.erp), [])
  const CLASES = [['todas', 'Todo', () => true], ...GRUPOS.map((t, g) => [`g${g}`, t, (a, f) => f === g])]

  const lista = useMemo(() => {
    const f = CLASES.find((c) => c[0] === clase)[2], t = q.trim().toLowerCase(), n = normMedida(q)
    return filas.filter(({ a, fam }) => f(a, fam) && (!t || [a.desc, a.clave, a.mspn, a.ean, a.marca, a.medida].some((x) => x && String(x).toLowerCase().includes(t)) || (n.length >= 5 && normMedida(a.medida || '').startsWith(n))))
  }, [filas, clase, q]) // eslint-disable-line react-hooks/exhaustive-deps

  const piezas = filas.reduce((s, x) => s + x.erp, 0), ubicadas = filas.reduce((s, x) => s + x.ubicado, 0)
  const medidas = new Set(filas.filter((x) => x.a.medida).map((x) => x.a.medida)).size
  const kpis = [['piezas', piezas], ['artículos', filas.length], ['medidas', medidas], ['sin acomodar', piezas - ubicadas, piezas - ubicadas > 0]]
  const desde = (pagina - 1) * POR_PAGINA, hoja = lista.slice(desde, desde + POR_PAGINA)

  return (
    <>
      {/* Encabezado fijo: título y búsqueda arriba; totales y filtros abajo */}
      <div className="sticky top-[52px] md:top-0 z-20 -mx-4 md:-mx-8 px-4 md:px-8 -mt-5 md:-mt-8 pt-3 md:pt-5 pb-3 mb-4 bg-noche border-b border-linea shadow-[0_8px_16px_-14px_rgba(15,30,61,.35)]">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 mb-3">
          <div>
            <h1 className="ancha font-extrabold text-2xl md:text-3xl leading-none">Inventario</h1>
            <p className="text-xs text-gris mt-1">{SUCURSAL.nombre}</p>
          </div>
          <label className="relative flex-1 min-w-[240px]">
            <Search size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gris" />
            <input value={q} onChange={(e) => { setQ(e.target.value); setPagina(1) }} placeholder="Medida (205 55 16), clave, MSPN, marca o descripción" aria-label="Buscar artículo"
              className="w-full h-12 pl-10 text-base pr-10 rounded-xl border border-linea bg-white focus:border-azul outline-none" />
            {q && <button onClick={() => { setQ(''); setPagina(1) }} className="absolute right-2 top-1/2 -translate-y-1/2 size-7 grid place-items-center rounded-md hover:bg-panel2" aria-label="Limpiar búsqueda"><X size={16} /></button>}
          </label>
        </div>
        <div className="flex flex-wrap items-stretch gap-x-4 gap-y-2">
          <dl className="flex items-center bg-white rounded-xl border border-linea divide-x divide-linea overflow-x-auto sin-barra max-w-full">
            {kpis.map(([t, v, alerta]) => (
              <div key={t} className="px-3 md:px-5 py-1 min-w-max">
                <dt className="text-[11px] md:text-xs text-gris leading-tight">{t[0].toUpperCase() + t.slice(1)}</dt>
                <dd className={`num font-extrabold text-xl md:text-2xl leading-tight ${alerta ? 'text-rojo' : 'text-azul'}`}>{v.toLocaleString('es-MX')}</dd>
              </div>
            ))}
          </dl>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 flex-1 min-w-[min(100%,520px)]" role="tablist">
            {CLASES.map(([k, t, f]) => {
              const n = filas.filter((x) => f(x.a, x.fam)).length, on = clase === k
              if (!n && k !== 'todas') return null
              return (
                <button key={k} role="tab" aria-selected={on} onClick={() => { setClase(k); setPagina(1) }}
                  className={`h-10 px-3 rounded-xl border text-sm font-semibold whitespace-nowrap inline-flex items-center justify-between gap-2 transition-colors ${on ? 'bg-azul text-white border-azul' : 'bg-white border-linea hover:border-azul/60'}`}>
                  {t}<span className={`num text-xs rounded-full px-1.5 py-0.5 ${on ? 'bg-white/20' : 'bg-panel2 text-gris'}`}>{n.toLocaleString('es-MX')}</span>
                </button>
              )
            })}
          </div>
        </div>
      </div>

      {/* Título = filtro elegido */}
      {lista.length > 0 && <h2 className="flex items-baseline gap-2 mb-3"><span className="ancha font-extrabold text-xl">{CLASES.find((c) => c[0] === clase)[1]}</span><span className="text-sm text-gris num">{lista.length.toLocaleString('es-MX')} artículos</span></h2>}
      <ul className="grid lg:grid-cols-2 2xl:grid-cols-3 gap-3 items-start">
            {hoja.map((x) => <Tarjeta key={x.clave} x={x} compras={compras?.[x.clave]} />)}
          </ul>
          <Paginador pagina={pagina} total={lista.length} porPagina={POR_PAGINA} onPagina={irA} />
          {!lista.length && <p className="text-center text-gris py-16 rounded-2xl border-2 border-dashed border-linea">{q ? `Ningún artículo coincide con "${q}". Prueba solo con los números de la medida, por ejemplo 2256017.` : 'No hay artículos en este grupo.'}</p>}
    </>
  )
}

function Tarjeta({ x, compras }) {
  const [abierta, setAbierta] = useState(false)
  const { a, erp, ubicado, ubicaciones } = x
  const red = Object.entries(x.red || {}).filter(([c]) => c !== SUCURSAL.clave).sort((p, q) => q[1] - p[1])
  const enRed = red.reduce((s, [, n]) => s + n, 0)
  const rin = rinDe(a)
  return (
    <li className={`bg-white rounded-2xl border-2 transition-colors ${abierta ? 'border-azul' : 'border-linea hover:border-azul/50'}`}>
      <button onClick={() => setAbierta(!abierta)} aria-expanded={abierta} className="w-full text-left p-3 md:p-4 flex gap-4 items-start">
        <Foto a={a} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            {rin && <span className="num text-xs font-extrabold rounded-md px-1.5 py-0.5 bg-tinta text-white">{rin}</span>}
            <span className="font-extrabold text-lg leading-tight">{a.medida || a.desc}</span>
          </div>
          {a.medida && <div className="text-sm text-gris truncate mt-0.5" title={a.desc}><span className="font-semibold text-tinta">{a.marca}</span> {a.desc}</div>}
          <div className="num text-xs text-gris mt-0.5">Clave {a.clave}{a.mspn ? `, MSPN ${a.mspn}` : ''}</div>
          <div className="mt-2.5">
            <div className="h-1.5 rounded-full bg-panel2 overflow-hidden"><div className="h-full bg-cuadre" style={{ width: `${Math.min(100, (ubicado / erp) * 100)}%` }} /></div>
            <div className="text-xs text-gris mt-1">{ubicado ? `${ubicado} de ${erp} acomodadas` : 'Aún sin acomodar en el plano'}{enRed > 0 && `, ${enRed.toLocaleString('es-MX')} más en ${red.length} ${red.length === 1 ? 'sucursal' : 'sucursales'}`}</div>
            {(x.zonaMuerta > 0 || x.embarque > 0 || x.danadas > 0) && (
              <div className="flex flex-wrap gap-1.5 mt-1.5 text-xs font-semibold">
                {x.zonaMuerta > 0 && <span className="px-2 py-0.5 rounded-md bg-etiqueta text-negro">{x.zonaMuerta} en zona muerta</span>}
                {x.embarque > 0 && <span className="px-2 py-0.5 rounded-md bg-azul/10 text-luz">{x.embarque} en embarque</span>}
                {x.danadas > 0 && <span className="px-2 py-0.5 rounded-md bg-rojo/10 text-rojo">{x.danadas} dañadas</span>}
              </div>
            )}
          </div>
        </div>
        <div className="text-right shrink-0">
          <div className="num font-extrabold text-3xl leading-none">{erp.toLocaleString('es-MX')}</div>
          <div className="text-xs text-gris mt-1">pzas</div>
          <ChevronDown size={18} className={`ml-auto mt-3 text-gris transition-transform ${abierta ? 'rotate-180' : ''}`} />
        </div>
      </button>

      {abierta && (
        <div className="border-t border-linea px-3 md:px-4 py-3 space-y-4">
          <section>
            <h4 className="text-sm font-bold mb-2 flex items-center gap-1.5"><MapPin size={15} />Dónde está</h4>
            {ubicaciones.length ? (
              <ul className="flex flex-wrap gap-2">
                {[...ubicaciones].sort((p, q) => dotOrden(p.dot).localeCompare(dotOrden(q.dot))).map((u) => (
                  <li key={u.ubic} className="flex items-center gap-2 border border-linea rounded-lg pl-1 pr-2.5 py-1"><Rack>{u.ubic}</Rack><Dot dot={u.dot} /><span className="num font-bold">{u.cant} pzas</span></li>
                ))}
              </ul>
            ) : <a href="#/bodega" className="inline-flex items-center gap-1.5 text-sm font-semibold text-luz underline"><Warehouse size={15} />Se acomoda al recibir con los Zebra; ver el área de trabajo</a>}
          </section>
          {compras && <Compras c={compras} />}
          <Historial clave={a.clave} />
          <section>
            <h4 className="text-sm font-bold mb-2">En otras sucursales</h4>
            {red.length ? <Red red={red} /> : <p className="text-sm text-gris">Ninguna otra sucursal tiene existencia.</p>}
          </section>
        </div>
      )}
    </li>
  )
}

// Lo que revisa compras para esta llanta, sumado de toda la red (mismas reglas que el reporte de revisión de compras)
function Compras({ c }) {
  const n = (v) => Math.round(v || 0).toLocaleString('es-MX')
  const tono = c.cobertura == null ? 'text-gris' : c.deseado && c.cobertura < c.deseado ? 'text-rojo' : c.deseado && c.cobertura > c.deseado * 1.5 ? 'text-exceso' : 'text-cuadre'
  const datos = [
    ['Promedio de ventas', n(c.promedio), 'pzas por mes'],
    ['Cobertura actual', c.cobertura == null ? 'Sin ventas' : c.cobertura.toLocaleString('es-MX'), c.cobertura == null ? '' : `meses${c.deseado ? `, deseado ${c.deseado.toLocaleString('es-MX')}` : ''}`, tono],
    ['Orden de embarque', n(c.embarque), 'pzas'],
    ['Back order', n(c.backorder), 'pzas'],
    ['Pedido futuro', n(c.futuro), 'pzas'],
  ]
  return (
    <section>
      <h4 className="text-sm font-bold mb-2 flex items-center gap-1.5"><ShoppingCart size={15} />Compras y abasto <span className="font-normal text-gris">toda la red</span></h4>
      <dl className="grid grid-cols-[repeat(auto-fill,minmax(118px,1fr))] gap-1.5">
        {datos.map(([t, v, sub, color]) => (
          <div key={t} className="rounded-lg border border-linea px-2.5 py-1.5">
            <dt className="text-[11px] font-semibold text-gris truncate">{t}</dt>
            <dd className={`num font-extrabold text-lg leading-tight ${color || ''}`}>{v}</dd>
            {sub && <dd className="text-[11px] text-gris leading-tight">{sub}</dd>}
          </div>
        ))}
      </dl>
    </section>
  )
}

// Cuadritos por sucursal, más intenso entre más piezas (como en Stock Nieto)
function Red({ red }) {
  const max = red[0][1]
  const tono = (n) => (n / max > 0.66 ? 'bg-azul text-white border-azul' : n / max > 0.33 ? 'bg-azul/25 border-azul/30' : 'bg-azul/8 border-azul/15')
  return (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(112px,1fr))] gap-1.5">
      {red.map(([c, n]) => (
        <li key={c} className={`rounded-lg border px-2 py-1.5 ${tono(n)}`} title={nombreSuc(c)}>
          <div className="text-[11px] font-semibold truncate opacity-90">{nombreSuc(c)}</div>
          <div className="num font-extrabold leading-tight">{n.toLocaleString('es-MX')}</div>
        </li>
      ))}
    </ul>
  )
}

// Quién movió esta llanta, cuándo y de dónde a dónde (kardex de wms-api)
const cuando = (f) => {
  const d = new Date(String(f).replace(' ', 'T')), min = Math.round((Date.now() - d) / 6e4)
  if (min < 1) return 'ahora'
  if (min < 60) return `hace ${min} min`
  const hora = d.toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit' })
  return new Date().toDateString() === d.toDateString() ? hora : `${d.toLocaleDateString('es-MX', { day: 'numeric', month: 'short' })}, ${hora}`
}
function Historial({ clave }) {
  const [movs, setMovs] = useState()
  useEffect(() => {
    fetch(`${import.meta.env.BASE_URL}api/historial/${SUCURSAL.clave}?clave=${encodeURIComponent(clave)}&limite=8`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null).then(setMovs)
  }, [clave])
  if (!movs?.length) return null
  return (
    <section>
      <h4 className="text-sm font-bold mb-2 flex items-center gap-1.5"><History size={15} />Quién la movió</h4>
      <ol className="text-sm divide-y divide-linea border border-linea rounded-lg">
        {movs.map((m, i) => (
          <li key={i} className="flex flex-wrap items-baseline gap-x-2 px-3 py-1.5">
            <span className="font-semibold">{m.texto}</span>
            <span className="num font-bold">{Math.abs(m.cantidad)}</span>
            <span className="text-gris">{[m.origenNombre, m.destinoNombre].filter(Boolean).join(' → ') || 'sale de la bodega'}{m.folio ? `, ${m.folio}` : ''}{m.motivo ? `, ${m.motivo}` : ''}</span>
            <span className="ml-auto text-xs text-gris">{m.usuario}, {cuando(m.creado)}</span>
          </li>
        ))}
      </ol>
    </section>
  )
}
