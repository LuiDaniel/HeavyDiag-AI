'use strict';
/* Pruebas de la fase 03 (importación inteligente) con FIXTURES SINTÉTICOS generados aquí.
   Los modelos inventados (SX-900, fabricante "Maquinaria Sintética") y las publicaciones PRUE…
   no corresponden a documentación real. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createCore } = require('../src/core');
const { sha256File } = require('../src/core/importer');
const { classify, detectLanguage, printedLabel, chunkText, compareRevisions } = require('../src/core/classifier');
const { makePdf, textImage, makeDocx } = require('./fixtures');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'hd-f03-'));
const SPANISH = 'Este documento sintético se usa para probar la aplicación. No contiene datos reales de la máquina y sirve para la lectura de las páginas en el programa con el texto del manual.';
function setup() { const dataDir = tmp(); const core = createCore({ dataDir }); return { core, api: core.api, dataDir, src: tmp() }; }
const write = (dir, name, data) => { const p = path.join(dir, name); fs.writeFileSync(p, data); return p; };
async function imp(core, files) { const r = core.importer.start(files.map(p => ({ path: p })), 'archivos'); await r.done; await core.importer.idle(); return r.itemIds; }
const item = (api, id) => api.snapshot().imports.find(i => i.id === id);
const docBy = (api, title) => api.snapshot().documents.find(d => d.title.includes(title));
const fts = (core, q) => core.db.prepare(`SELECT c.text FROM chunks_fts f JOIN document_chunks c ON c.rowid = f.rowid WHERE chunks_fts MATCH ?`).all(q);

test('clasificador: tipo, idioma, publicación, revisión y etiqueta de página', () => {
  const r = classify({ pages: [{ index: 1, source: 'texto', text: `Manual de Operación y Mantenimiento (SINTÉTICO)\nExcavadora hidráulica 329E\nPublicación PRUE0001-02\n${SPANISH}` }],
    models: [{ id: 'm329', name: '329E' }, { id: 'm320', name: '320C L' }] });
  assert.equal(r.kind.value, 'operacion_mantenimiento');
  assert.equal(r.language.value, 'es');
  assert.equal(r.publication.value, 'PRUE0001');
  assert.equal(r.revision.value, '02');
  assert.deepEqual(r.models.map(m => [m.value, m.strength]), [['m329', 'fuerte']]);
  assert.equal(r.models[0].text, 'Excavadora hidráulica 329E', 'la evidencia es la línea literal');
  assert.equal(printedLabel('texto\nPágina 23'), '23');
  assert.equal(detectLanguage('corto'), null);
  assert.ok(chunkText('x'.repeat(2500)).length >= 3);
  assert.ok(compareRevisions('10', '02') > 0 && compareRevisions('A', 'B') < 0 && compareRevisions(null, '01') === null);
});

test('clasificador: "320C" no se confunde con "320C L" y nunca deduce una serie del modelo', () => {
  const models = [{ id: 'm320', name: '320C L' }];
  assert.equal(classify({ pages: [{ index: 1, source: 'texto', text: 'Manual de servicio de la excavadora 320C para pruebas' }], models }).models.length, 0);
  const r = classify({ pages: [{ index: 1, source: 'texto', text: 'Manual de servicio\nExcavadora hidráulica 320CL' }], models });
  assert.equal(r.models.length, 1);
  assert.equal(r.serials.length, 0, 'sin serie escrita no hay candidato de serie');
});

test('T03 · PDF con texto + página escaneada e imagen: extracción y OCR con estados reales, original intacto', async () => {
  const { core, api, src } = setup();
  const scan = textImage(['PAGINA ESCANEADA SINTETICA', 'Prueba de reconocimiento']);
  const pdf = write(src, 'mixto.pdf', makePdf([{ lines: ['Manual de servicio (SINTÉTICO)', 'Primera página con capa de texto', 'Página 1'] }, { image: scan }]));
  const png = write(src, 'scan0001.png', textImage(['Boletin tecnico SINTETICO', 'Fotografia de una placa de prueba']).png);
  const before = await sha256File(pdf);
  await imp(core, [pdf, png]);
  const d = docBy(api, 'mixto');
  assert.equal(d.process_status, 'listo');
  assert.equal(d.text_layer, 'mixto');
  assert.equal(d.page_count, 2);
  const pages = api.documentPages(d.id);
  assert.deepEqual(pages.map(p => p.text_source), ['texto', 'ocr']);
  assert.ok(pages[1].ocr_confidence > 60, 'confianza del OCR registrada');
  assert.equal(pages[0].printed_label, '1');
  assert.match(api.documentPageText(d.revision_id, 2).text, /ESCANEADA/);
  assert.equal(await sha256File(api.documentPath(d.id)), before, 'el original no cambia');
  assert.ok(fts(core, 'escaneada').length >= 1, 'el texto del OCR queda indexado (FTS5)');
  assert.ok(fts(core, 'capa').length >= 1);
  const img = api.snapshot().documents.find(x => x.original_name === 'scan0001.png');
  assert.equal(img.text_layer, 'ocr');
  assert.equal(img.doc_kind, 'boletin', 'tipo detectado por OCR');
  assert.equal(img.title, 'Boletin tecnico SINTETICO', 'nombre de archivo genérico → título de la portada');
  core.close();
});

test('T03 · sin OCR activado, la página escaneada queda marcada "sin texto" (no se inventa texto)', async () => {
  const { core, api, src } = setup();
  api.setSetting('ocr', false);
  await imp(core, [write(src, 'solo-imagen.pdf', makePdf([{ image: textImage(['TEXTO EN IMAGEN']) }]))]);
  const d = api.snapshot().documents[0];
  assert.equal(d.text_layer, 'sin_texto');
  assert.equal(d.process_status, 'listo');
  assert.match(d.process_progress, /sin texto legible/);
  assert.equal(api.documentPages(d.id)[0].text_source, 'ninguno');
  core.close();
});

test('T05 · modelo nuevo con evidencia explícita: alta automática provisional con su evidencia', async () => {
  const { core, api, src } = setup();
  await imp(core, [write(src, 'documento.pdf', makePdf([{ lines: ['Fabricante: Maquinaria Sintética S.A.', 'Manual de servicio (SINTÉTICO)', 'Excavadora hidráulica SX-900', SPANISH.slice(0, 90), SPANISH.slice(90)] }]))]);
  const snap = api.snapshot();
  const m = snap.models.find(x => x.name === 'SX-900');
  assert.ok(m, 'modelo creado');
  assert.equal(m.manufacturer, 'Maquinaria Sintética S.A.');
  const row = core.db.prepare('SELECT status, created_from, equipment_type FROM equipment_models WHERE id = ?').get(m.id);
  assert.deepEqual({ ...row }, { status: 'provisional', created_from: 'importacion', equipment_type: 'Excavadora hidráulica' });
  const d = snap.documents[0];
  assert.equal(d.classification, 'provisional');
  assert.equal(d.applicability[0].status, 'provisional');
  assert.equal(d.applicability[0].page, 1);
  assert.equal(d.applicability[0].quote, 'Excavadora hidráulica SX-900');
  assert.ok(snap.activity.some(a => a.action === 'modelo.creado'), 'alta auditada');
  core.close();
});

test('T05 · sin fabricante escrito no se crea ningún modelo (queda pendiente)', async () => {
  const { core, api, src } = setup();
  await imp(core, [write(src, 'x.pdf', makePdf([{ lines: ['Manual de servicio', 'Excavadora hidráulica ZQ-450', 'Documento de prueba sintético sin fabricante'] }]))]);
  const snap = api.snapshot();
  assert.equal(snap.models.length, 2, 'solo los modelos piloto');
  assert.equal(snap.documents[0].classification, 'revision');
  assert.ok(snap.documents[0].candidates.some(c => c.value === 'nuevo:ZQ-450|Excavadora hidráulica'));
  core.close();
});

test('T06 · documento multimodelo y ambiguo: varias asociaciones en revisión, serie solo como candidato', async () => {
  const { core, api, src } = setup();
  await imp(core, [
    write(src, 'multi.pdf', makePdf([{ lines: ['Pruebas y ajustes (SINTÉTICO)', 'Aplica a: Excavadoras 320C L y 329E', 'Serie PRB00001-UP', 'Documento de prueba'] }])),
    write(src, 'ambiguo.pdf', makePdf([{ lines: ['Notas de taller (SINTÉTICO)', 'Texto sin identificación de máquina ni de modelo', 'Página 4'] }]))
  ]);
  const multi = docBy(api, 'multi'), amb = docBy(api, 'ambiguo');
  assert.equal(multi.classification, 'revision');
  assert.deepEqual(multi.models.sort(), ['model-cat-320cl', 'model-cat-329e']);
  assert.ok(multi.applicability.every(a => a.status === 'provisional' && a.quote.includes('Aplica a')));
  assert.ok(multi.candidates.some(c => c.field === 'serie' && c.value === 'PRB00001-UP' && c.status === 'pendiente'));
  assert.equal(core.db.prepare('SELECT COUNT(*) AS n FROM serial_ranges').get().n, 0, 'no se crea ningún rango de serie');
  assert.equal(amb.classification, 'desconocido');
  assert.deepEqual(amb.models, []);
  assert.ok(fts(core, 'taller').length >= 1, 'el documento desconocido sigue siendo consultable');
  core.close();
});

test('T07 · corregir la clasificación actualiza la biblioteca sin duplicar el original ni perder el índice', async () => {
  const { core, api, src } = setup();
  await imp(core, [write(src, 'multi.pdf', makePdf([{ lines: ['Pruebas y ajustes (SINTÉTICO)', 'Aplica a: Excavadoras 320C L y 329E'] }]))]);
  const d = api.snapshot().documents[0];
  const chunks = d.chunk_count;
  api.acceptCandidate(d.id);
  let after = api.snapshot().documents[0];
  assert.equal(after.classification, 'validado');
  assert.ok(after.applicability.every(a => a.status === 'validado' && a.quote), 'la evidencia se conserva al confirmar');
  api.classifyDocument(d.id, { title: 'Pruebas y ajustes', kind: 'servicio', modelIds: ['model-cat-329e'] });
  after = api.snapshot().documents[0];
  assert.deepEqual(after.models, ['model-cat-329e']);
  assert.equal(after.chunk_count, chunks);
  assert.equal(core.db.prepare('SELECT COUNT(*) AS n FROM document_revisions').get().n, 1);
  // Reprocesar no deshace la decisión del técnico
  api.reprocessDocument(d.id); await core.importer.idle();
  assert.deepEqual(api.snapshot().documents[0].models, ['model-cat-329e']);
  assert.equal(api.snapshot().documents[0].classification, 'validado');
  core.close();
});

test('T08 · nueva revisión: se agrega a la publicación y la anterior se conserva con sus páginas', async () => {
  const { core, api, src } = setup();
  const r1 = write(src, 'omm-rev01.pdf', makePdf([{ lines: ['Manual de Operación y Mantenimiento (SINTÉTICO)', 'Excavadora hidráulica 329E', 'Publicación PRUE0001-01', 'Contenido de la revisión uno'] }]));
  const r2 = write(src, 'omm-rev02.pdf', makePdf([{ lines: ['Manual de Operación y Mantenimiento (SINTÉTICO)', 'Excavadora hidráulica 329E', 'Publicación PRUE0001-02', 'Contenido de la revisión dos'] }]));
  await imp(core, [r1]);
  const d1 = api.snapshot().documents[0];
  api.acceptCandidate(d1.id);
  const oldRev = d1.revision_id;
  const oldEvidence = core.db.prepare('SELECT COUNT(*) AS n FROM evidence_refs WHERE revision_id = ?').get(oldRev).n;
  const [it] = await imp(core, [r2]);
  assert.equal(item(api, it).outcome, 'nueva_revision');
  const docs = api.snapshot().documents;
  assert.equal(docs.length, 1, 'misma publicación, un solo documento');
  const d = docs[0];
  assert.equal(d.revision_count, 2);
  assert.equal(d.revision_label, '02');
  assert.equal(d.classification, 'revision', 'la nueva revisión se debe confirmar');
  const revs = api.documentRevisions(d.id);
  assert.equal(revs.find(r => r.revision_label === '02').supersedes_id, oldRev);
  assert.ok(fs.existsSync(path.join(api.snapshot().paths.libraryPath, revs.find(r => r.id === oldRev).rel_path)), 'original anterior intacto');
  assert.ok(core.db.prepare('SELECT COUNT(*) AS n FROM document_pages WHERE revision_id = ?').get(oldRev).n > 0, 'páginas anteriores conservadas');
  assert.equal(core.db.prepare('SELECT COUNT(*) AS n FROM evidence_refs WHERE revision_id = ?').get(oldRev).n, oldEvidence, 'referencias históricas intactas');
  // Importar después una revisión más antigua no cambia la vigente
  await imp(core, [write(src, 'omm-rev00.pdf', makePdf([{ lines: ['Manual de Operación y Mantenimiento (SINTÉTICO)', 'Publicación PRUE0001-00'] }]))]);
  assert.equal(api.snapshot().documents[0].revision_label, '02');
  assert.equal(api.documentRevisions(d.id).length, 3);
  core.close();
});

test('T12 · archivo PDF ilegible se aísla: el original queda guardado y el lote continúa', async () => {
  const { core, api, src } = setup();
  const [bad, good] = await imp(core, [write(src, 'roto.pdf', Buffer.from('%PDF-1.4\nesto no es un PDF válido')), write(src, 'bueno.pdf', makePdf([{ lines: ['Manual de servicio', 'Documento de prueba sintético legible'] }]))]);
  assert.equal(item(api, bad).outcome, 'importado');
  assert.equal(item(api, bad).process_status, 'error');
  assert.match(item(api, bad).process_error, /No se pudo leer el PDF/);
  assert.equal(item(api, good).process_status, 'listo');
  assert.ok(fs.existsSync(api.documentPath(item(api, bad).document_id)), 'el original ilegible se conserva');
  core.close();
});

test('T12 · cancelar durante el OCR conserva el original y permite reintentar', async () => {
  const { core, api, src } = setup();
  const pages = Array.from({ length: 4 }, (_, i) => ({ image: textImage([`PAGINA ${i + 1} SINTETICA`]) }));
  const r = core.importer.start([{ path: write(src, 'escaneado.pdf', makePdf(pages)) }], 'archivos');
  await new Promise((res, rej) => {
    const t = setTimeout(() => rej(new Error('no empezó el OCR')), 20000);
    const onRev = e => { if (/OCR/.test(e.progress || '')) { core.importer.off('revision', onRev); clearTimeout(t); core.importer.cancel(r.jobId); res(); } };
    core.importer.on('revision', onRev);
  });
  await r.done; await core.importer.idle();
  const it = item(api, r.itemIds[0]);
  assert.equal(it.outcome, 'cancelado');
  assert.equal(it.process_status, 'cancelado');
  assert.ok(fs.existsSync(api.documentPath(it.document_id)));
  await core.importer.retry(it.id); await core.importer.idle();
  const again = item(api, it.id);
  assert.equal(again.outcome, 'importado');
  assert.equal(again.process_status, 'listo');
  assert.equal(api.documentPages(again.document_id).filter(p => p.text_source === 'ocr').length, 4);
  core.close();
});

test('reanudable: lo pendiente se procesa al volver a abrir la app', async () => {
  const dataDir = tmp(), src = tmp();
  const core = createCore({ dataDir, autoProcess: false });
  core.importer.ocrEnabled = () => false;
  // Simula un cierre: se registra el original pero no se procesa
  core.importer._processRevision = async () => {};
  await imp(core, [write(src, 'pendiente.pdf', makePdf([{ lines: ['Manual de servicio', 'Texto pendiente de extraer al reabrir'] }]))]);
  assert.equal(core.api.snapshot().documents[0].process_status, 'pendiente');
  core.close();
  const again = createCore({ dataDir });
  await again.importer.idle();
  const d = again.api.snapshot().documents[0];
  assert.equal(d.process_status, 'listo');
  assert.ok(d.chunk_count > 0);
  again.close();
});

test('DOCX y TXT: texto extraído e indexado', async () => {
  const { core, api, src } = setup();
  await imp(core, [write(src, 'nota.docx', makeDocx(['Boletín técnico (SINTÉTICO)', 'Instrucción de prueba con acentos: ñandú'])), write(src, 'apuntes.txt', 'Apuntes de taller sintéticos\nsegunda línea')]);
  const docx = docBy(api, 'nota'), txt = docBy(api, 'apuntes');
  assert.equal(docx.doc_kind, 'boletin');
  assert.equal(docx.text_layer, 'texto');
  assert.equal(txt.process_status, 'listo');
  assert.ok(fts(core, 'ñandú').length === 1);
  core.close();
});

test('migración: actualizar una base existente guarda antes una copia', () => {
  const { DatabaseSync } = require('node:sqlite');
  const { openDb } = require('../src/core/db');
  const dir = tmp(), file = path.join(dir, 'heavydiag.db');
  openDb(file).close();
  const raw = new DatabaseSync(file);
  raw.exec("DELETE FROM schema_migrations WHERE version IN (3, 4, 5); DROP INDEX ix_ai_session; ALTER TABLE ai_exchanges DROP COLUMN model; ALTER TABLE ai_exchanges DROP COLUMN endpoint; ALTER TABLE ai_exchanges DROP COLUMN fragments_json; ALTER TABLE ai_exchanges DROP COLUMN checks_json; DROP INDEX ix_codes_key; ALTER TABLE fault_codes DROP COLUMN code_key; ALTER TABLE document_revisions DROP COLUMN processor_version; ALTER TABLE document_revisions DROP COLUMN processed_at; ALTER TABLE document_revisions DROP COLUMN process_error; ALTER TABLE document_revisions DROP COLUMN process_progress; DROP INDEX ix_revisions_process; ALTER TABLE document_revisions DROP COLUMN process_status; DROP INDEX ix_documents_publication; DROP INDEX ix_evidence_revision;");
  raw.close();
  const db = openDb(file);
  assert.deepEqual(db.appliedMigrations, [3, 4, 5]);
  assert.ok(db.migrationBackup && fs.existsSync(db.migrationBackup), 'copia previa a migrar');
  db.close();
});
