import { useEffect, useRef, useState } from 'react'
import { RelojCompacto } from '../reloj'
import { AlertTriangle, Clock, Inbox, Maximize2, PencilRuler, Ruler, Truck, X, Move3d, ArrowLeft, Search, Undo2, ChevronRight, ChevronDown, ChevronUp } from 'lucide-react'
import { resumen } from '../comun'
import { SUCURSAL, MODO_DATOS, ARTICULOS, EXISTENCIAS, ESCANEADO } from '../data'
import Vista3D from '../bodega/Vista3D'
import ConteosAlmacen from './Conteos'
import { useBodega, cobertura, guarda, contenido, contenidoZona, codigoRack, capacidadSeccion, capacidadZona, nombreLote, USOS_ZONA } from '../bodega/modelo'
import { nombreBU } from '../claves'

// Reloj en vivo: da la sensación de estar viendo la bodega en tiempo real, como en los demás tableros de la casa
// Conteo de llantas de la sucursal: total exacto del ERP y reparto por marca (se calcula una vez por carga)
const COLORES_MARCA = ['#27509b', '#e32323', '#f2a900', '#12875a', '#7b4fd6', '#9aa8ba']
const CONTEO = (() => {
  const marcas = {}
  let total = 0
  for (const { clave, erp } of EXISTENCIAS) {
    const a = ARTICULOS[clave]
    if (!a || (a.llanta === false) || (a.llanta === undefined && a.tipo === 'Otro')) continue
    const m = (marcas[a.marca || 'Sin marca'] ||= { marca: a.marca || 'Sin marca', pzas: 0, clases: {} })
    m.pzas += erp; m.clases[a.clase || a.tipo] = (m.clases[a.clase || a.tipo] || 0) + erp; total += erp
  }
  const lista = Object.values(marcas).sort((a, b) => b.pzas - a.pzas)
  const top = lista.slice(0, 5), resto = lista.slice(5).reduce((s2, m) => s2 + m.pzas, 0)
  return { total, lista, barra: resto ? [...top, { marca: 'Otras', pzas: resto }] : top }
})()
const pct = (n, t) => (t ? Math.round((n / t) * 1000) / 10 : 0)

function ConteoLlantas({ onVer }) {
  const { total, barra } = CONTEO
  if (!total) return null
  return (
    <button onClick={onVer} className="group w-full text-left rounded-2xl bg-panel border border-linea px-4 py-3 hover:border-azul/40 hover:shadow-md transition-shadow duration-150" aria-label="Ver llantas por marca">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-sm font-semibold text-gris">Llantas en existencia</span>
        <span className="text-xs font-semibold text-luz inline-flex items-center gap-0.5">Por marca<ChevronRight size={14} className="transition-transform duration-150 group-hover:translate-x-0.5" /></span>
      </div>
      <div className="num font-extrabold text-4xl leading-none mt-0.5">{total.toLocaleString('es-MX')}</div>
      <div className="flex h-2.5 rounded-full overflow-hidden mt-2.5 bg-panel2" role="img" aria-label="Reparto por marca">
        {barra.map((m, i) => <span key={m.marca} style={{ width: `${(m.pzas / total) * 100}%`, background: COLORES_MARCA[i] }} />)}
      </div>
      <ul className="flex flex-wrap gap-x-3 gap-y-1 mt-2 text-xs">
        {barra.map((m, i) => (
          <li key={m.marca} className="flex items-center gap-1.5"><span className="size-2 rounded-full" style={{ background: COLORES_MARCA[i] }} />
            <span className="font-semibold">{m.marca}</span><span className="num text-gris">{m.pzas.toLocaleString('es-MX')} ({pct(m.pzas, total)} %)</span></li>
        ))}
      </ul>
    </button>
  )
}

function DetalleMarcas({ onCerrar }) {
  const { total, lista } = CONTEO
  const clases = [...new Set(lista.flatMap((m) => Object.keys(m.clases)))].sort((a, b) => lista.reduce((s2, m) => s2 + (m.clases[b] || 0), 0) - lista.reduce((s2, m) => s2 + (m.clases[a] || 0), 0))
  useEffect(() => {
    const f = (e) => e.key === 'Escape' && onCerrar()
    addEventListener('keydown', f); document.body.style.overflow = 'hidden'
    return () => { removeEventListener('keydown', f); document.body.style.overflow = '' }
  }, [onCerrar])
  return (
    <div className="fixed inset-0 z-50 grid place-items-center p-3 md:p-6 bg-tinta/40 backdrop-blur-sm" onClick={onCerrar}>
      <div role="dialog" aria-modal="true" aria-label="Llantas por marca" onClick={(e) => e.stopPropagation()} className="w-full max-w-3xl max-h-[88vh] flex flex-col rounded-2xl bg-panel shadow-2xl">
        <div className="flex items-start justify-between gap-3 p-4 md:p-5 border-b border-linea">
          <div><h2 className="ancha font-bold text-xl">Llantas por marca</h2><p className="text-sm text-gris num">{SUCURSAL.clave} {SUCURSAL.nombre}: {total.toLocaleString('es-MX')} llantas en {lista.length} marcas</p></div>
          <button onClick={onCerrar} className="size-10 shrink-0 grid place-items-center rounded-lg hover:bg-panel2" aria-label="Cerrar"><X size={20} /></button>
        </div>
        <div className="flex-1 min-h-0 overflow-auto p-4 md:p-5">
          <table className="w-full text-sm">
            <thead className="text-xs text-gris sticky top-0 bg-panel">
              <tr><th className="text-left font-medium py-2">Marca</th>{clases.map((c) => <th key={c} className="text-right font-medium px-2">{c}</th>)}<th className="text-right font-medium px-2">Total</th><th className="text-right font-medium w-40">%</th></tr>
            </thead>
            <tbody className="divide-y divide-linea">
              {lista.map((m) => (
                <tr key={m.marca}>
                  <td className="py-2 font-semibold">{m.marca}</td>
                  {clases.map((c) => <td key={c} className="text-right num px-2 text-gris">{m.clases[c] ? m.clases[c].toLocaleString('es-MX') : ''}</td>)}
                  <td className="text-right num px-2 font-bold">{m.pzas.toLocaleString('es-MX')}</td>
                  <td className="pl-2"><div className="flex items-center gap-2 justify-end"><div className="w-20 h-1.5 rounded-full bg-panel2 overflow-hidden"><div className="h-full bg-azul" style={{ width: `${pct(m.pzas, total)}%` }} /></div><span className="num w-12 text-right">{pct(m.pzas, total)} %</span></div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}

// Encabezado: la bodega a la izquierda y el conteo de llantas a la derecha, alineados al centro y a la orilla del contenido
function Encabezado({ onVerMarcas }) {
  const fecha = new Date().toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
  return (
    <header className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,560px)] items-center gap-x-8 gap-y-4 mb-5">
      <div className="min-w-0">
        <div className="flex items-center gap-3 flex-wrap">
          <span className="rack text-2xl md:text-3xl">{SUCURSAL.clave}</span>
          <h1 className="ancha font-extrabold text-3xl md:text-5xl leading-none">{SUCURSAL.nombre}</h1>
        </div>
        <p className="flex flex-wrap items-center gap-x-3 text-lg md:text-xl font-semibold text-gris mt-2"><span className="first-letter:uppercase">{fecha}</span><RelojCompacto /></p>
      </div>
      <ConteoLlantas onVer={onVerMarcas} />
    </header>
  )
}

// Alertas del día a partir de los datos reales y del diseño del área de trabajo
function alertasReales(docs, bodega) {
  const hoy = new Date(); const lista = []
  // Lo que capturan las Zebra (docs/10): zona muerta sin acomodar y cotejos terminados con diferencias
  const zm = ESCANEADO?.zonaMuerta
  if (zm?.piezas > 0) {
    const horas = zm.desde ? Math.floor((hoy - new Date(zm.desde.replace(' ', 'T'))) / 36e5) : 0
    lista.push([Inbox, horas >= 24 ? 'text-rojo' : 'text-exceso', `${zm.piezas.toLocaleString('es-MX')} ${zm.piezas === 1 ? 'pieza espera' : 'piezas esperan'} en zona muerta`, horas >= 24 ? `Llevan ${Math.floor(horas / 24)} ${horas >= 48 ? 'días' : 'día'} sin acomodar` : 'Recibidas en la Zebra, falta acomodarlas en su lote', '#/inventario'])
  }
  const conDif = [...docs.entradas, ...docs.salidas].filter((d) => d.terminado?.resultado === 'con diferencias')
  if (conDif.length) lista.push([AlertTriangle, 'text-rojo', `${conDif.length} ${conDif.length === 1 ? 'cotejo terminó' : 'cotejos terminaron'} con diferencias`, conDif.slice(0, 3).map((d) => `${d.folio}${d.terminado.motivo ? ` (${d.terminado.motivo})` : ''}`).join(', '), `#/${docs.entradas.includes(conDif[0]) ? 'entradas' : 'salidas'}/${conDif[0].folio}`])
  const tarde = []
  for (const d of docs.entradas) {
    const f = /^Factura (\d{4}-\d{2}-\d{2})/.exec(d.llegada || '')
    if (d.estado !== 'Por recibir' || !f || f[1] < '2000') continue // el ERP guarda 0001-01-01 cuando no hay fecha de factura
    const dias = Math.floor((hoy - new Date(f[1] + 'T12:00')) / 864e5)
    if (dias >= 3) tarde.push({ d, dias })
  }
  // Varios pedidos atrasados van en una sola alerta para no llenar el tablero
  if (tarde.length === 1) lista.push([Clock, 'text-exceso', `${tarde[0].d.folio} lleva ${tarde[0].dias} días facturado sin llegar`, `${tarde[0].d.origen}, factura ${tarde[0].d.factura || ''}`, `#/entradas/${tarde[0].d.folio}`, { tipo: 'tarde', items: tarde }])
  else if (tarde.length > 1) {
    const max = Math.max(...tarde.map((x) => x.dias)), provs = [...new Set(tarde.map((x) => x.d.origen))]
    lista.push([Clock, 'text-exceso', `${tarde.length} pedidos facturados sin llegar, hasta ${max} días`, `${provs.slice(0, 2).join(', ')}${provs.length > 2 ? ` y ${provs.length - 2} más` : ''}: ${tarde.map((x) => x.d.folio).join(', ')}`, '#/entradas', { tipo: 'tarde', items: tarde }])
  }
  const transito = docs.entradas.filter((d) => d.tipo === 'Traspaso entrante' && d.estado === 'Por recibir').map((d) => ({ d, dias: Math.floor((hoy - new Date(d.enviado + 'T12:00')) / 864e5) })).filter((x) => x.dias >= 2)
  if (transito.length) {
    const max = Math.max(...transito.map((x) => x.dias)), pzas = transito.reduce((s2, x) => s2 + x.d.lineas.reduce((a, l) => a + l.virtual, 0), 0)
    const origenes = [...new Set(transito.map((x) => x.d.origen))]
    lista.push([Truck, 'text-exceso', `${transito.length} ${transito.length === 1 ? 'traspaso lleva' : 'traspasos llevan'} más de 2 días sin recibirse`, `${pzas.toLocaleString('es-MX')} piezas desde ${origenes.slice(0, 2).join(', ')}${origenes.length > 2 ? ` y ${origenes.length - 2} más` : ''}; el más viejo, ${max} días`, '#/entradas', { tipo: 'transito', items: transito.sort((a, b) => b.dias - a.dias) }])
  }
  if (!bodega.elementos.some(guarda)) {
    lista.push([PencilRuler, 'text-luz', `Diseña el área de trabajo de ${SUCURSAL.clave}`, 'Sin zonas el WMS no puede decir dónde acomodar cada llanta', '#/bodega'])
  } else {
    const cob = cobertura(bodega)
    for (const m of cob.filter((x) => x.zonas.length && x.capacidad < x.pzas).slice(0, 2)) {
      lista.push([AlertTriangle, 'text-rojo', `${m.medida}: hay ${m.pzas.toLocaleString('es-MX')} y solo caben ${m.capacidad.toLocaleString('es-MX')}`, `Zonas ${m.zonas.join(', ')}: amplía o agrega espacio`, '#/bodega', { tipo: 'espacio', m }])
    }
    const sin = cob.filter((x) => !x.zonas.length)
    if (sin.length) lista.push([Ruler, 'text-exceso', `${sin.length} medidas sin zona propia`, `${sin.reduce((s2, x) => s2 + x.pzas, 0).toLocaleString('es-MX')} piezas irían a desborde`, '#/bodega', { tipo: 'sinzona', items: sin }])
  }
  return lista
}
const ALERTAS_EJEMPLO = [
  [AlertTriangle, 'text-rojo', 'PED-48190 se cerró con 2 baterías faltantes', 'Pendiente de aprobar el ajuste', '#/entradas/PED-48190'],
  [Clock, 'text-exceso', 'TRA-10498 lleva 66 h en tránsito a QRO', 'Confirmar con la sucursal destino', '#/traspasos'],
  [AlertTriangle, 'text-exceso', '40 Uniroyal 195/65R15 con DOT 0523 (42 meses)', 'Candidatas a promoción', '#/inventario'],
]

// Severidad de cada alerta según su color: borde, fondo del ícono y texto
const SEVERIDAD = {
  'text-rojo': { borde: 'border-l-rojo', fondo: 'bg-rojo/10', txt: 'text-rojo' },
  'text-exceso': { borde: 'border-l-exceso', fondo: 'bg-exceso/10', txt: 'text-exceso' },
  'text-luz': { borde: 'border-l-azul', fondo: 'bg-azul/10', txt: 'text-luz' },
}
// Orden de los grupos de pendientes: primero lo que hay que hacer, después lo que el ERP ya dio por hecho
const ORDEN_ESTADOS = ['En cotejo', 'Surtiendo', 'Por recibir', 'Por surtir', 'Recibido en ERP', 'Enviado en ERP', 'Generado', 'Recibido parcial']
const TITULO_ESTADO = { 'Recibido en ERP': 'Recibidos sin contar', 'Enviado en ERP': 'Enviados sin escanear' }

export default function Tablero({ docs }) {
  const bodega = useBodega()
  const alertas = MODO_DATOS === 'reales' ? alertasReales(docs, bodega) : ALERTAS_EJEMPLO
  const [explorar, setExplorar] = useState(false)
  const [detalle, setDetalle] = useState(null)
  const [marcas, setMarcas] = useState(false)
  useEffect(() => {
    if (!explorar) return
    const f = (e) => e.key === 'Escape' && setExplorar(false)
    addEventListener('keydown', f); document.body.style.overflow = 'hidden'
    return () => { removeEventListener('keydown', f); document.body.style.overflow = '' }
  }, [explorar])


  return (
    <>
      <Encabezado onVerMarcas={() => setMarcas(true)} />
      {marcas && <DetalleMarcas onCerrar={() => setMarcas(false)} />}
      {explorar && <Explorador bodega={bodega} onCerrar={() => setExplorar(false)} />}
      {detalle && <DetalleAlerta d={detalle} bodega={bodega} onCerrar={() => setDetalle(null)} />}

      {/* La bodega en 3D, a todo lo ancho */}
      <section className="relative h-[440px] md:h-[560px] mb-6 rounded-2xl overflow-hidden border border-linea bg-[radial-gradient(ellipse_at_60%_40%,#ffffff,#e4ebf4_75%)]">
          {bodega.elementos.length ? <Vista3D bodega={bodega} modo="operar" etiquetas={false} /> : (
            <a href="#/bodega" className="absolute inset-0 grid place-items-center text-center p-6 bg-[linear-gradient(rgba(39,80,155,.07)_1px,transparent_1px),linear-gradient(90deg,rgba(39,80,155,.07)_1px,transparent_1px)] bg-[size:28px_28px] group">
              <span className="rounded-2xl border-2 border-dashed border-etiqueta/50 px-8 py-6 group-hover:border-etiqueta transition-colors duration-150">
                <PencilRuler className="mx-auto text-etiqueta mb-2" size={30} />
                <span className="block ancha font-bold text-xl">Diseña el área de trabajo</span>
                <span className="block text-sm text-gris mt-1">Aquí aparecerá tu bodega en 3D</span>
              </span>
            </a>
          )}
          <div className="absolute z-10 top-4 right-4 flex flex-wrap justify-end items-center gap-2">
            {bodega.elementos.length > 0 && <button onClick={() => setExplorar(true)} className="inline-flex items-center gap-2 rounded-lg h-10 px-3.5 text-sm font-bold bg-etiqueta text-negro shadow-lg"><Move3d size={17} />Explorar a fondo</button>}
            <a href="#/bodega" className="hidden md:inline-flex items-center gap-2 vidrio rounded-lg h-10 px-3.5 text-sm font-semibold"><Maximize2 size={16} />Área de trabajo</a>
          </div>
          <p className="absolute z-10 bottom-3 left-3 hidden md:block text-xs text-gris vidrio rounded-md px-2.5 py-1.5 pointer-events-none">Arrastra para moverte, clic derecho para girar, rueda para acercar. Pasa el puntero sobre un lote para ver qué tiene.</p>
      </section>

      <ConteosAlmacen>
        <section aria-label="Requiere atención" className="lg:h-[520px] flex flex-col rounded-2xl border border-linea bg-panel overflow-hidden">
          <div className="p-4 pb-3 border-b border-linea flex items-baseline justify-between">
            <h2 className="ancha font-bold text-xl">Requiere atención</h2>
            <span className="text-sm text-gris num">{alertas.length ? `${alertas.length} ${alertas.length === 1 ? 'pendiente' : 'pendientes'}` : ''}</span>
          </div>
          <ul className="flex-1 min-h-0 overflow-y-auto p-3 space-y-2.5">
            {alertas.length === 0 && <li className="rounded-xl border border-cuadre/30 bg-cuadre/5 text-cuadre font-semibold px-4 py-3">Todo en orden. Nada requiere atención ahorita.</li>}
            {alertas.map(([I, c, t, sub, h, det]) => {
              const v = SEVERIDAD[c] || SEVERIDAD['text-luz']
              const contenido = <>
                <span className={`size-9 shrink-0 grid place-items-center rounded-lg ${v.fondo}`}><I className={v.txt} size={19} /></span>
                <div className="min-w-0 flex-1"><div className="font-semibold leading-snug">{t}</div><div className="text-sm text-gris mt-0.5 line-clamp-2">{sub}</div></div>
                <span className="self-center inline-flex items-center gap-1 text-sm font-semibold text-luz shrink-0">Revisar<ChevronRight size={16} className="transition-transform duration-150 group-hover:translate-x-0.5" /></span>
              </>
              const clase = `group w-full text-left flex gap-3 rounded-xl bg-panel border border-linea border-l-4 ${v.borde} p-3.5 hover:shadow-md hover:border-azul/40 transition-shadow duration-150`
              return <li key={t}>{det ? <button onClick={() => setDetalle({ titulo: t, ...det })} className={clase}>{contenido}</button> : <a href={h} className={clase}>{contenido}</a>}</li>
            })}
          </ul>
        </section>

      </ConteosAlmacen>
    </>
  )
}


// Detalle de una alerta en una ventana: se ve todo sin salir del tablero
function DetalleAlerta({ d, bodega, onCerrar }) {
  const [q, setQ] = useState('')
  useEffect(() => {
    const f = (e) => e.key === 'Escape' && onCerrar()
    addEventListener('keydown', f); document.body.style.overflow = 'hidden'
    return () => { removeEventListener('keydown', f); document.body.style.overflow = '' }
  }, [onCerrar])
  const n = (v) => Number(v).toLocaleString('es-MX')
  let cuerpo, accion
  if (d.tipo === 'tarde') {
    cuerpo = (
      <ul className="space-y-3">
        {d.items.map(({ d: doc, dias }) => (
          <li key={doc.folio} className="rounded-xl border border-linea overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 bg-panel2/60">
              <div><span className="num font-bold text-lg">{doc.folio}</span> <span className="text-gris">{doc.origen}</span></div>
              <span className="text-sm font-semibold text-exceso">{dias} días desde la factura</span>
            </div>
            <div className="px-4 py-2 text-sm text-gris">Factura {doc.factura || 'sin folio'}, {doc.llegada.replace('Factura ', 'del ')}</div>
            <table className="w-full text-sm">
              <tbody className="divide-y divide-linea">
                {doc.lineas.map((l) => { const a = ARTICULOS[l.clave] || {}; return (
                  <tr key={l.clave}><td className="px-4 py-2 num font-semibold w-28">{a.medida || '—'}</td><td className="py-2 text-gris">{a.desc}</td><td className="px-4 py-2 num font-bold text-right">{n(l.virtual)} pzas</td></tr>
                ) })}
              </tbody>
            </table>
            <div className="px-4 py-3 border-t border-linea text-right"><a href={`#/entradas/${doc.folio}`} onClick={onCerrar} className="inline-flex items-center gap-1 h-9 px-3 rounded-lg bg-azul text-white text-sm font-semibold">Abrir pedido<ChevronRight size={16} /></a></div>
          </li>
        ))}
      </ul>
    )
  } else if (d.tipo === 'transito') {
    cuerpo = (
      <ul className="space-y-3">
        {d.items.map(({ d: doc, dias }) => (
          <li key={doc.folio} className="rounded-xl border border-linea overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 bg-panel2/60">
              <div><span className="num font-bold text-lg">{doc.folio}</span> <span className="text-gris">desde {doc.origen}</span></div>
              <span className="text-sm font-semibold text-exceso">{dias} días en camino</span>
            </div>
            <div className="px-4 py-2 text-sm text-gris">Enviado el {doc.enviado}{doc.folioOrigen ? `, folio de salida ${doc.folioOrigen}` : ''}</div>
            <table className="w-full text-sm">
              <tbody className="divide-y divide-linea">
                {doc.lineas.map((l) => { const a = ARTICULOS[l.clave] || {}; return (
                  <tr key={l.clave}><td className="px-4 py-2 num font-semibold w-28">{a.medida || '—'}</td><td className="py-2 text-gris">{a.desc}</td><td className="px-4 py-2 num font-bold text-right">{n(l.virtual)} pzas</td></tr>
                ) })}
              </tbody>
            </table>
            <div className="px-4 py-3 border-t border-linea text-right"><a href={`#/entradas/${doc.folio}`} onClick={onCerrar} className="inline-flex items-center gap-1 h-9 px-3 rounded-lg bg-azul text-white text-sm font-semibold">Recibir y cotejar<ChevronRight size={16} /></a></div>
          </li>
        ))}
      </ul>
    )
  } else if (d.tipo === 'espacio') {
    const m = d.m, zonas = bodega.elementos.filter((z) => m.zonas.includes(z.codigo)), faltan = m.pzas - m.capacidad
    const porSeccion = zonas.length ? capacidadSeccion(zonas[0], m.medida) : 0
    cuerpo = <>
      <div className="grid grid-cols-3 gap-2 text-center mb-4">
        {[[n(m.pzas), 'en existencia', 'text-tinta'], [n(m.capacidad), 'caben en sus zonas', 'text-luz'], [n(faltan), 'sin lugar', 'text-rojo']].map(([v, t, c]) => (
          <div key={t} className="rounded-xl bg-panel2/60 p-3"><div className={`num text-3xl font-extrabold ${c}`}>{v}</div><div className="text-xs text-gris">{t}</div></div>
        ))}
      </div>
      <h3 className="font-semibold mb-2">Zonas que guardan {m.medida}</h3>
      <table className="w-full text-sm mb-4">
        <thead className="text-gris text-xs"><tr><th className="text-left font-medium py-1">Zona</th><th className="text-right font-medium">Lotes</th><th className="text-right font-medium">Por lote</th><th className="text-right font-medium">Total</th></tr></thead>
        <tbody className="divide-y divide-linea">
          {zonas.map((z) => <tr key={z.id}><td className="py-2"><b className="num text-luz">{z.codigo}</b> {z.nombre}</td><td className="text-right num">{z.filas * z.cols * z.pisos}</td><td className="text-right num">{capacidadSeccion(z, m.medida)}</td><td className="text-right num font-bold">{n(capacidadZona(z, m.medida))}</td></tr>)}
        </tbody>
      </table>
      <p className="text-sm rounded-lg bg-exceso/10 border border-exceso/30 p-3">
        Para que quepan las {n(m.pzas)} piezas faltan <b>{n(faltan)}</b> lugares{porSeccion ? <>: unas <b>{n(Math.ceil(faltan / porSeccion))} lotes</b> más del mismo tamaño que los de la zona {zonas[0].codigo}</> : ''}. Se puede agrandar la zona, subirle un tapanco o asignarle esta medida a otra zona.
      </p>
    </>
    accion = <a href="#/bodega" onClick={onCerrar} className="inline-flex items-center gap-1 h-10 px-4 rounded-lg bg-azul text-white font-semibold">Ir al Área de trabajo<ChevronRight size={16} /></a>
  } else if (d.tipo === 'sinzona') {
    const filtro = q.trim().toUpperCase().replace(/\s/g, '')
    const items = d.items.filter((x) => !filtro || x.medida.replace(/\s/g, '').includes(filtro) || x.medida.replace(/\D/g, '').includes(filtro.replace(/\D/g, '') || '~'))
    cuerpo = <>
      <p className="text-sm text-gris mb-3">Estas medidas hay en existencia pero ninguna zona las tiene asignadas: al recibirlas irían a desborde. Asígnalas por medida, rin o familia a una zona en el Área de trabajo.</p>
      <label className="flex items-center gap-2 h-10 rounded-lg border border-linea bg-noche px-3 mb-3 focus-within:border-azul">
        <Search size={16} className="text-gris" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Busca una medida" className="flex-1 bg-transparent outline-none text-sm" aria-label="Buscar medida" />
      </label>
      <table className="w-full text-sm">
        <thead className="text-gris text-xs sticky top-0 bg-panel"><tr><th className="text-left font-medium py-1">Medida</th><th className="text-left font-medium">Rin</th><th className="text-right font-medium">Piezas</th></tr></thead>
        <tbody className="divide-y divide-linea">
          {items.map((x) => <tr key={x.medida}><td className="py-2 num font-semibold">{x.medida}</td><td className="num text-gris">{x.rin || '—'}</td><td className="text-right num font-bold">{n(x.pzas)}</td></tr>)}
        </tbody>
      </table>
    </>
    accion = <a href="#/bodega" onClick={onCerrar} className="inline-flex items-center gap-1 h-10 px-4 rounded-lg bg-azul text-white font-semibold">Asignar en el Área de trabajo<ChevronRight size={16} /></a>
  }
  return (
    <div className="fixed inset-0 z-50 grid place-items-center p-3 md:p-6 bg-tinta/40 backdrop-blur-sm" onClick={onCerrar}>
      <div role="dialog" aria-modal="true" aria-label={d.titulo} onClick={(e) => e.stopPropagation()} className="w-full max-w-2xl max-h-[88vh] flex flex-col rounded-2xl bg-panel shadow-2xl">
        <div className="flex items-start justify-between gap-3 p-4 md:p-5 border-b border-linea">
          <h2 className="ancha font-bold text-xl leading-tight">{d.titulo}</h2>
          <button onClick={onCerrar} className="size-10 shrink-0 grid place-items-center rounded-lg hover:bg-panel2" aria-label="Cerrar"><X size={20} /></button>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto p-4 md:p-5">{cuerpo}</div>
        {accion && <div className="p-4 border-t border-linea flex justify-end">{accion}</div>}
      </div>
    </div>
  )
}

// Explorador a pantalla completa. A la izquierda, cada sección (ubicación) con lo que tiene; al tocarla la cámara
// vuela hasta ella. Clic en cualquier zona del 3D abre su vista enfocada; en la vista enfocada, clic en una sección la fija.
function seccionesDe(bodega) {
  const grupos = []
  for (const e of bodega.elementos) {
    if (guarda(e)) {
      const items = []
      for (let p = 1; p <= e.pisos; p++) for (let s = 1; s <= e.filas * e.cols; s++) items.push({ ...contenidoZona(e, p, s), piso: p })
      grupos.push({ e, items })
    } else if (e.tipo === 'rack') {
      const items = []
      for (let nv = e.niveles; nv >= 1; nv--) for (let b = 1; b <= e.bahias; b++) items.push({ ...contenido(e, nv, b), piso: null })
      grupos.push({ e, items })
    }
  }
  return grupos
}
const tono = (pct) => (pct > 85 ? '#d92d20' : pct > 60 ? '#c27100' : '#12875a')

function Explorador({ bodega, onCerrar }) {
  const [foco, setFoco] = useState(null)
  const [piso, setPiso] = useState(null)
  const [seccion, setSeccion] = useState(null)
  const [q, setQ] = useState('')
  const [abierta, setAbierta] = useState(true)
  useEffect(() => { if (seccion) document.getElementById(`sec-${seccion}`)?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' }) }, [seccion])
  const grupos = seccionesDe(bodega)
  const z = foco && bodega.elementos.find((e) => e.id === foco)
  // Historial de vistas: antes de cada acercamiento se guarda dónde estaba la cámara para poder regresar
  const api = useRef(null)
  const [historial, setHistorial] = useState([])
  const [regreso, setRegreso] = useState(null)
  const ir = (cambio) => {
    const pose = api.current?.pose()
    if (pose) setHistorial((h) => [...h.slice(-19), { foco, piso, seccion, pose }])
    setRegreso(null); cambio()
  }
  const regresar = () => {
    const ult = historial[historial.length - 1]
    if (!ult) return
    setHistorial((h) => h.slice(0, -1))
    setFoco(ult.foco); setPiso(ult.piso); setSeccion(ult.seccion); setRegreso(ult.pose)
  }
  const enfocar = (id) => ir(() => { setFoco(id); setPiso(null); setSeccion(null) })
  const elegir = (e, it) => ir(() => { setFoco(e.id); setPiso(it.piso && e.pisos > 1 ? it.piso : null); setSeccion(it.cod) })
  const n = q.trim().toUpperCase().replace(/\s+/g, '')
  const filtra = (it) => !n || it.cod.includes(n) || (it.art && (it.art.medida.replace(/\s/g, '').includes(n) || it.art.desc.toUpperCase().replace(/\s+/g, '').includes(n) || it.art.medida.replace(/\D/g, '').includes(n.replace(/\D/g, '') || '~')))
  const visibles = grupos.filter((g) => !foco || g.e.id === foco).map((g) => ({ ...g, items: g.items.filter(filtra) })).filter((g) => g.items.length || !n)
  const alClic = (id, cod) => {
    const e = id && bodega.elementos.find((x) => x.id === id)
    if (!e || !(guarda(e) || e.tipo === 'rack')) return
    if (foco !== id) enfocar(id)
    else if (cod && cod !== seccion) ir(() => setSeccion(cod))
  }

  // Tarjeta de una sección (ubicación) en la barra inferior
  const Tarjeta = ({ e, it }) => {
    const pct = it.cap ? Math.round((it.cant / it.cap) * 100) : 0, activo = seccion === it.cod
    return (
      <button id={`sec-${it.cod}`} onClick={() => elegir(e, it)} className={`shrink-0 w-60 text-left rounded-xl border px-3 py-2 transition-colors duration-150 ${activo ? 'border-azul ring-2 ring-azul/25 bg-azul/5' : 'border-linea bg-white hover:border-azul/50'}`}>
        <div className="flex items-center justify-between gap-2">
          {(() => { const m = /-L(\d+)$/.exec(it.cod); return m ? <span className="text-sm"><b>Lote {+m[1]}</b> <span className="num text-xs text-gris">{it.cod.slice(SUCURSAL.clave.length + 1)}</span></span> : <span className="num font-bold text-sm">{it.cod.slice(SUCURSAL.clave.length + 1)}</span> })()}
          <span className="flex items-center gap-1.5">
            <span className="text-[11px] text-gris">{e.tipo === 'rack' ? '' : it.piso > 1 ? `Tapanco ${it.piso - 1}` : e.pisos > 1 ? 'Planta baja' : ''}</span>
            {it.art?.rin ? <span className="num text-[11px] font-extrabold rounded-full bg-azul text-white px-1.5">R{it.art.rin}</span> : null}
          </span>
        </div>
        {it.cant ? <>
          <div className="text-sm leading-snug truncate"><b className="num">{it.art.medida}</b> <span className="text-gris">{it.art.desc.replace(it.art.medida, '').trim()}</span></div>
          <div className="flex items-center gap-2 mt-1">
            <div className="flex-1 h-1.5 rounded-full bg-panel2 overflow-hidden"><div className="h-full" style={{ width: `${pct}%`, background: tono(pct) }} /></div>
            <span className="num text-xs"><b>{it.cant}</b><span className="text-gris">/{it.cap}</span></span>
            {it.dot && <span className="num text-[11px] text-gris">DOT {it.dot}</span>}
          </div>
        </> : <div className="text-sm text-gris mt-0.5">Vacía, cabe {it.cap.toLocaleString('es-MX')}</div>}
      </button>
    )
  }
  const nombreGrupo = (e) => (e.tipo === 'rack' ? codigoRack(e).slice(SUCURSAL.clave.length + 1) : e.codigo)
  const totales = (items) => [items.reduce((s2, it) => s2 + it.cant, 0), items.reduce((s2, it) => s2 + it.cap, 0)]
  const rueda = (ev) => { ev.currentTarget.scrollLeft += ev.deltaY } // la rueda del ratón desplaza la fila a los lados

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[radial-gradient(ellipse_at_50%_30%,#ffffff,#dfe7f1_80%)]" role="dialog" aria-label={`Bodega ${SUCURSAL.nombre} en 3D`}>
      <div className="relative flex-1 min-h-0">
        <Vista3D bodega={bodega} modo="operar" intro={false} etiquetas={!foco} foco={foco} piso={piso} seccion={seccion} onSel={alClic} regreso={regreso} api={api} controles minimapa teclado />
        {historial.length > 0 && (
          <button onClick={regresar} className="absolute z-10 left-3 md:left-4 top-[4.5rem] md:top-20 inline-flex items-center gap-2 h-11 pl-3 pr-4 rounded-xl bg-white shadow-lg border border-linea font-semibold hover:border-azul" aria-label="Regresar a la vista anterior">
            <Undo2 size={18} className="text-azul" />Regresar
          </button>
        )}
        <div className="absolute top-0 inset-x-0 p-3 md:p-4 flex flex-wrap items-start justify-between gap-2 pointer-events-none">
          {z ? (
            <div className="vidrio rounded-xl p-2 flex flex-wrap items-center gap-2 pointer-events-auto">
              <button onClick={() => enfocar(null)} className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-azul text-white text-sm font-semibold"><ArrowLeft size={16} />Vista general</button>
              <span className="ancha font-bold px-1">{z.tipo === 'rack' ? codigoRack(z) : `${z.codigo} ${z.nombre}`}</span>
              {seccion && <><span className="rack">{nombreLote(seccion)}</span>
                <button onClick={() => ir(() => setSeccion(null))} className="h-9 px-3 rounded-lg border border-linea bg-white text-sm font-semibold">Ver toda la zona</button></>}
              {z.pisos > 1 && (
                <div role="radiogroup" aria-label="Piso" className="inline-flex p-0.5 rounded-lg bg-panel2">
                  {[[null, 'Todos'], ...Array.from({ length: z.pisos }, (_, i) => [i + 1, i ? `Tapanco ${i}` : 'Planta baja'])].map(([v, t]) => (
                    <button key={t} role="radio" aria-checked={piso === v} onClick={() => { setPiso(v); setSeccion(null) }} className={`h-8 px-2.5 rounded-md text-xs font-semibold ${piso === v ? 'bg-etiqueta text-negro' : 'text-gris'}`}>{t}</button>
                  ))}
                </div>
              )}
            </div>
          ) : <p className="vidrio rounded-lg px-3 py-2 text-sm text-gris">Toca una zona para verla de cerca. Arrastra para moverte; clic derecho o dos dedos para girar; rueda para acercar.</p>}
          <div className="flex items-center gap-2 ml-auto">
          <button onClick={onCerrar} className="pointer-events-auto size-11 grid place-items-center rounded-xl bg-white shadow-lg border border-linea" aria-label="Cerrar exploración"><X /></button></div>
        </div>
      </div>
      {/* Barra inferior: buscador, zonas y secciones en fila; se puede ocultar para ver todo el lienzo */}
      <section aria-label="Lotes" className="shrink-0 bg-white/95 backdrop-blur border-t border-linea shadow-[0_-10px_30px_-20px_rgba(15,30,61,.4)]">
        <div className="flex items-center gap-2 px-3 md:px-4 py-2.5">
          <span className="hidden xl:flex items-center gap-2 shrink-0 pr-2"><span className="rack">{SUCURSAL.clave}</span><span className="ancha font-extrabold">{SUCURSAL.nombre}</span></span>
          <label className="flex items-center gap-2 h-10 w-44 sm:w-64 shrink-0 rounded-lg border border-linea bg-noche px-3 focus-within:border-azul">
            <Search size={16} className="text-gris shrink-0" />
            <input value={q} onChange={(ev) => { setQ(ev.target.value); setAbierta(true) }} placeholder="Medida, código o artículo" className="flex-1 min-w-0 bg-transparent outline-none text-sm" aria-label="Buscar lote" />
          </label>
          <div className="flex-1 min-w-0 flex gap-1.5 overflow-x-auto sin-barra" onWheel={rueda}>
            <button onClick={() => enfocar(null)} className={`shrink-0 h-10 px-3 rounded-lg text-sm font-semibold border ${!foco ? 'bg-azul text-white border-azul' : 'border-linea bg-white hover:border-azul/50'}`}>Todas</button>
            {grupos.map(({ e, items }) => {
              const [cant, cap] = totales(items), activo = foco === e.id
              return (
                <button key={e.id} onClick={() => enfocar(e.id)} className={`shrink-0 h-10 pl-2.5 pr-3 rounded-lg text-sm border flex items-center gap-2 ${activo ? 'bg-azul text-white border-azul' : 'border-linea bg-white hover:border-azul/50'}`}>
                  <span className="size-2.5 rounded-sm" style={{ background: e.tipo === 'rack' ? '#27509b' : USOS_ZONA[e.uso]?.color }} />
                  <b className="num">{nombreGrupo(e)}</b><span className="hidden sm:inline max-w-[9rem] truncate">{e.tipo === 'rack' ? 'Rack' : e.nombre}</span>
                  <span className={`num text-xs ${activo ? 'text-white/80' : 'text-gris'}`}>{cap ? Math.round((cant / cap) * 100) : 0}%</span>
                </button>
              )
            })}
          </div>
          <button onClick={() => setAbierta((v) => !v)} className="shrink-0 size-10 grid place-items-center rounded-lg border border-linea hover:bg-panel2" aria-label={abierta ? 'Ocultar lotes' : 'Mostrar lotes'} aria-expanded={abierta}>
            {abierta ? <ChevronDown size={18} /> : <ChevronUp size={18} />}
          </button>
        </div>
        {abierta && (
          <div className="flex gap-2 overflow-x-auto barra-fina px-3 md:px-4 pb-3" onWheel={rueda}>
            {visibles.map(({ e, items }) => {
              const [cant, cap] = totales(items)
              return [
                visibles.length > 1 && (
                  <button key={`g-${e.id}`} onClick={() => enfocar(e.id)} className="shrink-0 w-32 rounded-xl bg-panel2/70 border border-linea px-3 py-2 text-left hover:border-azul/50">
                    <b className="num text-luz">{nombreGrupo(e)}</b>
                    <div className="text-sm font-semibold leading-tight truncate">{e.tipo === 'rack' ? 'Rack' : e.nombre}</div>
                    <div className="num text-xs text-gris mt-1">{cant.toLocaleString('es-MX')} / {cap.toLocaleString('es-MX')}</div>
                  </button>
                ),
                ...items.map((it) => <Tarjeta key={it.cod} e={e} it={it} />),
              ]
            })}
            {!visibles.length && <p className="text-sm text-gris py-3">{n ? `Nada coincide con “${q}”.` : 'Esta bodega aún no tiene zonas ni racks.'}</p>}
          </div>
        )}
      </section>
    </div>
  )
}
