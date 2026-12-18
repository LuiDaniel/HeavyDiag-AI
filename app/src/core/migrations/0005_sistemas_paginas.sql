-- ═══════════════════════════════════════════════════════════════════
-- HeavyDiag AI — migración 0005 (fase 04 · filtro por sistema)
-- Sistemas (motor, hidráulico, eléctrico…) asignados a cada página de una revisión.
-- La clave es (revisión, página, sistema) y no el id de la página: reprocesar borra y vuelve a
-- crear las páginas, y las decisiones del técnico deben conservarse (como los códigos, D32).
--   method  regla          = términos hallados en el texto de la página (evidence_text = línea literal)
--           tipo_documento = el documento es un esquema hidráulico o eléctrico
--           usuario        = lo agregó el técnico
--   status  propuesto (automático) | confirmado | rechazado (por el técnico; no se vuelve a proponer)
-- ═══════════════════════════════════════════════════════════════════
CREATE TABLE page_systems (
  revision_id   TEXT NOT NULL REFERENCES document_revisions(id) ON DELETE CASCADE,
  page_index    INTEGER NOT NULL,
  system_id     TEXT NOT NULL REFERENCES systems(id) ON DELETE CASCADE,
  method        TEXT NOT NULL CHECK (method IN ('regla','tipo_documento','usuario')),
  status        TEXT NOT NULL DEFAULT 'propuesto' CHECK (status IN ('propuesto','confirmado','rechazado')),
  evidence_text TEXT,
  decided_by    TEXT,
  decided_at    TEXT,
  PRIMARY KEY (revision_id, page_index, system_id)
);
CREATE INDEX ix_page_systems_system ON page_systems(system_id, status);
