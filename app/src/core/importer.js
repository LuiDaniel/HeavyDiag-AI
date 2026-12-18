'use strict';
/* Importación de documentos (fases 02 y 03):
     validar → SHA-256 → duplicado → copiar original → registrar
     → extraer texto / OCR → clasificar con evidencia → indexar (FTS5)
   Cada archivo se procesa por separado: un error no detiene a los demás. Todo va en una cola
   única; la extracción corre en un hilo aparte y se puede cancelar. Si la app se cierra, las
   revisiones pendientes se retoman al volver a abrirla. El original nunca se modifica. */
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { EventEmitter } = require('node:events');
const { uuid, now, tx } = require('./db');
const classifier = require('./classifier');
const extractor = require('./extract');
const { searchRepo } = require('./search');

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
const STEPS = ['validar', 'hash', 'copiar', 'registrar', 'extraer', 'clasificar', 'indexar'];
const PROCESSOR = `${classifier.VERSION} · ${extractor.VERSION}`;

function sha256File(file) {
  return new Promise((resolve, reject) => {
    const h = crypto.createHash('sha256');
    fs.createReadStream(file).on('error', reject).on('data', d => h.update(d)).on('end', () => resolve(h.digest('hex')));
  });
}

/** Cuenta aproximada de páginas de un PDF al registrarlo (la cuenta exacta la da la extracción). */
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
/** Nombres de archivo que no describen nada ("scan0001", "IMG_2231", "documento (3)"). */
const GENERIC_NAME = /^(scan|escaneo|img|image|imagen|dsc|doc|documento|file|archivo|untitled|sin titulo|nuevo documento|new document)?[\s_\-()]*\d*[\s_\-()]*\d*$/i;

class Importer extends EventEmitter {
  /**
   * @param {object} opts
   * @param {() => boolean} opts.ocrEnabled
   * @param {() => string}  opts.langDir     carpeta con los datos de idioma del OCR
   */
  constructor(db, audit, libraryPathFn, opts = {}) {
    super();
    this.db = db; this.audit = audit; this.libraryPath = libraryPathFn;
    this.search = searchRepo(db);
    this.ocrEnabled = opts.ocrEnabled || (() => true);
    this.langDir = opts.langDir;
    this.cancelled = new Set();
    this.cancelledRevs = new Set();
    this.current = null;     // { jobId, revId, cancel }
    this.queue = Promise.resolve();
    this.closed = false;
  }

  _enqueue(fn) { this.queue = this.queue.then(() => (this.closed ? null : fn())).catch(() => {}); return this.queue; }
  /** Promesa que se cumple cuando la cola queda vacía. */
  idle() { return this.queue; }
  close() { this.closed = true; if (this.current) this.current.cancel(); }

  /** Marca lo que quedó a medias si la app se cerró durante una importación. */
  recoverInterrupted() {
    const t = now();
    // El original ya está registrado: la importación terminó; el procesamiento se retoma con resumePending().
    this.db.prepare(`UPDATE import_items SET outcome = 'importado', step = 'terminado', updated_at = ? WHERE outcome IS NULL AND revision_id IS NOT NULL`).run(t);
    const n = this.db.prepare(`UPDATE import_items SET outcome = 'error', error_message = 'Importación interrumpida al cerrar la app. Puedes reintentar.', updated_at = ?
                               WHERE outcome IS NULL`).run(t).changes;
    this.db.prepare(`UPDATE import_jobs SET status = 'con_errores', finished_at = ? WHERE status = 'en_curso'`).run(t);
    this.db.prepare(`UPDATE document_revisions SET process_status = 'pendiente', process_progress = NULL WHERE process_status = 'procesando'`).run();
    return n;
  }

  /** Encola las revisiones que aún no tienen texto extraído (tras un cierre, o bibliotecas de la v0.2). */
  resumePending() {
    const revs = this.db.prepare(`SELECT id FROM document_revisions WHERE process_status = 'pendiente' ORDER BY imported_at`).all();
    for (const r of revs) this._enqueue(() => this._processRevision(r.id, {}));
    return revs.length;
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
    for (const it of items) this._enqueue(() => this._process(jobId, it.id));
    this._enqueue(() => this._finishJob(jobId));
    return { jobId, itemIds: items.map(i => i.id), done: this.queue };
  }

  cancel(jobId) {
    this.cancelled.add(jobId);
    if (this.current && this.current.jobId === jobId) this.current.cancel();
  }

  /** Reintenta un archivo con error o cancelado. Si el original ya estaba registrado, solo repite el procesamiento. */
  retry(itemId) {
    const it = this.db.prepare('SELECT * FROM import_items WHERE id = ?').get(itemId);
    const revFailed = it && it.revision_id && this.db.prepare(`SELECT 1 FROM document_revisions WHERE id = ? AND process_status IN ('error','cancelado')`).get(it.revision_id);
    if (!it || !(['error', 'cancelado'].includes(it.outcome) || revFailed)) throw new Error('Solo se puede reintentar un archivo con error o cancelado.');
    this.cancelled.delete(it.job_id);
    if (it.revision_id) {
      this.db.prepare(`UPDATE import_items SET outcome = NULL, error_message = NULL, step = 'extraer', updated_at = ? WHERE id = ?`).run(now(), itemId);
      this.db.prepare(`UPDATE document_revisions SET process_status = 'pendiente', process_error = NULL WHERE id = ?`).run(it.revision_id);
      this.cancelledRevs.delete(it.revision_id);
      this._emit(itemId);
      return this._enqueue(() => this._processRevision(it.revision_id, { itemId, jobId: it.job_id }));
    }
    this.db.prepare(`UPDATE import_items SET outcome = NULL, error_message = NULL, step = 'en_cola', updated_at = ? WHERE id = ?`).run(now(), itemId);
    this._emit(itemId);
    return this._enqueue(() => this._process(it.job_id, itemId));
  }

  /** Vuelve a extraer y clasificar la revisión vigente de un documento (no toca el original). */
  reprocess(documentId) {
    const d = this.db.prepare('SELECT current_revision_id AS rev FROM documents WHERE id = ?').get(documentId);
    if (!d || !d.rev) throw new Error('Documento sin archivo original.');
    const st = this.db.prepare('SELECT process_status FROM document_revisions WHERE id = ?').get(d.rev).process_status;
    if (st === 'procesando') throw new Error('Este documento ya se está procesando.');
    this.db.prepare(`UPDATE document_revisions SET process_status = 'pendiente', process_error = NULL, process_progress = 'En cola' WHERE id = ?`).run(d.rev);
    this.cancelledRevs.delete(d.rev);
    this._emitRevision(d.rev);
    return this._enqueue(() => this._processRevision(d.rev, {}));
  }

  /** Cancela el procesamiento (en curso o en cola) de la revisión vigente de un documento. */
  cancelDocument(documentId) {
    const d = this.db.prepare('SELECT current_revision_id AS rev FROM documents WHERE id = ?').get(documentId);
    if (!d) return false;
    this.cancelledRevs.add(d.rev);
    if (this.current && this.current.revId === d.rev) this.current.cancel();
    return true;
  }

  /** Ítems recientes para la cola de la interfaz. */
  recent(limit = 60) {
    return this.db.prepare(`
      SELECT i.*, j.created_at AS job_created, j.status AS job_status, i.rowid AS ord,
             r.document_id AS document_id, d.title AS document_title, dd.title AS duplicate_title,
             r.process_status, r.process_progress, r.process_error, r.page_count, r.text_layer, r.revision_label
      FROM import_items i JOIN import_jobs j ON j.id = i.job_id
      LEFT JOIN document_revisions r ON r.id = i.revision_id LEFT JOIN documents d ON d.id = r.document_id
      LEFT JOIN document_revisions dr ON dr.id = i.duplicate_of LEFT JOIN documents dd ON dd.id = dr.document_id
      ORDER BY j.created_at DESC, i.rowid ASC LIMIT ?`).all(limit).map(r => ({ ...r, ...JSON.parse(r.source_path) }));
  }
  clearFinished() {
    return this.db.prepare(`DELETE FROM import_items WHERE outcome IS NOT NULL`).run().changes;
  }

  _emit(itemId) {
    if (!itemId) return;
    const row = this.recent(500).find(r => r.id === itemId);
    if (row) this.emit('progress', row);
  }
  _emitRevision(revId) {
    const r = this.db.prepare(`SELECT id AS revisionId, document_id AS documentId, process_status AS status, process_progress AS progress, process_error AS error FROM document_revisions WHERE id = ?`).get(revId);
    if (r) this.emit('revision', r);
  }
  _step(itemId, step) {
    if (!itemId) return;
    this.db.prepare('UPDATE import_items SET step = ?, attempts = attempts + (? = \'validar\'), updated_at = ? WHERE id = ?').run(step, step, now(), itemId);
    this._emit(itemId);
  }
  _end(itemId, outcome, fields = {}) {
    if (!itemId) return;
    this.db.prepare(`UPDATE import_items SET outcome = ?, error_message = ?, sha256 = COALESCE(?, sha256), revision_id = COALESCE(?, revision_id), duplicate_of = ?,
                     step = CASE WHEN ? IN ('importado','duplicado','nueva_revision') THEN 'terminado' ELSE step END, updated_at = ? WHERE id = ?`)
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
    let revisionId;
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
      const pages = ext === 'pdf' ? await pdfPageCount(src, st.size).catch(() => null) : (['jpg', 'jpeg', 'png', 'webp', 'tif', 'tiff'].includes(ext) ? 1 : null);
      revisionId = this._register({ name, ext, mime: type.mime, size: st.size, sha, rel, pages, jobId });
      this.db.prepare('UPDATE import_items SET sha256 = ?, revision_id = ? WHERE id = ?').run(sha, revisionId, itemId);
    } catch (e) {
      return this._end(itemId, 'error', { error: e.message });
    }
    // 5–7. Extraer, clasificar e indexar (el original ya está a salvo en la biblioteca)
    await this._processRevision(revisionId, { itemId, jobId });
  }

  /** Extrae texto / OCR, clasifica e indexa una revisión. Nunca lanza: deja el estado en la base. */
  async _processRevision(revId, { itemId, jobId }) {
    const db = this.db;
    const rev = db.prepare(`SELECT r.*, d.classification FROM document_revisions r JOIN documents d ON d.id = r.document_id WHERE r.id = ?`).get(revId);
    if (!rev) return;
    const setRev = (status, progress, error) => {
      db.prepare('UPDATE document_revisions SET process_status = ?, process_progress = ?, process_error = ? WHERE id = ?').run(status, progress, error, revId);
      this._emitRevision(revId);
      this._emit(itemId);
    };
    if (this.cancelledRevs.has(revId) || (jobId && this.cancelled.has(jobId))) {
      this.cancelledRevs.delete(revId);
      setRev('cancelado', null, 'Cancelado por el usuario. El original se conservó; puedes reprocesar.');
      return this._end(itemId, 'cancelado', { error: 'Cancelado durante la extracción. El original quedó guardado; puedes reintentar.' });
    }
    const ext = path.extname(rev.rel_path).slice(1).toLowerCase();
    this._step(itemId, 'extraer');
    setRev('procesando', 'Leyendo el documento…', null);
    const pages = [];
    let total = rev.page_count || 0;
    try {
      const job = extractor.extract(path.join(this.libraryPath(), rev.rel_path), ext,
        { ocr: this.ocrEnabled(), langDir: this.langDir && this.langDir() }, m => {
          if (m.t === 'total') total = m.total;
          else if (m.t === 'progress') setRev('procesando', `${m.phase === 'ocr' ? 'OCR' : 'Texto'}: página ${m.index} de ${m.total}`, null);
          else if (m.t === 'page') pages.push(m);
        });
      this.current = { jobId, revId, cancel: job.cancel };
      await job.promise;
    } catch (e) {
      this.current = null;
      if (e.cancelled) {
        this.cancelledRevs.delete(revId);
        setRev('cancelado', null, 'Cancelado por el usuario. El original se conservó; puedes reprocesar.');
        return this._end(itemId, 'cancelado', { error: 'Cancelado durante la extracción. El original quedó guardado; puedes reintentar.' });
      }
      setRev('error', null, e.message);
      db.prepare('UPDATE document_revisions SET processed_at = ?, processor_version = ? WHERE id = ?').run(now(), PROCESSOR, revId);
      this.audit.log('documento.sin_texto', 'documents', rev.document_id, null, { error: e.message });
      return this._end(itemId, 'importado', { revisionId: revId });
    }
    this.current = null;
    pages.sort((a, b) => a.index - b.index);

    // Clasificar (sobre las primeras páginas con texto)
    this._step(itemId, 'clasificar');
    setRev('procesando', 'Clasificando…', null);
    const models = db.prepare(`SELECT m.id, m.name, f.name AS manufacturer FROM equipment_models m JOIN manufacturers f ON f.id = m.manufacturer_id`).all();
    const manufacturers = db.prepare('SELECT name FROM manufacturers').all().map(r => r.name);
    const found = classifier.classify({ pages, models, manufacturers });

    // Indexar y aplicar en una sola transacción
    this._step(itemId, 'indexar');
    let result;
    try {
      result = tx(db, () => { const r = this._apply(rev, pages, total, found); this.search.indexSystems(revId); return r; });
    } catch (e) {
      setRev('error', null, 'No se pudo guardar el texto extraído: ' + e.message);
      return this._end(itemId, 'importado', { revisionId: revId });
    }
    this._emitRevision(revId);
    this._end(itemId, result.newRevisionOf ? 'nueva_revision' : 'importado', { revisionId: revId });
  }

  /** Guarda páginas, fragmentos (FTS5) y la clasificación con evidencia. Se ejecuta dentro de una transacción. */
  _apply(rev, pages, total, found) {
    const db = this.db, t = now(), revId = rev.id;
    let docId = rev.document_id;
    const userValidated = rev.classification === 'validado';

    // Páginas y fragmentos (los triggers mantienen chunks_fts sincronizado)
    db.prepare('DELETE FROM document_pages WHERE revision_id = ?').run(revId);
    const insPage = db.prepare(`INSERT INTO document_pages(id, revision_id, page_index, printed_label, text, text_source, ocr_confidence) VALUES (?,?,?,?,?,?,?)`);
    const insChunk = db.prepare(`INSERT INTO document_chunks(id, page_id, ordinal, text, char_start, char_end) VALUES (?,?,?,?,?,?)`);
    for (const p of pages) {
      const pid = uuid();
      insPage.run(pid, revId, p.index, classifier.printedLabel(p.text), p.text || null, p.source, p.confidence ?? null);
      classifier.chunkText(p.text).forEach((c, i) => insChunk.run(uuid(), pid, i, c.text, c.start, c.end));
    }
    const srcs = new Set(pages.filter(p => p.source !== 'ninguno').map(p => p.source));
    const layer = !srcs.size ? 'sin_texto' : srcs.size > 1 || pages.some(p => p.source === 'ninguno') ? 'mixto' : [...srcs][0];
    const ocrPages = pages.filter(p => p.source === 'ocr');
    const emptyPages = pages.filter(p => p.source === 'ninguno').length;
    const progress = emptyPages ? `${emptyPages} página${emptyPages > 1 ? 's' : ''} sin texto legible` : null;
    db.prepare(`UPDATE document_revisions SET page_count = ?, text_layer = ?, process_status = 'listo', process_progress = ?, process_error = NULL,
                processed_at = ?, processor_version = ? WHERE id = ?`).run(total || pages.length || null, layer, progress, t, PROCESSOR, revId);

    // Códigos de falla escritos en las páginas, con su línea como evidencia. Se indexan aunque la clasificación esté validada.
    const codeCount = this.search.indexCodes(revId, pages);

    // Datos automáticos anteriores de esta revisión (al reprocesar). Las decisiones del técnico no se tocan.
    db.prepare(`DELETE FROM classification_candidates WHERE revision_id = ? AND method NOT IN ('usuario','nombre_archivo')`).run(revId);
    db.prepare(`DELETE FROM document_applicability WHERE revision_id = ? AND status = 'provisional' AND decided_by IS NULL`).run(revId);

    const summary = { pages: pages.length, ocrPages: ocrPages.length, layer, kind: null, models: [], newModels: [], serials: found.serials.length, codes: codeCount };
    if (userValidated) {
      this.audit.log('documento.procesado', 'documents', docId, null, { ...summary, note: 'Clasificación validada por el técnico: no se cambió.' });
      return { newRevisionOf: null };
    }

    const ev = (f) => { const id = uuid(); db.prepare('INSERT INTO evidence_refs(id, revision_id, page_index, printed_label, quote) VALUES (?,?,?,?,?)')
      .run(id, revId, f.page, (pages.find(p => p.index === f.page) && classifier.printedLabel(pages.find(p => p.index === f.page).text)) || null, f.text); return id; };
    const cand = (field, f, value, status) => db.prepare(`INSERT INTO classification_candidates(id, revision_id, field, value, method, strength, evidence_page, evidence_text, status)
      VALUES (?,?,?,?,?,?,?,?,?)`).run(uuid(), revId, field, value, f.method, f.strength, f.page ?? null, f.text ?? null, status);
    const doc = db.prepare('SELECT * FROM documents WHERE id = ?').get(docId);
    const updates = {};

    if (found.kind) {
      cand('tipo', found.kind, found.kind.value, 'aceptado');
      if (doc.doc_kind === 'sin_clasificar' || doc.doc_kind === 'imagen') updates.doc_kind = found.kind.value;
      db.prepare(`UPDATE classification_candidates SET status = 'corregido' WHERE revision_id = ? AND field = 'tipo' AND method = 'nombre_archivo' AND status = 'pendiente'`).run(revId);
      summary.kind = found.kind.value;
    }
    if (found.language) { cand('idioma', found.language, found.language.value, 'aceptado'); updates.language = found.language.value; }
    if (found.publication) { cand('publicacion', found.publication, found.publication.value, 'aceptado'); updates.publication_no = found.publication.value; }
    if (found.revision) {
      cand('revision', found.revision, found.revision.value, 'aceptado');
      db.prepare('UPDATE document_revisions SET revision_label = ? WHERE id = ?').run(found.revision.value, revId);
    }
    const base = path.basename(rev.original_name, path.extname(rev.original_name));
    if (found.title && GENERIC_NAME.test(base.trim())) updates.title = found.title;

    // Modelos: fuerte → asociación provisional con evidencia; media → candidato pendiente de revisión
    const insApp = db.prepare(`INSERT INTO document_applicability(id, revision_id, model_id, status, evidence_ref_id) VALUES (?,?,?,?,?)`);
    let strong = 0, pending = 0;
    for (const m of found.models) {
      if (m.strength === 'fuerte') { insApp.run(uuid(), revId, m.value, 'provisional', ev(m)); cand('modelo', m, m.value, 'aceptado'); strong++; }
      else { cand('modelo', m, m.value, 'pendiente'); pending++; }
      summary.models.push(`${m.name} (${m.strength})`);
    }
    // Modelos nuevos: alta automática solo con fabricante + tipo de equipo + modelo escritos en el documento
    for (const n of found.newModels) {
      if (!found.manufacturer) { cand('modelo', n, `nuevo:${n.name}|${n.type}`, 'pendiente'); pending++; continue; }
      let mfr = db.prepare('SELECT id FROM manufacturers WHERE lower(name) = lower(?)').get(found.manufacturer.value);
      if (!mfr) {
        mfr = { id: uuid() };
        db.prepare('INSERT INTO manufacturers(id, name) VALUES (?, ?)').run(mfr.id, found.manufacturer.value);
        this.audit.log('fabricante.creado', 'manufacturers', mfr.id, null, { name: found.manufacturer.value, origen: 'importación', evidencia: found.manufacturer.text });
      }
      let model = db.prepare('SELECT id FROM equipment_models WHERE manufacturer_id = ? AND lower(name) = lower(?)').get(mfr.id, n.name);
      if (!model) {
        model = { id: uuid() };
        db.prepare(`INSERT INTO equipment_models(id, manufacturer_id, name, equipment_type, status, created_from) VALUES (?,?,?,?, 'provisional', 'importacion')`)
          .run(model.id, mfr.id, n.name, n.type);
        this.audit.log('modelo.creado', 'equipment_models', model.id, null, { name: n.name, type: n.type, manufacturer: found.manufacturer.value,
          origen: 'importación', documento: docId, pagina: n.page, evidencia: n.text });
      }
      insApp.run(uuid(), revId, model.id, 'provisional', ev(n));
      cand('modelo', n, model.id, 'aceptado');
      strong++;
      summary.newModels.push(n.name);
    }
    if (found.models.length || found.newModels.length)
      db.prepare(`UPDATE classification_candidates SET status = 'corregido' WHERE revision_id = ? AND field = 'modelo' AND method = 'nombre_archivo' AND status = 'pendiente'`).run(revId);
    // Series: solo las escritas en el documento, y siempre pendientes de confirmación (nunca se crean rangos solos)
    for (const s of found.serials) cand('serie', s, s.value, 'pendiente');

    const filenamePending = db.prepare(`SELECT COUNT(*) AS n FROM classification_candidates WHERE revision_id = ? AND field = 'modelo' AND status = 'pendiente'`).get(revId).n;
    updates.classification = strong === 1 && !pending && !filenamePending ? 'provisional' : (strong || pending || filenamePending) ? 'revision' : 'desconocido';
    updates.updated_at = t;
    const keys = Object.keys(updates);
    db.prepare(`UPDATE documents SET ${keys.map(k => `${k} = ?`).join(', ')} WHERE id = ?`).run(...keys.map(k => updates[k]), docId);

    // ¿Es una nueva revisión de una publicación que ya está en la biblioteca?
    let newRevisionOf = null;
    const revCount = db.prepare('SELECT COUNT(*) AS n FROM document_revisions WHERE document_id = ?').get(docId).n;
    if (found.publication && revCount === 1) {
      const target = db.prepare(`SELECT * FROM documents WHERE upper(publication_no) = ? AND id <> ? ORDER BY created_at LIMIT 1`).get(found.publication.value, docId);
      if (target) newRevisionOf = this._mergeIntoPublication(revId, docId, target, found, summary);
    }
    this.audit.log('documento.procesado', 'documents', newRevisionOf || docId, null, summary);
    return { newRevisionOf };
  }

  /** Mueve la revisión recién importada a la publicación existente. La revisión anterior se conserva intacta. */
  _mergeIntoPublication(revId, tempDocId, target, found, summary) {
    const db = this.db, t = now();
    const prev = db.prepare('SELECT id, revision_label FROM document_revisions WHERE id = ?').get(target.current_revision_id);
    const cmp = prev ? classifier.compareRevisions(found.revision && found.revision.value, prev.revision_label) : 1;
    const isCurrent = cmp === null ? true : cmp > 0;
    db.prepare('UPDATE document_revisions SET document_id = ?, supersedes_id = ? WHERE id = ?').run(target.id, isCurrent && prev ? prev.id : null, revId);
    if (isCurrent) {
      // La aplicabilidad de la revisión anterior pasa a la nueva como provisional, para que el técnico la confirme
      const inherited = db.prepare(`SELECT model_id, evidence_ref_id FROM document_applicability WHERE revision_id = ? AND status IN ('validado','provisional') AND model_id IS NOT NULL`).all(prev ? prev.id : '');
      const have = new Set(db.prepare(`SELECT model_id FROM document_applicability WHERE revision_id = ? AND status <> 'rechazado'`).all(revId).map(r => r.model_id));
      for (const a of inherited) if (!have.has(a.model_id))
        db.prepare(`INSERT INTO document_applicability(id, revision_id, model_id, status, evidence_ref_id) VALUES (?,?,?, 'provisional', ?)`).run(uuid(), revId, a.model_id, a.evidence_ref_id);
      // Si la publicación estaba validada o hereda modelos, el técnico debe confirmar la nueva revisión
      const cls = target.classification === 'validado' || inherited.length ? 'revision' : target.classification;
      db.prepare('UPDATE documents SET current_revision_id = ?, classification = ?, updated_at = ? WHERE id = ?').run(revId, cls, t, target.id);
    }
    db.prepare('DELETE FROM documents WHERE id = ?').run(tempDocId);
    this.audit.log('revision.agregada', 'documents', target.id, prev ? { revision: prev.revision_label, revisionId: prev.id } : null,
      { revision: found.revision ? found.revision.value : null, revisionId: revId, vigente: isCurrent, publicacion: found.publication.value });
    summary.newRevisionOf = target.id;
    return target.id;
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
      db.prepare(`INSERT INTO documents(id, title, doc_kind, classification) VALUES (?, ?, ?, ?)`)
        .run(docId, title, kindHint === 'imagen' ? 'imagen' : 'sin_clasificar', models.length ? 'revision' : 'desconocido');
      db.prepare(`INSERT INTO document_revisions(id, document_id, sha256, original_name, rel_path, mime_type, size_bytes, page_count, text_layer, import_job_id)
                  VALUES (?,?,?,?,?,?,?,?,?,?)`).run(revId, docId, sha, name, rel.split(path.sep).join('/'), mime, size, pages, 'desconocido', jobId);
      db.prepare('UPDATE documents SET current_revision_id = ? WHERE id = ?').run(revId, docId);
      const cand = db.prepare(`INSERT INTO classification_candidates(id, revision_id, field, value, method, strength, evidence_text) VALUES (?,?,?,?,?,?,?)`);
      if (models.length) cand.run(uuid(), revId, 'modelo', models.map(m => m.id).join(','), 'nombre_archivo', 'debil', `Nombre de archivo: ${name}`);
      if (kindHint && kindHint !== 'imagen') cand.run(uuid(), revId, 'tipo', kindHint, 'nombre_archivo', 'debil', `Nombre de archivo: ${name}`);
      this.audit.log('documento.importado', 'documents', docId, null, { name, sha256: sha, size });
      return revId;
    });
  }
}

module.exports = { Importer, sha256File, pdfPageCount, TYPES, STEPS, MAX_BYTES, PROCESSOR };
