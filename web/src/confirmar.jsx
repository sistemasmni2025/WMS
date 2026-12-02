// Ventana de confirmación propia para toda la plataforma (en lugar del confirm() del navegador).
// Uso: if (await confirmar({ titulo, mensaje, puntos: ['…'], aceptar: 'Generar', icono: Sparkles, peligro })) { … }
import { useEffect, useRef, useSyncExternalStore } from 'react'
import { AlertTriangle, CheckCircle2, HelpCircle, X } from 'lucide-react'

let actual = null
const subs = new Set()
const avisar = () => subs.forEach((f) => f())

export function confirmar(opciones) {
  return new Promise((resolver) => {
    actual?.resolver(false) // si había otra abierta, se cancela
    actual = { aceptar: 'Aceptar', cancelar: 'Cancelar', ...opciones, resolver }
    avisar()
  })
}
const cerrar = (valor) => { const a = actual; actual = null; avisar(); a?.resolver(valor) }

// Banda de rodamiento de llanta: textura del encabezado
const Banda = () => (
  <svg aria-hidden="true" className="absolute inset-0 w-full h-full opacity-[.13]" preserveAspectRatio="none" viewBox="0 0 400 140">
    {Array.from({ length: 12 }, (_, i) => <path key={i} d={`M${i * 40 - 30} 160 L${i * 40 + 10} 70 L${i * 40 - 30} -20`} fill="none" stroke="#fff" strokeWidth="13" strokeLinejoin="round" />)}
  </svg>
)

export function Confirmador() {
  const c = useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => actual)
  const boton = useRef(null)
  useEffect(() => {
    if (!c) return
    boton.current?.focus()
    const f = (e) => { if (e.key === 'Escape') cerrar(false) }
    addEventListener('keydown', f)
    return () => removeEventListener('keydown', f)
  }, [c])
  if (!c) return null
  const I = c.icono || (c.peligro ? AlertTriangle : HelpCircle)
  const tono = c.peligro
    ? { banda: 'bg-[linear-gradient(135deg,#e5483c_0%,#b3221a_100%)]', icono: 'text-rojo', boton: 'bg-rojo text-white shadow-[0_10px_24px_-10px_rgba(217,45,32,.8)]', punto: 'text-gris' }
    : { banda: 'bg-[linear-gradient(135deg,#2f63b8_0%,#1b3c7d_100%)]', icono: 'text-luz', boton: 'bg-etiqueta text-negro shadow-[0_10px_24px_-10px_rgba(200,170,0,.9)]', punto: 'text-cuadre' }
  return (
    <div className="fixed inset-0 z-[60] grid place-items-center p-4 bg-[rgba(10,22,46,.55)] backdrop-blur-md conf-fondo" onClick={() => cerrar(false)}>
      <div role="alertdialog" aria-modal="true" aria-labelledby="conf-titulo" aria-describedby="conf-msg" onClick={(e) => e.stopPropagation()}
        className="conf-caja relative w-full max-w-lg rounded-[28px] bg-panel overflow-hidden shadow-[0_40px_90px_-25px_rgba(10,22,46,.75)] ring-1 ring-white/40">
        {/* Encabezado con la marca: degradado, banda de rodamiento y el ícono de la acción */}
        <div className={`relative h-36 ${tono.banda}`}>
          <Banda />
          <button onClick={() => cerrar(false)} className="absolute top-3 right-3 size-9 grid place-items-center rounded-full text-white/80 hover:text-white hover:bg-white/15" aria-label="Cerrar"><X size={18} /></button>
          <div className="absolute left-1/2 -bottom-11 -translate-x-1/2">
            <span className="conf-anillo absolute inset-0 rounded-full bg-white/50" />
            <span className="relative size-[88px] grid place-items-center rounded-full bg-white shadow-[0_14px_30px_-10px_rgba(10,22,46,.55)] ring-[6px] ring-white/70">
              <I size={38} strokeWidth={2.2} className={tono.icono} />
            </span>
          </div>
        </div>

        <div className="px-6 md:px-8 pt-16 pb-6 text-center">
          {c.etiqueta && <div className="text-xs font-bold text-gris mb-1">{c.etiqueta}</div>}
          <h2 id="conf-titulo" className="ancha font-extrabold text-2xl md:text-[28px] leading-tight text-balance">{c.titulo}</h2>
          {c.mensaje && <p id="conf-msg" className="text-gris text-[15px] mt-2 max-w-sm mx-auto text-pretty">{c.mensaje}</p>}
          {c.puntos?.length > 0 && (
            <ul className="mt-5 text-left rounded-2xl bg-panel2/70 border border-linea p-4 space-y-2.5">
              {c.puntos.map((p) => (
                <li key={p} className="flex gap-2.5 text-sm"><CheckCircle2 size={18} className={`shrink-0 mt-0.5 ${tono.punto}`} /><span>{p}</span></li>
              ))}
            </ul>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3 px-6 md:px-8 pb-7">
          <button onClick={() => cerrar(false)} className="h-12 rounded-xl border-2 border-linea font-bold text-gris hover:text-tinta hover:border-gris/40 transition-colors duration-150">{c.cancelar}</button>
          <button ref={boton} onClick={() => cerrar(true)} className={`h-12 rounded-xl font-extrabold text-[15px] transition-transform duration-150 hover:-translate-y-0.5 active:translate-y-0 ${tono.boton}`}>{c.aceptar}</button>
        </div>
      </div>
    </div>
  )
}
