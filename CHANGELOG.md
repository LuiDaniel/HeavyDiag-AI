# Cambios

## v0.5.0 — 2026-12-18
**Fase 05 · Asistente con IA** — consultar a una IA con el contexto del caso y los manuales, sin perder el control de lo que sale de la computadora.

### Agregado
- Modo **API o local** del asistente con proveedor elegible: **Anthropic (Claude)**, **OpenAI (ChatGPT)** o **cualquier servidor compatible con la API de OpenAI**, incluida una **IA local sin internet** (Ollama, LM Studio, llama.cpp) u otras IA en línea. Modelo y servidor editables en Configuración.
- **Clave en el Administrador de credenciales de Windows** (guardar y borrar desde Configuración); nunca en la base, el registro ni los errores.
- **Vista previa obligatoria**: se muestra el texto exacto (instrucciones, contexto del caso y fragmentos) con el proveedor, el modelo y si va por internet o se queda en tu red; **Enviar** o **Cancelar**.
- **Fragmentos de los manuales** (máx. 3, de las revisiones vigentes) con documento, revisión y página; también en el modo manual. Botones “Abrir” en la página y “Citar en el caso”.
- **Respuesta citada**: marcas `[F1]`…`[F3]`, fuentes citadas, avisos de citas inexistentes, de **valores sin fuente** y de consulta sin evidencia documental. Se guarda en el caso como nota “Asistente · no verificado”.
- Migración `0005_asistente_ia` (modelo, servidor, fragmentos y comprobaciones de cada envío).
- 10 pruebas nuevas (50 en total): T13, T14, T15, citas, recuperación limitada, OpenAI y servidor local, direcciones seguras y comprobación de valores.

### Cambiado
- Las casillas del formulario del asistente se ven en fila (antes se apilaban centradas).
- Configuración: “Pedir consentimiento” pasa a ser **siempre obligatorio** para el envío por API.

## v0.4.0 — 2026-12-07
**Fase 04 · Biblioteca y buscador universal** — encontrar cualquier cosa escrita en los manuales y llegar a su página.

### Agregado
- **Búsqueda en el contenido** (FTS5): palabras sin importar acentos ni mayúsculas, “frases exactas” y prefijos; las páginas escaneadas se buscan por su texto de OCR (marcadas con su confianza).
- Cada resultado indica **documento, revisión, número de publicación, página impresa y página del PDF**, con el extracto y los términos resaltados. Solo revisiones vigentes, salvo que se marque “Incluir revisiones anteriores”.
- **Abrir el original en la página exacta**: ventana propia de solo lectura con el visor de PDF del programa (sin acceso a archivos ni a la red); las imágenes se muestran directo y DOCX/TXT se abren con el programa de Windows.
- **Códigos DTC desde los documentos**: se reconocen literalmente CID/FMI (con o sin MID), SPN/FMI y EID; cada uno guarda la línea del documento como cita (página + texto). Se encuentran como los escribe el técnico: `168-03`, `CID 168 FMI 3` o `cid 0168 fmi 03`.
- Pantalla **Códigos DTC** real: agrupados por código, con cada aparición, su documento, revisión y página, filtro por modelo y botón “Abrir en pág.”.
- Diagnóstico: un código registrado muestra si **aparece en un documento** (texto literal, revisión y página) y avisa si ese documento no está asignado al modelo de la máquina; **Buscar en los manuales** desde el caso y **Citar en el caso** (solo se guarda texto que existe en la página); **Quitar** una cita en un caso abierto.
- El informe incluye la fuente de cada código y la sección **Fuentes citadas**.
- Búsqueda universal (Ctrl K): grupo “En el texto de los manuales”.
- Configuración → **Reconstruir índice de búsqueda** (y reconstrucción automática al actualizar la base y al restaurar un respaldo).
- Migración `0004_busqueda` (clave normalizada de los códigos).
- 7 pruebas nuevas (40 en total): T09 texto y código, T11 sin red, filtros y revisiones anteriores, reprocesar sin perder códigos ni vínculos con casos, citas literales y consultas seguras.

### Cambiado
- Al reprocesar un documento, los códigos que siguen en la misma página conservan su identidad (los casos que los usan no pierden el vínculo).
- Biblioteca: el buscador busca primero en el texto y después por título o nombre de archivo.

### Pendiente (marcado en la app)
- Filtro por sistema (hidráulico, eléctrico…): las páginas aún no tienen sistema asignado.
- La barra del visor de PDF muestra el nombre interno del archivo (su SHA-256); el título de la ventana indica el documento y la página.

## v0.3.0 — 2026-12-07
**Fase 03 · Importación inteligente** — la app lee el contenido de los documentos.

### Agregado
- Extracción de texto por página en un **hilo auxiliar** (la ventana no se congela): PDF con PDF.js, DOCX y TXT; páginas sin capa de texto e imágenes con **OCR (Tesseract, español + inglés)**, con su confianza. Funciona sin conexión: los datos de idioma vienen dentro del programa.
- Pipeline de importación de 7 pasos visibles: validar → SHA-256 → copiar original → registrar → **extraer texto** (con “OCR: página i de n”) → **clasificar** → **indexar** (páginas y fragmentos en FTS5).
- Clasificación con evidencia: tipo, idioma, número de publicación, revisión, modelos y series, cada uno con método, fuerza (débil/media/fuerte), página y frase literal.
- Documentos multimodelo (“Aplica a: …”) asociados como **provisionales** hasta que el técnico confirme; los ambiguos quedan “sin clasificar” pero consultables.
- Alta automática de un modelo **solo** si el documento escribe el fabricante y el tipo de equipo junto al modelo; queda “provisional · detectado en documento”, con su evidencia y auditoría.
- Series detectadas solo como candidatas “por confirmar”: nunca se crean rangos de serie solos.
- **Nuevas revisiones**: mismo número de publicación con otro contenido → se agrega al mismo documento, se decide la vigente comparando revisiones y las anteriores se conservan con sus páginas y referencias.
- Biblioteca: estado del texto (texto / OCR con confianza / sin texto / error), modelos “por confirmar”, evidencia citada, **Confirmar modelo**, **Reprocesar** y **Cancelar lectura**.
- Detalles del documento: revisiones (vigente e historial), clasificación automática completa y **visor del texto de cada página**.
- Reanudación: lo que quedó pendiente al cerrar la app se procesa al volver a abrirla.
- **Copia automática de la base antes de aplicar una migración** (`heavydiag.db.antes-de-migrar-vN-…`).
- Migración `0003_extraccion` (estado de procesamiento por revisión e índices).
- 14 pruebas nuevas (33 en total): T03, T05, T06, T07 ampliada, T08, T12 (PDF ilegible y cancelación durante OCR), reanudación, DOCX/TXT, OCR desactivado y respaldo previo a migrar.
- El programa empaquetado incluye las librerías de lectura y OCR (`npm run empaquetar`) y se verificó dentro del propio `.exe`.

### Cambiado
- Configuración → OCR ya está activo (español + inglés); si se desactiva, las páginas escaneadas quedan “sin texto”.
- Reprocesar nunca deshace una clasificación validada por el técnico.

## v0.2.0 — 2026-12-07
**Fase 02 · Base de datos persistente** — primera app de escritorio real (Windows).

### Agregado
- App de escritorio en `app/` (Electron 45.6.1) con la interfaz de la fase 01 conectada a una base **SQLite** local; arranca vacía con “Primeros pasos”.
- Migraciones numeradas (`0001` esquema, `0002` catálogo inicial: Caterpillar 320C L y 329E sin rangos de serie ni códigos).
- Catálogo persistente: modelos, variantes y máquinas con PIN único, horómetro y ubicación; máquina activa.
- Importación real: validar formato por contenido, SHA-256, duplicado exacto, copia verificada a la biblioteca, registro, candidatos de modelo/tipo por nombre (evidencia débil), cancelar, reintentar y recuperación tras cierre inesperado.
- Biblioteca: filtros por modelo, tipo y estado; clasificar con auditoría; aceptar modelo propuesto; detalles con SHA-256 e historial; abrir el original.
- Diagnóstico: casos por síntoma/código, notas, códigos (marcados “sin evidencia documental”), mediciones solo tras confirmar seguridad, cerrar/verificar con conclusión, reabrir.
- Informes con exportación a PDF; asistente en modo manual con respuesta guardada como “no verificada”.
- Configuración: técnico, carpetas de biblioteca y respaldos, comprobación de integridad, respaldo diario automático, respaldo manual y restauración verificada.
- 19 pruebas automáticas (`npm test`), incluidas T04, T07, T10, T12, T14, T15 y T17.
- Programa de Windows portátil: `app/dist/HeavyDiag AI-win32-x64/HeavyDiag AI.exe` (`npm run empaquetar`).
- Servidor de desarrollo `npm run web` (solo 127.0.0.1, base aparte; solo para revisar la interfaz).

### Corregido durante la fase
- SQLite no abría rutas de más de 260 caracteres en Windows (respaldo en carpeta profunda): ahora usa el prefijo `\\?\`.
- Las mediciones ya no interpretan `0.345` como 345.
- La cabecera del caso se acomoda con títulos largos.

### Pendiente (marcado en la app)
- Extracción de texto y OCR (03), búsqueda en contenido y códigos indexados (04), IA en línea (05), motor de hipótesis (06), visor de diagramas (07), respaldo previo a migraciones, instalador firmado (10).

## v0.1.1-prototipo — 2026-12-07
**Fase 01 · Interfaz** — prototipo visual interactivo.

### Agregado
- 11 pantallas: Inicio, Maquinaria, Diagnóstico, Biblioteca, Códigos DTC, Diagramas, Importar, Asistente IA, Historial, Informes, Configuración.
- Búsqueda universal (Ctrl K / `/`) sobre módulos, máquinas, texto de manuales, códigos y sesiones.
- Vista Escritorio (ventana Windows 11) y vista Celular (barra de pestañas, hojas deslizables con resortes).
- Importación con validación de formato y SHA-256 reales, detección de duplicados, errores aislados, reintentar y cancelar.
- Diagnóstico con bloqueo de seguridad antes de medir y aviso “sin valor esperado”.
- Asistente con modos desactivado/manual/en línea, vista previa obligatoria de lo que se envía.
- Visor de diagramas con zoom, rotación, arrastre y búsqueda de componentes.
- Tema claro opcional.
- Documentación: plan, arquitectura, base de datos (`schema.sql` validado), diseño, pantallas y decisiones.
