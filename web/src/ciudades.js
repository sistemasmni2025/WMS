// Ubica en el mapa la dirección de un proveedor tal como viene del ERP (catprov: provciu, provedo).
// Los datos vienen sucios (ciudad y estado invertidos, abreviados o cortados), así que se busca por ciudad,
// luego por estado y, si no, en la capital del estado. Todo local: no se manda nada a servicios externos.
// shortcut: precisión de ciudad; con la dirección exacta de cada proveedor se puede poner el punto exacto.
const norm = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]/g, '')

const CIUDADES = {
  cdmx: [19.4326, -99.1332, 'Ciudad de México'], df: [19.4326, -99.1332, 'Ciudad de México'], distritofederal: [19.4326, -99.1332, 'Ciudad de México'],
  ciudaddemexico: [19.4326, -99.1332, 'Ciudad de México'], mexicodf: [19.4326, -99.1332, 'Ciudad de México'], benitojuarez: [19.3727, -99.1564, 'Ciudad de México'],
  miguelhidalgo: [19.4250, -99.2000, 'Ciudad de México'], monterrey: [25.6866, -100.3161, 'Monterrey'], sanpedrogarza: [25.6573, -100.4029, 'San Pedro Garza García'],
  sannicolasdelosgarza: [25.7442, -100.2803, 'San Nicolás de los Garza'], apodaca: [25.7818, -100.1886, 'Apodaca'], guadalupe: [25.6775, -100.2597, 'Guadalupe'],
  guadalajara: [20.6597, -103.3496, 'Guadalajara'], zapopan: [20.7236, -103.3848, 'Zapopan'], tlaquepaque: [20.6409, -103.2934, 'Tlaquepaque'],
  queretaro: [20.5888, -100.3899, 'Querétaro'], santiagodeqro: [20.5888, -100.3899, 'Querétaro'], santiagodequeretaro: [20.5888, -100.3899, 'Querétaro'],
  sanluispotosi: [22.1565, -100.9855, 'San Luis Potosí'], slp: [22.1565, -100.9855, 'San Luis Potosí'], leon: [21.1221, -101.6866, 'León'],
  celaya: [20.5235, -100.8157, 'Celaya'], irapuato: [20.6767, -101.3563, 'Irapuato'], silao: [20.9437, -101.4270, 'Silao'], salamanca: [20.5739, -101.1957, 'Salamanca'],
  aguascalientes: [21.8853, -102.2916, 'Aguascalientes'], toluca: [19.2826, -99.6557, 'Toluca'], tlalnepantla: [19.5407, -99.1953, 'Tlalnepantla'],
  tultitlan: [19.6450, -99.1693, 'Tultitlán'], naucalpan: [19.4785, -99.2396, 'Naucalpan'], cuautitlan: [19.6700, -99.1800, 'Cuautitlán'], ecatepec: [19.6018, -99.0507, 'Ecatepec'],
  puebla: [19.0414, -98.2063, 'Puebla'], uruapan: [19.4167, -102.0569, 'Uruapan'], morelia: [19.7060, -101.1950, 'Morelia'], tijuana: [32.5149, -117.0382, 'Tijuana'],
  saltillo: [25.4232, -101.0053, 'Saltillo'], ramosarizpe: [25.5400, -100.9500, 'Ramos Arizpe'], altamira: [22.3933, -97.9437, 'Altamira'], tampico: [22.2331, -97.8611, 'Tampico'],
  veracruz: [19.1738, -96.1342, 'Veracruz'], merida: [20.9674, -89.5926, 'Mérida'], hermosillo: [29.0729, -110.9559, 'Hermosillo'], chihuahua: [28.6320, -106.0691, 'Chihuahua'],
  ciudadjuarez: [31.6904, -106.4245, 'Ciudad Juárez'], torreon: [25.5428, -103.4068, 'Torreón'], cuernavaca: [18.9186, -99.2342, 'Cuernavaca'], pachuca: [20.1011, -98.7591, 'Pachuca'],
  zacatecas: [22.7709, -102.5833, 'Zacatecas'], durango: [24.0277, -104.6532, 'Durango'], culiacan: [24.8091, -107.3940, 'Culiacán'], lagosdemoreno: [21.3570, -101.9310, 'Lagos de Moreno'],
  sanjuandelrio: [20.3889, -99.9961, 'San Juan del Río'], tepic: [21.5039, -104.8946, 'Tepic'], colima: [19.2433, -103.7250, 'Colima'], oaxaca: [17.0732, -96.7266, 'Oaxaca'],
}
// Estado: capital (y abreviaturas comunes en el ERP)
const ESTADOS = {
  aguascalientes: 'aguascalientes', ags: 'aguascalientes', bajacalifornia: [32.6245, -115.4523, 'Mexicali'], bc: [32.6245, -115.4523, 'Mexicali'],
  bajacaliforniasur: [24.1426, -110.3128, 'La Paz'], campeche: [19.8301, -90.5349, 'Campeche'], chiapas: [16.7521, -93.1152, 'Tuxtla Gutiérrez'], chihuahua: 'chihuahua',
  coahuila: 'saltillo', coah: 'saltillo', colima: 'colima', durango: 'durango', guanajuato: [21.0190, -101.2574, 'Guanajuato'], gto: [21.0190, -101.2574, 'Guanajuato'],
  guerrero: [17.5515, -99.5058, 'Chilpancingo'], hidalgo: 'pachuca', jalisco: 'guadalajara', jal: 'guadalajara', mexico: 'toluca', mex: 'toluca', edomex: 'toluca',
  estadodemexico: 'toluca', michoacan: 'morelia', mich: 'morelia', morelos: 'cuernavaca', nayarit: 'tepic', nuevoleon: 'monterrey', nl: 'monterrey', oaxaca: 'oaxaca',
  puebla: 'puebla', pue: 'puebla', queretaro: 'queretaro', qro: 'queretaro', quintanaroo: [18.5001, -88.2961, 'Chetumal'], sanluispotosi: 'sanluispotosi', slp: 'sanluispotosi',
  sinaloa: 'culiacan', sonora: 'hermosillo', tabasco: [17.9892, -92.9475, 'Villahermosa'], tamaulipas: [23.7369, -99.1411, 'Ciudad Victoria'], tamps: [23.7369, -99.1411, 'Ciudad Victoria'],
  tlaxcala: [19.3182, -98.2375, 'Tlaxcala'], veracruz: [19.5438, -96.9102, 'Xalapa'], ver: [19.5438, -96.9102, 'Xalapa'], yucatan: 'merida', zacatecas: 'zacatecas',
  df: 'cdmx', cdmx: 'cdmx', distritofederal: 'cdmx', ciudaddemexico: 'cdmx',
}

const deCiudad = (t) => {
  const n = norm(t)
  if (n.length < 2) return null
  if (CIUDADES[n]) return CIUDADES[n]
  if (n.length < 5) return null
  const k = Object.keys(CIUDADES).find((c) => c.length >= 5 && (n.startsWith(c) || c.startsWith(n))) // nombres cortados o con colonia pegada
  return k ? CIUDADES[k] : null
}
const deEstado = (t) => {
  const v = ESTADOS[norm(t)]
  return !v ? null : typeof v === 'string' ? CIUDADES[v] : v
}

// { lat, lng, lugar } o null. Primero la ciudad; si viene invertida, el "estado" como ciudad; al final la capital del estado.
export function ubicarProveedor(p) {
  if (!p) return null
  const c = deCiudad(p.ciudad) || deCiudad(p.estado) || deEstado(p.estado) || deEstado(p.ciudad)
  return c && { lat: c[0], lng: c[1], lugar: c[2] }
}

console.assert(ubicarProveedor({ ciudad: 'Santiago De Qro', estado: 'Queretaro' })?.lugar === 'Querétaro', 'qro')
console.assert(ubicarProveedor({ ciudad: 'Nuevo Leon', estado: 'Monterrey' })?.lugar === 'Monterrey', 'invertido')
console.assert(ubicarProveedor({ ciudad: 'San Pedro Garza Garz', estado: 'Nuevo Leon' })?.lugar === 'San Pedro Garza García', 'cortado')
console.assert(ubicarProveedor({ ciudad: 'Acayucan', estado: 'Distrito Federal' })?.lugar === 'Ciudad de México', 'colonia en ciudad')
console.assert(ubicarProveedor({ ciudad: 'X', estado: 'X' }) === null, 'sin dato')
