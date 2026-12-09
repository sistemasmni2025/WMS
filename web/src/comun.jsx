import { ArrowLeft, ChevronLeft, ChevronRight } from 'lucide-react'
import { edadDot } from './data'

export const Rack = ({ children, grande }) => (
  <span className={`rack ${grande ? 'text-3xl md:text-4xl px-3' : 'text-sm'}`}>{children}</span>
)

// DOT: semana/año de fabricación. Se pinta según antigüedad (24/36 meses).
export function Dot({ dot }) {
  if (!dot) return <span className="text-sm text-gris">Sin DOT</span>
  const m = edadDot(dot)
  const tono = m > 36 ? 'text-rojo border-rojo' : m > 24 ? 'text-exceso border-exceso' : 'text-tinta border-linea'
  return (
    <span className={`num inline-flex items-baseline gap-1 border rounded px-1.5 text-sm ${tono}`} title={`Fabricada hace ${m} meses`}>
      <span className="font-bold">DOT {dot}</span>
      <span className="text-xs opacity-75">{m} m</span>
    </span>
  )
}

export function estadoLinea(l) {
  if (l.fisico === l.virtual) return 'cuadra'
  if (l.fisico > l.virtual) return 'sobra'
  return l.fisico === 0 ? 'pendiente' : 'falta'
}

export const ESTILO = {
  cuadra: { txt: 'Cuadra', color: 'text-cuadre', borde: 'border-l-cuadre', fondo: 'bg-cuadre' },
  falta: { txt: 'Falta', color: 'text-rojo', borde: 'border-l-rojo', fondo: 'bg-rojo' },
  sobra: { txt: 'Sobra', color: 'text-exceso', borde: 'border-l-exceso', fondo: 'bg-exceso' },
  pendiente: { txt: 'Sin escanear', color: 'text-gris', borde: 'border-l-linea', fondo: 'bg-linea' },
}

export function resumen(doc) {
  const virtual = doc.lineas.reduce((s, l) => s + l.virtual, 0)
  const fisico = doc.lineas.reduce((s, l) => s + l.fisico, 0)
  const difs = doc.lineas.filter((l) => l.fisico !== l.virtual && l.fisico > 0).length
  const pend = doc.lineas.filter((l) => l.fisico === 0 && l.virtual > 0).length
  return { virtual, fisico, difs, pend }
}

// Barra virtual vs físico: el tramo lleno es lo escaneado; si sobra, se marca en ámbar
export function BarraCotejo({ virtual, fisico, alto = 'h-2' }) {
  const pct = virtual ? Math.min(fisico / virtual, 1) * 100 : 0
  const sobra = fisico > virtual
  return (
    <div className={`w-full ${alto} bg-linea rounded-full overflow-hidden`} role="img" aria-label={`${fisico} de ${virtual} piezas`}>
      <div className={`h-full ${sobra ? 'bg-exceso' : pct === 100 ? 'bg-cuadre' : 'bg-azul'}`} style={{ width: `${pct}%` }} />
    </div>
  )
}

export function EstadoDoc({ estado }) {
  const map = {
    'En cotejo': 'bg-azul text-white', Surtiendo: 'bg-azul text-white',
    'Por recibir': 'bg-papel text-tinta border border-linea', 'Por surtir': 'bg-papel text-tinta border border-linea',
    'Cerrada con diferencia': 'bg-rojo/10 text-rojo', 'Recibido con diferencia': 'bg-rojo/10 text-rojo',
    Entregada: 'bg-cuadre/10 text-cuadre', Cerrado: 'bg-cuadre/10 text-cuadre', 'Por aprobar': 'bg-etiqueta text-negro',
    'En tránsito': 'bg-azul/10 text-luz', Programado: 'bg-papel text-gris border border-linea',
    'Recibido en ERP': 'bg-exceso/10 text-exceso', 'Enviado en ERP': 'bg-exceso/10 text-exceso', Recibido: 'bg-cuadre/10 text-cuadre', Cancelado: 'bg-linea text-gris', Generado: 'bg-papel text-gris border border-linea',
  }
  return <span className={`text-xs font-semibold px-2 py-0.5 rounded whitespace-nowrap ${map[estado] || 'bg-linea'}`}>{estadoVisible(estado)}</span>
}

export const Titulo = ({ children, sub, accion }) => (
  <div className="flex flex-wrap items-end justify-between gap-3 mb-5">
    <div>
      <h1 className="ancha font-extrabold text-3xl md:text-4xl leading-none">{children}</h1>
      {sub && <p className="text-gris mt-1.5">{sub}</p>}
    </div>
    {accion}
  </div>
)

// Paginador (mismo patrón que Stock Nieto): 1 … 4 5 [6] 7 8 … 56
function paginas(actual, total) {
  const lista = [...new Set([1, total, actual - 2, actual - 1, actual, actual + 1, actual + 2])].filter((p) => p >= 1 && p <= total).sort((a, b) => a - b)
  const out = []
  lista.forEach((p, k) => { if (k && p - lista[k - 1] > 1) out.push(`…${p}`); out.push(p) })
  return out
}
export function Paginador({ pagina, total, porPagina, onPagina }) {
  const totalPag = Math.max(1, Math.ceil(total / porPagina))
  if (totalPag <= 1) return null
  const desde = (pagina - 1) * porPagina + 1, hasta = Math.min(pagina * porPagina, total)
  const b = 'min-w-10 h-10 px-2 rounded-xl border text-sm font-semibold num inline-flex items-center justify-center transition-colors disabled:opacity-40'
  return (
    <nav aria-label="Páginas" className="flex flex-wrap items-center justify-between gap-3 mt-5">
      <span className="text-sm text-gris num">{desde.toLocaleString('es-MX')}–{hasta.toLocaleString('es-MX')} de {total.toLocaleString('es-MX')}</span>
      <div className="flex flex-wrap gap-1.5">
        <button className={`${b} bg-white border-linea hover:border-azul`} disabled={pagina === 1} onClick={() => onPagina(pagina - 1)} aria-label="Página anterior"><ChevronLeft size={18} /></button>
        {paginas(pagina, totalPag).map((p) => (typeof p === 'string'
          ? <span key={p} className="w-6 self-center text-center text-gris">…</span>
          : <button key={p} className={`${b} ${p === pagina ? 'bg-azul text-white border-azul' : 'bg-white border-linea hover:border-azul'}`} aria-current={p === pagina ? 'page' : undefined} onClick={() => onPagina(p)}>{p}</button>))}
        <button className={`${b} bg-white border-linea hover:border-azul`} disabled={pagina === totalPag} onClick={() => onPagina(pagina + 1)} aria-label="Página siguiente"><ChevronRight size={18} /></button>
      </div>
    </nav>
  )
}

// "Regresar" vuelve a la pantalla de donde llegó el usuario (no siempre a la misma lista) y dice cuál es.
// Se lleva la pila de pantallas visitadas dentro de la plataforma; si se abrió directo un enlace, va a la de por defecto.
const pila = []
const anotar = () => { const h = location.hash || '#/tablero'; if (pila.at(-1) !== h) pila.push(h); if (pila.length > 50) pila.shift() }
anotar()
addEventListener('hashchange', anotar)
const NOMBRES = { tablero: 'Almacén virtual', agenda: 'Agenda de trabajo', bodega: 'Área de trabajo', entradas: 'Entradas', salidas: 'Salidas', inventario: 'Inventario', traspasos: 'Traslados y Traspasos', etiquetas: 'Etiquetas', carrusel: 'Carrusel' }
const nombreRuta = (h) => { const [sec, f] = h.replace(/^#\/?/, '').split('/'); return f ? decodeURIComponent(f).replace(/^[se]-/, '') : NOMBRES[sec] || 'Regresar' }

export function Regresar({ porDefecto, texto, className = 'mb-3' }) {
  const previa = pila.length >= 2 ? pila[pila.length - 2] : null
  const ir = (e) => {
    if (!previa) return // abierto directo: el enlace lleva a la pantalla de por defecto
    e.preventDefault()
    pila.pop() // la actual; al volver, la anterior ya está arriba y no se duplica
    history.back()
  }
  return (
    <a href={previa || porDefecto} onClick={ir} className={`inline-flex items-center gap-1.5 text-luz font-semibold ${className}`}>
      <ArrowLeft size={18} />{previa ? nombreRuta(previa) : texto}
    </a>
  )
}

// Estados como los ve el usuario (los nombres internos de los datos no se muestran)
export const estadoVisible = (s) => String(s ?? '').replace(/ en ERP$/, '')
console.assert(estadoVisible('Recibido en ERP') === 'Recibido' && estadoVisible('Por recibir') === 'Por recibir')
