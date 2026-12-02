import { useState } from 'react'
import { ScanBarcode, CircleCheck, CircleAlert, Minus, Plus, ChevronLeft } from 'lucide-react'
import { Rack, Dot, Titulo } from '../comun'

// Vista de la app RF (Escaner/Zebra): una tarea por pantalla, escanear primero.
const TAREAS = [
  { doc: 'PED-48213', ubic: 'BCE-A-03-2', desc: 'Michelin Primacy 4 205/55R16 91V', clave: '1020551', dot: '3824', cant: 24 },
  { doc: 'PED-48213', ubic: 'BCE-A-05-1', desc: 'Michelin LTX Force 225/60R17 99H', clave: '1022560', dot: '4124', cant: 12 },
  { doc: 'PED-48213', ubic: 'BCE-A-06-3', desc: 'Michelin Pilot Sport 4 215/55R17 98W', clave: '1021555', dot: '3624', cant: 9 },
]

export default function Escaner() {
  const [i, setI] = useState(0)
  const [paso, setPaso] = useState(0)
  const [cant, setCant] = useState(TAREAS[0].cant)
  const [error, setError] = useState(null)
  const t = TAREAS[i % TAREAS.length]

  const siguiente = () => { const n = i + 1; setI(n); setPaso(0); setCant(TAREAS[n % TAREAS.length].cant); setError(null) }

  const pantalla = [
    <>
      <p className="text-white/70">Ve a la ubicación</p>
      <div className="my-6"><Rack grande>{t.ubic}</Rack></div>
      <p className="text-lg">Escanea la etiqueta del rack</p>
    </>,
    <>
      <p className="text-white/70">Escanea la llanta</p>
      <p className="font-semibold text-2xl leading-snug my-5">{t.desc}</p>
      <p className="num text-white/70">Clave {t.clave}</p>
    </>,
    <>
      <p className="text-white/70">¿Cuántas acomodaste?</p>
      <div className="flex items-center justify-center gap-5 my-5">
        <button onClick={() => setCant(Math.max(0, cant - 1))} className="size-16 rounded-full bg-white/10 grid place-items-center" aria-label="Menos"><Minus size={28} /></button>
        <span className="num font-extrabold text-7xl w-28 text-center">{cant}</span>
        <button onClick={() => setCant(cant + 1)} className="size-16 rounded-full bg-white/10 grid place-items-center" aria-label="Más"><Plus size={28} /></button>
      </div>
      <p className="text-white/70">Esperadas: <b className="num text-white">{t.cant}</b></p>
      <div className="mt-3 inline-block bg-panel2 rounded px-1"><Dot dot={t.dot} /></div>
    </>,
    <>
      <CircleCheck size={72} className="mx-auto text-[#4ade80]" />
      <p className="font-cond font-bold text-3xl mt-4">Acomodado</p>
      <p className="text-white/70 mt-2">{cant} pzas en {t.ubic}</p>
    </>,
  ][paso]

  return (
    <>
      <Titulo sub="Así se ve la tarea en el Zebra (app Escaner). En celular esta misma vista ocupa toda la pantalla.">Modo escáner</Titulo>
      <div className="flex flex-col lg:flex-row gap-8 items-start">
        <div className="mx-auto lg:mx-0 w-full max-w-[380px] rounded-[2.2rem] bg-[#1f2730] p-3 shadow-2xl">
          <div className="rounded-[1.7rem] bg-azul-hondo text-white min-h-[620px] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-5 pt-4 pb-3 text-sm">
              <span className="flex items-center gap-1"><ChevronLeft size={18} />Acomodar {t.doc}</span>
              <span className="num">{(i % TAREAS.length) + 1} de {TAREAS.length}</span>
            </div>
            <div className="h-1.5 bg-white/10 mx-5 rounded-full"><div className="h-full bg-etiqueta rounded-full" style={{ width: `${((paso + 1) / 4) * 100}%` }} /></div>

            <div className="flex-1 flex flex-col justify-center text-center px-6">{pantalla}</div>

            {error && <div role="alert" className="mx-4 mb-3 bg-rojo rounded-lg px-4 py-3 flex gap-2 text-left font-medium"><CircleAlert className="shrink-0" />{error}</div>}

            <div className="p-4 space-y-2">
              {paso < 2 && (
                <button onClick={() => { setPaso(paso + 1); setError(null) }} className="w-full bg-etiqueta text-negro font-bold rounded-xl py-4 text-lg flex items-center justify-center gap-2">
                  <ScanBarcode />Simular escaneo correcto
                </button>
              )}
              {paso === 0 && (
                <button onClick={() => setError(`Escaneaste BCE-A-04-1. Esta tarea es en ${t.ubic}.`)} className="w-full border border-white/25 rounded-xl py-3">Simular ubicación equivocada</button>
              )}
              {paso === 1 && (
                <button onClick={() => setError('Esa llanta es 205/60R16. Escanea una 205/55R16.')} className="w-full border border-white/25 rounded-xl py-3">Simular llanta equivocada</button>
              )}
              {paso === 2 && <button onClick={() => setPaso(3)} className="w-full bg-etiqueta text-negro font-bold rounded-xl py-4 text-lg">Confirmar {cant}</button>}
              {paso === 2 && <button className="w-full border border-white/25 rounded-xl py-3">Reportar dañada o faltante</button>}
              {paso === 3 && <button onClick={siguiente} className="w-full bg-etiqueta text-negro font-bold rounded-xl py-4 text-lg">Siguiente tarea</button>}
            </div>
          </div>
        </div>

        <div className="max-w-md text-gris space-y-3">
          <h2 className="ancha font-bold text-xl text-tinta">Reglas de la pantalla RF</h2>
          <p>Una sola instrucción grande por pantalla: a dónde ir, qué escanear y cuántas.</p>
          <p>El gatillo del Zebra escanea; casi nada se teclea. Si la ubicación o la llanta no es la correcta, el equipo suena, vibra y explica qué hacer.</p>
          <p>Si se cae el Wi-Fi, los escaneos se guardan en el equipo y se envían al volver la señal.</p>
          <p>Faltante o dañada se reporta en dos toques, con foto.</p>
        </div>
      </div>
    </>
  )
}
