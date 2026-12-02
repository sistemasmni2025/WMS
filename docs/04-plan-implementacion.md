# 04 · Plan de implementación

Enfoque: **fases cortas, cada una deja algo usable**. Primero un piloto en una sucursal y luego réplica por oleadas. Las estimaciones suponen 1 desarrollador de Sistemas + Claude, con disponibilidad del jefe de almacén piloto. Se ajustan después de la Fase 0.

> **Ajuste 2026-11-23:** el piloto es **BCE Bodega Celaya**. El dolor principal es el cotejo virtual vs físico en entradas y salidas, así que el **cotejo de recepción y de entrega se adelanta** a la Fase 2, junto con la conexión de Escaner. Los conteos cíclicos pasan a la Fase 3.

## Línea de tiempo (estimada)

| Fase | Duración | Entregable | Criterio de salida |
|---|---|---|---|
| **0. Descubrimiento y prototipo** | 2 sem | Respuestas a `05-preguntas-abiertas.md`, layout de la sucursal piloto, **prototipo navegable** de pantallas (web + móvil), base `wms` creada | Aprobación de flujos y pantallas por Sistemas y el almacén piloto |
| **1. Base** | 3 sem | Login y roles, alta de ubicaciones y etiquetas, catálogo espejo, buscador (incluye medida), consulta por ubicación; **plano del área de trabajo en la base `wms` con historial de cambios** (`wms_layout_historial`: quién cambió qué y cuándo, regresar a un momento anterior; reemplaza al historial que hoy vive en el navegador); deploy en Multi2 `/wms/` | Se pueden etiquetar las ubicaciones de la sucursal piloto |
| **2. Inventario y conteos + Escaner conectado** | 3 sem | Existencia por ubicación y DOT, reubicación, conteo cíclico ciego con reconteo y aprobación, conciliación WMS vs ERP; **Escaner con API real y cola offline** | **Levantamiento inicial** de la sucursal piloto completo (todo el inventario ubicado y con DOT) |
| **3. Recepción y acomodo** | 3 sem | Recepción contra pedido o traspaso entrante, captura DOT, diferencias con foto, acomodo dirigido, reetiquetado | Dock-to-stock medido; 100 % de lo recibido queda ubicado |
| **4. Surtido y traspasos** | 4 sem | Cola de surtido (ventas, pedidos, OE, traspasos), picking FEFO por DOT, juegos del mismo DOT, verificación, traspasos en tránsito con recepción en destino | Exactitud de surtido ≥ 99.5 % en el piloto |
| **5. Piloto y estabilización** | 4 sem (traslapa con F4) | Operación real en la sucursal piloto, ajustes y tablero H1 | IRA ≥ 98 % por 2 semanas; usuarios operando sin soporte diario |
| **6. Decisión ERP y despliegue** | 1 sem + oleadas | Decisión **modo A vs modo B** (write-back). Plan de oleadas: bodegas primero (BCE, LEO, BALT) y luego sucursales | Cada sucursal nueva pasa por levantamiento → capacitación → arranque |
| **7. Giro y optimización** | Continuo | Cascos, garantías (RMA), envejecimiento DOT, click & collect, rutas a talleres, KPIs avanzados, slotting, Orbis | Según prioridad del negocio |

**MVP en piloto: unos 4–5 meses.** El factor que más mueve la fecha no es el código, es el **levantamiento físico** (etiquetar ubicaciones y contar todo con DOT) y la decisión del write-back.

## Orden de construcción dentro de cada fase
1. SQL de migración (`WMS/sql/NNN_*.sql`)
2. Endpoint API + prueba (`node:test`)
3. Pantalla web responsiva
4. Pantalla móvil en Escaner (si aplica)
5. Prueba con datos reales de la réplica en solo lectura
6. Demo con el usuario de piso

## Integración con Escaner (cuando toque, Fase 2)
1. Agregar el paquete `http` y una capa `ApiClient` que reemplace `MockDatabase` con la misma forma de datos (`Folio` → documento, `FolioItem` → línea).
2. Cola offline en SQLite: cada escaneo confirmado se guarda con UUID y se envía; reintento automático.
3. Login y selección de sucursal.
4. Nuevas pantallas: menú de tareas, acomodar, surtir y mover; reutilizar `cotejo_sheet.dart` para contar y recibir.
5. URL del servidor configurable y perfil de DataWedge documentado.

## Riesgos y mitigación

| Riesgo | Impacto | Mitigación |
|---|---|---|
| No se autoriza escribir al ERP | Doble captura permanente | Modo A diseñado para vivir así; minimizar pasos y medir el costo real para justificar el modo B |
| Réplica MySQL desfasada | Tareas con datos viejos | Medir frescura en la Fase 0; leer Informix vía Inventarios_Nieto en documentos críticos |
| Levantamiento inicial lento | Retraso del piloto | Hacerlo por zonas con varios equipos y la app de conteo desde la Fase 2 |
| Adopción en piso | El sistema no se usa | El jefe del piloto como dueño del proceso; pantallas validadas con operadores; capacitación corta |
| Wi-Fi débil en bodega | Escaneos perdidos | Cola offline + UUID idempotente; site survey de Wi-Fi |
| Concurrencia (varios escáneres) | Existencias incorrectas o deadlocks | Transacciones cortas, `FOR UPDATE` ordenado, prueba de carga con N dispositivos |
| Reglas fiscales mal codificadas | Multas | Carta Porte y CFDI se quedan en el ERP; en el WMS solo banderas configurables validadas por el contador |
| Excepciones sin diseñar | Caos operativo | Faltante, daño, ubicación llena y sobrante incluidos en el MVP |
