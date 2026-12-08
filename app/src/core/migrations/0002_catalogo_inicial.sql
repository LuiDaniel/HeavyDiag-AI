-- ═══════════════════════════════════════════════════════════════════
-- Migración 0002 — catálogo inicial del piloto
-- Solo fabricante, modelos piloto y categorías generales de sistemas.
-- NO incluye variantes, rangos de serie, códigos ni valores técnicos:
-- esos datos se agregan únicamente con evidencia documental.
-- ═══════════════════════════════════════════════════════════════════

INSERT INTO manufacturers (id, name) VALUES ('mfr-caterpillar', 'Caterpillar');

INSERT INTO equipment_models (id, manufacturer_id, name, equipment_type, is_pilot, status, created_from) VALUES
  ('model-cat-329e',  'mfr-caterpillar', '329E',   'Excavadora hidráulica', 1, 'provisional', 'manual'),
  ('model-cat-320cl', 'mfr-caterpillar', '320C L', 'Excavadora hidráulica', 1, 'provisional', 'manual');

INSERT INTO systems (id, name) VALUES
  ('sys-motor', 'Motor'),
  ('sys-hidraulico', 'Sistema hidráulico'),
  ('sys-electrico', 'Sistema eléctrico'),
  ('sys-monitor', 'Monitor y cabina'),
  ('sys-rodaje', 'Tren de rodaje'),
  ('sys-refrigeracion', 'Refrigeración');

INSERT INTO model_systems (model_id, system_id)
  SELECT m.id, s.id FROM equipment_models m CROSS JOIN systems s;

INSERT INTO settings (key, value) VALUES
  ('theme', '"dark"'),
  ('aiMode', '"none"'),
  ('consent', 'true'),
  ('backupAuto', 'true'),
  ('ocr', 'true'),
  ('technician', '""');
