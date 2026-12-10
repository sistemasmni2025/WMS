// Intercambio con el ERP por web service SOAP: WSDL, envío individual y múltiple (varios pedidos en un cotejo),
// acuses, Zebra, resultado enviado al web service del ERP, respaldo (consultar/confirmar) y cancelación.  npm test
process.env.WMS_DB = ':memory:'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import http from 'node:http'

const { db } = await import('./db.js')
const { hashPin } = await import('./pin.js')
const { crearApp } = await import('./app.js')
const { datosDe } = await import('./datos.js')
const { leerXml, avisarResultados } = await import('./erp.js')

db.prepare('INSERT INTO usuario (sucursal, usuario, nombre, pin) VALUES (?, ?, ?, ?)').run('BCE', 'zebra1', 'Operador', hashPin('1111'))
const srv = crearApp().listen(0)
const base = `http://127.0.0.1:${srv.address().port}/wms/api`
const CLAVE = 'clave-de-prueba-erp'

// Llama una operación del web service y regresa el elemento <OpResponse>
const ws = async (op, interior, clave = CLAVE) => {
  const cuerpo = `<?xml version="1.0" encoding="utf-8"?><soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><${op} xmlns="WMS"><Clave>${clave}</Clave>${interior}</${op}></soap:Body></soap:Envelope>`
  const r = await fetch(`${base}/erp/ws`, { method: 'POST', headers: { 'Content-Type': 'text/xml; charset=utf-8', SOAPAction: `"WMSaction/${op}"` }, body: cuerpo })
  const x = leerXml(await r.text()), body = x.hijos[0].hijos[0]
  return { s: r.status, resp: body.hijos[0] }
}
const h = (n, nombre) => n.hijos.find((x) => x.nombre === nombre)
const txt = (n, nombre) => h(n, nombre)?.texto
const lista = (resp, nombre) => h(resp, nombre).hijos
const estados = (resp) => lista(resp, 'Acuses').map((a) => txt(a, 'Estado'))

const renglon = (num, clave, cant, extra = '') => `<Renglon><NumRenglon>${num}</NumRenglon><TipoProducto>LLANTA</TipoProducto><Clave>${clave}</Clave><Descripcion>Llanta ${clave}</Descripcion><Cantidad>${cant}</Cantidad>${extra}</Renglon>`
const documento = (folio, renglones, contraparte = '') => `<Documento><Folio>${folio}</Folio><Contraparte>${contraparte}</Contraparte><Renglones>${renglones}</Renglones></Documento>`
const movimiento = (id, docs, tipo = 'CHECKIN') => `<Movimiento><IdConsecutivo>${id}</IdConsecutivo><Sucursal>SMN18</Sucursal><Tipo>${tipo}</Tipo><FechaProgramada>0000-00-00T00:00:00</FechaProgramada><Usuario>COMPRAS01</Usuario><Documentos>${docs}</Documentos></Movimiento>`
const movs = (...m) => `<Movimientos>${m.join('')}</Movimientos>`
const ids = (...i) => `<Ids>${i.map((x) => `<Id><IdConsecutivo>${x}</IdConsecutivo></Id>`).join('')}</Ids>`

let token
const api = async (m, p, body) => {
  const r = await fetch(base + p, { method: m, headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) }, body: body && JSON.stringify(body) })
  return { s: r.status, j: await r.json() }
}
const escanear = (tipo, folio, codigo, cantidad) => api('POST', '/cotejo/escaneo', { uuid: crypto.randomUUID(), tipo, folio, codigo, cantidad, forzar: true })

// Web service del ERP de mentira (lo que hará WmsRecibirResultados en GeneXus)
let recibido = null, contestar = () => ''
const erp = http.createServer((q, res) => {
  let b = ''
  q.on('data', (c) => (b += c)).on('end', () => {
    recibido = { cuerpo: b, accion: q.headers.soapaction }
    const out = contestar(b)
    res.writeHead(out.code || 200, { 'Content-Type': 'text/xml' }).end(out.xml)
  })
}).listen(0)
const respuestaErp = (acuses) => ({ xml: `<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><WmsRecibirResultados.ExecuteResponse xmlns="MiKB"><Respuesta>${
  `<WmsAcuses xmlns="MiKB">${acuses.map(([id, e, m = '']) => `<Acuse><IdConsecutivo>${id}</IdConsecutivo><Estado>${e}</Estado><Mensaje>${m}</Mensaje></Acuse>`).join('')}</WmsAcuses>`.replace(/</g, '&lt;').replace(/>/g, '&gt;')
}</Respuesta></WmsRecibirResultados.ExecuteResponse></soap:Body></soap:Envelope>` })

test('lector de XML: entidades, CDATA, prefijos y vacíos', () => {
  const r = leerXml('<?xml version="1.0"?><!-- x --><a:Raiz xmlns:a="K"><a:B>Llantas &amp; c&#225;maras</a:B><C><![CDATA[<sin>]]></C><D/></a:Raiz>')
  const raiz = r.hijos[0]
  assert.equal(raiz.hijos[0].texto, 'Llantas & cámaras')
  assert.equal(raiz.hijos[1].texto, '<sin>')
  assert.equal(raiz.hijos[2].hijos.length, 0)
  assert.throws(() => leerXml('<A><B></A>'))
})

test('web service: individual y múltiple, de punta a punta', async (t) => {
  t.after(() => { srv.close(); erp.close() })
  const d = datosDe('BCE'), conArt = (x) => x.lineas.some((l) => l.virtual >= 3 && d.articulos[l.clave])
  const [ent, ent2] = d.entradas.filter(conArt)
  const a = ent.lineas.find((l) => l.virtual >= 3 && d.articulos[l.clave]).clave, esp = ent.lineas.filter((l) => l.clave === a).reduce((s, l) => s + l.virtual, 0)
  const b = ent2.lineas.find((l) => l.virtual >= 3 && d.articulos[l.clave]).clave

  // WSDL para importarlo en GeneXus
  const w = await (await fetch(`${base}/erp/ws?wsdl`)).text()
  for (const op of ['EnviarMovimientos', 'ConsultarResultados', 'ConfirmarResultados', 'CancelarMovimientos']) assert.match(w, new RegExp(`operation name="${op}"`))
  assert.match(w, new RegExp(`location="${base}/erp/ws"`))
  assert.ok(leerXml(w))

  // Sin clave configurada, clave mala, XML roto, operación que no existe
  delete process.env.WMS_ERP_CLAVE
  assert.match(txt((await ws('EnviarMovimientos', movs())).resp, 'Error'), /no está activado/)
  process.env.WMS_ERP_CLAVE = CLAVE
  assert.equal(txt((await ws('EnviarMovimientos', movs(), 'otra')).resp, 'Error'), 'Clave incorrecta')
  assert.equal((await fetch(`${base}/erp/ws`, { method: 'POST', body: 'no es xml <' })).status, 500)
  assert.equal((await ws('BorrarTodo', '')).s, 500)

  // Como lo manda GeneXus 9 (envío real): prefijos "colns" y cada documento y renglón envuelto dos veces
  const gx9 = `<Movimientoscolns:Movimientos xmlns:Movimientoscolns="WMS"><Movimiento xmlns="WMS"><IdConsecutivo>9001</IdConsecutivo><Sucursal>SMN01</Sucursal><Tipo>CHECKIN</Tipo><FechaProgramada>2026-11-25T00:00:00</FechaProgramada><Usuario>AAGUILA</Usuario><Observaciones/>
    <Documentoscolns:Documentos xmlns:Documentoscolns="WMS"><Documento><Documento xmlns="WMS"><Folio>GX9-1</Folio><Contraparte>INDUSTRIAS MICHELIN SA DE CV</Contraparte>
    <Renglonescolns:Renglones xmlns:Renglonescolns="WMS"><Renglon><Renglon xmlns="WMS"><NumRenglon>1</NumRenglon><TipoProducto>LLANTA</TipoProducto><Clave>MAU-933</Clave><Mspn>37780</Mspn><Descripcion>215/45R18 93W XL PRIMACY 5 FRV RG</Descripcion><Medida>215.00/45R18.00</Medida><Cantidad>8</Cantidad></Renglon></Renglon>
    </Renglonescolns:Renglones></Documento></Documento></Documentoscolns:Documentos></Movimiento></Movimientoscolns:Movimientos>`
  assert.deepEqual(estados((await ws('EnviarMovimientos', gx9)).resp), ['RECIBIDO'])
  assert.deepEqual(db.prepare("SELECT r.clave, r.cantidad, d.folio FROM erp_renglon r JOIN erp_documento d USING (movimiento_id, orden) JOIN erp_movimiento m ON m.id = r.movimiento_id WHERE m.id_consecutivo = 9001").all(), [{ clave: 'MAU-933', cantidad: 8, folio: 'GX9-1' }])
  // El consecutivo es de cada sucursal: el mismo número en otra sucursal es otro movimiento
  const otra = gx9.replace('<Sucursal>SMN01</Sucursal>', '<Sucursal>SMN02</Sucursal>').replace('GX9-1', 'GX9-2')
  const rq = (await ws('EnviarMovimientos', otra)).resp
  assert.deepEqual([estados(rq), txt(lista(rq, 'Acuses')[0], 'Sucursal')], [['RECIBIDO'], 'SMN02'])
  assert.deepEqual(estados((await ws('EnviarMovimientos', otra)).resp), ['DUPLICADO'])
  const conSuc = (...i) => `<Ids>${i.map(([id, s]) => `<Id><IdConsecutivo>${id}</IdConsecutivo>${s ? `<Sucursal>${s}</Sucursal>` : ''}</Id>`).join('')}</Ids>`
  assert.match(txt(lista((await ws('CancelarMovimientos', conSuc([9001]))).resp, 'Acuses')[0], 'Mensaje'), /varias sucursales/)
  assert.deepEqual(estados((await ws('CancelarMovimientos', conSuc([9001, 'SMN02'], [9001, 'CEL'], [9001, 'SMN05']))).resp), ['CANCELADO', 'CANCELADO', 'RECHAZADO'])

  // Individual (pedido que ya existe), múltiple (un pedido que existe + uno nuevo), uno sin documentos
  const r1 = await ws('EnviarMovimientos', movs(
    movimiento(1001, documento(ent.folio, renglon(1, a, esp))),
    movimiento(1002, documento(ent2.folio, renglon(1, b, 3), 'Michelin') + documento('PED-ERP-1', renglon(1, 'NUEVA-1', 4, '<Mspn>NV1</Mspn><Medida>205/55R16</Medida>'), 'Bridgestone')),
    movimiento(1003, '')))
  assert.equal(r1.s, 200)
  assert.equal(r1.resp.nombre, 'EnviarMovimientosResponse')
  assert.deepEqual(estados(r1.resp), ['RECIBIDO', 'RECIBIDO', 'RECHAZADO'])
  assert.equal(txt(lista(r1.resp, 'Acuses')[1], 'Mensaje'), 'En piso se atiende como REC-1002')
  assert.match(txt(lista(r1.resp, 'Acuses')[2], 'Mensaje'), /Documentos/)
  assert.equal(txt(r1.resp, 'Error'), '')
  // Reenviar es seguro; un pedido que ya está en un movimiento abierto no entra en otro
  assert.deepEqual(estados((await ws('EnviarMovimientos', movs(movimiento(1001, documento(ent.folio, renglon(1, a, esp))), movimiento(1004, documento('PED-ERP-1', renglon(1, 'NUEVA-1', 4)))))).resp), ['DUPLICADO', 'RECHAZADO'])

  // La Zebra ve el múltiple como un solo documento y ya no ve sus pedidos sueltos
  token = (await api('POST', '/auth/login', { sucursal: 'BCE', usuario: 'zebra1', pin: '1111' })).j.token
  const folios = (await api('GET', '/documentos?tipo=entrada')).j.map((x) => x.folio)
  assert.ok(folios.includes('REC-1002') && folios.includes(ent.folio))
  assert.ok(!folios.includes(ent2.folio) && !folios.includes('PED-ERP-1'))
  const rec = (await api('GET', '/documentos/REC-1002')).j
  assert.deepEqual(rec.lineas.map((l) => [l.clave, l.esperado]).sort(), [[b, 3], ['NUEVA-1', 4]].sort())

  // En piso
  await api('PUT', '/layout/BCE', { plano: { elementos: [
    { tipo: 'zona', uso: 'recepcion', codigo: 'REC', x: 0, y: 0, w: 10, h: 6, rot: 0 },
    { tipo: 'zona', uso: 'embarque', codigo: 'EMB', x: 12, y: 0, w: 10, h: 6, rot: 0 },
    { tipo: 'zona', uso: 'almacenaje', codigo: 'J', x: 0, y: 10, w: 7, h: 30, rot: 0, pisos: 1, filas: 6, cols: 1, capSeccion: 40, altoPila: 2, guardaMedidas: { tipo: 'cualquiera', valores: [] } },
  ] } })
  // Individual: llega todo, una dañada
  assert.equal((await escanear('entrada', ent.folio, a, esp)).s, 200)
  assert.equal((await api('POST', '/cotejo/danada', { uuid: crypto.randomUUID(), tipo: 'entrada', folio: ent.folio, clave: a, cantidad: 1, motivo: 'Ponchada o cortada' })).s, 200)
  await api('POST', `/cotejo/entrada/${encodeURIComponent(ent.folio)}/terminar`, { motivo: 'Faltó en el camión' }) // el pedido real puede traer más claves que las que mandó el movimiento
  // Múltiple: un solo cotejo para los dos pedidos; falta una NUEVA-1
  assert.equal((await escanear('entrada', 'REC-1002', b, 3)).s, 200)
  assert.equal((await escanear('entrada', 'REC-1002', 'NUEVA-1', 3)).s, 200)
  await api('POST', '/cotejo/entrada/REC-1002/terminar', { motivo: 'Faltó en el camión' })

  // Paso 4: el WMS manda los resultados al web service del ERP. El ERP acepta 1001 y rechaza 1002.
  process.env.WMS_ERP_AVISO_URL = `http://127.0.0.1:${erp.address().port}/kb/awmsrecibirresultados.aspx`
  process.env.WMS_ERP_AVISO_NS = 'MiKB'
  contestar = () => respuestaErp([[1001, 'CONFIRMADO'], [1002, 'RECHAZADO', 'Falta el costo']])
  assert.deepEqual(await avisarResultados(), { enviados: 2, aceptados: 1, falla: '' })
  assert.equal(recibido.accion, '"MiKBaction/AWMSRECIBIRRESULTADOS.Execute"')
  const op = leerXml(recibido.cuerpo).hijos[0].hijos[0].hijos[0]
  assert.equal(op.nombre, 'WmsRecibirResultados.Execute')
  assert.equal(txt(op, 'Clave'), CLAVE)
  const res = leerXml(txt(op, 'Resultados')).hijos[0] // lo que leerá &Resultados.FromXml()
  assert.equal(res.nombre, 'WmsResultados')
  assert.match(res.attrs, /xmlns="MiKB"/)
  const [r1001, r1002] = res.hijos
  const ren1 = lista(lista(r1001, 'Documentos')[0], 'Renglones')[0]
  assert.equal(txt(r1001, 'Estado'), 'CON_DIFERENCIAS')
  assert.equal(txt(r1001, 'Atendio'), 'zebra1')
  assert.deepEqual([txt(ren1, 'CantidadReal'), txt(ren1, 'Danadas'), txt(ren1, 'Diferencia'), txt(ren1, 'Ubicacion')], [String(esp - 1), '1', '0', 'BCE-REC'])
  assert.match(txt(ren1, 'Nota'), /Ponchada/)
  // El múltiple regresa cada pedido con sus renglones
  const [dA, dB] = lista(r1002, 'Documentos')
  assert.deepEqual([txt(dA, 'Folio'), txt(dB, 'Folio')], [ent2.folio, 'PED-ERP-1'])
  assert.equal(txt(lista(dA, 'Renglones')[0], 'Diferencia'), '0')
  const nueva = lista(dB, 'Renglones')[0]
  assert.deepEqual([txt(nueva, 'CantidadReal'), txt(nueva, 'Diferencia'), txt(nueva, 'Nota')], ['3', '-1', 'Faltó en el camión'])
  assert.equal(lista(r1002, 'Sobrantes').length, 0)
  // El rechazado espera su reintento; no se vuelve a mandar enseguida
  assert.match(db.prepare('SELECT ultimo_error e FROM erp_movimiento WHERE id_consecutivo = 1002').get().e, /Falta el costo/)
  assert.deepEqual(await avisarResultados(), { enviados: 0 })

  // Respaldo: el ERP consulta lo que falta y lo confirma
  const pend = lista((await ws('ConsultarResultados', '')).resp, 'Resultados')
  assert.deepEqual(pend.map((x) => txt(x, 'IdConsecutivo')), ['1002'])
  assert.equal(txt(pend[0], 'Sucursal'), 'SMN18')
  assert.deepEqual(estados((await ws('ConfirmarResultados', ids(1002, 9999))).resp), ['CONFIRMADO', 'RECHAZADO'])
  assert.equal(lista((await ws('ConsultarResultados', '')).resp, 'Resultados').length, 0)

  // Cancelar lo que no se ha empezado; la Zebra deja de verlo
  assert.deepEqual(estados((await ws('EnviarMovimientos', movs(movimiento(1005, documento('PED-ERP-2', renglon(1, a, 1)) + documento('PED-ERP-3', renglon(1, b, 1)))))).resp), ['RECIBIDO'])
  assert.ok((await api('GET', '/documentos?tipo=entrada')).j.some((x) => x.folio === 'REC-1005'))
  assert.deepEqual(estados((await ws('CancelarMovimientos', ids(1005, 1001))).resp), ['CANCELADO', 'RECHAZADO'])
  assert.ok(!(await api('GET', '/documentos?tipo=entrada')).j.some((x) => x.folio === 'REC-1005'))

  // Check-out: se surten 2, solo sube 1 al camión y se cierra el embarque. Si el ERP no contesta, se reintenta.
  assert.deepEqual(estados((await ws('EnviarMovimientos', movs(movimiento(2001, documento('TRA-ERP-1', renglon(1, a, 2)), 'CHECKOUT')))).resp), ['RECIBIDO'])
  assert.equal((await escanear('salida', 'TRA-ERP-1', a, 2)).j.resultado, 'ok')
  assert.equal((await api('POST', '/cotejo/salida/TRA-ERP-1/terminar', {})).s, 200)
  assert.equal((await api('POST', '/embarque/escaneo', { uuid: crypto.randomUUID(), folio: 'TRA-ERP-1', codigo: a })).j.resultado, 'ok')
  assert.deepEqual(await avisarResultados(), { enviados: 0 }) // aún no sale el camión
  assert.equal((await api('POST', '/embarque/TRA-ERP-1/cerrar', { motivo: 'No cupo' })).s, 200)
  contestar = () => ({ code: 500, xml: '<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><soap:Fault><faultstring>Base ocupada</faultstring></soap:Fault></soap:Body></soap:Envelope>' })
  assert.deepEqual(await avisarResultados(), { enviados: 1, aceptados: 0, falla: 'Base ocupada' })
  db.prepare("UPDATE erp_movimiento SET siguiente_intento = datetime('now', 'localtime', '-1 minute') WHERE id_consecutivo = 2001").run() // ya pasó la espera
  contestar = () => respuestaErp([[2001, 'CONFIRMADO']])
  assert.equal((await avisarResultados()).aceptados, 1)
  const sal = leerXml(txt(leerXml(recibido.cuerpo).hijos[0].hijos[0].hijos[0], 'Resultados')).hijos[0].hijos[0]
  const rs = lista(lista(sal, 'Documentos')[0], 'Renglones')[0]
  assert.equal(txt(sal, 'Tipo'), 'CHECKOUT')
  assert.deepEqual([txt(rs, 'CantidadReal'), txt(rs, 'Diferencia'), txt(rs, 'Ubicacion')], ['1', '-1', 'BCE-EMB'])
})
