# Cambios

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
