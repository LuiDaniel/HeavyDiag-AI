'use strict';
/* Pruebas del núcleo (fase 02). Cada prueba usa una carpeta temporal propia.
   Los archivos son FIXTURES SINTÉTICOS generados aquí: no son manuales reales. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createCore } = require('../src/core');
const { openDb, schemaVersion, listMigrations } = require('../src/core/db');
const { sha256File } = require('../src/core/importer');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'hd-test-'));
/** PDF sintético mínimo con n páginas (fixture de prueba, sin contenido técnico). */
const fakePdf = (n = 1, label = 'FIXTURE SINTETICO') =>
  Buffer.from(`%PDF-1.4\n% ${label}\n` + Array.from({ length: n }, (_, i) => `${i + 3} 0 obj << /Type /Page >> endobj\n`).join('') + '%%EOF\n');
function fixture(dir, name, data) { const p = path.join(dir, name); fs.writeFileSync(p, data); return p; }
function newCore() {
  const dataDir = tmp();
  const core = createCore({ dataDir });
  return { core, api: core.api, dataDir, src: tmp() };
}
async function importAll(core, files) { const r = core.importer.start(files.map(p => ({ path: p })), 'archivos'); await r.done; return r.itemIds; }
const item = (api, id) => api.snapshot().imports.find(i => i.id === id);

test('migraciones: se aplican una vez, son idempotentes y activan claves foráneas', () => {
  const dir = tmp(); const file = path.join(dir, 'x.db');
  const a = openDb(file);
  const v = schemaVersion(a);
  assert.equal(v, listMigrations().length);
  assert.equal(a.prepare('PRAGMA foreign_keys').get().foreign_keys, 1);
  assert.equal(a.prepare('PRAGMA journal_mode').get().journal_mode, 'wal');
  a.close();
  const b = openDb(file);
  assert.equal(schemaVersion(b), v);
  assert.deepEqual(b.appliedMigrations, [], 'reabrir no vuelve a aplicar migraciones');
  assert.equal(b.prepare('SELECT COUNT(*) AS n FROM equipment_models').get().n, 2, 'catálogo inicial sin duplicar');
  b.close();
});

test('catálogo: modelos piloto, alta de modelo, máquina y PIN único', () => {
  const { api, core } = newCore();
  const s = api.snapshot();
  assert.deepEqual(s.models.map(m => m.name).sort(), ['320C L', '329E']);
  assert.ok(s.models.every(m => m.variants.every(v => v.ranges.length === 0)), 'sin rangos de serie inventados');
  const mid = api.addModel({ manufacturerName: 'Fabricante de prueba', name: 'XT-1', type: 'Otro' });
  assert.throws(() => api.addModel({ manufacturerName: 'Fabricante de prueba', name: 'xt-1', type: 'Otro' }), /ya existe/);
  const m1 = api.saveMachine({ alias: 'Unidad 1', modelId: mid, pin: 'abc123', hourMeter: '1.234,5' });
  const mc = api.snapshot().machines.find(m => m.id === m1);
  assert.equal(mc.pin, 'ABC123');
  assert.equal(mc.hour_meter, 1234.5);
  assert.equal(api.snapshot().settings.activeMachine, m1, 'la primera máquina queda activa');
  assert.throws(() => api.saveMachine({ alias: 'Unidad 2', modelId: mid, pin: 'ABC123' }), /ya pertenece/);
  assert.throws(() => api.saveMachine({ alias: 'Unidad 3', modelId: mid, hourMeter: '-4' }), /positivo/);
  core.close();
});

test('T04 · duplicado exacto con otro nombre no se guarda dos veces', async () => {
  const { core, api, src } = newCore();
  const data = fakePdf(2);
  const [a, b] = await importAll(core, [fixture(src, 'manual_329E.pdf', data), fixture(src, 'copia renombrada.pdf', data)]);
  assert.equal(item(api, a).outcome, 'importado');
  assert.equal(item(api, b).outcome, 'duplicado');
  assert.equal(item(api, b).duplicate_title, 'manual 329E');
  assert.equal(core.db.prepare('SELECT COUNT(*) AS n FROM document_revisions').get().n, 1);
  const files = fs.readdirSync(path.join(api.snapshot().paths.libraryPath, 'originales'), { recursive: true }).filter(f => f.endsWith('.pdf'));
  assert.equal(files.length, 1, 'una sola copia física');
  core.close();
});

test('importación: original copiado intacto, nombrado por hash, con páginas y candidato débil', async () => {
  const { core, api, src } = newCore();
  const p = fixture(src, 'Manual de servicio 329E.pdf', fakePdf(3));
  await importAll(core, [p]);
  const d = api.snapshot().documents[0];
  assert.equal(d.sha256, await sha256File(p));
  assert.equal(await sha256File(api.documentPath(d.id)), d.sha256, 'la copia es idéntica');
  assert.ok(api.documentPath(d.id).includes(d.sha256));
  assert.equal(d.page_count, 3);
  assert.equal(d.classification, 'revision', 'modelo por nombre de archivo = evidencia débil, requiere revisión');
  assert.equal(d.candidates.find(c => c.field === 'modelo').strength, 'debil');
  assert.deepEqual(d.models, [], 'el candidato no se aplica sin confirmación');
  core.close();
});

test('T12 · un archivo dañado no detiene el lote y se puede reintentar', async () => {
  const { core, api, src } = newCore();
  const bad = fixture(src, 'danado.pdf', Buffer.from('esto no es un pdf'));
  const ok = fixture(src, 'bueno.pdf', fakePdf(1));
  const empty = fixture(src, 'vacio.pdf', Buffer.alloc(0));
  const odd = fixture(src, 'nota.exe', Buffer.from('MZ'));
  const [i1, i2, i3, i4] = await importAll(core, [bad, ok, empty, odd]);
  assert.equal(item(api, i1).outcome, 'error');
  assert.match(item(api, i1).error_message, /no coincide/);
  assert.equal(item(api, i2).outcome, 'importado');
  assert.match(item(api, i3).error_message, /vacío/);
  assert.match(item(api, i4).error_message, /no admitido/);
  fs.writeFileSync(bad, fakePdf(1, 'reparado'));
  await core.importer.retry(i1);
  assert.equal(item(api, i1).outcome, 'importado');
  assert.equal(api.snapshot().documents.length, 2);
  core.close();
});

test('importación interrumpida se marca como error al reabrir', () => {
  const { core, dataDir } = newCore();
  const job = 'j1';
  core.db.prepare("INSERT INTO import_jobs(id, source, total_files) VALUES (?, 'archivos', 1)").run(job);
  core.db.prepare("INSERT INTO import_items(id, job_id, source_path, step) VALUES ('i1', ?, '{\"path\":\"x\",\"name\":\"x.pdf\"}', 'hash')").run(job);
  core.close();
  const again = createCore({ dataDir });
  const it = again.api.snapshot().imports.find(i => i.id === 'i1');
  assert.equal(it.outcome, 'error');
  assert.match(it.error_message, /interrumpida/);
  again.close();
});

test('T07 · corregir la clasificación conserva el original y deja auditoría', async () => {
  const { core, api, src } = newCore();
  await importAll(core, [fixture(src, 'esquema 320C.pdf', fakePdf(1))]);
  const d = api.snapshot().documents[0];
  const before = await sha256File(api.documentPath(d.id));
  const m329 = 'model-cat-329e';
  api.classifyDocument(d.id, { title: 'Esquema eléctrico', kind: 'esquema_electrico', modelIds: [m329], evidence: 'criterio_tecnico' });
  const after = api.snapshot().documents[0];
  assert.equal(after.classification, 'validado');
  assert.deepEqual(after.models, [m329]);
  assert.equal(after.kind_label, 'Esquema eléctrico');
  assert.equal(await sha256File(api.documentPath(d.id)), before, 'el archivo original no cambia');
  const hist = api.documentHistory(d.id);
  const corr = hist.find(h => h.action === 'clasificacion.corregida');
  assert.ok(corr && corr.before_json && corr.after_json, 'auditoría con antes y después');
  // La aplicabilidad anterior queda como rechazada, no se borra
  const rows = core.db.prepare('SELECT status FROM document_applicability WHERE revision_id = ?').all(d.revision_id || after.revision_id);
  assert.ok(rows.length >= 1);
  core.close();
});

test('aceptar el candidato de modelo lo valida', async () => {
  const { core, api, src } = newCore();
  await importAll(core, [fixture(src, '329E operacion.pdf', fakePdf(1))]);
  const d = api.snapshot().documents[0];
  api.acceptCandidate(d.id);
  const after = api.snapshot().documents[0];
  assert.deepEqual(after.models, ['model-cat-329e']);
  assert.ok(['validado', 'provisional'].includes(after.classification));
  assert.equal(after.candidates.filter(c => c.field === 'modelo').length, 0);
  core.close();
});

test('seguridad: no se registra una medición sin confirmar condiciones', () => {
  const { core, api } = newCore();
  const m = api.saveMachine({ alias: 'U1', modelId: 'model-cat-329e' });
  const s = api.createSession({ machineId: m, mode: 'sintoma', description: 'El monitor no enciende' });
  assert.throws(() => api.addMeasurement(s, { label: 'Tensión', value: '24', unit: 'V' }), /seguridad/);
  assert.throws(() => api.addMeasurement(s, { label: 'Tensión', value: '24', unit: 'V', safetyConfirmed: 'true' }), /seguridad/);
  assert.throws(() => api.addMeasurement(s, { label: 'Tensión', value: 'abc', unit: 'V', safetyConfirmed: true }), /número/);
  api.setSetting('technician', 'Técnico de prueba');
  api.addMeasurement(s, { label: 'Tensión', value: '24,6', unit: 'V', safetyConfirmed: true });
  const det = api.getSession(s);
  assert.equal(det.measurements[0].value, 24.6);
  assert.equal(det.measurements[0].expected_min, null, 'sin valor esperado inventado');
  assert.equal(det.steps[0].safety_confirmed_by, 'Técnico de prueba');
  core.close();
});

test('T15 · la base rechaza un valor esperado sin evidencia', () => {
  const { core, api } = newCore();
  const m = api.saveMachine({ alias: 'U1', modelId: 'model-cat-329e' });
  const s = api.createSession({ machineId: m, description: 'Prueba' });
  assert.throws(() => core.db.prepare(`INSERT INTO measurements(id, session_id, quantity, value, unit, expected_min, expected_max)
    VALUES ('x', ?, 'tension', 24, 'V', 23, 25)`).run(s), /CHECK/);
  core.close();
});

test('códigos sin documentar se registran como tales; verificar exige conclusión', () => {
  const { core, api } = newCore();
  const m = api.saveMachine({ alias: 'U1', modelId: 'model-cat-320cl' });
  const s = api.createSession({ machineId: m, mode: 'codigo', description: 'Código en pantalla' });
  const r = api.addCode(s, 'E-PRUEBA-01');
  assert.equal(r.documented, false);
  assert.throws(() => api.setSessionStatus(s, 'verificado', ''), /causa confirmada/);
  api.setSessionStatus(s, 'verificado', 'Conector suelto, se ajustó y se comprobó.');
  assert.equal(api.getSession(s).status, 'verificado');
  core.close();
});

test('T14 · los ajustes rechazan claves secretas y modos de IA no válidos', () => {
  const { core, api } = newCore();
  assert.throws(() => api.setSetting('openai_api_key', 'sk-x'), /no permitido/);
  assert.throws(() => core.db.prepare("SELECT 1").get() && require('../src/core/system').settingsRepo(core.db).set('apiKey', 'x'), /secretos/);
  assert.throws(() => api.setSetting('aiMode', 'online'), /no válido/);
  api.setSetting('aiMode', 'manual');
  assert.equal(api.snapshot().settings.aiMode, 'manual');
  api.setSetting('aiMode', 'api');
  assert.equal(api.snapshot().settings.aiMode, 'api');
  core.close();
});

test('respuesta externa pegada queda como no verificada', () => {
  const { core, api } = newCore();
  const m = api.saveMachine({ alias: 'U1', modelId: 'model-cat-329e' });
  const s = api.createSession({ machineId: m, description: 'Prueba' });
  api.saveExternalAnswer(s, 'consulta', 'respuesta de prueba');
  const n = api.getSession(s).notes.find(x => x.author === 'externo');
  assert.ok(n);
  assert.equal(n.verified, 0);
  core.close();
});

test('T10 · los datos persisten al cerrar y reabrir', async () => {
  const { core, api, src, dataDir } = newCore();
  const m = api.saveMachine({ alias: 'Persistente', modelId: 'model-cat-329e', pin: 'PER1' });
  const s = api.createSession({ machineId: m, description: 'Persistencia' });
  api.addNote(s, 'Nota que debe sobrevivir');
  await importAll(core, [fixture(src, 'doc.pdf', fakePdf(1))]);
  core.close();
  const again = createCore({ dataDir });
  const snap = again.api.snapshot();
  assert.equal(snap.machines[0].alias, 'Persistente');
  assert.equal(snap.documents.length, 1);
  assert.ok(again.api.getSession(s).notes.some(n => n.body === 'Nota que debe sobrevivir'));
  assert.ok(fs.existsSync(again.api.documentPath(snap.documents[0].id)));
  again.close();
});

test('T17 · respaldo verificado y restauración con hashes', async () => {
  const { core, api, src, dataDir } = newCore();
  const m = api.saveMachine({ alias: 'Antes del respaldo', modelId: 'model-cat-329e' });
  await importAll(core, [fixture(src, 'a.pdf', fakePdf(1, 'a')), fixture(src, 'b.png', Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]))]);
  const b = await api.backupNow();
  assert.equal(b.files, 2);
  const v = await api.verifyBackup(b.dir);
  assert.ok(v.ok, v.problems.join(' '));
  assert.equal(v.manifest.counts.machines, 1);
  assert.ok(api.snapshot().lastBackup);

  // Cambios posteriores que la restauración debe deshacer
  api.saveMachine({ alias: 'Después del respaldo', modelId: 'model-cat-320cl' });
  // Se pierde un original de la biblioteca
  const lost = api.documentPath(api.snapshot().documents[0].id);
  fs.rmSync(lost);

  const r = await api.restoreBackup(b.dir);
  assert.ok(fs.existsSync(r.safetyCopy), 'copia de la base anterior');
  const snap = api.snapshot();
  assert.deepEqual(snap.machines.map(x => x.alias), ['Antes del respaldo']);
  assert.ok(fs.existsSync(lost), 'original recuperado');
  for (const d of snap.documents) assert.equal(await sha256File(api.documentPath(d.id)), d.sha256);
  assert.ok(api.integrityCheck().ok);
  assert.ok(m);
  core.close();
  assert.ok(dataDir);
});

test('T17 · un respaldo alterado se rechaza sin tocar la base actual', async () => {
  const { core, api, src } = newCore();
  api.saveMachine({ alias: 'Original', modelId: 'model-cat-329e' });
  await importAll(core, [fixture(src, 'a.pdf', fakePdf(1))]);
  const b = await api.backupNow();
  const f = v => path.join(b.dir, v.manifest.files[0].rel_path);
  const v0 = await api.verifyBackup(b.dir);
  fs.appendFileSync(f(v0), 'alterado');
  const v = await api.verifyBackup(b.dir);
  assert.equal(v.ok, false);
  assert.match(v.problems.join(' '), /huella/);
  await assert.rejects(api.restoreBackup(b.dir), /no es válido/);
  assert.equal(api.snapshot().machines[0].alias, 'Original');
  await assert.rejects(api.restoreBackup(tmp()), /no es válido/);
  core.close();
});

test('la biblioteca no se puede mover si ya tiene documentos', async () => {
  const { core, api, src } = newCore();
  const dir = tmp();
  assert.equal(api.setLibraryPath(dir), dir);
  await importAll(core, [fixture(src, 'a.pdf', fakePdf(1))]);
  assert.ok(api.documentPath(api.snapshot().documents[0].id).startsWith(dir));
  assert.throws(() => api.setLibraryPath(tmp()), /ya tiene documentos/);
  core.close();
});

test('números en formato local: horómetro admite miles, mediciones no', () => {
  const { parseNumber } = require('../src/core/catalog');
  assert.equal(parseNumber('1.234,5'), 1234.5);
  assert.equal(parseNumber('12.345'), 12345);
  assert.equal(parseNumber('0.345'), 0.345);
  assert.equal(parseNumber('12.345', { thousands: false }), 12.345);
  assert.equal(parseNumber('24,6', { thousands: false }), 24.6);
  assert.ok(Number.isNaN(parseNumber('1.234,5', { thousands: false })));
  assert.ok(Number.isNaN(parseNumber('24 V')));
});

test('rutas largas de Windows (más de 260 caracteres): base y respaldo funcionan', { skip: process.platform !== 'win32' }, async () => {
  const deep = path.join(tmp(), 'carpeta con un nombre bastante largo para probar'.repeat(3), 'y otra carpeta larga más'.repeat(3));
  const core = createCore({ dataDir: deep });
  core.api.saveMachine({ alias: 'Ruta larga', modelId: 'model-cat-329e' });
  const b = await core.api.backupNow();
  assert.ok(path.join(b.dir, 'heavydiag.db').length > 260);
  assert.ok((await core.api.verifyBackup(b.dir)).ok);
  core.close();
});
