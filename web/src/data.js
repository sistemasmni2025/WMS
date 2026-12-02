// Datos del prototipo. Si existen archivos en public/reales/ (extraídos en solo lectura con WMS/datos/extraer.py, y
// renovados por la tarea programada de WMS/datos/actualizar.py) se usan los datos reales de la sucursal elegida; si no,
// los de ejemplo. Se leen al abrir la página, así cada apertura trae la última extracción. En Fase 1: API /wms/api.
const leer = (f) => fetch(`${import.meta.env.BASE_URL}reales/${f}.json`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null)
const INDICE = (await leer('indice')) || []
let suc = 'BCE'
try { suc = localStorage.getItem('wms.sucursal') || 'BCE'; localStorage.removeItem('wms.datos') } catch { /* sin almacenamiento */ }
const REALES = INDICE.some((i) => i.clave === suc) ? await leer(suc) : null // solo se descarga la sucursal elegida

export const SUCURSALES_REALES = INDICE
export const HAY_REALES = INDICE.length > 0
export const MODO_DATOS = REALES ? 'reales' : 'ejemplo'
export const FECHA_REALES = REALES?.generado
const recargar = (k, v) => { try { localStorage.setItem(k, v) } catch { /* sin almacenamiento */ } location.reload() }
export const cambiarSucursal = (c) => recargar('wms.sucursal', c)
const R = MODO_DATOS === 'reales'
// Claves y descripciones imitan el catálogo almcat (almcve, almnpart=MSPN, almcbar).

export const SUCURSAL = R ? { clave: REALES.sucursal, nombre: REALES.nombre } : { clave: 'BCE', nombre: 'Bodega Celaya' }
export const USUARIO = { nombre: 'Jefe de almacén', rol: 'jefe' }

const EJ_ARTICULOS = {
  '1020551': { clave: '1020551', mspn: '03528709387421', ean: '3528709387421', desc: 'Michelin Primacy 4 205/55R16 91V', medida: '205/55R16', marca: 'Michelin', tipo: 'Llanta' },
  '1026570': { clave: '1026570', mspn: '00714532049312', ean: '0714532049312', desc: 'BFGoodrich All-Terrain T/A KO2 LT265/70R17 121S', medida: '265/70R17', marca: 'BFGoodrich', tipo: 'Llanta' },
  '1022560': { clave: '1022560', mspn: '03528701855228', ean: '3528701855228', desc: 'Michelin LTX Force 225/60R17 99H', medida: '225/60R17', marca: 'Michelin', tipo: 'Llanta' },
  '1019565': { clave: '1019565', mspn: '00723387012284', ean: '0723387012284', desc: 'Uniroyal Tiger Paw Touring 195/65R15 91H', medida: '195/65R15', marca: 'Uniroyal', tipo: 'Llanta' },
  '2029580': { clave: '2029580', mspn: '03528704412602', ean: '3528704412602', desc: 'Michelin X Multi Z 295/80R22.5 152/148L', medida: '295/80R22.5', marca: 'Michelin', tipo: 'Camión' },
  '5000024': { clave: '5000024', mspn: '7501055310014', ean: '7501055310014', desc: 'Batería LTH Hi-Tec H-24R-530', medida: '—', marca: 'LTH', tipo: 'Batería' },
  '1021555': { clave: '1021555', mspn: '03528706011917', ean: '3528706011917', desc: 'Michelin Pilot Sport 4 215/55R17 98W', medida: '215/55R17', marca: 'Michelin', tipo: 'Llanta' },
}

// Documentos que llegan del ERP: lo "virtual". fisico = lo escaneado en piso.
const EJ_ENTRADAS = [
  {
    folio: 'PED-48213', tipo: 'Pedido a proveedor', origen: 'Industrias Michelin', llegada: '08:40', estado: 'En cotejo', anden: 'Andén 2',
    lineas: [
      { clave: '1020551', virtual: 24, fisico: 24, dot: '3824', ubic: 'BCE-A-03-2' },
      { clave: '1022560', virtual: 16, fisico: 12, dot: '4124', ubic: 'BCE-A-05-1' },
      { clave: '1021555', virtual: 8, fisico: 9, dot: '3624', ubic: 'BCE-A-06-3' },
      { clave: '2029580', virtual: 10, fisico: 0, dot: null, ubic: 'BCE-C-01-1' },
    ],
  },
  {
    folio: 'TRA-10552', tipo: 'Traspaso entrante', origen: 'LEO Bodega Central León', llegada: '10:15', estado: 'Por recibir', anden: 'Andén 1',
    lineas: [
      { clave: '1026570', virtual: 12, fisico: 0, dot: null, ubic: 'BCE-B-02-1' },
      { clave: '1019565', virtual: 20, fisico: 0, dot: null, ubic: 'BCE-A-01-2' },
    ],
  },
  {
    folio: 'PED-48190', tipo: 'Pedido a proveedor', origen: 'Acumuladores LTH', llegada: 'Ayer 17:05', estado: 'Cerrada con diferencia', anden: 'Andén 3',
    lineas: [{ clave: '5000024', virtual: 30, fisico: 28, dot: null, ubic: 'BCE-BAT-01' }],
  },
]

const EJ_SALIDAS = [
  {
    folio: 'TRA-10571', tipo: 'Traspaso saliente', origen: 'CEL Celaya', llegada: 'Corte 12:00', estado: 'Surtiendo', anden: 'Andén 4',
    lineas: [
      { clave: '1020551', virtual: 8, fisico: 8, dot: '2824', ubic: 'BCE-A-03-1', juego: false },
      { clave: '1026570', virtual: 4, fisico: 2, dot: '1924', ubic: 'BCE-B-02-2', juego: true },
      { clave: '5000024', virtual: 6, fisico: 0, dot: null, ubic: 'BCE-BAT-01', juego: false },
    ],
  },
  {
    folio: 'OE-3318', tipo: 'Orden de entrega', origen: 'Transportes del Bajío (consigna)', llegada: 'Corte 14:00', estado: 'Por surtir', anden: 'Andén 4',
    lineas: [{ clave: '2029580', virtual: 12, fisico: 0, dot: null, ubic: 'BCE-C-01-2', juego: false }],
  },
  {
    folio: 'FAC-77120', tipo: 'Venta mostrador', origen: 'Taller Hermanos Ruiz', llegada: 'Entregada 09:12', estado: 'Entregada', anden: 'Mostrador',
    lineas: [{ clave: '1022560', virtual: 4, fisico: 4, dot: '3324', ubic: 'BCE-A-05-2', juego: true }],
  },
]

// Existencia por ubicación y DOT (wms_existencia) contra lo que dice el ERP (sucursalarticulo.almstock)
const EJ_EXISTENCIAS = [
  { clave: '1020551', erp: 52, ubicaciones: [{ ubic: 'BCE-A-03-1', dot: '2824', cant: 20 }, { ubic: 'BCE-A-03-2', dot: '3824', cant: 24 }, { ubic: 'BCE-A-04-1', dot: '0924', cant: 8 }] },
  { clave: '1022560', erp: 30, ubicaciones: [{ ubic: 'BCE-A-05-1', dot: '4124', cant: 12 }, { ubic: 'BCE-A-05-2', dot: '3324', cant: 14 }] },
  { clave: '1026570', erp: 18, ubicaciones: [{ ubic: 'BCE-B-02-2', dot: '1924', cant: 6 }, { ubic: 'BCE-B-02-3', dot: '4723', cant: 12 }] },
  { clave: '1019565', erp: 64, ubicaciones: [{ ubic: 'BCE-A-01-1', dot: '0523', cant: 40 }, { ubic: 'BCE-A-01-2', dot: '2224', cant: 24 }] },
  { clave: '2029580', erp: 22, ubicaciones: [{ ubic: 'BCE-C-01-2', dot: '1424', cant: 22 }] },
  { clave: '5000024', erp: 40, ubicaciones: [{ ubic: 'BCE-BAT-01', dot: null, cant: 34 }] },
  { clave: '1021555', erp: 9, ubicaciones: [{ ubic: 'BCE-A-06-3', dot: '3624', cant: 9 }] },
]

const EJ_TRASPASOS = [
  { folio: 'TRA-10552', ruta: 'LEO → BCE', piezas: 32, salida: 'Hoy 07:30', horas: 3, estado: 'En tránsito' },
  { folio: 'TRA-10498', ruta: 'BCE → QRO', piezas: 18, salida: 'Jue 16:10', horas: 66, estado: 'En tránsito' },
  { folio: 'TRA-10571', ruta: 'BCE → CEL', piezas: 18, salida: 'Hoy 12:00', horas: 0, estado: 'Surtiendo' },
  { folio: 'TRA-10431', ruta: 'BALT → BCE', piezas: 40, salida: 'Mar 09:00', horas: 0, estado: 'Recibido con diferencia' },
]

// Lo físico que capturan las Zebra (wms-api, docs/09): piezas por partida y existencia por ubicación.
// Si el servidor no responde, la plataforma sigue con lo del ERP y todo sin escanear.
export const ESCANEADO = R ? await fetch(`${import.meta.env.BASE_URL}api/estado/${REALES.sucursal}`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null) : null
if (ESCANEADO) {
  for (const [lista, docs] of [[REALES.entradas, ESCANEADO.documentos.entradas], [REALES.salidas, ESCANEADO.documentos.salidas]]) {
    for (const d of lista) {
      const w = docs[d.folio]
      if (!w) continue
      const hecho = { ...w.hecho }
      for (const l of d.lineas) { l.fisico = hecho[l.clave] || 0; l.danadas = w.danadas?.[l.clave] || 0; hecho[l.clave] = 0 } // si la clave se repite, todo va a la primera partida
      for (const [clave, n] of Object.entries(hecho)) if (n) d.lineas.push({ clave, virtual: 0, fisico: n, danadas: w.danadas?.[clave] || 0, dot: null, ubic: null }) // escaneado fuera del documento
      d.terminado = w.terminado && { en: w.terminado, por: w.por, resultado: w.resultado, motivo: w.motivo }
    }
  }
  const porClave = new Map(REALES.existencias.map((e) => [e.clave, e]))
  // Zona muerta, embarque y dañadas no cuentan como "acomodadas": van aparte (docs/10)
  const ESPECIAL = { [ESCANEADO.especiales?.rec]: 'zonaMuerta', [ESCANEADO.especiales?.emb]: 'embarque', [ESCANEADO.especiales?.dan]: 'danadas' }
  for (const x of ESCANEADO.existencia) {
    let e = porClave.get(x.clave)
    if (!e) porClave.set(x.clave, (e = { clave: x.clave, erp: 0, ubicaciones: [], red: {} })) && REALES.existencias.push(e)
    const k = ESPECIAL[x.ubicacion]
    if (k) e[k] = (e[k] || 0) + x.cantidad
    else e.ubicaciones.push({ ubic: x.ubicacion, cant: x.cantidad, dot: null })
  }
}

export const ARTICULOS = R ? { ...EJ_ARTICULOS, ...REALES.articulos } : EJ_ARTICULOS
export const ENTRADAS = R ? REALES.entradas : EJ_ENTRADAS
export const SALIDAS = R ? REALES.salidas : EJ_SALIDAS
export const EXISTENCIAS = R ? REALES.existencias : EJ_EXISTENCIAS
export const TRASPASOS = R ? REALES.traspasos : EJ_TRASPASOS

export const CONTEOS = [
  { id: 'CC-221', zona: 'Pasillo A, racks 01–03', ubicaciones: 12, avance: 12, diferencias: 1, estado: 'Por aprobar' },
  { id: 'CC-222', zona: 'Baterías', ubicaciones: 2, avance: 0, diferencias: 0, estado: 'Programado' },
  { id: 'CC-219', zona: 'Pasillo C (camión)', ubicaciones: 6, avance: 6, diferencias: 0, estado: 'Cerrado' },
]


export const edadDot = (dot) => {
  if (!dot) return null
  const sem = +dot.slice(0, 2), anio = 2000 + +dot.slice(2)
  const fab = new Date(anio, 0, 1 + (sem - 1) * 7)
  return Math.floor((new Date(2026, 10, 23) - fab) / (30.44 * 864e5))
}

// Normaliza "205/55R16", "2055516", "205 55 16" a dígitos para buscar por medida
export const normMedida = (s) => s.replace(/[^0-9]/g, '')

export function buscarArticulo(codigo) {
  const c = codigo.trim()
  return Object.values(ARTICULOS).find((a) => a.clave === c || a.mspn === c || a.ean === c)
}
