import { useMemo, useState } from 'react'
import { Download, Printer } from 'lucide-react'
import { Regresar } from '../comun'
import { SUCURSAL } from '../data'
import { useBodega } from '../bodega/modelo'
import { ubicacionesValidas } from '../bodega/reglas'
import { barras } from '../bodega/code128'

// Etiquetas de ubicación para pegar en cada lote, rack y zona especial: la Zebra las escanea en Acomodar, Surtir y Contar.
// Dos salidas: hoja para imprimir desde el navegador y archivo ZPL para la impresora de etiquetas Zebra (4 × 2 pulgadas).

function Codigo({ texto, alto = 64 }) {
  const b = barras(texto)
  return (
    <svg viewBox={`0 0 ${b.ancho} ${alto}`} preserveAspectRatio="none" className="w-full" style={{ height: alto }} role="img" aria-label={`Código de barras ${texto}`}>
      <rect width={b.ancho} height={alto} fill="#fff" />
      {b.barras.map((x, i) => <rect key={i} x={x.x} y={0} width={x.w} height={alto} fill="#000" />)}
    </svg>
  )
}

const titulo = (u) => u.nombre.replace(/^Zona ([A-Z0-9]+), (tapanco \d+, )?lote (\d+)$/, (_, z, t, l) => `ZONA ${z} · ${t ? `T${t.match(/\d+/)[0]} · ` : ''}LOTE ${String(l).padStart(2, '0')}`).toUpperCase()

const zpl = (lista) => lista.map((u) => [
  '^XA^CI28^PW812^LL406',
  `^FO30,22^A0N,74,64^FD${titulo(u)}^FS`,
  `^FO30,112^BY3^BCN,170,N,N,N^FD${u.codigo}^FS`,
  `^FO30,306^A0N,42,38^FD${u.codigo}^FS`,
  `^FO470,312^A0N,30,28^FD${SUCURSAL.nombre}^FS`,
  '^XZ',
].join('\n')).join('\n')

export default function Etiquetas() {
  const b = useBodega()
  const todas = useMemo(() => ubicacionesValidas(b, SUCURSAL.clave), [b])
  const grupos = useMemo(() => {
    const m = new Map()
    for (const u of todas) { const k = u.tipo === 'ESPECIAL' ? 'Especiales' : u.tipo === 'RACK' ? `Rack ${u.zona}` : `Zona ${u.zona}`; if (!m.has(k)) m.set(k, []); m.get(k).push(u) }
    return [...m]
  }, [todas])
  const [elegidas, setElegidas] = useState(() => new Set(grupos.map(([k]) => k)))
  const [formato, setFormato] = useState('rollo')
  const lista = grupos.filter(([k]) => elegidas.has(k)).flatMap(([, us]) => us)
  const alternar = (k) => setElegidas((s) => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n })

  const descargar = () => {
    const url = URL.createObjectURL(new Blob([zpl(lista)], { type: 'text/plain' }))
    Object.assign(document.createElement('a'), { href: url, download: `etiquetas-${SUCURSAL.clave}.zpl` }).click()
    URL.revokeObjectURL(url)
  }

  if (!todas.length) return (
    <div className="max-w-xl">
      <Regresar porDefecto="#/bodega" texto="Área de trabajo" className="mb-4" />
      <h1 className="ancha font-extrabold text-3xl">Etiquetas de ubicación</h1>
      <p className="text-gris mt-3">Este plano todavía no tiene lotes ni racks. Diseña el área de trabajo y aquí aparecen sus etiquetas.</p>
    </div>
  )

  return (
    <>
      <div className="no-imprimir">
        <Regresar porDefecto="#/bodega" texto="Área de trabajo" />
        <div className="flex flex-wrap items-end justify-between gap-4 mb-5">
          <div>
            <h1 className="ancha font-extrabold text-3xl leading-none">Etiquetas de ubicación</h1>
            <p className="text-gris mt-2 max-w-2xl">Se pegan en cada lote y rack. La Zebra las escanea para acomodar, surtir y contar. {SUCURSAL.nombre}: {lista.length} de {todas.length} etiquetas.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <div role="group" aria-label="Formato" className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-panel2">
              {[['rollo', 'Rollo 4 × 2"'], ['hoja', 'Hoja carta']].map(([k, t]) => (
                <button key={k} aria-pressed={formato === k} onClick={() => setFormato(k)} className={`h-9 px-3 rounded-lg text-sm font-semibold ${formato === k ? 'bg-white text-azul shadow-sm' : 'text-gris'}`}>{t}</button>
              ))}
            </div>
            <button onClick={() => window.print()} disabled={!lista.length} className="h-11 px-4 rounded-xl bg-azul text-white font-bold inline-flex items-center gap-2 disabled:opacity-40"><Printer size={18} />Imprimir</button>
            <button onClick={descargar} disabled={!lista.length} title="Para mandarlo a una impresora de etiquetas Zebra" className="h-11 px-4 rounded-xl border border-linea bg-white font-semibold inline-flex items-center gap-2 disabled:opacity-40"><Download size={18} />Archivo ZPL</button>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 mb-6" role="group" aria-label="Qué imprimir">
          {grupos.map(([k, us]) => (
            <button key={k} aria-pressed={elegidas.has(k)} onClick={() => alternar(k)}
              className={`h-10 px-3.5 rounded-xl border text-sm font-semibold inline-flex items-center gap-2 ${elegidas.has(k) ? 'bg-azul text-white border-azul' : 'bg-white border-linea text-gris'}`}>
              {k}<span className={`num text-xs rounded-full px-1.5 ${elegidas.has(k) ? 'bg-white/20' : 'bg-panel2'}`}>{us.length}</span>
            </button>
          ))}
        </div>
      </div>

      <div className={`imprimir ${formato === 'hoja' ? 'grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3 hoja' : 'grid grid-cols-1 md:grid-cols-2 gap-3 rollo'}`}>
        {lista.map((u) => (
          <div key={u.codigo} className="etiqueta bg-white border-2 border-negro rounded-lg p-3 flex flex-col gap-1.5 text-negro">
            <div className="ancha font-black text-[26px] leading-none tracking-tight">{titulo(u)}</div>
            <Codigo texto={u.codigo} />
            <div className="flex items-baseline justify-between gap-2">
              <span className="num font-bold text-lg">{u.codigo}</span>
              <span className="text-xs">{SUCURSAL.nombre}</span>
            </div>
          </div>
        ))}
      </div>
    </>
  )
}
