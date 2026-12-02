import { useEffect, useMemo, useRef, useState } from 'react'
import { Sparkles, Undo2, Redo2, Route, ArrowLeft, ChevronRight, Plus, Minus, PanelRightOpen, X, Columns3, Rows3, SquareDashed, DoorOpen, RectangleHorizontal, Square, Copy, RotateCw, Trash2, AlertTriangle, Lock, PencilRuler, Box, Map, Check, PackagePlus, ArrowRightLeft, ClipboardCheck, MoveHorizontal, Layers, MousePointer2, Tag } from 'lucide-react'
import Plano2D from '../bodega/Plano2D'
import Vista3D from '../bodega/Vista3D'
import { useBodega, setBodega, deshacer, rehacer, puedeDeshacer, puedeRehacer, bodegaEjemplo, bodegaVacia, nuevoId, nuevaZona, TIPOS, USOS_ZONA, ALMACENAJE, codigoRack, codigoZona, caja, contenido, contenidoZona, ocupacion, ocupacionZona, ubicacionesDe, guarda, nombreDe, validar, letraZona, FAMILIAS, textoGuarda, capacidadSeccion, capacidadZona, existenciaPorMedida, cobertura, acepta } from '../bodega/modelo'
import { SUCURSAL } from '../data'
import { disenarAutomatico, lotesParaGuarda, zonasSugeridas } from '../bodega/automatico'
import { confirmar } from '../confirmar'
import { Rack, Dot } from '../comun'

const Seg = ({ opciones, valor, onCambio, etiqueta }) => (
  <div role="radiogroup" aria-label={etiqueta} className="inline-flex p-1 rounded-lg bg-noche/70 border border-linea">
    {opciones.map(([v, txt, I]) => (
      <button key={v} role="radio" aria-checked={valor === v} onClick={() => onCambio(v)}
        className={`flex items-center gap-1.5 px-3 h-9 rounded-md text-sm font-semibold transition-colors duration-150 ${valor === v ? 'bg-etiqueta text-negro' : 'text-gris hover:text-tinta'}`}>
        {I && <I size={16} />}{txt}
      </button>
    ))}
  </div>
)

const Campo = ({ label, children }) => (
  <label className="block"><span className="block text-xs text-gris mb-1">{label}</span>{children}</label>
)
const inp = 'w-full h-10 rounded-md bg-noche border border-linea px-2.5 num text-[15px] focus:border-luz outline-none'

// Campo numérico libre: se puede borrar y escribir lo que sea; solo se aplica cuando el número es válido
// y al salir del campo (o con Enter) se ajusta al mínimo/máximo. Antes se recortaba en cada tecla.
function Numero({ value, onChange, min = 0, max = Infinity, step = 0.1, entero }) {
  const mostrar = (v) => String(Number.isInteger(v) ? v : +(+v).toFixed(2))
  const [txt, setTxt] = useState(mostrar(value))
  const [editando, setEditando] = useState(false)
  useEffect(() => { if (!editando) setTxt(mostrar(value)) }, [value, editando])
  const leer = (t) => { const n = parseFloat(String(t).replace(',', '.')); return isFinite(n) ? (entero ? Math.round(n) : n) : null }
  const confirmar = () => {
    setEditando(false)
    const n = leer(txt)
    const v = n === null ? value : Math.min(max, Math.max(min, n))
    if (v !== value) onChange(v)
    setTxt(mostrar(v))
  }
  return <input type="text" inputMode="decimal" className={inp} value={txt} aria-valuemin={min} aria-valuemax={max === Infinity ? undefined : max} data-paso={step}
    onFocus={(e) => { setEditando(true); e.target.select() }} onBlur={confirmar} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
    onChange={(e) => {
      const t = e.target.value.replace(/[^0-9.,-]/g, ''); setTxt(t)
      const n = leer(t)
      if (n !== null && n >= min && n <= max) onChange(n) // aplica en vivo solo si ya es válido
    }} />
}

const HERRAMIENTAS = [
  ['zona', 'Zona', SquareDashed, 'Área de apilado por lotes, con tapancos si hace falta'],
  ['tapanco', 'Tapanco', Layers, 'Zona con tapanco y escalera'],
  ['pasillo', 'Pasillo', MoveHorizontal, 'Paso libre para montacargas y personal'],
  ['rack', 'Rack', Columns3, 'Estantería con niveles y bahías'],
  ['fila', 'Fila de racks', Rows3, 'Varios racks iguales en línea'],
  ['anden', 'Andén', DoorOpen, 'Cortina de carga y descarga'],
  ['muro', 'Muro', RectangleHorizontal, 'Muro o división interior'],
  ['columna', 'Columna', Square, 'Columna de la nave'],
]

export default function Bodega() {
  const b = useBodega()
  if (b.nueva) return <Inicio b={b} />
  return <Editor b={b} />
}

function Editor({ b }) {
  const [modo, setModo] = useState('disenar')
  const [vista, setVista] = useState('2d')
  const [sel, setSel] = useState(null)
  const [celda, setCelda] = useState(null)
  const [fila, setFila] = useState(null)
  const [panel, setPanel] = useState(false) // cajón de datos de la bodega / propiedades
  const [arr, setArr] = useState(null) // elemento que se arrastra desde la paleta: { tipo, cx, cy, m }
  const planoApi = useRef(null)
  const arrastrado = useRef(false)
  const avisos = useMemo(() => validar(b), [b])
  const nAvisos = Object.keys(avisos).length
  const e = b.elementos.find((x) => x.id === sel)
  const nUbic = b.elementos.reduce((s, x) => s + ubicacionesDe(x), 0)
  const cuenta = (t) => b.elementos.filter((x) => x.tipo === t).length

  const editar = (f) => setBodega((s) => f(s))
  const cambiar = (id, c) => editar((s) => ({ ...s, elementos: s.elementos.map((x) => (x.id === id ? { ...x, ...c } : x)) }))
  const quitar = (id) => { editar((s) => ({ ...s, elementos: s.elementos.filter((x) => x.id !== id) })); setSel(null) }
  const sigNumero = (p) => Math.max(0, ...b.elementos.filter((x) => x.tipo === 'rack' && x.pasillo === p).map((x) => x.numero)) + 1
  const sigZona = () => { const usados = new Set(b.elementos.map((x) => x.codigo)); let n = 0; while (usados.has(letraZona(n))) n++; return letraZona(n) }
  const duplicar = (x) => {
    const c = { ...x, id: nuevoId(), x: x.x + 1, y: x.y + 1, ...(x.tipo === 'rack' ? { numero: sigNumero(x.pasillo) } : x.tipo === 'zona' ? { codigo: sigZona() } : {}) }
    editar((s) => ({ ...s, elementos: [...s.elementos, c] })); setSel(c.id)
  }

  // Pasillo más cercano (para nombrar el rack que se suelta junto a él)
  function pasilloCerca(x, y) {
    let mejor = null, dm = 4
    for (const p of b.elementos.filter((q) => q.tipo === 'pasillo')) {
      const c = caja(p), dx = Math.max(c.x - x, 0, x - c.x - c.w), dy = Math.max(c.y - y, 0, y - c.y - c.h), d = Math.hypot(dx, dy)
      if (d < dm) { dm = d; mejor = p.nombre.replace(/[^A-Z0-9]/gi, '').slice(0, 4).toUpperCase() }
    }
    return mejor
  }

  function agregar(tipo, pos) {
    if (tipo === 'fila') return setFila({ pasillo: pasilloCerca(pos?.x ?? 0, pos?.y ?? 0) || 'A', cantidad: 4, niveles: 4, bahias: 3, largo: 6, x: +(pos?.x ?? 2).toFixed(1), y: +(pos?.y ?? 2).toFixed(1) })
    const t = TIPOS[tipo]
    const cx = pos?.x ?? b.ancho / 2, cy = pos?.y ?? b.largo / 2
    const base = { id: nuevoId(), tipo, x: +(Math.round((cx - t.w / 2) * 10) / 10).toFixed(1), y: +(Math.round((cy - t.h / 2) * 10) / 10).toFixed(1), w: t.w, h: t.h, rot: 0 }
    let x = base
    if (tipo === 'zona') x = nuevaZona({ ...base, nombre: `Zona ${cuenta('zona') + 1}`, codigo: sigZona() })
    if (tipo === 'tapanco') x = nuevaZona({ ...base, tipo: 'zona', nombre: `Tapanco ${b.elementos.filter((z) => z.pisos > 1).length + 1}`, codigo: sigZona(), pisos: 2 })
    if (tipo === 'rack') { const p = pasilloCerca(cx, cy) || 'A'; Object.assign(x, { pasillo: p, numero: sigNumero(p), niveles: 4, bahias: 3, altoNivel: 0.9, almacenaje: 'llanta' }) }
    if (tipo === 'pasillo') Object.assign(x, { nombre: String(cuenta('pasillo') + 1) })
    if (tipo === 'anden') Object.assign(x, { nombre: `Andén ${cuenta('anden') + 1}`, ...(pos ? {} : { y: -0.5 }) })
    editar((s) => ({ ...s, elementos: [...s.elementos, x] }))
    setSel(x.id); setModo('disenar')
  }

  function agregarFila({ pasillo, cantidad, niveles, bahias, largo, x, y }) {
    const n0 = sigNumero(pasillo)
    const nuevos = Array.from({ length: cantidad }, (_, i) => ({
      id: nuevoId(), tipo: 'rack', pasillo, numero: n0 + i, x: +(x + i * (largo + 0.2)).toFixed(1), y, w: largo, h: 1.2, rot: 0, niveles, bahias, altoNivel: 0.9, almacenaje: 'llanta',
    }))
    editar((s) => ({ ...s, elementos: [...s.elementos, ...nuevos] }))
    setFila(null); setSel(nuevos[0].id)
  }


  // Arrastrar desde la paleta al plano (ratón, pluma o dedo); un toque sin arrastre lo pone al centro
  function iniciarArrastre(ev, tipo) {
    const x0 = ev.clientX, y0 = ev.clientY
    let activo = false
    const mov = (m) => {
      if (!activo && Math.hypot(m.clientX - x0, m.clientY - y0) < 6) return
      if (!activo) { activo = true; arrastrado.current = true; setVista('2d'); setModo('disenar'); setSel(null) }
      setArr({ tipo, cx: m.clientX, cy: m.clientY, m: planoApi.current?.aMetros(m.clientX, m.clientY) })
    }
    const fin = (u) => {
      removeEventListener('pointermove', mov); removeEventListener('pointerup', fin); removeEventListener('pointercancel', fin)
      if (activo) {
        const m = planoApi.current?.aMetros(u.clientX, u.clientY)
        if (m && u.type === 'pointerup') agregar(tipo, m)
        setArr(null)
        setTimeout(() => { arrastrado.current = false })
      }
    }
    addEventListener('pointermove', mov); addEventListener('pointerup', fin); addEventListener('pointercancel', fin)
  }

  // Atajos de teclado del diseñador
  useEffect(() => {
    const f = (ev) => {
      if (/INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName)) return
      const k = ev.key.toLowerCase()
      if ((ev.ctrlKey || ev.metaKey) && (k === 'y' || (k === 'z' && ev.shiftKey))) { ev.preventDefault(); rehacer(); return }
      if ((ev.ctrlKey || ev.metaKey) && k === 'z') { ev.preventDefault(); deshacer(); setSel(null); return }
      if (modo !== 'disenar' || !e) return
      const paso = ev.shiftKey ? 1 : 0.1
      const mov = { ArrowLeft: [-paso, 0], ArrowRight: [paso, 0], ArrowUp: [0, -paso], ArrowDown: [0, paso] }[ev.key]
      if (mov) { ev.preventDefault(); cambiar(e.id, { x: +(e.x + mov[0]).toFixed(2), y: +(e.y + mov[1]).toFixed(2) }) }
      else if (ev.key === 'Delete' || ev.key === 'Backspace') quitar(e.id)
      else if (ev.key.toLowerCase() === 'r') cambiar(e.id, { rot: (e.rot + 90) % 180 })
      else if (ev.key.toLowerCase() === 'd' && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); duplicar(e) }
      else if (ev.key === 'Escape') setSel(null)
    }
    addEventListener('keydown', f)
    return () => removeEventListener('keydown', f)
  })

  useEffect(() => { setCelda(null); if (sel) setPanel(true) }, [sel])
  useEffect(() => { if (fila) setPanel(true) }, [fila])
  const vacia = b.elementos.length === 0
  const HArr = arr && HERRAMIENTAS.find((h) => h[0] === arr.tipo), IArr = HArr?.[2]

  return (
    <div className="flex flex-col md:h-screen">
      {/* Barra superior */}
      <header className="flex flex-wrap items-center gap-x-5 gap-y-3 px-4 md:px-6 py-4 border-b border-linea">
        <div className="mr-auto min-w-0">
          <h1 className="ancha font-extrabold text-2xl md:text-3xl leading-none">Área de trabajo</h1>
          <p className="text-gris text-sm mt-1 num">{b.clave} {b.nombre}, {b.ancho} × {b.largo} m, {cuenta('zona')} zonas, {cuenta('rack')} racks, {nUbic} ubicaciones</p>
        </div>
        <Seg etiqueta="Modo" valor={modo} onCambio={(m) => { setModo(m); setSel(null) }} opciones={[['disenar', 'Diseñar', PencilRuler], ['operar', 'Operar', Lock]]} />
        <Seg etiqueta="Vista" valor={vista} onCambio={setVista} opciones={[['2d', 'Plano', Map], ['3d', '3D', Box]]} />
        {/* Sin publicar: cada cambio se guarda solo. Deshacer y rehacer para corregir sin miedo. */}
        <div className="flex items-center gap-1.5">
          <button onClick={deshacer} disabled={!puedeDeshacer()} title="Deshacer (Ctrl+Z)" aria-label="Deshacer" className="size-10 grid place-items-center rounded-lg border border-linea bg-white hover:border-azul disabled:opacity-35 disabled:cursor-not-allowed"><Undo2 size={18} /></button>
          <button onClick={rehacer} disabled={!puedeRehacer()} title="Rehacer (Ctrl+Y)" aria-label="Rehacer" className="size-10 grid place-items-center rounded-lg border border-linea bg-white hover:border-azul disabled:opacity-35 disabled:cursor-not-allowed"><Redo2 size={18} /></button>
          <a href="#/etiquetas" title="Imprimir las etiquetas de cada lote y rack para la Zebra" className="h-10 px-3 rounded-lg border border-linea bg-white hover:border-azul text-sm font-semibold inline-flex items-center gap-1.5"><Tag size={17} />Etiquetas</a>
          <button onClick={() => setPanel((x) => !x)} aria-expanded={panel} className={`h-10 px-3 rounded-lg border text-sm font-semibold inline-flex items-center gap-1.5 ${panel ? 'bg-azul text-white border-azul' : 'border-linea bg-white hover:border-azul'}`}><PanelRightOpen size={17} />Datos de la bodega</button>
          <span className="inline-flex items-center gap-1.5 text-sm text-cuadre font-semibold pl-1.5" title="Los cambios se guardan automáticamente"><Check size={16} />{b.guardado ? `Guardado ${new Date(b.guardado).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', hour12: false })}` : 'Guardado'}</span>
        </div>
      </header>

      <div className="flex-1 min-h-0 flex flex-col md:flex-row">
        {/* Paleta: se arrastra al plano o se toca para ponerlo al centro */}
        {modo === 'disenar' && (
          <nav aria-label="Elementos para construir" className="flex md:flex-col gap-1 p-2 md:p-3 border-b md:border-b-0 md:border-r border-linea overflow-x-auto md:w-[96px] shrink-0">
            <p className="hidden md:block text-[11px] leading-tight text-gris text-center pb-1">Arrastra al plano</p>
            {HERRAMIENTAS.map(([t, txt, I, ayuda]) => (
              <button key={t} title={ayuda} onPointerDown={(ev) => iniciarArrastre(ev, t)} onClick={() => !arrastrado.current && agregar(t)}
                className={`flex flex-col items-center justify-center gap-1.5 min-w-[80px] md:min-w-0 h-[72px] rounded-lg border touch-pan-x md:touch-none cursor-grab active:cursor-grabbing transition-colors duration-150 ${arr?.tipo === t ? 'border-etiqueta text-etiqueta bg-panel' : 'border-transparent hover:border-linea hover:bg-panel text-gris hover:text-tinta'}`}>
                <I size={22} /><span className="text-xs font-medium text-center leading-tight">{txt}</span>
              </button>
            ))}
          </nav>
        )}

        {/* Lienzo */}
        <div className="relative flex-1 min-h-[58vh] md:min-h-0 bg-[radial-gradient(ellipse_at_center,#ffffff,#eef2f8_75%)]">
          {vista === '2d'
            ? <Plano2D bodega={b} modo={modo} sel={sel} onSel={setSel} onCambio={cambiar} onCambioBodega={(c) => setBodega((s) => ({ ...s, ...c }))} avisos={avisos} api={planoApi} fantasma={arr?.m ? { tipo: arr.tipo, ...arr.m } : null} />
            : <Vista3D bodega={b} modo={modo} sel={sel} onSel={setSel} controles minimapa />}
          {vacia && modo === 'disenar' && !arr && (
            <div className="absolute inset-0 grid place-items-center pointer-events-none p-6">
              <div className="text-center max-w-sm vidrio rounded-2xl px-6 py-5">
                <MousePointer2 className="mx-auto text-etiqueta mb-2" size={28} />
                <p className="ancha font-bold text-lg">Lienzo listo: {b.ancho} × {b.largo} m</p>
                <p className="text-sm text-gris mt-1">Arrastra una <b className="text-tinta">zona</b>, un <b className="text-tinta">pasillo</b> o un <b className="text-tinta">rack</b> desde la barra y suéltalo donde va. Toca la medida amarilla para escribir la exacta.</p>
              </div>
            </div>
          )}
          {modo === 'disenar' && vista === '2d' && !vacia && (
            <p className="absolute left-3 bottom-3 text-xs text-gris vidrio rounded-md px-2.5 py-1.5 hidden lg:block max-w-[60%]">
              Arrastra para mover; las esquinas amarillas cambian el tamaño. Toca una medida para escribirla. R gira, Supr borra, Ctrl+D duplica.
            </p>
          )}
          {vista === '3d' && <p className="absolute left-3 bottom-3 text-xs text-gris vidrio rounded-md px-2.5 py-1.5">Arrastra para moverte, clic derecho para girar, rueda para acercar. Toca una zona o un rack para verlo.</p>}
          {/* Cajón: propiedades del elemento o datos de la bodega; flota sobre el lienzo y se cierra */}
        {panel && <aside className="absolute z-20 inset-x-2 bottom-2 max-h-[70%] md:inset-x-auto md:right-3 md:top-3 md:bottom-3 md:max-h-none md:w-[380px] rounded-2xl bg-white shadow-[0_20px_50px_-15px_rgba(15,30,61,.45)] border border-linea overflow-y-auto p-4 md:p-5 space-y-5">
          <div className="flex items-center justify-between -mb-2">
            <span className="text-xs font-bold text-gris">{e ? 'Elemento seleccionado' : fila ? 'Nueva fila de racks' : modo === 'operar' ? 'Operación' : 'Datos de la bodega'}</span>
            <button onClick={() => { setPanel(false); setSel(null) }} className="size-8 grid place-items-center rounded-lg hover:bg-panel2" aria-label="Cerrar panel"><X size={16} /></button>
          </div>
          {fila ? <FormFila v={fila} onCambio={setFila} onCancelar={() => setFila(null)} onCrear={agregarFila} />
            : modo === 'disenar' ? (e ? <PropsElemento key={e.id} e={e} avisos={avisos[e.id]} cambiar={(c) => cambiar(e.id, c)} quitar={() => quitar(e.id)} duplicar={() => duplicar(e)} />
              : <PropsBodega b={b} avisos={avisos} nUbic={nUbic} onSel={setSel} />)
            : e?.tipo === 'rack' ? <CaraRack r={e} celda={celda} setCelda={setCelda} />
              : e && guarda(e) ? <CaraZona key={e.id} z={e} celda={celda} setCelda={setCelda} />
                : <ResumenOperar b={b} nUbic={nUbic} />}
        </aside>}
        </div>

      </div>

      {/* Ficha que sigue al dedo mientras no está sobre el plano */}
      {arr && !arr.m && HArr && (
        <div className="fixed z-50 pointer-events-none -translate-x-1/2 -translate-y-1/2 flex items-center gap-2 rounded-lg bg-etiqueta text-negro font-bold text-sm px-3 h-10 shadow-2xl" style={{ left: arr.cx, top: arr.cy }}>
          <IArr size={18} />{HArr[1]}
        </div>
      )}
    </div>
  )
}

// Inicio del área de trabajo: el usuario elige cómo construir su bodega (automático, guiado o manual).
// En los tres, después se puede mover, cambiar, borrar y deshacer; todo se guarda solo.
const MODOS = [
  { k: 'auto', I: Sparkles, titulo: 'Automático', sub: 'El WMS arma el plano con tu inventario real.',
    hace: ['Andenes, recepción, embarque y baterías', 'Zonas por rin y camión, con lotes para tu existencia más 15 %', 'Pasillos de 3 m y zona de desborde'],
    necesita: 'Ancho y largo de la nave', tiempo: 'Segundos' },
  { k: 'guiado', I: Route, titulo: 'Guiado', sub: 'Te preguntamos paso a paso y armamos el plano con tus respuestas.',
    hace: ['Cuántos andenes y en qué muro', 'Qué áreas necesitas y qué tan anchos los pasillos', 'Cada zona: nombre, qué rin guarda, si lleva tapanco'],
    necesita: 'Ancho y largo de la nave, y cómo quieres organizarla', tiempo: 'Unos 5 minutos' },
  { k: 'manual', I: PencilRuler, titulo: 'Manual', sub: 'Lienzo en blanco: arrastras zonas, pasillos y racks y escribes las medidas.',
    hace: ['Control total de cada elemento', 'Medidas exactas sobre el plano', 'Imán para alinear y atajos de teclado'],
    necesita: 'Ancho y largo de la nave', tiempo: 'A tu ritmo' },
]

function Inicio({ b }) {
  const [modo, setModo] = useState(null)
  const [v, setV] = useState({ nombre: b.nombre, ancho: b.ancho, largo: b.largo })
  if (modo === 'guiado') return <Guiado b={b} onVolver={() => setModo(null)} />
  if (modo) {
    const m = MODOS.find((x) => x.k === modo)
    const crear = () => {
      if (modo === 'auto') { const { elementos, resumen } = disenarAutomatico(v); setBodega((s) => ({ ...s, ...v, nueva: false, elementos, auto: resumen })) }
      else setBodega((s) => ({ ...s, ...v, nueva: false, elementos: [] }))
    }
    return (
      <Pantalla>
        <div className="w-full max-w-4xl grid md:grid-cols-[1fr_1.1fr] gap-6 md:gap-10 items-center">
          <div>
            <button onClick={() => setModo(null)} className="flex w-fit items-center gap-1.5 text-sm font-semibold text-luz mb-4"><ArrowLeft size={16} />Elegir otro modo</button>
            <span className="inline-flex items-center gap-2 text-luz font-semibold"><m.I size={18} />Modo {m.titulo.toLowerCase()}</span>
            <h1 className="ancha font-extrabold text-4xl md:text-5xl leading-[1.02] mt-2 text-balance">{modo === 'auto' ? 'Solo necesito las medidas de la nave.' : 'Captura las medidas y empieza a dibujar.'}</h1>
            <p className="text-gris mt-4 max-w-md">{modo === 'auto' ? 'Con el inventario real de esta sucursal calculo cuántos lotes necesita cada rin y armo zonas, pasillos y áreas. Después lo ajustas a mano como quieras.' : 'Tendrás un lienzo en blanco del tamaño de tu nave. Arrastra zonas, pasillos y racks desde la barra y toca cualquier medida para escribir la exacta.'}</p>
          </div>
          <form onSubmit={(e) => { e.preventDefault(); crear() }} className="vidrio rounded-2xl p-5 md:p-6 space-y-5">
            <MedidasNave v={v} setV={setV} />
            <button className="w-full h-12 rounded-lg bg-azul text-white font-bold text-base inline-flex items-center justify-center gap-2"><m.I size={18} />{modo === 'auto' ? 'Generar el plano' : 'Crear lienzo en blanco'}</button>
          </form>
        </div>
      </Pantalla>
    )
  }
  return (
    <Pantalla>
      <div className="w-full max-w-6xl">
        <p className="text-luz font-semibold">Área de trabajo, {b.clave} {b.nombre}</p>
        <h1 className="ancha font-extrabold text-4xl md:text-5xl leading-[1.02] mt-2 text-balance">¿Cómo quieres construir tu bodega?</h1>
        <p className="text-gris mt-3 max-w-2xl">Elige un modo. En los tres podrás mover, cambiar medidas, borrar y deshacer después; todo se guarda solo.</p>
        <div className="grid md:grid-cols-3 gap-4 mt-7">
          {MODOS.map((m, i) => (
            <button key={m.k} onClick={() => setModo(m.k)} className={`group text-left rounded-2xl border-2 bg-white p-5 flex flex-col gap-4 transition-all duration-150 hover:-translate-y-0.5 hover:shadow-xl ${i === 0 ? 'border-azul shadow-lg' : 'border-linea hover:border-azul/60'}`}>
              <div className="flex items-center justify-between">
                <span className={`size-12 grid place-items-center rounded-xl ${i === 0 ? 'bg-azul text-white' : 'bg-azul/10 text-luz'}`}><m.I size={24} /></span>
                {i === 0 && <span className="text-xs font-bold rounded-full bg-etiqueta text-negro px-2.5 py-1">Recomendado</span>}
              </div>
              <div><h2 className="ancha font-extrabold text-2xl">{m.titulo}</h2><p className="text-gris mt-1">{m.sub}</p></div>
              <ul className="space-y-1.5 text-sm">{m.hace.map((h) => <li key={h} className="flex gap-2"><Check size={16} className="text-cuadre shrink-0 mt-0.5" />{h}</li>)}</ul>
              <div className="mt-auto rounded-xl bg-panel2/70 p-3 text-sm">
                <div><span className="text-gris">Necesitas: </span><b>{m.necesita}</b></div>
                <div className="mt-0.5"><span className="text-gris">Tiempo: </span><b>{m.tiempo}</b></div>
              </div>
              <span className="inline-flex items-center gap-1 font-bold text-luz">Empezar<ChevronRight size={18} className="transition-transform duration-150 group-hover:translate-x-0.5" /></span>
            </button>
          ))}
        </div>
        <button onClick={() => setBodega(bodegaEjemplo())} className="mt-6 text-sm text-gris hover:text-tinta">o cargar el ejemplo de BCE para probar</button>
      </div>
    </Pantalla>
  )
}

const Pantalla = ({ children }) => <div className="min-h-screen grid place-items-center p-4 md:p-8 bg-[radial-gradient(ellipse_at_50%_20%,rgba(39,80,155,.12),transparent_70%)]">{children}</div>

// Medidas de la nave con vista previa a escala (se usa en los tres modos)
function MedidasNave({ v, setV }) {
  const k = Math.min(300 / v.ancho, 170 / v.largo), w = v.ancho * k, h = v.largo * k
  return <>
    <div className="h-[220px] grid place-items-center rounded-xl bg-panel2/60 border border-linea relative overflow-hidden" style={{ backgroundImage: 'linear-gradient(rgba(39,80,155,.07) 1px,transparent 1px),linear-gradient(90deg,rgba(39,80,155,.07) 1px,transparent 1px)', backgroundSize: '16px 16px' }}>
      <svg width={w + 70} height={h + 60} className="overflow-visible">
        <g transform="translate(45 30)">
          <rect width={w} height={h} fill="#FFFFFF" stroke="#41526B" strokeWidth="3" rx="2" className="transition-all duration-300" />
          <line x1="0" x2={w} y1="-14" y2="-14" stroke="#27509B" /><line x1="0" x2="0" y1="-19" y2="-9" stroke="#27509B" /><line x1={w} x2={w} y1="-19" y2="-9" stroke="#27509B" />
          <text x={w / 2} y="-20" textAnchor="middle" fill="#27509B" fontSize="13" fontWeight="700">{v.ancho} m</text>
          <line y1="0" y2={h} x1="-14" x2="-14" stroke="#27509B" /><line y1="0" y2="0" x1="-19" x2="-9" stroke="#27509B" /><line y1={h} y2={h} x1="-19" x2="-9" stroke="#27509B" />
          <text x="-22" y={h / 2} textAnchor="middle" fill="#27509B" fontSize="13" fontWeight="700" transform={`rotate(-90 -22 ${h / 2})`}>{v.largo} m</text>
          <text x={w / 2} y={h / 2} textAnchor="middle" dominantBaseline="central" fill="#56657D" fontSize="14">{(v.ancho * v.largo).toLocaleString('es-MX')} m²</text>
        </g>
      </svg>
    </div>
    <Campo label="Nombre de la bodega"><input className={inp} value={v.nombre} onChange={(ev) => setV({ ...v, nombre: ev.target.value })} required /></Campo>
    <div className="grid grid-cols-2 gap-3">
      <Campo label="Ancho de la nave (m)"><Numero value={v.ancho} min={5} max={400} step={0.5} onChange={(n) => setV({ ...v, ancho: n })} /></Campo>
      <Campo label="Largo de la nave (m)"><Numero value={v.largo} min={5} max={400} step={0.5} onChange={(n) => setV({ ...v, largo: n })} /></Campo>
    </div>
  </>
}

// Construcción guiada: preguntas en orden lógico y al final se arma el plano con esas respuestas
const PASOS = ['La nave', 'Andenes', 'Áreas', 'Pasillos', 'Zonas', 'Revisar']
const RINES = [12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22]
function Guiado({ b, onVolver }) {
  const [paso, setPaso] = useState(0)
  const [v, setV] = useState({ nombre: b.nombre, ancho: b.ancho, largo: b.largo })
  const [andenes, setAndenes] = useState({ n: Math.max(2, Math.min(6, Math.floor(b.ancho / 10))), muro: 'frente' })
  const [areas, setAreas] = useState({ recepcion: true, embarque: true, baterias: false, oficina: false })
  const [pasillo, setPasillo] = useState(3)
  const [zonas, setZonas] = useState([])
  const [nueva, setNueva] = useState(null) // zona que se está capturando
  const listo = [true, true, true, true, zonas.length > 0, true]

  const construir = () => {
    const { elementos, resumen } = disenarAutomatico(v, undefined, { andenes: andenes.n, muroAndenes: andenes.muro, areas, pasillo, zonas })
    setBodega((s) => ({ ...s, ...v, nueva: false, elementos, auto: { ...resumen, guiado: true } }))
  }
  const pregunta = (t, sub) => <div className="mb-5"><h2 className="ancha font-extrabold text-2xl md:text-3xl leading-tight">{t}</h2>{sub && <p className="text-gris mt-1.5">{sub}</p>}</div>
  const opcion = (activo, onClick, children, key) => <button key={key} type="button" onClick={onClick} className={`rounded-xl border-2 px-4 py-3 text-left font-semibold transition-colors ${activo ? 'border-azul bg-azul/5 text-luz' : 'border-linea bg-white hover:border-azul/50'}`}>{children}</button>

  return (
    <Pantalla>
      <div className="w-full max-w-3xl">
        <button onClick={onVolver} className="flex w-fit items-center gap-1.5 text-sm font-semibold text-luz mb-4"><ArrowLeft size={16} />Elegir otro modo</button>
        {/* Avance */}
        <ol className="flex items-center gap-1.5 mb-6">
          {PASOS.map((t, i) => (
            <li key={t} className="flex-1">
              <button onClick={() => i < paso && setPaso(i)} disabled={i > paso} className="w-full text-left">
                <div className={`h-1.5 rounded-full ${i <= paso ? 'bg-azul' : 'bg-linea'}`} />
                <span className={`hidden sm:block text-xs mt-1.5 font-semibold ${i === paso ? 'text-luz' : 'text-gris'}`}>{i + 1}. {t}</span>
              </button>
            </li>
          ))}
        </ol>

        <div className="vidrio rounded-2xl p-5 md:p-7">
          {paso === 0 && <>{pregunta('¿Cuánto mide la nave?', 'Ancho y largo por dentro, de muro a muro.')}<div className="space-y-4"><MedidasNave v={v} setV={setV} /></div></>}

          {paso === 1 && <>
            {pregunta('¿Cuántos andenes o cortinas de carga tiene?', 'Son las puertas por donde entran y salen los camiones.')}
            <div className="flex items-center gap-3 mb-6">
              <button type="button" onClick={() => setAndenes({ ...andenes, n: Math.max(0, andenes.n - 1) })} className="size-12 rounded-xl border-2 border-linea grid place-items-center"><Minus /></button>
              <span className="num font-extrabold text-5xl w-20 text-center">{andenes.n}</span>
              <button type="button" onClick={() => setAndenes({ ...andenes, n: Math.min(12, andenes.n + 1) })} className="size-12 rounded-xl border-2 border-linea grid place-items-center"><Plus /></button>
            </div>
            <h3 className="font-bold mb-2">¿En qué muro están?</h3>
            <div className="grid grid-cols-2 gap-3">
              {opcion(andenes.muro === 'frente', () => setAndenes({ ...andenes, muro: 'frente' }), <>Al frente<span className="block text-sm font-normal text-gris">Arriba en el plano</span></>)}
              {opcion(andenes.muro === 'fondo', () => setAndenes({ ...andenes, muro: 'fondo' }), <>Al fondo<span className="block text-sm font-normal text-gris">Abajo en el plano</span></>)}
            </div>
          </>}

          {paso === 2 && <>
            {pregunta('¿Qué áreas de trabajo necesitas?', 'Van junto a los andenes. Las baterías se ponen lejos de la llanta por el ozono.')}
            <div className="grid sm:grid-cols-2 gap-3">
              {[['recepcion', 'Recepción', 'Donde se descarga y se coteja'], ['embarque', 'Embarque y cross-dock', 'Lo que sale o solo pasa por la bodega'], ['baterias', 'Baterías', 'Separadas de la llanta'], ['oficina', 'Oficina', 'Del jefe de almacén']].map(([k, t, s]) => (
                <label key={k} className={`flex gap-3 rounded-xl border-2 p-3 cursor-pointer ${areas[k] ? 'border-azul bg-azul/5' : 'border-linea bg-white'}`}>
                  <input type="checkbox" checked={areas[k]} onChange={(e) => setAreas({ ...areas, [k]: e.target.checked })} className="size-5 mt-0.5 accent-[#27509b]" />
                  <span><b>{t}</b><span className="block text-sm text-gris">{s}</span></span>
                </label>
              ))}
            </div>
          </>}

          {paso === 3 && <>
            {pregunta('¿Qué tan anchos serán los pasillos?', 'Para montacargas se recomiendan 3 m; para patín o diablito, 2.5 m.')}
            <div className="grid grid-cols-3 gap-3">
              {[[2.5, 'Patín'], [3, 'Montacargas'], [3.5, 'Montacargas grande']].map(([m, t]) => opcion(pasillo === m, () => setPasillo(m), <><span className="num text-2xl">{m} m</span><span className="block text-sm font-normal text-gris">{t}</span></>, m))}
            </div>
          </>}

          {paso === 4 && <>
            {pregunta('¿Qué zonas de almacenaje tendrá?', 'Agrega cada zona: cómo se llamará, qué llantas guarda y si lleva tapanco. Los lotes se calculan con tu inventario.')}
            {!nueva && (
              <div className="flex flex-wrap gap-2 mb-4">
                <button type="button" onClick={() => setNueva({ nombre: '', guarda: { tipo: 'rin', valores: [] }, pisos: 1, auto: true, lotes: 4 })} className="h-11 px-4 rounded-lg bg-azul text-white font-semibold inline-flex items-center gap-2"><Plus size={18} />Agregar zona</button>
                <button type="button" onClick={() => setZonas(zonasSugeridas())} className="h-11 px-4 rounded-lg border-2 border-linea bg-white font-semibold inline-flex items-center gap-2"><Sparkles size={18} className="text-luz" />Sugerir con mi inventario</button>
              </div>
            )}
            {nueva && <CapturaZona z={nueva} setZ={setNueva} onCancelar={() => setNueva(null)} onGuardar={(z) => { setZonas((zs) => (z.i != null ? zs.map((x, i) => (i === z.i ? z : x)) : [...zs, z])); setNueva(null) }} />}
            {!nueva && (
              <ul className="space-y-2">
                {zonas.map((z, i) => (
                  <li key={i} className="flex items-center gap-3 rounded-xl border border-linea bg-white px-3 py-2.5">
                    <span className="size-9 rounded-lg bg-azul text-white grid place-items-center ancha font-extrabold">{letraZona(i)}</span>
                    <div className="flex-1 min-w-0"><div className="font-semibold truncate">{z.nombre}</div><div className="text-xs text-gris">{textoGuarda({ guardaMedidas: z.guarda })}, {z.lotes} lotes{z.pisos > 1 ? ', con tapanco' : ''}</div></div>
                    <button type="button" onClick={() => setNueva({ ...z, i })} className="size-9 grid place-items-center rounded-lg hover:bg-panel2" aria-label="Editar zona"><PencilRuler size={16} /></button>
                    <button type="button" onClick={() => setZonas((zs) => zs.filter((_, j) => j !== i))} className="size-9 grid place-items-center rounded-lg hover:bg-panel2 text-rojo" aria-label="Quitar zona"><Trash2 size={16} /></button>
                  </li>
                ))}
                {!zonas.length && <li className="text-sm text-gris rounded-xl border-2 border-dashed border-linea p-4 text-center">Aún no hay zonas. Agrega una o pide una sugerencia con tu inventario.</li>}
              </ul>
            )}
          </>}

          {paso === 5 && <>
            {pregunta('Así quedará tu bodega', 'Revisa y construye. Después podrás mover, cambiar o borrar lo que quieras.')}
            <dl className="grid sm:grid-cols-2 gap-3 text-sm">
              {[['Nave', `${v.nombre}, ${v.ancho} × ${v.largo} m`], ['Andenes', `${andenes.n}, ${andenes.muro === 'frente' ? 'al frente' : 'al fondo'}`],
                ['Áreas', Object.entries(areas).filter(([, x]) => x).map(([k]) => ({ recepcion: 'Recepción', embarque: 'Embarque', baterias: 'Baterías', oficina: 'Oficina' })[k]).join(', ') || 'Ninguna'],
                ['Pasillos', `${pasillo} m de ancho`]].map(([t, x]) => <div key={t} className="rounded-xl bg-panel2/70 p-3"><dt className="text-gris">{t}</dt><dd className="font-semibold">{x}</dd></div>)}
            </dl>
            <h3 className="font-bold mt-4 mb-2">Zonas ({zonas.length})</h3>
            <ul className="grid sm:grid-cols-2 gap-2 text-sm">{zonas.map((z, i) => <li key={i} className="rounded-lg border border-linea bg-white px-3 py-2"><b>Zona {letraZona(i)}</b> {z.nombre}<span className="block text-xs text-gris">{textoGuarda({ guardaMedidas: z.guarda })}, {z.lotes} lotes{z.pisos > 1 ? ', con tapanco' : ''}</span></li>)}</ul>
          </>}

          <div className="flex justify-between gap-3 mt-7">
            <button type="button" onClick={() => (paso ? setPaso(paso - 1) : onVolver())} className="h-12 px-5 rounded-xl border-2 border-linea font-bold text-gris">{paso ? 'Atrás' : 'Cancelar'}</button>
            {paso < PASOS.length - 1
              ? <button type="button" disabled={!listo[paso] || !!nueva} onClick={() => setPaso(paso + 1)} className="h-12 px-6 rounded-xl bg-azul text-white font-bold disabled:opacity-40 inline-flex items-center gap-1.5">Siguiente<ChevronRight size={18} /></button>
              : <button type="button" onClick={construir} className="h-12 px-6 rounded-xl bg-etiqueta text-negro font-extrabold inline-flex items-center gap-2"><Route size={18} />Construir el plano</button>}
          </div>
        </div>
      </div>
    </Pantalla>
  )
}

// Captura de una zona en el modo guiado, con preguntas
function CapturaZona({ z, setZ, onCancelar, onGuardar }) {
  const sug = z.guarda.tipo !== 'cualquiera' && (z.guarda.tipo === 'familia' || z.guarda.valores.length) ? lotesParaGuarda(z.guarda) : null
  const lotes = z.auto && sug ? sug.lotes : z.lotes
  const alternar = (r) => setZ({ ...z, guarda: { tipo: 'rin', valores: z.guarda.valores.includes(r) ? z.guarda.valores.filter((x) => x !== r) : [...z.guarda.valores, r].sort((a, b) => a - b) } })
  return (
    <div className="rounded-2xl border-2 border-azul/40 bg-white p-4 md:p-5 space-y-5">
      <Campo label="¿Cómo se llamará la zona?"><input autoFocus className={inp} value={z.nombre} onChange={(e) => setZ({ ...z, nombre: e.target.value })} placeholder="Por ejemplo: Auto rin 15" /></Campo>
      <div>
        <div className="text-xs text-gris mb-1.5">¿Qué llantas guardará?</div>
        <div className="grid grid-cols-3 gap-2 mb-3">
          {[['rin', 'Por rin'], ['familia', 'Camión'], ['cualquiera', 'Cualquier medida']].map(([k, t]) => (
            <button key={k} type="button" onClick={() => setZ({ ...z, guarda: k === 'familia' ? { tipo: 'familia', valores: ['camion'] } : { tipo: k, valores: [] } })} className={`h-10 rounded-lg border-2 text-sm font-semibold ${z.guarda.tipo === k ? 'border-azul bg-azul text-white' : 'border-linea'}`}>{t}</button>
          ))}
        </div>
        {z.guarda.tipo === 'rin' && <div className="flex flex-wrap gap-1.5">{RINES.map((r) => <button key={r} type="button" onClick={() => alternar(r)} className={`h-9 px-3 rounded-lg border text-sm font-bold num ${z.guarda.valores.includes(r) ? 'bg-azul text-white border-azul' : 'border-linea'}`}>R{r}</button>)}</div>}
      </div>
      <div>
        <div className="text-xs text-gris mb-1.5">¿Tendrá tapanco (un segundo nivel)?</div>
        <div className="grid grid-cols-2 gap-2">
          {[[1, 'No'], [2, 'Sí, con escalera']].map(([p, t]) => <button key={p} type="button" onClick={() => setZ({ ...z, pisos: p })} className={`h-10 rounded-lg border-2 text-sm font-semibold ${z.pisos === p ? 'border-azul bg-azul text-white' : 'border-linea'}`}>{t}</button>)}
        </div>
      </div>
      <div>
        <div className="text-xs text-gris mb-1.5">¿Cuántos lotes?</div>
        <div className="flex flex-wrap items-center gap-3">
          {sug && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={z.auto} onChange={(e) => setZ({ ...z, auto: e.target.checked, lotes })} className="size-5 accent-[#27509b]" />Calcular con mi inventario</label>}
          <div className="w-28"><Numero value={lotes} min={2} max={400} step={2} entero onChange={(n) => setZ({ ...z, auto: false, lotes: n })} /></div>
        </div>
        {sug && <p className="text-xs text-gris mt-1.5">{sug.piezas.toLocaleString('es-MX')} piezas de {sug.medidas} medidas en existencia; con 15 % de holgura piden {sug.lotes} lotes.</p>}
      </div>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancelar} className="h-11 px-4 rounded-lg border-2 border-linea font-semibold">Cancelar</button>
        <button type="button" disabled={!z.nombre.trim() || (z.guarda.tipo === 'rin' && !z.guarda.valores.length)} onClick={() => onGuardar({ ...z, nombre: z.nombre.trim(), lotes, piezas: sug?.piezas || 0 })} className="h-11 px-5 rounded-lg bg-azul text-white font-bold disabled:opacity-40">Guardar zona</button>
      </div>
    </div>
  )
}

function PropsBodega({ b, avisos, nUbic, onSel }) {
  const set = (c) => setBodega((s) => ({ ...s, ...c }))
  const lista = Object.entries(avisos)
  return <>
    <AutoResumen b={b} />
    <section>
      <h2 className="ancha font-bold text-lg mb-3">Medidas de la nave</h2>
      <div className="grid grid-cols-2 gap-3">
        <Campo label="Ancho (m)"><Numero value={b.ancho} min={5} step={0.5} onChange={(v) => set({ ancho: v })} /></Campo>
        <Campo label="Largo (m)"><Numero value={b.largo} min={5} step={0.5} onChange={(v) => set({ largo: v })} /></Campo>
      </div>
      <p className="text-sm text-gris mt-3">También puedes tocar la medida del plano para cambiarla.</p>
    </section>
    <section className="grid grid-cols-3 gap-2 text-center">
      {[[b.elementos.filter((x) => x.tipo === 'zona').length, 'Zonas'], [nUbic, 'Ubicaciones'], [`${(b.ancho * b.largo).toLocaleString('es-MX')}`, 'm²']].map(([n, t]) => (
        <div key={t} className="rounded-lg bg-panel border border-linea py-3"><div className="num text-2xl font-bold">{n}</div><div className="text-xs text-gris">{t}</div></div>
      ))}
    </section>
    <Cobertura b={b} onSel={onSel} />
    <section>
      <h2 className="ancha font-bold text-lg mb-2">Revisión del diseño</h2>
      {b.elementos.length === 0 ? <p className="text-sm text-gris">Aún no hay nada dibujado.</p>
        : lista.length === 0 ? <p className="text-cuadre text-sm flex gap-2"><Check size={18} />Sin problemas.{nUbic ? '' : ' Falta una zona de almacenaje o un rack.'}</p> : (
        <ul className="space-y-2">
          {lista.map(([id, txt]) => {
            const x = b.elementos.find((y) => y.id === id)
            return (
              <li key={id}><button onClick={() => onSel(id)} className="w-full text-left flex gap-2 rounded-lg bg-rojo/10 border border-rojo/30 p-2.5 text-sm hover:bg-rojo/15">
                <AlertTriangle size={16} className="text-rojo shrink-0 mt-0.5" />
                <span><b>{nombreDe(x)}</b>: {[...new Set(txt)].join('. ')}</span>
              </button></li>
            )
          })}
        </ul>
      )}
    </section>
    <section className="flex flex-wrap gap-2">
      <button onClick={async () => (await confirmar({ etiqueta: 'Área de trabajo', titulo: 'Empezar de nuevo', mensaje: 'Se borra el diseño de esta bodega y vuelves a elegir cómo construirla: automático, guiado o manual.', puntos: ['Se quitan todas las zonas, pasillos, racks y andenes', 'Las existencias no se tocan'], aceptar: 'Borrar y empezar', icono: Trash2, peligro: true })) && setBodega((s) => ({ ...bodegaVacia(), nombre: s.nombre, ancho: s.ancho, largo: s.largo }))} className="h-9 px-3 rounded-md border border-linea text-sm hover:bg-panel">Empezar de nuevo</button>
      <button onClick={async () => (await confirmar({ etiqueta: 'Área de trabajo', titulo: 'Cargar el ejemplo de BCE', mensaje: 'El diseño actual se reemplaza por el diseño de ejemplo.', puntos: ['Sirve para practicar y ver cómo funciona', 'Tu diseño actual se pierde'], aceptar: 'Reemplazar', icono: Copy, peligro: true })) && setBodega(bodegaEjemplo())} className="h-9 px-3 rounded-md border border-linea text-sm hover:bg-panel">Cargar ejemplo BCE</button>
    </section>
  </>
}

function PropsElemento({ e, avisos, cambiar, quitar, duplicar }) {
  const c = caja(e), g = guarda(e)
  return <>
    <div className="flex items-start justify-between gap-2">
      <div className="min-w-0">
        <div className="text-xs text-gris">{TIPOS[e.tipo].txt}</div>
        <h2 className="ancha font-bold text-xl truncate">{e.tipo === 'rack' ? <Rack>{codigoRack(e)}</Rack> : nombreDe(e)}</h2>
      </div>
      <div className="flex gap-1 shrink-0">
        {[[RotateCw, 'Girar 90°', () => cambiar({ rot: (e.rot + 90) % 180 })], [Copy, 'Duplicar', duplicar], [Trash2, 'Eliminar', quitar]].map(([I, t, f]) => (
          <button key={t} onClick={f} title={t} aria-label={t} className="size-10 grid place-items-center rounded-md border border-linea hover:bg-panel hover:text-tinta text-gris"><I size={17} /></button>
        ))}
      </div>
    </div>
    {avisos && <div className="rounded-lg bg-rojo/10 border border-rojo/30 p-3 text-sm space-y-1">{[...new Set(avisos)].map((a) => <p key={a} className="flex gap-2"><AlertTriangle size={16} className="text-rojo shrink-0 mt-0.5" />{a}</p>)}</div>}

    {e.tipo === 'zona' && <>
      <div className="grid grid-cols-[1fr_96px] gap-3">
        <Campo label="Nombre"><input className={inp} value={e.nombre} onChange={(ev) => cambiar({ nombre: ev.target.value })} /></Campo>
        <Campo label="Código"><input className={inp} value={e.codigo} maxLength={4} onChange={(ev) => cambiar({ codigo: ev.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') || 'Z' })} /></Campo>
      </div>
      <Campo label="Uso de la zona">
        <div className="grid grid-cols-2 gap-1.5">
          {Object.entries(USOS_ZONA).map(([k, u]) => (
            <button key={k} onClick={() => cambiar({ uso: k })} className={`flex items-center gap-2 h-9 px-2.5 rounded-md border text-sm ${e.uso === k ? 'border-etiqueta bg-panel2' : 'border-linea hover:bg-panel'}`}>
              <span className="size-3 rounded-sm" style={{ background: u.color }} />{u.txt}
            </button>
          ))}
        </div>
      </Campo>
      {g ? <>
        {e.uso !== 'baterias' && <GuardaMedidas z={e} cambiar={cambiar} />}
        <div className="rounded-xl bg-panel border border-linea p-3 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold"><Layers size={16} className="text-luz" />Tapancos y lotes</div>
          <div className="grid grid-cols-2 gap-3">
            <Campo label="Pisos (con tapancos)"><Numero value={e.pisos} min={1} max={6} step={1} entero onChange={(v) => cambiar({ pisos: v })} /></Campo>
            <Campo label="Alto por piso (m)"><Numero value={e.altoPiso} min={0.8} max={6} onChange={(v) => cambiar({ altoPiso: v })} /></Campo>
            <Campo label="Lotes a lo ancho"><Numero value={e.cols} min={1} max={20} step={1} entero onChange={(v) => cambiar({ cols: v })} /></Campo>
            <Campo label="Lotes a lo largo"><Numero value={e.filas} min={1} max={20} step={1} entero onChange={(v) => cambiar({ filas: v })} /></Campo>
            <Campo label="Alto máximo de pila (m)"><Numero value={e.altoPila || 2} min={0.5} max={6} onChange={(v) => cambiar({ altoPila: v })} /></Campo>
            <Campo label="Piezas por lote si no hay medida"><Numero value={e.capSeccion} min={1} max={999} step={1} entero onChange={(v) => cambiar({ capSeccion: v })} /></Campo>
          </div>
          {e.pisos > 1 && (
            <Campo label="Escalera para subir, por fuera de la zona">
              <div className="grid grid-cols-4 gap-1.5">
                {[['izq', 'Izquierda'], ['arriba', 'Arriba'], ['abajo', 'Abajo'], ['der', 'Derecha']].map(([k, t]) => (
                  <button key={k} onClick={() => cambiar({ escalera: k })} className={`h-9 rounded-md border text-xs font-semibold ${(e.escalera || 'der') === k ? 'border-azul bg-azul text-white' : 'border-linea hover:bg-panel2'}`}>{t}</button>
                ))}
              </div>
            </Campo>
          )}
        </div>
        <div className="rounded-lg bg-panel border border-linea p-3 text-sm">
          <div className="text-gris mb-1.5">Genera <b className="text-tinta num">{ubicacionesDe(e)}</b> ubicaciones</div>
          <div className="flex flex-wrap gap-1.5"><Rack>{codigoZona(e, 1, 1)}</Rack><span className="text-gris">…</span><Rack>{codigoZona(e, e.pisos, e.filas * e.cols)}</Rack></div>
          <div className="text-xs text-gris mt-2">Formato: bodega, zona (letra), tapanco si aplica (T1, T2…) y lote (L01…)</div>
        </div>
      </> : <p className="text-sm text-gris">Esta zona marca un área de trabajo; no genera ubicaciones.</p>}
    </>}
    {(e.tipo === 'anden' || e.tipo === 'pasillo') && <Campo label={e.tipo === 'pasillo' ? 'Nombre o letra del pasillo' : 'Nombre'}><input className={inp} value={e.nombre} onChange={(ev) => cambiar({ nombre: ev.target.value })} /></Campo>}
    {e.tipo === 'rack' && <>
      <div className="grid grid-cols-2 gap-3">
        <Campo label="Pasillo"><input className={inp} value={e.pasillo} maxLength={4} onChange={(ev) => cambiar({ pasillo: ev.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') || 'A' })} /></Campo>
        <Campo label="Número de rack"><Numero value={e.numero} min={1} step={1} entero onChange={(v) => cambiar({ numero: v })} /></Campo>
        <Campo label="Niveles"><Numero value={e.niveles} min={1} max={8} step={1} entero onChange={(v) => cambiar({ niveles: v })} /></Campo>
        <Campo label="Bahías por nivel"><Numero value={e.bahias} min={1} max={12} step={1} entero onChange={(v) => cambiar({ bahias: v })} /></Campo>
        <Campo label="Alto por nivel (m)"><Numero value={e.altoNivel} min={0.3} onChange={(v) => cambiar({ altoNivel: v })} /></Campo>
        <Campo label="Almacena">
          <select className={inp} value={e.almacenaje} onChange={(ev) => cambiar({ almacenaje: ev.target.value })}>
            {Object.entries(ALMACENAJE).map(([k, t]) => <option key={k} value={k}>{t}</option>)}
          </select>
        </Campo>
      </div>
      <div className="rounded-lg bg-panel border border-linea p-3 text-sm">
        <div className="text-gris mb-1.5">Genera <b className="text-tinta num">{e.niveles * e.bahias}</b> ubicaciones</div>
        <div className="flex flex-wrap gap-1.5"><Rack>{codigoRack(e)}-1-1</Rack><span className="text-gris">…</span><Rack>{codigoRack(e)}-{e.niveles}-{e.bahias}</Rack></div>
        <div className="text-xs text-gris mt-2">Formato: bodega, pasillo, rack, nivel (1 = abajo), bahía</div>
      </div>
    </>}
    <div>
      <div className="text-xs text-gris mb-1">Posición y medidas (metros)</div>
      <div className="grid grid-cols-2 gap-3">
        <Campo label="Desde el muro izquierdo"><Numero value={e.x} min={-5} onChange={(v) => cambiar({ x: v })} /></Campo>
        <Campo label="Desde el muro de arriba"><Numero value={e.y} min={-5} onChange={(v) => cambiar({ y: v })} /></Campo>
        <Campo label={e.tipo === 'rack' ? 'Largo' : 'Ancho'}><Numero value={e.w} min={0.3} onChange={(v) => cambiar({ w: v })} /></Campo>
        <Campo label={e.tipo === 'rack' ? 'Fondo' : 'Largo'}><Numero value={e.h} min={0.3} onChange={(v) => cambiar({ h: v })} /></Campo>
      </div>
      <p className="text-xs text-gris mt-2 num">Ocupa {c.w.toFixed(1)} × {c.h.toFixed(1)} m ({(c.w * c.h).toFixed(1)} m²){e.rot ? ', girado 90°' : ''}</p>
    </div>
  </>
}

function FormFila({ v, onCambio, onCancelar, onCrear }) {
  const set = (c) => onCambio({ ...v, ...c })
  return <>
    <div>
      <h2 className="ancha font-bold text-xl">Fila de racks</h2>
      <p className="text-sm text-gris mt-1">Crea varios racks iguales en línea desde donde soltaste. Luego ajusta cada rack.</p>
    </div>
    <div className="grid grid-cols-2 gap-3">
      <Campo label="Pasillo"><input className={inp} value={v.pasillo} maxLength={4} onChange={(e) => set({ pasillo: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') })} /></Campo>
      <Campo label="Cantidad de racks"><Numero value={v.cantidad} min={1} max={30} step={1} entero onChange={(n) => set({ cantidad: n })} /></Campo>
      <Campo label="Niveles"><Numero value={v.niveles} min={1} max={8} step={1} entero onChange={(n) => set({ niveles: n })} /></Campo>
      <Campo label="Bahías"><Numero value={v.bahias} min={1} max={12} step={1} entero onChange={(n) => set({ bahias: n })} /></Campo>
      <Campo label="Largo de cada rack (m)"><Numero value={v.largo} min={1} onChange={(n) => set({ largo: n })} /></Campo>
      <Campo label="Desde el muro de arriba (m)"><Numero value={v.y} min={0} onChange={(n) => set({ y: n })} /></Campo>
    </div>
    <div className="rounded-lg bg-panel border border-linea p-3 text-sm text-gris">
      {v.cantidad} racks, <b className="text-tinta num">{v.cantidad * v.niveles * v.bahias}</b> ubicaciones, de <Rack>{v.pasillo || '?'}-01</Rack> a <Rack>{v.pasillo || '?'}-{String(v.cantidad).padStart(2, '0')}</Rack>
    </div>
    <div className="flex gap-2">
      <button onClick={onCancelar} className="flex-1 h-11 rounded-lg border border-linea font-semibold">Cancelar</button>
      <button disabled={!v.pasillo} onClick={() => onCrear(v)} className="flex-1 h-11 rounded-lg bg-etiqueta text-negro font-bold disabled:opacity-40">Crear fila</button>
    </div>
  </>
}

const tonoCelda = (o) => (o === 0 ? 'bg-noche border-dashed' : o > 0.85 ? 'bg-rojo/25 border-rojo/50' : o > 0.6 ? 'bg-exceso/20 border-exceso/50' : 'bg-cuadre/15 border-cuadre/40')

// Celda de ubicación (bahía o sección)
const Celda = ({ x, activo, onClick, alto = 'h-14' }) => (
  <button onClick={onClick} aria-label={`${x.cod}: ${x.cant} de ${x.cap}`}
    className={`${alto} rounded-md border text-left px-1.5 py-1 transition-transform duration-150 ${tonoCelda(x.cant / x.cap)} ${activo ? 'ring-2 ring-etiqueta scale-[1.03]' : ''}`}>
    <div className="num font-bold text-sm leading-none">{x.cant}<span className="text-gris font-normal">/{x.cap}</span></div>
    <div className="num text-[11px] text-gris mt-1 truncate">{x.dot ? `DOT ${x.dot}` : x.cant ? '—' : 'Vacía'}</div>
  </button>
)

function Detalle({ k }) {
  if (!k) return <p className="text-sm text-gris">Toca una ubicación para ver qué tiene y acomodar, mover o contar.</p>
  return (
    <div className="rounded-xl bg-panel border border-linea p-4 space-y-3">
      <Rack>{k.cod}</Rack>
      {k.cant ? <>
        <div><div className="font-semibold leading-snug">{k.art.desc}</div>
          {k.arts?.length > 1
            ? <ul className="mt-1 space-y-0.5 text-sm">{k.arts.map((x) => <li key={x.art.clave} className="flex gap-2"><span className="num text-gris">{x.art.clave}</span><span className="flex-1 truncate">{x.art.desc}</span><span className="num font-semibold">{x.cant}</span></li>)}</ul>
            : <div className="num text-sm text-gris">Clave {k.art.clave}</div>}
        </div>
        <div className="flex items-center gap-3">{k.propuesto ? <span className="text-xs text-gris">Acomodo propuesto</span> : k.dot ? <Dot dot={k.dot} /> : <span className="text-xs font-semibold text-cuadre">Escaneado</span>}<span className="num font-bold">{k.cant} de {k.cap} pzas</span></div>
      </> : <p className="text-gris">Ubicación vacía. Lista para acomodar.</p>}
      <div className="grid grid-cols-3 gap-2">
        {[[PackagePlus, 'Acomodar'], [ArrowRightLeft, 'Mover'], [ClipboardCheck, 'Contar']].map(([I, t]) => (
          <button key={t} className="flex flex-col items-center gap-1 py-2.5 rounded-lg border border-linea hover:bg-panel2 text-sm"><I size={18} />{t}</button>
        ))}
      </div>
    </div>
  )
}

function CaraRack({ r, celda, setCelda }) {
  const occ = ocupacion(r)
  return <>
    <div>
      <div className="text-xs text-gris">{ALMACENAJE[r.almacenaje]}</div>
      <div className="flex items-center justify-between gap-2 mt-1">
        <Rack grande>{codigoRack(r)}</Rack>
        <div className="text-right"><div className="num text-3xl font-bold leading-none">{Math.round(occ * 100)}%</div><div className="text-xs text-gris">ocupado</div></div>
      </div>
    </div>
    {/* Frente del rack: nivel más alto arriba, como se ve parado en el pasillo */}
    <div className="rounded-xl bg-noche border border-linea p-3">
      <div className="space-y-2">
        {Array.from({ length: r.niveles }, (_, i) => r.niveles - i).map((nv) => (
          <div key={nv} className="flex items-stretch gap-2">
            <span className="w-5 num text-xs text-gris grid place-items-center">{nv}</span>
            <div className="flex-1 grid gap-1.5 border-b-4 border-etiqueta pb-1.5" style={{ gridTemplateColumns: `repeat(${r.bahias}, 1fr)` }}>
              {Array.from({ length: r.bahias }, (_, j) => <Celda key={j} x={contenido(r, nv, j + 1)} activo={celda?.[0] === nv && celda?.[1] === j + 1} onClick={() => setCelda([nv, j + 1])} />)}
            </div>
          </div>
        ))}
      </div>
      <div className="flex justify-between text-xs text-gris mt-2 pl-7 num">{Array.from({ length: r.bahias }, (_, j) => <span key={j}>Bahía {j + 1}</span>)}</div>
    </div>
    <Detalle k={celda && contenido(r, celda[0], celda[1])} />
  </>
}

// Zona de apilado vista desde arriba, piso por piso
function CaraZona({ z, celda, setCelda }) {
  const [piso, setPiso] = useState(1)
  const occ = ocupacionZona(z)
  return <>
    <div>
      <div className="text-xs text-gris">{USOS_ZONA[z.uso].txt}, apilado en piso</div>
      <div className="flex items-center justify-between gap-2 mt-1">
        <div className="min-w-0"><Rack grande>{`${SUCURSAL.clave}-${z.codigo}`}</Rack><div className="font-semibold mt-1 truncate">{z.nombre}</div></div>
        <div className="text-right"><div className="num text-3xl font-bold leading-none">{Math.round(occ * 100)}%</div><div className="text-xs text-gris">ocupado</div></div>
      </div>
    </div>
    {z.pisos > 1 && (
      <div className="flex flex-wrap gap-1.5">
        {Array.from({ length: z.pisos }, (_, i) => z.pisos - i).map((p) => (
          <button key={p} onClick={() => { setPiso(p); setCelda(null) }} className={`h-9 px-3 rounded-md border text-sm font-semibold ${piso === p ? 'bg-etiqueta text-negro border-etiqueta' : 'border-linea text-gris hover:text-tinta'}`}>
            {p === 1 ? 'Planta baja' : `Tapanco ${p - 1}`} <span className="num font-normal opacity-70">{Math.round(ocupacionZona(z, p) * 100)}%</span>
          </button>
        ))}
      </div>
    )}
    <div className="rounded-xl bg-noche border border-linea p-3">
      <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${z.cols}, 1fr)` }}>
        {Array.from({ length: z.filas * z.cols }, (_, i) => <Celda key={i} x={contenidoZona(z, piso, i + 1)} activo={celda?.[0] === piso && celda?.[1] === i + 1} onClick={() => setCelda([piso, i + 1])} alto="h-16" />)}
      </div>
      <p className="text-xs text-gris mt-2">Vista desde arriba. Cada cuadro es un lote.</p>
    </div>
    <Detalle k={celda && contenidoZona(z, celda[0], celda[1])} />
  </>
}

function ResumenOperar({ b, nUbic }) {
  const conUbic = b.elementos.filter((x) => ubicacionesDe(x))
  const occ = conUbic.length ? conUbic.reduce((s, x) => s + ocupacion(x), 0) / conUbic.length : 0
  let vacias = 0
  for (const x of conUbic) {
    if (x.tipo === 'rack') { for (let n = 1; n <= x.niveles; n++) for (let j = 1; j <= x.bahias; j++) if (!contenido(x, n, j).cant) vacias++ }
    else for (let p = 1; p <= x.pisos; p++) for (let s = 1; s <= x.filas * x.cols; s++) if (!contenidoZona(x, p, s).cant) vacias++
  }
  return <>
    <div>
      <h2 className="ancha font-bold text-xl">Operación</h2>
      <p className="text-sm text-gris mt-1">Toca una zona o un rack, en plano o en 3D, para ver qué tiene. Para cambiar el diseño, vuelve a Diseñar.</p>
    </div>
    <div className="grid grid-cols-2 gap-2">
      <div className="rounded-lg bg-panel border border-linea p-3"><div className="num text-3xl font-bold">{Math.round(occ * 100)}%</div><div className="text-xs text-gris">Ocupación general</div></div>
      <div className="rounded-lg bg-panel border border-linea p-3"><div className="num text-3xl font-bold">{vacias}<span className="text-gris text-lg">/{nUbic}</span></div><div className="text-xs text-gris">Ubicaciones vacías</div></div>
    </div>
    <div>
      <div className="text-xs text-gris mb-2">Color en el plano</div>
      <ul className="space-y-1.5 text-sm">
        {[['#3BA3E6', 'Menos de 25 %'], ['#2FD38A', '25 a 60 %'], ['#FFB020', '60 a 85 %'], ['#F23B3B', 'Más de 85 %: casi lleno']].map(([c, t]) => (
          <li key={t} className="flex items-center gap-2"><span className="size-3.5 rounded-sm" style={{ background: c }} />{t}</li>
        ))}
      </ul>
    </div>
  </>
}

// Qué medidas guarda una zona y cuánto cabe de cada una (docs/06)
function GuardaMedidas({ z, cambiar }) {
  const g = z.guardaMedidas || { tipo: 'cualquiera', valores: [] }
  const [txt, setTxt] = useState('')
  const exist = existenciaPorMedida()
  const rines = [...new Set(exist.map((m) => m.rin).filter(Boolean))].sort((a, b) => a - b)
  const set = (c) => cambiar({ guardaMedidas: { ...g, ...c } })
  const alternar = (v) => set({ valores: g.valores.includes(v) ? g.valores.filter((x) => x !== v) : [...g.valores, v] })
  const chip = (v, t, activo) => (
    <button key={v} onClick={() => alternar(v)} className={`h-8 px-2.5 rounded-md border text-xs font-semibold num ${activo ? 'bg-azul text-white border-azul' : 'border-linea hover:bg-panel2'}`}>{t}</button>
  )
  // Medidas reales que entran en esta zona, para mostrar capacidad contra existencia
  const muestra = exist.filter((m) => acepta(z, m.art) > 0).slice(0, 6)
  return (
    <div className="rounded-xl bg-panel border border-linea p-3 space-y-3">
      <div className="text-sm font-semibold">Qué medidas guarda</div>
      <div className="grid grid-cols-2 gap-1.5">
        {[['cualquiera', 'Cualquiera (desborde)'], ['rin', 'Por rin'], ['medida', 'Medidas exactas'], ['familia', 'Por familia']].map(([k, t]) => (
          <button key={k} onClick={() => cambiar({ guardaMedidas: { tipo: k, valores: [] } })} className={`h-9 rounded-md border text-xs font-semibold ${g.tipo === k ? 'border-etiqueta bg-etiqueta text-negro' : 'border-linea hover:bg-panel2'}`}>{t}</button>
        ))}
      </div>
      {g.tipo === 'rin' && <div className="flex flex-wrap gap-1.5">{rines.map((r) => chip(r, `R${r}`, g.valores.includes(r)))}</div>}
      {g.tipo === 'familia' && <div className="flex flex-wrap gap-1.5">{Object.entries(FAMILIAS).map(([k, f]) => chip(k, f.txt, g.valores.includes(k)))}</div>}
      {g.tipo === 'medida' && <>
        <form onSubmit={(ev) => { ev.preventDefault(); const v = txt.trim().toUpperCase(); if (v && !g.valores.includes(v)) set({ valores: [...g.valores, v] }); setTxt('') }} className="flex gap-1.5">
          <input list="medidas-exist" value={txt} onChange={(ev) => setTxt(ev.target.value)} placeholder="205/55R16" className={inp} aria-label="Agregar medida" />
          <button className="h-10 px-3 rounded-md bg-azul text-white text-sm font-semibold">Agregar</button>
          <datalist id="medidas-exist">{exist.slice(0, 200).map((m) => <option key={m.medida} value={m.medida}>{m.pzas} pzas</option>)}</datalist>
        </form>
        <div className="flex flex-wrap gap-1.5">{g.valores.map((v) => chip(v, `${v} ✕`, true))}</div>
      </>}
      {g.tipo === 'cualquiera' && <p className="text-xs text-gris">Recibe lo que no tiene lugar propio. Conviene tener al menos una zona de desborde.</p>}
      {muestra.length > 0 && (
        <div className="text-xs">
          <div className="grid grid-cols-[1fr_auto_auto] gap-x-3 gap-y-1 num">
            <span className="text-gris">Medida</span><span className="text-gris text-right">Cabe aquí</span><span className="text-gris text-right">Existencia</span>
            {muestra.map((m) => {
              const cap = capacidadZona(z, m.medida)
              return [<span key={m.medida + 'a'} className="font-semibold">{m.medida}</span>,
                <span key={m.medida + 'b'} className="text-right">{cap.toLocaleString('es-MX')} <span className="text-gris">({capacidadSeccion(z, m.medida)}/lote)</span></span>,
                <span key={m.medida + 'c'} className={`text-right font-semibold ${m.pzas > cap ? 'text-rojo' : 'text-cuadre'}`}>{m.pzas.toLocaleString('es-MX')}</span>]
            })}
          </div>
          <p className="text-gris mt-1.5">Capacidad calculada con el diámetro y el ancho de cada medida, en pilas acostadas.</p>
        </div>
      )}
    </div>
  )
}

// Cobertura de la bodega: cada medida en existencia contra el espacio que le da el diseño
function Cobertura({ b, onSel }) {
  const filas = cobertura(b)
  if (!filas.length || !b.elementos.some(guarda)) return null
  const sinLugar = filas.filter((f) => !f.zonas.length)
  const pzSin = sinLugar.reduce((s, f) => s + f.pzas, 0)
  return (
    <section>
      <h2 className="ancha font-bold text-lg mb-1">Acomodo por medida</h2>
      <p className="text-sm text-gris mb-2 num">{filas.length} medidas en existencia; {sinLugar.length} sin zona propia ({pzSin.toLocaleString('es-MX')} pzas) irían a desborde.</p>
      <ul className="rounded-lg border border-linea divide-y divide-linea text-sm bg-panel">
        {filas.slice(0, 12).map((f) => {
          const ok = f.zonas.length && f.capacidad >= f.pzas
          return (
            <li key={f.medida} className="grid grid-cols-[1fr_auto] gap-2 px-3 py-2">
              <div className="min-w-0">
                <div className="num font-bold">{f.medida} <span className="font-normal text-gris">{f.pzas.toLocaleString('es-MX')} pzas</span></div>
                <div className="text-xs text-gris truncate">{f.zonas.length ? `Zonas ${f.zonas.join(', ')}, caben ${f.capacidad.toLocaleString('es-MX')}` : f.desborde.length ? `Sin zona propia: desborde ${f.desborde.join(', ')}` : 'Sin lugar en el diseño'}</div>
              </div>
              <span className={`self-center text-xs font-semibold px-2 py-0.5 rounded ${ok ? 'bg-cuadre/10 text-cuadre' : f.zonas.length ? 'bg-rojo/10 text-rojo' : 'bg-exceso/10 text-exceso'}`}>{ok ? 'Cabe' : f.zonas.length ? 'Falta espacio' : 'Sin zona'}</span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

// Diseño automático: genera el área de trabajo con las mismas reglas del diseño a mano y explica qué hizo
function AutoResumen({ b }) {
  const generar = async () => {
    if (b.elementos.length && !(await confirmar({ etiqueta: 'Área de trabajo', titulo: 'Generar diseño automático', mensaje: `Se arma ${b.clave} con el inventario real y las medidas de la nave (${b.ancho} × ${b.largo} m).`, puntos: ['Zonas por medida y rin, con espacio para la existencia más 15 %', 'Pasillos, recepción, embarque y baterías lejos de la llanta', 'Reemplaza el diseño actual; si te arrepientes, usa Deshacer'], aceptar: 'Generar diseño', icono: Sparkles }))) return
    const { elementos, resumen } = disenarAutomatico(b)
    setBodega((s) => ({ ...s, elementos, auto: resumen }))
  }
  const r = b.auto
  return (
    <section className="rounded-xl border border-azul/30 bg-azul/5 p-3.5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="ancha font-bold text-lg flex items-center gap-2"><Sparkles size={18} className="text-luz" />Diseño automático</h2>
        <button onClick={generar} className="h-9 px-3 rounded-lg bg-azul text-white text-sm font-semibold">{r ? 'Volver a generar' : 'Generar'}</button>
      </div>
      {!r ? <p className="text-sm text-gris">Arma zonas por medida, pasillos, recepción, embarque y baterías con el inventario real y las medidas de la nave.</p>
        : r.error ? <p className="text-sm text-rojo">{r.error}</p> : <>
          <ul className="text-sm divide-y divide-linea">
            {r.grupos.map((g) => (
              <li key={g.nombre} className="flex justify-between gap-2 py-1.5">
                <span><b>{g.nombre}</b> <span className="text-gris">{g.zonas.join(', ') || 'sin espacio'}</span></span>
                <span className={`num ${g.asignadas < g.secciones ? 'text-rojo' : 'text-gris'}`}>{g.pzas.toLocaleString('es-MX')} pzas, {g.asignadas < g.secciones ? `${g.asignadas} de ${g.secciones}` : g.secciones} lotes</span>
              </li>
            ))}
          </ul>
          {r.faltan > 0 ? <p className="text-sm rounded-lg bg-rojo/10 border border-rojo/30 p-2.5">No cupo todo: faltan <b className="num">{r.faltan}</b> lotes. Agranda la nave o agrega tapancos a las zonas más llenas.</p>
            : <p className="text-sm text-cuadre font-semibold flex gap-1.5"><Check size={16} />Cabe todo el inventario con 15 % de holgura.</p>}
          {r.sinDesborde && <p className="text-sm text-exceso">No quedó espacio para una zona de desborde.</p>}
        </>}
    </section>
  )
}
