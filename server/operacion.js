// Procesos de piso además del cotejo: Contar, Embarcar, historial ("quién lo movió") y supervisión. Reglas: docs/10.
import crypto from 'node:crypto'
import { db } from './db.js'
import { recorridoDelViaje } from './avitec.js'
import { datosDe, esSucursal, lugar, ubicaciones, resolverCodigo } from './datos.js'
import { lugaresGuarda } from '../web/src/bodega/reglas.js'
import { Rechazo, hay, yaRegistrado, uuidValido, registrar, art } from './kardex.js'

const TEXTO = { RECIBIR: 'Recibió', ACOMODAR: 'Acomodó', SURTIR: 'Surtió', DANADA: 'Apartó dañada', EMBARCAR: 'Subió al camión', AJUSTE: 'Ajuste por conteo' }
const nombreDe = (u, cod) => (cod ? u.porCodigo.get(cod)?.nombre || cod : null)

export function rutasOperacion(r, { conSesion, err, buscarDoc, hechoPorClave, terminado }) {
  // ---- Código escaneado a artículo (vinculados, clave, MSPN) ----
  r.get('/articulos/codigo/:codigo', conSesion, (q, res) => {
    const c = resolverCodigo(q.d, q.params.codigo)
    if (!c.length) return err(res, 404, `Código no reconocido: ${q.params.codigo}`)
    res.json({ articulo: art(c[0]), otros: c.slice(1, 5).map(art) })
  })

  // ---- Contar: conteo ciego por ubicación ----
  // Levantamiento inicial: cada lote se cuenta UNA vez y ese conteo carga el almacén virtual. Después, solo si el jefe lo reabre.
  const levantado = (suc, cod) => db.prepare("SELECT c.creado, us.nombre usuario FROM conteo c JOIN usuario us ON us.id = c.usuario_id WHERE c.sucursal = ? AND c.ubicacion = ? AND c.tipo = 'arranque' ORDER BY c.id DESC LIMIT 1").get(suc, cod) || null
  const reabierto = (suc, cod) => !!db.prepare('SELECT 1 FROM lote_reabierto WHERE sucursal = ? AND ubicacion = ?').get(suc, cod)
  const cierre = (suc) => db.prepare('SELECT cerrado_en en, por, lotes, levantados, piezas, piezas_erp piezasErp FROM levantamiento_cierre WHERE sucursal = ?').get(suc) || null

  r.get('/conteo/:codigo', conSesion, (q, res) => {
    const u = ubicaciones(q.u.sucursal), l = u.porCodigo.get(String(q.params.codigo).toUpperCase())
    if (!l) return err(res, 404, `${q.params.codigo} no es una ubicación del plano de ${q.u.sucursal}`)
    const lev = levantado(q.u.sucursal, l.codigo), re = reabierto(q.u.sucursal, l.codigo), ci = cierre(q.u.sucursal)
    // sin lo que dice el sistema: el conteo es ciego
    res.json({ codigo: l.codigo, nombre: l.nombre, tipo: l.tipo, levantado: lev, reabierto: re, levantamientoCerrado: ci, modo: ci ? 'cerrado' : !lev ? 'arranque' : re ? 'reconteo' : 'cerrado',
      ultimoConteo: db.prepare('SELECT creado, estado FROM conteo WHERE sucursal = ? AND ubicacion = ? ORDER BY id DESC LIMIT 1').get(q.u.sucursal, l.codigo) || null })
  })

  r.post('/conteo', conSesion, (q, res) => {
    const b = q.body || {}, suc = q.u.sucursal, u = ubicaciones(suc)
    if (!uuidValido(b.uuid)) return err(res, 400, 'Falta el identificador del conteo')
    const ya = db.prepare('SELECT id FROM conteo WHERE uuid = ?').get(b.uuid)
    if (ya) return res.json(detalleConteo(ya.id, q.d, u))
    const l = u.porCodigo.get(String(b.ubicacion || '').toUpperCase())
    if (!l) return err(res, 404, `${b.ubicacion} no es una ubicación del plano de ${suc}`)
    const contado = {}
    for (const x of Array.isArray(b.lineas) ? b.lineas : []) {
      const n = Number(x.contado)
      if (!q.d.articulos[x.clave]) return err(res, 404, `El artículo ${x.clave} no existe en esta sucursal`)
      if (!Number.isInteger(n) || n < 0 || n > 99999) return err(res, 400, `Cantidad no válida para ${x.clave}`)
      contado[x.clave] = (contado[x.clave] || 0) + n
    }
    const ci = cierre(suc)
    if (ci) return err(res, 409, `El levantamiento de ${suc} se cerró el ${ci.en.slice(0, 16)} (${ci.por}); ya no se cuenta con la Zebra`)
    const lev = levantado(suc, l.codigo), re = reabierto(suc, l.codigo)
    if (lev && !re) return err(res, 409, `Este lote ya se levantó el ${lev.creado.slice(0, 16)} (${lev.usuario}). Si hay que contarlo otra vez, el jefe lo reabre en la plataforma.`)
    const sistema = Object.fromEntries(db.prepare('SELECT clave, cantidad FROM existencia WHERE sucursal = ? AND ubicacion = ? AND cantidad > 0').all(suc, l.codigo).map((x) => [x.clave, x.cantidad]))
    const claves = [...new Set([...Object.keys(sistema), ...Object.keys(contado)])]
    const cuadra = claves.every((c) => (sistema[c] || 0) === (contado[c] || 0))
    try {
      const id = db.transaction(() => {
        db.prepare("UPDATE conteo SET estado = 'rechazado', nota = 'Reemplazado por un conteo más reciente', resuelto_en = datetime('now', 'localtime') WHERE sucursal = ? AND ubicacion = ? AND estado = 'por aprobar'").run(suc, l.codigo)
        // Primer conteo del lote = levantamiento: lo contado ES la existencia del lote (sin aprobación)
        const estado = !lev ? 'aprobado' : cuadra ? 'cuadra' : 'por aprobar'
        const { lastInsertRowid } = db.prepare("INSERT INTO conteo (uuid, sucursal, ubicacion, estado, usuario_id, tipo, resuelto_por, resuelto_en) VALUES (?, ?, ?, ?, ?, ?, ?, CASE WHEN ? THEN datetime('now', 'localtime') END)")
          .run(b.uuid, suc, l.codigo, estado, q.u.id, lev ? 'reconteo' : 'arranque', lev ? null : 'Levantamiento inicial', lev ? 0 : 1)
        for (const c of claves) db.prepare('INSERT INTO conteo_linea (conteo_id, clave, sistema, contado) VALUES (?, ?, ?, ?)').run(lastInsertRowid, c, sistema[c] || 0, contado[c] || 0)
        if (!lev) for (const c of claves) {
          const dif = (contado[c] || 0) - (sistema[c] || 0)
          if (dif) registrar(q, { uuid: crypto.randomUUID(), tipo: 'AJUSTE', clave: c, cantidad: dif, destino: l.codigo, motivo: 'Levantamiento inicial' }, u.porCodigo)
        }
        db.prepare('DELETE FROM lote_reabierto WHERE sucursal = ? AND ubicacion = ?').run(suc, l.codigo)
        return lastInsertRowid
      })()
      res.json(detalleConteo(id, q.d, u))
    } catch (e) {
      if (e instanceof Rechazo) return err(res, 409, e.message)
      throw e
    }
  })

  // Plataforma: conteos por aprobar e historial; el jefe aprueba (se ajusta la existencia) o rechaza
  r.get('/conteos/:sucursal', (q, res) => {
    const suc = q.params.sucursal
    if (!esSucursal(suc)) return err(res, 404, 'Sucursal desconocida')
    const d = datosDe(suc), u = ubicaciones(suc)
    const ids = db.prepare(`SELECT id FROM conteo WHERE sucursal = ? ${q.query.estado ? 'AND estado = ?' : ''} ORDER BY id DESC LIMIT 200`).all(...[suc, q.query.estado].filter(Boolean))
    res.json(ids.map((x) => detalleConteo(x.id, d, u)))
  })

  r.post('/conteos/lote/:sucursal/:codigo/reabrir', (q, res) => {
    const suc = q.params.sucursal, u = esSucursal(suc) && ubicaciones(suc), l = u && u.porCodigo.get(String(q.params.codigo).toUpperCase())
    if (!l) return err(res, 404, 'Ubicación desconocida')
    if (cierre(suc)) return err(res, 409, 'El levantamiento ya se cerró; no se reabren lotes')
    if (!levantado(suc, l.codigo)) return err(res, 409, `${l.nombre} todavía no se levanta; se puede contar sin reabrir`)
    db.prepare("INSERT INTO lote_reabierto (sucursal, ubicacion, por) VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET por = excluded.por, en = datetime('now', 'localtime')").run(suc, l.codigo, String(q.body?.por || 'Jefe de almacén').slice(0, 60))
    res.json({ ok: true, mensaje: `${l.nombre} se puede volver a contar una vez` })
  })

  // Avance del levantamiento y cuadre contra el ERP (almacén virtual contra lo que dice el sistema)
  r.get('/levantamiento/:sucursal', (q, res) => {
    const suc = q.params.sucursal
    if (!esSucursal(suc)) return err(res, 404, 'Sucursal desconocida')
    const d = datosDe(suc), u = ubicaciones(suc)
    if (!u.plano) return res.json({ total: 0, levantados: 0, pendientes: [], reabiertos: [], piezas: 0, piezasErp: 0, comparativo: [], completo: false })
    const lotes = lugaresGuarda(u.plano, suc).filter((x) => x.codigo !== u.esp.dan.codigo)
    const hechos = new Set(db.prepare("SELECT DISTINCT ubicacion FROM conteo WHERE sucursal = ? AND tipo = 'arranque'").all(suc).map((x) => x.ubicacion))
    if (q.query.resumen) return res.json({ total: lotes.length, levantados: lotes.filter((x) => hechos.has(x.codigo)).length, cerrado: !!cierre(suc) }) // ligero, para el Inicio de la Zebra
    const reab = db.prepare('SELECT ubicacion FROM lote_reabierto WHERE sucursal = ?').all(suc).map((x) => x.ubicacion)
    const wms = Object.fromEntries(db.prepare('SELECT clave, SUM(cantidad) n FROM existencia WHERE sucursal = ? GROUP BY clave').all(suc).map((x) => [x.clave, x.n]))
    const erp = Object.fromEntries((d?.existencias || []).map((e) => [e.clave, e.erp]))
    const comparativo = [...new Set([...Object.keys(wms), ...Object.keys(erp)])]
      .map((c) => ({ clave: c, desc: d?.articulos[c]?.desc || c, medida: d?.articulos[c]?.medida || '', erp: erp[c] || 0, wms: wms[c] || 0, diferencia: (wms[c] || 0) - (erp[c] || 0) }))
      .filter((x) => x.diferencia).sort((a, b) => Math.abs(b.diferencia) - Math.abs(a.diferencia)).slice(0, 300)
    res.json({ total: lotes.length, levantados: lotes.filter((x) => hechos.has(x.codigo)).length,
      pendientes: lotes.filter((x) => !hechos.has(x.codigo)).map(({ codigo, nombre, zona }) => ({ codigo, nombre, zona })), reabiertos: reab,
      piezas: Object.values(wms).reduce((t, n) => t + n, 0), piezasErp: Object.values(erp).reduce((t, n) => t + n, 0),
      comparativo, completo: lotes.length > 0 && lotes.every((x) => hechos.has(x.codigo)), cerrado: cierre(suc) })
  })

  // El jefe da por terminado el levantamiento: desde ahí no se cuenta más; lo que no se contó queda vacío en el almacén virtual
  r.post('/levantamiento/:sucursal/cerrar', (q, res) => {
    const suc = q.params.sucursal
    if (!esSucursal(suc)) return err(res, 404, 'Sucursal desconocida')
    const u = ubicaciones(suc), d = datosDe(suc)
    if (!u.plano) return err(res, 409, 'Primero diseña el área de trabajo')
    if (cierre(suc)) return err(res, 409, 'El levantamiento ya estaba cerrado')
    const lotes = lugaresGuarda(u.plano, suc).filter((x) => x.codigo !== u.esp.dan.codigo)
    const hechos = new Set(db.prepare("SELECT DISTINCT ubicacion FROM conteo WHERE sucursal = ? AND tipo = 'arranque'").all(suc).map((x) => x.ubicacion))
    const piezas = db.prepare('SELECT COALESCE(SUM(cantidad), 0) n FROM existencia WHERE sucursal = ?').get(suc).n
    const piezasErp = (d?.existencias || []).reduce((t, e) => t + (e.erp || 0), 0)
    db.transaction(() => {
      db.prepare("INSERT INTO levantamiento_cierre (sucursal, cerrado_en, por, lotes, levantados, piezas, piezas_erp) VALUES (?, datetime('now', 'localtime'), ?, ?, ?, ?, ?)")
        .run(suc, String(q.body?.por || 'Jefe de almacén').slice(0, 60), lotes.length, lotes.filter((x) => hechos.has(x.codigo)).length, piezas, piezasErp)
      db.prepare('DELETE FROM lote_reabierto WHERE sucursal = ?').run(suc)
    })()
    res.json({ ok: true, cerrado: cierre(suc) })
  })

  const resolver = (aprobar) => (q, res) => {
    const c = db.prepare('SELECT * FROM conteo WHERE id = ?').get(Number(q.params.id))
    if (!c) return err(res, 404, 'No existe ese conteo')
    if (c.estado !== 'por aprobar') return err(res, 409, `Ese conteo ya está ${c.estado}`)
    const por = String(q.body?.por || 'Jefe de almacén').slice(0, 60), nota = String(q.body?.nota || '').slice(0, 200) || null
    const u = ubicaciones(c.sucursal), lineas = db.prepare('SELECT * FROM conteo_linea WHERE conteo_id = ?').all(c.id)
    try {
      db.transaction(() => {
        if (aprobar) for (const l of lineas) {
          const dif = l.contado - l.sistema
          if (!dif) continue
          // Se aplica la diferencia sobre lo que hay hoy (pudo moverse algo entre el conteo y la aprobación)
          const n = Math.max(dif, -hay(c.sucursal, c.ubicacion, l.clave))
          if (!n) continue
          const qx = { u: { sucursal: c.sucursal, id: c.usuario_id }, get: () => `plataforma (${por})` }
          registrar(qx, { uuid: crypto.randomUUID(), tipo: 'AJUSTE', clave: l.clave, cantidad: n, destino: c.ubicacion, motivo: `Conteo ${c.id} aprobado por ${por}` }, u.porCodigo)
        }
        db.prepare("UPDATE conteo SET estado = ?, resuelto_por = ?, resuelto_en = datetime('now', 'localtime'), nota = ? WHERE id = ?").run(aprobar ? 'aprobado' : 'rechazado', por, nota, c.id)
      })()
    } catch (e) {
      if (e instanceof Rechazo) return err(res, 409, e.message)
      throw e
    }
    res.json(detalleConteo(c.id, datosDe(c.sucursal), u))
  }
  r.post('/conteos/:id/aprobar', resolver(true))
  r.post('/conteos/:id/rechazar', resolver(false))

  // ---- Embarcar: escanear cada llanta al subirla al camión ----
  const embarcadoPorClave = (suc, folio) => Object.fromEntries(db.prepare("SELECT clave, SUM(cantidad) n FROM movimiento WHERE sucursal = ? AND doc = 'SALIDA' AND folio = ? AND tipo = 'EMBARCAR' GROUP BY clave").all(suc, folio).map((x) => [x.clave, x.n]))
  const docEmb = (suc, folio) => db.prepare("SELECT embarcado_en, motivo_embarque FROM documento WHERE sucursal = ? AND tipo = 'SALIDA' AND folio = ?").get(suc, folio) || {}
  function lineasEmbarque(q, doc) {
    const suc = q.u.sucursal, s = hechoPorClave(suc, 'SALIDA', doc.folio), e = embarcadoPorClave(suc, doc.folio)
    return Object.keys(s).filter((c) => s[c] > 0 || e[c] > 0).map((c) => ({ ...art(q.d.articulos[c] || { clave: c, desc: c }), surtido: s[c] || 0, embarcado: e[c] || 0 }))
  }
  const resumenEmb = (q, doc) => {
    const ls = lineasEmbarque(q, doc), x = docEmb(q.u.sucursal, doc.folio)
    return { folio: doc.folio, lugar: lugar(doc.origen), surtidas: ls.reduce((t, l) => t + l.surtido, 0), embarcadas: ls.reduce((t, l) => t + l.embarcado, 0),
      surtidoTerminado: terminado(q.u.sucursal, 'SALIDA', doc.folio), embarcado: x.embarcado_en || null, lineas: ls }
  }

  r.get('/embarque', conSesion, (q, res) => {
    const folios = db.prepare("SELECT DISTINCT folio FROM movimiento WHERE sucursal = ? AND doc = 'SALIDA' AND tipo = 'SURTIR'").all(q.u.sucursal).map((x) => x.folio)
    const lista = folios.map((f) => q.d.salidas.find((d) => d.folio === f)).filter(Boolean).map((d) => resumenEmb(q, d))
      .filter((x) => x.surtidas > 0 && (!x.embarcado || Date.now() - new Date(x.embarcado.replace(' ', 'T')).getTime() < 2 * 864e5))
      .sort((a, b) => !!a.embarcado - !!b.embarcado)
    res.json(lista.map(({ lineas, ...x }) => x)) // eslint-disable-line no-unused-vars
  })

  r.get('/embarque/:folio', conSesion, (q, res) => {
    const doc = q.d.salidas.find((d) => d.folio === q.params.folio)
    if (!doc) return err(res, 404, `No encuentro la salida ${q.params.folio}`)
    res.json(resumenEmb(q, doc))
  })

  r.post('/embarque/escaneo', conSesion, (q, res) => {
    const b = q.body || {}, suc = q.u.sucursal, u = ubicaciones(suc)
    if (!uuidValido(b.uuid)) return err(res, 400, 'Falta el identificador del escaneo')
    const doc = q.d.salidas.find((d) => d.folio === b.folio)
    if (!doc) return err(res, 404, `No encuentro la salida ${b.folio}`)
    const dup = yaRegistrado(b.uuid)
    if (!dup && docEmb(suc, doc.folio).embarcado_en) return err(res, 409, `${doc.folio} ya se embarcó`)
    const c = resolverCodigo(q.d, b.codigo)
    if (!c.length) return res.json({ resultado: 'no_reconocido', mensaje: `Código no reconocido: ${b.codigo}`, codigo: b.codigo })
    const s = hechoPorClave(suc, 'SALIDA', doc.folio), a = c.find((x) => s[x.clave] > 0) || c[0]
    const linea = () => ({ surtido: hechoPorClave(suc, 'SALIDA', doc.folio)[a.clave] || 0, embarcado: embarcadoPorClave(suc, doc.folio)[a.clave] || 0 })
    if (!dup) {
      const l = linea()
      if (!l.surtido) return res.json({ resultado: 'error', mensaje: 'Esta llanta no se surtió para este traspaso; no la subas', articulo: art(a), linea: l })
      if (l.embarcado >= l.surtido) return res.json({ resultado: 'error', mensaje: `Ya se subieron las ${l.surtido}; esta sobra`, articulo: art(a), linea: l })
      try {
        registrar(q, { uuid: b.uuid, tipo: 'EMBARCAR', clave: a.clave, cantidad: 1, origen: u.esp.emb?.codigo, folio: doc.folio, doc: 'SALIDA' }, u.porCodigo)
      } catch (e) {
        if (e instanceof Rechazo) return res.json({ resultado: 'error', mensaje: 'No está en Embarque: surte primero esta llanta', articulo: art(a), linea: l })
        throw e
      }
    }
    const l = linea()
    res.json({ resultado: 'ok', duplicado: dup, mensaje: `${l.embarcado} de ${l.surtido} arriba`, articulo: art(a), linea: l })
  })

  r.post('/embarque/quitar', conSesion, (q, res) => {
    const b = q.body || {}, suc = q.u.sucursal, u = ubicaciones(suc)
    if (!uuidValido(b.uuid)) return err(res, 400, 'Falta el identificador del escaneo')
    if (yaRegistrado(b.uuid)) return res.json({ ok: true, duplicado: true })
    const doc = q.d.salidas.find((d) => d.folio === b.folio)
    if (!doc) return err(res, 404, `No encuentro la salida ${b.folio}`)
    if (docEmb(suc, doc.folio).embarcado_en) return err(res, 409, `${doc.folio} ya se embarcó`)
    if (!(embarcadoPorClave(suc, doc.folio)[b.clave] > 0)) return err(res, 409, 'No hay piezas que bajar de esa partida')
    registrar(q, { uuid: b.uuid, tipo: 'EMBARCAR', clave: b.clave, cantidad: -1, origen: u.esp.emb?.codigo, folio: doc.folio, doc: 'SALIDA' }, u.porCodigo)
    res.json({ ok: true })
  })

  r.post('/embarque/:folio/cerrar', conSesion, (q, res) => {
    const suc = q.u.sucursal, doc = q.d.salidas.find((d) => d.folio === q.params.folio)
    if (!doc) return err(res, 404, `No encuentro la salida ${q.params.folio}`)
    if (!terminado(suc, 'SALIDA', doc.folio)) return err(res, 409, 'Termina primero el surtido de este traspaso')
    const x = resumenEmb(q, doc), faltan = x.lineas.filter((l) => l.embarcado < l.surtido), motivo = String(q.body?.motivo || '').trim().slice(0, 120)
    if (!x.embarcado && faltan.length && !motivo) return res.status(400).json({ error: `Faltan ${faltan.reduce((t, l) => t + l.surtido - l.embarcado, 0)} piezas por subir: indica por qué`, faltan })
    db.prepare("UPDATE documento SET embarcado_en = COALESCE(embarcado_en, datetime('now', 'localtime')), embarcado_por = COALESCE(embarcado_por, ?), motivo_embarque = COALESCE(motivo_embarque, ?) WHERE sucursal = ? AND tipo = 'SALIDA' AND folio = ?")
      .run(q.u.id, motivo || null, suc, doc.folio)
    res.json({ ok: true, ...resumenEmb(q, doc), faltan })
  })

  // ---- GPS de las unidades (preparado para cuando haya equipos) ----
  // El equipo o la app del chofer manda su posición con la clave de GPS (variable WMS_GPS_CLAVE del servidor).
  r.post('/gps', (q, res) => {
    const clave = process.env.WMS_GPS_CLAVE
    if (!clave) return err(res, 503, 'El GPS todavía no está configurado en el servidor (falta WMS_GPS_CLAVE)')
    const dada = String(q.get('x-clave-gps') || ''), ok = dada.length === clave.length && crypto.timingSafeEqual(Buffer.from(dada), Buffer.from(clave))
    if (!ok) return err(res, 401, 'Clave de GPS incorrecta')
    const lista = Array.isArray(q.body) ? q.body : [q.body || {}] // acepta una posición o varias juntas (equipo que estuvo sin señal)
    const ins = db.prepare('INSERT INTO gps_posicion (unidad, sucursal, folio, lat, lng, velocidad, rumbo, ts) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    let n = 0
    for (const p of lista.slice(0, 500)) {
      const lat = Number(p.lat), lng = Number(p.lng)
      if (!p.unidad || !(lat >= -90 && lat <= 90) || !(lng >= -180 && lng <= 180)) continue
      ins.run(String(p.unidad).slice(0, 40), p.sucursal ? String(p.sucursal).slice(0, 6) : null, p.folio ? String(p.folio).slice(0, 20) : null, lat, lng,
        p.velocidad == null ? null : Number(p.velocidad), p.rumbo == null ? null : Number(p.rumbo), String(p.ts || new Date().toISOString()).slice(0, 30))
      n++
    }
    res.json({ ok: true, guardadas: n })
  })

  r.get('/gps/:sucursal/:folio', (q, res) => {
    const propias = db.prepare('SELECT lat, lng, velocidad, rumbo, ts, unidad FROM gps_posicion WHERE sucursal = ? AND folio = ? ORDER BY ts LIMIT 2000').all(q.params.sucursal, q.params.folio)
    if (propias.length) return res.json(propias)
    // Si no, la unidad que lo lleva según la factura de traslado, con su GPS de AVITEC
    const d = datosDe(q.params.sucursal), doc = d && [...d.salidas, ...d.entradas].find((x) => x.folio === q.params.folio && x.viaje)
    res.json(doc ? recorridoDelViaje(doc.viaje) : [])
  })

  // ---- Historial: quién movió qué, cuándo y de dónde a dónde ----
  r.get('/historial/:sucursal', (q, res) => {
    const suc = q.params.sucursal
    if (!esSucursal(suc)) return err(res, 404, 'Sucursal desconocida')
    const d = datosDe(suc), u = ubicaciones(suc), clave = q.query.clave ? String(q.query.clave) : null, ub = q.query.ubicacion ? String(q.query.ubicacion).toUpperCase() : null
    const lim = Math.min(Number(q.query.limite) || 50, 300)
    const filas = db.prepare(`SELECT m.*, us.nombre usuario FROM movimiento m JOIN usuario us ON us.id = m.usuario_id WHERE m.sucursal = ?
        ${clave ? 'AND m.clave = ?' : ''} ${ub ? 'AND (m.origen = ? OR m.destino = ?)' : ''} ORDER BY m.creado DESC, m.rowid DESC LIMIT ?`)
      .all(...[suc, clave, ub, ub].filter((x) => x !== null), lim)
    res.json(filas.map((m) => ({
      creado: m.creado, tipo: m.tipo, texto: m.cantidad < 0 ? (m.tipo === 'AJUSTE' ? 'Ajuste por conteo' : `Quitó (${TEXTO[m.tipo].toLowerCase()})`) : TEXTO[m.tipo],
      clave: m.clave, desc: d?.articulos[m.clave]?.desc || m.clave, medida: d?.articulos[m.clave]?.medida || '', cantidad: m.cantidad,
      origen: m.origen, origenNombre: nombreDe(u, m.origen), destino: m.destino, destinoNombre: nombreDe(u, m.destino), folio: m.folio, motivo: m.motivo, usuario: m.usuario,
    })))
  })

  // ---- Supervisión: lo que pasa hoy en el piso ----
  r.get('/supervision/:sucursal', (q, res) => {
    const suc = q.params.sucursal
    if (!esSucursal(suc)) return err(res, 404, 'Sucursal desconocida')
    const d = datosDe(suc), u = ubicaciones(suc), hoy = "date(m.creado) = date('now', 'localtime')"
    const sumaTipo = (t) => `COALESCE(SUM(CASE WHEN m.tipo = '${t}' THEN m.cantidad END), 0)`
    const operadores = db.prepare(`SELECT us.nombre, COUNT(*) escaneos, ${sumaTipo('RECIBIR')} recibidas, ${sumaTipo('ACOMODAR')} acomodadas, ${sumaTipo('SURTIR')} surtidas,
        ${sumaTipo('EMBARCAR')} embarcadas, ${sumaTipo('DANADA')} danadas, MAX(m.creado) ultimo
      FROM movimiento m JOIN usuario us ON us.id = m.usuario_id WHERE m.sucursal = ? AND ${hoy} GROUP BY us.id ORDER BY escaneos DESC`).all(suc)
    const contados = Object.fromEntries(db.prepare("SELECT us.nombre, COUNT(*) n FROM conteo c JOIN usuario us ON us.id = c.usuario_id WHERE c.sucursal = ? AND date(c.creado) = date('now', 'localtime') GROUP BY us.id").all(suc).map((x) => [x.nombre, x.n]))
    for (const o of operadores) o.conteos = contados[o.nombre] || 0
    const enCurso = db.prepare(`SELECT m.doc, m.folio, MAX(m.creado) ultimo FROM movimiento m WHERE m.sucursal = ? AND m.folio IS NOT NULL AND m.tipo IN ('RECIBIR', 'SURTIR') AND ${hoy}
        AND NOT EXISTS (SELECT 1 FROM documento x WHERE x.sucursal = m.sucursal AND x.tipo = m.doc AND x.folio = m.folio AND x.terminado_en IS NOT NULL) GROUP BY m.doc, m.folio ORDER BY ultimo DESC`).all(suc)
      .map((x) => {
        const doc = d?.[x.doc === 'ENTRADA' ? 'entradas' : 'salidas'].find((y) => y.folio === x.folio)
        return { ...x, lugar: doc ? lugar(doc.origen) : '', esperado: doc ? doc.lineas.reduce((t, l) => t + l.virtual, 0) : 0, hecho: Object.values(hechoPorClave(suc, x.doc, x.folio)).reduce((t, n) => t + n, 0) }
      })
      .filter((x) => x.hecho > 0) // si se quitó todo lo escaneado, ya no está en curso
    const c30 = db.prepare("SELECT COUNT(*) total, SUM(estado = 'cuadra') cuadran, SUM(estado = 'por aprobar') porAprobar FROM conteo WHERE sucursal = ? AND tipo = 'reconteo' AND creado >= datetime('now', 'localtime', '-30 days') AND estado != 'rechazado'").get(suc)
    const zm = u.esp.rec ? db.prepare('SELECT COALESCE(SUM(cantidad), 0) n FROM existencia WHERE sucursal = ? AND ubicacion = ?').get(suc, u.esp.rec.codigo).n : 0
    res.json({
      hoy: { escaneos: operadores.reduce((t, o) => t + o.escaneos, 0), recibidas: operadores.reduce((t, o) => t + o.recibidas, 0), acomodadas: operadores.reduce((t, o) => t + o.acomodadas, 0),
        surtidas: operadores.reduce((t, o) => t + o.surtidas, 0), embarcadas: operadores.reduce((t, o) => t + o.embarcadas, 0) },
      operadores, enCurso, zonaMuerta: zm,
      conteos: { total30: c30.total || 0, cuadran30: c30.cuadran || 0, porAprobar: db.prepare("SELECT COUNT(*) n FROM conteo WHERE sucursal = ? AND estado = 'por aprobar'").get(suc).n },
      exactitud: c30.total ? Math.round((c30.cuadran / c30.total) * 100) : null,
    })
  })
}

function detalleConteo(id, d, u) {
  const c = db.prepare('SELECT c.*, us.nombre usuario FROM conteo c JOIN usuario us ON us.id = c.usuario_id WHERE c.id = ?').get(id)
  const lineas = db.prepare('SELECT clave, sistema, contado FROM conteo_linea WHERE conteo_id = ? ORDER BY clave').all(id)
    .map((l) => ({ ...l, diferencia: l.contado - l.sistema, desc: d?.articulos[l.clave]?.desc || l.clave, medida: d?.articulos[l.clave]?.medida || '', erp: d?.existencias.find((e) => e.clave === l.clave)?.erp ?? null }))
  return { id: c.id, tipo: c.tipo, ubicacion: c.ubicacion, nombre: u.porCodigo.get(c.ubicacion)?.nombre || c.ubicacion, estado: c.estado, usuario: c.usuario, creado: c.creado,
    resueltoPor: c.resuelto_por, resueltoEn: c.resuelto_en, nota: c.nota, lineas }
}
