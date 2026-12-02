// Reglas del área de trabajo SIN dependencias del navegador: las usan la plataforma (modelo.js) y wms-api (server/),
// para que la Zebra y la pantalla asignen exactamente el mismo lugar. Reglas de operación: docs/10-reglas-cotejo.md

// guarda = la zona tiene ubicaciones (pisos y secciones); las demás solo marcan el área
export const USOS_ZONA = {
  almacenaje: { txt: 'Almacenaje', color: '#3BA3E6', guarda: true },
  baterias: { txt: 'Baterías', color: '#B07CFF', guarda: true },
  garantias: { txt: 'Garantías', color: '#FF7A45', guarda: true },
  cuarentena: { txt: 'Cuarentena', color: '#F23B3B', guarda: true },
  cascos: { txt: 'Cascos', color: '#9AA5B1', guarda: true },
  recepcion: { txt: 'Recepción', color: '#2FD38A', guarda: false },
  embarque: { txt: 'Embarque', color: '#FFB020', guarda: false },
  oficina: { txt: 'Oficina', color: '#4C5D70', guarda: false },
}
export const guarda = (e) => e.tipo === 'zona' && USOS_ZONA[e.uso]?.guarda

// Rectángulo real ocupado (rot 90 intercambia ancho y fondo)
export const caja = (e) => (e.rot % 180 ? { x: e.x, y: e.y, w: e.h, h: e.w } : { x: e.x, y: e.y, w: e.w, h: e.h })

const dos = (n) => String(n).padStart(2, '0')
export const codigoRackDe = (r, clave) => `${clave}-${r.pasillo}-${dos(r.numero)}`
export const codigoZonaDe = (z, piso, sec, clave) => `${clave}-${z.codigo}${piso > 1 ? `-T${piso - 1}` : ''}-L${dos(sec)}`
export const nombreLote = (cod) => { const m = /-([A-Z0-9]+)(?:-T(\d+))?-L(\d+)$/.exec(cod || ''); return m ? `Zona ${m[1]}${m[2] ? `, tapanco ${m[2]}` : ''}, lote ${+m[3]}` : cod }

// ---- Acomodo por medida (docs/06) ----
export const FAMILIAS = {
  auto: { txt: 'Auto rin 12 a 15', rines: [12, 13, 14, 15] },
  suv: { txt: 'Camioneta y SUV rin 16 a 18', rines: [16, 17, 18] },
  alto: { txt: 'Rin 19 o más', rines: [19, 20, 21, 22, 23, 24] },
  camion: { txt: 'Camión (17.5, 19.5, 22.5, 24.5)', rines: [17.5, 19.5, 22.5, 24.5] },
}
const esCamion = (a) => a.tipo === 'Camión'

// Prioridad con la que una zona acepta un artículo: 3 medida exacta, 2 rin, 1 familia, 0 cualquiera, -1 no lo acepta
export function acepta(z, a) {
  if (!guarda(z) || !a) return -1
  if (z.uso === 'baterias') return a.tipo === 'Batería' ? 2 : -1
  if (a.tipo === 'Batería' || z.uso !== 'almacenaje') return -1 // garantías, cuarentena y cascos tienen su propio flujo
  const g = z.guardaMedidas || { tipo: 'cualquiera', valores: [] }
  if (g.tipo === 'medida') return g.valores.includes(a.medida) ? 3 : -1
  if (g.tipo === 'rin') return a.rin && g.valores.includes(a.rin) && !(esCamion(a) && !g.valores.some((v) => v % 1)) ? 2 : -1
  if (g.tipo === 'familia') return g.valores.some((f) => (f === 'camion' ? esCamion(a) : !esCamion(a) && FAMILIAS[f]?.rines.includes(a.rin))) ? 1 : -1
  return 0
}

// Geometría de la llanta a partir de la medida: ancho y diámetro exterior en metros
export function geometria(m) {
  if (!m) return null
  let x = /^(?:LT|P)?(\d{3})\/(\d{2})Z?R(\d{2}(?:\.\d)?)/i.exec(m)
  if (x) return { ancho: x[1] / 1000, diam: (x[3] * 25.4 + 2 * x[1] * x[2] / 100) / 1000 }
  x = /^(?:LT|P)?(\d{3})R(\d{2})/i.exec(m) // 165R14: serie 82
  if (x) return { ancho: x[1] / 1000, diam: (x[2] * 25.4 + 2 * x[1] * 0.82) / 1000 }
  x = /^(\d{1,2}(?:\.\d{1,2})?)R(\d{2}(?:\.\d)?)/i.exec(m) // camión en pulgadas: 11R22.5, serie 90
  if (x) return { ancho: x[1] * 0.0254, diam: (x[2] * 25.4 + 2 * x[1] * 25.4 * 0.9) / 1000 }
  x = /^(\d{2})\/(\d{2})R(\d{2})/i.exec(m) // moto 90/90R18
  if (x) return { ancho: x[1] / 1000, diam: (x[3] * 25.4 + 2 * x[1] * x[2] / 100) / 1000 }
  return null
}

// Piezas de una medida que caben en una sección: pilas acostadas con 5 cm de holgura
export function capacidadSeccion(z, m) {
  const g = geometria(m)
  if (!g) return z.capSeccion
  const c = caja(z), cols = z.rot % 180 ? z.filas : z.cols, filas = z.rot % 180 ? z.cols : z.filas
  const alto = Math.min(z.altoPila || 2, z.pisos > 1 ? z.altoPiso - 0.3 : 99)
  const pilas = Math.floor(c.w / cols / (g.diam + 0.05)) * Math.floor(c.h / filas / (g.diam + 0.05))
  return Math.max(0, pilas * Math.floor(alto / g.ancho))
}

export const CAP_RACK = { llanta: 16, camion: 6, bateria: 10 }
export const RACK_TIPO = { llanta: 'Llanta', camion: 'Camión', bateria: 'Batería' }

// ---- Ubicaciones del plano ----
// Todas las ubicaciones donde se guarda (lotes de zona y bahías de rack), en orden de llenado
export function lugaresGuarda(plano, clave) {
  const out = []
  for (const e of plano?.elementos || []) {
    if (e.tipo === 'rack') {
      for (let nv = 1; nv <= (e.niveles || 0); nv++) for (let b = 1; b <= (e.bahias || 0); b++)
        out.push({ codigo: `${codigoRackDe(e, clave)}-${nv}-${b}`, nombre: `Rack ${e.pasillo}-${dos(e.numero)}, nivel ${nv}, bahía ${b}`, zona: `${e.pasillo}-${dos(e.numero)}`, tipo: 'RACK', e, piso: nv })
    } else if (guarda(e)) {
      for (let p = 1; p <= (e.pisos || 1); p++) for (let s = 1; s <= (e.filas || 0) * (e.cols || 0); s++) {
        const codigo = codigoZonaDe(e, p, s, clave)
        out.push({ codigo, nombre: nombreLote(codigo), zona: e.codigo, tipo: 'LOTE', e, piso: p })
      }
    }
  }
  return out
}

// Lugares especiales de la operación (docs/10): zona muerta, embarque y apartado de dañadas
export function especiales(plano, clave) {
  const els = plano?.elementos || []
  const rec = els.find((e) => e.tipo === 'zona' && e.uso === 'recepcion')
  const emb = els.find((e) => e.tipo === 'zona' && e.uso === 'embarque')
  const dan = els.find((e) => e.tipo === 'zona' && (e.uso === 'cuarentena' || e.uso === 'garantias'))
  return {
    rec: rec ? { codigo: `${clave}-${rec.codigo}`, nombre: 'Zona muerta (recepción)' } : null,
    emb: emb ? { codigo: `${clave}-${emb.codigo}`, nombre: 'Embarque' } : null,
    dan: dan ? { codigo: codigoZonaDe(dan, 1, 1, clave), nombre: `Dañadas (${dan.nombre || dan.codigo})` } : { codigo: `${clave}-DAN`, nombre: 'Apartado de dañadas' },
  }
}

// Todas las ubicaciones válidas para escanear: lotes, bahías y los lugares especiales
export function ubicacionesValidas(plano, clave) {
  const esp = especiales(plano, clave)
  return [...[esp.rec, esp.emb, esp.dan].filter(Boolean).map((x) => ({ ...x, zona: x.codigo.split('-').pop(), tipo: 'ESPECIAL' })),
    ...lugaresGuarda(plano, clave).filter((l) => l.codigo !== esp.dan.codigo).map(({ e, piso, ...l }) => l)] // eslint-disable-line no-unused-vars
}

// ---- Dónde va cada llanta ----
// ocup: Map codigo -> Map(clave -> piezas). Devuelve el mejor lugar con espacio para el artículo, o null.
// Regla: zona de su medida > rin > familia, luego racks de su tipo, al final desborde; dentro de la zona,
// el lote que ya tiene ese artículo, luego el de su medida, luego el más libre. Una medida por lote.
export function mejorLugar(lugares, ocup, a, arts) {
  if (!a) return null
  const porElemento = new Map()
  for (const l of lugares) { if (!porElemento.has(l.e)) porElemento.set(l.e, []); porElemento.get(l.e).push(l) }
  const els = [...porElemento.keys()]
  const zonasPr = els.filter((e) => e.tipo === 'zona' && acepta(e, a) > 0).sort((x, y) => acepta(y, a) - acepta(x, a))
  const racks = els.filter((e) => e.tipo === 'rack' && RACK_TIPO[e.almacenaje] === a.tipo)
  const desborde = els.filter((e) => e.tipo === 'zona' && acepta(e, a) === 0)
  const motivo = (e) => (e.tipo === 'rack' ? 'rack de su tipo' : ['zona de desborde', 'su familia', 'su rin', 'su medida'][acepta(e, a)])
  for (const e of [...zonasPr, ...racks, ...desborde]) {
    const cap = e.tipo === 'rack' ? CAP_RACK[e.almacenaje] : a.medida ? capacidadSeccion(e, a.medida) : e.capSeccion
    if (!cap) continue
    let mejor = null
    for (const l of porElemento.get(e)) {
      const hay = ocup.get(l.codigo) || new Map()
      const otraMedida = [...hay.keys()].some((c) => hay.get(c) > 0 && (arts[c]?.medida || c) !== (a.medida || a.clave))
      const usado = [...hay.values()].reduce((s, n) => s + n, 0), libre = otraMedida ? 0 : cap - usado
      if (libre <= 0) continue
      const puntos = ((hay.get(a.clave) || 0) > 0 ? 3e6 : usado > 0 ? 2e6 : 0) + libre * 10 - l.piso
      if (!mejor || puntos > mejor.puntos) mejor = { ...l, libre, puntos, motivo: motivo(e) }
    }
    if (mejor) return mejor
  }
  return null
}

// Plan de acomodo de todo lo que está en zona muerta: tareas por lugar (por tandas) y lo que ya no cabe.
// existencia: [{ ubicacion, clave, cantidad }] real; arts: catálogo por clave.
export function planAcomodo(plano, clave, existencia, arts) {
  const esp = especiales(plano, clave), lugares = lugaresGuarda(plano, clave)
  const ocup = new Map()
  const sumar = (cod, c, n) => { if (!ocup.has(cod)) ocup.set(cod, new Map()); const m = ocup.get(cod); m.set(c, (m.get(c) || 0) + n) }
  const enRec = []
  for (const x of existencia) {
    if (!(x.cantidad > 0)) continue
    if (esp.rec && x.ubicacion === esp.rec.codigo) enRec.push(x)
    else sumar(x.ubicacion, x.clave, x.cantidad)
  }
  // Orden fijo para que la Zebra y la plataforma calculen igual: por medida y clave
  enRec.sort((x, y) => String(arts[x.clave]?.medida).localeCompare(String(arts[y.clave]?.medida)) || x.clave.localeCompare(y.clave))
  const tareas = [], sinLugar = []
  for (const x of enRec) {
    const a = arts[x.clave]
    let n = x.cantidad
    while (n > 0) {
      const d = mejorLugar(lugares, ocup, a, arts)
      if (!d) { sinLugar.push({ clave: x.clave, cantidad: n }); break }
      const c = Math.min(n, d.libre)
      sumar(d.codigo, x.clave, c)
      const t = tareas.find((y) => y.clave === x.clave && y.destino === d.codigo)
      if (t) t.cantidad += c
      else tareas.push({ clave: x.clave, destino: d.codigo, nombre: d.nombre, motivo: d.motivo, cantidad: c })
      n -= c
    }
  }
  return { rec: esp.rec, tareas, sinLugar, ocup, lugares }
}

// Dónde iría UNA llanta más de este artículo, contando lo que ya espera en zona muerta
export function sugerirLugar(plano, clave, existencia, arts, a) {
  const p = planAcomodo(plano, clave, existencia, arts)
  return mejorLugar(p.lugares, p.ocup, a, arts)
}
