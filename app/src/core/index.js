'use strict';
/* Núcleo de HeavyDiag: une base de datos, repositorios, importador y respaldos.
   No depende de Electron: se usa igual desde la app, el servidor web de desarrollo y las pruebas. */
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { openDb, schemaVersion, uuid } = require('./db');
const { settingsRepo, auditRepo } = require('./system');
const { catalogRepo } = require('./catalog');
const { documentsRepo, KINDS } = require('./documents');
const { sessionsRepo, UNITS } = require('./sessions');
const { Importer } = require('./importer');
const { searchRepo } = require('./search');
const { systemsRepo } = require('./systems');
const backup = require('./backup');
const { ensureLangDir } = require('./extract');

const APP_VERSION = '0.4.0';

function defaultDirs() {
  const local = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const docs = path.join(os.homedir(), 'Documents', 'HeavyDiag AI');
  return { dataDir: path.join(local, 'HeavyDiag'), libraryDir: path.join(docs, 'Biblioteca'), backupDir: path.join(docs, 'Respaldos') };
}

function createCore(opts = {}) {
  const defs = defaultDirs();
  const custom = opts.dataDir || process.env.HEAVYDIAG_DATA_DIR || null; // carpeta propia (pruebas, desarrollo, modo portátil)
  const dataDir = custom || defs.dataDir;
  const dbFile = path.join(dataDir, 'heavydiag.db');
  let db, settings, audit, catalog, documents, sessions, importer, search, systems;

  const libraryPath = () => settings.get('libraryPath') || opts.libraryDir || (custom ? path.join(dataDir, 'Biblioteca') : defs.libraryDir);
  const backupPath = () => settings.get('backupDir') || opts.backupDir || (custom ? path.join(dataDir, 'Respaldos') : defs.backupDir);
  const technician = () => settings.get('technician', '');

  function wire() {
    db = openDb(dbFile);
    settings = settingsRepo(db);
    audit = auditRepo(db, technician);
    catalog = catalogRepo(db, audit);
    documents = documentsRepo(db, audit, libraryPath);
    search = searchRepo(db);
    systems = systemsRepo(db);
    sessions = sessionsRepo(db, audit, technician, (code, modelId) => search.matchCode(code, modelId));
    const listeners = importer ? Object.fromEntries(['progress', 'job', 'revision'].map(ev => [ev, importer.rawListeners(ev)])) : {};
    if (importer) importer.close();
    importer = new Importer(db, audit, libraryPath, { ocrEnabled: () => settings.get('ocr', true) !== false, langDir: () => ensureLangDir(dataDir) });
    for (const [ev, ls] of Object.entries(listeners)) ls.forEach(l => importer.on(ev, l));
    if (db.migrationBackup) audit.log('base.migrada', 'schema_migrations', String(schemaVersion(db)), null, { versiones: db.appliedMigrations, copia: db.migrationBackup });
    // Al llegar a la versión con códigos (0004) o con sistemas por página (0005), se indexan los documentos ya leídos, sin volver a leerlos
    if ((db.appliedMigrations || []).some(v => v === 4 || v === 5) && schemaVersion(db) >= 5 && db.prepare("SELECT COUNT(*) AS n FROM document_revisions WHERE process_status = 'listo'").get().n) {
      const r = search.rebuild();
      audit.log('indice.reconstruido', 'chunks_fts', 'migracion', null, r);
    }
    importer.recoverInterrupted();
    fs.mkdirSync(libraryPath(), { recursive: true });
    if (opts.autoProcess !== false) importer.resumePending();
  }
  wire();

  const activeMachineId = () => {
    const id = settings.get('activeMachine');
    if (id && catalog.machine(id)) return id;
    const first = catalog.machines()[0];
    return first ? first.id : null;
  };

  const api = {
    /** Todo lo que la interfaz necesita para dibujar, en una sola llamada. */
    snapshot() {
      const st = settings.all();
      const lastBackup = db.prepare('SELECT * FROM backups ORDER BY created_at DESC LIMIT 1').get() || null;
      const dbSize = ['', '-wal'].reduce((a, e) => a + (fs.existsSync(dbFile + e) ? fs.statSync(dbFile + e).size : 0), 0);
      return {
        version: APP_VERSION,
        schemaVersion: schemaVersion(db),
        settings: { ...st, libraryPath: libraryPath(), backupDir: backupPath(), activeMachine: activeMachineId() },
        paths: { dataDir, dbFile, libraryPath: libraryPath(), backupDir: backupPath() },
        dbSize,
        migrationBackup: db.migrationBackup || null,
        lastBackup,
        manufacturers: catalog.manufacturers(),
        models: catalog.models(),
        machines: catalog.machines(),
        documents: documents.list(),
        sessions: sessions.list(),
        faultCodeCount: db.prepare('SELECT COUNT(*) AS n FROM fault_codes').get().n,
        activity: audit.recent(12),
        imports: importer.recent(),
        processing: db.prepare(`SELECT COUNT(*) AS n FROM document_revisions WHERE process_status IN ('pendiente','procesando')`).get().n,
        kinds: KINDS,
        systems: systems.list(),
        units: Object.keys(UNITS)
      };
    },
    // Configuración
    setSetting(key, value) {
      const allowed = ['theme', 'aiMode', 'consent', 'backupAuto', 'ocr', 'technician', 'activeMachine', 'collapsed', 'device'];
      if (!allowed.includes(key)) throw new Error('Ajuste no permitido.');
      if (key === 'aiMode' && !['none', 'manual'].includes(value)) throw new Error('Ese modo de IA llega en la fase 05.');
      if (key === 'technician') value = String(value || '').trim().slice(0, 60);
      const before = settings.get(key);
      settings.set(key, value);
      if (['aiMode', 'consent', 'backupAuto', 'technician'].includes(key)) audit.log('ajuste.cambiado', 'settings', key, before, value);
      return value;
    },
    setLibraryPath(dir) {
      if (!dir) throw new Error('Elige una carpeta.');
      const n = db.prepare('SELECT COUNT(*) AS n FROM document_revisions').get().n;
      if (n > 0) throw new Error('La biblioteca ya tiene documentos. Mover una biblioteca con archivos llegará en una próxima versión.');
      fs.mkdirSync(dir, { recursive: true });
      const before = libraryPath();
      settings.set('libraryPath', dir);
      audit.log('biblioteca.ruta', 'settings', 'libraryPath', before, dir);
      return dir;
    },
    setBackupDir(dir) { fs.mkdirSync(dir, { recursive: true }); settings.set('backupDir', dir); return dir; },
    integrityCheck() {
      const r = db.prepare('PRAGMA integrity_check').get();
      const fk = db.prepare('PRAGMA foreign_key_check').all();
      return { ok: Object.values(r)[0] === 'ok' && fk.length === 0, integrity: Object.values(r)[0], foreignKeyProblems: fk.length };
    },
    // Catálogo
    addModel: d => catalog.addModel(d),
    addVariant: (modelId, name) => catalog.addVariant(modelId, name),
    saveMachine(d) {
      const id = catalog.saveMachine(d);
      if (!settings.get('activeMachine')) settings.set('activeMachine', id);
      return id;
    },
    // Documentos
    searchDocuments: q => documents.search(q),
    classifyDocument(id, d) {
      const r = documents.classify(id, d);
      systems.indexDocument(id);   // un esquema hidráulico/eléctrico asigna su sistema a todas sus páginas
      return r;
    },
    acceptCandidate: id => documents.acceptCandidate(id),
    documentPath: id => documents.absolutePath(id),
    revisionPath: revisionId => documents.revisionPath(revisionId),
    documentRevisions: id => documents.revisions(id),
    documentHistory: id => audit.forEntity('documents', id),
    documentPages: id => documents.pages(id),
    documentPageText: (revisionId, pageIndex) => ({ ...documents.pageText(revisionId, pageIndex), systems: systems.forPage(revisionId, pageIndex) }),
    documentCandidates: id => documents.candidates(id),
    reprocessDocument: id => { importer.reprocess(id); return true; },
    cancelProcessing: id => importer.cancelDocument(id),
    // Búsqueda (fase 04)
    searchContent: (q, opts) => search.search(q, opts || {}),
    faultCodes: opts => search.codes(opts || {}),
    systems: () => systems.list(),
    /** El técnico confirma/agrega (on = true) o quita (on = false) un sistema de una página. */
    setPageSystem(revisionId, pageIndex, systemId, on) {
      const r = systems.setPage(revisionId, pageIndex, systemId, !!on, technician() || 'técnico');
      audit.log(on ? 'sistema.asignado' : 'sistema.quitado', 'document_revisions', revisionId, r.before, { page: Number(pageIndex), systemId, ...r.after });
      return systems.forPage(revisionId, pageIndex);
    },
    rebuildIndex() { const r = search.rebuild(); audit.log('indice.reconstruido', 'chunks_fts', 'manual', null, r); return r; },
    citeInSession(sessionId, revisionId, page, quote) { const id = search.cite(sessionId, revisionId, page, quote); audit.log('evidencia.citada', 'diagnostic_sessions', sessionId, null, { revisionId, page }); return id; },
    uncite: (sessionId, evidenceRefId) => search.uncite(sessionId, evidenceRefId),
    // Importación
    importFiles: (files, source) => { const r = importer.start(files, source); return { jobId: r.jobId, itemIds: r.itemIds }; },
    cancelImport: jobId => importer.cancel(jobId),
    retryImport: itemId => { importer.retry(itemId); return true; },
    clearImports: () => importer.clearFinished(),
    // Sesiones
    getSession: id => sessions.get(id),
    createSession: d => sessions.create(d),
    addNote: (id, body) => sessions.addNote(id, body),
    addCode: (id, code) => sessions.addCode(id, code),
    addMeasurement: (id, d) => sessions.addMeasurement(id, d),
    setSessionStatus: (id, status, conclusion) => sessions.setStatus(id, status, conclusion),
    saveExternalAnswer: (id, payload, response) => sessions.saveExternalAnswer(id, payload, response),
    recordReport(sessionId, filePath, bytes) {
      if (!sessionId) return null;
      const id = uuid();
      const sha = require('node:crypto').createHash('sha256').update(bytes).digest('hex');
      db.prepare('INSERT INTO reports(id, session_id, rel_path, sha256) VALUES (?,?,?,?)').run(id, sessionId, filePath, sha);
      audit.log('informe.exportado', 'diagnostic_sessions', sessionId, null, { file: filePath });
      return id;
    },
    // Respaldo
    backupNow: async (destRoot) => {
      const r = await backup.createBackup({ db, libraryPath: libraryPath(), destRoot: destRoot || backupPath(), appVersion: APP_VERSION });
      audit.log('respaldo.creado', 'backups', r.dir, null, { files: r.files, size: r.size });
      return r;
    },
    verifyBackup: dir => backup.verifyBackup(dir),
    restoreBackup: async dir => {
      const r = await backup.restoreBackup({ dir, dbFile, libraryPath: libraryPath(), currentSchema: schemaVersion(db),
        closeDb: () => { importer.close(); db.close(); }, openDb: wire });
      audit.log('respaldo.restaurado', 'backups', dir, null, r.counts);
      r.index = search.rebuild();   // índice y códigos coherentes con la base restaurada
      return r;
    },
    listBackups: () => db.prepare('SELECT * FROM backups ORDER BY created_at DESC').all()
  };

  /** Respaldo automático diario (si está activado y el último tiene más de 24 h). */
  async function autoBackupIfDue() {
    if (!settings.get('backupAuto', true)) return null;
    const hasData = db.prepare('SELECT (SELECT COUNT(*) FROM machines) + (SELECT COUNT(*) FROM documents) + (SELECT COUNT(*) FROM diagnostic_sessions) AS n').get().n;
    if (!hasData) return null;
    const last = db.prepare('SELECT created_at FROM backups ORDER BY created_at DESC LIMIT 1').get();
    if (last && Date.now() - Date.parse(last.created_at) < 24 * 3600 * 1000) return null;
    return api.backupNow();
  }

  return {
    api,
    get importer() { return importer; },
    get db() { return db; },
    dbFile, dataDir, autoBackupIfDue,
    close() { try { importer.close(); db.close(); } catch {} }
  };
}

module.exports = { createCore, APP_VERSION, defaultDirs };
