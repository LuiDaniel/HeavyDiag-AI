# Registro de decisiones

| # | Fecha | Decisión | Motivo |
|---|---|---|---|
| D01 | 2026-12-07 | El prototipo es **HTML + CSS + JS sin dependencias** (no Flutter todavía). | Objetivo de esta fase: ver cómo se verá. Se abre con doble clic, en cualquier navegador, y sirve de referencia exacta para implementar en Flutter. |
| D02 | 2026-12-07 | Se respetan los colores del kit (`#11151A`, `#191E25`, `#222932`, `#F2BD2B`, `#E8EDF2`, `#5BCF97`) y se añaden tonos intermedios y de estado. | Continuidad con la interfaz aprobada; más niveles para jerarquía. |
| D03 | 2026-12-07 | Estilo inspirado en Apple: materiales translúcidos, resortes, tipografía con tracking por tamaño, configuración agrupada. | Pedido del usuario. Se mantiene el carácter industrial. |
| D04 | 2026-12-07 | El botón gigante “Iniciar diagnóstico” de la captura se reemplaza por accesos rápidos compactos y una tarjeta “Continuar caso”. | El kit pide no replicar el botón excesivamente grande. |
| D05 | 2026-12-07 | Diseño adaptable por **container queries** (ancho de la ventana, no de la pantalla). | Permite previsualizar celular dentro de la página y prepara Android. |
| D06 | 2026-12-07 | Todos los datos de ejemplo son **ficticios y marcados** (PIN `DEMO-…`, códigos `DEMO-…`, “texto sintético de prueba”, diagrama ficticio). | Regla del kit: nunca inventar pines, códigos, tensiones ni procedimientos reales. |
| D07 | 2026-12-07 | Validación de formato y **SHA-256 reales** en la importación del prototipo; extracción y clasificación simuladas. | Demostrar el flujo real de duplicados sin necesitar backend. |
| D08 | 2026-12-07 | La clasificación por nombre de archivo se marca como **evidencia débil → revisión pendiente**. | Nunca inferir modelo/serie solo del nombre comercial. |
| D09 | 2026-12-07 | Ilustraciones de excavadora propias en SVG, sin logotipos de marca. | Identidad visual sin usar marcas registradas. |
| D10 | 2026-12-07 | ~~Se propone Flutter + SQLite/FTS5; Tauri como alternativa.~~ **Reemplazada por D13.** | Se evaluó en el equipo Windows (fase 02). |
| D11 | 2026-12-07 | Esquema de base de datos con restricciones que **impiden** guardar valores esperados o códigos sin fuente. | Hacer cumplir las reglas de evidencia desde la base, no solo desde la interfaz. |
| D12 | 2026-12-07 | No se pudo recuperar el piloto HTML anterior (`legacy/` vacío). Se parte de una base nueva. | Tal como indica el kit. |
| D13 | 2026-12-07 | La app de escritorio usa **Electron 45.6.1** con el SQLite integrado de Node (`node:sqlite`, SQLite 3.54 con FTS5). | Flutter para Windows exige instalar Visual Studio C++ Build Tools (instalación global de ~7 GB con permisos de administrador), y el kit prohíbe instalar herramientas globales sin autorización. Electron se instala solo dentro del proyecto (`npm install`), no necesita compilador ni módulos nativos y reutiliza la interfaz aprobada en la fase 01. |
| D14 | 2026-12-07 | El **núcleo** (`app/src/core`) es JavaScript sin dependencias de Electron. | Se prueba con `node --test`, lo usa también el servidor de desarrollo y se puede llevar a otra interfaz (Android) sin reescribir las reglas. |
| D15 | 2026-12-07 | Ventana aislada: `contextIsolation`, `sandbox`, sin `nodeIntegration`, CSP estricta, puente `preload` con lista cerrada de operaciones, navegación bloqueada y enlaces externos al navegador. | La interfaz nunca tiene acceso directo al disco ni a Node. |
| D16 | 2026-12-07 | Datos: base en `%LOCALAPPDATA%\HeavyDiag\heavydiag.db`; biblioteca y respaldos en `Documentos\HeavyDiag AI\` (visibles para el usuario). `HEAVYDIAG_DATA_DIR` agrupa todo en otra carpeta (pruebas, desarrollo, modo portátil). | La base es interna; los originales y respaldos deben ser fáciles de encontrar y copiar. |
| D17 | 2026-12-07 | Se corrigió la migración `0001` antes de publicarla: los pasos de importación incluyen `copiar` y `registrar`. | Todavía no existía ninguna base instalada; después de esta versión, cualquier cambio va en una migración nueva. |
| D18 | 2026-12-07 | En Windows, SQLite abre los archivos con el prefijo `\\?\`. | Sin él, SQLite falla con rutas de más de 260 caracteres (se detectó al respaldar en una carpeta profunda). |
| D19 | 2026-12-07 | Números locales: el horómetro acepta separador de miles (`1.234,5`); las **mediciones solo aceptan coma o punto decimal**. | Evita que una medición como `0.345 Ω` se lea como 345. |
| D20 | 2026-12-07 | La app real no trae datos de demostración: arranca vacía con “Primeros pasos”. Lo que aún no existe (motor de hipótesis, extracción de texto, búsqueda en contenido, visor de diagramas, IA en línea) se muestra **marcado con su fase**. | Regla del kit: no presentar controles inactivos como terminados. El prototipo de la fase 01 conserva sus datos ficticios. |
| D21 | 2026-12-07 | El programa se entrega como carpeta portátil `HeavyDiag AI-win32-x64` con `HeavyDiag AI.exe`, armada por `npm run empaquetar` con el motor de Electron ya instalado (distribución manual documentada por Electron). | Es un programa de escritorio: se abre con doble clic, sin Node, npm ni navegador, y sin descargar herramientas nuevas. El instalador firmado queda para la fase 10. |

## Pendientes abiertos
- Confirmar rangos de serie de 320C L y 329E contra documentación autorizada.
- Tecnología para Android (fase 11): reutilizar la interfaz y el núcleo (p. ej. Capacitor) o portar a Flutter con el mismo esquema.
- Respaldo automático **antes de aplicar una migración** (hoy existe el respaldo diario; el previo a migrar se agrega con la primera migración que cambie datos).
- Firmar el instalador de Windows (fase 10).
- Definir el proveedor de IA en línea (API oficial) y su costo.
- Conseguir manuales autorizados para pruebas reales (no se guardan en el repositorio).
