# 01 · Investigación de mercado WMS (nov-2026)

Fuentes: Gartner MQ WMS 2025, G2, Capterra, TrustRadius, SoftwareReviews, documentación oficial de proveedores, WERC DC Measures 2025, USTMA/RMA, SAT. Lista completa al final.
Advertencia: las reseñas son muestras chicas (10–130 por producto), las funciones vienen del marketing de cada proveedor y los precios son estimaciones de terceros.

---

## 1. Panorama

| Segmento | Productos | Para quién | Costo / plazo típico |
|---|---|---|---|
| Enterprise (Líderes Gartner 2025) | Manhattan Active WM, Blue Yonder, SAP EWM, Oracle WMS Cloud, Infios (ex-Körber); también Infor y Dynamics 365 | CEDIS grandes, automatización, multi-sitio | USD 150k – 1M+ de implementación; 6–18 meses |
| Mid-market / SaaS | NetSuite WMS, Logiwa, Deposco, Extensiv, Mecalux Easy WMS, Generix, Softeon, Tecsys, Made4net | Distribuidores medianos, e-commerce, 3PL | USD 600 – 3,000/mes + implementación; 1–7 meses |
| PyME / ERP con inventario | Odoo, Fishbowl, Cin7, Zoho Inventory, ShipHero | Pequeños, multicanal | USD 30 – 1,200/mes |
| Open source | Odoo Community, OpenBoxes, ERPNext | Equipos con TI propio | Solo costo de implementación |
| México | AXC WMS, invasWMS, Flexy, LISA WMS, Mecalux MX; Aspel/CONTPAQi/Bind **no tienen WMS real** | — | Cotizado |
| Nicho llantas | Royal 4 WISE / WISEOne (Toyo, Clark Tire), Acctivate | Distribuidores de llantas (EE. UU.) | Cotizado |

---

## 2. Fichas resumidas

### Enterprise
| Producto | Fortalezas | Debilidades |
|---|---|---|
| **Manhattan Active WM** | SaaS sin versiones; *Order Streaming* (oleada y sin oleada a la vez); WES embebido para robots; Labor Management con gamificación; slotting; patio | El más caro; implementación de varios trimestres por CEDIS; depende del integrador; lentitud y texto pequeño en pantallas (G2) |
| **Blue Yonder** | Robotics Hub con 12+ proveedores; entrelazado de tareas; slotting continuo con IA; agente IA de operaciones (oct-2025) | UI poco intuitiva; personalización difícil; documentación pobre; ~USD 20–60k/mes (estimado) |
| **SAP EWM** | Profundidad total: oleadas, cross-dock, patio, slotting, mano de obra, VAS, conexión directa a PLC/ASRS | Configuración muy compleja; consultores caros; pantallas RF "anticuadas"; ~8 meses de implementación y ROI a 21 meses |
| **Oracle WMS Cloud** | Configurable sin código; muchas pantallas RF configurables; app PWA | Actualizaciones trimestrales obligatorias; personalización termina siendo necesaria |
| **Infios (Körber)** | Fuerte en 3PL y mid-market; RF, RFID y voz; flujos configurables | Requiere TI fuerte o partner; herramientas "de hace 10 años"; reportes limitados |
| **Infor WMS** | Vista 3D del almacén; estándares de mano de obra; voz | Interfaz y RF anticuadas; cobra por mejoras |
| **Dynamics 365 SCM** | Plantillas de trabajo y *location directives* declarativas; app móvil configurable | G2 3.7; costo y soporte caros; ~6 meses de implementación y ROI a 23 meses |

### Mid-market, PyME y México
| Producto | Fortalezas | Debilidades |
|---|---|---|
| **Mecalux Easy WMS** | Facilidad de uso 4.7/5; app RF Android nativa; casos en México | Implementación más compleja de lo prometido |
| **Logiwa** | App móvil rápida y amigable | Lento en horas pico; caro |
| **NetSuite WMS** | Nativo del ERP | Rígido; solo Android; impresión débil |
| **Odoo Barcode** | Barato; todo en una suite | PWA por teclado: **problemas con Zebra** hasta configurar DataWedge; mucha gente compra una app nativa aparte |
| **Extensiv** | Facturación 3PL | Hardware limitado por el navegador; devoluciones manuales |
| **Fishbowl** | Escaneo e inventario para PyME | App móvil "super slow"; permisos pobres |
| **Zoho / Cin7** | Baratos | Sin bins reales; WMS superficial; reportes pobres |
| **ERPNext** | Open source, reglas de acomodo | Capacidad por almacén, no por bin; sin picking guiado |
| **Aspel / CONTPAQi / Bind** | Contabilidad y facturación MX | No manejan ubicaciones ni flujos de almacén |
| **Royal 4 WISE** (llantas) | Alertas de antigüedad DOT, etiquetas de llanta y rin, RF de recepción, acomodo y cross-dock | Enfocado a EE. UU.; sin CFDI ni Carta Porte |

---

## 3. Qué define a un WMS "best-in-class" (28 capacidades)

| Proceso | Capacidad |
|---|---|
| Recepción | 1) Aviso anticipado (ASN) y citas de andén · 2) Recepción ciega o contra documento, por pieza o tarima · 3) Inspección y cuarentena automática · 4) Cross-dock |
| Acomodo | 5) Reglas de ubicación (zona, ABC, peso, volumen, lote) · 6) Acomodo dirigido con override y motivo |
| Inventario | 7) Lote, serie y caducidad con FIFO/FEFO · 8) Estados y bloqueos (daño, garantía, retención) · 9) Auditoría completa de quién, qué y cuándo · 10) Multi-almacén |
| Reabasto | 11) Mín/máx, por demanda y "top-off" de cara de picking |
| Picking | 12) Oleadas y modo sin oleada · 13) Por lote, zona, cluster y carro · 14) Entrelazado de tareas · 15) Ruta óptima · 16) Voz y pick-to-light (opcional) |
| Empaque | 17) Verificación por escaneo, sugerencia de caja y etiquetas |
| Embarque | 18) Andén, carga por ruta con verificación, manifiesto |
| Devoluciones | 19) RMA con disposición guiada |
| Conteo | 20) Cíclico por ABC, por excepción y ciego, con reconteo automático y umbrales de aprobación |
| Mano de obra | 21) Productividad real contra estándar · 22) Gamificación · 23) Pronóstico de personal |
| Optimización | 24) Slotting con tareas de reacomodo · 25) Orquestación de robots (no aplica a MNI hoy) |
| Analítica | 26) Tableros en vivo · 27) IA que explica y recomienda |
| Administración | 28) Configuración sin código, roles granulares, actualizaciones que no rompen |

---

## 4. Debilidades del mercado que nuestro WMS debe evitar

1. **Costo y TCO**: licencias altas y módulos que no se usan. → Construimos solo nuestros flujos reales.
2. **Implementaciones de 6–18 meses**. → Fases cortas con un piloto en una sucursal.
3. **Configuración monstruosa** (cientos de parámetros). → Reglas mínimas y legibles.
4. **Pantallas RF anticuadas, texto pequeño y lentitud**: la queja número uno en SAP, Infor, Blue Yonder y Manhattan. → UX móvil moderna, una tarea por pantalla.
5. **Personalización que rompe actualizaciones**. → El código es nuestro.
6. **Reportes rígidos**. → SQL abierto y tableros propios.
7. **Escaneo web frágil con Zebra** (Odoo, Extensiv). → App nativa Flutter con DataWedge por *Intent*, ya resuelto en Escaner.
8. **Sin modo offline**: casi ninguno funciona sin red. → Cola local con reintentos idempotentes.
9. **Excepciones manuales** (faltantes, daños, devoluciones). → Diseñar las excepciones desde el día 1.

**Dónde sí aportan los líderes y nosotros arrancamos atrás**: slotting avanzado, mano de obra con estándares de ingeniería y automatización. Se atacan en fases tardías si el volumen lo justifica.

---

## 5. Lo específico de MNI (llantas, baterías, refacciones)

- **DOT como lote**: los últimos 4 dígitos son semana y año de fabricación (`2324` = semana 23 de 2024). Rotar por **FEFO según DOT**, no por fecha de recepción. Alertas de envejecimiento a 24, 36 y 60 meses (los fabricantes recomiendan revisar desde los 5–6 años; garantía típica de 5 años desde el DOT).
- **Juegos del mismo DOT**: reservar N piezas del mismo lote, o con diferencia máxima configurable, y avisar antes de partir el pedido. Guardar el DOT vendido para garantías y recalls.
- **Búsqueda por medida**: normalizar `205/55R16 91V` (ancho, serie, rin, carga, velocidad) y aceptar `2055516`, `205 55 16`, `205/55/16`.
- **Varios códigos por artículo**: clave `almcve`, MSPN/CAI `almnpart`, código de barras UPC/EAN `almcbar`. Reimprimir la etiqueta cuando la original falte.
- **Reglas físicas (USTMA)**: tarima o rack, nunca en el piso; sin sol, ozono ni solventes. **Baterías en carga lejos de las llantas** (por el ozono).
- **Baterías**: UN2794 Clase 8, NOM-002-SCT-SEMAR-ARTF/2023, `MaterialPeligroso` en Carta Porte. El casco usado es residuo peligroso con plan de manejo. **Flujo de cascos**: SKU propio, acopio separado, saldo adeudado al proveedor, lotes de devolución y conciliación de la nota de crédito.
- **Garantías**: RMA con inspección (DOT, profundidad, daño), cuarentena, dictamen del proveedor y nota de crédito o reemplazo.
- **Multi-sucursal**: traspasos con estado **en tránsito** (visible, no disponible), recepción por escaneo con diferencias, rutas a talleres con evidencia de entrega y recolección de cascos y garantías.
- **Fiscal (validar con contador)**:
  - Traspaso propio en vehículo propio: CFDI tipo T con Carta Porte 3.1, salvo trayectos sin tramo federal de más de 30 km (regla 2.7.1.9 de la RMF).
  - Art. 28 del CFF y art. 33 del Reglamento: kardex de movimientos con existencias al inicio y fin de mes.
  - Anexo 24 no aplica sin IMMEX.

---

## 6. KPIs objetivo

| KPI | Referencia | Fuente |
|---|---|---|
| Exactitud de surtido | ≥ 99.68 % (best-in-class) | WERC 2025 |
| Dock-to-stock | < 3.5 h | WERC 2025 |
| Líneas por persona-hora | ≥ 70 (la llanta pesa, ajustar) | WERC 2025 |
| Uso de capacidad | ≥ 90 % | WERC 2025 |
| Exactitud de inventario (IRA) | ≥ 98–99 % | Meta de industria (no verificada) |
| Fill rate | ≥ 97 % | Meta de industria (no verificada) |
| **Propios MNI** | % de inventario con DOT > 36 meses · % de juegos con el mismo DOT · cascos adeudados · días para cerrar una garantía · traspasos en tránsito > 48 h | — |

---

## 7. Patrones UX de las mejores pantallas móviles

1. Escanear primero; casi nada se teclea; la cantidad viene por defecto.
2. Una tarea por pantalla, con la instrucción grande arriba: **ubicación → artículo → cantidad**.
3. Validación inmediata con color, sonido y vibración.
4. Botones grandes para usar con guantes y atajos para el gatillo físico.
5. Excepciones en 1–2 toques con motivo.
6. "Siguiente tarea" automática con progreso (3 de 12).
7. Tolerancia a zonas sin Wi-Fi.
8. Imprimir etiquetas desde el mismo flujo.
9. Menú por rol.
10. Indicador discreto de productividad para el operador.

---

## Fuentes
- Gartner MQ 2025: https://www.gartner.com/en/documents/7780053 · Blue Yonder: https://blueyonder.com/blog/2025/blue-yonder-named-a-leader-for-the-14th-consecutive-time-in-the-2025-gartner-magic-quadrant-for-wms · SAP: https://news.sap.com/2025/05/sap-leader-gartner-magic-quadrant-warehouse-management-systems/ · Oracle: https://www.oracle.com/in/news/announcement/oracle-named-a-leader-in-2025-gartner-magic-quadrant-for-warehouse-management-systems-2025-05-22/ · Manhattan: https://www.nasdaq.com/press-release/manhattan-associates-celebrates-seventeenth-consecutive-year-leader-gartnerr-magic · Infios: https://www.infios.com/en/knowledge-center/supply-chain-resources/gartner-magic-quadrant-wms-2025
- Reseñas: https://www.g2.com/products/manhattan-active-warehouse-management/reviews · https://www.g2.com/products/blue-yonder-warehouse-management/reviews · https://g2.com/products/sap-extended-warehouse-management/reviews · https://g2.com/products/oracle-oracle-warehouse-management-cloud/reviews · https://www.g2.com/products/infios-wm/reviews · https://www.infotech.com/software-reviews/products/infor-wms · https://www.g2.com/products/microsoft-dynamics-365-supply-chain-management · https://www.g2.com/products/logiwa-wms/reviews · https://www.capterra.es/software/114409/easy-wms · https://www.capterra.com/p/123794/Fishbowl/reviews · https://www.capterra.com/p/86175/3PL-Warehouse-Manager/reviews/
- Docs: https://www.manh.com/products/order-streaming · https://docs.oracle.com/en/cloud/saas/warehouse-management/25a/owqup/what-are-quarterly-updates.html · https://learn.microsoft.com/dynamics365/supply-chain/warehousing/control-warehouse-location-directives · https://www.odoo.com/documentation/18.0/applications/inventory_and_mrp/barcode/setup/hardware.html · https://docs.frappe.io/erpnext/user/manual/en/putaway-rule · https://www.mecalux.com/clients/productos-carey-mexico-easy-wms
- México: https://www.comparasoftware.com/gestion-de-almacenes-wms
- Llantas: https://www.ustires.org/sites/default/files/Tire%20Storage%20Recommendations.pdf · https://www.mecalux.com/blog/successful-tire-storage · https://www.ecfr.gov/current/title-49/subtitle-B/chapter-V/part-574/section-574.5 · https://www.tirerack.com/tires/tiretech/techpage.jsp?techid=11 · https://www.moderntiredealer.com/articles/24103-royal-4-offers-warehouse-management-software
- Baterías y cascos: https://platiica.economia.gob.mx/wp-content/uploads/sites/2/PDF_Normas_Publicas/NOM-002-SCT-SEMAR-ARTF-2023.pdf · https://gonher.com.mx/wp-content/uploads/2019/09/Manual_de_Manejo_de_Acumuladores_Usados_OCTUBRE_2018.pdf · https://www.spscommerce.com/community/articles/core-return-program-for-auto-parts-suppliers-who-want-their-deposits-back
- Fiscal: https://www.bbva.com/es/mx/empresas/carta-porte-3-1-que-es-quien-debe-emitirla-y-como-cumplir-con-sus-requisitos/ · https://www.cemefi.org/wp-content/uploads/2023/01/2023_Cemefi_LegalyFiscal_Preguntas_frecuentes_CartaPorte.pdf · https://mley.mx/Reg_CFF/articulo/33/
- Zebra: https://techdocs.zebra.com/datawedge/latest/guide/faq/ · https://developer.zebra.com/content/inconsistent-keyevent-behavior-zebra-scanner-running-android-81-and-flutter
- KPIs: https://www.yale.com/globalassets/coms/yale/north-america/documents/white-papers/snack-drawer/YALE-1520_WERC-DC-Metrics-infographic.pdf
- Proyectos a la medida: https://www.scmr.com/article/how-far-should-you-go-in-customizing-your-wms · https://tompkinsinc.com/post/navigating-the-pitfalls-of-a-warehouse-management-system-implementation-part-one
