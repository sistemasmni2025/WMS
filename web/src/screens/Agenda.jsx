import { useCallback, useEffect, useMemo, useState } from 'react'
import { AlertTriangle, ArrowDownToLine, ArrowLeftRight, ArrowUpFromLine, Ban, CalendarClock, CalendarPlus, Check, CheckCheck, ChevronDown, ChevronLeft, ChevronRight,
  ClipboardCheck, FileText, PackageCheck, PackageSearch, Pencil, Plus, ScanBarcode, Send, Truck, Wrench, X } from 'lucide-react'
import { ARTICULOS, ENTRADAS, SALIDAS, SUCURSAL, USUARIO } from '../data'
import { confirmar } from '../confirmar'
import { estadoVisible } from '../comun'
import { RelojCompacto } from '../reloj'
import { nombreLugar } from './Documentos'
import { filas as traspasos } from './Traspasos'
import { nombreBU } from '../claves'

// Agenda de trabajo como libreta: a la izquierda el mes, a la derecha la hoja del día seleccionado.
// Junta lo programado a mano con lo que ya pasó o está por pasar en pedidos y traspasos. Sin librerías de calendario: ligera.
const API = `${import.meta.env.BASE_URL}api`
const TIPOS = ['Embarque', 'Recepción', 'Salida', 'Traspaso', 'Conteo cíclico', 'Acomodo', 'Mantenimiento', 'Otro']
// Lo programado va en color sólido (es trabajo por hacer); lo del sistema en tono suave (es aviso)
const TIPO = {
  Embarque: { c: '#27509B', i: Truck }, Recepción: { c: '#12875A', i: ArrowDownToLine }, Salida: { c: '#1B3C7D', i: ArrowUpFromLine },
  Traspaso: { c: '#3B6CC4', i: ArrowLeftRight }, 'Conteo cíclico': { c: '#7B4FD6', i: ClipboardCheck }, Acomodo: { c: '#0E8F8A', i: PackageCheck },
  Mantenimiento: { c: '#5B6B82', i: Wrench }, Otro: { c: '#0F1E3D', i: CalendarClock },
  'Pedido facturado': { c: '#8A6500', bg: '#FFF4A8', i: FileText, varios: 'facturados' },
  'En camino': { c: '#9A4A00', bg: '#FFE6C2', i: Truck, varios: 'llegan' },
  Recibido: { c: '#11683F', bg: '#DDF3E6', i: CheckCheck, varios: 'recibidos' },
  Salió: { c: '#1E4488', bg: '#E2E9F6', i: Send, varios: 'salieron' },
  'Por surtir': { c: '#A33A0B', bg: '#FFE1CC', i: PackageSearch, varios: 'por surtir' },
  'Cotejo terminado': { c: '#0F1E3D', bg: '#FCE500', i: ScanBarcode, varios: 'cotejos terminados' }, Embarcado: { c: '#0F1E3D', bg: '#FCE500', i: Truck, varios: 'embarques cerrados' },
}
const tipo = (t) => TIPO[t] || TIPO.Otro
// Filtro de una sola opción: se ve solo lo elegido; tocarlo otra vez regresa a "Todo". Lo de las Zebra va con su pedido o traspaso.
const FILTROS = [
  ['todo', 'Todo', null, () => true],
  ['agenda', 'Programado', '#FCE500', (e) => e.origen === 'agenda'],
  ['pedidos', 'Pedidos', '#12875A', (e) => e.origen !== 'agenda' && /^PED/.test(e.folio || '')],
  ['traspasos', 'Traslados y Traspasos', '#27509B', (e) => e.origen !== 'agenda' && !/^PED/.test(e.folio || '')],
]
const PENDIENTE = ['Pedido facturado', 'En camino', 'Por surtir']
const aLocal = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16)
const dia = (d) => aLocal(d).slice(0, 10)
const masHora = (s) => aLocal(new Date(new Date(s).getTime() + 36e5))
const pzas = (n) => `${n.toLocaleString('es-MX')} pza${n === 1 ? '' : 's'}`
const textoFecha = (e) => {
  const op = e.todoDia ? { weekday: 'long', day: 'numeric', month: 'long' } : { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' }
  const i = new Date(e.todoDia ? e.inicio.slice(0, 10) + 'T12:00' : e.inicio)
  return i.toLocaleString('es-MX', op) + (e.fin && !e.todoDia ? ` a ${new Date(e.fin).toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit' })}` : '')
}
const cuando = (s) => {
  const d = new Date(s), hoy = dia(new Date()), man = dia(new Date(Date.now() + 864e5)), hora = d.toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit' })
  const min = Math.round((d - Date.now()) / 6e4)
  if (dia(d) === hoy) return min <= 0 ? 'Ahora' : min < 60 ? `En ${min} min` : `Hoy, ${hora}`
  if (dia(d) === man) return `Mañana, ${hora}`
  return d.toLocaleString('es-MX', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
}
const haceDias = (f) => Math.max(0, Math.round((new Date(dia(new Date()) + 'T12:00') - new Date(f + 'T12:00')) / 864e5))

// Lo que el ERP tiene pendiente y todavía no tiene cita: el formulario lo ofrece para llenarse solo
function pendientes(agendados) {
  const out = []
  for (const x of SALIDAS) if (/Generado|Por surtir|Surtiendo/.test(x.estado)) out.push({ folio: x.folio, tipo: 'Embarque', grupo: 'Para embarcar', lugar: nombreLugar(x.origen), texto: 'Sale a', fecha: String(x.llegada).slice(0, 10), x })
  for (const x of ENTRADAS) {
    if (x.estado !== 'Por recibir' && !/parcial/i.test(x.estado)) continue
    const prov = /roveedor/.test(x.tipo)
    out.push({ folio: x.folio, tipo: 'Recepción', grupo: 'Para recibir', lugar: prov ? x.origen : nombreLugar(x.origen), texto: prov ? 'Pedido de' : 'Llega de',
      fecha: (/(\d{4}-\d{2}-\d{2})/.exec(x.llegada || '') || [])[1] || String(x.enviado || '').slice(0, 10), x })
  }
  return out.filter((p) => !agendados.includes(p.folio))
    .map((p) => ({ ...p, piezas: p.x.lineas.reduce((t, l) => t + (l.virtual || 0), 0), titulo: `${p.tipo === 'Embarque' ? 'Embarque a' : 'Recibir de'} ${p.lugar.replace(/ S\.?A\.? de C\.?V\.?$/i, '')}` }))
    .sort((a, b) => (a.grupo === b.grupo ? a.fecha.localeCompare(b.fecha) : a.grupo === 'Para embarcar' ? -1 : 1))
}

// Renglón de la ficha: etiqueta en el margen y el campo sobre la línea
function Campo({ etiqueta, className = '', children }) {
  return (
    <label className={`ficha-renglon ${className}`}>
      <span className="ficha-etiqueta">{etiqueta}</span>
      <span className="renglon-texto">{children}</span>
    </label>
  )
}

// Ficha para programar o editar: una hoja arrancada de la libreta
function Formulario({ base, pend, onGuardar, onCerrar }) {
  const [f, setF] = useState(base)
  const [error, setError] = useState(null)
  const [guardando, setGuardando] = useState(false)
  const set = (k) => (ev) => setF((x) => ({ ...x, [k]: ev.target.value }))
  const folios = useMemo(() => [...ENTRADAS, ...SALIDAS].map((d) => d.folio), [])
  useEffect(() => { const k = (e) => e.key === 'Escape' && onCerrar(); addEventListener('keydown', k); return () => removeEventListener('keydown', k) }, [onCerrar])
  // shortcut: el fin cae el mismo día que el inicio; si se ocupan citas de varios días, agregar fecha de fin
  const fecha = f.inicio.slice(0, 10), hIni = f.inicio.slice(11, 16) || '09:00', hFin = (f.fin || '').slice(11, 16)
  const ponFecha = (v) => v && setF((x) => ({ ...x, inicio: `${v}T${hIni}`, fin: hFin ? `${v}T${hFin}` : '' }))
  const ponIni = (v) => v && setF((x) => ({ ...x, inicio: `${fecha}T${v}`, fin: !hFin || hFin <= v ? masHora(`${fecha}T${v}`) : x.fin }))
  const ponFin = (v) => setF((x) => ({ ...x, fin: v ? `${fecha}T${v}` : '' }))
  const guardar = async (ev) => {
    ev.preventDefault()
    setGuardando(true)
    const cuerpo = { ...f, inicio: f.todoDia ? fecha : `${fecha}T${hIni}`, fin: f.todoDia || !hFin ? null : `${fecha}T${hFin}`, por: USUARIO.nombre }
    const r = await fetch(f.id ? `${API}/agenda/evento/${f.id}` : `${API}/agenda/${SUCURSAL.clave}`, { method: f.id ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) }).catch(() => null)
    setGuardando(false)
    if (r?.ok) onGuardar()
    else setError((await r?.json().catch(() => null))?.error || 'Sin conexión; intenta de nuevo')
  }
  const m = tipo(f.tipo), I = m.i, d = new Date(fecha + 'T12:00')
  const horas = (<>
    <input required type="time" value={hIni} onChange={(ev) => ponIni(ev.target.value)} className="ficha-input corto num" aria-label="Hora de inicio" />
    <span className="text-gris text-sm">a</span>
    <input type="time" value={hFin} onChange={(ev) => ponFin(ev.target.value)} className="ficha-input corto num" aria-label="Hora de fin" />
  </>)
  return (
    <div className="fixed inset-0 z-50 bg-tinta/45 overflow-y-auto p-3 sm:p-6 grid place-items-center" onMouseDown={(e) => e.target === e.currentTarget && onCerrar()}>
      <form onSubmit={guardar} role="dialog" aria-modal="true" aria-label={f.id ? 'Editar cita' : 'Nueva cita'} className="ficha w-full max-w-[740px] ficha-entra">
        <span className="ficha-marca" style={{ background: m.c }} aria-hidden="true"><I size={18} /></span>
        <div className="ficha-hoja">
          <div className="ficha-perforado" aria-hidden="true" />
          <div className="flex items-start gap-4 px-5 sm:px-6 pt-3">
            <div className="ancha num font-black text-tinta leading-[.8] text-[64px] tracking-tight">{d.getDate()}</div>
            <div className="pt-1 min-w-0 flex-1">
              <h2 className="ancha font-extrabold text-2xl leading-none">{f.id ? 'Editar cita' : 'Nueva cita'}</h2>
              <p className="text-gris font-semibold mt-1 first-letter:uppercase">{d.toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
              <p className="text-xs text-gris mt-0.5 truncate">{SUCURSAL.nombre}{f.folio ? ` · ${f.folio}` : ''}</p>
            </div>
            <button type="button" onClick={onCerrar} className="boton-hoja shrink-0" aria-label="Cerrar"><X size={18} /></button>
          </div>

          <div className="px-5 sm:px-6 pt-3 space-y-3">
            {!f.id && pend.length > 0 && <label className="block">
              <span className="text-xs font-bold text-gris">Pendiente por atender (opcional)</span>
              <select value={pend.some((p) => p.folio === f.folio) ? f.folio : ''} className="ficha-select mt-1"
                onChange={(ev) => { const p = pend.find((x) => x.folio === ev.target.value); setF((x) => (p ? { ...x, folio: p.folio, tipo: p.tipo, titulo: p.titulo } : { ...x, folio: '' })) }}>
                <option value="">Ninguno, lo escribo yo</option>
                {['Para embarcar', 'Para recibir'].map((g) => pend.some((p) => p.grupo === g) && (
                  <optgroup key={g} label={g}>{pend.filter((p) => p.grupo === g).map((p) => <option key={p.folio} value={p.folio}>{p.folio} · {p.texto} {p.lugar} · {pzas(p.piezas)}</option>)}</optgroup>))}
              </select>
            </label>}
            <fieldset>
              <legend className="text-xs font-bold text-gris mb-1.5">Qué</legend>
              <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5">
                {TIPOS.map((t) => { const T = tipo(t), Ic = T.i, on = f.tipo === t
                  return <button type="button" key={t} aria-pressed={on} onClick={() => setF((x) => ({ ...x, tipo: t }))}
                    className={`ficha-tipo ${on ? 'activa' : ''}`} style={on ? { background: T.c, borderColor: T.c } : undefined}>
                    <Ic size={18} style={on ? undefined : { color: T.c }} />{t}</button> })}
              </div>
            </fieldset>
          </div>

          <div className="renglones ficha-renglones mt-3 mx-1 sm:mx-2">
            <Campo etiqueta="Título"><input required value={f.titulo} onChange={set('titulo')} placeholder="Ej. Cita de embarque a Querétaro" className="ficha-input font-semibold" /></Campo>
            <Campo etiqueta="Cuándo">
              <input required type="date" value={fecha} onChange={(ev) => ponFecha(ev.target.value)} className="ficha-input corto num" aria-label="Fecha" />
              {!f.todoDia && <span className="hidden sm:contents">{horas}</span>}
              <button type="button" aria-pressed={f.todoDia} onClick={() => setF((x) => ({ ...x, todoDia: !x.todoDia }))} className={`ficha-chip ml-auto ${f.todoDia ? 'activa' : ''}`}>
                {f.todoDia && <Check size={14} />}Todo el día</button>
            </Campo>
            {!f.todoDia && <div className="sm:hidden"><Campo etiqueta="Hora">{horas}</Campo></div>}
            <Campo etiqueta="Folio">
              <input list="agenda-folios" value={f.folio || ''} onChange={set('folio')} placeholder="Opcional" className="ficha-input num" />
              <datalist id="agenda-folios">{folios.map((x) => <option key={x} value={x} />)}</datalist>
              <span className="ficha-etiqueta-linea">Quién</span>
              <input value={f.responsable || ''} onChange={set('responsable')} placeholder="Quién lo atiende" className="ficha-input" aria-label="Responsable" />
            </Campo>
            <Campo etiqueta="Notas"><input value={f.notas || ''} onChange={set('notas')} placeholder="Andén, transportista, placas…" className="ficha-input" /></Campo>
          </div>

          {error && <p role="alert" className="mx-6 mt-3 rounded-xl bg-rojo/10 text-rojo px-3 py-2 text-sm font-semibold">{error}</p>}
          <div className="flex justify-end gap-2 px-5 sm:px-6 pb-5 pt-4">
            <button type="button" onClick={onCerrar} className="h-12 px-5 rounded-xl border border-linea bg-white font-semibold hover:border-azul/50">Cancelar</button>
            <button disabled={guardando} className="h-12 px-6 rounded-xl bg-etiqueta text-negro font-bold inline-flex items-center gap-2 shadow-[0_2px_0_#C9B400] hover:brightness-95 active:translate-y-px disabled:opacity-60 transition-[filter,transform] duration-150">
              <CalendarPlus size={19} />{guardando ? 'Guardando…' : f.id ? 'Guardar cambios' : 'Programar'}</button>
          </div>
        </div>
      </form>
    </div>
  )
}

// Renglón de datos con la etiqueta en el margen (detalle)
function Dato({ k, children }) {
  return <div className="renglon"><span className="renglon-margen dato-etiqueta">{k}</span><span className="renglon-texto font-semibold">{children}</span></div>
}

// Documento detrás de un folio: de dónde viene o a dónde va y qué llantas trae (se ve aquí mismo, sin salir de la agenda)
function Documento({ folio }) {
  const doc = [...ENTRADAS, ...SALIDAS].find((d) => d.folio === folio)
  if (!doc) return null
  const sale = SALIDAS.includes(doc), prov = /roveedor/.test(doc.tipo)
  const total = doc.lineas.reduce((s, l) => s + (l.virtual || 0), 0)
  return (
    <>
      <div className="renglones detalle-renglones">
        <Dato k={prov ? 'Proveedor' : sale ? 'Va a' : 'Viene de'}><span className="truncate">{prov ? doc.origen : nombreLugar(doc.origen)}</span></Dato>
        {prov && doc.proveedor?.ciudad && <Dato k="Ciudad"><span className="truncate">{[doc.proveedor.ciudad, doc.proveedor.estado].filter(Boolean).join(', ')}</span></Dato>}
        {doc.factura && <Dato k="Factura"><span className="num">{doc.factura}</span></Dato>}
        {doc.crossdock && <Dato k="De paso a">{nombreBU(doc.crossdock)}</Dato>}
        <Dato k="Estado">{estadoVisible(doc.estado)}</Dato>
      </div>
      <div className="flex items-baseline justify-between mt-6 mb-1">
        <h3 className="ancha font-extrabold text-lg">Qué {sale ? 'lleva' : 'trae'}</h3>
        <span className="text-sm text-gris num">{doc.lineas.length} artículo{doc.lineas.length === 1 ? '' : 's'} · {pzas(total)}</span>
      </div>
      <div className="renglones detalle-llantas">
        {doc.lineas.map((l, i) => { const a = ARTICULOS[l.clave] || {}
          return (
            <div key={l.clave + i} className="renglon">
              <span className="renglon-margen"><b className="ancha num text-xl text-tinta">{l.virtual}</b></span>
              <span className="renglon-texto flex-col !items-start justify-center !gap-0">
                <span className="text-sm font-semibold leading-tight truncate max-w-full">{a.desc || l.clave}</span>
                <span className="text-xs text-gris truncate max-w-full">{[a.medida, a.marca, l.clave].filter(Boolean).join(' · ')}</span>
              </span>
            </div>
          ) })}
      </div>
    </>
  )
}

const sinPiezas = (t) => t.replace(/ \(\d+ pzas\)$/, '')
// En las listas: quién (proveedor o sucursal) en vez de repetir el folio
const quien = (e) => { const d = e.origen !== 'agenda' && [...ENTRADAS, ...SALIDAS].find((x) => x.folio === e.folio); return d ? (/roveedor/.test(d.tipo) ? d.origen : nombreLugar(d.origen)) : sinPiezas(e.titulo) }

// Lo que ya va tarde: traspasos en camino de más (mismo criterio que Traspasos), traspasos sin surtir y pedidos facturados sin recibir
const DIAS_PEDIDO = 5
function retrasos() {
  const out = []
  for (const x of traspasos()) {
    const fecha = String(x.d.llegada || '').slice(-10), base = { folio: x.d.folio, dias: x.dias, piezas: x.piezas, inicio: fecha }
    if (x.retraso) out.push({ ...base, tipo: x.sale ? 'Salió' : 'En camino', texto: `${x.sale ? 'Sale a' : 'Llega de'} ${x.lugar}`, motivo: `${x.dias} días en camino` })
    else if (x.estado === 'Por surtir' && x.dias >= 2) out.push({ ...base, tipo: 'Por surtir', texto: `Sale a ${x.lugar}`, motivo: `${x.dias} días sin surtir` })
  }
  for (const x of ENTRADAS) {
    const fac = /^Factura (\d{4}-\d{2}-\d{2})/.exec(x.llegada || '')?.[1]
    if (!/roveedor/.test(x.tipo) || x.estado !== 'Por recibir' || !fac) continue
    const d = haceDias(fac)
    if (d >= DIAS_PEDIDO) out.push({ folio: x.folio, dias: d, piezas: x.lineas.reduce((t, l) => t + (l.virtual || 0), 0), inicio: fac, tipo: 'Pedido facturado', texto: `Pedido de ${x.origen}`, motivo: `facturado hace ${d} días, sin recibir` })
  }
  return out.sort((a, b) => b.dias - a.dias).map((r) => ({ ...r, id: `r-${r.folio}`, origen: 'erp', todoDia: true, titulo: `${r.texto}: ${r.folio}` }))
}

// Cita programada cuya fecha ya pasó y nadie marcó como hecha ni cancelada
const vencida = (e) => e.origen === 'agenda' && e.estado === 'programado'
  && (e.todoDia ? (e.fin || e.inicio).slice(0, 10) < dia(new Date()) : (e.fin || e.inicio) < aLocal(new Date()))

// Detalle de una cita o de un folio: hoja de la libreta en un panel a la derecha (sin salir de la agenda)
function Detalle({ e, agendados, onCerrar, onEditar, onAgendar, onCambio }) {
  useEffect(() => { const k = (ev) => ev.key === 'Escape' && onCerrar(); addEventListener('keydown', k); return () => removeEventListener('keydown', k) }, [onCerrar])
  const estado = async (nuevo) => {
    if (nuevo === 'cancelado' && !(await confirmar({ etiqueta: 'Agenda', titulo: `Cancelar "${e.titulo}"`, mensaje: 'Deja de verse en la agenda. Queda guardado como cancelado.', aceptar: 'Cancelar evento', cancelar: 'No', icono: Ban, peligro: true }))) return
    const r = await fetch(`${API}/agenda/evento/${e.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ estado: nuevo }) }).catch(() => null)
    if (r?.ok) onCambio()
  }
  const m = tipo(e.tipo), I = m.i, agendado = agendados.includes(e.folio), d = new Date(e.inicio.slice(0, 10) + 'T12:00'), atrasada = vencida(e)
  return (
    <div className="fixed inset-0 z-40 bg-tinta/30" onMouseDown={(ev) => ev.target === ev.currentTarget && onCerrar()}>
      <aside role="dialog" aria-modal="true" aria-label="Detalle" className="ficha ficha-lateral panel-entra">
        <span className="ficha-marca" style={{ background: m.c }} aria-hidden="true"><I size={18} /></span>
        <div className="ficha-hoja h-full flex flex-col">
          <div className="ficha-perforado shrink-0" aria-hidden="true" />
          <div className="flex items-start gap-4 px-5 pt-3 shrink-0">
            <div className="ancha num font-black text-tinta leading-[.8] text-[64px] tracking-tight">{d.getDate()}</div>
            <div className="pt-1 min-w-0 flex-1">
              <div className="inline-flex items-center gap-1.5 text-sm font-bold px-2 py-0.5 rounded-md" style={e.origen === 'agenda' ? { background: m.c, color: '#fff' } : { background: m.bg, color: m.c }}>
                {e.tipo}{e.estado === 'hecho' ? ' · hecho' : ''}</div>
              <p className="text-gris font-semibold mt-1 first-letter:uppercase text-sm">{textoFecha(e)}</p>
            </div>
            <button onClick={onCerrar} className="boton-hoja shrink-0" aria-label="Cerrar"><X size={18} /></button>
          </div>
          <div className="flex-1 overflow-y-auto px-5 pb-6 pt-4">
            <h2 className="ancha font-extrabold text-2xl leading-tight">{sinPiezas(e.titulo)}</h2>
            {e.motivo && <div className="mt-3 rounded-xl bg-rojo/10 text-rojo px-3 py-2 text-sm font-semibold flex items-center gap-2"><AlertTriangle size={16} className="shrink-0" />Con retraso: {e.motivo}</div>}
            {atrasada && <div className="mt-3 rounded-xl bg-etiqueta/30 text-tinta px-3 py-2 text-sm font-semibold flex items-center gap-2"><CalendarClock size={16} className="shrink-0" />Ya pasó la fecha y sigue pendiente: márcala como hecha o reprográmala.</div>}
            <div className="flex flex-wrap gap-2 mt-4">
              {PENDIENTE.includes(e.tipo) && (agendado
                ? <span className="text-sm font-semibold text-cuadre inline-flex items-center gap-1.5"><Check size={16} />Ya tiene cita en la agenda</span>
                : <button onClick={() => onAgendar(e)} className="h-11 px-4 rounded-xl bg-etiqueta text-negro font-bold inline-flex items-center gap-2 shadow-[0_2px_0_#C9B400]"><CalendarPlus size={18} />Agendar cita</button>)}
              {e.origen === 'agenda' && e.estado === 'programado' && <>
                <button onClick={() => estado('hecho')} className="h-11 px-4 rounded-xl bg-cuadre text-white font-bold inline-flex items-center gap-2"><Check size={16} />Hecho</button>
                <button onClick={() => onEditar(e)} className="h-11 px-4 rounded-xl border border-linea bg-white font-semibold inline-flex items-center gap-2"><Pencil size={16} />{atrasada ? 'Reprogramar' : 'Editar'}</button>
                <button onClick={() => estado('cancelado')} className="h-11 px-4 rounded-xl text-rojo font-semibold inline-flex items-center gap-2 hover:bg-rojo/10"><Ban size={16} />Cancelar</button>
              </>}
            </div>
            {(e.responsable || e.notas) && <div className="renglones detalle-renglones mt-5">
              {e.responsable && <Dato k="Quién">{e.responsable}</Dato>}
              {e.notas && <Dato k="Notas"><span className="truncate font-normal">{e.notas}</span></Dato>}
            </div>}
            {e.folio && <div className="mt-5"><Documento folio={e.folio} /></div>}
            {(e.origen === 'agenda' || e.origen === 'wms') && <p className="text-xs text-gris mt-4">{e.origen === 'agenda' ? `Programado${e.creadoPor ? ` por ${e.creadoPor}` : ''}` : 'Registrado por las Zebra'}</p>}
          </div>
        </div>
      </aside>
    </div>
  )
}

// Nota amarilla: lo que se programó, ya pasó y nadie le dio seguimiento
function NotaPendientes({ lista, onVer, onHecho, onReprogramar }) {
  const [todos, setTodos] = useState(false)
  if (!lista.length) return null
  return (
    <div className="nota-pendientes mt-8">
      <div className="flex items-center gap-2 mb-1.5">
        <CalendarClock size={18} className="text-tinta" />
        <h3 className="ancha font-extrabold text-lg flex-1">Pendientes de seguimiento</h3>
        <span className="num text-sm font-bold rounded-full px-2 bg-tinta text-white">{lista.length}</span>
      </div>
      <p className="text-xs text-tinta/70 mb-1">Se programaron, ya pasó la fecha y no se marcaron como hechas.</p>
      <ul>
        {lista.slice(0, todos ? undefined : 4).map((e) => { const m = tipo(e.tipo), I = m.i, n = haceDias(e.inicio.slice(0, 10))
          return (
            <li key={e.id} className="flex items-center gap-1">
              <button onClick={() => onVer(e)} className="min-w-0 flex-1 text-left py-1.5 flex items-center gap-2.5 rounded-lg hover:bg-white/50 transition-colors duration-150">
                <I size={16} className="shrink-0" style={{ color: m.c }} />
                <span className="min-w-0 flex-1"><span className="block text-sm font-semibold truncate">{e.titulo}</span>
                  <span className="block text-xs text-tinta/60 truncate first-letter:uppercase">{new Date(e.inicio.slice(0, 10) + 'T12:00').toLocaleDateString('es-MX', { weekday: 'short', day: 'numeric', month: 'short' })}{!e.todoDia ? `, ${hora(e)}` : ''} · {n === 1 ? 'ayer' : n === 0 ? 'hoy' : `hace ${n} días`}</span></span>
              </button>
              <button onClick={() => onHecho(e)} className="size-9 shrink-0 grid place-items-center rounded-lg text-cuadre hover:bg-white/60" aria-label={`Marcar "${e.titulo}" como hecha`} title="Hecho"><Check size={18} /></button>
              <button onClick={() => onReprogramar(e)} className="size-9 shrink-0 grid place-items-center rounded-lg text-azul hover:bg-white/60" aria-label={`Reprogramar "${e.titulo}"`} title="Reprogramar"><CalendarPlus size={17} /></button>
            </li>
          ) })}
      </ul>
      {lista.length > 4 && <button onClick={() => setTodos((x) => !x)} className="mt-1 text-sm font-bold text-tinta underline underline-offset-2">{todos ? 'Ver menos' : `Ver los ${lista.length}`}</button>}
    </div>
  )
}

// La libreta: lo de cada día se junta por tipo ("7 salieron"); lo programado va suelto y con hora
const ORDEN = ['Por surtir', 'En camino', 'Pedido facturado', 'Salió', 'Recibido', 'Embarcado', 'Cotejo terminado']
const SEMANA = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']
function delDia(lista = []) {
  const citas = lista.filter((e) => e.origen === 'agenda').sort((a, b) => a.inicio.localeCompare(b.inicio))
  const m = new Map()
  for (const e of lista) if (e.origen !== 'agenda') { if (!m.has(e.tipo)) m.set(e.tipo, []); m.get(e.tipo).push(e) }
  const grupos = [...m].map(([t, items]) => ({ tipo: t, items, piezas: items.reduce((s, x) => s + (x.piezas || 0), 0) }))
    .sort((a, b) => ORDEN.indexOf(a.tipo) - ORDEN.indexOf(b.tipo))
  return { citas, grupos }
}
const nombreGrupo = (g) => (g.items.length === 1 ? `${g.tipo} · ${g.items[0].folio || ''}` : `${g.items.length} ${tipo(g.tipo).varios || g.tipo}`)
const hora = (e) => (e.todoDia ? 'Día' : new Date(e.inicio).toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit' }).replace(/\s?([ap])\.?\s?m\.?/i, '$1'))
function semanas(mes) {
  const p = new Date(mes.getFullYear(), mes.getMonth(), 1), corre = (p.getDay() + 6) % 7
  const total = Math.ceil((corre + new Date(mes.getFullYear(), mes.getMonth() + 1, 0).getDate()) / 7) * 7
  return Array.from({ length: total }, (_, i) => new Date(p.getFullYear(), p.getMonth(), 1 - corre + i))
}
const masDias = (f, n) => { const d = new Date(f + 'T12:00'); d.setDate(d.getDate() + n); return dia(d) }
console.assert(semanas(new Date(2026, 11, 1)).length === 35 && dia(semanas(new Date(2026, 11, 1))[0]) === '2026-11-30' && masDias('2026-12-31', 1) === '2027-01-01', 'libreta')

function Etiqueta({ e, g, onClick }) {
  const t = e ? e.tipo : g.tipo, m = tipo(t), I = m.i, solido = !!e
  return (
    <button onClick={onClick} draggable={!!e?.editable}
      onDragStart={(ev) => { ev.stopPropagation(); ev.dataTransfer.setData('text/agenda', String(e.id)); ev.dataTransfer.effectAllowed = 'move' }}
      className={`etiqueta-dia ${solido ? 'solida' : ''} ${e?.estado === 'hecho' ? 'hecha' : ''} ${e && vencida(e) ? 'vencida' : ''}`}
      style={solido ? { background: m.c, color: '#fff' } : { background: m.bg, color: m.c, borderColor: m.c }}>
      <I size={12} strokeWidth={2.5} className="shrink-0" aria-hidden="true" />
      {e && !e.todoDia && <b className="num shrink-0">{hora(e)}</b>}
      <span className="truncate">{e ? e.titulo : nombreGrupo(g)}</span>
    </button>
  )
}

function Renglon({ izq, children, onClick, className = '' }) {
  const C = onClick ? 'button' : 'div'
  return (
    <C onClick={onClick} className={`renglon ${onClick ? 'tocable' : ''} ${className}`}>
      <span className="renglon-margen">{izq}</span>
      <span className="renglon-texto">{children}</span>
    </C>
  )
}

function HojaDia({ f, lista, pedido, proximas, onPrev, onSig, onProgramar, onVer }) {
  const d = new Date(f + 'T12:00'), es = f === dia(new Date())
  const { citas, grupos } = useMemo(() => delDia(lista), [lista])
  const [abiertos, setAbiertos] = useState(() => new Set())
  useEffect(() => setAbiertos(new Set()), [f])
  useEffect(() => { if (pedido) setAbiertos((s) => new Set(s).add(pedido.tipo)) }, [pedido])
  const alternar = (t) => setAbiertos((s) => { const n = new Set(s); n.has(t) ? n.delete(t) : n.add(t); return n })
  const filas = citas.length + grupos.reduce((s, g) => s + 1 + (abiertos.has(g.tipo) ? g.items.length : 0), 0)
  return (
    <>
      <div className="flex items-end gap-4">
        <div className="ancha num font-black text-tinta leading-[.78] text-[96px] md:text-[118px] tracking-tight">{d.getDate()}</div>
        <div className="pb-1.5 min-w-0">
          <div className="ancha font-extrabold text-2xl md:text-3xl leading-none capitalize">{d.toLocaleDateString('es-MX', { weekday: 'long' })}</div>
          <div className="text-gris font-semibold mt-1 first-letter:uppercase">{d.toLocaleDateString('es-MX', { month: 'long', year: 'numeric' })}</div>
          {es && <span className="inline-block mt-1.5 text-xs font-bold px-2 py-0.5 rounded bg-etiqueta text-negro">Hoy</span>}
        </div>
        <div className="ml-auto flex gap-1 pb-2">
          <button onClick={onPrev} className="boton-hoja" aria-label="Día anterior"><ChevronLeft size={18} /></button>
          <button onClick={onSig} className="boton-hoja" aria-label="Día siguiente"><ChevronRight size={18} /></button>
        </div>
      </div>
      <button onClick={onProgramar} className="mt-4 w-full h-12 rounded-xl bg-etiqueta text-negro font-bold inline-flex items-center justify-center gap-2 shadow-[0_2px_0_#C9B400] hover:brightness-95 active:translate-y-px transition-[filter,transform] duration-150">
        <CalendarPlus size={19} />Programar en este día
      </button>

      <div className="renglones mt-5" role="list">
        {citas.map((e) => { const m = tipo(e.tipo), I = m.i
          return (
            <Renglon key={e.id} izq={<b className="num text-tinta">{hora(e)}</b>} onClick={() => onVer(e)} className={e.estado === 'hecho' ? 'opacity-55 line-through' : ''}>
              <span className="size-6 shrink-0 rounded-md grid place-items-center text-white" style={{ background: m.c }}><I size={14} /></span>
              <span className="font-semibold truncate">{e.titulo}</span>
              {e.responsable && <span className="text-xs text-gris truncate hidden sm:inline">· {e.responsable}</span>}
              {vencida(e) && <span className="ml-auto shrink-0 text-[11px] font-bold px-1.5 py-0.5 rounded bg-etiqueta text-negro">Pendiente</span>}
            </Renglon>
          ) })}
        {grupos.map((g) => { const m = tipo(g.tipo), I = m.i, abierto = abiertos.has(g.tipo)
          return (
            <div key={g.tipo}>
              <Renglon izq={<span className="size-6 rounded-md grid place-items-center" style={{ background: m.bg, color: m.c }}><I size={14} /></span>} onClick={() => alternar(g.tipo)}>
                <span className="font-bold" style={{ color: m.c }}>{g.items.length} {g.items.length === 1 ? g.tipo.toLowerCase() : tipo(g.tipo).varios || g.tipo}</span>
                <span className="num text-xs text-gris ml-auto shrink-0">{pzas(g.piezas)}</span>
                <ChevronDown size={16} className={`text-gris shrink-0 transition-transform duration-200 ${abierto ? 'rotate-180' : ''}`} />
              </Renglon>
              {abierto && g.items.map((x) => (
                <Renglon key={x.id} onClick={() => onVer(x)} izq={<span className="num text-[11px] text-gris">{x.piezas != null ? x.piezas : ''}</span>}>
                  <span className="truncate pl-1">{quien(x)}</span>
                  <span className="num text-xs text-gris ml-auto shrink-0">{x.folio}</span>
                  <ChevronRight size={15} className="text-gris shrink-0" />
                </Renglon>
              ))}
            </div>
          ) })}
        {!filas && <Renglon><span className="text-gris">Día libre: nada programado ni movimientos.</span></Renglon>}
        {Array.from({ length: Math.max(0, 6 - filas) }, (_, i) => <Renglon key={`v${i}`} />)}
      </div>

      <h3 className="ancha font-extrabold text-lg mt-6 mb-1">Próximas citas</h3>
      <div className="renglones">
        {proximas.length ? proximas.map((e) => { const m = tipo(e.tipo), I = m.i
          return (
            <Renglon key={e.id} onClick={() => onVer(e)} izq={<I size={15} style={{ color: m.c }} />}>
              <span className="font-semibold truncate">{e.titulo}</span>
              <span className="text-xs text-gris ml-auto shrink-0 first-letter:uppercase">{e.todoDia ? new Date(e.inicio.slice(0, 10) + 'T12:00').toLocaleDateString('es-MX', { weekday: 'short', day: 'numeric', month: 'short' }) : cuando(e.inicio)}</span>
            </Renglon>
          ) }) : <Renglon><span className="text-gris">Sin citas por venir.</span></Renglon>}
      </div>
    </>
  )
}

function NotaRetraso({ lista, onVer }) {
  const [todos, setTodos] = useState(false)
  return (
    <div className="nota-retraso mt-7">
      <div className="flex items-center gap-2 mb-1.5">
        <AlertTriangle size={18} className="text-rojo" />
        <h3 className="ancha font-extrabold text-lg flex-1">Con retraso</h3>
        <span className={`num text-sm font-bold rounded-full px-2 ${lista.length ? 'bg-rojo text-white' : 'bg-cuadre/15 text-cuadre'}`}>{lista.length}</span>
      </div>
      {lista.length ? (
        <ul>
          {lista.slice(0, todos ? undefined : 4).map((r) => { const I = tipo(r.tipo).i
            return (
              <li key={r.id}>
                <button onClick={() => onVer(r)} className="w-full text-left py-1.5 flex items-center gap-2.5 rounded-lg hover:bg-white/60 transition-colors duration-150">
                  <I size={16} className="text-rojo shrink-0" />
                  <span className="min-w-0 flex-1"><span className="block text-sm font-semibold truncate">{r.texto}</span>
                    <span className="block text-xs text-tinta/60 truncate"><span className="num">{r.folio}</span> · {r.motivo}</span></span>
                  <span className="num text-sm font-extrabold text-rojo shrink-0">{r.dias} d</span>
                </button>
              </li>
            ) })}
          {lista.length > 4 && <li><button onClick={() => setTodos((x) => !x)} className="mt-1 text-sm font-bold text-rojo underline underline-offset-2">{todos ? 'Ver menos' : `Ver los ${lista.length}`}</button></li>}
        </ul>
      ) : <p className="text-sm text-tinta/70">Nada con retraso: todo va en tiempo.</p>}
    </div>
  )
}

export default function Agenda() {
  const hoy = dia(new Date())
  const [mes, setMes] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1))
  const [sel, setSel] = useState(hoy)
  const [giro, setGiro] = useState('')
  const [filtro, setFiltro] = useState('todo')
  const [datos, setDatos] = useState({ eventos: [], agendados: [] })
  const [proximas, setProximas] = useState([])
  const [form, setForm] = useState(null)
  const [detalle, setDetalle] = useState(null)
  const [error, setError] = useState(false)
  const [pedido, setPedido] = useState(null)

  const dias = useMemo(() => semanas(mes), [mes])
  const desde = dia(dias[0]), hasta = dia(dias.at(-1))
  const cargar = useCallback(() => {
    const traer = (d, h) => fetch(`${API}/agenda/${SUCURSAL.clave}?desde=${d}&hasta=${h}`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : Promise.reject(new Error('sin conexión'))))
    traer(desde, hasta).then((d) => { setDatos(d); setError(false) }).catch(() => setError(true))
    traer(dia(new Date()), dia(new Date(Date.now() + 120 * 864e5))).then((d) => setProximas(d.eventos.filter((e) => e.origen === 'agenda' && e.estado === 'programado'
      && new Date(e.todoDia ? e.inicio.slice(0, 10) + 'T23:59' : e.fin || e.inicio) >= new Date()).sort((a, b) => a.inicio.localeCompare(b.inicio)).slice(0, 5))).catch(() => {})
  }, [desde, hasta])
  useEffect(() => { cargar() }, [cargar])

  const agendados = datos.agendados || []
  const porAgendar = useMemo(() => pendientes(agendados), [agendados])
  const conRetraso = useMemo(retrasos, [])
  const porDia = useMemo(() => {
    const f = FILTROS.find((x) => x[0] === filtro)[3], m = new Map()
    for (const e of datos.eventos) if (f(e)) { const k = e.inicio.slice(0, 10); if (!m.has(k)) m.set(k, []); m.get(k).push(e) }
    return m
  }, [datos.eventos, filtro])

  // Al cambiar de mes, la hoja del día se va al 1 (o a hoy si es el mes actual)
  const irMes = (n) => {
    const m = new Date(mes.getFullYear(), mes.getMonth() + n, 1)
    setGiro(n > 0 ? 'voltea-sig' : 'voltea-ant'); setMes(m); setSel(hoy.slice(0, 7) === dia(m).slice(0, 7) ? hoy : dia(m))
  }
  const elegir = (f) => {
    setSel(f)
    const d = new Date(f + 'T12:00')
    if (d.getMonth() !== mes.getMonth() || d.getFullYear() !== mes.getFullYear()) { setGiro(d > mes ? 'voltea-sig' : 'voltea-ant'); setMes(new Date(d.getFullYear(), d.getMonth(), 1)) }
  }
  const irHoy = () => elegir(hoy)
  const hecho = async (e) => { const r = await fetch(`${API}/agenda/evento/${e.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ estado: 'hecho' }) }).catch(() => null); if (r?.ok) cargar() }
  // Reprogramar: abre la ficha con la misma hora, para mañana
  const reprogramar = (e) => { const man = masDias(hoy, 1), h = e.inicio.slice(10) || 'T09:00'; setDetalle(null); setForm({ ...e, inicio: man + h, fin: e.fin && e.fin.length > 10 ? man + e.fin.slice(10) : '' }) }
  const nuevo = (x) => {
    const inicio = x.inicio || `${sel}T09:00`
    setDetalle(null)
    setForm({ tipo: 'Embarque', titulo: '', fin: masHora(inicio), todoDia: false, folio: '', responsable: '', notas: '', ...x, inicio })
  }
  // Arrastrar una cita a otro día: conserva la hora y la duración
  const soltar = async (ev, f) => {
    ev.preventDefault()
    const id = ev.dataTransfer.getData('text/agenda'), e = datos.eventos.find((x) => String(x.id) === id)
    if (!e || e.inicio.slice(0, 10) === f) return
    const n = Math.round((new Date(f + 'T12:00') - new Date(e.inicio.slice(0, 10) + 'T12:00')) / 864e5)
    const mueve = (s) => (s ? masDias(s.slice(0, 10), n) + s.slice(10) : null)
    const r = await fetch(`${API}/agenda/evento/${e.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ inicio: mueve(e.inicio), fin: mueve(e.fin) }) }).catch(() => null)
    if (r?.ok) { setSel(f); cargar() }
  }
  const teclas = (ev) => {
    const paso = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[ev.key]
    if (paso) { ev.preventDefault(); elegir(masDias(sel, paso)) }
    else if (ev.key === 'Enter') nuevo({})
  }
  const nombreMes = mes.toLocaleDateString('es-MX', { month: 'long' })

  return (
    <>
      <header className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-3 flex-wrap">
            <span className="rack text-2xl md:text-3xl">{SUCURSAL.clave}</span>
            <h1 className="ancha font-extrabold text-3xl md:text-5xl leading-none">Agenda de trabajo</h1>
          </div>
          <p className="flex flex-wrap items-center gap-x-3 text-lg md:text-xl font-semibold text-gris mt-2"><span className="first-letter:uppercase">{new Date().toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</span><RelojCompacto /></p>
        </div>
        {error && <span className="text-sm text-rojo font-semibold">Sin conexión: no se ven ni se guardan las citas.</span>}
      </header>

      <div className="pestanas" role="tablist" aria-label="Qué mostrar">
        {FILTROS.map(([k, t, color, f]) => {
          const on = filtro === k, n = datos.eventos.filter(f).length
          return (
            <button key={k} role="tab" aria-selected={on} onClick={() => setFiltro(on ? 'todo' : k)} className={`pestana ${on ? 'activa' : ''}`} style={{ '--tono': color || '#5B6B82' }}>
              <span className="pestana-tono" />{t}<span className="num pestana-n">{n}</span>
            </button>
          )
        })}
      </div>

      <div className="libro">
        <span className="liga" aria-hidden="true" />
        <span className="liston" aria-hidden="true" />
        <div className="hojas">
          <div className="anillos" aria-hidden="true">{Array.from({ length: 11 }, (_, i) => <span key={i} />)}</div>

          <section className="hoja hoja-izq" aria-label={`Mes de ${nombreMes}`}>
            <div key={`${mes.getFullYear()}-${mes.getMonth()}`} className={giro}>
              <div className="flex items-end justify-between gap-3">
                <div>
                  <div className="ancha font-black text-4xl md:text-5xl leading-none capitalize text-tinta">{nombreMes}</div>
                  <div className="num text-gris font-bold mt-0.5">{mes.getFullYear()}</div>
                </div>
                <div className="flex gap-1">
                  <button onClick={irHoy} className="boton-hoja px-3 w-auto font-semibold text-sm">Hoy</button>
                  <button onClick={() => irMes(-1)} className="boton-hoja" aria-label="Mes anterior"><ChevronLeft size={18} /></button>
                  <button onClick={() => irMes(1)} className="boton-hoja" aria-label="Mes siguiente"><ChevronRight size={18} /></button>
                </div>
              </div>
              <div className="mes mt-4" role="grid" tabIndex={0} onKeyDown={teclas} aria-label="Días del mes; flechas para moverse, Enter para programar">
                {SEMANA.map((s) => <div key={s} className="mes-cabeza">{s}</div>)}
                {dias.map((d) => {
                  const f = dia(d), { citas, grupos } = delDia(porDia.get(f))
                  const fuera = d.getMonth() !== mes.getMonth()
                  return (
                    <div key={f} role="gridcell" aria-selected={sel === f} aria-label={d.toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' })}
                      onClick={() => elegir(f)} onDragOver={(ev) => ev.preventDefault()} onDrop={(ev) => soltar(ev, f)}
                      className={`celda ${fuera ? 'fuera' : ''} ${sel === f ? 'elegida' : ''}`}>
                      <div className="flex items-center justify-between">
                        <span className={`num celda-num ${f === hoy ? 'hoy' : ''}`}>{d.getDate()}</span>
                        <button className="celda-mas" aria-label={`Programar el ${d.getDate()}`} onClick={(ev) => { ev.stopPropagation(); setSel(f); nuevo({ inicio: `${f}T09:00` }) }}><Plus size={13} /></button>
                      </div>
                      <div className="mt-1 space-y-[3px]">
                        {citas.slice(0, 2).map((e) => <Etiqueta key={e.id} e={e} onClick={(ev) => { ev.stopPropagation(); elegir(f); setDetalle(e) }} />)}
                        {citas.length > 2 && <div className="text-[11px] font-bold text-luz pl-1">+{citas.length - 2} citas</div>}
                      </div>
                      {grupos.length > 0 && <div className="mt-1 flex flex-wrap gap-[3px]">
                        {grupos.map((g) => { const m = tipo(g.tipo), I = m.i
                          return <button key={g.tipo} className="sello" title={nombreGrupo(g)} aria-label={nombreGrupo(g)} style={{ background: m.bg, color: m.c }}
                            onClick={(ev) => { ev.stopPropagation(); elegir(f); setPedido({ tipo: g.tipo, k: Date.now() }) }}><I size={11} strokeWidth={2.6} aria-hidden="true" /><b className="num">{g.items.length}</b></button> })}
                      </div>}
                    </div>
                  )
                })}
              </div>
            </div>
            <NotaRetraso lista={conRetraso} onVer={setDetalle} />
          </section>

          <section className="hoja hoja-der" aria-label="Hoja del día">
            <HojaDia f={sel} lista={porDia.get(sel)} pedido={pedido} proximas={proximas} onPrev={() => elegir(masDias(sel, -1))} onSig={() => elegir(masDias(sel, 1))}
              onProgramar={() => nuevo({})} onVer={setDetalle} />
            <NotaPendientes lista={datos.vencidos || []} onVer={setDetalle} onHecho={hecho} onReprogramar={reprogramar} />
          </section>
        </div>
      </div>

      {detalle && <Detalle e={detalle} agendados={agendados} onCerrar={() => setDetalle(null)}
        onAgendar={(e) => { const p = pendientes([]).find((x) => x.folio === e.folio); nuevo({ tipo: p?.tipo || (e.tipo === 'Por surtir' ? 'Embarque' : 'Recepción'), titulo: p?.titulo || sinPiezas(e.titulo), folio: e.folio }) }}
        onEditar={(e) => (vencida(e) ? reprogramar(e) : (setDetalle(null), setForm({ ...e, fin: e.fin || '' })))} onCambio={() => { setDetalle(null); cargar() }} />}
      {form && <Formulario base={form} pend={porAgendar} onCerrar={() => setForm(null)} onGuardar={() => { setForm(null); cargar() }} />}
    </>
  )
}
