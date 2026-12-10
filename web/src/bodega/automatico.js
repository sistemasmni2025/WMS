// Construcción del área de trabajo con las mismas reglas que el diseño a mano, sin IA.
// La usa el asistente de armado: sin respuestas todo sale del inventario real; con ellas (andenes, áreas, ancho de pasillo
// y lo que quiere colocar: zonas, tapancos y filas de racks) arma eso. El resultado se guarda solo y se ajusta a mano.
import { ARTICULOS, EXISTENCIAS } from '../data'
import { acepta, capacidadSeccion, existenciaPorMedida, letraZona, nuevaZona, nuevoId, validar } from './modelo'

const SEC_W = 3.5, SEC_H = 3.3, COLS = 2, MARGEN = 1, HOLGURA = 1.15 // 15 % para crecer
const ESCALERA = 1.2 // espacio libre bajo una zona con tapanco para su escalera
const RACK_L = 6, RACK_F = 1.2 // rack de llanta: largo y fondo

// Grupos de medidas: camión aparte y autos por rin
function grupos(exist) {
  const camion = exist.filter((m) => m.art.tipo === 'Camión')
  const autos = exist.filter((m) => m.art.tipo !== 'Camión' && m.rin)
  const tramos = [['Rin 12 a 14', (r) => r <= 14], ['Rin 15', (r) => r === 15], ['Rin 16', (r) => r === 16], ['Rin 17', (r) => r === 17], ['Rin 18', (r) => r === 18], ['Rin 19 o más', (r) => r >= 19]]
  const lista = []
  if (camion.length) lista.push({ nombre: 'Camión', guarda: { tipo: 'familia', valores: ['camion'] }, medidas: camion })
  for (const [nombre, f] of tramos) {
    const ms = autos.filter((m) => f(m.rin))
    if (ms.length) lista.push({ nombre, guarda: { tipo: 'rin', valores: [...new Set(ms.map((m) => m.rin))].sort((a, b) => a - b) }, medidas: ms })
  }
  return lista
}

// Lotes que necesita un conjunto de medidas: suma por medida de piezas ÷ lo que cabe de esa medida en un lote
function lotesNecesarios(medidas) {
  const muestra = nuevaZona({ x: 0, y: 0, w: SEC_W, h: SEC_H, filas: 1, cols: 1, altoPila: 2 })
  let s = 0
  for (const m of medidas) s += (m.pzas * HOLGURA) / Math.max(1, capacidadSeccion(muestra, m.medida))
  return Math.max(COLS, Math.ceil(s / COLS) * COLS) // múltiplo de las columnas de la zona
}

// Para el asistente: cuántos lotes pide el inventario para lo que guardará una zona
export function lotesParaGuarda(guarda, exist = existenciaPorMedida()) {
  const prueba = nuevaZona({ guardaMedidas: guarda })
  const ms = exist.filter((m) => acepta(prueba, m.art) > 0)
  return { lotes: ms.length ? lotesNecesarios(ms) : COLS, piezas: ms.reduce((s, m) => s + m.pzas, 0), medidas: ms.length }
}
// Zonas sugeridas con el inventario: el asistente empieza con ellas ya puestas
export const zonasSugeridas = (exist = existenciaPorMedida()) =>
  grupos(exist).map((g) => ({ nombre: g.nombre, guarda: g.guarda, pisos: 1, lotes: lotesNecesarios(g.medidas), piezas: g.medidas.reduce((s, m) => s + m.pzas, 0) }))

const hayBaterias = () => EXISTENCIAS.some((e) => /BATER[IÍ]A|ACUMULADOR/i.test(ARTICULOS[e.clave]?.desc || ''))

// op (todo opcional): andenes, muroAndenes ('frente' | 'fondo'), areas { recepcion, embarque, baterias, oficina },
// pasillo (ancho en m) y zonas [{ nombre, guarda, pisos, lotes }] o filas de racks [{ racks: cantidad, nombre, niveles }].
// Sin op, todo sale del inventario.
export function disenarAutomatico(bodega, exist = existenciaPorMedida(), op = {}) {
  const { ancho, largo } = bodega
  const PASILLO = op.pasillo || 3
  const areas = { recepcion: true, embarque: true, oficina: false, baterias: hayBaterias(), ...op.areas }
  const els = [], resumen = { grupos: [], faltan: 0 }
  const z = (extra) => { const e = nuevaZona(extra); els.push(e); return e }

  // Frente de la nave: andenes sobre el muro; recepción, oficina y baterías a la izquierda; embarque a la derecha
  const nAnd = op.andenes ?? Math.max(2, Math.min(6, Math.floor(ancho / 10)))
  for (let i = 0; i < nAnd; i++) els.push({ id: nuevoId(), tipo: 'anden', nombre: `Andén ${i + 1}`, x: +((ancho / nAnd) * (i + 0.5) - 2).toFixed(1), y: -0.5, w: 4, h: 2, rot: 0 })
  const anchoFrente = Math.min(10, Math.max(5, (ancho - 2 * MARGEN) * 0.3))
  const finEmbarque = areas.embarque ? ancho - MARGEN - anchoFrente : ancho - MARGEN
  if (areas.embarque) z({ uso: 'embarque', nombre: 'Embarque y cross-dock', codigo: 'EMB', x: +finEmbarque.toFixed(1), y: MARGEN, w: +anchoFrente.toFixed(1), h: 6 })
  let xf = MARGEN
  const alFrente = (w, extra) => { if (xf + w > finEmbarque - 1 + 0.01) return; z({ x: +xf.toFixed(1), y: MARGEN, w, ...extra }); xf += w + 1 }
  if (areas.recepcion) alFrente(+anchoFrente.toFixed(1), { uso: 'recepcion', nombre: 'Recepción', codigo: 'REC', h: 6 })
  if (areas.oficina) alFrente(6, { uso: 'oficina', nombre: 'Oficina', codigo: 'OF', h: 5 })
  if (areas.baterias) alFrente(6, { uso: 'baterias', nombre: 'Baterías', codigo: 'BAT', h: 5, filas: 2, cols: 2, capSeccion: 30 })
  const yPasillo = MARGEN + 6 + 0.5
  els.push({ id: nuevoId(), tipo: 'pasillo', nombre: 'Principal', x: MARGEN, y: yPasillo, w: ancho - 2 * MARGEN, h: PASILLO, rot: 0 })

  // Almacenaje: columnas de zonas de 2 lotes de ancho separadas por pasillos
  const yIni = yPasillo + PASILLO + 0.5, yFin = largo - MARGEN, filasMax = Math.floor((yFin - yIni) / SEC_H)
  const colW = COLS * SEC_W, columnas = []
  for (let x = MARGEN; x + colW <= ancho - MARGEN + 0.01; x += colW + PASILLO) columnas.push({ x, y: yIni })
  columnas.forEach((c, i) => {
    if (i < columnas.length - 1) els.push({ id: nuevoId(), tipo: 'pasillo', nombre: String(i + 1), x: +(c.x + colW).toFixed(1), y: +yIni.toFixed(1), w: PASILLO, h: +(filasMax * SEC_H).toFixed(1), rot: 0 })
  })
  if (filasMax < 1 || !columnas.length) return { elementos: espejo(els, op, largo), resumen: { ...resumen, error: 'La nave es muy chica para zonas de almacenaje con estas medidas.' } }

  // Racks primero, al inicio de las columnas: parejas espalda con espalda a lo ancho de la columna, cada una con su pasillo enfrente
  let n = 0, col = 0, nPas = 0
  for (const g of (op.zonas || []).filter((x) => x.racks)) {
    const info = { nombre: g.nombre, racks: true, secciones: g.racks, asignadas: 0, zonas: [] }
    let resta = g.racks
    while (resta > 0 && col < columnas.length) {
      const c = columnas[col]
      if (yFin - c.y < 2 * RACK_F + 0.1) { col++; continue }
      const pas = `R${++nPas}`, dos = Math.min(2, resta)
      for (let k = 0; k < dos; k++) els.push({ id: nuevoId(), tipo: 'rack', pasillo: pas, numero: k + 1, x: +(c.x + (colW - RACK_L) / 2).toFixed(1), y: +(c.y + k * (RACK_F + 0.1)).toFixed(1),
        w: RACK_L, h: RACK_F, rot: 0, niveles: g.niveles || 4, bahias: 3, altoNivel: 0.9, almacenaje: 'llanta' })
      c.y += 2 * RACK_F + 0.1; resta -= dos; info.asignadas += dos; info.zonas.push(pas)
      if (yFin - c.y >= PASILLO + SEC_H) { els.push({ id: nuevoId(), tipo: 'pasillo', nombre: pas, x: +c.x.toFixed(1), y: +c.y.toFixed(1), w: colW, h: PASILLO, rot: 0 }); c.y += PASILLO }
      else col++
    }
    resumen.racksFaltan = (resumen.racksFaltan || 0) + resta
    resumen.grupos.push(info)
  }

  // Zonas: las que pidió el usuario o las del inventario
  const pedidas = (op.zonas || []).filter((x) => !x.racks)
  const lista = pedidas.length
    ? pedidas.map((g) => ({ ...g, pisos: g.pisos || 1, necesita: Math.max(COLS, Math.ceil((g.lotes || COLS) / COLS) * COLS), pzas: g.piezas || 0 }))
    : grupos(exist).map((g) => ({ ...g, pisos: 1, pzas: g.medidas.reduce((s, m) => s + m.pzas, 0), necesita: lotesNecesarios(g.medidas) })).sort((a, b) => b.pzas - a.pzas)
  // Si no cabe todo, el espacio se reparte en proporción para que ninguna zona se quede sin lugar
  const huella = (g) => g.necesita / g.pisos // con tapanco, cada metro de piso guarda el doble
  const disponibles = columnas.slice(col).reduce((s, c) => s + Math.floor((yFin - c.y) / SEC_H), 0) * COLS - COLS, necesarias = lista.reduce((s, g) => s + huella(g), 0)
  const factor = necesarias > disponibles ? Math.max(0, disponibles) / necesarias : 1
  for (const g of lista) {
    const asignadas = factor < 1 ? Math.max(COLS * g.pisos, Math.floor((g.necesita * factor) / (COLS * g.pisos)) * COLS * g.pisos) : g.necesita
    resumen.faltan += g.necesita - asignadas
    let resta = asignadas, parte = 0
    const info = { nombre: g.nombre, pzas: g.pzas, secciones: g.necesita, asignadas, zonas: [] }
    const extra = g.pisos > 1 ? ESCALERA : 0
    while (resta > 0 && col < columnas.length) {
      const c = columnas[col], filas = Math.min(Math.floor((yFin - c.y - extra) / SEC_H), Math.ceil(resta / (COLS * g.pisos)))
      if (filas < 1) { col++; continue }
      const codigo = letraZona(n++)
      z({ nombre: parte++ ? `${g.nombre} (${parte})` : g.nombre, codigo, x: +c.x.toFixed(1), y: +c.y.toFixed(1), w: colW, h: +(filas * SEC_H).toFixed(1), filas, cols: COLS,
        pisos: g.pisos, altoPila: 2, escalera: 'abajo', guardaMedidas: g.guarda || { tipo: 'cualquiera', valores: [] } })
      info.zonas.push(codigo); resta -= filas * COLS * g.pisos; c.y += filas * SEC_H + extra
      if (yFin - c.y < SEC_H) col++
    }
    if (resta > 0) resumen.faltan += resta
    info.asignadas -= Math.max(0, resta)
    resumen.grupos.push(info)
  }
  // Desborde: lo que quede libre en la columna actual (o la siguiente con espacio)
  const libre = columnas.slice(col).find((c) => yFin - c.y >= SEC_H)
  if (libre) { const filas = Math.floor((yFin - libre.y) / SEC_H); z({ nombre: 'Desborde', codigo: 'DES', x: +libre.x.toFixed(1), y: +libre.y.toFixed(1), w: colW, h: +(filas * SEC_H).toFixed(1), filas, cols: COLS }) }
  else resumen.sinDesborde = true
  return { elementos: espejo(els, op, largo), resumen }
}

// Andenes en el muro del fondo: se refleja todo el plano de arriba a abajo
function espejo(els, op, largo) {
  if (op.muroAndenes !== 'fondo') return els
  return els.map((e) => {
    const h = e.rot % 180 ? e.w : e.h
    return { ...e, y: +(largo - e.y - h).toFixed(1), ...(e.tipo === 'zona' && e.pisos > 1 ? { escalera: 'arriba' } : {}) }
  })
}

// Autoverificación: naves de prueba sin avisos (traslapes, pasillos, ozono, escaleras)
if (import.meta.env?.DEV) {
  const prueba = [
    { medida: '205/55R16', rin: 16, art: { tipo: 'Llanta', rin: 16, medida: '205/55R16' }, pzas: 400 },
    { medida: '11R22.5', rin: 22.5, art: { tipo: 'Camión', rin: 22.5, medida: '11R22.5' }, pzas: 300 },
    { medida: '175/70R13', rin: 13, art: { tipo: 'Llanta', rin: 13, medida: '175/70R13' }, pzas: 150 },
  ]
  const r = disenarAutomatico({ ancho: 40, largo: 30 }, prueba)
  console.assert(Object.keys(validar({ ancho: 40, largo: 30, elementos: r.elementos })).length === 0, 'automático sin avisos', r)
  console.assert(r.resumen.grupos.length === 3 && r.resumen.faltan === 0, 'tres grupos y todo cabe', r.resumen)
  const g = disenarAutomatico({ ancho: 50, largo: 40 }, prueba, { andenes: 3, muroAndenes: 'fondo', areas: { oficina: true, baterias: true }, pasillo: 3.5,
    zonas: [{ nombre: 'Camión', guarda: { tipo: 'familia', valores: ['camion'] }, pisos: 2, lotes: 8 }, { nombre: 'Auto', guarda: { tipo: 'rin', valores: [13, 16] }, pisos: 1, lotes: 6 }] })
  const av = validar({ ancho: 50, largo: 40, elementos: g.elementos })
  console.assert(Object.keys(av).length === 0, 'con tapanco y andenes al fondo sin avisos', av)
  const rk = disenarAutomatico({ ancho: 50, largo: 40 }, prueba, { zonas: [{ racks: 6, nombre: 'Racks', niveles: 4 }, { nombre: 'Auto', guarda: { tipo: 'rin', valores: [16] }, pisos: 1, lotes: 6 }] })
  const avr = validar({ ancho: 50, largo: 40, elementos: rk.elementos })
  console.assert(Object.keys(avr).length === 0 && rk.elementos.filter((e) => e.tipo === 'rack').length === 6 && !rk.resumen.racksFaltan, 'racks del asistente sin avisos', avr, rk.resumen)
}
