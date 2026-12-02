# 03 · Arquitectura e integración

## 1. Situación actual (lo que ya existe)

| Pieza | Hoy |
|---|---|
| ERP | GeneXus 9 (Java/Tomcat) con **Informix, una base por sucursal** (`almcat`, `almmov`, `almtip`, `almtra`, `almped`, `InvFis`, `ordenentrega`…) |
| Réplica central | **MySQL 8**: `existencias` (`almcat` con `almcbar`, `sucursal`, `sucursalarticulo` con stock y reservas) y `multiventas` (`docto`, `doctodetalle`, SP `sp_ConsultaDoctos`) |
| Lectura Informix | `Inventarios_Nieto` (FastAPI + JDBC) ya consulta las 16 sucursales en paralelo |
| Apps propias | Node 20 + Express 5 + mysql2 · React 19 + Vite + Tailwind v4 + lucide-react · deploy en Multi2 (Apache + pm2) |
| Escaner | Flutter + Zebra DataWedge (Intent) + cámara; **datos mock**, sin backend |
| Política | **Producción ERP = SOLO LECTURA.** Solo se escribe en bases propias |

## 2. Decisión clave: cómo convive el WMS con el ERP

El WMS **no modifica tablas del ERP**. Tiene su propia base `wms` (MySQL 8, mismo servidor de la réplica o uno dedicado), cumpliendo la política vigente.

| Modo | Cómo funciona | Pros | Contras |
|---|---|---|---|
| **A. Capa de ejecución (recomendado para el piloto)** | El WMS lee documentos del ERP (pedidos, traspasos, ventas, órdenes de entrega) y genera tareas (recibir, acomodar, surtir, contar). Guarda **ubicación, DOT, estados y bitácora** en `wms`. El movimiento contable se sigue capturando en GeneXus como hoy. La conciliación diaria detecta diferencias | Cero riesgo para el ERP; no requiere autorización especial; se puede apagar sin dañar nada | Doble captura en algunos pasos (recepción y entrega en GeneXus además del escaneo en el WMS) |
| **B. Con write-back autorizado** | Lo confirmado en el WMS (recepción, entrega, ajuste aprobado, traspaso) se envía al ERP por un canal autorizado: procedimiento GeneXus expuesto como servicio o SP dedicado en Informix, con idempotencia | Una sola captura; el WMS manda | Requiere **autorización explícita**, pruebas fuertes y mantener el canal |

**Propuesta**: arrancar con el modo A en el piloto, medir la doble captura y decidir el modo B antes de escalar a todas las sucursales. La pantalla y la API se diseñan desde hoy para que pasar a B sea solo agregar un "conector de salida".

## 3. Diagrama

```
                ┌──────────────────────────── Multi2 (Apache + pm2) ───────────────────────────┐
 Zebra (Flutter │                                                                              │
 Escaner) ──────┼──► /wms/api  ─► wms-api (Node 20 + Express 5) ──► MySQL `wms` (lectura/escritura)
                │                     │                                                        │
 Celular/Tablet/│                     ├──► MySQL `existencias` / `multiventas` (solo lectura)   │
 PC (PWA React) ┼──► /wms/            │                                                        │
                │                     └──► Inventarios_Nieto API (FastAPI+JDBC) ──► Informix   │
 Impresoras     │                           (solo lectura: almped, almtra, almmov, InvFis)     │
 Zebra ZPL ◄────┼── TCP 9100 desde wms-api                                                     │
                └──────────────────────────────────────────────────────────────────────────────┘
                     (Modo B futuro: wms-api ──► conector ERP autorizado ──► GeneXus/Informix)
```

## 4. Stack (el mismo de la casa, sin inventar)

| Capa | Tecnología | Por qué |
|---|---|---|
| API | Node 20 + Express 5 + mysql2 | Igual que Stock_Nieto, Existencias y Usuarios |
| Web responsiva | React 19 + Vite + Tailwind v4 + lucide-react, instalable como **PWA** | Igual que los demás frontends; funciona en celular, tablet y PC |
| Móvil RF | **Escaner (Flutter)**: se le agrega cliente HTTP y una cola offline (SQLite) | DataWedge por Intent ya funciona; Zebra lo recomienda sobre el wedge de teclado |
| Base propia | MySQL 8, base `wms`, usuario con permisos **solo** en `wms` | Cumple la política de solo lectura del ERP |
| Lectura Informix | Reusar Inventarios_Nieto (agregarle los endpoints que falten) | Ya resuelve JDBC y las 16 sucursales |
| Etiquetas | ZPL por TCP 9100; respaldo PDF | Estándar Zebra |
| Deploy | Multi2: Apache `<Location /wms/>` → pm2 `wms-api` en 127.0.0.1:4200 (puerto por confirmar) | Igual que los demás; **nunca** `pm2 restart all` |
| Diseño | Tema claro con colores Michelin: azul `#27509B` y amarillo `#FCE500`, fondo blanco, Saira | Pedido de Sistemas (2026-11-23); el rojo queda solo para diferencias |

## 5. Modelo de datos `wms` (primer borrador)

| Tabla | Para qué | Campos clave |
|---|---|---|
| `wms_layout` | Diseño vigente del área de trabajo por bodega (se guarda con cada cambio, sin publicar) | id, sucursal_id, ancho_m, largo_m, elementos (JSON: zonas con uso/tapancos/lotes/capacidad/medidas, pasillos, racks, andenes, muros, columnas con x/y/w/h/rot en metros), actualizado_por, actualizado_en |
| `wms_layout_historial` | **Historial de cambios del plano** por sucursal: deshacer y regresar a cualquier momento anterior, con quién y cuándo | id, layout_id, sucursal_id, elementos (JSON, foto completa del plano), ancho_m, largo_m, accion (mover, cambiar medidas, borrar, generar automático…), usuario_id, creado_en. Pantalla: lista de cambios con botón "Regresar a este momento"; retención sugerida 90 días |
| `wms_ubicacion` | Estructura física (se genera al publicar el layout) | id, sucursal_id, layout_version, codigo (`BCE-A-L04` zona-lote, `BCE-A-T1-L04` con tapanco, o `BCE-2-03-2-1` rack-nivel-bahía), tipo (LOTE/RACK), zona, tapanco, lote, pasillo, rack, nivel, bahia, capacidad_pzas, activa |
| `wms_articulo_codigo` | Varios códigos por artículo | almcve, codigo, tipo (MSPN/EAN/UPC/CAI/INTERNO) |
| `wms_articulo_medida` | Búsqueda por medida | almcve, ancho, serie, rin, carga, velocidad, texto_normalizado |
| `wms_lote` | DOT como lote | id, almcve, dot_semana, dot_anio, tin (opcional) |
| `wms_existencia` | Qué hay y dónde | ubicacion_id, almcve, lote_id, estado, cantidad (única por combinación) |
| `wms_movimiento` | Kardex WMS inmutable | **uuid (idempotencia)**, tipo, almcve, lote_id, ubicacion_origen, ubicacion_destino, cantidad, doc_erp_tipo, doc_erp_folio, usuario_id, dispositivo, creado_en |
| `wms_documento` / `wms_documento_linea` | Copia local del documento ERP a trabajar | tipo (PED/TRA/VTA/OE/CONTEO), sucursal, folio, estado; lineas: almcve, cant_esperada, cant_hecha |
| `wms_tarea` | Trabajo dirigido | tipo (RECIBIR/ACOMODAR/SURTIR/CONTAR/MOVER/VERIFICAR), documento_id, prioridad, estado, asignado_a, iniciada, terminada |
| `wms_conteo` / `wms_conteo_linea` | Conteos cíclicos | ubicacion, almcve, lote, teorico, contado, reconteo, motivo, aprobado_por |
| `wms_excepcion` | Faltante, daño, sobrante | tipo, tarea_id, foto_url, motivo, resuelta |
| `wms_usuario`, `wms_rol`, `wms_sesion` | Acceso | Patrón de Stock_Nieto |
| `wms_impresora`, `wms_plantilla_etiqueta` | Etiquetas | sucursal, ip, puerto, zpl |
| `wms_auditoria` | Antes/después de cambios a catálogos | tabla, id, antes, despues, usuario, fecha |

Reglas técnicas:
- **Existencia = suma de movimientos.** `wms_existencia` es un acumulado que se actualiza en la misma transacción que `wms_movimiento`, con `SELECT … FOR UPDATE` en orden fijo para evitar deadlocks.
- Cada operación del dispositivo trae un **UUID generado en el dispositivo**. Si llega dos veces (reintento por mala señal), la segunda se ignora.
- Las tablas espejo del ERP (artículos, documentos) se refrescan con un job periódico; el intervalo se define según la frescura de la réplica.

## 5b. Lectura del ERP en producción (cómo se mantienen las consultas)

- Las consultas de `WMS/datos/` (pedidos a proveedor, traspasos, catálogo con medida, existencia) son el borrador de los **trabajos de lectura** de `wms-api`.
- En producción corren **en el servidor** (Multi2), que tiene ruta directa a todas las sucursales; no dependen de la red de una PC.
- Cada pocos minutos (intervalo por definir) un trabajo lee de Informix, siempre con solo SELECT y DIRTY READ:
  - pedidos automáticos nuevos (`almped` con estado A o R recientes), para preparar la recepción antes de que llegue el camión;
  - traspasos que salen o entran;
  - cambios del catálogo.
- Lo leído se guarda en `wms_documento` / `wms_documento_linea`. La pantalla y la Zebra leen de `wms`, nunca directo del ERP: si una sucursal no responde, el WMS sigue trabajando con lo último que leyó.
- El usuario de Informix es de **solo lectura** y el candado de solo SELECT de Inventarios_Nieto se reutiliza tal cual.

## 6. Contrato API para Escaner (borrador)

Esto conecta Escaner con el WMS (lo que hoy hace `mock_db.dart`):

```
POST /wms/api/auth/login                     → token
GET  /wms/api/tareas?tipo=&estado=           → mis tareas
GET  /wms/api/documentos/:tipo/:folio        → folio + líneas (clave, MSPN, códigos, esperado, hecho)
GET  /wms/api/articulos/buscar?q=            → por clave / código / MSPN / medida
GET  /wms/api/ubicaciones/:codigo            → contenido de la ubicación
POST /wms/api/movimientos                    → { uuid, tipo, almcve, lote, origen, destino, cantidad, doc }
POST /wms/api/conteos/:id/lineas             → { uuid, ubicacion, almcve, lote, contado }
POST /wms/api/excepciones                    → { uuid, tarea, tipo, motivo, foto }
POST /wms/api/etiquetas/imprimir             → { plantilla, impresora, datos }
```

El "folio" que hoy maneja Escaner (98000, 999) se vuelve `wms_documento` (pedido, traspaso o conteo). La pantalla de cotejo actual se reutiliza casi igual: teórico vs real, con Cuadrado, Faltante o Excedente.

## 7. Seguridad
- Credenciales en `.env`, nunca en el repo. Usuario MySQL de lectura para `existencias` y `multiventas` (verificar GRANTs al arrancar, como hacen los otros proyectos) y otro usuario con permisos solo en `wms`.
- Roles por sucursal: un usuario de CEL no ve ni mueve inventario de QRO, salvo que su rol sea regional.
- Ajustes de inventario solo con aprobación del jefe y motivo.
- Bitácora inmutable (no hay UPDATE ni DELETE sobre `wms_movimiento`).
- Rate-limit y bloqueo en el login.

## 8. Estructura de carpetas

```
C:\Users\SISTEMAS\Claude\
├── WMS\                 ← este proyecto
│   ├── docs\            ← investigación, alcance, arquitectura, plan
│   ├── sql\             ← migraciones de la base `wms`
│   ├── server\          ← wms-api (Node/Express)
│   └── web\             ← PWA (React/Vite/Tailwind)
└── Escaner\             ← app Flutter RF (se conecta a WMS por la API de la sección 6)
```
