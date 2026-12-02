import { useState } from 'react'
import { ImageOff } from 'lucide-react'

// Foto de un artículo. `a.foto` lo pone WMS/datos/complementos.py solo si la clave o el MSPN de ESA sucursal tienen foto
// en la carpeta de Nieto 360°; aquí no se adivina nada. Llanta sin foto: "Imagen no disponible". Accesorios y lo demás: imagen por tipo.
const BASE = import.meta.env.BASE_URL

const esLlanta = (a) => a.llanta ?? (a.tipo === 'Llanta' || a.tipo === 'Camión')
const ACCESORIO = /PLOMO|CONTRAPESO|VALVULA|\bTR-\d|PARCHE|CAMARA|CORBATA|FLAP|\bRIN\b|RINES|RUEDA|TPMS|LAINA|REP\/SECCION|BIRLO|TUERCA|BANDA/
const MEDIDA = /^\d{2,3}(\/\d{2})?\s?-?R\s?\d{2}/ // bandas de renovado: el ERP las nombra con la medida

// Orden del inventario: 0 llantas, 1 accesorios de llanta, 2 lo demás (aceites, químicos, consumibles)
export function familia(a) {
  if (esLlanta(a)) return 0
  const d = String(a.desc || '').toUpperCase()
  return ACCESORIO.test(d) || MEDIDA.test(d) ? 1 : 2
}

function generica(a) {
  const d = String(a.desc || '').toUpperCase()
  if (/PLOMO|CONTRAPESO/.test(d)) return 'plomo'
  if (/ACEITE|LUBRICANTE|ANTICONGELANTE|COOLELF|LIQ\.|LIQUIDO|WIPERELF|LIMPIADOR/.test(d)) return 'aceite'
  if (/VALVULA|\bTR-\d|TPMS/.test(d)) return 'valvula'
  if (/PARCHE|REP\/SECCION/.test(d)) return 'parche'
  if (/BANDA/.test(d) || MEDIDA.test(d)) return 'renovado'
  if (/CAMARA/.test(d)) return 'camara'
  if (/CORBATA|FLAP/.test(d)) return 'corbata'
  if (/\bRIN\b|RINES|RUEDA/.test(d)) return 'rin'
  return 'generico'
}
// Comprobación rápida de las reglas con descripciones reales
console.assert(familia({ llanta: false, desc: 'PLOMO RIN 14' }) === 1 && familia({ llanta: false, desc: '11R22.5-XZE BANDA' }) === 1 && familia({ llanta: false, desc: 'ACEITE P/MOTOR 20W50' }) === 2
  && generica({ desc: 'PLOMO RIN 14' }) === 'plomo' && generica({ desc: 'COOLELF ORGANIC' }) === 'aceite' && generica({ desc: 'PELICULA STRETCH' }) === 'generico'
  && generica({ desc: 'TR-413 VALVULA P/AUTO' }) === 'valvula' && generica({ desc: 'PARCHE COHETE 1' }) === 'parche' && generica({ desc: '11R22.5-XZE' }) === 'renovado')

export function Foto({ a, tam = 'size-20' }) {
  const [mal, setMal] = useState(false)
  const caja = `${tam} shrink-0 rounded-xl border border-linea grid place-items-center overflow-hidden`
  if (a.foto && !mal) return <span className={`${caja} bg-white`}><img src={`${BASE}llantas/${a.foto}.webp`} alt="" loading="lazy" onError={() => setMal(true)} className="size-full object-contain p-1" /></span>
  if (!esLlanta(a)) return <span className={`${caja} bg-negro`} title="Imagen de referencia"><img src={`${BASE}llantas/tipo/${generica(a)}.webp`} alt="" loading="lazy" className="size-full object-cover" /></span>
  return (
    <span className={`${caja} bg-panel2 text-gris text-center`}>
      <span className="flex flex-col items-center gap-1 px-1"><ImageOff size={18} /><span className="text-[10px] leading-tight font-semibold">Imagen no disponible</span></span>
    </span>
  )
}
