# Arquitectura — HeavyDiag AI

## Vista general

```
┌──────────────── Interfaz (HTML · CSS · JS en ventana Electron aislada) ────────────────┐
│  Inicio · Maquinaria · Diagnóstico · Biblioteca · DTC · Diagramas · Importar ·   │
│  Asistente · Historial · Informes · Configuración · Búsqueda universal (Ctrl K)   │
└───────────────▲──────────────────────────────────────────────────▲───────────────┘
                │ casos de uso (sin dependencias de UI)            │ eventos de progreso
┌───────────────┴──────────────── Dominio ─────────────────────────┴───────────────┐
│ Catálogo · Documentos · Clasificación · Búsqueda · Sesiones · Informes · IA       │
│ Interfaces: DiagnosisEngine · RuleSet · CircuitGraph · AiProvider · ScannerAdapter │
└──────▲────────────────▲───────────────────▲──────────────────────▲───────────────┘
       │                │                   │                      │
┌──────┴──────┐  ┌──────┴───────┐  ┌────────┴────────┐  ┌──────────┴───────────┐
│ Repositorios│  │  Importador  │  │ Almacén archivos│  │  Proveedores de IA   │
│ SQLite+FTS5 │  │ (cola en el  │  │ Biblioteca por  │  │ none · manual · cloud│
│ migraciones │  │ proc. princ.)│  │ SHA-256         │  │ · local (futuro)     │
└─────────────┘  │ PDFium · OCR │  └─────────────────┘  └──────────────────────┘
                 └──────────────┘
```

## Tecnología (fase 03, en uso)

| Capa | Elección | Motivo |
|---|---|---|
| Ventana Windows | **Electron 45.6.1** (dependencia local del proyecto) | Sin instalaciones globales ni compilador; reutiliza la interfaz aprobada. Ver D13. |
| Interfaz | HTML + CSS + JS sin frameworks (`app/src/renderer`) | Es el prototipo aprobado, conectado a datos reales. |
| Base | **SQLite 3.54 + FTS5** vía `node:sqlite` (incluido en Electron/Node 24) | Un archivo, sin servidor, sin módulos nativos que compilar. |
| Hash | SHA-256 por streaming (`node:crypto`) | Archivos grandes sin cargarlos en memoria. |
| Informes | `printToPDF` de Chromium (A4) | PDF local, sin dependencias. |
| Texto de PDF | **PDF.js 6.5.438** (Apache-2.0), compilación `legacy` | JavaScript puro, sin compilar. Ver D22. |
| OCR | **tesseract.js 7.0.0** (WebAssembly, Apache-2.0) + datos spa/eng `4.0.0_best_int` incluidos | Sin conexión y sin descargas. Ver D23. |
| Páginas escaneadas a imagen | **@napi-rs/canvas 1.2.1** (MIT, binario precompilado) | Dibuja la página a 300 ppp para el OCR. |
| Hilo de extracción | `worker_threads` (`src/core/extract/worker.js`) | La ventana no se congela; cancelar termina el hilo. Ver D24. |
| Pruebas | `node --test` | Integrado; los PDF, imágenes y DOCX de prueba se generan sintéticos en la propia prueba. |

Previstas para fases siguientes (por comprobar en el equipo antes de fijarlas, regla del kit):

| Capa | Propuesta | Fase |
|---|---|---|
| Credenciales | `safeStorage` de Electron (DPAPI de Windows) | 05 |
| IA en línea | API oficial configurable, con `ConsentGate` | 05 |
| IA local | llama.cpp (GGUF) | 08 |
| Instalador | Instalador (NSIS) con icono propio, acceso directo y firma digital. Hoy: carpeta portátil con `HeavyDiag AI.exe` (`npm run empaquetar`) | 10 |

## Estructura del código

```
app/
  package.json            npm start · npm test · npm run web
  src/core/               núcleo sin Electron (se prueba con node --test)
    db.js                 abrir base, PRAGMAs, migraciones, transacciones anidadas
    migrations/           0001_esquema_inicial.sql · 0002_catalogo_inicial.sql · 0003_extraccion.sql
    system.js             ajustes (rechaza claves secretas) y auditoría
    catalog.js            fabricantes, modelos, variantes, máquinas
    documents.js          biblioteca, clasificación, candidatos
    importer.js           cola: validar → SHA-256 → duplicado → copiar → registrar → extraer → clasificar → indexar
    classifier.js         reglas puras: tipo, idioma, publicación, revisión, modelos, series (con evidencia)
    extract/index.js      lanza la extracción en un hilo; promesa cancelable
    extract/worker.js     PDF.js · OCR (Tesseract) · DOCX · TXT
    sessions.js           casos, notas, códigos, mediciones con seguridad
    backup.js             respaldo, verificación y restauración
    index.js              createCore(): une todo y expone la API
  src/main/               proceso principal: ventana, diálogos, IPC, PDF
  src/renderer/           interfaz (index.html, app.js, styles.css, app.css, icons.js)
  scripts/web.js          servidor SOLO de desarrollo (127.0.0.1) con la misma API
  test/core.test.js       pruebas del núcleo (fase 02)
  test/fase03.test.js     extracción, OCR, clasificación y revisiones
  test/fixtures.js        genera PDF, imágenes y DOCX sintéticos
```

## Módulos del dominio

| Módulo | Responsabilidad |
|---|---|
| `catalog` | Fabricantes, modelos, variantes, rangos de serie, máquinas. |
| `library` | Documentos, revisiones, páginas, aplicabilidad, apertura del original en página. |
| `importer` | Cola: validar → hash → duplicado/revisión → extraer/OCR → candidatos → indexar. Cancelable y reanudable. |
| `classification` | Reglas que generan candidatos con evidencia y fuerza; correcciones del usuario. |
| `search` | Consultas FTS5, filtros, búsqueda universal que combina catálogo + texto + códigos + sesiones. |
| `diagnosis` | Sesiones, hipótesis, pasos, seguridad, mediciones. `DiagnosisEngine` intercambiable (reglas hoy, causal mañana). |
| `reports` | Vista previa y PDF; separa realizado / sugerido / pendiente. |
| `ai` | `AiProvider` con modos `none/manual/cloud/local`; `ConsentGate` obligatorio antes de enviar. |
| `backup` | Copia consistente y restauración verificada. |
| `audit` | Registro de cambios sensibles. |

## Flujo de importación

```
Archivo ─► Validar (extensión, tamaño, firma %PDF) ─► SHA-256
        ─► ¿hash existe? ── sí ─► Duplicado exacto (no se copia)
                        └─ no ─► Copiar a Biblioteca/originales/<hash>
        ─► Extraer texto por página (o OCR si no hay capa de texto)
        ─► Candidatos: modelo · tipo · serie · idioma · revisión (con evidencia)
        ─► ¿misma publicación, otro hash? ─► Nueva revisión (la anterior se conserva)
        ─► Indexar (FTS5, transacción) ─► Biblioteca actualizada
```

La importación corre en el proceso principal con E/S asíncrona, archivo por archivo; la extracción de texto y el OCR corren en un **hilo auxiliar** por documento. La ventana recibe el progreso por eventos (`import:progress`, `import:job` y `doc:progress`, este último también al reprocesar o al reanudar lo pendiente al abrir la app). Si la lectura falla, el original ya está guardado y el documento queda con estado “error”, listo para reprocesar.

## IA y privacidad
1. La IA no accede a archivos: solo recibe fragmentos que el dominio selecciona (máx. 3) y el usuario aprueba.
2. `ConsentGate` muestra el texto exacto; se guarda en `ai_exchanges`.
3. Las respuestas se marcan “no verificadas” y nunca sobrescriben datos técnicos.
4. Sin red, el asistente informa que no está disponible; el resto de la app sigue funcionando.

## Sin red (offline)
Catálogo, importación local, búsqueda, visor, sesiones e informes funcionan sin conexión. Solo el modo IA en línea la necesita.

## Del prototipo a la app
- La interfaz de `prototipo/` se trasladó a `app/src/renderer/`: mismos tokens de diseño, componentes, resortes y vista celular.
- Los datos ficticios (`data.js`) **no** pasan a la app: cada vista lee `snapshot()` del núcleo.
- La interfaz habla con el núcleo solo por `window.hd` (definido en `preload.js`): `hd.call('operación', …)` devuelve el resultado o lanza el error en español.
