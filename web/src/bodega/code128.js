// Code 128 (juego B) para las etiquetas de ubicación: lo leen todas las Zebra. Sin dependencias.
// Cada patrón son 6 anchos (barra, espacio, ...) que suman 11 módulos; el de paro suma 13.
const P = ('212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 '
  + '221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 '
  + '231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 '
  + '314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 '
  + '111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 '
  + '114131 311141 411131 211412 211214 211232 2331112').split(' ')
const START_B = 104, STOP = 106

// Valores del símbolo: inicio B, datos (ASCII 32..126), dígito verificador y paro
export function valores(texto) {
  const datos = [...String(texto)].map((ch) => {
    const c = ch.charCodeAt(0)
    if (c < 32 || c > 126) throw new Error(`Code 128 B no admite el carácter "${ch}"`)
    return c - 32
  })
  const check = (START_B + datos.reduce((s, v, i) => s + v * (i + 1), 0)) % 103
  return [START_B, ...datos, check, STOP]
}

// Rectángulos de las barras en módulos: [{ x, w }], más el ancho total (con zona quieta de 10 módulos por lado)
export function barras(texto) {
  const out = []
  let x = 10
  for (const v of valores(texto)) {
    [...P[v]].forEach((w, i) => { if (i % 2 === 0) out.push({ x, w: +w }); x += +w })
  }
  return { barras: out, ancho: x + 10 }
}

// Autoverificación: la tabla completa y el verificador calculado a mano para "Wikipedia" (3281 mod 103 = 88)
console.assert(P.length === 107 && P.slice(0, 106).every((p) => [...p].reduce((s, w) => s + +w, 0) === 11) && P[106] === '2331112', 'tabla Code 128')
console.assert(valores('Wikipedia').at(-2) === 88, 'verificador Code 128')
