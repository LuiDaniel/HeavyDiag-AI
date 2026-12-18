# Pantallas del prototipo

Leyenda: ✅ funciona en el prototipo · 🔸 simulado (se ve, pero el resultado es de ejemplo) · ⏳ etiquetado como pendiente.

## Elementos comunes
- **Barra de título** (estilo Windows 11): logo, ruta actual, búsqueda universal, estado real de red ✅ y de IA ✅, controles de ventana 🔸 (avisan que funcionarán en la app real).
- **Barra lateral** contraíble ✅ con contadores (casos abiertos, documentos por revisar) y la **máquina activa** ✅ (cambiarla conserva el contexto en todos los módulos).
- **Barra de estado**: base local, documentos, red, IA, versión.
- **Búsqueda universal** (Ctrl K o `/`) ✅: módulos, máquinas, texto dentro de manuales, códigos y sesiones; teclado completo.
- **Celular**: barra de pestañas inferior + “Más” en hoja deslizable ✅ (arrastrar para cerrar con física de resorte).
- Botón **Escritorio / Celular** arriba a la derecha (solo en el prototipo) para ver ambas versiones.

## 1. Inicio
Saludo con fecha, buscador grande, accesos rápidos (Nuevo diagnóstico, Importar manual, Abrir biblioteca), tarjeta **Continuar caso** con progreso por pasos, contadores, máquinas, actividad reciente, **Estado del sistema** y **Requiere tu atención**.

## 2. Maquinaria
Lista filtrable de modelos ✅ → ficha con ilustración, variantes y rangos de serie (marcados *Sin verificar* hasta tener fuente), sistemas, máquinas por PIN (elegir activa ✅), documentación y casos. Agregar modelo/máquina 🔸.

## 3. Diagnóstico
Tres paneles (contexto · pasos · evidencia), o pestañas en ventanas angostas y celular ✅.
- Contexto: máquina, aviso de serie sin verificar, modo Síntoma/Código/Combinado ✅, hipótesis con ponderación orientativa, otras sesiones.
- Pasos: conversación con el técnico; pasos realizados/en curso/sugeridos. **Bloque de seguridad**: la medición queda bloqueada hasta confirmar ✅. Registro de mediciones ✅. Mensaje **“Sin valor esperado”** cuando no hay evidencia.
- Evidencia: citas con documento, revisión, página y advertencias de aplicabilidad; “Abrir” lleva a la página ✅.

## 4. Biblioteca
Árbol por modelo, tipo y estado ✅; búsqueda de texto dentro de las páginas con resaltado ✅; resultados con documento, revisión, página, estado y modelos; abrir página 🔸 (vista previa); **Clasificar/Corregir** ✅ (actualiza estado y modelos en la sesión).

## 5. Códigos DTC
Búsqueda exacta ✅, filtro por módulo ✅, tabla con fuente y página. Si el código no está en ningún documento: estado vacío que **no adivina** su significado. Los códigos de ejemplo llevan prefijo `DEMO`.

## 6. Diagramas
Miniaturas de páginas, zoom (botones y rueda) ✅, rotación ✅, arrastrar para mover ✅, ajustar ✅, búsqueda de componentes que resalta en el plano ✅ (prueba “fusible” o “relé”). “Trazar circuito” ⏳ (v0.3). El diagrama es ficticio.

## 7. Importar
Arrastrar y soltar / archivos / carpeta ✅. Botón **Probar con archivos de ejemplo** ✅ (crea 4 archivos: 2 válidos, 1 duplicado con otro nombre, 1 dañado).
Tubería por archivo: **Validar ✅ (real) → SHA-256 ✅ (real) → Extraer texto 🔸 → Clasificar 🔸 → Indexar 🔸**. Duplicado exacto ✅, error aislado con Reintentar ✅, Cancelar ✅, candidato con evidencia y fuerza; Aceptar / Corregir ✅.

## 8. Asistente IA
Modos: Desactivado · Manual · En línea · Local (⏳ v0.4) ✅.
- Manual: arma la consulta con el contexto elegido, botón Copiar ✅, campo para pegar la respuesta de ChatGPT ✅ (queda “no verificada”).
- En línea: **vista previa obligatoria** de todo el texto que saldría ✅; respuesta 🔸 simulada.
- Panel lateral: qué contexto incluir ✅, aviso de privacidad, fuentes locales relacionadas.

## 9. Historial
Filtros Todos/Abiertos/No resueltos/Verificados con conteo ✅; tabla que se apila en celular; retomar caso ✅.

## 10. Informes
Lista de sesiones ✅ → informe en papel: datos de máquina, pruebas con estado **Realizada/Pendiente/Sugerida**, evidencia, conclusión, pie con advertencias. Copiar texto ✅; Exportar PDF ⏳.

## 11. Configuración
Agrupada estilo Apple: biblioteca (carpeta 🔸, OCR ✅ (español + inglés, sin conexión), reindexar 🔸), respaldo (automático ✅, ahora 🔸, restaurar 🔸), IA (modo ✅, clave 🔸, consentimiento ✅, local ⏳), apariencia (tema oscuro/claro ✅, auditoría ✅), acerca de.

## Estados cubiertos
Vacío (cola, búsqueda sin resultados, código sin evidencia, sin casos), carga (pasos en curso con indicador), éxito (avisos), error (archivo dañado), sin red (chip y barra de estado cambian solos), IA no configurada.

## Qué se guarda
El prototipo recuerda en el navegador: máquina activa, vista Escritorio/Celular, tema, barra contraída, modo de IA e interruptores de configuración. Todo lo demás (importaciones, mediciones, correcciones) vive solo mientras la página está abierta.

## En la app v0.2 (`app/`)
Las mismas pantallas leen la base real. Diferencias con el prototipo:
- Sin datos de ejemplo: cada pantalla tiene su estado vacío con la acción para empezar.
- **Inicio** muestra “Primeros pasos” hasta tener técnico, máquina y documento; “Requiere tu atención” lista documentos por revisar, importaciones con error y la falta de respaldo.
- **Diagnóstico**: el panel de hipótesis indica que el motor llega en la v0.2 (fase 06); las mediciones muestran “sin valor esperado”.
- **Biblioteca**: busca por título y nombre de archivo; la búsqueda en el texto de las páginas se indica como fase 04.
- **Códigos DTC** y **Diagramas**: estado vacío honesto; los esquemas se abren en el visor de PDF del sistema hasta la fase 07.
- **Asistente**: modos Desactivado y Manual; En línea (fase 05) e IA local (v0.4) marcados como pendientes.
- **Configuración**: rutas reales, comprobar integridad, respaldo y restauración.

## En la app v0.4
- **Biblioteca**: el buscador busca en el texto de todas las páginas ✅ (sin acentos, “frases”, OCR) y después por título ✅; cada resultado muestra documento, revisión, publicación y página impresa/PDF con el extracto resaltado ✅; **Abrir en pág. N** ✅ (ventana de solo lectura), **Ver texto** ✅ y **Citar en un caso** ✅; el árbol filtra también la búsqueda ✅; “Incluir revisiones anteriores” ✅. Filtro por sistema ✅ (árbol “Por sistema”; en “Ver texto” se confirman, quitan o agregan los sistemas de la página).
- **Códigos DTC**: códigos escritos en los manuales ✅, agrupados, con cada aparición, revisión y página; filtro por modelo ✅; estado vacío que no adivina significados ✅.
- **Diagnóstico**: el código registrado indica si aparece en un documento ✅ (con aviso si el documento no es del modelo); **Buscar en los manuales** y citar ✅; quitar una cita ✅.
- **Informes**: fuente de cada código y **Fuentes citadas** ✅.
- **Configuración**: reindexar → **Reconstruir** ✅.
- **Búsqueda universal (Ctrl K)**: grupo “En el texto de los manuales” ✅.
