import { estadoVisible } from '../comun'
// Seguimiento 3D tipo mapa de navegación: calles, manzanas, la ruta en azul (lo recorrido en gris) y un camión de juguete
// que la recorre con la cámara siguiéndolo. Hoy la posición sale del estado del ERP. Cuando haya GPS: pasar `avance`
// (0 a 1 sobre toda la ruta) o calcularlo proyectando lat/lng sobre el tramo; el resto no cambia.
import { useEffect, useRef, useState } from 'react'
import { Play, SatelliteDish, Map as Mapa, LocateFixed } from 'lucide-react'
import * as THREE from 'three'
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { SUCURSAL } from '../data'
import { nombreBU } from '../claves'

const AZUL = 0x27509b, AMARILLO = 0xfce500, RUTA = 0x3478f6, RUTA_BORDE = 0x1d5bc4, FONDO = 0xf1f3f6
const EN_CAMINO = /Por recibir|En tránsito|Enviado en ERP/
const EN_BODEGA = /En cotejo|Recibido|Cerrad/
const G = 12, CALLE = 1.4 // tamaño de manzana y media calle

// Paradas y en cuál va, según tipo y estado. `camino` = va entre la parada idx y la siguiente.
export function etapas(doc, tipo, origen) {
  const bce = `${SUCURSAL.clave}`
  if (tipo === 'entradas') {
    const prov = /roveedor/.test(doc.tipo)
    const p = [
      { t: origen, s: prov ? 'Proveedor' : 'Sucursal de origen', clase: prov ? 'fabrica' : 'tienda' },
      { t: `Recepción ${bce}`, s: 'Se descarga y se coteja', clase: 'bodega' },
      doc.crossdock ? { t: `Embarque ${bce}`, s: 'Espera su camión', clase: 'bodega' } : { t: 'Zonas de almacenaje', s: 'Por rin y medida', clase: 'bodega' },
    ]
    if (doc.crossdock) p.push({ t: nombreBU(doc.crossdock), s: `Destino, ${doc.crossdock}`, clase: 'tienda', destino: true })
    if (EN_CAMINO.test(doc.estado)) return { p, idx: 0, camino: true, txt: `En camino a ${bce}` }
    if (/En cotejo/.test(doc.estado)) return { p, idx: 1, camino: false, txt: `En recepción ${bce}, cotejando` }
    if (EN_BODEGA.test(doc.estado)) return { p, idx: 2, camino: false, txt: doc.crossdock ? `En embarque ${bce}, espera su camión a ${nombreBU(doc.crossdock)}` : 'Acomodado en zonas' }
    return { p, idx: 0, camino: false, txt: estadoVisible(doc.estado) }
  }
  const p = [
    { t: 'Zonas de almacenaje', s: 'Se surte por DOT', clase: 'bodega' },
    { t: `Embarque ${bce}`, s: 'Se revisa y se carga', clase: 'bodega' },
    { t: origen, s: 'Destino', clase: 'tienda', destino: true },
  ]
  if (/Entregada|Recibido$/.test(doc.estado)) return { p, idx: 2, camino: false, txt: `Entregado en ${origen}` }
  if (EN_CAMINO.test(doc.estado)) return { p, idx: 1, camino: true, txt: `En camino a ${origen}` }
  if (/Surtiendo/.test(doc.estado)) return { p, idx: 1, camino: false, txt: 'Surtiendo' }
  return { p, idx: 0, camino: false, txt: 'Por surtir' }
}

// Dónde queda cada parada en la cuadrícula (x libre sobre una calle horizontal z). Las de la bodega propia, juntas en su manzana.
function lugares(p) {
  let x = 0.5, z = 1
  return p.map((s, i) => {
    if (i === 0) { x = s.clase === 'bodega' ? 0.3 : 0.5; z = s.clase === 'bodega' ? 0 : 1; return { x, z } }
    const prev = p[i - 1]
    if (s.clase === 'bodega' && prev.clase === 'bodega') { x += 0.4; z = 0 } // mismo andén, a un lado
    else if (s.clase === 'bodega') { x = Math.floor(x) + 2.3; z = 0 }
    else { x = Math.floor(x) + 2.5; z = 1 }
    return { x, z }
  })
}

// Recorrido por calles: sobre su calle hasta la transversal más cercana, sube o baja, y llega
function porCalles(ls) {
  const v = [new THREE.Vector2(ls[0].x * G, ls[0].z * G)]
  for (let i = 1; i < ls.length; i++) {
    const a = ls[i - 1], b = ls[i]
    if (a.z !== b.z) { const c = Math.round((a.x + b.x) / 2); v.push(new THREE.Vector2(c * G, a.z * G), new THREE.Vector2(c * G, b.z * G)) }
    v.push(new THREE.Vector2(b.x * G, b.z * G))
  }
  // Esquinas redondeadas y puntos cada ~0.4 m
  const r = 2.4, out = []
  const tramo = (p, q) => { const n = Math.max(1, Math.ceil(p.distanceTo(q) / 0.4)); for (let k = 0; k < n; k++) out.push(p.clone().lerp(q, k / n)) }
  let ini = v[0]
  for (let i = 1; i < v.length - 1; i++) {
    const a = v[i - 1], c = v[i], b = v[i + 1]
    const p = c.clone().add(a.clone().sub(c).setLength(r)), q = c.clone().add(b.clone().sub(c).setLength(r))
    tramo(ini, p)
    for (let k = 0; k < 10; k++) { const t = k / 10, s = 1 - t; out.push(new THREE.Vector2(s * s * p.x + 2 * s * t * c.x + t * t * q.x, s * s * p.y + 2 * s * t * c.y + t * t * q.y)) }
    ini = q
  }
  tramo(ini, v.at(-1)); out.push(v.at(-1).clone())
  return out.map((p) => new THREE.Vector3(p.x, 0, p.y))
}

// Listón plano sobre el piso a lo largo de los puntos; 6 vértices por segmento (para pintar solo una parte con drawRange)
function liston(pts, ancho, y) {
  const pos = [], n = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0)
  const borde = (i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)]
    n.subVectors(b, a).cross(up).setLength(ancho / 2)
    return [pts[i].clone().add(n).setY(y), pts[i].clone().sub(n).setY(y)]
  }
  let [l0, r0] = borde(0)
  for (let i = 1; i < pts.length; i++) {
    const [l1, r1] = borde(i)
    pos.push(...l0.toArray(), ...r0.toArray(), ...l1.toArray(), ...r0.toArray(), ...r1.toArray(), ...l1.toArray())
    l0 = l1; r0 = r1
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals()
  return g
}

const plano = (c, capa) => new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -capa, polygonOffsetUnits: -capa })
const rnd = (i, j, k = 0) => { const s = Math.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453; return s - Math.floor(s) }
function rectRedondo(w, h, r) {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r); s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y)
  return s
}

// Rótulo del costado de la caja
function rotulo() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 288
  const x = c.getContext('2d')
  x.fillStyle = '#ffffff'; x.fillRect(0, 0, 512, 288)
  x.fillStyle = '#fce500'; x.fillRect(0, 196, 512, 34)
  x.fillStyle = '#27509b'; x.fillRect(0, 230, 512, 10)
  x.font = '800 62px Saira, system-ui, sans-serif'; x.textAlign = 'center'; x.fillText('MULTILLANTAS', 256, 112)
  x.font = '700 44px Saira, system-ui, sans-serif'; x.fillText('NIETO', 256, 166)
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4
  return t
}

// Camión de juguete: cabina azul brillante, caja blanca rotulada, llantas grandes. Mira hacia +z.
function camion() {
  const g = new THREE.Group(), cuerpo = new THREE.Group(), ruedas = []
  const brillo = (c, o = {}) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.15, ...o })
  const pieza = (geo, mat, x, y, z, padre = cuerpo) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; padre.add(m); return m }
  pieza(new RoundedBoxGeometry(1.3, 0.3, 3.7, 2, 0.1), brillo(0x2a3446, { roughness: 0.6 }), 0, 0.62, 0.05)
  pieza(new RoundedBoxGeometry(1.5, 1.3, 1.2, 4, 0.26), brillo(AZUL), 0, 1.3, 1.2)
  pieza(new RoundedBoxGeometry(1.3, 0.52, 0.12, 2, 0.05), brillo(0x16233b, { roughness: 0.1 }), 0, 1.55, 1.77)
  for (const s of [-1, 1]) pieza(new RoundedBoxGeometry(0.08, 0.45, 0.62, 2, 0.03), brillo(0x16233b, { roughness: 0.1 }), s * 0.75, 1.55, 1.25)
  pieza(new RoundedBoxGeometry(1.56, 0.26, 0.22, 2, 0.1), brillo(0xc9d1dc, { metalness: 0.5 }), 0, 0.72, 1.84)
  for (const s of [-1, 1]) pieza(new RoundedBoxGeometry(0.28, 0.16, 0.06, 2, 0.03), new THREE.MeshStandardMaterial({ color: 0xfff6c2, emissive: 0xffe680, emissiveIntensity: 0.9 }), s * 0.52, 0.98, 1.81)
  pieza(new RoundedBoxGeometry(1.6, 1.7, 2.55, 4, 0.2), brillo(0xffffff), 0, 1.6, -0.6)
  const tex = rotulo()
  for (const s of [-1, 1]) { const p = pieza(new THREE.PlaneGeometry(2.2, 1.24), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.4 }), s * 0.805, 1.58, -0.6); p.rotation.y = s * Math.PI / 2; p.castShadow = false }
  const llanta = new THREE.CylinderGeometry(0.44, 0.44, 0.36, 24); llanta.rotateZ(Math.PI / 2)
  const rin = new THREE.CylinderGeometry(0.22, 0.22, 0.38, 16); rin.rotateZ(Math.PI / 2)
  const negro = new THREE.MeshStandardMaterial({ color: 0x1a1f29, roughness: 0.85 }), gris = brillo(0xdfe4ec, { metalness: 0.4 })
  for (const z of [1.2, -1.25]) for (const x of [-0.7, 0.7]) {
    const w = new THREE.Group(); w.position.set(x, 0.44, z)
    const a = new THREE.Mesh(llanta, negro); a.castShadow = true; w.add(a); w.add(new THREE.Mesh(rin, gris))
    g.add(w); ruedas.push(w)
  }
  // Sombra suave bajo el camión
  const c = document.createElement('canvas'); c.width = c.height = 128
  const x = c.getContext('2d'), gr = x.createRadialGradient(64, 64, 8, 64, 64, 64)
  gr.addColorStop(0, 'rgba(15,30,61,.45)'); gr.addColorStop(1, 'rgba(15,30,61,0)'); x.fillStyle = gr; x.fillRect(0, 0, 128, 128)
  const sombra = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 5), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }))
  sombra.rotation.x = -Math.PI / 2; sombra.position.y = 0.09; g.add(sombra)
  g.add(cuerpo)
  return { g, cuerpo, ruedas }
}

// Edificios de las paradas, del tamaño de su manzana. El frente mira a la calle (+z).
function edificio(clase, x0, x1) {
  const g = new THREE.Group(), m = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.75 })
  const caja = (w, h, d, c, x, y, z) => { const b = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, 0.08), m(c)); b.position.set(x, y, z); b.castShadow = b.receiveShadow = true; g.add(b); return b }
  if (clase === 'fabrica') {
    caja(6.5, 2.4, 4.5, 0xd5deea, 0, 1.2, 0); caja(6.7, 0.2, 4.7, 0x56657d, 0, 2.45, 0)
    const ch = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.45, 2.6, 16), m(0x8a97ab)); ch.position.set(2.2, 3.4, -1.2); ch.castShadow = true; g.add(ch)
    caja(1.6, 1.3, 0.1, 0x8a97ab, -1.5, 0.65, 2.26)
  } else if (clase === 'tienda') {
    caja(6, 2.2, 4, 0xffffff, 0, 1.1, 0); caja(6.2, 0.18, 4.2, AZUL, 0, 2.29, 0)
    caja(6.05, 0.6, 0.12, AMARILLO, 0, 1.8, 2.04)
    caja(3.2, 1.2, 0.08, 0x9cc3ff, 0, 0.65, 2.02)
  } else {
    const w = x1 - x0
    caja(w, 3.2, 6.5, 0xf7f9fc, 0, 1.6, 0); caja(w + 0.3, 0.25, 6.8, AZUL, 0, 3.3, 0)
  }
  return g
}

export default function Tracking3D({ doc, tipo, origen, avance }) {
  const caja = useRef(null)
  const ctl = useRef({})
  const [sigue, setSigue] = useState(true)
  const et = etapas(doc, tipo, origen)
  const gps = avance != null

  useEffect(() => {
    const el = caja.current
    const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches
    const renderer = new THREE.WebGLRenderer({ antialias: true })
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    renderer.setClearColor(FONDO)
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFSoftShadowMap
    el.appendChild(renderer.domElement)
    const etiquetas = new CSS2DRenderer()
    Object.assign(etiquetas.domElement.style, { position: 'absolute', inset: '0', pointerEvents: 'none' })
    el.appendChild(etiquetas.domElement)

    const scene = new THREE.Scene()
    scene.fog = new THREE.Fog(FONDO, 45, 95)
    const pmrem = new THREE.PMREMGenerator(renderer)
    const entorno = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    scene.environment = entorno; scene.environmentIntensity = 0.4
    const camara = new THREE.PerspectiveCamera(36, 2, 0.5, 220)
    scene.add(new THREE.HemisphereLight(0xffffff, 0xc4cede, 0.85))
    const sol = new THREE.DirectionalLight(0xffffff, 1.35); sol.castShadow = true
    sol.shadow.mapSize.set(2048, 2048); sol.shadow.bias = -0.0005
    Object.assign(sol.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 1, far: 80 })
    scene.add(sol, sol.target)

    // Mapa: el piso es la calle; las manzanas se levantan un poco encima
    const ls = lugares(et.p)
    const gx0 = Math.floor(Math.min(...ls.map((l) => l.x))) - 3, gx1 = Math.ceil(Math.max(...ls.map((l) => l.x))) + 3
    const piso = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 }))
    piso.rotation.x = -Math.PI / 2; piso.receiveShadow = true; scene.add(piso)
    const ocupadas = new Map()
    et.p.forEach((p, i) => { const k = `${Math.floor(ls[i].x)},${ls[i].z - 1}`; if (!ocupadas.has(k)) ocupadas.set(k, []); ocupadas.get(k).push(i) })
    const formaManzana = new THREE.ShapeGeometry(rectRedondo(G - 2 * CALLE, G - 2 * CALLE, 0.9)); formaManzana.rotateX(-Math.PI / 2)
    const matManzana = new THREE.MeshStandardMaterial({ color: 0xe2e6ec, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })
    const matParque = new THREE.MeshStandardMaterial({ color: 0xc3e6be, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })
    const matEdif = new THREE.MeshStandardMaterial({ color: 0xd6dbe3, roughness: 0.9 })
    const matTronco = new THREE.MeshStandardMaterial({ color: 0x9a7b5f }), matCopa = new THREE.MeshStandardMaterial({ color: 0x8fd18a, roughness: 0.8 })
    const copa = new THREE.SphereGeometry(0.7, 14, 10), tronco = new THREE.CylinderGeometry(0.1, 0.12, 0.6, 6)
    const cubo = new THREE.BoxGeometry(1, 1, 1)
    for (let i = gx0; i <= gx1; i++) for (let j = -4; j <= 4; j++) {
      const cx = (i + 0.5) * G, cz = (j + 0.5) * G, k = `${i},${j}`, r = rnd(i, j)
      const parque = !ocupadas.has(k) && r < 0.16
      const mz = new THREE.Mesh(formaManzana, parque ? matParque : matManzana); mz.position.set(cx, 0.02, cz); mz.receiveShadow = true; scene.add(mz)
      if (parque) {
        const borde = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(rectRedondo(G - 2 * CALLE - 0.5, G - 2 * CALLE - 0.5, 0.7).getPoints(12).map((p) => new THREE.Vector3(cx + p.x, 0.05, cz - p.y))), new THREE.LineDashedMaterial({ color: 0x5fb267, dashSize: 0.35, gapSize: 0.3 }))
        borde.computeLineDistances(); scene.add(borde)
        for (let t = 0; t < 5; t++) {
          const x = cx + (rnd(i, j, t) - 0.5) * 6.5, z = cz + (rnd(j, i, t) - 0.5) * 6.5
          const a = new THREE.Mesh(tronco, matTronco); a.position.set(x, 0.3, z); scene.add(a)
          const b = new THREE.Mesh(copa, matCopa); b.position.set(x, 1.1, z); b.scale.setScalar(0.7 + rnd(t, i, j) * 0.6); b.castShadow = true; scene.add(b)
        }
      } else if (!ocupadas.has(k) && r < 0.85) {
        const n = 1 + Math.floor(rnd(j, i) * 3)
        for (let t = 0; t < n; t++) {
          const w = 2.4 + rnd(i, t, j) * 2.4, d = 2.4 + rnd(t, j, i) * 2.4, h = (0.8 + rnd(i + t, j) * 2.6) * (j >= 0 ? 0.3 : 1) // del lado de la cámara, bajitos para no tapar la ruta
          const b = new THREE.Mesh(cubo, matEdif); b.scale.set(w, h, d)
          b.position.set(cx + (t - (n - 1) / 2) * 3.1, h / 2 + 0.02, cz + (rnd(t, t, j) - 0.5) * 3); b.castShadow = b.receiveShadow = true; scene.add(b)
        }
      }
    }

    // Edificios de las paradas, con su andador punteado hasta la calle
    const matPunto = plano(0x9aa5b5, 2), punto = new THREE.CircleGeometry(0.13, 10); punto.rotateX(-Math.PI / 2)
    for (const [k, idxs] of ocupadas) {
      const [i, j] = k.split(',').map(Number), cx = (i + 0.5) * G, cz = (j + 0.5) * G, p = et.p[idxs[0]]
      const e = edificio(p.clase, i * G + CALLE + 0.6, (i + 1) * G - CALLE - 0.6); e.position.set(cx, 0.02, cz - 0.6); scene.add(e)
      for (const n of idxs) {
        const x = ls[n].x * G, frente = cz - 0.6 + (p.clase === 'bodega' ? 3.25 : p.clase === 'fabrica' ? 2.25 : 2)
        for (let z = frente + 0.45; z < (j + 1) * G - CALLE; z += 0.55) { const d = new THREE.Mesh(punto, matPunto); d.position.set(x, 0.05, z); scene.add(d) }
        if (p.clase === 'bodega') { const a = new THREE.Mesh(new RoundedBoxGeometry(1.9, 1.7, 0.12, 2, 0.04), new THREE.MeshStandardMaterial({ color: AMARILLO })); a.position.set(x, 0.87, frente + 0.02); scene.add(a) }
      }
      if (p.clase === 'bodega') {
        const r = document.createElement('div')
        r.className = 'px-2 py-0.5 rounded-md bg-azul text-white text-xs font-extrabold ancha shadow'
        r.textContent = `Bodega ${SUCURSAL.clave}`
        const o = new CSS2DObject(r); o.position.set(cx, 4.1, cz - 0.6); scene.add(o)
      }
    }

    // Ruta: borde y relleno azul; lo ya recorrido se cubre de gris; flechas blancas en lo que falta
    const pts = porCalles(ls)
    const curva = new THREE.CatmullRomCurve3(pts, false, 'centripetal'); curva.arcLengthDivisions = 3000
    const denso = curva.getSpacedPoints(900)
    scene.add(new THREE.Mesh(liston(denso, 1.75, 0.03), plano(RUTA_BORDE, 2)))
    scene.add(new THREE.Mesh(liston(denso, 1.25, 0.035), plano(RUTA, 3)))
    const hecho = new THREE.Mesh(liston(denso, 1.8, 0.04), plano(0xaab3c0, 4)); scene.add(hecho)
    const flecha = new THREE.Shape([[-0.32, -0.22], [0, 0.1], [0.32, -0.22], [0.32, -0.02], [0, 0.3], [-0.32, -0.02]].map(([x, y]) => new THREE.Vector2(x, y)))
    const geoFlecha = new THREE.ShapeGeometry(flecha); geoFlecha.rotateX(Math.PI / 2)
    const largo = curva.getLength(), nF = Math.floor(largo / 3.2)
    const flechas = new THREE.InstancedMesh(geoFlecha, plano(0xffffff, 5), nF), uF = []
    const tmp = new THREE.Object3D()
    for (let k = 0; k < nF; k++) { // de la última a la primera: `count` esconde las que ya quedaron atrás
      const u = 1 - (k + 0.5) / nF, p = curva.getPointAt(u), t = curva.getTangentAt(u)
      tmp.position.set(p.x, 0.05, p.z); tmp.rotation.set(0, Math.atan2(t.x, t.z), 0); tmp.updateMatrix(); flechas.setMatrixAt(k, tmp.matrix); uF.push(u)
    }
    scene.add(flechas)

    // Posición de cada parada sobre la ruta (0 a 1)
    const muestras = Array.from({ length: 801 }, (_, i) => curva.getPointAt(i / 800))
    const paradas = ls.map((l) => new THREE.Vector3(l.x * G, 0, l.z * G))
    const us = paradas.map((v) => muestras.reduce((b, m, i) => (m.distanceTo(v) < b.d ? { d: m.distanceTo(v), u: i / 800 } : b), { d: 1e9, u: 0 }).u)

    // Punto de cada parada sobre el camino y aro que late en la actual
    const disco = new THREE.CircleGeometry(0.62, 28); disco.rotateX(-Math.PI / 2)
    const aroG = new THREE.RingGeometry(0.62, 0.82, 28); aroG.rotateX(-Math.PI / 2)
    const matDisco = plano(0xffffff, 6), matAroP = plano(0x0f1e3d, 6)
    paradas.forEach((v) => { const a = new THREE.Mesh(disco, matDisco); a.position.set(v.x, 0.06, v.z); const b = new THREE.Mesh(aroG, matAroP); b.position.copy(a.position); scene.add(a, b) })
    const aro = new THREE.Mesh(new THREE.RingGeometry(1.3, 1.6, 40), new THREE.MeshBasicMaterial({ color: RUTA, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false }))
    aro.rotation.x = -Math.PI / 2; aro.position.y = 0.07; scene.add(aro)

    // Etiquetas con palomita verde en cada parada a la que ya llegó; solo se redibujan cuando cambia la parada
    const marcas = et.p.map((p, i) => {
      const d = document.createElement('div')
      // dos paradas juntas en la bodega: una etiqueta hacia cada lado para que no se encimen
      const par = p.clase === 'bodega' ? (et.p[i + 1]?.clase === 'bodega' ? 0.92 : et.p[i - 1]?.clase === 'bodega' ? 0.08 : 0.5) : 0.5
      const o = new CSS2DObject(d); o.position.set(paradas[i].x, 0, paradas[i].z + 2); o.center.set(par, 0); scene.add(o)
      return { d, p }
    })
    const NS = 'http://www.w3.org/2000/svg'
    const palomita = (nueva) => {
      const c = document.createElement('span')
      c.className = `absolute -top-2 -right-2 size-5 rounded-full bg-cuadre ring-2 ring-white grid place-items-center shadow ${nueva ? 'trk-pop' : ''}`
      const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('width', '12'); svg.setAttribute('height', '12')
      const path = document.createElementNS(NS, 'path'); path.setAttribute('d', 'M5 12.5l4.5 4.5L19 7.5')
      Object.entries({ fill: 'none', stroke: '#fff', 'stroke-width': '3.5', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }).forEach(([k, v]) => path.setAttribute(k, v))
      svg.append(path); c.append(svg); return c
    }
    let pintada = -1
    const pintarMarcas = (activa) => {
      if (activa === pintada) return
      pintada = activa
      marcas.forEach(({ d, p }, i) => {
        const on = i === activa, llego = i <= activa
        d.className = `relative max-w-[150px] text-center rounded-lg px-2 py-1 shadow-sm border transition-colors ${on ? (p.destino ? 'bg-etiqueta text-negro border-etiqueta' : 'bg-azul text-white border-azul') : llego ? 'bg-white text-tinta border-cuadre/50' : 'bg-white/90 text-gris border-linea'}`
        const t = document.createElement('div'); t.className = 'text-xs font-bold leading-tight'; t.textContent = p.t
        const s = document.createElement('div'); s.className = 'text-[10px] opacity-80 leading-tight'; s.textContent = p.s
        d.replaceChildren(t, s, ...(llego ? [palomita(on)] : []))
      })
    }

    const truck = camion(); scene.add(truck.g)
    let uPrev = 0
    const ponerCamion = (u) => {
      const p = curva.getPointAt(u), t = curva.getTangentAt(Math.min(u, 0.999))
      truck.g.position.set(p.x, 0.02, p.z); truck.g.rotation.y = Math.atan2(t.x, t.z)
      const giro = ((u - uPrev) * largo) / 0.44; truck.ruedas.forEach((w) => { w.rotation.x += giro }); uPrev = u
      hecho.geometry.setDrawRange(0, Math.floor(u * (denso.length - 1)) * 6)
      flechas.count = uF.filter((x) => x > u + 0.004).length
      const activa = us.reduce((a, x, i) => (u >= x - 0.004 ? i : a), 0)
      pintarMarcas(activa); aro.position.x = paradas[activa].x; aro.position.z = paradas[activa].z
    }

    // Cámara: detrás y arriba del camión, o la ruta completa
    const caja3 = new THREE.Box3().setFromPoints(pts), centro = caja3.getCenter(new THREE.Vector3()), tam = caja3.getSize(new THREE.Vector3())
    const camPos = new THREE.Vector3(), camMira = new THREE.Vector3(), quierePos = new THREE.Vector3(), quiereMira = new THREE.Vector3()
    const metaCamara = () => {
      if (ctl.current.sigue) {
        const k = THREE.MathUtils.clamp(1.7 / camara.aspect, 1, 2.1)
        quiereMira.copy(truck.g.position).add({ x: 0, y: 0, z: -1.5 })
        quierePos.copy(truck.g.position).add({ x: 0, y: 13.5 * k, z: 12.5 * k })
      } else {
        const ancho = Math.max(tam.x + 16, (tam.z + 18) * camara.aspect)
        const dist = ancho / 2 / (Math.tan(THREE.MathUtils.degToRad(camara.fov / 2)) * camara.aspect)
        quiereMira.copy(centro).add({ x: 0, y: 0, z: -2 })
        quierePos.copy(centro).add({ x: 0, y: dist * 0.78, z: dist * 0.62 })
      }
    }
    const moverCamara = (f) => {
      metaCamara(); camPos.lerp(quierePos, f); camMira.lerp(quiereMira, f)
      camara.position.copy(camPos); camara.lookAt(camMira)
      const d = camPos.distanceTo(camMira); scene.fog.near = d + 12; scene.fog.far = d + 60 // la niebla esconde la orilla del mapa a cualquier distancia
      sol.target.position.copy(camMira); sol.position.copy(camMira).add({ x: -10, y: 22, z: 12 })
    }

    // Línea de tiempo: avanza parada por parada con pausas; si va en camino, recorre su tramo una y otra vez
    const meta = avance != null ? avance : et.camino ? (us[et.idx] + us[et.idx + 1]) / 2 : us[et.idx]
    let u = quieto ? meta : 0, pausa = 0.4, siguiente = 1, tramo = 0, raf = 0, visible = true, ultimo = performance.now()
    ponerCamion(u); uPrev = u
    const VEL = 9 / largo // ~9 m/s en pantalla
    const ajustar = () => {
      const w = el.clientWidth, h = el.clientHeight
      renderer.setSize(w, h); etiquetas.setSize(w, h)
      camara.aspect = w / h; camara.updateProjectionMatrix()
    }
    const cuadro = (ahora, salto = false) => {
      const dt = Math.min(0.3, (ahora - ultimo) / 1000); ultimo = ahora // por tiempo real, aunque el navegador dé pocos cuadros
      if (!quieto) {
        if (pausa > 0) pausa -= dt
        else if (tramo === 0 && u < meta) {
          const fin = Math.min(meta, us[siguiente] ?? meta)
          u = Math.min(fin, u + dt * VEL)
          if (u >= fin - 1e-4 && fin < meta) { pausa = 0.8; siguiente++ }
          if (u >= meta - 1e-4) tramo = et.camino && avance == null ? 1 : 2
        } else if (tramo === 1) { // en camino: va y viene sobre su tramo
          u += dt * VEL * 0.45
          if (u > us[et.idx + 1] - 0.02) { u = us[et.idx] + 0.02; uPrev = u }
        }
        ponerCamion(u)
        const anda = pausa <= 0 && tramo !== 2
        truck.cuerpo.position.y = anda ? Math.abs(Math.sin(ahora / 110)) * 0.035 : 0
        truck.cuerpo.rotation.z = anda ? Math.sin(ahora / 160) * 0.012 : 0
        const k = 1 + ((ahora / 1000) % 1.4) / 1.4 * 0.7; aro.scale.setScalar(k); aro.material.opacity = 0.55 * (1 - (k - 1) / 0.7)
      }
      moverCamara(salto || quieto ? 1 : 1 - Math.exp(-dt * 3.5))
      renderer.render(scene, camara); etiquetas.render(scene, camara)
      if (visible && !quieto) raf = requestAnimationFrame((t) => cuadro(t))
    }
    ctl.current.sigue = true
    const ro = new ResizeObserver(() => { ajustar(); if (quieto || !visible) cuadro(performance.now(), true) }); ro.observe(el)
    const io = new IntersectionObserver(([x]) => { visible = x.isIntersecting; cancelAnimationFrame(raf); if (visible) { ultimo = performance.now(); raf = requestAnimationFrame((t) => cuadro(t)) } })
    io.observe(el)
    ajustar(); cuadro(performance.now(), true)
    ctl.current.repetir = () => { pintada = -1; u = 0; uPrev = 0; siguiente = 1; tramo = 0; pausa = 0.4; ponerCamion(0); ctl.current.vista(true) }
    ctl.current.vista = (s) => { ctl.current.sigue = s; setSigue(s); if (quieto) cuadro(performance.now()) }

    return () => {
      cancelAnimationFrame(raf); ro.disconnect(); io.disconnect()
      scene.traverse((o) => { o.geometry?.dispose(); [].concat(o.material || []).forEach((m) => { m.map?.dispose(); m.dispose() }) })
      entorno.dispose(); pmrem.dispose(); renderer.dispose(); el.replaceChildren()
    }
  }, [doc.folio, doc.estado, tipo, origen, avance]) // eslint-disable-line react-hooks/exhaustive-deps

  const boton = 'inline-flex items-center gap-1.5 rounded-lg shadow px-3 py-1.5 text-xs font-bold'
  return (
    <div className="relative">
      <div ref={caja} className="relative h-[300px] md:h-[380px] rounded-xl overflow-hidden bg-[#f1f3f6]" />
      <div className="absolute z-10 left-3 top-3 right-3 flex flex-wrap items-start justify-between gap-2 pointer-events-none">
        <span className="pointer-events-auto inline-flex items-center gap-2 rounded-lg bg-white/95 shadow px-3 py-1.5 text-sm font-bold">
          <span className={`size-2 rounded-full ${et.camino ? 'bg-cuadre animate-pulse motion-reduce:animate-none' : 'bg-azul'}`} />{et.txt}
        </span>
        <span className="pointer-events-auto inline-flex items-center gap-1.5 rounded-lg bg-white/95 shadow px-2.5 py-1.5 text-xs text-gris" title="Cuando el camión tenga GPS, la posición será la real">
          <SatelliteDish size={14} />{gps ? 'GPS' : 'Sin GPS'}
        </span>
      </div>
      <div className="absolute z-10 right-3 bottom-3 flex gap-2">
        <button onClick={() => ctl.current.vista?.(!sigue)} className={`${boton} bg-white text-tinta`}>
          {sigue ? <><Mapa size={14} />Ruta completa</> : <><LocateFixed size={14} />Seguir camión</>}
        </button>
        <button onClick={() => ctl.current.repetir?.()} className={`${boton} bg-azul text-white`}><Play size={14} />Ver recorrido</button>
      </div>
    </div>
  )
}
