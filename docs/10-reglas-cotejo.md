# 10 · Reglas de cotejo con la Zebra

Primera versión, 2026-11-27. Son las reglas con las que opera la Zebra y que valida el servidor (wms-api). Se ajustan con la operación real; cada cambio se anota aquí.

## Lugares especiales (salen del plano del Área de trabajo)

| Lugar | De dónde sale | Para qué |
|---|---|---|
| **Zona muerta** | La zona con uso *Recepción* (p. ej. `BCE-REC`) | Donde se descarga y se coteja. Todo lo recibido entra aquí primero. |
| **Embarque** | La zona con uso *Embarque* (`BCE-EMB`) | Donde se junta lo surtido de una salida, ya cotejado, antes de subir al camión. |
| **Apartado de dañadas** | La zona con uso *Cuarentena* o *Garantías*; si el plano no tiene, `BCE-DAN` | Llantas rotas o dañadas: cuentan como recibidas pero no están disponibles para venta. |

Sin zona de Recepción en el plano no se puede cotejar una entrada; la Zebra pide dibujarla en el Área de trabajo.

## Entrada: recibir

1. El operador abre **Cotejar → Entradas** y elige el pedido o traspaso. Aparecen los pendientes primero (Por recibir, Recibido parcial) y también los recibidos recientes en el ERP, porque en el ERP se puede recibir antes que en piso.
2. **Cada escaneo es una pieza.** Para muchas iguales hay "+ varias", con confirmación arriba de 10.
3. En cuanto se escanea, el servidor contesta todo de una vez: qué llanta es, si viene en el documento, cuántas van de cuántas y **a qué lote va** (ver Acomodo). La llanta queda en zona muerta.
4. Cómo se reconoce el código, en orden: código ya vinculado → clave → MSPN → el código contiene el MSPN. Si no se reconoce: **Vincular** (buscar por medida o clave y enlazar ese código para siempre) o **Apartar** (no se registra).

| Caso | Qué hace la Zebra | Qué queda registrado |
|---|---|---|
| Viene en el documento y falta | Verde. "4 de 12. Va a Zona J, lote 3" | Recibida en zona muerta |
| La partida ya estaba completa (**viene de más**) | Ámbar. "Sobra: ya llegaron las 12" | Se recibe y se acomoda normal; el documento queda **con sobrante** |
| **No viene en el documento** | Rojo. Pide confirmar: "Recibir como sobrante" o "Apartar" | Si se recibe: sobrante fuera de documento |
| **Dañada** (ponchada, cortada, golpe o deformación, rin o talón dañado, mojada o sucia, otro) | Se escanea como cualquier llanta y luego "Dañada" con motivo: esa pieza ya escaneada pasa de zona muerta al apartado de dañadas | Cuenta como recibida pero no disponible; el documento queda **con dañadas** |
| Escaneo equivocado | "Quitar 1" en la partida | Movimiento inverso (nada se borra) |

5. **Terminar recepción** muestra el resumen: cuadran, faltan, sobran y dañadas. Si faltan piezas pide el motivo (No llegaron · Llegan en otro envío · Error en el documento). Se puede terminar con diferencias; el documento queda *Recibido completo* o *Recibido con diferencias* y la plataforma lo muestra para que el jefe lo resuelva con el ERP o el proveedor.

## Acomodo: de zona muerta a su lugar (por tandas)

1. Lo que está en zona muerta se convierte solo en **tareas por lugar**: "Lleva 12 de 205/55R16 a Zona J, lote 3".
2. **Regla del lugar** (la misma que usa la plataforma): zona de su medida exacta → de su rin → de su familia → desborde. Dentro de la zona: el lote que ya tiene ese artículo, luego el de la misma medida, luego el más libre. **Una medida por lote.** La capacidad de cada lote se calcula con la medida real de la llanta.
3. El operador escanea la etiqueta del lote para confirmar y pone cuántas lleva (todas por defecto).
   - Si escanea **otro lote**: se acepta si esa zona guarda esa medida y hay espacio; si no, la Zebra dice por qué no.
4. **No cabe en ningún lado**: se queda en zona muerta y la plataforma lo marca (falta espacio o desborde lleno).
5. La zona muerta debe vaciarse el mismo día: la plataforma muestra cuántas piezas hay y desde cuándo.

## Salida: surtir para embarque

1. **Cotejar → Salidas**: traspasos por surtir y enviados recientes.
2. Cada partida dice **de dónde tomar**: lotes que tienen ese artículo, primero el que lleva más tiempo ahí (lo primero que entra es lo primero que sale).
3. Al escanear la llanta se descuenta del lote sugerido (o del lote que el operador haya escaneado antes) y pasa a Embarque.

| Caso | Qué hace la Zebra |
|---|---|
| Viene en el documento y falta | Verde. "3 de 8. Tómala de Zona J, lote 3" |
| **Ya están todas** | Rojo. "Ya están las 8; regresa esta llanta". No se registra (mandar de más es pérdida) |
| **No viene en el documento** | Rojo, no se registra |
| No hay existencia escaneada en ningún lote (inventario aún sin levantar) | Se permite: cuenta para el documento y se marca "sin ubicación". Regla de transición hasta levantar el inventario |
| **Dañada** al surtir | Se escanea, luego "Dañada": esa pieza pasa de Embarque al apartado de dañadas, deja de contar como surtida y se toma otra |

4. **Terminar surtido**: si faltan piezas pide motivo (Sin existencia física · Dañadas · Se completa después). Lo surtido queda en Embarque; el envío se sigue haciendo en el ERP (modo A, docs/03).

## Embarcar: subir al camión

1. Cuando el surtido de un traspaso está terminado, aparece en **Embarcar**.
2. Cada llanta se escanea al subirla al camión: sale de Embarque y de la bodega.
   - Si no se surtió para ese traspaso: rojo, "no la subas".
   - Si ya subieron todas las de esa partida: rojo, "esta sobra".
3. **Cerrar embarque**: si quedan piezas abajo pide motivo. Después ya no se puede escanear en ese traspaso. El envío se sigue registrando en el ERP (modo A).

## Contar: levantamiento inicial (cada lote, una sola vez)

El almacén virtual empieza vacío: el ERP dice cuántas llantas hay, pero no en qué lote. El levantamiento lo llena.

1. El operador escanea la etiqueta del lote y cuenta escaneando cada llanta (o "+ varias"). **El conteo es ciego**: la Zebra no muestra lo que dice el sistema.
2. **El primer conteo de cada lote lo carga**: lo contado se vuelve la existencia de ese lote, sin aprobación. Un lote vacío también se cuenta (queda en cero).
3. **Un lote ya levantado no se vuelve a contar.** Si se escanea otra vez, la Zebra dice cuándo y quién lo levantó.
4. Si hay que contarlo de nuevo (se sospecha un error), **el jefe lo reabre** en la plataforma. Ese reconteo no carga directo: si no cuadra con lo que tiene el WMS, queda **por aprobar** y el jefe aprueba el ajuste o pide otro reconteo.
5. La plataforma muestra el **avance** (lotes levantados de cuántos) y, al terminar, el **cuadre contra el ERP** por artículo: total en el almacén virtual contra total del ERP. Las diferencias se investigan; si hay que corregir el ERP, se hace en GeneXus como hoy.
6. **Cerrar el levantamiento**: cuando se termina, el jefe lo cierra en el Almacén virtual. Desde ese momento ya no se cuenta con la Zebra en esa sucursal (la opción desaparece de la Zebra) ni se reabren lotes; los lotes que no se contaron quedan vacíos. El almacén virtual cambia solo con entradas, acomodos y salidas, y queda guardado el resumen: quién y cuándo lo cerró, lotes contados y piezas cargadas contra lo que decía el ERP.
7. Lotes nuevos que se agreguen al plano después del cierre empiezan vacíos y se llenan con el acomodo normal.

## Historial

Cada movimiento queda con quién, cuándo, de dónde a dónde y por qué documento. Se consulta por llanta o por lote, en la plataforma y en Consultar de la Zebra.

## Reglas generales

- Cada escaneo es un movimiento con su identificador, usuario, hora y equipo. **Nada se borra**: las correcciones son movimientos inversos.
- Sin señal, la Zebra guarda los escaneos y los manda solos al volver la red.
- Tres respuestas distintas, con color en pantalla completa, sonido y vibración: **bien** (verde), **aviso** (ámbar), **error** (rojo).
- Los datos del ERP son los del último corte (cada 30 min). El ERP nunca se modifica.

## Pendiente para versiones siguientes

- Captura de DOT al recibir y salida por DOT más antiguo.
- Foto de la llanta dañada.
- Reabrir un documento terminado (solo jefe) y aprobar las diferencias desde la plataforma.
