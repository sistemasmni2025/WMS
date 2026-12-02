# 09 · App Zebra y servidor de captura (wms-api)

Primera versión, 2026-11-25. Corre en la PC de Sistemas; después se muda a Multi2 sin cambiar la app (solo la dirección).

## Piezas

| Pieza | Dónde | Qué hace |
|---|---|---|
| App Zebra | `Escaner/` (Flutter, Android) | Entrada (recibir y acomodar en ubicación), Salida y Consultar. Lee el gatillo por DataWedge. |
| wms-api | `WMS/server/` (Node 20 + Express 5 + SQLite) | Guarda lo escaneado: movimientos, existencia por ubicación, documentos terminados, usuarios, plano. |
| Plataforma | `WMS/web/` | Lee de wms-api lo físico (piezas recibidas, surtidas y dónde está cada llanta) y guarda ahí el plano. |
| Datos del ERP | `WMS/web/public/reales/*.json` | Documentos, artículos y existencia; se renuevan cada 30 min (tarea programada). wms-api los lee de ahí; nunca escribe en el ERP. |

Puerto: 4200. La plataforma llega por el proxy de Vite (`/wms/api`); la Zebra directo a `http://<IP de la PC>:4200/wms/api`.

## Reglas

- Cada escaneo es un **movimiento** con `uuid` generado en la Zebra. Si llega dos veces (reintento por mala señal) el segundo se ignora y responde `duplicado: true`.
- Existencia por ubicación = suma de movimientos; se actualiza en la misma transacción.
- Reglas de operación (zona muerta, acomodo por tandas, surtido a embarque, sobrantes, faltantes y dañadas): **docs/10-reglas-cotejo.md**.
- El ERP no guarda código de barras: si la etiqueta de la llanta no trae el MSPN, el operador lo vincula una vez a su artículo y desde ahí se reconoce.
- Sin señal, la Zebra guarda los escaneos en cola (en el equipo) y los manda solos al volver la conexión.
- Errores siempre en español en `{ "error": "..." }`, listos para mostrarse al operador.

## Contrato

Todas las rutas bajo `/wms/api`. Las marcadas con 🔒 piden `Authorization: Bearer <token>`.

```
GET  /sucursales                         → [{ clave, nombre }]
POST /auth/login   { sucursal, usuario, pin }
                                         → { token, usuario: { usuario, nombre, sucursal, sucursalNombre } } | 401
🔒 GET  /documentos?tipo=entrada|salida  → [{ folio, tipo, lugar, factura, crossdock, estado, pendiente, fecha, facturado,
                                             terminado, piezas, hechas, partidas, difs, rines: [[rin, piezas]] }]
                                           todos, en el mismo orden y con las mismas reglas que Movimientos en la plataforma
🔒 GET  /documentos/:folio               → { folio, tipo, lugar, estado, fecha, terminado,
                                             lineas: [{ clave, desc, mspn, medida, marca, esperado, hecho }] }
🔒 GET  /articulos/buscar?q=             → [{ clave, desc, mspn, medida, marca, existencia, acomodadas,
                                             ubicaciones: [{ codigo, nombre, cantidad }], red: { SUC: piezas } }]  (máx. 20)
                                           q = clave, MSPN, código escaneado o medida (205/55R16, 2055516)
🔒 POST /articulos/:clave/codigos { codigo } → { ok }   vincula un código de barras que no se reconoció
🔒 GET  /ubicaciones                     → [{ codigo, nombre, zona, tipo }]   (del plano de la sucursal)
🔒 GET  /ubicaciones/:codigo             → { codigo, nombre, contenido: [{ clave, desc, medida, cantidad }] } | 404
🔒 GET  /cotejo/:tipo/:folio             → { …resumen, zonaMuerta, embarque, danadas: {codigo, nombre},
                                             lineas: [{ clave, desc, medida, marca, mspn, rin, esperado, hecho, danadas, fueraDoc,
                                                        destino?: {codigo, nombre, motivo} (entrada), tomarDe?: [{codigo, nombre, cantidad}] (salida) }] }
🔒 POST /cotejo/escaneo { uuid, tipo, folio, codigo, cantidad?, ubicacion? (salida: lote de donde toma), forzar? }
                                         → { resultado: ok|sobra|fuera|error|no_reconocido, mensaje, articulo, linea: {esperado, hecho, danadas},
                                             destino?, sinLugar? (entrada), origen?, sinUbicacion? (salida), duplicado }
                                           "fuera" no registra nada: la Zebra pregunta y reenvía con forzar=true
🔒 POST /cotejo/quitar  { uuid, tipo, folio, clave }                     → { ok, linea }
🔒 POST /cotejo/danada  { uuid, tipo, folio, clave, motivo, cantidad? }  → { ok, mensaje, linea }
                                           motivo: Ponchada o cortada · Golpe o deformación · Rin o talón dañado · Mojada o sucia · Otro
🔒 POST /cotejo/:tipo/:folio/terminar { motivo? } → { ok, resultado: completo|con diferencias, resumen: { cuadran, faltan, sobran, danadas } }
                                           400 { error, faltan } si faltan piezas y no hay motivo
🔒 GET  /acomodo                         → { zonaMuerta, enZonaMuerta, tareas: [{ clave, desc, medida, destino, nombre, motivo, cantidad }], sinLugar }
🔒 POST /acomodo { uuid, clave, cantidad, destino }                      → { ok, mensaje } | 409 con la razón
🔒 GET  /articulos/codigo/:codigo         → { articulo, otros } | 404   código escaneado a artículo (vinculados, clave, MSPN)
🔒 GET  /conteo/:codigo                  → { codigo, nombre, tipo, levantado: {creado, usuario}|null, reabierto, modo: arranque|reconteo|cerrado, ultimoConteo }
                                           SIN lo que dice el sistema (conteo ciego). modo cerrado = ya levantado: la Zebra no deja contar
🔒 POST /conteo { uuid, ubicacion, lineas: [{ clave, contado }] }
                                         → { id, tipo: arranque|reconteo, estado: aprobado (levantamiento)|cuadra|por aprobar, lineas: [{ clave, desc, medida, sistema, contado, diferencia }] }
                                           409 si el lote ya se levantó y no está reabierto
🔒 GET  /embarque                        → [{ folio, lugar, surtidas, embarcadas, surtidoTerminado, embarcado }]
🔒 GET  /embarque/:folio                 → { …lo anterior, lineas: [{ clave, desc, medida, surtido, embarcado }] }
🔒 POST /embarque/escaneo { uuid, folio, codigo } → { resultado: ok|error|no_reconocido, mensaje, articulo, linea: { surtido, embarcado } }
🔒 POST /embarque/quitar  { uuid, folio, clave }  → { ok }
🔒 POST /embarque/:folio/cerrar { motivo? }       → { ok, …resumen, faltan } | 400 { error, faltan } | 409 si el surtido no está terminado
   GET  /conteos/:sucursal?estado=       → conteos con sus líneas (plataforma)
   POST /conteos/:id/aprobar { por, nota? } | /conteos/:id/rechazar → el jefe resuelve; aprobar ajusta la existencia (AJUSTE)
   POST /conteos/lote/:sucursal/:codigo/reabrir { por } → el jefe permite recontar un lote ya levantado (una vez)
   GET  /levantamiento/:sucursal          → { total, levantados, pendientes, reabiertos, piezas, piezasErp, comparativo: [{ clave, desc, medida, erp, wms, diferencia }], completo }
   GET  /historial/:sucursal?clave=&ubicacion=&limite= → [{ creado, tipo, texto, clave, desc, cantidad, origenNombre, destinoNombre, folio, motivo, usuario }]
   POST /gps  (encabezado X-Clave-GPS = WMS_GPS_CLAVE del servidor) { unidad, sucursal, folio, lat, lng, velocidad?, rumbo?, ts? } o una lista
                                         → { ok, guardadas }   preparado para el GPS de las unidades (aún no hay equipos)
   GET  /gps/:sucursal/:folio             → [{ lat, lng, velocidad, rumbo, ts, unidad }]   el mapa del traspaso dibuja el camión y su rastro
   GET  /supervision/:sucursal           → { hoy, operadores, enCurso, zonaMuerta, conteos, exactitud }
   GET  /estado/:sucursal                → para la plataforma: { existencia: [{ ubicacion, clave, cantidad }],
                                             documentos: { entradas: { folio: { hecho: { clave: n }, terminado, por } }, salidas: {…} } }
   GET  /layout/:sucursal | PUT /layout/:sucursal { plano }   → plano del Área de trabajo (con historial)
```

## Usuarios

Alta desde la PC: `node server/usuarios.js alta <SUC> <usuario> <PIN de 4 dígitos> "<Nombre>"`; `lista` y `baja` también. El PIN se guarda con hash (scrypt). Cinco PIN equivocados bloquean ese usuario 5 minutos.

## Pendiente para la siguiente versión

- Validar que la ubicación acepte la medida (hoy el operador decide; la plataforma sugiere dónde acomodar).
- Arranque automático del servidor y regla de firewall (los instala Sistemas con permisos de administrador).
- Etiquetas de ubicación impresas en ZPL desde la plataforma.
- Pantalla de historial del plano con "Regresar a este momento" (la tabla ya guarda cada versión).
- Conteos cíclicos.
- Mudar a Multi2 con MySQL `wms`.
