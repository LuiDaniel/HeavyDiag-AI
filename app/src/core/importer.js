'use strict';
/* Importación de documentos: validar → SHA-256 → duplicado → copiar original → registrar.
   Extracción de texto, OCR y clasificación por contenido llegan en la fase 03.
   Cada archivo se procesa por separado: un error no detiene a los demás. */
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { EventEmitter } = require('node:events');
const { uuid, now, tx } = require('./db');

const MAX_BYTES = 500 * 1024 * 1024;
const TYPES = {
  pdf: { mime: 'application/pdf', magic: b => b.subarray(0, 5).toString('latin1') === '%PDF-' },
  jpg: { mime: 'image/jpeg', magic: b => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  jpeg: { mime: 'image/jpeg', magic: b => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  png: { mime: 'image/png', magic: b => b.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47])) },
  tif: { mime: 'image/tiff', magic: b => ['49492a00', '4d4d002a'].includes(b.subarray(0, 4).toString('hex')) },
  tiff: { mime: 'image/tiff', magic: b => ['49492a00', '4d4d002a'].includes(b.subarray(0, 4).toString('hex')) },
  webp: { mime: 'image/webp', magic: b => b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP' },
  docx: { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', magic: b => b.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04])) },
  txt: { mime: 'text/plain', magic: () => true }
};
const STEPS = ['validar', 'hash', 'copiar', 'registrar'];

function sha256File(file) {
  return new Promise((resolve, reject) => {
    const h = crypto.createHash('sha256');
    fs.createReadStream(file).on('error', reject).on('data', d => h.update(d)).on('end', () => resolve(h.digest('hex')));
  });
}

/** Cuenta aproximada de páginas de un PDF sin dependencias (se reemplaza por PDFium en la fase 03). */
async function pdfPageCount(file, size) {
  if (size > 200 * 1024 * 1024) return null;
  const s = (await fsp.readFile(file)).toString('latin1');
  const pages = (s.match(/\/Type\s*\/Page(?![a-zA-Z])/g) || []).length;
  let maxCount = 0;
  for (const m of s.matchAll(/\/Type\s*\/Pages\b[^>]*?\/Count\s+(\d+)|\/Count\s+(\d+)[^>]*?\/Type\s*\/Pages\b/g)) maxCount = Math.max(maxCount, +(m[1] || m[2]));
  const n = Math.max(pages, maxCount);
  return n > 0 ? n : null;
}

const norm = s => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');
const KIND_HINTS = [
  [/esquema|diagrama|electric|wiring|schematic/i, 'esquema_electrico'],
  [/hidraul|hydraul/i, 'esquema_hidraulico'],
  [/codigo|dtc|fault|falla/i, 'codigos'],
  [/boletin|bulletin/i, 'boletin'],
  [/servicio|service|taller|repair/i, 'servicio'],
  [/operaci|mantenim|operation|maintenance|oma/i, 'operacion_mantenimiento']
];

class Importer extends EventEmitter {
  constructor(db, audit, libraryPathFn) {
    super();
    this.db = db; this.audit = audit; this.libraryPath = libraryPathFn;
    this.cancelled = new Set();
    this.queue = Promise.resolve();
  }

  /** Marca como error lo que quedó a medias si la app se cerró durante una importación. */
  recoverInterrupted() {
    const n = this.db.prepare(`UPDATE import_items SET outcome = 'error', error_message = 'Importación interrumpida al cerrar la app. Puedes reintentar.', updated_at = ?
                               WHERE outcome IS NULL`).run(now()).changes;
    this.db.prepare(`UPDATE import_jobs SET status = 'con_errores', finished_at = ? WHERE status = 'en_curso'`).run(now());
    return n;
  }

  /** Crea un trabajo y encola sus archivos. files: [{ path, name? }] */
  start(files, source = 'archivos') {
    if (!files.length) throw new Error('No se seleccionaron archivos.');
    const jobId = uuid();
    const items = files.map(f => ({ id: uuid(), path: f.path, name: f.name || path.basename(f.path) }));
    tx(this.db, () => {
      this.db.prepare('INSERT INTO import_jobs(id, source, total_files) VALUES (?, ?, ?)').run(jobId, source, items.length);
      const ins = this.db.prepare(`INSERT INTO import_items(id, job_id, source_path, step) VALUES (?, ?, ?, 'en_cola')`);
      for (const it of items) ins.run(it.id, jobId, JSON.stringify({ path: it.path, name: it.name }));
    });
    for (const it of items) this.queue = this.queue.then(() => this._process(jobId, it.id)).catch(() => {});
    this.queue = this.queue.then(() => this._finishJob(jobId));
    return { jobId, itemIds: items.map(i => i.id), done: this.queue };
  }

  cancel(jobId) { this.cancelled.add(jobId); }

  retry(itemId) {
    const it = this.db.prepare('SELECT * FROM import_items WHERE id = ?').get(itemId);
    if (!it || !['error', 'cancelado'].includes(it.outcome)) throw new Error('Solo se puede reintentar un archivo con error o cancelado.');
    this.db.prepare(`UPDATE import_items SET outcome = NULL, error_message = NULL, step = 'en_cola', updated_at = ? WHERE id = ?`).run(now(), itemId);
    this.cancelled.delete(it.job_id);
    this._emit(itemId);
    this.queue = this.queue.then(() => this._process(it.job_id, itemId)).catch(() => {});
    return this.queue;
  }

  /** Ítems recientes para la cola de la interfaz. */
  recent(limit = 60) {
    return this.db.prepare(`
      SELECT i.*, j.created_at AS job_created, j.status AS job_status, i.rowid AS ord,
             d.id AS document_id, d.title AS document_title, dd.title AS duplicate_title
      FROM import_items i JOIN import_jobs j ON j.id = i.job_id
      LEFT JOIN document_revisions r ON r.id = i.revision_id LEFT JOIN documents d ON d.id = r.document_id
      LEFT JOIN document_revisions dr ON dr.id = i.duplicate_of LEFT JOIN documents dd ON dd.id = dr.document_id
      ORDER BY j.created_at DESC, i.rowid ASC LIMIT ?`).all(limit).map(r => ({ ...r, ...JSON.parse(r.source_path) }));
  }
  clearFinished() {
    return this.db.prepare(`DELETE FROM import_items WHERE outcome IS NOT NULL`).run().changes;
  }

  _emit(itemId) {
    const row = this.recent(500).find(r => r.id === itemId);
    if (row) this.emit('progress', row);
  }
  _step(itemId, step) {
    this.db.prepare('UPDATE import_items SET step = ?, attempts = attempts + (? = \'validar\'), updated_at = ? WHERE id = ?').run(step, step, now(), itemId);
    this._emit(itemId);
  }
  _end(itemId, outcome, fields = {}) {
    this.db.prepare(`UPDATE import_items SET outcome = ?, error_message = ?, sha256 = COALESCE(?, sha256), revision_id = ?, duplicate_of = ?,
                     step = CASE WHEN ? IN ('importado','duplicado') THEN 'terminado' ELSE step END, updated_at = ? WHERE id = ?`)
      .run(outcome, fields.error || null, fields.sha256 || null, fields.revisionId || null, fields.duplicateOf || null, outcome, now(), itemId);
    this._emit(itemId);
  }
  _finishJob(jobId) {
    const s = this.db.prepare(`SELECT COUNT(*) AS n, SUM(outcome = 'error') AS err, SUM(outcome = 'cancelado') AS can FROM import_items WHERE job_id = ?`).get(jobId);
    const status = s.can ? 'cancelado' : s.err ? 'con_errores' : 'terminado';
    this.db.prepare('UPDATE import_jobs SET status = ?, finished_at = ? WHERE id = ?').run(status, now(), jobId);
    this.cancelled.delete(jobId);
    this.emit('job', { jobId, status });
  }

  async _process(jobId, itemId) {
    const item = this.db.prepare('SELECT * FROM import_items WHERE id = ?').get(itemId);
    const { path: src, name } = JSON.parse(item.source_path);
    const stop = () => { if (this.cancelled.has(jobId)) { this._end(itemId, 'cancelado', { error: 'Cancelado por el usuario.' }); return true; } return false; };
    try {
      if (stop()) return;
      // 1. Validar
      this._step(itemId, 'validar');
      const ext = path.extname(name).slice(1).toLowerCase();
      const type = TYPES[ext];
      if (!type) throw new Error(`Formato .${ext || '?'} no admitido.`);
      const st = await fsp.stat(src).catch(() => null);
      if (!st || !st.isFile()) throw new Error('El archivo ya no existe en su ubicación original.');
      if (st.size === 0) throw new Error('El archivo está vacío.');
      if (st.size > MAX_BYTES) throw new Error('Supera el límite de 500 MB.');
      const fh = await fsp.open(src, 'r');
      const head = Buffer.alloc(16); await fh.read(head, 0, 16, 0); await fh.close();
      if (!type.magic(head)) throw new Error(`El archivo dice ser .${ext} pero su contenido no coincide (dañado o con otra extensión).`);
      if (stop()) return;
      // 2. SHA-256
      this._step(itemId, 'hash');
      const sha = await sha256File(src);
      const dup = this.db.prepare('SELECT id FROM document_revisions WHERE sha256 = ?').get(sha);
      if (dup) return this._end(itemId, 'duplicado', { sha256: sha, duplicateOf: dup.id });
      if (stop()) return;
      // 3. Copiar original a la biblioteca (nombre = hash) y verificar la copia
      this._step(itemId, 'copiar');
      const rel = path.join('originales', sha.slice(0, 2), sha.slice(2, 4), `${sha}.${ext}`);
      const dest = path.join(this.libraryPath(), rel);
      await fsp.mkdir(path.dirname(dest), { recursive: true });
      const exists = await fsp.stat(dest).then(() => true, () => false);
      if (!exists || (await sha256File(dest)) !== sha) {
        const tmp = dest + '.parcial';
        await fsp.copyFile(src, tmp);
        if ((await sha256File(tmp)) !== sha) { await fsp.rm(tmp, { force: true }); throw new Error('La copia no coincide con el original (error de disco).'); }
        await fsp.rename(tmp, dest);
      }
      // 4. Registrar
      this._step(itemId, 'registrar');
      const pages = ext === 'pdf' ? await pdfPageCount(src, st.size).catch(() => null) : (['jpg', 'jpeg', 'png', 'webp'].includes(ext) ? 1 : null);
      const revisionId = this._register({ name, ext, mime: type.mime, size: st.size, sha, rel, pages, jobId });
      this._end(itemId, 'importado', { sha256: sha, revisionId });
    } catch (e) {
      this._end(itemId, 'error', { error: e.message });
    }
  }

  _register({ name, ext, mime, size, sha, rel, pages, jobId }) {
    const db = this.db;
    return tx(db, () => {
      const docId = uuid(), revId = uuid();
      const base = path.basename(name, path.extname(name));
      const title = base.replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim() || base;
      // Candidatos por nombre de archivo: evidencia DÉBIL → requiere revisión del técnico.
      const n = norm(base);
      const models = db.prepare('SELECT id, name FROM equipment_models').all().filter(m => norm(m.name).length >= 3 && n.includes(norm(m.name)));
      const kindHint = ['jpg', 'jpeg', 'png', 'webp', 'tif', 'tiff'].includes(ext) ? 'imagen' : (KIND_HINTS.find(([re]) => re.test(base)) || [])[1];
      db.prepare(`INSERT INTO documents(id, title, doc_kind, classification) VALUES (?, ?, 'sin_clasificar', ?)`)
        .run(docId, title, models.length ? 'revision' : 'desconocido');
      db.prepare(`INSERT INTO document_revisions(id, document_id, sha256, original_name, rel_path, mime_type, size_bytes, page_count, text_layer, import_job_id)
                  VALUES (?,?,?,?,?,?,?,?,?,?)`).run(revId, docId, sha, name, rel.split(path.sep).join('/'), mime, size, pages, ext === 'txt' ? 'texto' : 'desconocido', jobId);
      db.prepare('UPDATE documents SET current_revision_id = ? WHERE id = ?').run(revId, docId);
      const cand = db.prepare(`INSERT INTO classification_candidates(id, revision_id, field, value, method, strength, evidence_text) VALUES (?,?,?,?,?,?,?)`);
      if (models.length) cand.run(uuid(), revId, 'modelo', models.map(m => m.id).join(','), 'nombre_archivo', 'debil', `Nombre de archivo: ${name}`);
      if (kindHint) cand.run(uuid(), revId, 'tipo', kindHint, 'nombre_archivo', 'debil', `Nombre de archivo: ${name}`);
      this.audit.log('documento.importado', 'documents', docId, null, { name, sha256: sha, size });
      return revId;
    });
  }
}

module.exports = { Importer, sha256File, pdfPageCount, TYPES, STEPS, MAX_BYTES };
