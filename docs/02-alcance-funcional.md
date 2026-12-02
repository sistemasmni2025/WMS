# 02 · Alcance funcional: WMS Multillantas Nieto

Objetivo: saber **qué hay, dónde está físicamente, de qué DOT es y quién lo movió**, en cada sucursal y bodega. Además, dirigir al personal (recibir, acomodar, surtir, contar, trasladar) con escaneo, desde cualquier dispositivo.

Principio: el ERP GeneXus/Informix sigue siendo el **sistema de registro contable y fiscal** (facturas, CFDI, Carta Porte, costos). El WMS es el **sistema de ejecución y ubicación**. Ver la estrategia de datos en `03-arquitectura.md`.

---

## 1. Usuarios y dispositivos

| Rol | Qué hace | Dispositivo principal |
|---|---|---|
| Almacenista / montacarguista | Recibe, acomoda, surte, cuenta, carga | Zebra (app Escaner/RF) o celular |
| Jefe de almacén | Asigna tareas, aprueba diferencias y ajustes, ve el tablero de su sucursal | Tablet o PC (web responsiva) |
| Asesor / mostrador | Consulta existencia, ubicación y DOT; pide surtido; click & collect | PC o celular (web) |
| Gerente de sucursal / regional | KPIs, envejecimiento DOT, traspasos | PC o celular (web) |
| Administrador WMS (Sistemas) | Catálogos, ubicaciones, usuarios, reglas, impresoras | PC (web) |
| Auditor / inventarios | Conteos cíclicos y generales, conciliación contra el ERP | Zebra + PC |

**Responsivo**: una sola web (PWA) que se adapta de 360 px a escritorio. El celular puede escanear con cámara o con wedge de teclado. Los **Zebra usan la app Flutter (Escaner)** con DataWedge por Intent, que es el escaneo más robusto. Ambos hablan con la misma API.

---

## 2. Módulos

Leyenda: **MVP** = primera versión productiva · **F2/F3** = fases posteriores (ver `04-plan-implementacion.md`).

### A. Base
| # | Función | Fase |
|---|---|---|
| A1 | Login con roles por sucursal (patrón de Stock_Nieto: bcrypt, cookie HttpOnly, bloqueo tras 5 fallos) | MVP |
| A2 | **Diseñador del área de trabajo** (solo admin), tipo plano CAD sencillo. La bodega **empieza en blanco**: se capturan las medidas de la nave y se arrastran desde la paleta zonas, pasillos, racks, filas de racks, andenes, muros y columnas. Las medidas se ven sobre el plano y se tocan para escribir la exacta; las esquinas cambian el tamaño y un imán alinea con otros elementos. **Zonas de apilado** (como trabaja la bodega: llanta apilada en piso, sin rack) con **tapancos** (planta baja más uno o varios tapancos, con su escalera por fuera de la zona en el lado que se elija; en la paleta hay un elemento Tapanco listo para arrastrar) y secciones; cada sección es una ubicación `BCE-Z1-2-04` (zona, piso: 1 = planta baja, 2 = tapanco 1; sección). Los racks generan `BCE-A-03-2-1`. Revisa traslapes, elementos fuera de muros, pasillos obstruidos y llanta a menos de 2 m de baterías. Al **publicar**, el diseño se bloquea y queda listo para operar y acomodar; cada publicación es una versión | MVP |
| A3 | Etiquetas de ubicación con código de barras (ZPL o PDF) y alta masiva por rango ("Pasillo A, racks 1–20, niveles 1–4") | MVP |
| A4 | Catálogo de artículos espejo del ERP (`almcat`): clave, MSPN, código de barras, medida normalizada, grupo/marca; **varios códigos por artículo** | MVP |
| A5 | Bitácora de auditoría: usuario, dispositivo, fecha y antes/después de cada movimiento | MVP |
| A6 | Impresoras Zebra por sucursal (IP:9100) y plantillas de etiqueta | MVP |

### B. Inventario y consulta
| # | Función | Fase |
|---|---|---|
| B1 | **Existencia por ubicación y DOT** (artículo × ubicación × lote DOT × estado) | MVP |
| B2 | Buscador universal: clave, MSPN, código, descripción o **medida** (`2055516`, `205/55R16`); muestra ubicaciones, DOT y existencia ERP vs WMS | MVP |
| B3 | Consulta por ubicación: escaneo la ubicación y veo qué tiene | MVP |
| B4 | Reubicación (mover de ubicación A a B) por escaneo | MVP |
| B5 | Estados: disponible, cuarentena, garantía, dañado, reservado | MVP |
| B6 | Envejecimiento DOT (24, 36 y 60 meses) con reporte para promociones | F2 |
| B7 | Conciliación diaria WMS vs ERP por artículo y sucursal, con semáforo | MVP |

### C. Conteos (continúa lo que ya hace Escaner)

Los conteos y todo el escaneo en piso se hacen en la app **Escaner** (Zebra). La web no tiene "modo escáner": ahí solo se programan y se aprueban.

| # | Función | Fase |
|---|---|---|
| C1 | Conteo cíclico por ubicación o artículo, **ciego** (no se muestra el teórico) | MVP |
| C2 | Reconteo automático si la diferencia supera el umbral; aprueba el jefe con motivo (catálogo `CatMot`) | MVP |
| C3 | Programa ABC: los A se cuentan más seguido | F2 |
| C4 | Inventario general por zonas y equipos (equivalente a `InvFis`/`InvFisZonas`) | F2 |
| C5 | Conteo por excepción: ubicación vacía o surtido con faltante dispara un conteo | F2 |

### D. Recepción y acomodo
| # | Función | Fase |
|---|---|---|
| D1 | Recibir contra **pedido a proveedor** (`almped`) o **traspaso entrante** (`almtra`), o recepción ciega | MVP |
| D2 | Captura de **DOT** por pieza o por grupo (semana/año; TIN opcional) | MVP |
| D3 | Diferencias en la recepción (faltante, sobrante, dañado) con foto | MVP |
| D4 | **Acomodo dirigido**: el sistema sugiere ubicación (mismo artículo y DOT, luego vacía del tipo correcto); el usuario puede cambiarla con motivo | MVP |
| D5 | Reetiquetado de llanta sin etiqueta | MVP |
| D6 | Cross-dock: lo ya asignado a otra sucursal o a un pedido va directo a andén | F2 |

### E. Surtido y embarque
| # | Función | Fase |
|---|---|---|
| E1 | Cola de surtido desde ventas, pedidos, órdenes de entrega (consigna) y traspasos salientes del ERP | MVP |
| E2 | Picking dirigido con ruta por ubicación y **FEFO por DOT** | MVP |
| E3 | **Juegos del mismo DOT** (2/4 piezas): reserva del mismo lote y alerta antes de partir el pedido | MVP |
| E4 | Verificación por escaneo en zona de entrega o empaque; registra el DOT entregado | MVP |
| E5 | Click & collect: "listo para recoger" con QR y liberación por tiempo | F2 |
| E6 | Rutas a talleres: ola por ruta y horario, carga inversa, evidencia de entrega (foto/firma) | F3 |

### F. Traspasos entre sucursales
| # | Función | Fase |
|---|---|---|
| F1 | Surtido del traspaso en origen, estado **en tránsito** y recepción en destino por escaneo con diferencias | MVP |
| F2 | Tablero de traspasos en tránsito > 48 h | MVP |
| F3 | Sugerencia de traspaso por mín/máx desde bodega (BCE, LEO, BALT) | F3 |

El CFDI de traslado y la Carta Porte **los sigue emitiendo el ERP** (`almtra` ya guarda transporte, operador y CFDI). El WMS solo marca qué traspasos lo requieren.

### G. Específicos del giro
| # | Función | Fase |
|---|---|---|
| G1 | **Cascos de batería**: entrada sin valor, acopio separado, saldo adeudado por proveedor, lote de devolución | F2 |
| G2 | **Garantías (RMA)**: recepción, inspección (DOT, profundidad, daño), cuarentena, dictamen y cierre | F2 |
| G3 | Regla de layout: aviso si se intenta acomodar llanta en zona de baterías o carga | F2 |
| G4 | Renovado (REN): seguimiento del casco de llanta enviado a renovar | F3 (validar) |

### H. Tableros y KPIs
| # | Función | Fase |
|---|---|---|
| H1 | Tablero por sucursal: tareas pendientes, recepciones del día, surtidos atrasados, exactitud de conteos | MVP |
| H2 | KPIs: exactitud de inventario (IRA), dock-to-stock, exactitud de surtido, líneas por hora, % DOT > 36 m, % juegos con el mismo DOT, traspasos en tránsito | F2 |
| H3 | Productividad por persona (discreta) | F3 |
| H4 | Slotting: sugerir mover los artículos de alta rotación cerca del andén y a la altura de la cintura, como tareas de reubicación | F3 |
| H5 | Integración con Orbis (IA) para preguntas en lenguaje natural sobre el WMS | F3 |

---

## 3. Fuera de alcance (por ahora)
- Facturación, CFDI, Carta Porte y costos: los hace el ERP.
- Robots, voz y pick-to-light.
- Facturación 3PL.
- Manufactura.

## 4. Pantallas MVP

**Web (escritorio, tablet y celular)**
1. Inicio / tablero de sucursal
2. Buscador de artículo
3. Mapa y lista de ubicaciones
4. Recepciones
5. Surtidos
6. Traspasos
7. Conteos y aprobaciones
8. Conciliación WMS vs ERP
9. Administración (usuarios, ubicaciones, impresoras)

**Móvil / RF (Escaner)**
1. Menú de tareas
2. Recibir
3. Acomodar
4. Surtir
5. Verificar entrega
6. Contar
7. Mover
8. Consultar ubicación o artículo
