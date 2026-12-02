import { useEffect, useState } from 'react'
import { CheckCircle2, XCircle } from 'lucide-react'
import { SUCURSAL, USUARIO } from '../data'
import { confirmar } from '../confirmar'

// Levantamiento inicial del almacén virtual (docs/10): cada lote se cuenta una vez con la Zebra; el jefe lo cierra al terminar.
const API = `${import.meta.env.BASE_URL}api`
function Cuadre({ lev, ver, setVer }) {
  return (
        <div className="mt-4 w-full">
          <button onClick={() => setVer((v) => !v)} className="text-sm font-semibold text-luz underline">{ver ? 'Ocultar' : 'Ver'} cuadre contra lo registrado ({lev.comparativo.length} artículos con diferencia{lev.completo || lev.cerrado ? '' : '; parcial, faltan lotes por contar'})</button>
          {ver && (
            <table className="w-full text-sm mt-2">
              <thead className="text-xs text-gris"><tr><th className="text-left font-semibold py-1">Llanta</th><th className="font-semibold">Registrado</th><th className="font-semibold">Almacén virtual</th><th className="font-semibold">Diferencia</th></tr></thead>
              <tbody>{lev.comparativo.slice(0, 100).map((x) => (
                <tr key={x.clave} className="border-t border-linea"><td className="py-1.5"><div className="font-semibold">{x.medida || x.clave}</div><div className="text-xs text-gris truncate max-w-[320px]">{x.desc}, {x.clave}</div></td>
                  <td className="num text-center">{x.erp}</td><td className="num text-center font-bold">{x.wms}</td>
                  <td className={`num text-center font-bold ${x.diferencia > 0 ? 'text-exceso' : 'text-rojo'}`}>{x.diferencia > 0 ? `+${x.diferencia}` : x.diferencia}</td></tr>
              ))}</tbody>
            </table>
          )}
        </div>
      )
}

// Levantamiento inicial: cada lote se cuenta una vez; aquí el avance y el cuadre del almacén virtual contra el ERP
function Levantamiento({ lev, onCerrado }) {
  const [ver, setVer] = useState(false)
  if (!lev?.total) return null
  const faltan = lev.total - lev.levantados
  const cerrar = async () => {
    const ok = await confirmar({ etiqueta: 'Levantamiento', titulo: 'Cerrar el levantamiento', aceptar: 'Cerrar levantamiento', icono: CheckCircle2, peligro: faltan > 0,
      mensaje: 'Ya no se podrá contar con la Zebra en esta sucursal. Desde aquí el almacén virtual solo cambia con entradas, acomodos y salidas.',
      puntos: [`${lev.levantados} de ${lev.total} lotes contados`, faltan ? `${faltan} lotes sin contar quedan vacíos en el almacén virtual` : 'Todos los lotes ya se contaron', `${lev.piezas.toLocaleString('es-MX')} piezas cargadas; el registro dice ${lev.piezasErp.toLocaleString('es-MX')}`] })
    if (!ok) return
    const r = await fetch(`${API}/levantamiento/${SUCURSAL.clave}/cerrar`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ por: USUARIO.nombre }) }).catch(() => null)
    if (r?.ok) onCerrado?.()
    else await confirmar({ etiqueta: 'Levantamiento', titulo: 'No se pudo cerrar', mensaje: (await r?.json().catch(() => null))?.error || 'Sin conexión; intenta de nuevo.', aceptar: 'Entendido', cancelar: 'Cerrar', icono: XCircle, peligro: true })
  }
  if (lev.cerrado) return (
    <section className="bg-white rounded-2xl border border-linea p-4 md:p-5 mb-6">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="ancha font-extrabold text-xl inline-flex items-center gap-2"><CheckCircle2 className="text-cuadre" size={22} />Levantamiento cerrado</h2>
        <span className="text-sm text-gris">{new Date(lev.cerrado.en.replace(' ', 'T')).toLocaleString('es-MX', { day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' })}, {lev.cerrado.por}</span>
      </div>
      <p className="mt-2 text-gris">Se contaron <b className="text-tinta">{lev.cerrado.levantados} de {lev.cerrado.lotes} lotes</b> y se cargaron <b className="text-tinta">{lev.cerrado.piezas.toLocaleString('es-MX')} piezas</b> (el registro decía {lev.cerrado.piezasErp.toLocaleString('es-MX')}). Desde aquí el almacén virtual cambia solo con entradas, acomodos y salidas.</p>
      {lev.comparativo.length > 0 && <Cuadre lev={lev} ver={ver} setVer={setVer} />}
    </section>
  )
  const pct = Math.round((lev.levantados / lev.total) * 100)
  const porZona = Object.entries(lev.pendientes.reduce((m, x) => ({ ...m, [x.zona]: (m[x.zona] || 0) + 1 }), {}))
  return (
    <section className="bg-white rounded-2xl border border-linea p-4 md:p-5 mb-6">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="ancha font-extrabold text-xl">Levantamiento inicial</h2>
        <span className="text-sm text-gris">Cada lote se cuenta una vez con la Zebra y eso carga el almacén virtual.</span>
      </div>
      <div className="flex flex-wrap items-end gap-x-8 gap-y-2 mt-3">
        <div><span className="num font-extrabold text-4xl text-azul">{lev.levantados}</span><span className="text-gris"> de {lev.total} lotes</span></div>
        <div><span className="num font-extrabold text-2xl">{lev.piezas.toLocaleString('es-MX')}</span><span className="text-gris"> piezas cargadas de {lev.piezasErp.toLocaleString('es-MX')} que dice el registro</span></div>
      </div>
      <div className="h-2.5 rounded-full bg-panel2 mt-3 overflow-hidden"><div className="h-full bg-cuadre" style={{ width: `${pct}%` }} /></div>
      {lev.completo
        ? <p className="mt-3 text-sm font-semibold text-cuadre">Levantamiento terminado. {lev.comparativo.length ? `${lev.comparativo.length} artículos no cuadran con el registro; revísalos abajo.` : 'Todo cuadra con el registro.'}</p>
        : <div className="mt-3 flex flex-wrap gap-1.5 text-xs">{porZona.map(([z, n]) => <span key={z} className="px-2 py-1 rounded-md bg-panel2 font-semibold">Zona {z}: faltan {n}</span>)}</div>}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        {lev.comparativo.length > 0 ? <Cuadre lev={lev} ver={ver} setVer={setVer} /> : <span />}
        <button onClick={cerrar} className="h-10 px-4 rounded-lg bg-azul text-white font-bold inline-flex items-center gap-2"><CheckCircle2 size={16} />Cerrar levantamiento</button>
      </div>
    </section>
  )
}

// Dentro del Almacén virtual (antes Tablero): el levantamiento arriba y, debajo, lo que pase el Almacén virtual (Requiere atención)
export default function ConteosAlmacen({ children }) {
  const [lev, setLev] = useState()
  const cargar = () => fetch(`${API}/levantamiento/${SUCURSAL.clave}`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null).then(setLev)
  useEffect(() => { cargar() }, [])
  return (
    <>
      <Levantamiento lev={lev} onCerrado={cargar} />
      {children}
    </>
  )
}
