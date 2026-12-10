import { Fragment, useEffect, useRef, useState } from 'react'
import logoNieto from './assets/logo_nieto.png'
import logoN from './assets/logo_n.png'
import { Confirmador } from './confirmar'
import { RelojLateral } from './reloj'
import { Boxes, ArrowLeftRight, Search, CalendarDays, Truck, Menu, X, ChevronsUpDown, Check, Orbit, MapPinned } from 'lucide-react'
import { ENTRADAS, SALIDAS, SUCURSAL, USUARIO, HAY_REALES, cambiarSucursal, SUCURSALES_REALES } from './data'
import Tablero from './screens/Tablero'
import Documentos from './screens/Documentos'
import Cotejo from './screens/Cotejo'
import Inventario from './screens/Inventario'
import Bodega from './screens/Bodega'
import Traspasos, { SeguimientoTraspaso } from './screens/Traspasos'
import Etiquetas from './screens/Etiquetas'
import Agenda from './screens/Agenda'
import Carrusel from './screens/Carrusel'
import Gps from './screens/Gps'

const NAV = [
  { ruta: 'tablero', txt: 'Almacén virtual', icono: Boxes, tambien: ['conteos', 'bodega', 'etiquetas'] }, // lienzo 3D, levantamiento y conteos
  { ruta: 'agenda', txt: 'Agenda de trabajo', icono: CalendarDays }, // el Área de trabajo se abre desde el Almacén virtual
  { ruta: 'entradas', txt: 'Movimientos', icono: ArrowLeftRight, tambien: ['salidas'] }, // entradas y salidas en pestañas
  { ruta: 'inventario', txt: 'Inventario', icono: Search },
  { ruta: 'traspasos', txt: 'Traslados y Traspasos', icono: Truck },
  { ruta: 'carrusel', txt: 'Carrusel', icono: Orbit }, // existencia de toda la red y cuándo llega (fase 1: consulta)
  { ruta: 'gps', txt: 'GPS', icono: MapPinned }, // dónde está cada unidad en este momento
]
const BARRA_MOVIL = ['tablero', 'agenda', 'entradas', 'inventario']

const leerRuta = () => (location.hash.replace(/^#\/?/, '') || 'tablero').split('/')

// Cada bodega o sucursal con sus propios datos leídos del ERP y su propio diseño del área de trabajo.
// Lista propia en vez del <select> nativo, que se ve sin estilo sobre la barra azul.
function SelectorBodega({ clase = '' }) {
  const [abierto, setAbierto] = useState(false)
  const [foco, setFoco] = useState(0)
  const caja = useRef(null)
  const lista = HAY_REALES ? SUCURSALES_REALES : [SUCURSAL]
  const actual = lista.findIndex((x) => x.clave === SUCURSAL.clave)

  useEffect(() => {
    if (!abierto) return
    const fuera = (e) => { if (!caja.current?.contains(e.target)) setAbierto(false) }
    addEventListener('pointerdown', fuera)
    return () => removeEventListener('pointerdown', fuera)
  }, [abierto])
  useEffect(() => { if (abierto) caja.current?.querySelector(`[data-i="${foco}"]`)?.scrollIntoView({ block: 'nearest' }) }, [abierto, foco])

  const elegir = (x) => { setAbierto(false); if (x.clave !== SUCURSAL.clave) cambiarSucursal(x.clave) }
  const tecla = (e) => {
    if (!abierto && ['Enter', ' ', 'ArrowDown', 'ArrowUp'].includes(e.key)) { e.preventDefault(); setFoco(Math.max(0, actual)); setAbierto(true); return }
    if (!abierto) return
    if (e.key === 'Escape') { e.preventDefault(); setAbierto(false) }
    else if (e.key === 'ArrowDown') { e.preventDefault(); setFoco((f) => Math.min(lista.length - 1, f + 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setFoco((f) => Math.max(0, f - 1)) }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); elegir(lista[foco]) }
  }

  return (
    <div ref={caja} className={`relative z-40 ${clase}`} onKeyDown={tecla}>
      <button type="button" disabled={!HAY_REALES} aria-haspopup="listbox" aria-expanded={abierto} onClick={() => { setFoco(Math.max(0, actual)); setAbierto((a) => !a) }}
        className={`w-full text-left rounded-lg border px-3 py-2 transition-colors ${abierto ? 'bg-white/20 border-white/40' : 'bg-white/10 border-white/15 hover:bg-white/15'}`}>
        <span className="block text-[11px] text-white/70">Bodega o sucursal</span>
        <span className="block font-semibold text-white pr-6 truncate">{SUCURSAL.clave} {SUCURSAL.nombre}</span>
        <ChevronsUpDown size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-white/70" />
      </button>
      {abierto && (
        <ul role="listbox" aria-label="Bodega o sucursal" className="absolute left-0 right-0 mt-1.5 max-h-[min(60vh,440px)] overflow-y-auto rounded-xl bg-white p-1.5 shadow-[0_18px_40px_-12px_rgba(15,30,61,.55)] ring-1 ring-black/5">
          {lista.map((x, i) => {
            const sel = x.clave === SUCURSAL.clave
            const bodega = /^Bodega/.test(x.nombre), grupo = i === 0 || /^Bodega/.test(lista[i - 1].nombre) !== bodega
            return (
              <Fragment key={x.clave}>
              {grupo && <li role="presentation" className="px-2 pt-2.5 pb-1 text-[11px] font-bold tracking-wide text-gris">{bodega ? 'Bodegas' : 'Sucursales'}</li>}
              <li data-i={i} role="option" aria-selected={sel} onPointerEnter={() => setFoco(i)} onClick={() => elegir(x)}
                className={`flex items-center gap-2.5 min-h-10 py-1.5 px-2 rounded-lg cursor-pointer text-[15px] leading-tight ${i === foco ? 'bg-panel2' : ''} ${sel ? 'text-azul font-bold' : 'text-tinta'}`}>
                <span className={`num shrink-0 w-12 text-center text-[11px] font-bold rounded-md py-0.5 ${sel ? 'bg-azul text-white' : 'bg-panel2 text-gris'}`}>{x.clave}</span>
                <span className="flex-1">{x.nombre}</span>
                {sel && <Check size={16} className="shrink-0" />}
              </li>
              </Fragment>
            )
          })}
        </ul>
      )}
    </div>
  )
}

export default function App() {
  const [ruta, setRuta] = useState(leerRuta)
  const [menu, setMenu] = useState(false)
  const [docs, setDocs] = useState({ entradas: ENTRADAS, salidas: SALIDAS })

  useEffect(() => {
    const f = () => { setRuta(leerRuta()); setMenu(false); window.scrollTo(0, 0) }
    addEventListener('hashchange', f)
    return () => removeEventListener('hashchange', f)
  }, [])

  const [seccion, folio] = ruta
  const actualizarDoc = (tipo, doc) => setDocs((d) => ({ ...d, [tipo]: d[tipo].map((x) => (x.folio === doc.folio ? doc : x)) }))

  let pantalla
  if ((seccion === 'entradas' || seccion === 'salidas') && folio) {
    const doc = docs[seccion].find((d) => d.folio === folio)
    pantalla = doc ? <Cotejo key={folio} tipo={seccion} doc={doc} onCambio={(d) => actualizarDoc(seccion, d)} /> : <p>No existe el documento {folio}.</p>
  } else if (seccion === 'entradas' || seccion === 'salidas') pantalla = <Documentos key={seccion} tipo={seccion} docs={docs[seccion]} todos={docs} />
  else if (seccion === 'inventario') pantalla = <Inventario />
  else if (seccion === 'bodega') pantalla = <Bodega />
  else if (seccion === 'etiquetas') pantalla = <Etiquetas />
  else if (seccion === 'agenda') pantalla = <Agenda />
  else if (seccion === 'carrusel') pantalla = <Carrusel />
  else if (seccion === 'gps') pantalla = <Gps elegida={folio} />
  else if (seccion === 'traspasos') pantalla = folio ? <SeguimientoTraspaso key={folio} clave={folio} /> : <Traspasos />
  else pantalla = <Tablero docs={docs} />
  const completa = seccion === 'bodega' // el área de trabajo usa toda la pantalla

  const Enlace = ({ n, compacto, lateral }) => {
    const activo = seccion === n.ruta || !!n.tambien?.includes(seccion)
    const I = n.icono
    return compacto ? (
      <a href={`#/${n.ruta}`} className={`flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium ${activo ? 'text-azul font-bold' : 'text-gris'}`} aria-current={activo ? 'page' : undefined}>
        <I size={22} strokeWidth={activo ? 2.4 : 1.8} />{n.txt.split(' ')[0]}
      </a>
    ) : (
      <a href={`#/${n.ruta}`} aria-current={activo ? 'page' : undefined} title={n.txt}
        className={`group relative flex items-center gap-3 h-11 px-3.5 rounded-xl text-[15px] transition-colors duration-150 ${lateral ? 'justify-center xl:justify-start' : ''} ${activo ? 'bg-white text-azul font-bold shadow-lg shadow-black/15' : 'text-white/80 hover:text-white hover:bg-white/10'}`}>
        {activo && <span className="absolute -left-3 xl:-left-4 top-2.5 bottom-2.5 w-1.5 rounded-r bg-etiqueta" />}
        <I size={19} strokeWidth={activo ? 2.4 : 1.9} className="shrink-0" /><span className={lateral ? 'hidden xl:inline' : ''}>{n.txt}</span>
      </a>
    )
  }
  // Logo oficial de Multillantas Nieto sobre tarjeta blanca (su azul y rojo no contrastan sobre el azul de la barra)
  const Marca = ({ compacta }) => (
    <div className={`flex items-center gap-3 ${compacta ? 'justify-center xl:justify-start' : ''}`}>
      <div className={`rounded-xl bg-white shadow-lg shadow-black/20 ${compacta ? 'p-1.5 xl:px-3 xl:py-2' : 'px-3 py-1.5'}`}>
        <img src={logoN} alt="Multillantas Nieto" className={`size-9 ${compacta ? 'xl:hidden' : 'hidden'}`} />
        <img src={logoNieto} alt="Multillantas Nieto" className={`h-9 w-auto ${compacta ? 'hidden xl:block' : ''}`} />
      </div>
      <span className={`ancha font-extrabold text-sm tracking-wide rounded-md bg-etiqueta text-negro px-2 py-1 ${compacta ? 'hidden xl:inline' : ''}`}>WMS</span>
    </div>
  )

  return (
    <div className="min-h-full md:pl-20 xl:pl-64">
      <Confirmador />
      <aside className="hidden md:flex fixed inset-y-0 left-0 w-20 xl:w-64 flex-col p-3 xl:p-4 gap-1 text-white z-30 overflow-hidden bg-[linear-gradient(180deg,#2d5cad_0%,#27509b_45%,#1b3c7d_100%)] shadow-[4px_0_24px_-12px_rgba(15,30,61,.5)]">
        {/* Banda de rodamiento: decoración al pie de la barra */}
        <svg aria-hidden="true" className="absolute -bottom-6 -left-10 w-[340px] h-56 opacity-[.07] pointer-events-none" viewBox="0 0 340 220">
          {Array.from({ length: 9 }, (_, i) => <path key={i} d={`M${i * 42 - 40} 220 L${i * 42} 120 L${i * 42 + 40} 220`} fill="none" stroke="#fff" strokeWidth="14" strokeLinejoin="round" />)}
        </svg>
        <div className="relative px-1 pt-1 pb-5"><Marca compacta /></div>
        <SelectorBodega clase="hidden xl:block mb-4" />
        {NAV.map((n) => <Enlace key={n.ruta} n={n} lateral />)}
        <div className="relative mt-auto space-y-3">
          <RelojLateral />
        <div className="flex items-center gap-3 px-2 pt-4 border-t border-white/15" title={USUARIO.nombre}>
          <div className="size-9 rounded-full bg-etiqueta text-negro grid place-items-center font-bold text-sm">JA</div>
          <div className="hidden xl:block text-sm leading-tight"><div className="font-semibold">{USUARIO.nombre}</div><div className="text-white/70 text-xs">{SUCURSAL.clave} {SUCURSAL.nombre}</div></div>
        </div>
        </div>
      </aside>

      <header className="md:hidden sticky top-0 z-30 bg-[linear-gradient(90deg,#2d5cad,#1b3c7d)] text-white px-4 py-2.5 flex items-center justify-between">
        <Marca />
        <button onClick={() => setMenu(true)} className="p-2 -mr-2" aria-label="Abrir menú"><Menu /></button>
      </header>

      {menu && (
        <div className="md:hidden fixed inset-0 z-50 bg-azul text-white p-4 flex flex-col gap-1">
          <div className="flex justify-between items-center mb-4"><Marca /><button onClick={() => setMenu(false)} className="p-2" aria-label="Cerrar menú"><X /></button></div>
          {NAV.map((n) => <Enlace key={n.ruta} n={n} />)}
          <SelectorBodega clase="mt-4" />
        </div>
      )}

      <main className={completa ? 'pb-20 md:pb-0' : 'px-4 md:px-8 py-5 md:py-8 pb-24 md:pb-10 max-w-[1440px]'}>{pantalla}</main>

      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-xl border-t border-linea grid grid-cols-5 pb-[env(safe-area-inset-bottom)]">
        {NAV.filter((n) => BARRA_MOVIL.includes(n.ruta)).map((n) => <Enlace key={n.ruta} n={n} compacto />)}
        <button onClick={() => setMenu(true)} className="flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium text-gris"><Menu size={22} strokeWidth={1.8} />Más</button>
      </nav>
    </div>
  )
}
