# Criterios de aceptación — ejecutar y documentar
No son resultados de pruebas. Guardar evidencia de ejecución y entorno (SO, CPU, RAM, versiones); marcar pendiente cuando no pueda verificarse.

| ID | Prueba | Resultado exigido |
|---|---|---|
| T01 | Abrir en Windows 11 x64 | Inicio funcional sin errores; verificar compilación en Windows. |
| T02 | Navegar a 1366x768 y pantalla grande | Menú legible, sin desbordamientos ni botones falsamente activos. |
| T03 | Importar PDF con texto e imagen escaneada | Originales preservados, extracción/OCR según capacidad, estados reales. |
| T04 | Importar mismo archivo con nombre distinto | Duplicado exacto detectado por hash. |
| T05 | Documento nuevo modelo con evidencia explícita | Alta automática y asociación provisional o validada según evidencia. |
| T06 | Documento ambiguo o multimodelo | Revisión pendiente o múltiples asociaciones; no adivinar serie. |
| T07 | Corregir una clasificación | Biblioteca e índice actualizados sin duplicar original. |
| T08 | Nueva revisión | Revisión anterior conservada; referencias históricas intactas. |
| T09 | Buscar texto exacto/código en PDF | Resultado con documento, revisión y página; abrir página correcta. |
| T10 | Reiniciar aplicación | Datos y sesiones persistentes. |
| T11 | Desactivar red | Catálogo, biblioteca, importación local y búsqueda siguen funcionando. |
| T12 | Importación masiva, cancelación y archivo dañado | Interfaz utilizable, errores aislados, reintento seguro. |
| T13 | IA no configurada | No falla el programa; modo manual disponible. |
| T14 | IA configurada / rechazar envío | No enviar sin consentimiento; claves no aparecen en logs/repositorio. |
| T15 | Consultar especificación sin documento aplicable | Indicar falta de evidencia; no inventar valor. |
| T16 | Sesión, medición e informe | Persistencia y distinción entre realizado, sugerido y pendiente. |
| T17 | Copia y restauración | Recuperar base y originales con hashes correctos. |

P0: T01–T12. P1: T13–T17. Probar automatizadamente lo que sea posible; la revisión visual y aplicabilidad de manuales reales requieren evaluación humana. Los fixtures no prueban precisión documental en CAT real. Comparar la interfaz con captura y revisar con el usuario antes de ampliar funciones.
