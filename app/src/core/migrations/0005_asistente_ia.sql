-- ═══════════════════════════════════════════════════════════════════
-- HeavyDiag AI — migración 0005 (fase 05 · Asistente con IA)
-- Cada consulta enviada guarda el modelo usado y los fragmentos de manual que viajaron con ella
-- (documento, revisión, página y texto literal), para que la respuesta se pueda auditar contra sus fuentes.
-- Las claves de API NUNCA se guardan en la base: van al Administrador de credenciales de Windows.
-- ═══════════════════════════════════════════════════════════════════
ALTER TABLE ai_exchanges ADD COLUMN model TEXT;
ALTER TABLE ai_exchanges ADD COLUMN endpoint TEXT;          -- servidor al que se envió (sin credenciales)
ALTER TABLE ai_exchanges ADD COLUMN fragments_json TEXT;    -- [{n, revisionId, page, printedLabel, title, revisionLabel, text}]
ALTER TABLE ai_exchanges ADD COLUMN checks_json TEXT;       -- citas válidas/desconocidas y valores sin fuente
CREATE INDEX ix_ai_session ON ai_exchanges(session_id, created_at);
