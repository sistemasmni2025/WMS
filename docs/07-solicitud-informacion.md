# 07 · Datos reales: lo que ya tenemos y lo que hay que pedir

Fecha: 2026-11-23. Objetivo: ver **datos reales de BCE en modo lectura** (entradas, salidas, catálogo con medida) y validar con la operación que es la información que buscan.

## 1. Lo que ya podemos leer nosotros (sin pedir nada a nadie)

Revisión de los proyectos internos (Inventarios_Nieto, Existencias, Stock_Nieto, Ventas_Reporteo y el análisis de la KB de GeneXus). No se ejecutó ninguna consulta todavía.

| Necesidad del WMS | Dónde está | Estado |
|---|---|---|
| **Medida de cada llanta** (para clasificar por medida) | `existencias.almcat` (réplica MySQL): `almancho`, `almserie`, `almrin`; marca y clase (auto, camión, agrícola) en `almgru` | Ya lo usan Stock_Nieto y Existencias. Índice de carga y velocidad solo en la descripción (`185/55R15 ENERGY XM2 GRX 86H XL`) |
| Código de barras | `existencias.almcat.almcbar`; MSPN en `almnpart` | Existe el campo; falta ver si está lleno |
| **Lo que va a llegar de un proveedor** | Informix `almped` / `almped1` (pedido a proveedor: partidas, cantidad pedida, surtida, pendiente, recibida, y hasta rin y ancho por partida) | Nadie lo consulta hoy. Es la fuente principal |
| Aviso antes de que llegue el camión | `almped` con **pedido automático** (`PedCAut = 1`): se arma desde la **factura CFDI del proveedor** antes de recibir, con UUID y folio de factura | Es lo más parecido a una "orden de descarga" que existe en el ERP. Hay que confirmar que BCE lo usa |
| Recepción hecha | `almmov` tipo 1 (compras), con liga al pedido (`MalNPed`) y a la factura | Inventarios_Nieto ya lee `almmov` |
| **Traspasos entre sucursales** | Informix `almtra` / `almtra1`: origen, destino, salida, llegada, transporte, CFDI y **cantidad teórica contra física recibida** (`ReciCant` y `ReciCantF`) | Nadie lo consulta hoy; el ERP ya distingue teórico y físico |
| Pendiente de recibir por sucursal | `existencias.sucursalarticulo.almpenrec` | Stock_Nieto ya lo muestra |
| Existencia por sucursal | `existencias.sucursalarticulo.almstock` y reservas | Ya disponible |
| Ubicación física, DOT, lote | **No existe en el ERP** | Lo aporta el WMS (base `wms`) |

Identificadores de BCE: base Informix "BCE" (id 105 en Inventarios_Nieto) y `SucursalId = 14` en el panel MySQL. Cuidado: la 131 "SLR Bodega Celaya" es otra empresa.

**Frescura de la réplica** (pregunta pendiente): `existencias` no es una réplica en vivo. Un proceso GeneXus recarga cada sucursal y marca la hora; el panel la da por vieja a los 90 minutos. Para el WMS, lo que importa al recibir (pedidos y traspasos) se leería **directo de Informix**, que no tiene retraso.

**Bloqueo técnico (resuelto 2026-11-23)**: BCE sí se alcanza por la LAN; el tráfico se iba por el Wi-Fi. Ver `08-datos-reales-bce.md`.

## 2. Plan para ver datos reales (solo lectura)

1. Agregar a Inventarios_Nieto (que ya tiene candado de "solo SELECT") tres consultas nuevas: pedidos a proveedor de BCE con sus partidas, traspasos que entran y salen de BCE con sus partidas, y recepciones de compra de los últimos 90 días.
2. Sacar el catálogo de llantas con medida de la réplica y medir qué tan completo está (cuántas tienen ancho, serie, rin y código de barras).
3. Con eso, armar en el prototipo una vista con **documentos reales de BCE** y la existencia actual **agrupada por medida**, para revisarla con la operación.
4. Comparar contra los papeles reales que mande el jefe (punto 3 abajo) para confirmar que el ERP trae lo mismo que viene en el camión.

Nada de esto escribe en el ERP.

## 3. Mensaje para el jefe

> Para empezar con datos reales de Bodega Celaya necesitamos:
>
> 1. **Ejemplos reales de llegadas**: 3 a 5 recepciones recientes en BCE, de preferencia una de Michelin, una de otro proveedor y un traspaso de sucursal. De cada una, lo que llega con el camión (orden de descarga, remisión, packing list o factura, en PDF, Excel o XML) y el **folio de GeneXus** con el que se capturó.
> 2. **Cómo se recibe hoy**: qué pantalla de GeneXus usan (recepción de pedidos, pedidos automáticos o recepción de transferencias), quién captura y en qué momento (antes, durante o después de descargar).
> 3. **Cómo quieren el acomodo por medida**: qué medidas o rines van juntos, cuáles tienen lugar fijo, dónde va lo que no cabe, altura máxima de pila y qué zonas tienen tapanco. Si existe un croquis o las medidas de la nave, mejor.
> 4. **Volumen**: cuántas llegadas por semana, cuántas piezas trae una llegada normal y cuántas medidas distintas manejan.
> 5. **Etiquetas**: si las llantas traen código de barras (EAN) y si lo escanean hoy.
> 6. **Acceso de solo lectura**: permiso para consultar la base de BCE desde Sistemas (abrir la red hacia la subred de BCE o correr las consultas desde el servidor), con el mismo tipo de usuario de solo lectura que ya usa Inventarios_Nieto.
>
> No se modifica nada del ERP: solo se consulta.

## 4. Si el ERP no trae la orden de descarga

Si en los ejemplos resulta que lo que llega en el camión no está capturado en GeneXus antes de descargar, la alternativa es que el proveedor o compras manden un archivo con este formato (plantilla en `plantillas/aviso-llegada.csv`):

| Columna | Ejemplo | Obligatoria |
|---|---|---|
| folio_aviso | ASN-2026-0001 | Sí |
| proveedor | Industrias Michelin | Sí |
| sucursal_destino | BCE | Sí |
| fecha_llegada | 2026-11-24 | Sí |
| factura_uuid | (UUID del CFDI) | Si existe |
| pedido_genexus | 48213 | Si existe |
| clave | 1020551 | Sí, o MSPN |
| mspn | 03528703873421 | Recomendada |
| descripcion | 205/55R16 91V PRIMACY 4 | Sí |
| medida | 205/55R16 | Sí |
| cantidad | 24 | Sí |
| dot | 3825 | Si se conoce |
