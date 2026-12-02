# 08 · Datos reales de BCE (primera lectura)

Fecha: 2026-11-23. Lectura **solo SELECT** sobre la base Informix de Bodega Celaya (`mllnbac`), con los candados de Inventarios_Nieto (solo SELECT, DIRTY READ). Periodo: últimos 90 días. Scripts en `WMS/datos/` y resultados en `WMS/datos/bce/`; esa carpeta no se sube a ningún repositorio.

## Cómo se conectó

- El perfil de RazorSQL "Bodega Celaya" apunta en realidad al servidor de **Celaya** (sucursal), no al de la bodega. El servidor correcto de BCE es el de Inventarios_Nieto.
- Ese servidor **sí responde por la LAN**. El Wi-Fi al que estaba conectada la PC es una **red externa** (internet), y Windows lo usaba como salida por defecto, así que por ahí no llegaba.
- `WMS/datos/conexion.py` elige solo por dónde salir: si el equipo llega directo al servidor (por cable, o en el futuro por un **Wi-Fi de la red interna**) se conecta normal; si no, prueba cada tarjeta de red y sale por la que sí llega, con un puente local. No cambia rutas ni configuración del equipo.
- Para que RazorSQL e Inventarios_Nieto vean BCE mientras el Wi-Fi externo está activo: desconectarlo, o que Sistemas agregue una ruta para 172.16.0.0/16 por la LAN.
- Datos en el prototipo: `python ../../WMS/datos/extraer.py todas` (desde `Inventarios_Nieto/backend`) lee las 16 bases y genera `web/public/reales/<CLAVE>.json` más `indice.json`; también acepta claves sueltas (`extraer.py BCE GDL`). Las 16 respondieron el 2026-11-23.
- En la app, el selector "Bodega o sucursal" de la barra lateral (o del menú del celular) cambia de sucursal: cada una trae sus entradas, traspasos y existencia, y tiene **su propio diseño del área de trabajo**. "Reales / Ejemplo" vuelve a los datos de muestra.

## Entradas (pedidos a proveedor)

| Dato | Valor (90 días) |
|---|---|
| Pedidos | 675 |
| Pedidos automáticos (armados desde la factura CFDI del proveedor) | **674 de 675** |
| Piezas recibidas (compras, `almmov` tipo 1) | **47,266** (unas 3,700 por semana) |
| Piezas por pedido | mediana 12, 9 de cada 10 pedidos tienen menos de 220, máximo 1,650 |
| Partidas por pedido | mediana 1, máximo 85 |
| Días entre la factura del proveedor y la recepción | casi siempre 0 a 9, la mayoría 1 a 3 |

**Proveedores principales** (piezas en 90 días):

| Proveedor | Piezas | Se quedan en BCE |
|---|---|---|
| Industrias Michelin | 27,223 | Todas |
| Manuel Eduardo Mieres Lavín | 4,884 | 2 % |
| Tire Direct | 4,488 | 27 % |
| TotalEnergies (aceites) | 1,896 | 0 % |
| Goodyear | 1,566 | 0 % |
| TBC de México | 1,339 | 0 % |
| Bridgestone | 1,264 | 0 % |

**Hallazgos clave**

1. **La orden de descarga ya existe**: la factura del proveedor (CFDI) llega en promedio 1 a 3 días antes que el camión, y el ERP arma el pedido desde ella (`PedCAut = 1`). El WMS puede leerla para preparar la recepción antes de que llegue el camión. No hace falta que el jefe mande un archivo aparte.
2. **El ERP no registra diferencias**: en las 1,947 partidas recibidas, lo surtido es exactamente lo pedido (100 %). Ese es justo el problema que mencionaron: hoy se da por recibido lo que dice la factura y nadie compara contra lo físico. El cotejo del WMS (virtual contra físico) cubre ese hueco.
3. **Casi la mitad es cross-dock**: lo de Michelin se queda en BCE; lo de los demás proveedores llega a BCE y se reenvía a una sucursal (`PedTransfer`: SMNBQ, SMN36, SMN01, SMN15…). Esas piezas no deberían acomodarse en zonas de almacenaje sino ir a una zona de embarque por destino. Esto adelanta la función D6 (cross-dock) del alcance.
4. **No hay DOT en el ERP**: los campos de característica de las partidas están vacíos. El DOT se captura en el WMS al recibir.

## Salidas (traspasos)

- 831 traspasos en 90 días, **45,639 piezas**, todos salen de BCE (almacén 203, "Entrada transf. Bodega Celaya") hacia sucursales: Guadalajara, San Luis, León, Querétaro, etc.
- 770 quedan en estado "E" (enviado) en la base de BCE: la recepción se registra en la base de la sucursal que recibe, así que **para cotejar la llegada hay que leer la base del destino**.
- Transporte, operador y fechas de salida y llegada vienen vacíos en los traspasos recientes.

## Medidas (para el acomodo por medida)

- **296 medidas distintas** recibidas en 90 días. Existencia actual de BCE: **unas 10,100 piezas en 235 medidas**.
- Piezas recibidas por rin: 16 (8,607), 15 (7,445), **22.5 (7,226)**, 17 (5,892), 14 (4,370), 18 (3,814), **24.5 (3,485)**, 19, 17.5, 13 y 20.
- En existencia mandan las de camión: 11R22.5 (1,892 pzas) y 11R24.5 (1,175).
- **El catálogo necesita limpieza para clasificar bien**:
  - Medidas de camión guardadas como ancho 11 y serie vacía (`11/R22.5`); algunas con valores raros (`3/R18`, `11/0R24.5`).
  - 2,587 piezas sin rin capturado: aceites, grasas, parches y algunas llantas como `14.00R24 XGLA2 MICHELIN`.
  - Solución en el WMS: tomar la medida de `almancho`/`almserie`/`almrin` y, si falta o no cuadra, sacarla de la descripción (`almnom`) con el mismo parser que ya usa Stock_Nieto. Lo que no sea llanta se acomoda por grupo (aceites, baterías, refacciones).

## Qué cambia en el plan

- La recepción del WMS se alimenta de **pedidos automáticos** (CFDI del proveedor) y de los traspasos entrantes. El aviso de llegada en CSV queda solo como respaldo.
- Agregar **cross-dock por destino** al MVP: el WMS ve `PedTransfer` y manda esas piezas a la zona de embarque de esa sucursal.
- Las zonas de BCE deben planearse con mucho peso de **camión (rin 22.5 y 24.5)**, que ocupa mucho más espacio por pieza.
- Pendiente de confirmar con la operación: si la cantidad que entra por semana coincide con lo que ven, y si las sucursales destino del cross-dock son las correctas.

## Claves de sucursal del ERP (`PedTransfer`, `pedsuc`)

Cada base Informix tiene la tabla `sucursal` con **una sola fila**: la de esa sucursal. El campo `empbu` es su clave de unidad de negocio, y es la que aparece en `almped.PedTransfer` (destino del cross-dock) y en `almped.pedsuc` (en BCE, `SMN18`). Se leyó de las 16 bases con `datos/claves3.py`. En la app vive en `web/src/claves.js` (`nombreBU`).

| Clave ERP | Sucursal | Clave WMS |
|---|---|---|
| SMN01 | Celaya | CEL |
| SMN02 | Querétaro | QRO |
| SMN03 | Silao | SIL |
| SMN05 | Tlalnepantla | TLA |
| SMN12 | Renovado | REN |
| SMN14 | Bodega Central León | LEO |
| SMN15 | San Luis Potosí | SLP |
| SMN18 | Bodega Celaya | BCE |
| SMN19 | Aguascalientes | AGS |
| SMN31 | Irapuato | IRA |
| SMN36 | Guadalajara | GDL |
| SMN41 | Irapuato Centro | IRC |
| SMN43 | Altamira | ALT |
| SMN44 | La Viga | VIGA |
| SMBAM | Bodega Altamira | BALT |
| BMRT2 | Bodega MRT 2 | MRT2 |

Claves que aparecen en `PedTransfer` pero **no tienen base entre las 16**. Las cuatro las confirmó la operación (2026-11-24):

| Clave ERP | Pedidos en BCE | Sucursal | Nota |
|---|---|---|---|
| SMNBQ | 536 (hasta nov 2026) | **Bodega Querétaro (confirmada)** | Sin base entre las 16 |
| SMWEB | 1 (2023) | **Venta web (confirmada)** | Sin base entre las 16 |
| SMN47 | 93 (desde ene 2024) | **San Juan del Río (confirmada)** | Sin base entre las 16 |
| SMN27 | 8 (desde 2021) | **Licitaciones (confirmada)** | Sin base entre las 16 |

Otras claves vistas en `pedsuc` de BCE: `SMNBC` (8) y `SM1N8` (2), probablemente capturas erróneas de SMN18.
