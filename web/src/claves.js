// Claves de unidad de negocio del ERP (las que usa almped.PedTransfer para el cross-dock, almped.pedsuc, etc.).
// Fuente: tabla `sucursal`, campo `empbu`, de cada una de las 16 bases (consulta de solo lectura, WMS/datos/claves3.py, 2026-11-24).
// SMN47, SMN27 y SMWEB no tienen base propia entre las que lee el WMS; SMNBQ (Bodega Querétaro) sí: mllnbq (2026-12-01).
export const UNIDADES = [
  { bu: 'SMN01', clave: 'CEL', nombre: 'Celaya', erp: 'MULTILLANTAS NIETO CELAYA' },
  { bu: 'SMN02', clave: 'QRO', nombre: 'Querétaro', erp: 'MULTILLANTAS NIETO QUERETARO' },
  { bu: 'SMN03', clave: 'SIL', nombre: 'Silao', erp: 'MULTILLANTAS NIETO SILAO' },
  { bu: 'SMN05', clave: 'TLA', nombre: 'Tlalnepantla', erp: 'MULTILLANTAS NIETO TLALNEPANTLA' },
  { bu: 'SMN12', clave: 'REN', nombre: 'Renovado', erp: 'MULTILLANTAS NIETO RENOVADO' },
  { bu: 'SMN14', clave: 'LEO', nombre: 'Bodega Central León', erp: 'BODEGA CENTRAL LEON' },
  { bu: 'SMN15', clave: 'SLP', nombre: 'San Luis Potosí', erp: 'MULTILLANTAS NIETO SAN LUIS POTOSI' },
  { bu: 'SMN18', clave: 'BCE', nombre: 'Bodega Celaya', erp: 'MULTILLANTAS BODEGA CELAYA' },
  { bu: 'SMN19', clave: 'AGS', nombre: 'Aguascalientes', erp: 'MULTILLANTAS NIETO AGS' },
  { bu: 'SMN31', clave: 'IRA', nombre: 'Irapuato', erp: 'MULTILLANTAS NIETO IRAPUATO' },
  { bu: 'SMN36', clave: 'GDL', nombre: 'Guadalajara', erp: 'MULTILLANTAS NIETO GUADALAJARA' },
  { bu: 'SMN41', clave: 'IRC', nombre: 'Irapuato Centro', erp: 'MULTILLANTAS NIETO IRAPUATO CENTRO' },
  { bu: 'SMN43', clave: 'ALT', nombre: 'Altamira', erp: 'MULTILLANTAS NIETO ALTAMIRA' },
  { bu: 'SMN44', clave: 'VIGA', nombre: 'La Viga', erp: 'MULTILLANTAS NIETO LA VIGA' },
  { bu: 'SMBAM', clave: 'BALT', nombre: 'Bodega Altamira', erp: 'MULTILLANTAS NIETO BODEGA ALTAMIRA' },
  { bu: 'BMRT2', clave: 'MRT2', nombre: 'Bodega MRT 2', erp: 'BODEGA MRT 2' },
  { bu: 'SMNBQ', clave: 'BQRO', nombre: 'Bodega Querétaro', erp: 'MULTILLANTAS BODEGA QUERETARO' }, // base mllnbq en el servidor de Renovado (2026-12-01)
  { bu: 'SMWEB', nombre: 'Venta web' },
  { bu: 'SMN47', nombre: 'San Juan del Río' },
  { bu: 'SMN27', nombre: 'Licitaciones' },
]
const POR_BU = Object.fromEntries(UNIDADES.map((u) => [u.bu, u]))
// "SMN05" -> "Tlalnepantla"; si no se conoce, regresa la clave tal cual
export const nombreBU = (bu) => POR_BU[String(bu || '').trim()]?.nombre || bu

// Destinos y orígenes de traspaso: el ERP los guarda como texto libre (almtra.tradn / traon), escrito de varias formas.
const ALIAS = {
  ags: 'Aguascalientes', qro: 'Querétaro', 'bodega qro': 'Bodega Querétaro', 'bga qro': 'Bodega Querétaro', sjr: 'San Juan del Río', cel: 'Celaya',
  'b. central leon': 'Bodega Central León', 'bc leon': 'Bodega Central León', 'bodega2 mrt': 'Bodega MRT 2',
  's.l.p. matriz': 'San Luis Potosí', 'slp matriz': 'San Luis Potosí', 'san luis matriz': 'San Luis Potosí', 'san luis potosi matriz': 'San Luis Potosí',
  'irap. centro': 'Irapuato Centro', 'encia web': 'Venta web',
}
export function nombreLibre(t) {
  const s = String(t || '').trim().toLowerCase().replace(/^(entrada trasnfer|sal\.tran\.)\s*/, '')
  return s ? ALIAS[s] || String(t).trim().replace(/^(Entrada Trasnfer|Sal\.Tran\.)\s*/i, '') : 'Sin dato'
}
// shortcut: alias escritos a mano con lo visto en las 16 bases (2026-11-24); si aparece otra forma, agregarla aquí
console.assert(nombreLibre('Sjr') === 'San Juan del Río' && nombreLibre('Sal.Tran.Irap. Centro') === 'Irapuato Centro' && nombreLibre('Guadalajara') === 'Guadalajara' && nombreLibre('') === 'Sin dato')
