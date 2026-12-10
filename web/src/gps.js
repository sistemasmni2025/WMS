// GPS de las unidades: cómo se liga un traspaso con su unidad y cómo se describe su estado. Sin dependencias (lo usa también el servidor).
// El nombre en AVITEC termina con los últimos dígitos del número de serie (CEL-NP3-806017 = …TK806017); si el viaje no trae serie, por placa.
const limpio = (t) => String(t || '').toUpperCase().replace(/[^A-Z0-9]/g, '')
export function unidadDelViaje(viaje, unidades) {
  if (!viaje || !unidades?.length) return null
  const vin = limpio(viaje.vin), placa = limpio(viaje.placa)
  return (vin && unidades.find((u) => { const fin = limpio(String(u.nombre).split('-').pop()); return fin.length >= 5 && vin.endsWith(fin) }))
    || (placa.length >= 5 && unidades.find((u) => limpio(u.placa).endsWith(placa))) || null
}

export const fechaGps = (ts) => new Date(String(ts).replace(' ', 'T'))
export const minutosDesde = (ts, ahora = Date.now()) => (ts ? (ahora - fechaGps(ts)) / 60e3 : Infinity)
// Duración del avance suave entre dos señales: lo que tardó en llegar la nueva, para que se vea continuo (entre 3 s y 2.5 min)
export function tramo(tsAntes, tsAhora) {
  const s = (fechaGps(tsAhora) - fechaGps(tsAntes)) / 1000
  return (Number.isFinite(s) && s > 0 ? Math.min(150, Math.max(3, s)) : 3) * 1000
}
// Andando, el GPS manda señal cada 2 min (medido); parado, cada hora. Si iba andando y lleva 6 min o más sin mandar, perdió la señal
// (zona sin cobertura, equipo apagado): ya no se puede decir que va en movimiento ni dónde está ahora
const ibaAndando = (u) => (u.velocidad || 0) >= 5 || (u.avance || 0) >= 10
export const SIN_SENAL_ANDANDO = 6
export const sinSenal = (u) => minutosDesde(u.ts) >= 1440 || (ibaAndando(u) && minutosDesde(u.ts) >= SIN_SENAL_ANDANDO)
// En movimiento si la señal es reciente y marca 5 km/h o más. Si marca menos, solo si es un alto en el camino: venía andando,
// avanzó a 10 km/h o más entre sus dos últimas señales (avance, lo calcula el servidor) y no dice motor apagado
export const anda = (u) => minutosDesde(u.ts) < SIN_SENAL_ANDANDO && ((u.velocidad || 0) >= 5 || ((u.avance || 0) >= 10 && u.encendida !== 0))
// Si se mueve, el motor va encendido aunque el GPS diga otra cosa (en varias unidades el dato de encendido no es confiable)
export const motor = (u) => (anda(u) ? true : u.encendida == null ? null : !!u.encendida)
// Velocidad para mostrar: la del instante, o la promedio si la del instante dice parado pero viene avanzando
export const velocidadDe = (u) => Math.round(anda(u) && (u.velocidad || 0) < 5 ? u.avance : u.velocidad || 0)
// Verde = en movimiento, ámbar = parada con motor encendido, rojo = apagada, gris = sin señal
export const situacion = (u) => (sinSenal(u) ? 'sinsenal' : anda(u) ? 'en' : u.encendida ? 'encendida' : 'apagada')
export const COLOR = { en: '#1E9E5A', encendida: '#E59A0B', apagada: '#E32323', sinsenal: '#9aa6b8' }

export function visto(u) {
  const min = minutosDesde(u.ts)
  return min < 1 ? 'ahora' : min < 60 ? `hace ${Math.round(min)} min` : min < 1440 ? `hace ${Math.round(min / 60)} h`
    : `Sin señal desde el ${fechaGps(u.ts).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' })}`
}
export function estadoUnidad(u) {
  if (sinSenal(u)) return minutosDesde(u.ts) < 1440 ? `Sin señal ${visto(u)}, iba a ${Math.round(Math.max(u.velocidad || 0, u.avance || 0))} km/h` : visto(u)
  return `${anda(u) ? `A ${velocidadDe(u)} km/h` : u.encendida ? 'Parada, motor encendido' : 'Apagada'}, ${visto(u)}`
}
// Sucursal a la que pertenece por el inicio de su nombre (CEL-…, QRO-…)
export const sucursalDeUnidad = (u) => String(u.nombre || '').split('-')[0].toUpperCase()

// Ubicación aproximada de cada sucursal (lat, lng) y hacia dónde va su nombre para no encimarse
export const LUGARES = {
  Celaya: [20.52, -100.81, 'abajo'], 'Bodega Celaya': [20.56, -100.86, 'arriba'], Querétaro: [20.59, -100.39, 'derecha'], 'Bodega Querétaro': [20.66, -100.44, 'arriba'],
  'San Juan del Río': [20.39, -100.0, 'derecha'], Silao: [20.95, -101.43, 'izquierda'], 'Bodega Central León': [21.12, -101.68, 'arriba'], Irapuato: [20.68, -101.35, 'abajo'],
  'Irapuato Centro': [20.7, -101.4, 'izquierda'], Aguascalientes: [21.88, -102.3, 'arriba'], 'San Luis Potosí': [22.15, -100.98, 'arriba'], Guadalajara: [20.66, -103.35, 'abajo'],
  Tlalnepantla: [19.54, -99.2, 'izquierda'], 'La Viga': [19.4, -99.12, 'derecha'], Altamira: [22.39, -97.94, 'abajo'], 'Bodega Altamira': [22.45, -97.9, 'arriba'],
}

// Kilómetros en línea recta entre dos puntos
export function km(a, b) {
  const r = Math.PI / 180, x = (b.lng - a.lng) * r * Math.cos(((a.lat + b.lat) / 2) * r), y = (b.lat - a.lat) * r
  return Math.sqrt(x * x + y * y) * 6371
}


// Modelo registrado en el GPS → nombre limpio y foto de referencia del modelo (catálogo del quiosco, uso interno).
// El registro trae a veces el nombre del chofer pegado ("Tornado MARTIN"): solo se muestra el nombre del catálogo.
// Sin foto del modelo se usa el logo de la marca, si lo hay. Las foto_* son de Wikimedia Commons: se muestra su autor y licencia (ver public/vehiculos/CREDITOS.md).
const CATALOGO = [
  [/np\s*-?300/, 'Nissan NP300', 'nissan_np300_2021.webp'],
  [/tornado\s*van/, 'Chevrolet Tornado Van', 'chevrolet_tornado-van_2022.webp'],
  [/tornado/, 'Chevrolet Tornado', 'chevrolet_tornado_2021.webp'],
  [/saveiro/, 'Volkswagen Saveiro', 'volkswagen_saveiro_2021.webp'],
  [/robust/, 'Volkswagen Saveiro Robust', 'volkswagen_saveiro_2021.webp'],
  [/silverado/, 'Chevrolet Silverado', 'chevrolet_silverado_2022.webp'],
  [/f-?150/, 'Ford F-150', 'ford_lobo_2021.webp'],
  [/s-?10\b/, 'Chevrolet S10', 'chevrolet_s10-max_2023.webp'],
  [/ford.*pick/, 'Ford Pickup', 'logo_ford.png'],
  [/express/, 'Chevrolet Express', 'chevrolet_express_2021.webp'],
  [/kangoo/, 'Renault Kangoo', 'renault_kangoo_2021.webp'],
  [/auman/, 'Foton Auman', 'foto_foton_auman.webp', 'Poprace, CC0'],
  [/aumark|fot[oó]n\s*-\s*fot[oó]n/, 'Foton Aumark', 'foto_foton_aumark.webp', 'JustAnotherCarDesigner, CC0'],
  [/elf\s*600/, 'Isuzu ELF 600', 'isuzu_elf-100_2026.webp'],
  [/elf\s*500/, 'Isuzu ELF 500', 'isuzu_elf-100_2026.webp'],
  [/isuzu/, 'Isuzu ELF', 'isuzu_elf-100_2026.webp'],
  [/hino/, 'Hino 500', 'foto_hino_500.webp', 'Sulthan Naufal, CC BY-SA 4.0'],
  [/workstar|worstar/, 'International WorkStar', 'foto_international_workstar.webp', 'ShulaCuse, CC BY-SA 3.0'],
  [/international.*mv/, 'International MV', 'foto_international_mv.webp', 'TaurusEmerald, CC BY-SA 4.0'],
  [/freightliner/, 'Freightliner Torton', 'foto_freightliner_m2.webp', 'order_242 from Chile, CC BY-SA 2.0'],
  [/gl\s*150/, 'Honda GL150', 'foto_honda_cgl.webp', 'order_242 from Chile, CC BY-SA 2.0'],
  [/honda/, 'Honda (motocicleta)', 'foto_honda_cgl.webp', 'order_242 from Chile, CC BY-SA 2.0'],
  [/elantra/, 'Hyundai Elantra', 'hyundai_elantra_2022.webp'],
]
export function vehiculoDe(modelo) {
  const t = String(modelo ?? '').toLowerCase().trim()
  for (const [re, nombre, foto, credito = null] of CATALOGO) if (re.test(t)) return { nombre, foto, logo: !!foto?.startsWith('logo_'), credito }
  const marca = String(modelo ?? '').split(' - ')[0].trim()
  return { nombre: /[a-z]{3}/i.test(marca) ? marca : '', foto: null, logo: false, credito: null } // fuera del catálogo: solo la marca, nunca el resto del texto
}
