# Primera instrucción para Codex

Lee AGENTS.md, docs/ALCANCE.md, docs/INTERFAZ.md y docs/ACEPTACION.md. Inspecciona la referencia visual. Revisa el entorno Windows y cualquier código en legacy/ sin modificarlo. Si falta el piloto HTML, documenta ese hecho y continúa con una base nueva. Verifica la disponibilidad de Flutter, Dart, Git y compilador Windows; no instales herramientas globalmente sin autorización. Explica y registra la arquitectura elegida, las dependencias y licencias.

## Hito 1 — cimientos de escritorio
1. Inicializa control de versiones local si procede y registra el estado de partida.
2. Implementa ventana real Windows, tema y menú de la referencia, navegación, Inicio, Maquinaria, Biblioteca e Importar como primeras vistas. Las funciones pendientes se rotulan como tales.
3. Implementa SQLite con migración inicial, repositorios y almacenamiento configurable; catálogo persistente y estados vacíos reales.
4. Implementa una primera ruta vertical: importar un PDF con texto, guardar original/hash, extraer texto por página, registrar metadatos y candidato de modelo, mostrar en biblioteca, buscar texto y abrir PDF. Si una dependencia no está disponible, informa el bloqueo y completa el resto sin fingir resultados.
5. Ejecuta análisis estático, tests y compilación disponibles; registra comandos, resultados, limitaciones y ruta exacta del ejecutable si existe. Incluye instrucciones para reproducir. Entrega un resumen de cambios y capturas de la interfaz real si puedes obtenerlas.

No avances al motor diagnóstico complejo ni a la IA online antes de que el usuario pruebe esta ruta vertical. En el hito 2 se ampliarán OCR, importación masiva, clasificación y correcciones; en el hito 3, sesiones, informes y asistencia online opcional. Mantén CHANGELOG.md y docs/DECISIONES.md actualizados. No uses manuales reales en repositorios remotos. No declares listo algo no probado.
