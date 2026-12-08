'use strict';
/* Catálogo: fabricantes, modelos, variantes, sistemas y máquinas (por PIN). */
const { uuid, now, tx } = require('./db');

/** Número escrito a la manera local: "1.234,5", "1234,5", "1234.5" o "12.345" (miles).
 *  Con thousands:false (mediciones) solo se acepta coma o punto decimal: "0.345" nunca se lee como 345. */
const parseNumber = (v, { thousands = true } = {}) => {
  let t = String(v ?? '').trim().replace(/\s+/g, '');
  if (!t) return NaN;
  if (!thousands) { t = t.replace(',', '.'); return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : NaN; }
  if (t.includes(',') && t.includes('.')) t = t.lastIndexOf(',') > t.lastIndexOf('.') ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
  else if (t.includes(',')) t = /^\d{1,3}(,\d{3}){2,}$/.test(t) ? t.replace(/,/g, '') : t.replace(',', '.');
  else if (/^[1-9]\d{0,2}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
  return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : NaN;
};
const clean = (v, max = 120) => {
  const s = String(v ?? '').trim().replace(/\s+/g, ' ');
  return s.length > max ? s.slice(0, max) : s;
};
const required = (v, label) => { if (!v) throw new Error(`Falta ${label}.`); return v; };

function catalogRepo(db, audit) {
  const repo = {
    manufacturers() {
      return db.prepare('SELECT * FROM manufacturers ORDER BY name').all();
    },
    addManufacturer(name) {
      name = required(clean(name), 'el nombre del fabricante');
      const ex = db.prepare('SELECT id FROM manufacturers WHERE name = ? COLLATE NOCASE').get(name);
      if (ex) return ex.id;
      const id = uuid();
      db.prepare('INSERT INTO manufacturers(id, name) VALUES (?, ?)').run(id, name);
      audit.log('fabricante.creado', 'manufacturers', id, null, { name });
      return id;
    },

    models() {
      const models = db.prepare(`
        SELECT m.*, f.name AS manufacturer,
          (SELECT COUNT(*) FROM machines x WHERE x.model_id = m.id) AS machine_count
        FROM equipment_models m JOIN manufacturers f ON f.id = m.manufacturer_id
        ORDER BY m.is_pilot DESC, f.name, m.name`).all();
      const variants = db.prepare('SELECT * FROM model_variants ORDER BY name').all();
      const ranges = db.prepare('SELECT * FROM serial_ranges').all();
      const systems = db.prepare('SELECT ms.model_id, s.name FROM model_systems ms JOIN systems s ON s.id = ms.system_id ORDER BY s.rowid').all();
      return models.map(m => ({
        ...m,
        variants: variants.filter(v => v.model_id === m.id).map(v => ({ ...v, ranges: ranges.filter(r => r.variant_id === v.id) })),
        systems: systems.filter(s => s.model_id === m.id).map(s => s.name)
      }));
    },
    addModel({ manufacturerId, manufacturerName, name, type }) {
      return tx(db, () => {
        const mfr = manufacturerId || repo.addManufacturer(manufacturerName);
        name = required(clean(name, 60), 'el nombre del modelo');
        type = required(clean(type, 80), 'el tipo de equipo');
        if (db.prepare('SELECT 1 FROM equipment_models WHERE manufacturer_id = ? AND name = ? COLLATE NOCASE').get(mfr, name))
          throw new Error(`El modelo ${name} ya existe para este fabricante.`);
        const id = uuid();
        db.prepare(`INSERT INTO equipment_models(id, manufacturer_id, name, equipment_type, status, created_from)
                    VALUES (?, ?, ?, ?, 'provisional', 'manual')`).run(id, mfr, name, type);
        db.prepare('INSERT INTO model_systems(model_id, system_id) SELECT ?, id FROM systems').run(id);
        audit.log('modelo.creado', 'equipment_models', id, null, { name, type });
        return id;
      });
    },
    addVariant(modelId, name) {
      name = required(clean(name, 60), 'el nombre de la variante');
      if (!db.prepare('SELECT 1 FROM equipment_models WHERE id = ?').get(modelId)) throw new Error('Modelo inexistente.');
      if (db.prepare('SELECT 1 FROM model_variants WHERE model_id = ? AND name = ? COLLATE NOCASE').get(modelId, name))
        throw new Error(`La variante ${name} ya existe.`);
      const id = uuid();
      db.prepare('INSERT INTO model_variants(id, model_id, name) VALUES (?, ?, ?)').run(id, modelId, name);
      audit.log('variante.creada', 'model_variants', id, null, { modelId, name });
      return id;
    },

    machines() {
      return db.prepare(`
        SELECT x.*, m.name AS model_name, f.name AS manufacturer, v.name AS variant_name,
          (SELECT COUNT(*) FROM diagnostic_sessions s WHERE s.machine_id = x.id) AS session_count
        FROM machines x
        JOIN equipment_models m ON m.id = x.model_id
        JOIN manufacturers f ON f.id = m.manufacturer_id
        LEFT JOIN model_variants v ON v.id = x.variant_id
        ORDER BY x.updated_at DESC`).all();
    },
    machine(id) { return repo.machines().find(m => m.id === id) || null; },
    saveMachine(data) {
      const alias = required(clean(data.alias, 80), 'el nombre de la máquina');
      const modelId = required(data.modelId, 'el modelo');
      const pin = clean(data.pin, 40).toUpperCase() || null;
      const site = clean(data.site, 80) || null;
      const hours = data.hourMeter === '' || data.hourMeter == null ? null : parseNumber(data.hourMeter);
      if (hours != null && (!Number.isFinite(hours) || hours < 0)) throw new Error('El horómetro debe ser un número positivo.');
      if (pin) {
        const dup = db.prepare('SELECT id, alias FROM machines WHERE pin = ? AND id <> ?').get(pin, data.id || '');
        if (dup) throw new Error(`El PIN ${pin} ya pertenece a ${dup.alias}.`);
      }
      const variantId = data.variantId || null;
      if (data.id) {
        const before = db.prepare('SELECT * FROM machines WHERE id = ?').get(data.id);
        if (!before) throw new Error('Máquina inexistente.');
        db.prepare(`UPDATE machines SET model_id=?, variant_id=?, alias=?, pin=?, site=?, hour_meter=?, notes=?, updated_at=? WHERE id=?`)
          .run(modelId, variantId, alias, pin, site, hours, clean(data.notes, 500) || null, now(), data.id);
        audit.log('maquina.editada', 'machines', data.id, before, { alias, pin, site, hours });
        return data.id;
      }
      const id = uuid();
      db.prepare(`INSERT INTO machines(id, model_id, variant_id, alias, pin, site, hour_meter, notes) VALUES (?,?,?,?,?,?,?,?)`)
        .run(id, modelId, variantId, alias, pin, site, hours, clean(data.notes, 500) || null);
      audit.log('maquina.creada', 'machines', id, null, { alias, pin, modelId });
      return id;
    }
  };
  return repo;
}

module.exports = { catalogRepo, clean, parseNumber };
