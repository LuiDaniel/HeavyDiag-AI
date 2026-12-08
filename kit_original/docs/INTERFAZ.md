# Diseño de interfaz Windows
Referencia: `referencia/interfaz_aprobada.webp`, específicamente la ventana HeavyDiag AI contenida en la captura, no el navegador circundante.

Colores: fondo #11151A, lateral #191E25, panel #222932, acento #F2BD2B, texto #E8EDF2, correcto #5BCF97. Segoe UI o Inter, iconos lineales, contraste legible, foco de teclado visible, botones compactos, navegación lateral contraíble. Ventana redimensionable; probar 1366x768 y pantallas grandes. Tema claro opcional posterior. No replicar el botón excesivamente grande de la maqueta.

| Vista | Elementos y flujo |
|---|---|
| Inicio | Buscador universal, contadores reales, estado local/online, máquinas recientes, nuevo diagnóstico, importar, continuar caso. |
| Maquinaria | Filtro marca/tipo/modelo; ficha con variantes y series, documentación, sistemas y casos; alta y edición. |
| Importar | Arrastrar y soltar, seleccionar archivos/carpeta, cola y progreso por archivo, errores, duplicados, candidatos de modelo/tipo/serie, revisión y corrección. |
| Biblioteca | Árbol de navegación lógico, filtros, resultados con fragmentos y páginas, abrir original, etiquetas de aplicabilidad/revisión; estados vacíos útiles. |
| Diagnóstico | Máquina, serie, modo síntoma/código/combinado; sesiones guardadas; panel izquierdo contexto e hipótesis, centro conversación y mediciones, derecho evidencia documental; paneles ajustables. |
| Códigos DTC | Búsqueda exacta y protocolo, módulo, aplicabilidad, fuentes. No inventar catálogo inicial. |
| Diagramas | Visor PDF/imágenes, zoom, rotación, página, búsqueda de texto si indexado; trazado automático posterior. |
| Asistente IA | Consulta libre con contexto de máquina, fuentes, modo online/manual, indicación de qué datos se envían. |
| Historial | Filtrar sesiones, distinguir abiertos/no resueltos/verificados, retomar caso. |
| Informes | Vista previa, exportar PDF, distinguir pruebas realizadas de sugeridas. |
| Configuración | Ruta biblioteca, respaldo, estado IA, credenciales seguras, privacidad, versión. |

Criterios UX: importar desde Inicio en un acceso; buscar desde cualquier módulo; abrir página original desde resultado; corregir clasificación desde la cola o biblioteca; preservar contexto de máquina al cambiar módulos. No exigir rellenar todos los metadatos manualmente antes de importar. Estados de carga, vacío, éxito, error y ausencia de red comprensibles. Mostrar estado real de IA, no un indicador fijo "online" u "offline".
