import { useEffect, useRef } from 'react'
import { ArrowUp, ArrowDown, ArrowLeft, ArrowRight, RotateCcw, RotateCw, Plus, Minus, LocateFixed } from 'lucide-react'
import * as THREE from 'three'
import { MapControls } from 'three/addons/controls/MapControls.js'
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { caja, codigoRack, contenido, contenidoZona, escaleraDe, geometria, guarda, nombreLote, ocupacionRack, USOS_ZONA } from './modelo'
import { geometriaAro, materialRejilla, texturaConcreto, perfilH, ACERO, AMARILLO } from './realismo'

// Gemelo digital. Para que sea fluido: se dibuja solo cuando algo cambia (no 60 veces por segundo), las piezas
// fijas se funden en pocas mallas, las sombras se calculan una vez por diseño y las llantas van instanciadas.
const MAT = {
  piso: new THREE.MeshStandardMaterial({ color: 0xdde3eb, roughness: 0.95 }),
  poste: new THREE.MeshStandardMaterial({ color: 0x27509b, roughness: 0.5, metalness: 0.4 }),
  larguero: new THREE.MeshStandardMaterial({ color: 0xfce500, roughness: 0.45, metalness: 0.3 }),
  charola: new THREE.MeshStandardMaterial({ color: 0x9aa8ba, roughness: 0.8, metalness: 0.2 }),
  hule: new THREE.MeshLambertMaterial({ color: 0x484c53 }), // la luz más barata: miles de llantas sin costo
  bateria: new THREE.MeshStandardMaterial({ color: 0x2a2f36, roughness: 0.6 }),
  columna: new THREE.MeshStandardMaterial({ color: 0xb9c4d2, roughness: 0.7 }),
  muro: new THREE.MeshStandardMaterial({ color: 0xaebccd, roughness: 0.9, transparent: true, opacity: 0.6 }),
  losa: new THREE.MeshStandardMaterial({ color: 0x8796ab, roughness: 0.6, metalness: 0.5, transparent: true, opacity: 0.45, depthWrite: false }),
  pasillo: new THREE.MeshStandardMaterial({ color: 0xc8d1dd, roughness: 0.9 }),
  franja: new THREE.MeshBasicMaterial({ color: 0xf2c200 }),
  escalon: new THREE.MeshStandardMaterial({ color: 0x7d8da3, roughness: 0.55, metalness: 0.45 }),
  barandal: new THREE.MeshStandardMaterial({ color: 0xf2c200, roughness: 0.5, metalness: 0.3 }),
  toque: new THREE.MeshBasicMaterial({ visible: false }), // cajas invisibles para detectar el puntero
}
const G = { caja: new THREE.BoxGeometry(1, 1, 1), llanta: geometriaAro(18), llantaBaja: geometriaAro(10) }

function rayasTextura() {
  const c = document.createElement('canvas'); c.width = c.height = 64
  const x = c.getContext('2d'); x.fillStyle = '#FFD23F'; x.fillRect(0, 0, 64, 64); x.fillStyle = '#111'
  for (let i = -64; i < 128; i += 22) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i + 11, 0); x.lineTo(i + 75, 64); x.lineTo(i + 64, 64); x.fill() }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace
  return t
}

function crearEtiqueta(txt, clase) {
  const d = document.createElement('div'); d.className = clase; d.textContent = txt
  return new CSS2DObject(d)
}

const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
function htmlFicha({ cod, titulo, cant, cap, extra, rin }) {
  const pct = cap ? Math.min(100, Math.round((cant / cap) * 100)) : 0
  return `<div class="g3-ficha-cod">${esc(cod)}${rin ? `<span class="g3-ficha-rin">R${esc(rin)}</span>` : ''}</div><div class="g3-ficha-tit">${esc(titulo)}</div>` +
    `<div class="g3-ficha-num"><b>${cant.toLocaleString('es-MX')}</b> de ${cap.toLocaleString('es-MX')} pzas${extra ? ` · ${esc(extra)}` : ''}</div>` +
    `<div class="g3-ficha-barra"><i style="width:${pct}%;background:${pct > 85 ? '#d92d20' : pct > 60 ? '#c27100' : '#12875a'}"></i></div>`
}

const franjaLote = (chm) => Math.min(0.75, chm * 0.24) // metros reservados al frente del lote para su rótulo
function rotulosZona(e, p, cols, filas, c) {
  const PX = 48, W = Math.min(2048, Math.round(c.w * PX)), H = Math.min(2048, Math.round(c.h * PX)), cw = W / cols, ch = H / filas, banda = (franjaLote(c.h / filas) / (c.h / filas)) * ch
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H
  const x = cv.getContext('2d')
  const tam = Math.min(cw, ch)
  for (let fi = 0; fi < filas; fi++) for (let co = 0; co < cols; co++) {
    const k = contenidoZona(e, p, fi * cols + co + 1), cx = co * cw + cw / 2, cy = fi * ch + ch / 2
    const lote = k.cod.slice(k.cod.indexOf('-') + 1).replace('-L', '-') // A-05 o A-T1-05
    const rin = k.art?.rin ? `R${k.art.rin}` : 'Vacío'
    // Franja pintada al frente del lote (donde no hay llantas): fondo claro, lote y pastilla del rin
    const fy = fi * ch + ch - banda, alto = banda, fs = Math.round(alto * 0.52)
    x.fillStyle = 'rgba(255,255,255,.85)'; x.fillRect(co * cw + 3, fy + 2, cw - 6, alto - 4)
    x.fillStyle = '#f2c200'; x.fillRect(co * cw + 3, fy + 2, Math.max(4, cw * 0.025), alto - 4)
    x.font = `800 ${fs}px Saira, sans-serif`; x.textBaseline = 'middle'
    x.font = `800 ${Math.round(fs * 0.85)}px Saira, sans-serif`
    const rw = x.measureText(rin).width + fs * 0.6
    x.font = `800 ${fs}px Saira, sans-serif`
    const lw = x.measureText(lote).width, total = lw + fs * 0.4 + rw, x0 = co * cw + cw / 2 - total / 2, ym = fy + alto / 2
    x.textAlign = 'left'; x.fillStyle = '#0f1e3d'; x.fillText(lote, x0, ym + 1)
    x.fillStyle = k.art?.rin ? '#27509b' : 'rgba(86,101,125,.6)'
    x.beginPath(); x.roundRect(x0 + lw + fs * 0.4, ym - fs * 0.48, rw, fs * 0.96, fs * 0.48); x.fill()
    x.font = `800 ${Math.round(fs * 0.85)}px Saira, sans-serif`; x.fillStyle = '#fff'; x.textAlign = 'center'
    x.fillText(rin, x0 + lw + fs * 0.4 + rw / 2, ym + 1)
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4
  const m = new THREE.Mesh(new THREE.PlaneGeometry(c.w, c.h), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false }))
  m.rotation.x = -Math.PI / 2; m.userData.rotulo = true
  return m
}

const bloque = (mat, w, h, d, x, y, z) => { const m = new THREE.Mesh(G.caja, mat); m.scale.set(w, h, d); m.position.set(x, y, z); return m }
const toque = (w, h, d, x, y, z, datos) => { const m = bloque(MAT.toque, w, h, d, x, y, z); m.userData = { toque: true, ...datos }; return m }

function construir(bodega, { sel, conEtiquetas, foco, piso, seccion }) {
  const etiqueta = conEtiquetas ? crearEtiqueta : () => new THREE.Object3D()
  const raiz = new THREE.Group()
  const cx = bodega.ancho / 2, cz = bodega.largo / 2
  raiz.position.set(-cx, 0, -cz)
  const elementos = foco ? bodega.elementos.filter((e) => e.id === foco) : bodega.elementos

  {
    const t = texturaConcreto().clone(); t.needsUpdate = true; t.repeat.set(bodega.ancho / 6, bodega.largo / 6)
    const m = new THREE.Mesh(new THREE.PlaneGeometry(bodega.ancho, bodega.largo), new THREE.MeshStandardMaterial({ map: t, roughness: 0.55, metalness: 0.05 }))
    m.rotation.x = -Math.PI / 2; m.position.set(cx, 0, cz); m.receiveShadow = true; raiz.add(m)
  }
  if (!foco) for (const [w, d, x, z] of [[bodega.ancho, 0.2, cx, 0], [bodega.ancho, 0.2, cx, bodega.largo], [0.2, bodega.largo, 0, cz], [0.2, bodega.largo, bodega.ancho, cz]]) raiz.add(bloque(MAT.muro, w, 1.2, d, x, 0.6, z))

  const llantas = [], baterias = [], toques = []

  for (const e of elementos) {
    const c = caja(e), x0 = c.x + c.w / 2, z0 = c.y + c.h / 2
    if (e.tipo === 'zona') {
      const col = new THREE.Color(USOS_ZONA[e.uso]?.color || '#7C8DA6'), almacena = guarda(e)
      const m = new THREE.Mesh(new THREE.PlaneGeometry(c.w, c.h), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: almacena ? 0.2 : 0.12, depthWrite: false }))
      m.rotation.x = -Math.PI / 2; m.position.set(x0, 0.012, z0); raiz.add(m)
      const borde = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(c.w, c.h)), new THREE.LineBasicMaterial({ color: col }))
      borde.rotation.x = -Math.PI / 2; borde.position.set(x0, 0.02, z0); raiz.add(borde)
      let alto = 0.3
      if (almacena) {
        const cols = e.rot % 180 ? e.filas : e.cols, filas = e.rot % 180 ? e.cols : e.filas
        const cw = c.w / cols, ch = c.h / filas, ap = e.altoPiso
        alto = e.pisos * ap
        const lineas = []
        for (let i = 1; i < cols; i++) lineas.push(c.x + i * cw, 0.025, c.y, c.x + i * cw, 0.025, c.y + c.h)
        for (let i = 1; i < filas; i++) lineas.push(c.x, 0.025, c.y + i * ch, c.x + c.w, 0.025, c.y + i * ch)
        if (lineas.length) { const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lineas, 3)); raiz.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: 0.45 }))) }
        for (let p = 1; p <= e.pisos; p++) {
          if (piso && p > piso) continue // con un piso elegido no se dibuja lo de arriba: se ve bien la planta baja
          const y0 = (p - 1) * ap, atenuado = piso && p < piso
          if (p > 1) {
            const rej = new THREE.Mesh(new THREE.PlaneGeometry(c.w, c.h), materialRejilla(c.w, c.h)); rej.rotation.x = -Math.PI / 2; rej.position.set(x0, y0, z0); rej.castShadow = true; raiz.add(rej)
            for (const z of [c.y, c.y + c.h]) raiz.add(...perfilH(bloque, ACERO, x0, y0 - 0.11, z, c.w, 'x'))
            for (const x of [c.x, c.x + c.w]) raiz.add(...perfilH(bloque, ACERO, x, y0 - 0.11, z0, c.h, 'z'))
            const nVig = Math.max(1, Math.round(c.w / 2.5)) // vigas secundarias bajo la rejilla
            for (let i = 1; i < nVig; i++) raiz.add(...perfilH(bloque, ACERO, c.x + (i * c.w) / nVig, y0 - 0.08, z0, c.h, 'z', 0.15, 0.1))
            const paso = c.w / Math.ceil(c.w / 1.5)
            for (const z of [c.y, c.y + c.h]) {
              raiz.add(bloque(AMARILLO, c.w, 0.045, 0.045, x0, y0 + 1.05, z), bloque(AMARILLO, c.w, 0.03, 0.03, x0, y0 + 0.55, z), bloque(AMARILLO, c.w, 0.1, 0.012, x0, y0 + 0.05, z))
              for (let t = 0; t <= c.w + 0.01; t += paso) raiz.add(bloque(AMARILLO, 0.045, 1.05, 0.045, c.x + t, y0 + 0.525, z))
            }
            for (const x of [c.x, c.x + c.w]) raiz.add(bloque(AMARILLO, 0.045, 0.045, c.h, x, y0 + 1.05, z0), bloque(AMARILLO, 0.03, 0.03, c.h, x, y0 + 0.55, z0), bloque(AMARILLO, 0.012, 0.1, c.h, x, y0 + 0.05, z0))
          }
          if (atenuado) continue // los pisos de abajo del elegido quedan sin llantas para no estorbar
          { const rt = rotulosZona(e, p, cols, filas, c); rt.position.set(x0, y0 + 0.03, z0); raiz.add(rt) }
          for (let fi = 0; fi < filas; fi++) for (let co = 0; co < cols; co++) {
            const k = contenidoZona(e, p, fi * cols + co + 1)
            if (seccion && k.cod !== seccion) continue
            const sx = c.x + co * cw, sz = c.y + fi * ch, hs = Math.min(ap - 0.2, 2.2)
            toques.push(toque(cw * 0.96, hs, ch * 0.96, sx + cw / 2, y0 + hs / 2, sz + ch / 2, {
              id: e.id, alto: y0 + hs, info: { cod: nombreLote(k.cod), rin: k.art?.rin || null, titulo: k.cant ? k.art.desc : `${e.nombre}: lote vacío`, codigo: k.cod, cant: k.cant, cap: k.cap, extra: k.dot ? `DOT ${k.dot}` : k.propuesto ? 'Acomodo propuesto' : k.cant ? 'Escaneado' : '' } }))
            if (!k.cant) continue
            if (e.uso === 'baterias') {
              const nx = Math.max(1, Math.floor(cw / 0.32)), nz = Math.max(1, Math.floor(ch / 0.26)), cabe = Math.min(nx * nz, 60)
              const n = Math.ceil((k.cant / k.cap) * cabe)
              for (let i = 0; i < n; i++) baterias.push(new THREE.Vector3(sx + 0.2 + (i % nx) * 0.32, y0 + 0.13, sz + 0.18 + Math.floor(i / nx) * 0.26))
            } else {
              const g = geometria(k.art.medida) || { diam: 0.65, ancho: 0.21 }
              const fondo = ch - franjaLote(ch), nx = Math.max(1, Math.floor(cw / (g.diam + 0.05))), nz = Math.max(1, Math.floor(fondo / (g.diam + 0.05)))
              const tope = Math.max(1, Math.floor(Math.min(e.altoPila || 2, e.pisos > 1 ? ap - 0.3 : 99) / g.ancho))
              let resta = Math.min(k.cant, nx * nz * tope)
              for (let i = 0; i < nx * nz && resta > 0; i++) {
                const px = sx + ((i % nx) + 0.5) * (cw / nx), pz = sz + (Math.floor(i / nx) + 0.5) * (fondo / nz)
                const pila = Math.min(tope, resta); resta -= pila
                for (let t = 0; t < pila; t++) llantas.push({ p: new THREE.Vector3(px, y0 + g.ancho / 2 + t * g.ancho, pz), d: g.diam, w: g.ancho })
              }
            }
          }
        }
        for (const t of escaleraDe(e)) {
          const L = t.vert ? t.h : t.w, n = Math.max(2, Math.ceil(ap / 0.18)), pe = ap / n, hu = L / n, base = (t.piso - 1) * ap, ang = Math.atan2(ap, L)
          {
            const lado = t.vert ? t.w : t.h, hip = Math.hypot(L, ap)
            for (const k of [0.03, lado - 0.03]) {
              const lg = bloque(ACERO, t.vert ? 0.02 : hip, 0.22, t.vert ? hip : 0.02, t.vert ? t.x + k : t.x + t.w / 2, base + ap / 2, t.vert ? t.y + t.h / 2 : t.y + k)
              const pm = bloque(AMARILLO, t.vert ? 0.045 : hip, 0.045, t.vert ? hip : 0.045, t.vert ? t.x + k : t.x + t.w / 2, base + ap / 2 + 0.95, t.vert ? t.y + t.h / 2 : t.y + k)
              if (t.vert) { lg.rotation.x = ang; pm.rotation.x = ang } else { lg.rotation.z = -ang; pm.rotation.z = -ang }
              raiz.add(lg, pm)
              for (const f of [0, 1]) raiz.add(t.vert ? bloque(AMARILLO, 0.04, 0.95, 0.04, t.x + k, base + f * ap + 0.47, t.y + (f ? 0 : t.h)) : bloque(AMARILLO, 0.04, 0.95, 0.04, t.x + (f ? 0 : t.w), base + f * ap + 0.47, t.y + k))
            }
            for (let i = 0; i < n; i++) {
              const y = base + (i + 1) * pe
              raiz.add(t.vert ? bloque(ACERO, lado - 0.06, 0.03, hu * 0.92, t.x + t.w / 2, y, t.y + t.h - (i + 0.5) * hu) : bloque(ACERO, hu * 0.92, 0.03, lado - 0.06, t.x + t.w - (i + 0.5) * hu, y, t.y + t.h / 2))
            }
          }
        }
        if (e.pisos > 1 && piso !== 1) {
          {
            const hc = alto - ap - 0.2, nx = Math.ceil(c.w / 3), nz = Math.ceil(c.h / 3)
            for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) if (i === 0 || j === 0 || i === nx || j === nz) raiz.add(...perfilH(bloque, ACERO, c.x + (i * c.w) / nx, hc / 2, c.y + (j * c.h) / nz, hc, 'y'))
          }
        }
      } else toques.push(toque(c.w, 0.1, c.h, x0, 0.05, z0, { id: e.id }))
      if (sel === e.id) {
        const sb = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(c.w + 0.2, alto, c.h + 0.2)), new THREE.LineBasicMaterial({ color: 0x27509b }))
        sb.position.set(x0, alto / 2, z0); raiz.add(sb)
      }
      if (!foco) { const l = etiqueta(almacena ? `${e.codigo} ${e.nombre}` : e.nombre, sel === e.id ? 'g3-rack g3-sel' : 'g3-zona'); l.position.set(c.x + 0.3, almacena ? alto + 0.3 : 0.05, c.y + 0.3); l.center?.set(0, 0); raiz.add(l) }
    }
    if (e.tipo === 'pasillo') {
      const vert = c.h > c.w
      raiz.add(bloque(MAT.pasillo, c.w, 0.01, c.h, x0, 0.008, z0))
      for (const k of [-1, 1]) raiz.add(vert ? bloque(MAT.franja, 0.1, 0.012, c.h, x0 + k * (c.w / 2 - 0.1), 0.012, z0) : bloque(MAT.franja, c.w, 0.012, 0.1, x0, 0.012, z0 + k * (c.h / 2 - 0.1)))
      const l = etiqueta(`Pasillo ${e.nombre}`, 'g3-anden'); l.position.set(x0, 0.1, z0); raiz.add(l)
    }
    if (e.tipo === 'anden') {
      const t = rayasTextura(); t.repeat.set(c.w / 1.2, c.h / 1.2)
      const m = new THREE.Mesh(new THREE.PlaneGeometry(c.w, c.h), new THREE.MeshStandardMaterial({ map: t, roughness: 0.8 }))
      m.rotation.x = -Math.PI / 2; m.position.set(x0, 0.015, z0); raiz.add(m)
      const l = etiqueta(e.nombre, 'g3-anden'); l.position.set(x0, 0.1, c.y - 0.6); raiz.add(l)
    }
    if (e.tipo === 'columna') raiz.add(bloque(MAT.columna, c.w, 5.5, c.h, x0, 2.75, z0))
    if (e.tipo === 'muro') raiz.add(bloque(MAT.muro, c.w, 3, c.h, x0, 1.5, z0))
    if (e.tipo === 'rack') {
      const g = new THREE.Group(); g.position.set(x0, 0, z0); g.rotation.y = e.rot % 180 ? -Math.PI / 2 : 0
      const L = e.w, F = e.h, H = e.niveles * e.altoNivel + 0.3, bw = L / e.bahias
      for (let b = 0; b <= e.bahias; b++) for (const z of [-F / 2, F / 2]) g.add(bloque(MAT.poste, 0.08, H, 0.08, -L / 2 + b * bw, H / 2, z))
      let cant = 0, cap = 0
      for (let nv = 0; nv < e.niveles; nv++) {
        const y = 0.15 + nv * e.altoNivel
        for (const z of [-F / 2, F / 2]) g.add(bloque(MAT.larguero, L, 0.1, 0.06, 0, y, z))
        g.add(bloque(MAT.charola, L, 0.025, F, 0, y + 0.06, 0))
        for (let b = 0; b < e.bahias; b++) {
          const k = contenido(e, nv + 1, b + 1); cant += k.cant; cap += k.cap
          if (!k.cant) continue
          const bx = -L / 2 + b * bw
          if (e.almacenaje === 'bateria') {
            const cabe = Math.max(1, Math.floor((bw - 0.1) / 0.3)), n = Math.ceil((k.cant / k.cap) * cabe)
            for (let i = 0; i < n; i++) baterias.push(new THREE.Vector3(bx + 0.2 + i * 0.3, y + 0.2, 0).applyMatrix4(g.matrix.compose(g.position, g.quaternion, g.scale)))
          } else if (e.almacenaje === 'camion') {
            const n = Math.ceil((k.cant / k.cap) * 3)
            for (let i = 0; i < n; i++) llantas.push({ g, p: new THREE.Vector3(bx + bw / 2, y + 0.18 + i * 0.27, 0), s: 1.6, acostada: true })
          } else {
            const cabe = Math.max(1, Math.floor((bw - 0.1) / 0.23)), n = Math.ceil((k.cant / k.cap) * cabe)
            for (let i = 0; i < n; i++) llantas.push({ g, p: new THREE.Vector3(bx + 0.16 + i * 0.23, y + 0.4, 0), s: 1 })
          }
        }
      }
      if (sel === e.id) {
        const sb = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(L + 0.3, H + 0.3, F + 0.3)), new THREE.LineBasicMaterial({ color: 0x27509b }))
        sb.position.y = H / 2; g.add(sb)
      }
      const l = etiqueta(codigoRack(e).replace(/^[^-]+-/, ''), sel === e.id ? 'g3-rack g3-sel' : 'g3-rack'); l.position.set(0, H + 0.35, 0); g.add(l)
      toques.push(toque(c.w, H, c.h, x0, H / 2, z0, { id: e.id, alto: H, info: { cod: codigoRack(e), titulo: `Rack de ${e.niveles} niveles y ${e.bahias} bahías`, cant, cap, extra: `${Math.round(ocupacionRack(e) * 100)} % ocupado` } }))
      raiz.add(g)
    }
  }

  // Llantas y baterías: una sola malla instanciada para miles de piezas
  if (llantas.length) {
    // Con miles de llantas (bodegas grandes) el aro lleva menos caras: a esa escala no se nota y se mantiene fluido
    const im = new THREE.InstancedMesh(llantas.length > 3000 ? G.llantaBaja : G.llanta, MAT.hule, llantas.length); im.castShadow = true
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), rot = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, Math.PI / 2))
    llantas.forEach((t, i) => {
      if (t.d) m.compose(t.p, q.identity(), v.set(t.d / 2, t.w * 0.96, t.d / 2))
      else m.compose(t.p, t.acostada ? q.identity() : rot, v.set(0.32 * t.s, 0.21 * (t.acostada ? 1.2 : 1), 0.32 * t.s))
      if (t.g) { t.g.updateMatrix(); m.premultiply(t.g.matrix) }
      im.setMatrixAt(i, m)
    })
    raiz.add(im)
  }
  if (baterias.length) {
    const im = new THREE.InstancedMesh(G.caja, MAT.bateria, baterias.length); im.castShadow = true
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(0.26, 0.24, 0.18)
    baterias.forEach((p, i) => im.setMatrixAt(i, m.compose(p, q, s)))
    raiz.add(im)
  }

  // Funde todas las cajas fijas por material: de cientos de mallas a una por material
  raiz.updateMatrixWorld(true)
  const inv = raiz.matrixWorld.clone().invert(), porMat = new Map(), quitar = []
  raiz.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || o.geometry !== G.caja || o.material === MAT.toque) return
    const geo = G.caja.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld))
    if (!porMat.has(o.material)) porMat.set(o.material, [])
    porMat.get(o.material).push(geo); quitar.push(o)
  })
  quitar.forEach((o) => o.parent.remove(o))
  for (const [mat, geos] of porMat) {
    const fundida = new THREE.Mesh(mergeGeometries(geos), mat)
    fundida.castShadow = !mat.transparent && mat !== MAT.piso; fundida.receiveShadow = true
    raiz.add(fundida); geos.forEach((g) => g.dispose())
  }
  toques.forEach((t) => raiz.add(t))
  return { raiz, toques }
}

export default function Vista3D({ bodega, modo, sel, onSel, intro = true, etiquetas = true, fichas = true, foco = null, piso = null, seccion = null, regreso = null, api, controles = false, minimapa = false, teclado = false }) {
  const mini = useRef(null), aqui = useRef(null), donde = useRef(null)
  const bodegaRef = useRef(bodega); bodegaRef.current = bodega // el ciclo de dibujo siempre ve las medidas actuales
  const caja0 = useRef(null)
  const ctx = useRef(null)
  const onSelRef = useRef(onSel); onSelRef.current = onSel
  const fichasRef = useRef(fichas); fichasRef.current = fichas

  useEffect(() => {
    const el = caja0.current
    const renderer = new THREE.WebGLRenderer({ antialias: devicePixelRatio < 1.5, alpha: true, powerPreference: 'high-performance' })
    // Resolución dinámica: quieto se ve a resolución completa; mientras la cámara se mueve se dibuja con menos
    // píxeles (el ojo no lo nota en movimiento) y la escala se ajusta sola según lo que aguante el equipo.
    const prCompleta = Math.min(devicePixelRatio, 1.5)
    let escalaMov = 0.6, enMovimiento = false, quietoDesde = 0, tiempos = []
    const ponerResolucion = (pr) => { if (Math.abs(renderer.getPixelRatio() - pr) > 0.01) renderer.setPixelRatio(pr) }
    renderer.setPixelRatio(prCompleta)
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false // sombras: una vez por diseño
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    el.appendChild(renderer.domElement)
    const capa = new CSS2DRenderer(); capa.domElement.className = 'absolute inset-0 pointer-events-none'; el.appendChild(capa.domElement)

    const escena = new THREE.Scene()
    escena.fog = new THREE.Fog(0xf3f6fa, 90, 200)
    const cam = new THREE.PerspectiveCamera(38, 1, 0.1, 400)
    escena.add(new THREE.HemisphereLight(0xffffff, 0x8a97a8, 1.8))
    const sol = new THREE.DirectionalLight(0xffffff, 2.2); sol.position.set(-20, 35, 18); sol.castShadow = true
    sol.shadow.mapSize.set(2048, 2048); Object.assign(sol.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40 }); sol.shadow.bias = -0.0005; escena.add(sol)

    const ctl = new MapControls(cam, renderer.domElement) // como un mapa: arrastrar mueve, clic derecho o dos dedos giran
    ctl.enableDamping = true; ctl.dampingFactor = 0.12; ctl.maxPolarAngle = Math.PI / 2.1; ctl.minDistance = 2; ctl.maxDistance = 160
    ctl.zoomToCursor = true; ctl.zoomSpeed = 1.2; ctl.rotateSpeed = 0.8; ctl.panSpeed = 1.1; ctl.keyPanSpeed = 25
    if (teclado) ctl.listenToKeyEvents(window) // flechas del teclado para moverse

    const d = Math.max(bodega.ancho, bodega.largo)
    const general = { cam: new THREE.Vector3(d * 0.55, d * 0.55, d * 0.7), target: new THREE.Vector3(0, 0, 0) }
    const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches
    cam.position.copy(intro && !quieto ? general.cam.clone().multiplyScalar(1.6) : general.cam)

    // Ficha única: aparece sobre la sección o el rack que está bajo el puntero (o que se tocó)
    const fichaDiv = document.createElement('div'); fichaDiv.className = 'g3-ficha'
    const ficha = new CSS2DObject(fichaDiv); ficha.center.set(0.5, 1.08); ficha.visible = false; escena.add(ficha)
    const marco = new THREE.LineSegments(new THREE.EdgesGeometry(G.caja), new THREE.LineBasicMaterial({ color: 0x27509b })); marco.visible = false; escena.add(marco)

    let pedir = true, vuelo = intro && !quieto ? { cam: general.cam.clone(), target: general.target.clone(), t0: performance.now() } : null
    const solicitar = () => { pedir = true }
    ctl.addEventListener('change', solicitar)
    ctl.addEventListener('start', () => { vuelo = null }) // el usuario manda: nada lo regresa a la fuerza

    const tam = () => { const { clientWidth: w, clientHeight: h } = el; renderer.setSize(w, h); capa.setSize(w, h); cam.aspect = w / h; cam.updateProjectionMatrix(); solicitar() }
    const ro = new ResizeObserver(tam); ro.observe(el); tam()

    const ray = new THREE.Raycaster(), p = new THREE.Vector2()
    let puntero = null
    const tocar = (x, y) => {
      const r = renderer.domElement.getBoundingClientRect()
      p.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1)
      ray.setFromCamera(p, cam)
      return ray.intersectObjects(ctx.current?.toques || [], false)[0]?.object
    }
    const mostrar = (o) => {
      if (!o?.userData.info && ctx.current.fijo) o = ctx.current.fijo
      if (!o?.userData.info || !fichasRef.current) { if (ficha.visible) { ficha.visible = false; marco.visible = false; solicitar() } return }
      if (ctx.current.actual === o) return
      ctx.current.actual = o
      fichaDiv.innerHTML = htmlFicha(o.userData.info)
      o.updateWorldMatrix(true, false)
      const pos = new THREE.Vector3().setFromMatrixPosition(o.matrixWorld)
      ficha.position.set(pos.x, o.userData.alto + 0.15, pos.z); ficha.visible = true
      marco.matrix.copy(o.matrixWorld); marco.matrixAutoUpdate = false; marco.visible = true
      solicitar()
    }

    let raf
    const ciclo = () => {
      if (vuelo) {
        // Vuelo suave hacia la vista elegida (general o una zona)
        // Vuelo por tiempo (no por cuadros): llega igual en un equipo rápido o lento, en 0.7 s
        vuelo.desde ||= { cam: cam.position.clone(), target: ctl.target.clone() }
        const u = quieto ? 1 : Math.min(1, (performance.now() - vuelo.t0) / 700), k = 1 - Math.pow(1 - u, 3)
        cam.position.lerpVectors(vuelo.desde.cam, vuelo.cam, k); ctl.target.lerpVectors(vuelo.desde.target, vuelo.target, k)
        if (u >= 1) vuelo = null
        pedir = true
      }
      const seMueve = ctl.update() || !!vuelo
      const lx = bodegaRef.current.ancho / 2 + 3, lz = bodegaRef.current.largo / 2 + 3
      const cx = THREE.MathUtils.clamp(ctl.target.x, -lx, lx) - ctl.target.x, cz = THREE.MathUtils.clamp(ctl.target.z, -lz, lz) - ctl.target.z
      if (cx || cz) { ctl.target.x += cx; ctl.target.z += cz; cam.position.x += cx; cam.position.z += cz }
      const ahora = performance.now()
      if (seMueve) {
        pedir = true; quietoDesde = ahora
        if (!enMovimiento) { enMovimiento = true; tiempos = []; ponerResolucion(Math.max(0.6, prCompleta * escalaMov)) }
      } else if (enMovimiento && ahora - quietoDesde > 180) {
        enMovimiento = false; ponerResolucion(prCompleta); pedir = true // al detenerse, nitidez completa
      }
      if (puntero) { const o = tocar(puntero.x, puntero.y); puntero = null; ctx.current.actual = ctx.current.actual === o ? o : null; mostrar(o) }
      if (pedir && mini.current) {
        const t = ctl.target, ang = Math.atan2(t.x - cam.position.x, t.z - cam.position.z) * 180 / Math.PI
        aqui.current?.setAttribute('transform', `translate(${t.x + bodegaRef.current.ancho / 2} ${t.z + bodegaRef.current.largo / 2}) rotate(${-ang + 180})`)
        if (ahora - (ctx.current.tDonde || 0) > 250) {
          ctx.current.tDonde = ahora
          const px = t.x + bodegaRef.current.ancho / 2, pz = t.z + bodegaRef.current.largo / 2
          const dentro = (e) => { const b = caja(e); return px >= b.x && px <= b.x + b.w && pz >= b.y && pz <= b.y + b.h }
          const lugar = bodegaRef.current.elementos.find((e) => e.tipo === 'zona' && dentro(e)) || bodegaRef.current.elementos.find((e) => (e.tipo === 'pasillo' || e.tipo === 'rack') && dentro(e))
          if (donde.current) donde.current.textContent = lugar ? (lugar.tipo === 'zona' ? `Zona ${lugar.codigo}, ${lugar.nombre}` : lugar.tipo === 'pasillo' ? `Pasillo ${lugar.nombre}` : codigoRack(lugar)) : 'Fuera de las zonas'
        }
      }
      if (pedir) {
        pedir = false; renderer.render(escena, cam); capa.render(escena, cam)
        if (enMovimiento) {
          // Mide el ritmo real (incluye la tarjeta de video) y ajusta la escala para sostener unos 50 cuadros por segundo
          tiempos.push(ahora)
          if (tiempos.length >= 12) {
            const dt = (tiempos[tiempos.length - 1] - tiempos[0]) / (tiempos.length - 1); tiempos = []
            const antes = escalaMov
            if (dt > 22) escalaMov = Math.max(0.35, escalaMov - 0.1); else if (dt < 15) escalaMov = Math.min(0.85, escalaMov + 0.05)
            if (antes !== escalaMov) ponerResolucion(Math.max(0.6, prCompleta * escalaMov))
          }
        }
      }
      raf = requestAnimationFrame(ciclo)
    }
    raf = requestAnimationFrame(ciclo)

    // Ratón: la ficha sigue al puntero. Dedo: tocar muestra la ficha. Clic o toque sin arrastre: seleccionar.
    let abajo = null
    const pm = (e) => { if (e.pointerType === 'mouse' && !e.buttons) puntero = { x: e.clientX, y: e.clientY } }
    const pd = (e) => { abajo = { x: e.clientX, y: e.clientY } }
    const pu = (e) => {
      if (!abajo || Math.hypot(e.clientX - abajo.x, e.clientY - abajo.y) > 6) return
      const o = tocar(e.clientX, e.clientY)
      ctx.current.actual = null; mostrar(o)
      onSelRef.current?.(o?.userData.id || null, o?.userData.info?.codigo || o?.userData.info?.cod || null)
    }
    const salir = () => { ctx.current.actual = null; mostrar(null) }
    const c = renderer.domElement
    c.addEventListener('pointermove', pm); c.addEventListener('pointerdown', pd); c.addEventListener('pointerup', pu); c.addEventListener('pointerleave', salir)

    ctx.current = {
      escena, renderer, toques: [], raiz: null, actual: null, general, cam,
      volar: (destino) => { vuelo = { ...destino, t0: performance.now() }; solicitar() },
      redibujar: () => { renderer.shadowMap.needsUpdate = true; ficha.visible = false; marco.visible = false; solicitar() },
      mostrar,
      mover: (adelante, lado) => {
        const f = new THREE.Vector3().subVectors(ctl.target, cam.position).setY(0).normalize(), der = new THREE.Vector3().crossVectors(f, cam.up)
        const paso = Math.max(2, cam.position.distanceTo(ctl.target) * 0.25), d = f.multiplyScalar(adelante * paso).add(der.multiplyScalar(lado * paso))
        vuelo = { cam: cam.position.clone().add(d), target: ctl.target.clone().add(d), t0: performance.now() }; solicitar()
      },
      girar: (grados) => {
        const off = new THREE.Vector3().subVectors(cam.position, ctl.target).applyAxisAngle(cam.up, THREE.MathUtils.degToRad(grados))
        vuelo = { cam: ctl.target.clone().add(off), target: ctl.target.clone(), t0: performance.now() }; solicitar()
      },
      acercar: (f) => {
        const off = new THREE.Vector3().subVectors(cam.position, ctl.target).multiplyScalar(f)
        if (off.length() < ctl.minDistance || off.length() > ctl.maxDistance) return
        vuelo = { cam: ctl.target.clone().add(off), target: ctl.target.clone(), t0: performance.now() }; solicitar()
      },
      irA: (x, z) => {
        const t = new THREE.Vector3(x - bodegaRef.current.ancho / 2, 0, z - bodegaRef.current.largo / 2), off = new THREE.Vector3().subVectors(cam.position, ctl.target)
        vuelo = { cam: t.clone().add(off), target: t, t0: performance.now() }; solicitar()
      },
    }
    if (import.meta.env.DEV) window.__wms3d = { renderer, escena, cam, ctl } // solo para medir en desarrollo
    if (api) api.current = { pose: () => ({ cam: cam.position.clone(), target: ctl.target.clone() }) } // para regresar a esta vista después
    return () => {
      cancelAnimationFrame(raf); ro.disconnect(); ctl.dispose(); renderer.dispose()
      el.removeChild(renderer.domElement); el.removeChild(capa.domElement)
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const c = ctx.current
    if (c.raiz) { c.escena.remove(c.raiz); c.raiz.traverse((o) => { if (o.isCSS2DObject) o.element.remove(); if (o.geometry && !Object.values(G).includes(o.geometry)) o.geometry.dispose(); if (o.userData?.rotulo) { o.material.map.dispose(); o.material.dispose() } }) }
    const { raiz, toques } = construir(bodega, { sel, conEtiquetas: etiquetas, foco, piso, seccion: foco && seccion })
    c.escena.add(raiz); c.raiz = raiz; c.toques = toques; c.actual = null; c.fijo = null
    c.redibujar()
  }, [bodega, modo, sel, etiquetas, foco, piso, seccion])

  // Al enfocar una zona la cámara vuela hacia ella; al salir, regresa a la vista general
  useEffect(() => {
    const c = ctx.current
    const z = foco && bodega.elementos.find((e) => e.id === foco)
    if (!z) { c.volar({ cam: c.general.cam.clone(), target: c.general.target.clone() }); return }
    const b = caja(z), x = b.x + b.w / 2 - bodega.ancho / 2, zz = b.y + b.h / 2 - bodega.largo / 2, t = Math.max(b.w, b.h, 6)
    c.volar({ cam: new THREE.Vector3(x + t * 0.9, t * 1.15, zz + t * 1.45), target: new THREE.Vector3(x, (piso ? (piso - 1) * (z.altoPiso || 0) : 0) + 0.8, zz) })
  }, [foco, piso]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const c = ctx.current
    const o = seccion && (c.toques.find((t) => t.userData.info?.codigo === seccion) || c.toques.find((t) => t.userData.info && seccion.startsWith(t.userData.info.cod)))
    c.fijo = o || null; c.actual = null; c.mostrar(o || null)
    if (!o) return
    o.updateWorldMatrix(true, false)
    const p = new THREE.Vector3().setFromMatrixPosition(o.matrixWorld)
    const box = new THREE.Box3().setFromObject(o), tam = Math.max(box.max.x - box.min.x, box.max.z - box.min.z, 2)
    c.volar({ cam: new THREE.Vector3(p.x + tam * 0.9, p.y + tam * 0.75, p.z + tam * 1.3), target: p })
  }, [seccion, foco, piso, bodega])

  // Regresar: vuela a la cámara exacta que había antes de abrir la zona o la sección (va al final para ganarle a los vuelos automáticos)
  useEffect(() => { if (regreso) ctx.current.volar({ cam: regreso.cam.clone(), target: regreso.target.clone() }) }, [regreso])

  const accion = (f) => () => ctx.current?.[f[0]]?.(...f.slice(1))
  const Boton = ({ f, I, t }) => (
    <button onClick={accion(f)} title={t} aria-label={t} className="size-10 grid place-items-center rounded-lg bg-white/95 border border-linea shadow-sm hover:border-azul hover:text-luz active:scale-95"><I size={18} /></button>
  )
  return (
    <div className="absolute inset-0 z-0">
      <div ref={caja0} className="absolute inset-0" />
      {minimapa && (
        // Minimapa: la nave vista desde arriba; el triángulo amarillo es dónde estás y hacia dónde miras. Tócalo para ir ahí.
        <div className="absolute z-10 right-3 bottom-3 w-56 rounded-xl bg-white/95 border border-linea shadow-lg p-2 select-none">
          <svg ref={mini} viewBox={`-1 -1 ${bodega.ancho + 2} ${bodega.largo + 2}`} className="w-full block cursor-crosshair" role="img" aria-label="Minimapa de la bodega"
            onClick={(e) => { const r2 = e.currentTarget.getBoundingClientRect(); ctx.current?.irA(((e.clientX - r2.left) / r2.width) * (bodega.ancho + 2) - 1, ((e.clientY - r2.top) / r2.height) * (bodega.largo + 2) - 1) }}>
            <rect width={bodega.ancho} height={bodega.largo} fill="#eef2f8" stroke="#56657d" strokeWidth={0.4} />
            {bodega.elementos.map((e) => {
              const b = caja(e)
              if (e.tipo === 'pasillo') return <rect key={e.id} x={b.x} y={b.y} width={b.w} height={b.h} fill="#d5dde8" />
              if (e.tipo === 'zona') return <rect key={e.id} x={b.x} y={b.y} width={b.w} height={b.h} fill={USOS_ZONA[e.uso]?.color || '#7c8da6'} fillOpacity={guarda(e) ? 0.45 : 0.2} stroke={USOS_ZONA[e.uso]?.color} strokeWidth={0.2} />
              if (e.tipo === 'rack') return <rect key={e.id} x={b.x} y={b.y} width={b.w} height={b.h} fill="#27509b" />
              if (e.tipo === 'anden') return <rect key={e.id} x={b.x} y={b.y} width={b.w} height={b.h} fill="#f2c200" />
              return null
            })}
            {bodega.elementos.filter((e) => e.tipo === 'zona' && guarda(e)).map((e) => { const b = caja(e); return <text key={`t${e.id}`} x={b.x + b.w / 2} y={b.y + b.h / 2} fontSize={Math.min(3, b.w * 0.35)} fontWeight="800" fill="#0f1e3d" textAnchor="middle" dominantBaseline="central" className="pointer-events-none">{e.codigo}</text> })}
            <g ref={aqui} className="pointer-events-none">
              <path d="M0 -3.6 L2.6 2.6 L0 1.2 L-2.6 2.6 Z" fill="#fce500" stroke="#0f1e3d" strokeWidth={0.5} strokeLinejoin="round" />
            </g>
          </svg>
          <div className="flex items-center gap-1.5 px-1 pt-1.5 text-xs"><LocateFixed size={13} className="text-luz shrink-0" /><span ref={donde} className="font-semibold truncate">Vista general</span></div>
        </div>
      )}
      {controles && (
        // Controles en pantalla: moverse, girar y acercar sin necesidad de ratón (también con las flechas del teclado)
        <div className={`absolute z-10 ${minimapa ? 'right-[15.5rem]' : 'right-3'} bottom-3 grid grid-cols-3 gap-1 p-1.5 rounded-xl bg-white/70 backdrop-blur border border-linea shadow-lg`}>
          <Boton f={['girar', 30]} I={RotateCcw} t="Girar a la izquierda" />
          <Boton f={['mover', 1, 0]} I={ArrowUp} t="Avanzar" />
          <Boton f={['girar', -30]} I={RotateCw} t="Girar a la derecha" />
          <Boton f={['mover', 0, -1]} I={ArrowLeft} t="Mover a la izquierda" />
          <Boton f={['acercar', 0.6]} I={Plus} t="Acercar" />
          <Boton f={['mover', 0, 1]} I={ArrowRight} t="Mover a la derecha" />
          <span />
          <Boton f={['mover', -1, 0]} I={ArrowDown} t="Retroceder" />
          <Boton f={['acercar', 1.6]} I={Minus} t="Alejar" />
        </div>
      )}
    </div>
  )
}
