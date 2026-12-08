-- ═══════════════════════════════════════════════════════════════════
-- HeavyDiag AI — migración 0004 (fase 04 · Biblioteca y buscador)
-- Códigos de falla hallados en los documentos: clave normalizada para encontrarlos
-- como los escribe el técnico ("168-03" = "CID 0168 FMI 03").
-- Los códigos siguen exigiendo una evidencia (source_ref_id → página y línea del documento).
-- ═══════════════════════════════════════════════════════════════════
ALTER TABLE fault_codes ADD COLUMN code_key TEXT;
CREATE INDEX ix_codes_key ON fault_codes(code_key);
