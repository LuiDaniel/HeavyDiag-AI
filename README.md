# HeavyDiag AI — v0.3.0

Aplicación de diagnóstico de maquinaria pesada (excavadoras CAT 320C L y 329E) para Windows y, después, Android.
Funciona sin internet; la IA es opcional.

| Entrega | Fase | Qué es |
|---|---|---|
| `app/` | **03 · Importación inteligente** | La app de escritorio real: guarda máquinas, documentos, casos y mediciones en SQLite; lee el texto de cada página de los manuales (con OCR en escaneos), propone modelo y tipo con la página y la frase que lo respaldan, y reconoce nuevas revisiones. |
| `prototipo/` | 01 · Interfaz | El prototipo visual con datos ficticios, como referencia de diseño. |

HeavyDiag es un **programa de escritorio de Windows** (ventana propia, sin navegador ni servidor). Electron solo es el motor por dentro de esa ventana: la app guarda sus datos en tu computadora y funciona sin internet.

## Abrir el programa
Doble clic en **`app\dist\HeavyDiag AI-win32-x64\HeavyDiag AI.exe`**. Esa carpeta es el programa completo: puedes copiarla a otra computadora con Windows 10/11 de 64 bits y abrirlo igual (no necesita Node ni nada instalado).

Para volver a generar el programa después de cambiar el código:

```powershell
cd app; npm run empaquetar
```

Pendiente para la fase 10: icono propio, instalador con acceso directo en el menú Inicio y firma digital (hoy Windows puede mostrar “Windows protegió su PC” la primera vez: **Más información → Ejecutar de todas formas**).

## Para desarrollar
Requiere Node.js 22.13 o superior. La primera vez instala las dependencias del proyecto (solo dentro de `app/`, nada global):

```powershell
cd app; npm install
```

Abrir el programa desde el código, sin empaquetar:

```powershell
cd app; npm start
```

La app arranca vacía con **Primeros pasos**: escribe tu nombre, agrega una máquina e importa un manual.
Los datos quedan en `%LOCALAPPDATA%\HeavyDiag\heavydiag.db`; los originales y respaldos, en `Documentos\HeavyDiag AI\`.

Pruebas automáticas del núcleo (33, con archivos sintéticos generados en la prueba):

```powershell
cd app; npm test
```

Modo navegador **solo para revisar la interfaz durante el desarrollo** (no es la app; no abre originales ni exporta PDF) (usa una base aparte en `app\.dev-data`, escucha solo en esta computadora):

```powershell
cd app; npm run web
```

y entra a http://127.0.0.1:5180.

## Qué funciona y qué no (v0.3)
- **Funciona:** máquinas por PIN, modelos y variantes; importar PDF, imágenes, DOCX y TXT con SHA-256, duplicados y errores aislados; **extracción del texto de cada página** y **OCR en español e inglés** para escaneos e imágenes, todo sin conexión y sin congelar la ventana; clasificación automática **con evidencia** (página + frase) que queda “por confirmar”; documentos multimodelo; alta de un modelo nuevo solo si el documento nombra fabricante, tipo de equipo y modelo; series detectadas solo como candidatas; **nuevas revisiones** de una misma publicación sin perder las anteriores; reprocesar y cancelar la lectura; visor del texto por página; clasificar con auditoría; abrir el original; casos de diagnóstico con notas, códigos y mediciones (con confirmación de seguridad); informe PDF; asistente en modo manual; respaldo diario, **copia automática antes de actualizar la base** y restauración verificada; tema claro/oscuro; vista celular.
- **Marcado como pendiente en la app:** búsqueda dentro del texto de los manuales y códigos DTC indexados (04), IA en línea con clave segura (05), motor de hipótesis (06), visor de diagramas (07).
- **Nota sobre el OCR:** el texto reconocido puede tener errores; la app muestra su confianza y nunca lo usa como dato verificado. Ningún valor técnico se toma del OCR sin compararlo con el original.

## Contenido

| Ruta | Qué es |
|---|---|
| `app/` | App de escritorio (Electron + SQLite). Estructura en [docs/ARQUITECTURA.md](docs/ARQUITECTURA.md). |
| `prototipo/` | Prototipo visual de la fase 01 (abrir `prototipo/index.html`). |
| `capturas/` | Capturas de la app en Windows (v0.2 y `v03-exe-*`: el programa empaquetado con documentos sintéticos). |
| `docs/PLAN.md` | Fases, estado actual y funciones agregadas. |
| `docs/ARQUITECTURA.md` | Tecnología en uso, estructura del código, flujo de importación, IA y privacidad. |
| `docs/BASE_DE_DATOS.md` | Base SQLite tabla por tabla, migraciones, ubicación en disco, respaldo. |
| `docs/schema.sql` | Esquema completo de referencia. |
| `docs/DISENO.md` · `docs/PANTALLAS.md` | Sistema de diseño y pantallas. |
| `docs/DECISIONES.md` | Decisiones (D01–D28) y pendientes. |
| `CHANGELOG.md` | Historial de versiones. |
| `kit_original/` | El kit preparado en ChatGPT, sin cambios. |

## Siguiente fase
**04 · Biblioteca y buscador universal**: buscar dentro del texto ya extraído (FTS5) con cita de publicación, revisión y página; abrir el original en la página exacta; filtros por modelo, tipo y sistema; códigos DTC indexados desde los documentos.
