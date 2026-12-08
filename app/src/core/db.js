'use strict';
/* Apertura de la base SQLite, PRAGMAs y migraciones numeradas.
   Usa node:sqlite (incluido en Node ≥ 22.13 y en Electron ≥ 35), sin módulos nativos. */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

const MIGRATIONS_DIR = path.join(__dirname, 'migrations');

const uuid = () => crypto.randomUUID();
const now = () => new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');

function listMigrations() {
  return fs.readdirSync(MIGRATIONS_DIR)
    .filter(f => /^\d{4}_.+\.sql$/.test(f))
    .sort()
    .map(f => ({ version: parseInt(f.slice(0, 4), 10), name: f.slice(5, -4), file: path.join(MIGRATIONS_DIR, f) }));
}

/** Ejecuta fn dentro de una transacción; deshace todo si lanza. Admite anidamiento con SAVEPOINT. */
function tx(db, fn) {
  const depth = (db.__txDepth || 0);
  const sp = `sp${depth}`;
  db.exec(depth === 0 ? 'BEGIN IMMEDIATE' : `SAVEPOINT ${sp}`);
  db.__txDepth = depth + 1;
  try {
    const r = fn();
    db.__txDepth = depth;
    db.exec(depth === 0 ? 'COMMIT' : `RELEASE ${sp}`);
    return r;
  } catch (e) {
    db.__txDepth = depth;
    db.exec(depth === 0 ? 'ROLLBACK' : `ROLLBACK TO ${sp}; RELEASE ${sp}`);
    throw e;
  }
}

/** Aplica las migraciones pendientes. Si la base ya tenía datos (versión > 0) y hay migraciones
 *  por aplicar, antes guarda una copia consistente junto a la base: heavydiag.db.antes-de-migrar-vN-… */
function migrate(db, file) {
  db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version INTEGER PRIMARY KEY, name TEXT NOT NULL,
    applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')))`);
  const current = db.prepare('SELECT COALESCE(MAX(version),0) AS v FROM schema_migrations').get().v;
  const applied = [];
  const pending = listMigrations().filter(m => m.version > current);
  if (file && current > 0 && pending.length) {
    const d = new Date(), p = n => String(n).padStart(2, '0');
    const copy = `${file}.antes-de-migrar-v${current}-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
    db.prepare('VACUUM INTO ?').run(sqlPath(copy));
    db.migrationBackup = copy;
  }
  for (const m of listMigrations()) {
    if (m.version <= current) continue;
    const sql = fs.readFileSync(m.file, 'utf8');
    tx(db, () => {
      db.exec(sql);
      db.prepare('INSERT INTO schema_migrations(version, name) VALUES (?, ?)').run(m.version, m.name);
    });
    applied.push(m.version);
  }
  return applied;
}

/** Ruta que SQLite puede abrir en Windows aunque supere 260 caracteres (prefijo \\?\).
 *  Node maneja rutas largas por sí solo; SQLite no. */
function sqlPath(file) {
  if (process.platform !== 'win32') return file;
  const r = path.resolve(file);
  if (r.startsWith('\\\\?\\')) return r;
  if (r.startsWith('\\\\')) return '\\\\?\\UNC\\' + r.slice(2);
  return '\\\\?\\' + r;
}

function openDb(file) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(sqlPath(file));
  db.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000; PRAGMA synchronous = NORMAL;');
  const applied = migrate(db, file);
  db.file = file;
  db.appliedMigrations = applied;
  return db;
}

const schemaVersion = db => db.prepare('SELECT COALESCE(MAX(version),0) AS v FROM schema_migrations').get().v;

module.exports = { openDb, migrate, tx, uuid, now, schemaVersion, listMigrations, sqlPath };
