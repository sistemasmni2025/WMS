# 05 · Preguntas abiertas (lo que necesito de ustedes)

Ordenadas por impacto. Las marcadas con ★ bloquean la Fase 0.

## Respuestas recibidas (2026-11-23)
- **Piloto:** BCE Bodega Celaya.
- **Dolor principal:** entradas y salidas sin orden; al recibir y entregar no existe el cotejo de lo virtual (documento ERP) contra lo físico (lo escaneado). → El **cotejo de entradas y salidas** pasa a ser la prioridad número uno del MVP.
- **Escritura al ERP:** por confirmar; primero estaremos en ambiente de pruebas. → Arrancamos en modo A.
- **Frescura de la réplica:** tema pendiente de resolver juntos.
- **Diseño:** el usuario tiene propuestas propias y las dará al ver el prototipo.

## Negocio y operación
1. ★ **Sucursal piloto**: ¿cuál? Mi sugerencia es **BCE Bodega Celaya** o **LEO Bodega Central León** (bodega, mucho movimiento, cerca de Sistemas).
2. ★ **Dolor principal hoy**: ¿qué duele más? No encontrar mercancía, diferencias de inventario, surtidos lentos o equivocados, traspasos perdidos, DOT viejo…
3. ¿Las bodegas tienen hoy **ubicaciones físicas** (racks numerados, pasillos)? ¿Hay algún plano o layout?
4. ¿Hoy se registra el **DOT** en algún lado? ¿Se vende "juego del mismo DOT"?
5. Volumen aproximado por día en el piloto: recepciones, surtidos, traspasos y número de almacenistas por turno.
6. ¿Cómo se manejan hoy los **cascos de batería** y las **garantías**? ¿En GeneXus, en Excel o en papel?
7. ¿Quién será el **dueño del proceso** en el almacén piloto?

## Sistemas
8. ★ **Escritura al ERP**: ¿existe posibilidad de autorizar un canal de write-back (modo B)? ¿Quién lo autoriza? Si no, arrancamos en modo A (ver `03-arquitectura.md` §2).
9. ★ **Frescura de la réplica MySQL** `existencias`: ¿cada cuánto se actualiza `sucursalarticulo`? ¿Los pedidos (`almped`) y traspasos (`almtra`) están en la réplica o solo en Informix?
10. ¿Dónde vive la base `wms`: en el mismo MySQL de la réplica o en un servidor aparte? ¿Me crean el usuario con permisos solo en `wms`?
11. Servidor de deploy: ¿**Multi2** (`/wms/`) o el **.208**? ¿Qué puerto está libre para pm2?
12. ¿Los usuarios del WMS se dan de alta aparte o se reutiliza el login de Existencias/Stock_Nieto (tabla `existencias.usuario`)?
13. ¿Inventarios_Nieto ya está desplegado y accesible para que el WMS lo consuma, o el WMS debe leer Informix por su cuenta?

## Hardware
14. Modelos de **Zebra** en uso (TC21/TC26/MC3300…) y versión de Android. ¿Hay MDM/StageNow?
15. ¿Hay **impresoras Zebra** de etiquetas en las sucursales? Modelo y si están en red.
16. ¿Cómo es el Wi-Fi en las bodegas? ¿Hay zonas sin señal?

## Diseño
17. ¿Respetamos la identidad MNI (Saira, rojo `#E32323`, azul `#005C96`) o prefieren el estilo iOS del Escaner actual?
