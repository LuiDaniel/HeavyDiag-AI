# Plan del proyecto — HeavyDiag AI

Aplicación de escritorio para Windows 11 (y luego Android) que ayuda a técnicos a diagnosticar maquinaria pesada, empezando por excavadoras Caterpillar 320C L y 329E. Funciona sin internet; la IA es opcional.

## Dónde estamos

| | Fase | Estado |
|---|---|---|
| 01 | Interfaz y estructura | ✅ Prototipo visual terminado |
| 02 | Base de datos persistente | ✅ App de escritorio con SQLite real, respaldo y restauración verificados |
| 03 | Importación inteligente de manuales | ✅ Texto por página, OCR español + inglés, clasificación con evidencia, multimodelo, nuevas revisiones |
| 04 | Biblioteca y buscador universal | ✅ Búsqueda en el texto con documento, revisión y página; abrir el original en la página; códigos DTC desde los documentos; citas en los casos |
| **05** | **Asistente conectado con IA** | ✅ **Claude, ChatGPT o cualquier API compatible con OpenAI (también IA local sin internet: Ollama, LM Studio); clave en el Administrador de credenciales de Windows; vista previa obligatoria; respuestas con citas de los manuales** (esta entrega; falta verificarla dentro del `.exe` en Windows 11) |
| 06 | Motor de diagnóstico | ⬜ Pendiente |
| 07 | Diagramas inteligentes | ⬜ Visor diseñado; trazado automático pendiente |
| 08 | IA local | 🟡 Ya se puede usar una IA local por servidor (Ollama, LM Studio) desde la fase 05. Pendiente: modelo integrado en el programa |
| 09 | Validación en campo | ⬜ Pendiente |
| 10 | Versión profesional Windows | ⬜ Pendiente |
| 11 | **Nueva:** App Android | ⬜ Pendiente (la interfaz ya está pensada para celular) |

## Fases en detalle

### 01 · Interfaz y estructura ✅
- 11 pantallas: Inicio, Maquinaria, Diagnóstico, Biblioteca, Códigos DTC, Diagramas, Importar, Asistente IA, Historial, Informes, Configuración.
- Búsqueda universal (Ctrl K) desde cualquier pantalla.
- Diseño adaptable: ventana Windows (1366×768 y mayores), ventana mediana y celular con barra de pestañas.
- Sistema de diseño documentado ([DISENO.md](DISENO.md)).
- **Entregable:** `prototipo/index.html`.

### 02 · Base de datos persistente ✅
- Esquema aplicado con **migraciones numeradas** (`app/src/core/migrations/0001…`, `0002…`), en transacción y registradas en `schema_migrations`.
- Repositorios: catálogo, documentos, sesiones, ajustes y auditoría; importador con cola cancelable y reintento.
- Almacenamiento configurable: carpeta de biblioteca y de respaldos elegibles en Configuración.
- Catálogo persistente: Caterpillar 320C L y 329E (piloto, sin rangos de serie hasta tener fuente), alta de modelos, variantes y máquinas por PIN único.
- Respaldo verificado (`VACUUM INTO` + originales con SHA-256 + `manifiesto.json`), automático cada 24 h, y restauración que guarda antes una copia de la base actual.
- La interfaz de la fase 01 conectada a datos reales en la app de escritorio.
- Pruebas automáticas: 19 (incluye T04, T07, T10, T12, T14, T15 y T17) — `npm test`.
- **Entregable:** el programa `app/dist/HeavyDiag AI-win32-x64/HeavyDiag AI.exe` (doble clic) y su código en `app/`.

### 03 · Importación inteligente ✅
- Cola no bloqueante, cancelable y **reanudable** (lo pendiente se procesa al reabrir); arrastrar y soltar, archivos y carpetas.
- SHA-256: duplicados exactos vs. **nuevas revisiones** de la misma publicación (la anterior se conserva con sus páginas y referencias).
- Extracción de texto por página en un hilo auxiliar: PDF.js para PDF, DOCX y TXT; **OCR con Tesseract (español + inglés)** para páginas escaneadas e imágenes, con confianza por página. Sin conexión.
- Candidatos de tipo, idioma, publicación, revisión, modelo y serie, cada uno con método, fuerza (débil/media/fuerte), página y frase. Ver D25.
- Alta automática de modelos solo con evidencia explícita (fabricante + tipo de equipo + modelo escritos en el documento), como provisional.
- Interfaz: 7 pasos con progreso real, estado del texto, evidencia citada, Confirmar modelo, Reprocesar, Cancelar lectura y visor de texto por página.
- Copia de seguridad automática de la base antes de cada migración.
- Pruebas: T03, T05, T06, T07, T08, T12 + reanudación, DOCX/TXT, OCR desactivado y migración (33 en total).
- **Entregable:** `HeavyDiag AI.exe` v0.3.0, verificado en Windows 11 con extracción y OCR dentro del programa empaquetado.

### 04 · Biblioteca y buscador universal ✅
- Índice FTS5 sin acentos; consultas siempre seguras (cada término entre comillas, “frases” y prefijo). Ver D29.
- Resultados con documento, revisión, publicación, página impresa y del PDF, extracto resaltado y origen del texto (OCR con confianza).
- Abrir el original en la página exacta, en una ventana de solo lectura (D31).
- Árbol por modelo/tipo/estado que también filtra la búsqueda; revisiones anteriores solo si se piden; reprocesar y **reconstruir el índice**.
- Códigos DTC reconocidos literalmente en los documentos, con clave normalizada y su página (D30); pantalla Códigos DTC real.
- En los casos: el código registrado muestra dónde aparece; buscar en los manuales y citar páginas (D32); fuentes citadas en el informe.
- Búsqueda universal Ctrl K con el texto de los manuales.
- Pruebas: T09, T11 + filtros, reproceso, citas y consultas seguras (40 en total).
- Pendiente: filtro por sistema (requiere asignar sistemas a las páginas).
- **Entregable:** `HeavyDiag AI.exe` v0.4.0, verificado en Windows 11: búsqueda, códigos y visor en la página dentro del programa empaquetado, y migración de una base v0.3.

### 05 · Asistente con IA ✅
- Proveedor reemplazable: desactivado, manual (copiar/pegar a ChatGPT), **Anthropic (Claude)**, **OpenAI (ChatGPT)** o **cualquier servidor compatible con la API de OpenAI**: IA local sin internet (Ollama, LM Studio, llama.cpp) u otras IA en línea (OpenRouter, Mistral, DeepSeek…). Modelo editable. Ver D35–D38.
- **Vista previa obligatoria**: se envía exactamente el texto mostrado (se congela con proveedor, modelo y servidor); cancelar no envía nada y queda registrado.
- **Claves en el Administrador de credenciales de Windows** (credencial genérica `HeavyDiag AI/<proveedor>`), nunca en la base, el registro de auditoría ni los mensajes de error.
- **Recuperación limitada**: máximo 3 fragmentos literales de las revisiones vigentes (primero la página de un código escrito en la pregunta), con documento, revisión y página. Se pueden abrir en la página y citar en el caso.
- La respuesta queda como nota **“Asistente · no verificado”** en el caso, con sus fuentes; avisa de citas inexistentes y de **valores con unidad que no aparecen en los fragmentos**. Sin fragmentos aplicables, la IA debe decir “Sin evidencia en los manuales indexados”.
- Cada envío guarda en `ai_exchanges` el texto exacto, el modelo, el servidor, los fragmentos y las comprobaciones (migración `0005`).
- Pruebas: T13, T14, T15 + citas, recuperación limitada, OpenAI y servidor local, direcciones seguras (50 en total).

### 06 · Motor de diagnóstico (v0.2)
- Sesiones por síntoma, código o combinado; pasos ordenados de menor a mayor esfuerzo.
- Reglas versionadas + ponderación de hipótesis; registro de mediciones y resultados.
- Confirmación de seguridad antes de procedimientos de campo.
- Informe PDF que separa realizado / sugerido / pendiente.
- Pruebas: T16.

### 07 · Diagramas inteligentes (v0.3)
- Visor con zoom, rotación, búsqueda de componentes.
- Circuitos eléctricos e hidráulicos como grafos: “trazar circuito” desde un componente.

### 08 · IA local (v0.4)
- Desde la fase 05 ya funciona una IA local mediante un servidor compatible (Ollama, LM Studio) en la misma computadora o la red, sin internet.
- Pendiente: modelo GGUF integrado en el programa (sin instalar nada aparte); paquetes offline de conocimiento.

### 09 · Validación en campo (v0.5)
- Casos reales verificados por técnicos; métricas de precisión por síntoma.

### 10 · Versión profesional Windows (v1.0)
- Instalador firmado, actualizaciones, rendimiento con bibliotecas grandes, accesibilidad completa.

### 11 · Android y expansión (v2.0)
- Misma base de código (Flutter), sincronización opcional entre PC y celular.
- Fotos desde la cámara adjuntas a la sesión; lectura de placas de PIN.
- Otras marcas y conexión con escáneres/VCI.

## Funciones nuevas que agregué al plan

| Función | Por qué | Fase |
|---|---|---|
| **Búsqueda universal Ctrl K** (módulos, máquinas, páginas de manuales, códigos, sesiones) | Un técnico debe encontrar todo desde cualquier lugar con el teclado. | 01 / 04 |
| **Códigos como los escribe el técnico** (`168-03` = `CID 0168 FMI 03`) | En campo se anota el código abreviado; debe encontrarse igual. | 04 |
| **Citar páginas en el caso** (solo texto literal) | La evidencia del diagnóstico queda trazable hasta la página, también en el informe. | 04 |
| **Máquina activa** visible siempre | El contexto de máquina se conserva entre módulos (criterio UX del kit). | 01 |
| **Seguridad antes de medir**: la medición se desbloquea solo tras confirmar | Exigido por el kit; además queda registrado quién confirmó. | 01 / 06 |
| **“Sin valor esperado”** explícito cuando falta evidencia | Evita que el técnico asuma un valor inventado (T15). | 01 / 06 |
| **Pestaña “Requiere tu atención”** en Inicio | Documentos sin clasificar o con aplicabilidad dudosa no se olvidan. | 01 |
| **Modo manual con ChatGPT** (copiar consulta → pegar respuesta) | Usa ChatGPT sin API ni automatizar la web; la respuesta queda marcada “no verificada”. | 05 |
| **Archivos de ejemplo** en Importar | Permite probar la cola sin manuales reales. | 01 |
| **Tema claro** opcional | Mejor lectura bajo sol directo en obra. | 01 |
| **Fotos adjuntas a la sesión** | Evidencia visual del técnico (conectores, placas). | 06 / 11 |
| **Hojas deslizables** en celular con física de resorte | Sensación nativa al pasar a Android. | 01 / 11 |

## Criterios de aceptación
Se mantienen T01–T17 del kit original ([kit_original/docs/ACEPTACION.md](../kit_original/docs/ACEPTACION.md)). El prototipo cubre visualmente T02, T04, T12, T13, T14, T15 y T16.

**Fase 02 — ejecutadas en Windows 11 con `npm test` (núcleo de la app real):** T04 duplicado con otro nombre, T07 corrección de clasificación con auditoría, T10 persistencia al reabrir, T12 archivo dañado aislado y reintento, T14 sin claves en la base, T15 sin valores esperados sin evidencia, T17 respaldo y restauración con hashes (y rechazo de un respaldo alterado). T01, T03, T05, T06, T08, T09, T11, T13 y T16 dependen de las fases 03–07.

**Fase 03 — ejecutadas en Windows 11 con `npm test` y repetidas dentro del `.exe` empaquetado:** T03 PDF con texto + página escaneada e imagen (texto, OCR con confianza, original intacto, indexado en FTS5), T05 modelo nuevo creado como provisional solo con fabricante y tipo escritos (y no creado sin ellos), T06 multimodelo en revisión, documento ambiguo “sin clasificar” y serie solo como candidata, T07 corrección y reproceso sin perder la decisión del técnico, T08 nueva revisión con la anterior conservada (y una revisión más antigua importada después no cambia la vigente), T12 PDF ilegible aislado y cancelación durante el OCR con reintento.

**Fase 04 — ejecutadas en Windows 11 con `npm test` y repetidas dentro del `.exe` empaquetado:** T09 buscar texto (sin acentos, frase exacta, página escaneada por OCR) y código (`168-03`, `CID 168 FMI 3`) → resultado con documento, revisión y página, y el visor abre esa página del original de esa revisión; T11 sin red: importar, leer, buscar y consultar códigos con toda conexión bloqueada (cero intentos). Además: filtros por modelo y tipo, revisiones anteriores, reproceso sin perder códigos ni vínculos, citas solo con texto literal.

**Fase 05 — `npm test` (núcleo, con red simulada; ninguna prueba usa internet ni claves reales):** T13 IA no configurada (la app y la búsqueda funcionan, el modo manual prepara la consulta, sin clave no se envía nada y no hay ninguna conexión), T14 rechazar el envío (sin confirmar o con otro texto no se envía; cancelar queda registrado; lo enviado es exactamente la vista previa; la clave solo va en la cabecera y no aparece en ningún archivo de datos ni en los errores), T15 sin documento aplicable (la consulta lo declara y los valores sin fuente se marcan). Pendiente: repetirlas en Windows 11 dentro del `.exe` con el Administrador de credenciales real.
