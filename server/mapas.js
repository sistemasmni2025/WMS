// Tráfico en vivo, accidentes y obras de TomTom (plan gratuito), pasando por el servidor para no exponer la clave en la página.
// La clave va en server/.env como TOMTOM_KEY. Sin clave, el mapa funciona igual pero sin tráfico.
// Límite del plan gratuito: ~2,500 consultas y 50,000 imágenes de mapa al día; por eso se guarda en memoria unos minutos.
const TT = 'https://api.tomtom.com'
const cache = new Map() // url -> { hasta, tipo, cuerpo }
const CATEGORIA = { 1: 'Accidente', 2: 'Niebla', 3: 'Condición peligrosa', 4: 'Lluvia', 5: 'Hielo', 6: 'Tráfico lento', 7: 'Carril cerrado', 8: 'Camino cerrado', 9: 'Obras', 10: 'Viento', 11: 'Inundación', 14: 'Vehículo descompuesto' }

async function traer(url, segundos) {
  const c = cache.get(url)
  if (c && c.hasta > Date.now()) return c
  const r = await fetch(url, { signal: AbortSignal.timeout(10000) })
  if (!r.ok) throw Object.assign(new Error(`TomTom respondió ${r.status}`), { status: r.status })
  const v = { hasta: Date.now() + segundos * 1000, tipo: r.headers.get('content-type'), cuerpo: Buffer.from(await r.arrayBuffer()) }
  if (cache.size > 3000) cache.clear()
  cache.set(url, v)
  return v
}

export function rutasMapas(r, { err }) {
  const clave = () => process.env.TOMTOM_KEY

  r.get('/mapa/estado', (_q, res) => res.json({ trafico: !!clave() }))

  // Capa de tráfico (colores por velocidad respecto a lo normal)
  r.get('/mapa/trafico/:z/:x/:y.png', async (q, res) => {
    if (!clave()) return err(res, 404, 'Sin clave de TomTom')
    const { z, x, y } = q.params
    if (![z, x, y].every((n) => /^\d{1,6}$/.test(n)) || +z > 22) return err(res, 400, 'Mosaico no válido')
    try {
      const t = await traer(`${TT}/traffic/map/4/tile/flow/relative0/${z}/${x}/${y}.png?tileSize=256&key=${clave()}`, 120)
      res.set({ 'Content-Type': t.tipo || 'image/png', 'Cache-Control': 'public, max-age=120' }).send(t.cuerpo)
    } catch (e) { err(res, e.status === 403 ? 403 : 502, 'No se pudo traer el tráfico') }
  })

  // Imagen satelital y calles con nombres encima (módulo GPS). No se guardan en memoria: el navegador las conserva un día.
  for (const [ruta, capa, ext] of [['satelite', 'sat', 'jpg'], ['calles', 'hybrid', 'png']]) {
    r.get(`/mapa/${ruta}/:z/:x/:y`, async (q, res) => {
      if (!clave()) return err(res, 404, 'Sin clave de TomTom')
      const { z, x, y } = q.params
      if (![z, x, y].every((n) => /^\d{1,7}$/.test(n)) || +z > 19) return err(res, 400, 'Mosaico no válido')
      try {
        const t = await fetch(`${TT}/map/1/tile/${capa}/main/${z}/${x}/${y}.${ext}?tileSize=256&key=${clave()}`, { signal: AbortSignal.timeout(10000) })
        if (!t.ok) return err(res, t.status === 403 ? 403 : 502, 'No se pudo traer el mapa')
        res.set({ 'Content-Type': t.headers.get('content-type') || `image/${ext}`, 'Cache-Control': 'public, max-age=86400' }).send(Buffer.from(await t.arrayBuffer()))
      } catch { err(res, 502, 'No se pudo traer el mapa') }
    })
  }

  // Relieve (alturas del terreno, Mapterhorn, libre) por el mismo servidor: no depende de que la red deje salir a otro sitio
  r.get('/mapa/relieve/:z/:x/:y', async (q, res) => {
    const { z, x, y } = q.params
    if (![z, x, y].every((n) => /^\d{1,6}$/.test(n)) || +z > 12) return err(res, 400, 'Mosaico no válido')
    try {
      const t = await fetch(`https://tiles.mapterhorn.com/${z}/${x}/${y}.webp`, { signal: AbortSignal.timeout(10000) })
      if (!t.ok) return err(res, t.status === 404 ? 404 : 502, 'Sin relieve')
      res.set({ 'Content-Type': 'image/webp', 'Cache-Control': 'public, max-age=604800' }).send(Buffer.from(await t.arrayBuffer()))
    } catch { err(res, 502, 'Sin relieve') }
  })

  // Accidentes, obras, cierres… dentro de un rectángulo (el de la ruta)
  r.get('/mapa/incidentes', async (q, res) => {
    if (!clave()) return res.json([])
    const b = String(q.query.bbox || '').split(',').map(Number)
    if (b.length !== 4 || b.some((n) => !Number.isFinite(n))) return err(res, 400, 'bbox = lngMin,latMin,lngMax,latMax')
    const fields = '{incidents{type,geometry{type,coordinates},properties{iconCategory,magnitudeOfDelay,events{description},startTime,endTime,from,to,length,delay,roadNumbers}}}'
    const url = `${TT}/traffic/services/5/incidentDetails?bbox=${b.map((n) => n.toFixed(4)).join(',')}&fields=${encodeURIComponent(fields)}&language=es-ES&timeValidityFilter=present&key=${clave()}`
    try {
      const j = JSON.parse((await traer(url, 300)).cuerpo.toString('utf8'))
      res.json((j.incidents || []).map((i) => {
        const p = i.properties || {}, g = i.geometry || {}
        const pt = g.type === 'Point' ? g.coordinates : g.coordinates?.[Math.floor((g.coordinates.length || 1) / 2)]
        return pt && {
          tipo: CATEGORIA[p.iconCategory] || 'Incidente', categoria: p.iconCategory, lat: pt[1], lng: pt[0],
          descripcion: (p.events || []).map((e) => e.description).filter(Boolean).join('; '), carretera: (p.roadNumbers || []).join(', '),
          desde: p.from, hasta: p.to, retrasoMin: p.delay ? Math.round(p.delay / 60) : null, magnitud: p.magnitudeOfDelay, inicio: p.startTime, fin: p.endTime,
        }
      }).filter(Boolean))
    } catch (e) { err(res, e.status === 403 ? 403 : 502, 'No se pudieron traer los incidentes') }
  })
}
