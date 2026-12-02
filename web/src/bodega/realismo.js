// Piezas del modo "Realista": llanta con perfil real, rejilla de tapanco, concreto y estructura de acero.
// Todo se genera en el navegador (sin descargar modelos ni imágenes) y se instancia para no pesar.
import * as THREE from 'three'

// Llanta ligera: un aro con el hueco del rin al centro y los bordes redondeados. Pocos triángulos
// (~150) para poder mostrar miles; normalizada a radio 1 y ancho 1 (se escala con la medida real).
export function geometriaAro(segmentos = 18) {
  const ri = 0.6, perfil = [[ri, 0.5], [0.93, 0.5], [1, 0.36], [1, -0.36], [0.93, -0.5], [ri, -0.5], [ri, 0.5]].map(([x, y]) => new THREE.Vector2(x, y))
  const g = new THREE.LatheGeometry(perfil, segmentos).toNonIndexed() // caras planas: se distinguen costado, banda y hueco
  g.computeVertexNormals()
  return g
}

// Rejilla metálica del piso del tapanco: barras opacas y huecos transparentes (se ve lo de abajo)
let _rejilla
export function materialRejilla(w, h) {
  if (!_rejilla) {
    const c = document.createElement('canvas'); c.width = c.height = 64
    const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, 64, 64); x.fillStyle = '#fff'
    for (let i = 0; i < 64; i += 16) { x.fillRect(i, 0, 4, 64); x.fillRect(0, i, 64, 3) }
    _rejilla = new THREE.CanvasTexture(c); _rejilla.wrapS = _rejilla.wrapT = THREE.RepeatWrapping
  }
  const t = _rejilla.clone(); t.needsUpdate = true; t.repeat.set(w / 0.12, h / 0.12)
  return new THREE.MeshStandardMaterial({ color: 0x8c96a4, metalness: 0.75, roughness: 0.4, alphaMap: t, alphaTest: 0.5, side: THREE.DoubleSide })
}

// Concreto pulido con manchas suaves para el piso de la nave
let _concreto
export function texturaConcreto() {
  if (_concreto) return _concreto
  const c = document.createElement('canvas'); c.width = c.height = 512
  const x = c.getContext('2d'); x.fillStyle = '#d9dee5'; x.fillRect(0, 0, 512, 512)
  let s = 7; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647)
  for (let i = 0; i < 1400; i++) { const v = 200 + r() * 40; x.fillStyle = `rgba(${v},${v + 4},${v + 10},${0.05 + r() * 0.08})`; x.beginPath(); x.arc(r() * 512, r() * 512, 4 + r() * 30, 0, 7); x.fill() }
  x.strokeStyle = 'rgba(120,130,145,.25)'; x.lineWidth = 2; x.strokeRect(0, 0, 512, 512) // juntas de colado cada 6 m
  _concreto = new THREE.CanvasTexture(c); _concreto.wrapS = _concreto.wrapT = THREE.RepeatWrapping; _concreto.colorSpace = THREE.SRGBColorSpace
  return _concreto
}

export const ACERO = new THREE.MeshStandardMaterial({ color: 0x5f6b7a, roughness: 0.45, metalness: 0.7 })
export const AMARILLO = new THREE.MeshStandardMaterial({ color: 0xf2c200, roughness: 0.45, metalness: 0.3 })

// Viga o columna de perfil IPR (H): dos patines y un alma. eje: 'x', 'y' o 'z'
export function perfilH(bloque, mat, x, y, z, largo, eje, peralte = 0.2, patin = 0.15) {
  const e = 0.014, partes = []
  if (eje === 'y') {
    partes.push(bloque(mat, patin, largo, e, x, y, z - peralte / 2), bloque(mat, patin, largo, e, x, y, z + peralte / 2), bloque(mat, e, largo, peralte, x, y, z))
  } else if (eje === 'x') {
    partes.push(bloque(mat, largo, e, patin, x, y + peralte / 2, z), bloque(mat, largo, e, patin, x, y - peralte / 2, z), bloque(mat, largo, peralte, e, x, y, z))
  } else {
    partes.push(bloque(mat, patin, e, largo, x, y + peralte / 2, z), bloque(mat, patin, e, largo, x, y - peralte / 2, z), bloque(mat, e, peralte, largo, x, y, z))
  }
  return partes
}
