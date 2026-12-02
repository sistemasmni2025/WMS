# 06 · Acomodo dirigido por medida

Pedido de la operación (2026-11-23): las llantas se agrupan **por medida, no por marca**. Cada medida tiene su lugar y el personal deja de decidir dónde poner cada llanta: lo decide el WMS y lo indica la Zebra al hacer el cotejo.

## 1. Cómo se configura (en el Área de trabajo)

Al diseñar cada zona o tapanco, el admin le asigna **qué medidas puede guardar**:

| Opción | Ejemplo | Para qué |
|---|---|---|
| Una medida exacta | `205/55R16` | Medidas de alta rotación con lugar fijo |
| Varias medidas | `205/55R16, 215/55R16` | Medidas parecidas que comparten zona |
| Un rin completo | Rin 16 | Zonas por rin cuando hay muchas medidas de poco movimiento |
| Familia | Camión (rin 19.5 y 22.5), Auto 13–15, SUV 16–18 | Agrupaciones grandes |
| Desborde | Cualquier medida | Lugar de respaldo cuando la zona propia está llena |

Además, cada zona lleva la **altura máxima de pila** (por seguridad y por el alto del tapanco). En el plano, las zonas se pueden colorear por rin para ver el acomodo de un vistazo.

## 2. Cuánto cabe: el WMS lo calcula solo

La medida trae la geometría de la llanta, así que la capacidad no se captura a mano:

- Ancho = primer número (205 mm).
- Diámetro exterior = rin × 25.4 + 2 × ancho × serie / 100.
- Pila acostada: piezas por pila = altura máxima ÷ ancho; pilas por sección = cuántos diámetros caben a lo largo y a lo ancho, con 5 cm de holgura.

Ejemplo, una sección de 3.5 × 3.3 m con pila máxima de 2.2 m:

| Medida | Ancho | Diámetro | Pilas | Pzas por pila | Capacidad |
|---|---|---|---|---|---|
| 175/70R13 | 0.175 m | 0.575 m | 25 | 12 | **300** |
| 205/55R16 | 0.205 m | 0.632 m | 20 | 10 | **200** |
| 265/70R17 | 0.265 m | 0.803 m | 12 | 8 | **96** |
| 295/80R22.5 | 0.295 m | 1.044 m | 9 | 7 | **63** |

Con esto el WMS sabe **cuántas llantas de cada medida caben en toda la bodega**, cuánto está ocupado y cuánto falta (punto 1 del pedido). La capacidad real se ajusta después con lo que digan los conteos (por ejemplo, si apilan en espiga o "tejido" en lugar de pila recta, caben más).

## 3. La decisión en la Zebra (punto 2 del pedido)

Al recibir y cotejar:

1. El almacenista escanea la llanta (EAN, MSPN o etiqueta). El WMS identifica el artículo y su **medida normalizada**.
2. Busca las secciones permitidas para esa medida con espacio libre.
3. Las ordena por esta regla:
   1. Donde ya hay **el mismo artículo y el mismo DOT** (junta lotes; facilita FEFO y juegos del mismo DOT).
   2. Donde ya hay el mismo artículo.
   3. Sección vacía de esa medida.
   4. La más cercana al andén donde se descarga (la distancia sale del plano).
   5. La pila más baja (ergonomía).
4. La Zebra dice: **"Lleva 4 pzas a BCE-Z1-1-03"** y aparta ese espacio para que no se lo sugiera a otro.
5. El almacenista escanea la etiqueta de la ubicación para confirmar. Si escanea otra, la Zebra avisa y pide motivo; el jefe ve esas excepciones.
6. Si no hay espacio para esa medida, manda al **desborde** y avisa al jefe ("la medida 205/55R16 está al 100 %").

## 4. Entradas y salidas (punto 3)

- **Entrada**: llega el documento (pedido a proveedor o traspaso) → cotejo virtual contra físico (ya está en el prototipo) → cada partida cotejada genera su tarea de acomodo con la regla de arriba.
- **Salida**: el pedido genera la ruta de surtido; el WMS elige la ubicación por FEFO (DOT más antiguo primero) y respeta juegos del mismo DOT; la Zebra verifica que se tome de donde se indicó.

## 5. Estado en el prototipo (2026-11-23)

- En el Área de trabajo, cada zona tiene **"Qué medidas guarda"**: cualquiera (desborde), por rin, medidas exactas o por familia (auto, camioneta y SUV, rin 19+, camión). También tiene la **altura máxima de pila**.
- La capacidad por medida se calcula con la fórmula de la sección 2. La zona muestra, para las medidas que acepta, cuánto cabe contra la existencia real del ERP.
- El resumen de la bodega lista la **cobertura por medida**: qué medidas tienen zona propia, si les alcanza el espacio y cuáles caerían en desborde.
- En el cotejo de una entrada, cada partida muestra **dónde acomodarla** según la regla de la sección 3. El cross-dock va a la zona de embarque.
- Pendiente: la ocupación de cada sección es simulada (el ERP no sabe ubicaciones). Será real cuando el WMS registre los acomodos.

## 5b. Diseño automático (2026-11-24)

Con las medidas de la nave y la existencia real, el botón **Diseñar automático** arma el área de trabajo con las mismas reglas del diseño a mano (sin IA):

1. Andenes sobre el muro del frente; recepción a la izquierda, embarque y cross-dock a la derecha y baterías en medio, a más de 2 m de cualquier zona de llanta.
2. Pasillo principal de 3 m a lo ancho.
3. Grupos de medidas: camión aparte y autos por rin (12 a 14, 15, 16, 17, 18, 19 o más).
4. Secciones por grupo = suma por medida de piezas × 1.15 ÷ lo que cabe de esa medida en una sección de 3.5 × 3.3 m con pila de 2 m.
5. Zonas de 2 secciones de ancho en columnas, con pasillos de 3 m entre ellas; los grupos con más piezas van primero (más cerca del frente).
6. Si no cabe todo, el espacio se reparte en proporción y se dice cuántas secciones faltan. Lo que sobra es zona de desborde.

El resultado queda sin publicar para ajustarlo a mano. Pendiente: proponer tapancos automáticamente cuando falte espacio (la escalera debe ir donde no obstruya un pasillo).

## 5c. Nombres de ubicación (2026-11-24)

Las zonas se nombran con letra (A, B, C… AA) y cada cuadro de la zona es un **lote**: `BCE-A-L05` es la zona A, lote 5; con tapanco, `BCE-A-T1-L05` es la zona A, tapanco 1, lote 5. Los pasillos se numeran (Pasillo 1, 2, 3…) para no confundirlos con las zonas.

## 6. Qué hace falta saber para programarlo

Ver `07-solicitud-informacion.md`: qué datos ya existen en el ERP (la medida sí: `almancho`, `almserie`, `almrin`) y qué hay que pedir.
