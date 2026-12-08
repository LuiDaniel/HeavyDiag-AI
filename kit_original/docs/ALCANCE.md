# Alcance v0.1.1 — base funcional Windows

Estado: especificación de trabajo; no software compilado. Reemplaza la interfaz del piloto HTML portable, cuyo código está pendiente de localizar.

## Funciones y prioridades
| ID | Función | Prioridad |
|---|---|---|
| F01 | Navegación lateral, inicio, buscador universal, estados reales | P0 |
| F02 | Catálogo fabricante/modelo/variante y máquinas por PIN | P0 |
| F03 | Importar PDF e imágenes por archivo/carpeta, cola no bloqueante | P0 |
| F04 | Extracción texto/OCR, clasificación modelo/serie/tipo/idioma/revisión | P0 |
| F05 | Originales, SHA-256, revisiones y aplicabilidad muchos a muchos | P0 |
| F06 | Biblioteca y búsqueda FTS5 por contenido, página y filtros | P0 |
| F07 | Visor PDF/imágenes con zoom y navegación por página | P0 |
| F08 | Revisión/corrección de clasificación y reprocesamiento | P0 |
| F09 | Sesiones por síntoma/código, mediciones, historial | P1 |
| F10 | Asistente online opcional y modo de intercambio manual con ChatGPT | P1 |
| F11 | Informe PDF básico, respaldo/restauración local | P1 |
| F12 | Extensión a DOCX/HTML/TXT/TIFF según soporte probado | P1 |
| F13 | Motor causal, reglas adaptativas, circuitos como grafos | Próximas versiones |
| F14 | IA local (GGUF), paquetes offline, Android, VCI/escáneres y otras marcas | Próximas versiones |

## Flujo documental
Seleccionar → validar formato y tamaño → calcular hash → conservar original → extraer texto por página / OCR si procede → generar candidatos de clasificación con evidencia → crear o enlazar modelo si la identificación está respaldada → indexar → actualizar biblioteca → revisar aplicabilidad crítica. La clasificación puede quedar provisional, desconocida o validada; un documento desconocido sigue siendo consultable, pero no fundamenta automáticamente datos críticos. Un documento puede aplicar a varios modelos; nunca inferir una serie solo del nombre comercial. Mantener trabajo cancelable, reanudable, registro de errores y reindexación por documento. Diferenciar duplicado exacto de nueva revisión.

## Datos mínimos
UUID o identificadores estables, claves foráneas activadas y migraciones. Entidades: manufacturers, equipment_models, model_variants, serial_ranges, machines, documents, document_revisions, document_applicability, document_pages, document_chunks, classification_candidates, import_jobs, diagnostic_sessions, session_fault_codes, measurements, evidence_refs, reports, settings, audit_log. Documentos y revisiones separados; páginas contienen índice PDF y etiqueta impresa cuando exista. Cada candidato conserva evidencia, método y estado. Índice FTS sincronizado transaccionalmente. No almacenar manuales como BLOB por defecto: rutas relativas a biblioteca configurable y hash verificable. Respaldo consistente de base, originales y metadatos; índices reconstruibles. Versionar reglas y datos técnicos cuando se incorporen.

## Arquitectura
UI Flutter/Dart preferente; lógica de dominio separada de UI y almacenamiento; repositorios SQLite; importador auxiliar local; proveedor AI con modos none, manual, cloud y futuro local. Procesos pesados fuera del hilo de interfaz. API de IA no tiene acceso irrestricto a archivos; recuperación documental delimitada y consentimiento antes de enviar fragmentos. Sin red deben funcionar catálogo, importación local, búsqueda, visor y registro de casos; las funciones online deben indicar indisponibilidad sin perder datos. Mantener interfaces para futuros motores causal, reglas, grafos y scanner adapter.

## Piloto
CAT 320C L y 329E como primeros candidatos, a confirmar contra documentación disponible y rangos de serie. Casos de referencia: lectura de temperatura incorrecta y monitor apagado. No se incluyen manuales ni resultados reales en este paquete. Incorporar manuales autorizados desde el equipo del usuario. No confundir los datos de fixtures con información CAT auténtica.

## Evolución
v0.1.1 biblioteca/UX y sesiones iniciales; v0.2 motor híbrido de diagnóstico; v0.3 diagramas inteligentes eléctricos/hidráulicos; v0.4 IA local; v0.5 casos verificados y validación; v1.0 Windows offline estable; v2.0 Android y expansión multimarca/escáneres. Las versiones son hitos propuestos, no fechas ni resultados comprobados.
