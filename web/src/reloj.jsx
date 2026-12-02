// Reloj en vivo de la plataforma: va en la barra lateral para que se vea en todas las pantallas
import { useEffect, useState } from 'react'

export function useAhora() {
  const [ahora, setAhora] = useState(() => new Date())
  useEffect(() => { const t = setInterval(() => setAhora(new Date()), 1000); return () => clearInterval(t) }, [])
  return ahora
}

// Formato de 12 horas: "01:48:29" y aparte "p. m." para poder darle otro tamaño
const dos = (n) => String(n).padStart(2, '0')
const hora = (d, seg = true) => `${dos(d.getHours() % 12 || 12)}:${dos(d.getMinutes())}${seg ? `:${dos(d.getSeconds())}` : ''}`
const ampm = (d) => (d.getHours() < 12 ? 'a. m.' : 'p. m.')
const Punto = () => (
  <span className="relative flex size-2"><span className="absolute inset-0 rounded-full bg-cuadre animate-ping opacity-70 motion-reduce:animate-none" /><span className="relative size-2 rounded-full bg-[#3ee08f]" /></span>
)

// En la barra completa: hora grande con segundos y fecha corta; en la barra compacta: solo hora y minutos
export function RelojLateral() {
  const ahora = useAhora()
  return (
    <div className="rounded-xl bg-black/15 border border-white/10 px-2 py-2.5 xl:px-3.5 xl:py-3 text-center xl:text-left" aria-label={`Hora actual ${hora(ahora)} ${ampm(ahora)}`}>
      <div className="hidden xl:flex items-center gap-1.5 text-[11px] font-semibold text-[#7ff0b5]"><Punto />En vivo</div>
      <div className="xl:hidden flex justify-center mb-1"><Punto /></div>
      <div className="num font-extrabold leading-none tabular-nums text-white">
        <span className="hidden xl:inline text-[34px]">{hora(ahora)}</span>
        <span className="hidden xl:inline text-sm font-bold text-white/80 ml-1.5">{ampm(ahora)}</span>
        <span className="xl:hidden text-base">{hora(ahora, false)}</span>
        <span className="xl:hidden block text-[10px] font-bold text-white/75">{ampm(ahora)}</span>
      </div>
      <div className="hidden xl:block text-xs text-white/70 mt-1 first-letter:uppercase">{ahora.toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' })}</div>
    </div>
  )
}

// En celular no hay barra lateral: hora compacta junto a la fecha
export function RelojCompacto() {
  const ahora = useAhora()
  return <span className="md:hidden inline-flex items-center gap-1.5 text-sm font-semibold text-cuadre"><Punto /><span className="num text-tinta">{hora(ahora)} {ampm(ahora)}</span></span>
}
