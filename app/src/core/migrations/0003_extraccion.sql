-- Fase 03 · Importación inteligente.
-- Estado del procesamiento de cada revisión (extraer texto / OCR → clasificar → indexar),
-- para que el trabajo sea reanudable, cancelable y reprocesable sin tocar el original.
ALTER TABLE document_revisions ADD COLUMN process_status TEXT NOT NULL DEFAULT 'pendiente'
  CHECK (process_status IN ('pendiente','procesando','listo','error','cancelado'));
ALTER TABLE document_revisions ADD COLUMN process_progress TEXT;   -- 'OCR página 3 de 12'
ALTER TABLE document_revisions ADD COLUMN process_error TEXT;
ALTER TABLE document_revisions ADD COLUMN processed_at TEXT;
ALTER TABLE document_revisions ADD COLUMN processor_version TEXT;  -- versión del extractor/clasificador usada

CREATE INDEX ix_revisions_process ON document_revisions(process_status);
CREATE INDEX ix_documents_publication ON documents(publication_no);
CREATE INDEX ix_evidence_revision ON evidence_refs(revision_id);
