# Base de datos — HeavyDiag AI

**Motor:** SQLite 3 (≥ 3.35) con FTS5, un único archivo local (`heavydiag.db`) en la carpeta de datos del usuario.
**Esquema ejecutable:** [`schema.sql`](schema.sql) (referencia completa) · en la app: [`app/src/core/migrations/`](../app/src/core/migrations/) — `0001_esquema_inicial.sql`, `0002_catalogo_inicial.sql`, `0003_extraccion.sql` y `0004_busqueda.sql`, en uso con SQLite 3.54 (Electron 45).

## Principios

| Regla | Cómo se cumple en el esquema |
|---|---|
| Nunca inventar valores técnicos | `measurements` solo acepta `expected_min/max` si hay `expected_ref_id` (CHECK). `fault_codes` exige `source_ref_id`. `serial_ranges` tiene estado `sin_verificar` hasta tener evidencia. |
| Fuente trazable | `evidence_refs` = revisión + página física + etiqueta impresa + cita breve. Todo dato crítico apunta a una. |
| Originales intactos | Los archivos viven en la carpeta de biblioteca; la base guarda `rel_path` + `sha256`. No hay BLOB de manuales. |
| Deduplicar | `document_revisions.sha256` es `UNIQUE`: el mismo archivo con otro nombre se rechaza como duplicado exacto. |
| Revisiones conservadas | `documents` (publicación lógica) ≠ `document_revisions` (cada archivo). `supersedes_id` encadena revisiones; nada se borra (`ON DELETE RESTRICT`). |
| Aplicabilidad muchos-a-muchos | `document_applicability` enlaza una revisión con modelos, variantes o rangos de serie, cada uno con su estado y evidencia. |
| Clasificación auditable | `classification_candidates` guarda campo, valor, método (nombre de archivo, portada, tabla, OCR, IA, usuario), fuerza y estado. `audit_log` registra cada corrección. |
| Búsqueda rápida y sin red | `chunks_fts` (FTS5, sin distinción de acentos, códigos con guiones como un solo token), sincronizada con triggers en la misma transacción. |
| Hipótesis ≠ diagnóstico | `session_hypotheses.status` distingue `pendiente / en_prueba / descartada / confirmada`; `diagnostic_sessions.verified_by` exige un técnico. |
| Privacidad de IA | `ai_exchanges.payload_sent` guarda exactamente lo que el usuario aprobó enviar. Las claves de API nunca se guardan en la base (van al Administrador de credenciales de Windows). |

## Mapa de entidades

```
manufacturers ─┬─< equipment_models ─┬─< model_variants ─< serial_ranges
               │                     ├─< machines ─< diagnostic_sessions ─┬─< session_hypotheses
               │                     └─< model_systems >─ systems          ├─< session_steps ─< measurements
               │                                                           ├─< session_fault_codes >─ fault_codes
documents ─< document_revisions ─┬─< document_pages ─< document_chunks     ├─< session_notes
                                 ├─< document_applicability >─ modelos     ├─< session_evidence >─ evidence_refs
                                 ├─< classification_candidates             ├─< attachments
                                 └─< evidence_refs                         ├─< ai_exchanges
import_jobs ─< import_items ──> document_revisions                         └─< reports
settings · audit_log · backups · schema_migrations
```

## Tablas por grupo

### Catálogo
- **manufacturers** — fabricantes (Caterpillar al inicio; multimarca en v2.0).
- **equipment_models** — modelo comercial (329E, 320C L). `created_from = importacion` cuando nació de un documento con evidencia.
- **model_variants** — variantes (329E, 329E L).
- **serial_ranges** — prefijo y rango; siempre `sin_verificar` hasta enlazar evidencia.
- **machines** — la máquina física: alias, PIN, ubicación, horómetro.
- **systems / model_systems** — sistemas por modelo (motor, hidráulico, eléctrico…).

### Documentos
- **documents** — publicación lógica y su clasificación global (`desconocido · provisional · revision · validado`).
- **document_revisions** — cada archivo original: hash, ruta relativa, tamaño, páginas, si tiene capa de texto.
- **document_pages** — texto por página, índice físico y etiqueta impresa (para “abrir página correcta”).
- **document_chunks + chunks_fts** — fragmentos indexados para búsqueda y, más adelante, para dar contexto a la IA.
- **document_applicability** — a qué modelos/variantes/series aplica, con estado y evidencia.
- **classification_candidates** — propuestas automáticas con su evidencia.

### Importación
- **import_jobs / import_items** — cola cancelable y reanudable. Cada ítem guarda el paso (`validar → hash → extraer → clasificar → indexar`), el resultado (`importado · duplicado · nueva_revision · error · cancelado`) e intentos.

### Diagnóstico
- **diagnostic_sessions** — caso por máquina; modo `sintoma · codigo · combinado`; estado `abierto · no_resuelto · verificado · cerrado`.
- **session_hypotheses** — causas posibles con ponderación orientativa y origen (regla, IA, técnico).
- **session_steps** — pasos sugeridos/realizados; `requires_safety` + quién confirmó la seguridad y cuándo.
- **measurements** — valor, unidad y rango esperado solo si hay fuente.
- **session_fault_codes / fault_codes** — códigos leídos por el técnico y, si existe, el código documentado.
- **session_notes, attachments, session_evidence, reports**.

### Sistema
- **settings** (JSON por clave), **audit_log**, **backups**, **ai_exchanges**, **schema_migrations**.

## Consultas clave

```sql
-- Búsqueda universal dentro de manuales (sin acentos, con página y documento)
SELECT d.title, r.revision_label, p.page_index, p.printed_label,
       snippet(chunks_fts, 0, '[', ']', '…', 12) AS fragmento
FROM chunks_fts
JOIN document_chunks c ON c.rowid = chunks_fts.rowid
JOIN document_pages p  ON p.id = c.page_id
JOIN document_revisions r ON r.id = p.revision_id
JOIN documents d ON d.id = r.document_id
WHERE chunks_fts MATCH 'monitor alimentacion'
ORDER BY bm25(chunks_fts) LIMIT 50;

-- Documentos aplicables a una máquina (por modelo; la serie solo si está verificada)
SELECT DISTINCT d.* FROM documents d
JOIN document_revisions r ON r.id = d.current_revision_id
JOIN document_applicability a ON a.revision_id = r.id
JOIN machines m ON m.model_id = a.model_id
WHERE m.id = :machine_id AND a.status <> 'rechazado';

-- ¿Ya existe este archivo?
SELECT id, document_id FROM document_revisions WHERE sha256 = :hash;
```

## Almacenamiento en disco

```
%LOCALAPPDATA%\HeavyDiag\
  heavydiag.db (+ -wal, -shm)          ← la base
  heavydiag.db.antes-de-restaurar-…    ← copia automática al restaurar
  electron\                            ← caché de la ventana
Documentos\HeavyDiag AI\
  Biblioteca\                          (configurable en Configuración)
    originales\ab\cd\abcd…ef.pdf        ← nombre = SHA-256, carpetas por prefijo
  Respaldos\                           (configurable)
    HeavyDiag-respaldo-AAAAMMDD-HHMMSS\
      heavydiag.db · originales\… · manifiesto.json
```

## Respaldo y restauración
Implementado en [`app/src/core/backup.js`](../app/src/core/backup.js):
1. `VACUUM INTO` (copia consistente de la base sin detener la app).
2. Copia de cada original de la biblioteca y verificación de su SHA-256; si uno no coincide, el respaldo se cancela y se borra.
3. `manifiesto.json` con versión de la app y del esquema, hash de la base, conteos y lista de archivos → fila en `backups`.
4. **Verificar** (sin tocar nada): manifiesto, hash e `integrity_check` de la base, hash de cada original.
5. **Restaurar**: verificar → rechazar si el respaldo es de un esquema más nuevo → copiar solo los originales que faltan o difieren (nunca se borra nada de la biblioteca) → guardar `heavydiag.db.antes-de-restaurar-…` → reemplazar la base → reabrir y aplicar migraciones pendientes.
6. **Automático**: al abrir la app, si está activado, hay datos y el último respaldo tiene más de 24 h.
7. Fase 04: tras restaurar, reconstruir `chunks_fts` si hace falta (`INSERT INTO chunks_fts(chunks_fts) VALUES('rebuild')`).

## Migraciones
- Archivos numerados `NNNN_nombre.sql`, aplicados en una transacción y registrados en `schema_migrations`.
- Nunca se edita una migración publicada; se agrega otra.
- **Copia previa:** si una base existente tiene migraciones pendientes, antes se guarda `heavydiag.db.antes-de-migrar-v{versión}-{fecha}` con `VACUUM INTO` (D26). La app avisa con un mensaje y lo registra en la auditoría (`base.migrada`).
- Cambio en `0001` antes de publicarla: los pasos de `import_items.step` son `en_cola, validar, hash, copiar, registrar, extraer, clasificar, indexar, terminado` (D17).

| Versión | Archivo | Contenido |
|---|---|---|
| 1 | `0001_esquema_inicial.sql` | Todas las tablas, índices, FTS5 y triggers. |
| 2 | `0002_catalogo_inicial.sql` | Caterpillar; modelos piloto 320C L y 329E (excavadoras, estado provisional, **sin rangos de serie ni códigos**); sistemas; ajustes por defecto. |
| 3 | `0003_extraccion.sql` | Estado de lectura por revisión: `process_status` (`pendiente, procesando, listo, error, cancelado`), `process_progress`, `process_error`, `processed_at`, `processor_version`; índices por estado, número de publicación y evidencia por revisión. |
| 4 | `0004_busqueda.sql` | `fault_codes.code_key`: clave normalizada del código (`CID-168-3`, `SPN-110-0`, `EID-360`) con su índice. Al aplicarla se reconstruye el índice de búsqueda y se leen los códigos de los documentos ya importados (D33). |
| 5 | `0005_sistemas_paginas.sql` | `page_systems`: sistema de cada página, clave (revisión, página, sistema) para sobrevivir al reproceso; `method` (`regla`, `tipo_documento`, `usuario`), `status` (`propuesto`, `confirmado`, `rechazado`), `evidence_text` (línea literal) y quién decidió. Al aplicarla se proponen los sistemas de los documentos ya leídos (D35). |

### Qué guarda la fase 03
- `document_pages`: una fila por página con su texto, `text_source` (`texto`, `ocr`, `ninguno`), `ocr_confidence` y la etiqueta impresa (“Página 23”).
- `document_chunks` → `chunks_fts` (FTS5, por triggers): fragmentos de ~900 caracteres con su posición en la página, listos para la búsqueda de la fase 04.
- `classification_candidates`: cada dato detectado con `method`, `strength`, `evidence_page`, `evidence_text` y `status` (`pendiente` = por confirmar; `aceptado` = aplicado automáticamente; `corregido` = el técnico decidió otra cosa).
- `evidence_refs` + `document_applicability`: modelo asociado con la página y la frase exacta; `provisional` hasta que el técnico confirma (`validado`, con `decided_by`).
- `equipment_models.created_from = 'importacion'`: modelo creado a partir de un documento, siempre `provisional`.
- Las series detectadas **no** crean filas en `serial_ranges`.
- `document_revisions.supersedes_id`: cadena de revisiones de una misma publicación; `documents.current_revision_id` apunta a la vigente.

### Qué guarda la fase 04
- `fault_codes`: un código por clave y página de cada revisión, con `code` (tal como está escrito), `code_key`, `protocol`, `description` (resto de la línea, literal) y `source_ref_id` → `evidence_refs` (página + línea citada).
- `session_fault_codes.fault_code_id`: el código del técnico se vincula al documentado (prefiere la revisión vigente y un documento del modelo de la máquina).
- `session_evidence` → `evidence_refs`: páginas citadas en un caso; la cita se guarda solo si es texto literal de la página.
- La búsqueda usa `chunks_fts` (ya existente desde la fase 02) y lee documento, revisión y página por `document_chunks → document_pages → document_revisions → documents`.

## Conexión
`PRAGMA foreign_keys = ON`, `journal_mode = WAL`, `busy_timeout = 5000`, `synchronous = NORMAL`. Transacciones con `BEGIN IMMEDIATE`; las anidadas usan `SAVEPOINT`. En Windows la ruta se abre con el prefijo `\\?\` para admitir rutas largas (D18).
