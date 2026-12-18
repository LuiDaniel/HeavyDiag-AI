-- ═══════════════════════════════════════════════════════════════════
-- HeavyDiag AI — Esquema de base de datos SQLite  (migración 0001)
-- Versión objetivo: v0.1.1
-- Motor: SQLite ≥ 3.35 con FTS5.  Todas las claves son UUID en TEXT.
-- Fechas en TEXT ISO-8601 UTC (ej. 2026-12-07T15:42:00Z).
-- Los manuales NO se guardan como BLOB: solo ruta relativa + SHA-256.
-- Ver docs/BASE_DE_DATOS.md para la explicación de cada tabla.
-- ═══════════════════════════════════════════════════════════════════

PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;

CREATE TABLE schema_migrations (
  version     INTEGER PRIMARY KEY,
  name        TEXT NOT NULL,
  applied_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

-- ───────────────────────── Catálogo de maquinaria ─────────────────────────

CREATE TABLE manufacturers (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL UNIQUE,                 -- 'Caterpillar'
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

CREATE TABLE equipment_models (
  id               TEXT PRIMARY KEY,
  manufacturer_id  TEXT NOT NULL REFERENCES manufacturers(id) ON DELETE RESTRICT,
  name             TEXT NOT NULL,                   -- '329E'
  equipment_type   TEXT NOT NULL,                   -- 'Excavadora hidráulica'
  is_pilot         INTEGER NOT NULL DEFAULT 0 CHECK (is_pilot IN (0,1)),
  status           TEXT NOT NULL DEFAULT 'provisional'
                   CHECK (status IN ('provisional','validado')),
  created_from     TEXT NOT NULL DEFAULT 'manual'   -- 'manual' | 'importacion'
                   CHECK (created_from IN ('manual','importacion')),
  created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  updated_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  UNIQUE (manufacturer_id, name)
);

CREATE TABLE model_variants (
  id         TEXT PRIMARY KEY,
  model_id   TEXT NOT NULL REFERENCES equipment_models(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,                         -- '329E L'
  notes      TEXT,
  UNIQUE (model_id, name)
);

-- Un rango de serie SOLO existe si hay evidencia documental (evidence_ref_id).
CREATE TABLE serial_ranges (
  id               TEXT PRIMARY KEY,
  variant_id       TEXT NOT NULL REFERENCES model_variants(id) ON DELETE CASCADE,
  prefix           TEXT NOT NULL,                   -- prefijo de serie
  range_start      INTEGER,
  range_end        INTEGER,
  evidence_ref_id  TEXT REFERENCES evidence_refs(id) ON DELETE SET NULL,
  status           TEXT NOT NULL DEFAULT 'sin_verificar'
                   CHECK (status IN ('sin_verificar','verificado')),
  CHECK (range_end IS NULL OR range_start IS NULL OR range_end >= range_start)
);

-- Máquinas físicas identificadas por PIN / número de serie.
CREATE TABLE machines (
  id           TEXT PRIMARY KEY,
  model_id     TEXT NOT NULL REFERENCES equipment_models(id) ON DELETE RESTRICT,
  variant_id   TEXT REFERENCES model_variants(id) ON DELETE SET NULL,
  alias        TEXT NOT NULL,                       -- 'Excavadora 07'
  pin          TEXT UNIQUE,                         -- tal como aparece en la placa
  site         TEXT,
  hour_meter   REAL,
  notes        TEXT,
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  updated_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

CREATE TABLE systems (                              -- Motor, Hidráulico, Eléctrico…
  id    TEXT PRIMARY KEY,
  name  TEXT NOT NULL UNIQUE
);
CREATE TABLE model_systems (
  model_id   TEXT NOT NULL REFERENCES equipment_models(id) ON DELETE CASCADE,
  system_id  TEXT NOT NULL REFERENCES systems(id) ON DELETE CASCADE,
  PRIMARY KEY (model_id, system_id)
);

-- ───────────────────────── Documentos ─────────────────────────

-- Un "documento" es la publicación lógica (ej. un manual de servicio).
CREATE TABLE documents (
  id             TEXT PRIMARY KEY,
  title          TEXT NOT NULL,
  doc_kind       TEXT NOT NULL DEFAULT 'sin_clasificar',
                 -- operacion_mantenimiento | servicio | esquema_electrico | esquema_hidraulico
                 -- boletin | codigos | imagen | sin_clasificar
  publication_no TEXT,                              -- número de publicación si existe
  language       TEXT,                              -- 'es','en' o NULL si desconocido
  classification TEXT NOT NULL DEFAULT 'desconocido'
                 CHECK (classification IN ('desconocido','provisional','revision','validado')),
  current_revision_id TEXT REFERENCES document_revisions(id) ON DELETE SET NULL,
  created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  updated_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

-- Cada archivo original importado es una revisión. Nunca se borra la anterior.
CREATE TABLE document_revisions (
  id              TEXT PRIMARY KEY,
  document_id     TEXT NOT NULL REFERENCES documents(id) ON DELETE RESTRICT,
  revision_label  TEXT,                             -- 'R2' tal como lo dice el documento
  sha256          TEXT NOT NULL UNIQUE,             -- deduplicación exacta
  original_name   TEXT NOT NULL,
  rel_path        TEXT NOT NULL,                    -- relativa a la carpeta de biblioteca
  mime_type       TEXT NOT NULL,
  size_bytes      INTEGER NOT NULL,
  page_count      INTEGER,
  text_layer      TEXT NOT NULL DEFAULT 'desconocido'
                  CHECK (text_layer IN ('desconocido','texto','ocr','mixto','sin_texto')),
  supersedes_id   TEXT REFERENCES document_revisions(id) ON DELETE SET NULL,
  imported_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  import_job_id   TEXT REFERENCES import_jobs(id) ON DELETE SET NULL
);

-- Aplicabilidad muchos-a-muchos: un documento puede aplicar a varios modelos/variantes/series.
CREATE TABLE document_applicability (
  id                TEXT PRIMARY KEY,
  revision_id       TEXT NOT NULL REFERENCES document_revisions(id) ON DELETE CASCADE,
  model_id          TEXT REFERENCES equipment_models(id) ON DELETE CASCADE,
  variant_id        TEXT REFERENCES model_variants(id) ON DELETE CASCADE,
  serial_range_id   TEXT REFERENCES serial_ranges(id) ON DELETE CASCADE,
  status            TEXT NOT NULL DEFAULT 'provisional'
                    CHECK (status IN ('provisional','revision','validado','rechazado')),
  evidence_ref_id   TEXT REFERENCES evidence_refs(id) ON DELETE SET NULL,
  decided_by        TEXT,                           -- usuario que validó
  decided_at        TEXT,
  CHECK (model_id IS NOT NULL OR variant_id IS NOT NULL OR serial_range_id IS NOT NULL)
);

CREATE TABLE document_pages (
  id            TEXT PRIMARY KEY,
  revision_id   TEXT NOT NULL REFERENCES document_revisions(id) ON DELETE CASCADE,
  page_index    INTEGER NOT NULL,                   -- índice físico en el PDF (1..n)
  printed_label TEXT,                               -- etiqueta impresa ('E-2', '84')
  text          TEXT,                               -- texto extraído u OCR
  text_source   TEXT NOT NULL DEFAULT 'texto' CHECK (text_source IN ('texto','ocr','ninguno')),
  ocr_confidence REAL,
  UNIQUE (revision_id, page_index)
);

-- Fragmentos para búsqueda y recuperación (RAG futuro).
CREATE TABLE document_chunks (
  id          TEXT PRIMARY KEY,
  page_id     TEXT NOT NULL REFERENCES document_pages(id) ON DELETE CASCADE,
  ordinal     INTEGER NOT NULL,
  text        TEXT NOT NULL,
  char_start  INTEGER,
  char_end    INTEGER,
  UNIQUE (page_id, ordinal)
);

-- Índice de texto completo. Se sincroniza con triggers dentro de la misma transacción.
CREATE VIRTUAL TABLE chunks_fts USING fts5(
  text,
  content='document_chunks',
  content_rowid='rowid',
  tokenize = "unicode61 remove_diacritics 2 tokenchars '-_'"
);
CREATE TRIGGER chunks_ai AFTER INSERT ON document_chunks BEGIN
  INSERT INTO chunks_fts(rowid, text) VALUES (new.rowid, new.text);
END;
CREATE TRIGGER chunks_ad AFTER DELETE ON document_chunks BEGIN
  INSERT INTO chunks_fts(chunks_fts, rowid, text) VALUES ('delete', old.rowid, old.text);
END;
CREATE TRIGGER chunks_au AFTER UPDATE ON document_chunks BEGIN
  INSERT INTO chunks_fts(chunks_fts, rowid, text) VALUES ('delete', old.rowid, old.text);
  INSERT INTO chunks_fts(rowid, text) VALUES (new.rowid, new.text);
END;

-- Propuestas automáticas de clasificación, con su evidencia y método.
CREATE TABLE classification_candidates (
  id            TEXT PRIMARY KEY,
  revision_id   TEXT NOT NULL REFERENCES document_revisions(id) ON DELETE CASCADE,
  field         TEXT NOT NULL CHECK (field IN ('modelo','variante','serie','tipo','idioma','revision','publicacion')),
  value         TEXT NOT NULL,
  method        TEXT NOT NULL CHECK (method IN ('nombre_archivo','texto_portada','tabla_aplicabilidad','ocr','regla','ia','usuario')),
  strength      TEXT NOT NULL CHECK (strength IN ('debil','media','fuerte')),
  evidence_page INTEGER,
  evidence_text TEXT,
  status        TEXT NOT NULL DEFAULT 'pendiente' CHECK (status IN ('pendiente','aceptado','rechazado','corregido')),
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

-- ───────────────────────── Importación ─────────────────────────

CREATE TABLE import_jobs (
  id           TEXT PRIMARY KEY,
  source       TEXT NOT NULL CHECK (source IN ('archivos','carpeta','arrastrar')),
  status       TEXT NOT NULL DEFAULT 'en_curso' CHECK (status IN ('en_curso','pausado','cancelado','terminado','con_errores')),
  total_files  INTEGER NOT NULL DEFAULT 0,
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  finished_at  TEXT
);

CREATE TABLE import_items (
  id            TEXT PRIMARY KEY,
  job_id        TEXT NOT NULL REFERENCES import_jobs(id) ON DELETE CASCADE,
  source_path   TEXT NOT NULL,
  step          TEXT NOT NULL DEFAULT 'en_cola'
                CHECK (step IN ('en_cola','validar','hash','copiar','registrar','extraer','clasificar','indexar','terminado')),
  outcome       TEXT CHECK (outcome IN ('importado','duplicado','nueva_revision','error','cancelado')),
  sha256        TEXT,
  revision_id   TEXT REFERENCES document_revisions(id) ON DELETE SET NULL,
  duplicate_of  TEXT REFERENCES document_revisions(id) ON DELETE SET NULL,
  error_message TEXT,
  attempts      INTEGER NOT NULL DEFAULT 0,
  updated_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

-- ───────────────────────── Diagnóstico ─────────────────────────

CREATE TABLE fault_codes (                          -- solo códigos hallados en documentos
  id            TEXT PRIMARY KEY,
  code          TEXT NOT NULL,                      -- tal cual aparece
  protocol      TEXT,                               -- CID-FMI, SPN-FMI, EID…
  module        TEXT,
  description   TEXT,
  source_ref_id TEXT NOT NULL REFERENCES evidence_refs(id) ON DELETE RESTRICT,
  UNIQUE (code, source_ref_id)
);

CREATE TABLE diagnostic_sessions (
  id            TEXT PRIMARY KEY,
  machine_id    TEXT NOT NULL REFERENCES machines(id) ON DELETE RESTRICT,
  title         TEXT NOT NULL,
  mode          TEXT NOT NULL CHECK (mode IN ('sintoma','codigo','combinado')),
  status        TEXT NOT NULL DEFAULT 'abierto' CHECK (status IN ('abierto','no_resuelto','verificado','cerrado')),
  technician    TEXT,
  conclusion    TEXT,
  verified_by   TEXT,
  verified_at   TEXT,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  updated_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

CREATE TABLE session_fault_codes (
  id            TEXT PRIMARY KEY,
  session_id    TEXT NOT NULL REFERENCES diagnostic_sessions(id) ON DELETE CASCADE,
  code_text     TEXT NOT NULL,                      -- lo que leyó el técnico
  fault_code_id TEXT REFERENCES fault_codes(id) ON DELETE SET NULL,  -- NULL si no hay evidencia
  read_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

CREATE TABLE session_hypotheses (
  id          TEXT PRIMARY KEY,
  session_id  TEXT NOT NULL REFERENCES diagnostic_sessions(id) ON DELETE CASCADE,
  text        TEXT NOT NULL,
  weight      REAL,                                 -- ponderación orientativa 0..1
  status      TEXT NOT NULL DEFAULT 'pendiente'
              CHECK (status IN ('pendiente','en_prueba','descartada','confirmada')),
  origin      TEXT NOT NULL CHECK (origin IN ('regla','ia','tecnico'))
);

CREATE TABLE session_steps (
  id                 TEXT PRIMARY KEY,
  session_id         TEXT NOT NULL REFERENCES diagnostic_sessions(id) ON DELETE CASCADE,
  ordinal            INTEGER NOT NULL,
  title              TEXT NOT NULL,
  status             TEXT NOT NULL DEFAULT 'sugerido' CHECK (status IN ('sugerido','en_curso','realizado','omitido')),
  requires_safety    INTEGER NOT NULL DEFAULT 0 CHECK (requires_safety IN (0,1)),
  safety_confirmed_by TEXT,
  safety_confirmed_at TEXT,
  result_text        TEXT,
  evidence_ref_id    TEXT REFERENCES evidence_refs(id) ON DELETE SET NULL,
  UNIQUE (session_id, ordinal)
);

CREATE TABLE measurements (
  id              TEXT PRIMARY KEY,
  session_id      TEXT NOT NULL REFERENCES diagnostic_sessions(id) ON DELETE CASCADE,
  step_id         TEXT REFERENCES session_steps(id) ON DELETE SET NULL,
  quantity        TEXT NOT NULL,                    -- 'tension','resistencia','presion','temperatura'…
  value           REAL NOT NULL,
  unit            TEXT NOT NULL,                    -- 'V','Ω','A','bar','°C'
  expected_min    REAL,                             -- solo con evidencia
  expected_max    REAL,
  expected_ref_id TEXT REFERENCES evidence_refs(id) ON DELETE SET NULL,
  measured_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  CHECK ((expected_min IS NULL AND expected_max IS NULL) OR expected_ref_id IS NOT NULL)
);

CREATE TABLE session_notes (
  id          TEXT PRIMARY KEY,
  session_id  TEXT NOT NULL REFERENCES diagnostic_sessions(id) ON DELETE CASCADE,
  author      TEXT NOT NULL CHECK (author IN ('tecnico','sistema','ia','externo')),
  body        TEXT NOT NULL,
  verified    INTEGER NOT NULL DEFAULT 0 CHECK (verified IN (0,1)),
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

CREATE TABLE attachments (                          -- fotos del técnico, capturas
  id          TEXT PRIMARY KEY,
  session_id  TEXT NOT NULL REFERENCES diagnostic_sessions(id) ON DELETE CASCADE,
  rel_path    TEXT NOT NULL,
  sha256      TEXT NOT NULL,
  caption     TEXT,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

-- Cita trazable: publicación, revisión y página.
CREATE TABLE evidence_refs (
  id            TEXT PRIMARY KEY,
  revision_id   TEXT NOT NULL REFERENCES document_revisions(id) ON DELETE RESTRICT,
  page_index    INTEGER NOT NULL,
  printed_label TEXT,
  quote         TEXT,                               -- fragmento literal breve
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

CREATE TABLE session_evidence (
  session_id      TEXT NOT NULL REFERENCES diagnostic_sessions(id) ON DELETE CASCADE,
  evidence_ref_id TEXT NOT NULL REFERENCES evidence_refs(id) ON DELETE RESTRICT,
  PRIMARY KEY (session_id, evidence_ref_id)
);

CREATE TABLE reports (
  id           TEXT PRIMARY KEY,
  session_id   TEXT NOT NULL REFERENCES diagnostic_sessions(id) ON DELETE RESTRICT,
  rel_path     TEXT,                                -- PDF exportado
  sha256       TEXT,
  generated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

-- ───────────────────────── IA ─────────────────────────

-- Registro de lo que salió de la computadora (sin claves).
CREATE TABLE ai_exchanges (
  id            TEXT PRIMARY KEY,
  session_id    TEXT REFERENCES diagnostic_sessions(id) ON DELETE SET NULL,
  mode          TEXT NOT NULL CHECK (mode IN ('manual','cloud','local')),
  provider      TEXT,
  payload_sent  TEXT NOT NULL,                      -- texto exacto que el usuario aprobó
  consent_at    TEXT NOT NULL,
  response      TEXT,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  model         TEXT,                                -- 0005: modelo que respondió
  endpoint      TEXT,                                -- 0005: servidor (sin credenciales)
  fragments_json TEXT,                               -- 0005: fragmentos enviados (documento, revisión, página, texto)
  checks_json   TEXT                                 -- 0005: citas válidas/inexistentes y valores sin fuente
);
CREATE INDEX ix_ai_session ON ai_exchanges(session_id, created_at);

-- ───────────────────────── Sistema ─────────────────────────

CREATE TABLE settings (
  key    TEXT PRIMARY KEY,                          -- 'library_path','ai_mode','consent_required'…
  value  TEXT NOT NULL                              -- JSON. Nunca claves de API aquí.
);

CREATE TABLE audit_log (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  actor       TEXT NOT NULL,
  action      TEXT NOT NULL,                        -- 'clasificacion.corregida','sesion.verificada'…
  entity      TEXT NOT NULL,
  entity_id   TEXT NOT NULL,
  before_json TEXT,
  after_json  TEXT
);

CREATE TABLE backups (
  id           TEXT PRIMARY KEY,
  rel_path     TEXT NOT NULL,
  size_bytes   INTEGER,
  files_count  INTEGER,
  verified     INTEGER NOT NULL DEFAULT 0 CHECK (verified IN (0,1)),
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

-- ───────────────────────── Índices ─────────────────────────
CREATE INDEX ix_models_mfr          ON equipment_models(manufacturer_id);
CREATE INDEX ix_machines_model      ON machines(model_id);
CREATE INDEX ix_revisions_doc       ON document_revisions(document_id);
CREATE INDEX ix_applic_revision     ON document_applicability(revision_id);
CREATE INDEX ix_applic_model        ON document_applicability(model_id);
CREATE INDEX ix_pages_revision      ON document_pages(revision_id);
CREATE INDEX ix_candidates_revision ON classification_candidates(revision_id, status);
CREATE INDEX ix_items_job           ON import_items(job_id, step);
CREATE INDEX ix_sessions_machine    ON diagnostic_sessions(machine_id, status);
CREATE INDEX ix_measure_session     ON measurements(session_id);
CREATE INDEX ix_codes_code          ON fault_codes(code);
CREATE INDEX ix_audit_entity        ON audit_log(entity, entity_id);

INSERT INTO schema_migrations(version, name) VALUES (1, 'esquema_inicial');


-- ═══════════════════════════════════════════════════════════════════
-- Migración 0003 — estado de lectura de texto / OCR por revisión (fase 03)
-- ═══════════════════════════════════════════════════════════════════
ALTER TABLE document_revisions ADD COLUMN process_status TEXT NOT NULL DEFAULT 'pendiente'
  CHECK (process_status IN ('pendiente','procesando','listo','error','cancelado'));
ALTER TABLE document_revisions ADD COLUMN process_progress TEXT;     -- “OCR: página 3 de 40”
ALTER TABLE document_revisions ADD COLUMN process_error TEXT;
ALTER TABLE document_revisions ADD COLUMN processed_at TEXT;
ALTER TABLE document_revisions ADD COLUMN processor_version TEXT;    -- versión del extractor y del clasificador
CREATE INDEX ix_revisions_process   ON document_revisions(process_status);
CREATE INDEX ix_documents_publication ON documents(publication_no);
CREATE INDEX ix_evidence_revision   ON evidence_refs(revision_id);
INSERT INTO schema_migrations(version, name) VALUES (3, 'extraccion');

-- ═══════════════════════════════════════════════════════════════════
-- Migración 0004 — búsqueda y códigos desde los documentos (fase 04)
-- ═══════════════════════════════════════════════════════════════════
ALTER TABLE fault_codes ADD COLUMN code_key TEXT;            -- CID-168-3 · SPN-110-0 · EID-360
CREATE INDEX ix_codes_key ON fault_codes(code_key);
INSERT INTO schema_migrations(version, name) VALUES (4, 'busqueda');
