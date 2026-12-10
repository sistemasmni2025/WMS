import { useEffect, useRef, useState } from 'react'
import { caja, codigoRack, escaleraDe, guarda, ocupacion, textoGuarda, TIPOS, USOS_ZONA } from './modelo'

const SNAP = 0.1 // metros
const snap = (v) => Math.round(v / SNAP) * SNAP
const r1 = (v) => +v.toFixed(2)
const calor = (o) => (o > 0.85 ? '#D92D20' : o > 0.6 ? '#FFB020' : o > 0.25 ? '#2FD38A' : '#3BA3E6')
const fmt = (v) => `${(+v.toFixed(2)).toLocaleString('es-MX')} m`

// Imán: busca la orilla más cercana de otro elemento (o de la bodega) dentro de la tolerancia
function iman(propios, objetivos, tol) {
  let mejor = null
  for (const p of propios) for (const o of objetivos) {
    const d = o - p
    if (Math.abs(d) <= tol && (!mejor || Math.abs(d) < Math.abs(mejor.d))) mejor = { d, v: o }
  }
  return mejor
}

// Plano en metros, tipo CAD simple. 'disenar' mueve, redimensiona y edita cotas; 'operar' solo selecciona.
export default function Plano2D({ bodega, modo, sel, onSel, onCambio, onCambioBodega, avisos, api, fantasma }) {
  const caja0 = useRef(null)
  const [tam, setTam] = useState({ w: 800, h: 500 })
  const [vista, setVista] = useState(null) // { s: px por metro, x, y: desplazamiento px }
  const [guias, setGuias] = useState(null)
  const [edit, setEdit] = useState(null) // cota en edición: { campo, valor, sx, sy }
  const arrastre = useRef(null)

  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setTam({ w: e.contentRect.width, h: e.contentRect.height }))
    ro.observe(caja0.current)
    return () => ro.disconnect()
  }, [])

  const ajustar = () => {
    const s = Math.min(tam.w / (bodega.ancho + 8), tam.h / (bodega.largo + 8))
    setVista({ s, x: (tam.w - bodega.ancho * s) / 2, y: (tam.h - bodega.largo * s) / 2 })
  }
  useEffect(ajustar, [tam.w, tam.h, bodega.ancho, bodega.largo]) // eslint-disable-line react-hooks/exhaustive-deps

  // Zoom con rueda alrededor del cursor (listener no pasivo para poder evitar el scroll)
  useEffect(() => {
    const el = caja0.current
    const f = (ev) => {
      ev.preventDefault()
      const r = el.getBoundingClientRect(), px = ev.clientX - r.left, py = ev.clientY - r.top
      setVista((v) => {
        const s = Math.min(120, Math.max(4, v.s * (ev.deltaY < 0 ? 1.12 : 1 / 1.12)))
        return { s, x: px - ((px - v.x) * s) / v.s, y: py - ((py - v.y) * s) / v.s }
      })
    }
    el.addEventListener('wheel', f, { passive: false })
    return () => el.removeEventListener('wheel', f)
  }, [])

  // La paleta pregunta en qué metro cae el cursor al soltar un elemento
  useEffect(() => {
    if (!api) return
    api.current = {
      aMetros(cx, cy) {
        const r = caja0.current?.getBoundingClientRect()
        if (!r || !vista || cx < r.left || cx > r.right || cy < r.top || cy > r.bottom) return null
        return { x: (cx - r.left - vista.x) / vista.s, y: (cy - r.top - vista.y) / vista.s }
      },
    }
  })

  if (!vista) return <div ref={caja0} className="absolute inset-0" />
  const { s } = vista
  const aM = (ev) => { const r = caja0.current.getBoundingClientRect(); return { x: (ev.clientX - r.left - vista.x) / s, y: (ev.clientY - r.top - vista.y) / s } }
  const tol = 8 / s

  const otros = (id) => {
    const xs = [0, bodega.ancho / 2, bodega.ancho], ys = [0, bodega.largo / 2, bodega.largo]
    for (const o of bodega.elementos) if (o.id !== id) { const c = caja(o); xs.push(c.x, c.x + c.w / 2, c.x + c.w); ys.push(c.y, c.y + c.h / 2, c.y + c.h) }
    return { xs, ys }
  }

  function bajar(ev, el, esquina) {
    ev.stopPropagation()
    setEdit(null)
    ev.currentTarget.setPointerCapture?.(ev.pointerId)
    if (el) onSel(el.id)
    if (el && modo === 'disenar') arrastre.current = { tipo: esquina ? 'tam' : 'mover', esquina, el, c0: caja(el), p0: aM(ev), obj: otros(el.id) }
    else if (!el) { onSel(null); arrastre.current = { tipo: 'pan', c0: { x: ev.clientX, y: ev.clientY }, v0: vista } }
  }
  function mover(ev) {
    const a = arrastre.current
    if (!a) return
    if (a.tipo === 'pan') return setVista({ ...a.v0, x: a.v0.x + ev.clientX - a.c0.x, y: a.v0.y + ev.clientY - a.c0.y })
    const p = aM(ev), dx = p.x - a.p0.x, dy = p.y - a.p0.y, c0 = a.c0
    if (a.tipo === 'mover') {
      let x = snap(c0.x + dx), y = snap(c0.y + dy)
      const ix = iman([x, x + c0.w / 2, x + c0.w], a.obj.xs, tol), iy = iman([y, y + c0.h / 2, y + c0.h], a.obj.ys, tol)
      if (ix) x += ix.d
      if (iy) y += iy.d
      setGuias({ x: ix?.v, y: iy?.v })
      return onCambio(a.el.id, { x: r1(x), y: r1(y) })
    }
    // Redimensionar desde cualquier esquina; la orilla que se mueve también tiene imán
    const [sx, sy] = a.esquina
    let x1 = c0.x, x2 = c0.x + c0.w, y1 = c0.y, y2 = c0.y + c0.h
    if (sx > 0) x2 = snap(x2 + dx); else x1 = snap(x1 + dx)
    if (sy > 0) y2 = snap(y2 + dy); else y1 = snap(y1 + dy)
    const ix = iman([sx > 0 ? x2 : x1], a.obj.xs, tol), iy = iman([sy > 0 ? y2 : y1], a.obj.ys, tol)
    if (ix) sx > 0 ? (x2 += ix.d) : (x1 += ix.d)
    if (iy) sy > 0 ? (y2 += iy.d) : (y1 += iy.d)
    if (x2 - x1 < 0.3) sx > 0 ? (x2 = x1 + 0.3) : (x1 = x2 - 0.3)
    if (y2 - y1 < 0.3) sy > 0 ? (y2 = y1 + 0.3) : (y1 = y2 - 0.3)
    setGuias({ x: ix?.v, y: iy?.v })
    const w = r1(x2 - x1), h = r1(y2 - y1)
    onCambio(a.el.id, { x: r1(x1), y: r1(y1), ...(a.el.rot % 180 ? { w: h, h: w } : { w, h }) })
  }
  const soltar = () => { arrastre.current = null; setGuias(null) }

  const orden = { zona: 0, pasillo: 1, anden: 2, muro: 3, rack: 4, columna: 5 }
  const els = [...bodega.elementos].sort((a, b) => orden[a.tipo] - orden[b.tipo])
  const fuente = Math.max(10, Math.min(14, s * 0.55))
  const F = fuente / s // tamaño de letra en metros
  const elegido = bodega.elementos.find((e) => e.id === sel)
  const disenar = modo === 'disenar'

  function abrirCota(ev, campo, valor, mx, my) {
    ev.stopPropagation()
    if (!disenar) return
    setEdit({ campo, valor: String(+valor.toFixed(2)), sx: vista.x + mx * s, sy: vista.y + my * s })
  }
  function guardarCota() {
    const v = parseFloat(String(edit.valor).replace(',', '.'))
    if (isFinite(v)) {
      const { campo } = edit
      if (campo === 'ancho' || campo === 'largo') onCambioBodega({ [campo]: Math.max(5, v) })
      else if (elegido) {
        const g = elegido.rot % 180
        if (campo === 'w') onCambio(elegido.id, g ? { h: Math.max(0.3, v) } : { w: Math.max(0.3, v) })
        else if (campo === 'h') onCambio(elegido.id, g ? { w: Math.max(0.3, v) } : { h: Math.max(0.3, v) })
        else onCambio(elegido.id, { [campo]: v })
      }
    }
    setEdit(null)
  }

  // Cota: línea con remates y un valor que se toca para escribir la medida exacta
  const Cota = ({ x1, y1, x2, y2, valor, campo, tenue }) => {
    const vert = x1 === x2, mx = (x1 + x2) / 2, my = (y1 + y2) / 2
    const txt = fmt(valor), tw = (txt.length * F * 0.56) + F * 0.8, th = F * 1.5
    const color = tenue ? '#5B6B84' : '#27509B'
    const t = 5 / s
    return (
      <g>
        <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={color} strokeWidth={1 / s} strokeDasharray={tenue ? `${4 / s} ${3 / s}` : ''} />
        {!tenue && (vert
          ? <><line x1={x1 - t} x2={x1 + t} y1={y1} y2={y1} stroke={color} strokeWidth={1 / s} /><line x1={x1 - t} x2={x1 + t} y1={y2} y2={y2} stroke={color} strokeWidth={1 / s} /></>
          : <><line y1={y1 - t} y2={y1 + t} x1={x1} x2={x1} stroke={color} strokeWidth={1 / s} /><line y1={y1 - t} y2={y1 + t} x1={x2} x2={x2} stroke={color} strokeWidth={1 / s} /></>)}
        <g onPointerDown={(ev) => ev.stopPropagation()} onClick={(ev) => abrirCota(ev, campo, valor, mx, my)} className={disenar ? 'cursor-text' : ''}>
          <rect x={mx - tw / 2} y={my - th / 2} width={tw} height={th} rx={th / 2} fill={tenue ? '#FFFFFF' : '#27509B'} stroke={tenue ? '#C9D4E3' : 'none'} strokeWidth={1 / s} />
          <text x={mx} y={my} fontSize={F} fill={tenue ? '#0F1E3D' : '#FFFFFF'} textAnchor="middle" dominantBaseline="central" fontWeight="700" style={{ fontStretch: '80%' }}>{txt}</text>
        </g>
      </g>
    )
  }

  return (
    <div ref={caja0} className="absolute inset-0 overflow-hidden touch-none select-none">
      <svg width={tam.w} height={tam.h} onPointerDown={(e) => bajar(e, null)} onPointerMove={mover} onPointerUp={soltar} onPointerCancel={soltar} className="cursor-grab active:cursor-grabbing block">
        <defs>
          <pattern id="m1" width={s} height={s} patternUnits="userSpaceOnUse" x={vista.x} y={vista.y}><path d={`M ${s} 0 L 0 0 0 ${s}`} fill="none" stroke="rgba(39,80,155,.07)" /></pattern>
          <pattern id="m5" width={s * 5} height={s * 5} patternUnits="userSpaceOnUse" x={vista.x} y={vista.y}><path d={`M ${s * 5} 0 L 0 0 0 ${s * 5}`} fill="none" stroke="rgba(39,80,155,.14)" /></pattern>
          <pattern id="rayas" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="10" height="10" fill="#FCE500" /><rect width="5" height="10" fill="#0F1E3D" /></pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#m1)" />
        <rect width="100%" height="100%" fill="url(#m5)" />

        <g transform={`translate(${vista.x} ${vista.y}) scale(${s})`}>
          <rect width={bodega.ancho} height={bodega.largo} fill="#FFFFFF" fillOpacity={1} />
          <rect width={bodega.ancho} height={bodega.largo} fill="none" stroke="#41526B" strokeWidth={0.25} />

          {els.map((e) => {
            const c = caja(e), esSel = sel === e.id, malo = avisos[e.id]
            const borde = esSel ? '#27509B' : malo ? '#D92D20' : null
            return (
              <g key={e.id} onPointerDown={(ev) => bajar(ev, e)} className={disenar ? 'cursor-move' : 'cursor-pointer'}>
                {e.tipo === 'zona' && (() => {
                  const col = USOS_ZONA[e.uso]?.color || '#7C8DA6', g = guarda(e), nc = e.rot % 180 ? e.filas : e.cols, nf = e.rot % 180 ? e.cols : e.filas
                  const fill = modo === 'operar' && g ? calor(ocupacion(e)) : col
                  return <>
                    <rect x={c.x} y={c.y} width={c.w} height={c.h} fill={fill} fillOpacity={modo === 'operar' && g ? 0.22 + ocupacion(e) * 0.4 : g ? 0.14 : 0.07} stroke={borde || col} strokeOpacity={borde ? 1 : 0.8} strokeWidth={esSel || malo ? 0.15 : 0.08} strokeDasharray={g || esSel ? '' : '0.4 0.25'} rx={0.15} />
                    {g && Array.from({ length: nc - 1 }, (_, i) => <line key={`c${i}`} x1={c.x + ((i + 1) * c.w) / nc} x2={c.x + ((i + 1) * c.w) / nc} y1={c.y} y2={c.y + c.h} stroke={col} strokeOpacity={0.35} strokeWidth={0.04} strokeDasharray="0.2 0.15" />)}
                    {g && Array.from({ length: nf - 1 }, (_, i) => <line key={`f${i}`} y1={c.y + ((i + 1) * c.h) / nf} y2={c.y + ((i + 1) * c.h) / nf} x1={c.x} x2={c.x + c.w} stroke={col} strokeOpacity={0.35} strokeWidth={0.04} strokeDasharray="0.2 0.15" />)}
                    <text x={c.x + 0.4} y={c.y + 0.35 + F} fontSize={F} fill={col} fontWeight="700" className="pointer-events-none">{e.nombre}</text>
                    {g && <text x={c.x + 0.4} y={c.y + 0.5 + F * 2.1} fontSize={F * 0.85} fill="#5B6B84" className="pointer-events-none" style={{ fontStretch: '80%' }}>
                      {e.codigo}{e.uso !== 'baterias' ? `, ${textoGuarda(e)}` : ''}{e.pisos > 1 ? `, ${e.pisos - 1} ${e.pisos > 2 ? 'tapancos' : 'tapanco'}` : ''}{modo === 'operar' ? `, ${Math.round(ocupacion(e) * 100)} %` : ''}
                    </text>}
                    {escaleraDe(e).map((t, k) => {
                      const n = Math.max(2, Math.round((t.vert ? t.h : t.w) / 0.28)), cx = t.x + t.w / 2, cy = t.y + t.h / 2
                      return <g key={`es${k}`}>
                        <rect x={t.x} y={t.y} width={t.w} height={t.h} fill="#F4F6FA" stroke="#41526B" strokeWidth={0.05} />
                        {Array.from({ length: n - 1 }, (_, i) => t.vert
                          ? <line key={i} x1={t.x} x2={t.x + t.w} y1={t.y + ((i + 1) * t.h) / n} y2={t.y + ((i + 1) * t.h) / n} stroke="#41526B" strokeWidth={0.025} />
                          : <line key={i} y1={t.y} y2={t.y + t.h} x1={t.x + ((i + 1) * t.w) / n} x2={t.x + ((i + 1) * t.w) / n} stroke="#41526B" strokeWidth={0.025} />)}
                        {t.vert
                          ? <><line x1={cx} x2={cx} y1={t.y + t.h - 0.25} y2={t.y + 0.45} stroke="#27509B" strokeWidth={0.08} /><path d={`M ${cx - 0.25} ${t.y + 0.55} L ${cx} ${t.y + 0.2} L ${cx + 0.25} ${t.y + 0.55} Z`} fill="#27509B" /></>
                          : <><line y1={cy} y2={cy} x1={t.x + t.w - 0.25} x2={t.x + 0.45} stroke="#27509B" strokeWidth={0.08} /><path d={`M ${t.x + 0.55} ${cy - 0.25} L ${t.x + 0.2} ${cy} L ${t.x + 0.55} ${cy + 0.25} Z`} fill="#27509B" /></>}
                        <text x={cx} y={t.vert ? t.y + t.h - 0.5 : cy} fontSize={F * 0.75} fill="#27509B" fontWeight="800" textAnchor="middle" dominantBaseline="central" className="pointer-events-none"
                          transform={t.vert ? `rotate(-90 ${cx} ${t.y + t.h - 0.5})` : undefined}>SUBE {t.piso > 1 ? t.piso : ''}</text>
                      </g>
                    })}
                  </>
                })()}
                {e.tipo === 'pasillo' && (() => {
                  const vert = c.h > c.w
                  return <>
                    <rect x={c.x} y={c.y} width={c.w} height={c.h} fill="#E6ECF4" stroke={borde || 'none'} strokeWidth={0.15} />
                    {vert
                      ? <><line x1={c.x + 0.1} x2={c.x + 0.1} y1={c.y} y2={c.y + c.h} stroke="#F2C200" strokeWidth={0.12} /><line x1={c.x + c.w - 0.1} x2={c.x + c.w - 0.1} y1={c.y} y2={c.y + c.h} stroke="#F2C200" strokeWidth={0.12} /><line x1={c.x + c.w / 2} x2={c.x + c.w / 2} y1={c.y + 0.3} y2={c.y + c.h - 0.3} stroke="#0F1E3D" strokeOpacity={0.25} strokeWidth={0.06} strokeDasharray="0.6 0.5" /></>
                      : <><line y1={c.y + 0.1} y2={c.y + 0.1} x1={c.x} x2={c.x + c.w} stroke="#F2C200" strokeWidth={0.12} /><line y1={c.y + c.h - 0.1} y2={c.y + c.h - 0.1} x1={c.x} x2={c.x + c.w} stroke="#F2C200" strokeWidth={0.12} /><line y1={c.y + c.h / 2} y2={c.y + c.h / 2} x1={c.x + 0.3} x2={c.x + c.w - 0.3} stroke="#0F1E3D" strokeOpacity={0.25} strokeWidth={0.06} strokeDasharray="0.6 0.5" /></>}
                    <text x={c.x + c.w / 2} y={c.y + c.h / 2} fontSize={F} fill="#0F1E3D" fillOpacity={0.5} textAnchor="middle" dominantBaseline="central" fontWeight="800" className="pointer-events-none"
                      transform={vert ? `rotate(-90 ${c.x + c.w / 2} ${c.y + c.h / 2})` : undefined} style={{ fontStretch: '118%' }}>PASILLO {e.nombre}</text>
                  </>
                })()}
                {e.tipo === 'anden' && <>
                  <rect x={c.x} y={c.y} width={c.w} height={c.h} fill="url(#rayas)" opacity={0.85} stroke={borde || 'none'} strokeWidth={0.15} />
                  <text x={c.x + c.w / 2} y={c.y - 0.35} fontSize={F} fill="#0F1E3D" textAnchor="middle" fontWeight="700" className="pointer-events-none">{e.nombre}</text>
                </>}
                {(e.tipo === 'muro' || e.tipo === 'columna') && <rect x={c.x} y={c.y} width={c.w} height={c.h} fill="#41526B" stroke={borde || 'none'} strokeWidth={0.12} />}
                {e.tipo === 'rack' && (() => {
                  const occ = ocupacion(e), largo = e.rot % 180 ? c.h : c.w
                  const fill = modo === 'operar' ? calor(occ) : '#DCE6F5'
                  return <>
                    <rect x={c.x} y={c.y} width={c.w} height={c.h} fill={fill} fillOpacity={modo === 'operar' ? 0.28 + occ * 0.5 : 1} stroke={borde || '#27509B'} strokeWidth={esSel || malo ? 0.15 : 0.06} rx={0.05} />
                    {Array.from({ length: e.bahias - 1 }, (_, i) => {
                      const t = ((i + 1) * largo) / e.bahias
                      return e.rot % 180
                        ? <line key={i} x1={c.x} x2={c.x + c.w} y1={c.y + t} y2={c.y + t} stroke="#27509B" strokeWidth={0.05} />
                        : <line key={i} y1={c.y} y2={c.y + c.h} x1={c.x + t} x2={c.x + t} stroke="#27509B" strokeWidth={0.05} />
                    })}
                    {s > 9 && <text x={c.x + c.w / 2} y={c.y + c.h / 2} fontSize={Math.min(fuente, Math.min(c.w, c.h) * s * 0.55) / s} fill="#0F1E3D" textAnchor="middle" dominantBaseline="central" fontWeight="700" className="pointer-events-none" style={{ fontStretch: '80%' }}
                      transform={e.rot % 180 ? `rotate(-90 ${c.x + c.w / 2} ${c.y + c.h / 2})` : undefined}>{codigoRack(e).replace(/^[^-]+-/, '')}</text>}
                  </>
                })()}
                {malo && !esSel && <circle cx={c.x + c.w} cy={c.y} r={0.35} fill="#D92D20" />}
              </g>
            )
          })}

          {/* Guías del imán */}
          {guias?.x != null && <line x1={guias.x} x2={guias.x} y1={-2} y2={bodega.largo + 2} stroke="#00A3E0" strokeWidth={1 / s} strokeDasharray={`${6 / s} ${4 / s}`} />}
          {guias?.y != null && <line y1={guias.y} y2={guias.y} x1={-2} x2={bodega.ancho + 2} stroke="#00A3E0" strokeWidth={1 / s} strokeDasharray={`${6 / s} ${4 / s}`} />}

          {/* Cotas del elemento elegido: medidas y distancia a los muros */}
          {elegido && disenar && (() => {
            const c = caja(elegido), o = 22 / s
            return <>
              <Cota x1={c.x} y1={c.y - o} x2={c.x + c.w} y2={c.y - o} valor={c.w} campo="w" />
              <Cota x1={c.x - o} y1={c.y} x2={c.x - o} y2={c.y + c.h} valor={c.h} campo="h" />
              {c.x > 0.5 && <Cota tenue x1={0} y1={c.y + c.h * 0.8} x2={c.x} y2={c.y + c.h * 0.8} valor={c.x} campo="x" />}
              {c.y > 0.5 && <Cota tenue x1={c.x + c.w * 0.8} y1={0} x2={c.x + c.w * 0.8} y2={c.y} valor={c.y} campo="y" />}
              {[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sy]) => {
                const k = 10 / s
                return <rect key={`${sx}${sy}`} x={(sx > 0 ? c.x + c.w : c.x) - k / 2} y={(sy > 0 ? c.y + c.h : c.y) - k / 2} width={k} height={k} rx={2 / s} fill="#FCE500" stroke="#0F1E3D" strokeWidth={1.5 / s}
                  className={sx === sy ? 'cursor-nwse-resize' : 'cursor-nesw-resize'} onPointerDown={(ev) => bajar(ev, elegido, [sx, sy])} />
              })}
            </>
          })()}

          {/* Vista previa del elemento que se está arrastrando desde la paleta */}
          {fantasma && (() => {
            const t = TIPOS[fantasma.tipo === 'fila' ? 'rack' : fantasma.tipo]
            const x = snap(fantasma.x - t.w / 2), y = snap(fantasma.y - t.h / 2)
            return <g className="pointer-events-none">
              <rect x={x} y={y} width={t.w} height={t.h} fill="#27509B" fillOpacity={0.15} stroke="#27509B" strokeWidth={2 / s} strokeDasharray={`${6 / s} ${4 / s}`} />
              <text x={x + t.w / 2} y={y + t.h / 2} fontSize={F} fill="#27509B" textAnchor="middle" dominantBaseline="central" fontWeight="700">{t.txt} {t.w} × {t.h} m</text>
            </g>
          })()}

          {/* Cotas de la bodega (se tocan para cambiar la medida) */}
          <Cota x1={0} y1={-2.2} x2={bodega.ancho} y2={-2.2} valor={bodega.ancho} campo="ancho" tenue={!!elegido} />
          <Cota x1={-2.2} y1={0} x2={-2.2} y2={bodega.largo} valor={bodega.largo} campo="largo" tenue={!!elegido} />
        </g>
      </svg>

      {edit && (
        <form onSubmit={(ev) => { ev.preventDefault(); guardarCota() }} className="absolute z-20 -translate-x-1/2 -translate-y-1/2 flex items-center gap-1 rounded-lg bg-etiqueta p-1 shadow-2xl" style={{ left: edit.sx, top: edit.sy }}>
          <input autoFocus inputMode="decimal" value={edit.valor} onChange={(ev) => setEdit({ ...edit, valor: ev.target.value })} onBlur={guardarCota} onKeyDown={(ev) => ev.key === 'Escape' && setEdit(null)}
            aria-label="Medida en metros" className="w-20 h-9 rounded-md bg-noche text-tinta num text-center text-base font-bold outline-none" />
          <span className="text-negro font-bold text-sm pr-1.5">m</span>
        </form>
      )}

      <div className="absolute bottom-3 right-3 flex gap-1">
        {[['−', () => setVista((v) => ({ ...v, s: v.s / 1.2, x: tam.w / 2 - ((tam.w / 2 - v.x) / 1.2), y: tam.h / 2 - ((tam.h / 2 - v.y) / 1.2) }))], ['+', () => setVista((v) => ({ ...v, s: v.s * 1.2, x: tam.w / 2 - (tam.w / 2 - v.x) * 1.2, y: tam.h / 2 - (tam.h / 2 - v.y) * 1.2 }))], ['Ajustar', ajustar]].map(([t, f]) => (
          <button key={t} onClick={f} className="h-9 min-w-9 px-2.5 rounded-md bg-panel2/90 border border-linea text-sm font-semibold hover:bg-panel2 backdrop-blur" aria-label={t === '−' ? 'Alejar' : t === '+' ? 'Acercar' : 'Ajustar a pantalla'}>{t}</button>
        ))}
      </div>
    </div>
  )
}
