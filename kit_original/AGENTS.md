# HeavyDiag AI — instrucciones permanentes

## Objetivo
Aplicación profesional de escritorio Windows 11 x64 para diagnóstico de maquinaria pesada, inicialmente Caterpillar. Producto final 100 % offline; en el piloto se admite IA online opcional. Android y otras marcas se posponen, pero el núcleo debe ser portable.

## Reglas no negociables
- Interfaz en español, tema industrial oscuro, navegación lateral clara y buscador universal. Tomar `referencia/interfaz_aprobada.webp` como referencia visual del programa (no copiar la interfaz del navegador ni de ChatGPT que aparece alrededor).
- Priorizar funciones reales y facilidad de uso; no simular datos ni presentar controles inactivos como terminados. Etiquetar explícitamente toda función pendiente.
- Nunca inventar pin, cable, código, tensión, presión, par ni procedimiento. Fuente trazable por publicación, revisión y página, con aplicabilidad a modelo/serie. Cuando falte evidencia, declarar incertidumbre. No confundir extracción automática con validación técnica.
- Mantener los originales intactos, deduplicar por SHA-256, controlar revisiones y permitir correcciones de clasificación. No borrar documentos ni diagnósticos sin autorización.
- Base local, biblioteca utilizable sin red. IA opcional, interfaz de proveedor reemplazable. No automatizar sesiones web de ChatGPT; API oficial configurable (facturación independiente), o intercambio manual de consultas. No almacenar claves en código, logs o Git; preferir almacenamiento seguro del sistema. No enviar documentación a terceros sin autorización expresa y mostrar qué contenido se envía.
- Antes de ejecutar procedimientos de campo, exigir las condiciones de seguridad documentadas y confirmación del técnico. No confundir hipótesis con diagnóstico confirmado.
- No incorporar manuales de terceros al repositorio ni redistribuirlos sin permiso. Utilizar fixtures sintéticos claramente etiquetados para tests.
- Conservar código anterior en `legacy/` si se proporciona. Auditar antes de decidir qué se reutiliza; no bloquear la nueva base si el anterior no está disponible.
- Trabajar por incrementos, pruebas y commits locales; registrar decisiones y pendientes. No efectuar acciones remotas ni destructivas sin autorización. No declarar compilación Windows verificada si no se ejecutó en Windows.

## Referencias y prioridad
Leer `docs/ALCANCE.md`, `docs/INTERFAZ.md` y `docs/ACEPTACION.md`. Empezar por hito 1 de `INICIO_CODEX.md`. Flutter/Dart + SQLite/FTS5 son propuestas preferentes, no dependencias ya verificadas. Comprobar entorno y justificar alternativas. Python/OCR/PDFium como componentes auxiliares según pruebas y licencias.
