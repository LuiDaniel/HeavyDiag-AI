'use strict';
/* Configuración (JSON por clave) y registro de auditoría. */
const { now } = require('./db');

// Nunca se guardan secretos en la base: las claves van al almacén seguro del sistema.
const SECRET_KEY = /(api[_-]?key|secret|token|password|clave)/i;

function settingsRepo(db) {
  return {
    all() {
      const out = {};
      for (const r of db.prepare('SELECT key, value FROM settings').all()) {
        try { out[r.key] = JSON.parse(r.value); } catch { out[r.key] = r.value; }
      }
      return out;
    },
    get(key, fallback = null) {
      const r = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
      if (!r) return fallback;
      try { return JSON.parse(r.value); } catch { return r.value; }
    },
    set(key, value) {
      if (SECRET_KEY.test(key)) throw new Error('Los secretos no se guardan en la base de datos.');
      db.prepare('INSERT INTO settings(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
        .run(key, JSON.stringify(value));
      return value;
    }
  };
}

function auditRepo(db, actorFn) {
  return {
    log(action, entity, entityId, before = null, after = null) {
      db.prepare('INSERT INTO audit_log(at, actor, action, entity, entity_id, before_json, after_json) VALUES (?,?,?,?,?,?,?)')
        .run(now(), actorFn() || 'técnico', action, entity, String(entityId),
          before == null ? null : JSON.stringify(before), after == null ? null : JSON.stringify(after));
    },
    recent(limit = 20) {
      return db.prepare('SELECT * FROM audit_log ORDER BY id DESC LIMIT ?').all(limit).map(r => ({
        ...r,
        before: r.before_json ? JSON.parse(r.before_json) : null,
        after: r.after_json ? JSON.parse(r.after_json) : null
      }));
    },
    forEntity(entity, entityId) {
      return db.prepare('SELECT * FROM audit_log WHERE entity = ? AND entity_id = ? ORDER BY id').all(entity, String(entityId));
    }
  };
}

module.exports = { settingsRepo, auditRepo, SECRET_KEY };
