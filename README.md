# WMS · Multillantas Nieto

Sistema de Gestión de Almacenes propio, responsivo (celular, tablet, PC) y conectado a la app RF **Escaner** (`..\Escaner`).

Estado: **Fase 0, diseño.** Hay un prototipo navegable con datos de ejemplo en `web/` (sin backend).

## Ver el prototipo
```powershell
cd C:\Users\SISTEMAS\Claude\WMS\web; npm install; npm run dev
```
Abrir http://localhost:5180/wms/ en PC o celular (misma red: `npm run dev -- --host`).

## Documentos
| # | Documento | Contenido |
|---|---|---|
| 01 | [Investigación de mercado](docs/01-investigacion-mercado.md) | Líderes WMS, mid-market y México; fortalezas y debilidades; capacidades best-in-class; lo específico de llantas; KPIs |
| 02 | [Alcance funcional](docs/02-alcance-funcional.md) | Roles, módulos (MVP vs fases), pantallas |
| 03 | [Arquitectura](docs/03-arquitectura.md) | Convivencia con el ERP (solo lectura), stack, modelo de datos `wms`, API para Escaner |
| 04 | [Plan de implementación](docs/04-plan-implementacion.md) | Fases, tiempos, riesgos |
| 05 | [Preguntas abiertas](docs/05-preguntas-abiertas.md) | Lo que necesitamos definir para arrancar |
| 06 | [Acomodo por medida](docs/06-acomodo-por-medida.md) | Cómo el WMS decide dónde va cada llanta y cuánto cabe |
| 07 | [Datos reales](docs/07-solicitud-informacion.md) | Qué ya leemos del ERP, qué pedir al jefe y plantilla de aviso de llegada |
| 08 | [Datos reales de BCE](docs/08-datos-reales-bce.md) | Primera lectura de solo lectura: entradas, cross-dock, traspasos y medidas |

## Resumen en 5 líneas
1. El ERP GeneXus/Informix sigue siendo el sistema contable y fiscal; el WMS es la capa de **ubicación, DOT y ejecución**, con su propia base `wms`.
2. Mismo stack de la casa: Node/Express + MySQL; React/Vite/Tailwind como PWA; deploy en Multi2.
3. Los Zebra usan Escaner (Flutter, DataWedge por Intent) contra la misma API, con cola offline.
4. Diferenciadores del giro: FEFO por DOT, juegos del mismo DOT, búsqueda por medida, cascos y garantías.
5. Piloto en una sucursal en unos 4–5 meses, después réplica por oleadas.
