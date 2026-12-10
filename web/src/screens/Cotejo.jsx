import { useMemo, useState } from 'react'
import { Search, X, Layers, Warehouse } from 'lucide-react'
import { ARTICULOS, SUCURSAL } from '../data'
import { useBodega, sugerirUbicacion } from '../bodega/modelo'
import { Rack, Dot, ESTILO, estadoLinea, resumen, Regresar } from '../comun'
import { Icono, nombreLugar, porRin } from './Documentos'
import MapaRuta from '../bodega/MapaRuta'
import { coordenadas } from './Traspasos'
import { ubicarProveedor } from '../ciudades'
import { nombreBU } from '../claves'
import { Foto } from '../fotos'

// Detalle de una entrada o salida, de consulta. El conteo pieza por pieza se hace con los Zebra;
// aquí se ve qué trae, a dónde va cada partida y cómo va el cotejo.
const rinDe = (a) => (a?.llanta !== false && a?.rin ? `R${+a.rin}` : 'Otros')

export default function Cotejo({ tipo, doc }) {
  const entrada = tipo === 'entradas'
  const [q, setQ] = useState('')
  const r = resumen(doc)
  const bodega = useBodega()
  const rines = porRin(doc)

  // Partidas filtradas por clave, MSPN, código de barras, medida o descripción; agrupadas por rin
  const grupos = useMemo(() => {
    const t = q.trim().toLowerCase(), tn = t.replace(/[^0-9]/g, '')
    const ls = doc.lineas.filter((l) => {
      if (!t) return true
      const a = ARTICULOS[l.clave] || {}
      return [l.clave, a.mspn, a.ean, a.desc, a.medida, a.marca].some((x) => x && String(x).toLowerCase().includes(t)) || (tn.length >= 3 && String(a.medida || '').replace(/[^0-9]/g, '').includes(tn))
    })
    const m = new Map()
    for (const l of ls) { const k = rinDe(ARTICULOS[l.clave]); if (!m.has(k)) m.set(k, []); m.get(k).push(l) }
    return rines.map(([k]) => [k, m.get(k) || []]).filter(([, x]) => x.length)
  }, [doc, q]) // eslint-disable-line react-hooks/exhaustive-deps
  const nVisibles = grupos.reduce((s, [, x]) => s + x.length, 0)

  const datos = [
    doc.factura && ['Factura', doc.factura],
    [/^Factura/.test(doc.llegada) ? 'Facturado' : 'Fecha', doc.llegada.replace(/^Factura\s*/, '')],
    doc.folioOrigen && ['Salida en origen', doc.folioOrigen],
    ['Partidas', doc.lineas.length],
    ['Piezas', r.virtual.toLocaleString('es-MX')],
  ].filter(Boolean)

  return (
    <div>
      <Regresar porDefecto={`#/${tipo}`} texto={entrada ? 'Entradas' : 'Salidas'} className="mb-4" />

      {/* Encabezado: quién lo manda y los datos clave */}
      <header className="bg-white rounded-2xl border border-linea p-4 md:p-6 mb-4">
        <div className="flex items-start gap-4">
          <Icono d={doc} grande />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="ancha font-extrabold text-3xl md:text-4xl leading-none">{doc.folio}</h1>
            </div>
            <p className="text-lg font-semibold mt-1.5">{entrada ? '' : <span className="text-gris font-normal">Para </span>}{nombreLugar(doc.origen)}</p>
            <p className="text-sm text-gris">{doc.tipo}</p>
          </div>
        </div>
        <dl className="flex flex-wrap gap-x-8 gap-y-3 mt-5 pt-4 border-t border-linea">
          {datos.map(([t, v]) => <div key={t}><dt className="text-xs text-gris">{t}</dt><dd className="num font-bold text-lg leading-tight">{v}</dd></div>)}
          <div className="basis-full md:basis-auto md:ml-auto"><dt className="text-xs text-gris mb-1">Por rin</dt><dd className="flex flex-wrap gap-1.5">{rines.map(([k, n]) => <span key={k} className="inline-flex rounded-md overflow-hidden border border-linea text-xs font-bold num"><span className={`px-1.5 py-0.5 ${k === 'Otros' ? 'bg-panel2 text-gris' : 'bg-tinta text-white'}`}>{k}</span><span className="px-1.5 py-0.5">{n}</span></span>)}</dd></div>
        </dl>
      </header>

      {/* Pedido a proveedor: de dónde viene (dirección del proveedor en el ERP) y a dónde va */}
      {/roveedor/.test(doc.tipo) && <MapaPedido doc={doc} />}

      {/* Partidas */}
      <div className="flex flex-wrap items-end justify-between gap-3 mb-3">
        <h2 className="ancha font-extrabold text-xl">Partidas <span className="text-gris font-semibold text-base num">{q ? `${nVisibles} de ${doc.lineas.length}` : doc.lineas.length}</span></h2>
        <label className="relative w-full sm:w-80">
          <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-gris" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Clave, medida, MSPN o código" aria-label="Buscar partida"
            className="w-full h-11 pl-10 pr-9 rounded-xl border border-linea bg-white focus:border-azul outline-none" />
          {q && <button onClick={() => setQ('')} className="absolute right-2 top-1/2 -translate-y-1/2 size-7 grid place-items-center rounded-md hover:bg-panel2" aria-label="Limpiar búsqueda"><X size={16} /></button>}
        </label>
      </div>

      {grupos.map(([rin, ls]) => (
        <section key={rin} className="mb-5">
          {rines.length > 1 && <h3 className="flex items-center gap-2 mb-2"><span className={`num text-sm font-extrabold rounded-md px-2 py-0.5 ${rin === 'Otros' ? 'bg-panel2 text-gris' : 'bg-tinta text-white'}`}>{rin}</span><span className="text-sm text-gris num">{ls.length} partidas, {ls.reduce((s, l) => s + l.virtual, 0).toLocaleString('es-MX')} pzas</span></h3>}
          <ul className="bg-white rounded-2xl border border-linea divide-y divide-linea overflow-hidden">
            {ls.map((l) => {
              const a = ARTICULOS[l.clave] || { desc: l.clave, clave: l.clave }
              const e = ESTILO[estadoLinea(l)]
              const sug = !l.ubic && entrada ? sugerirUbicacion(bodega, a, doc.crossdock) : null
              return (
                <li key={l.clave} className="grid grid-cols-[auto_minmax(0,1fr)_auto] md:grid-cols-[auto_minmax(0,1.6fr)_minmax(0,1.2fr)_auto] gap-x-4 gap-y-2 items-center px-3 md:px-4 py-3">
                  <Foto a={a} tam="size-16 md:size-20" />
                  <div className="min-w-0">
                    <div className="font-bold leading-snug">{rinDe(a) !== 'Otros' && <span className="num text-xs font-extrabold rounded-md px-1.5 py-0.5 bg-tinta text-white mr-1.5 align-[2px]">{rinDe(a)}</span>}{a.medida || a.desc}{a.marca && <span className="font-semibold text-gris"> {a.marca}</span>}</div>
                    {a.medida && <div className="text-sm text-gris truncate" title={a.desc}>{a.desc}</div>}
                    <div className="num text-xs text-gris mt-0.5">Clave {a.clave}{a.mspn ? `, MSPN ${a.mspn}` : ''}</div>
                    {l.juego && <span className="inline-flex items-center gap-1 text-xs font-semibold text-luz mt-1"><Layers size={14} />Juego: mismo DOT</span>}
                  </div>
                  <div className={`text-right md:order-last ${l.fisico ? e.color : ''}`}>
                    <div className="num text-2xl font-extrabold leading-none">{l.fisico ? <>{l.fisico}<span className="text-gris text-lg font-semibold">/{l.virtual}</span></> : l.virtual}</div>
                    <div className="text-xs font-semibold text-gris">{l.fisico ? e.txt : 'pzas'}</div>
                  </div>
                  <div className="col-span-3 md:col-span-1 flex flex-wrap items-center gap-2 pl-20 md:pl-0">
                    <span className="text-xs text-gris">{entrada ? 'Acomodar en' : 'Tomar de'}</span>
                    {l.ubic || sug?.cod ? <Rack>{l.ubic || sug.cod}</Rack> : <a href="#/bodega" className="inline-flex items-center gap-1 text-xs font-semibold text-luz underline"><Warehouse size={13} />{sug?.motivo || 'Sin ubicación'}</a>}
                    {l.dot && <Dot dot={l.dot} />}
                    {sug?.cod && <span className="text-xs text-gris basis-full">{sug.motivo}</span>}
                  </div>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
      {!nVisibles && <p className="text-center text-gris py-12 rounded-2xl border-2 border-dashed border-linea">Ninguna partida coincide con "{q}".</p>}
    </div>
  )
}

function MapaPedido({ doc }) {
  const p = doc.proveedor, u = ubicarProveedor(p)
  const corto = nombreLugar(doc.origen).replace(/\s+(S\.?A\.?|Sa)\b.*$/i, '')
  const bodega = coordenadas(SUCURSAL.nombre), cross = doc.crossdock && coordenadas(nombreBU(doc.crossdock))
  const etapa = doc.estado === 'Por recibir' ? 'transito' : 'recibido'
  return (
    <section className="bg-white rounded-2xl border border-linea p-2 md:p-3 mb-4">
      {u && bodega
        ? <MapaRuta origen={{ lat: u.lat, lng: u.lng, nombre: corto }} escala={cross ? bodega : null} destino={cross || bodega} etapa={cross ? 'transito' : etapa} sinGps="Lo trae el proveedor en su propio transporte, sin GPS: el recorrido es una simulación" />
        : <p className="p-5 text-gris">No se puede ubicar al proveedor en el mapa: no tiene ciudad registrada{p?.ciudad && p.ciudad !== 'X' ? ` (dice "${p.ciudad}, ${p.estado}")` : ''}.</p>}
      {p && <p className="px-2 pt-2 text-sm text-gris">Dirección del proveedor: {[p.direccion, p.ciudad, p.estado].filter((x) => x && x !== 'X').join(', ') || 'sin dato'}{u ? `. En el mapa: ${u.lugar}.` : ''}{cross ? ` Cross-dock: pasa por ${SUCURSAL.nombre} y sigue a ${nombreBU(doc.crossdock)}.` : ''}</p>}
    </section>
  )
}
