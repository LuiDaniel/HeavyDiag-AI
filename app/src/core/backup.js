'use strict';
/* Respaldo y restauración verificados (prueba T17).
   Un respaldo es una carpeta con: heavydiag.db (VACUUM INTO, copia consistente),
   originales/ (cada archivo verificado por SHA-256) y manifiesto.json. */
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { uuid, now, schemaVersion, sqlPath } = require('./db');
const { sha256File } = require('./importer');

const MANIFEST = 'manifiesto.json';
const stamp = () => {
  const d = new Date(), p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
};

async function createBackup({ db, libraryPath, destRoot, appVersion }) {
  await fsp.mkdir(destRoot, { recursive: true });
  let dir = path.join(destRoot, `HeavyDiag-respaldo-${stamp()}`);
  if (fs.existsSync(dir)) dir += '-' + uuid().slice(0, 4);
  await fsp.mkdir(dir);
  try {
    const dbCopy = path.join(dir, 'heavydiag.db');
    db.prepare('VACUUM INTO ?').run(sqlPath(dbCopy));
    const revisions = db.prepare('SELECT rel_path, sha256, size_bytes FROM document_revisions').all();
    const files = [];
    for (const r of revisions) {
      const src = path.join(libraryPath, r.rel_path);
      const dst = path.join(dir, r.rel_path);
      await fsp.mkdir(path.dirname(dst), { recursive: true });
      await fsp.copyFile(src, dst);
      const h = await sha256File(dst);
      if (h !== r.sha256) throw new Error(`El original ${r.rel_path} no coincide con su huella. Respaldo cancelado.`);
      files.push({ rel_path: r.rel_path, sha256: r.sha256, size: r.size_bytes });
    }
    const counts = {};
    for (const t of ['equipment_models', 'machines', 'documents', 'document_revisions', 'diagnostic_sessions', 'measurements'])
      counts[t] = db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n;
    const manifest = { app: 'HeavyDiag AI', appVersion, schemaVersion: schemaVersion(db), createdAt: now(),
      database: { file: 'heavydiag.db', sha256: await sha256File(dbCopy) }, counts, files };
    await fsp.writeFile(path.join(dir, MANIFEST), JSON.stringify(manifest, null, 2));
    const size = files.reduce((a, f) => a + f.size, 0) + (await fsp.stat(dbCopy)).size;
    db.prepare('INSERT INTO backups(id, rel_path, size_bytes, files_count, verified) VALUES (?,?,?,?,1)').run(uuid(), dir, size, files.length);
    return { dir, size, files: files.length, counts };
  } catch (e) {
    await fsp.rm(dir, { recursive: true, force: true });
    throw e;
  }
}

/** Comprueba un respaldo sin tocar nada: manifiesto, integridad de la base y hash de cada archivo. */
async function verifyBackup(dir) {
  const problems = [];
  let manifest;
  try { manifest = JSON.parse(await fsp.readFile(path.join(dir, MANIFEST), 'utf8')); }
  catch { return { ok: false, problems: ['No es una carpeta de respaldo de HeavyDiag (falta manifiesto.json).'] }; }
  const dbFile = path.join(dir, manifest.database.file);
  if (!fs.existsSync(dbFile)) problems.push('Falta la base de datos.');
  else {
    if ((await sha256File(dbFile)) !== manifest.database.sha256) problems.push('La base de datos del respaldo fue modificada o está dañada.');
    const copy = new DatabaseSync(sqlPath(dbFile), { readOnly: true });
    try {
      const ic = copy.prepare('PRAGMA integrity_check').get();
      if (Object.values(ic)[0] !== 'ok') problems.push('La base de datos del respaldo no pasa la comprobación de integridad.');
    } finally { copy.close(); }
  }
  for (const f of manifest.files) {
    const p = path.join(dir, f.rel_path);
    if (!fs.existsSync(p)) { problems.push(`Falta ${f.rel_path}.`); continue; }
    if ((await sha256File(p)) !== f.sha256) problems.push(`${f.rel_path} no coincide con su huella SHA-256.`);
  }
  return { ok: problems.length === 0, problems, manifest };
}

/** Restaura sobre la base actual. Antes guarda una copia de seguridad de la base actual.
 *  closeDb/openDb los provee el núcleo para cerrar y reabrir la conexión. */
async function restoreBackup({ dir, dbFile, libraryPath, closeDb, openDb, currentSchema }) {
  const v = await verifyBackup(dir);
  if (!v.ok) throw new Error('El respaldo no es válido: ' + v.problems.join(' '));
  if (v.manifest.schemaVersion > currentSchema) throw new Error('El respaldo es de una versión más nueva de HeavyDiag. Actualiza la app primero.');
  // Originales: se copian solo los que faltan o difieren (nunca se borra nada de la biblioteca).
  for (const f of v.manifest.files) {
    const dst = path.join(libraryPath, f.rel_path);
    const ok = fs.existsSync(dst) && (await sha256File(dst)) === f.sha256;
    if (!ok) {
      await fsp.mkdir(path.dirname(dst), { recursive: true });
      await fsp.copyFile(path.join(dir, f.rel_path), dst + '.parcial');
      await fsp.rename(dst + '.parcial', dst);
    }
  }
  const safety = `${dbFile}.antes-de-restaurar-${stamp()}`;
  closeDb();
  await fsp.copyFile(dbFile, safety);
  for (const ext of ['-wal', '-shm']) await fsp.rm(dbFile + ext, { force: true });
  await fsp.copyFile(path.join(dir, v.manifest.database.file), dbFile);
  openDb();
  return { restoredFrom: dir, safetyCopy: safety, counts: v.manifest.counts };
}

module.exports = { createBackup, verifyBackup, restoreBackup };
