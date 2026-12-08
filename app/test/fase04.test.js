'use strict';
/* Pruebas de la fase 04 (biblioteca y buscador) con FIXTURES SINTÉTICOS.
   Los códigos, valores y frases son inventados y están marcados como ficticios: no son datos de Caterpillar. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createCore } = require('../src/core');
const { ftsQuery } = require('../src/core/search');
const { makePdf, textImage } = require('./fixtures');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'hd-f04-'));
const write = (dir, name, data) => { const p = path.join(dir, name); fs.writeFileSync(p, data); return p; };
async function imp(core, files) { const r = core.importer.start(files.map(p => ({ path: p })), 'archivos'); await r.done; await core.importer.idle(); return r.itemIds; }

const manual = (rev, extra = []) => makePdf([
  { lines: ['Manual de servicio (SINTÉTICO)', 'Excavadora hidráulica 329E', `Publicación PRUE0004-${rev}`, 'Documento de prueba: todos los datos son ficticios.'] },
  { lines: ['Tabla de códigos (SINTÉTICO)', 'CID 0168 FMI 03 Tensión del sistema eléctrico alta (dato ficticio)',
    'La presión del sistema piloto se comprueba con el motor apagado (texto ficticio)', ...extra, 'Página 84'] },
  { image: textImage(['VALVULA DE ALIVIO DE PRUEBA', 'Texto escaneado ficticio']) }
]);

async function setup() {
  const dataDir = tmp(), src = tmp();
  const core = createCore({ dataDir });
  await imp(core, [write(src, 'manual-rev01.pdf', manual('01', ['Ajuste exclusivo de la revisión uno (ficticio)']))]);
  const doc = core.api.snapshot().documents[0];
  return { core, api: core.api, src, doc };
}

test('consulta FTS5 segura: términos entre comillas, frases y prefijo', () => {
  assert.equal(ftsQuery('presión piloto'), '"presión" "piloto"*');
  assert.equal(ftsQuery('"sistema piloto" motor'), '"sistema piloto" "motor"*');
  assert.equal(ftsQuery('abc OR ( NEAR *'), '"abc" "OR" "NEAR"*');
  assert.equal(ftsQuery('  ¿?  '), null);
});

test('T09 · buscar texto: resultado con documento, revisión y página; sin acentos; abre el original de esa revisión', async () => {
  const { core, api, doc } = await setup();
  const r = api.searchContent('presion piloto');
  assert.equal(r.results.length, 1);
  const hit = r.results[0];
  assert.equal(hit.documentId, doc.id);
  assert.equal(hit.title, doc.title);
  assert.equal(hit.revisionLabel, '01');
  assert.equal(hit.isCurrent, true);
  assert.equal(hit.page, 2);
  assert.equal(hit.printedLabel, '84', 'etiqueta impresa de la página');
  assert.match(hit.snippet, /\u0002presión\u0003/i, 'el término se marca en el extracto');
  const file = api.revisionPath(hit.revisionId);
  assert.ok(fs.existsSync(file.path) && file.mime === 'application/pdf');
  // frase exacta
  assert.equal(api.searchContent('"sistema piloto"').results.length, 1);
  assert.equal(api.searchContent('"piloto sistema"').results.length, 0);
  // texto reconocido por OCR también se encuentra, marcado como OCR
  const ocr = api.searchContent('alivio').results[0];
  assert.equal(ocr.page, 3);
  assert.equal(ocr.textSource, 'ocr');
  assert.ok(ocr.ocrConfidence > 60);
  // entradas raras no rompen la búsqueda
  assert.doesNotThrow(() => api.searchContent('"abc OR (* NEAR'));
  assert.equal(api.searchContent('').results.length, 0);
  core.close();
});

test('T09 · buscar un código: se encuentra como lo escribe el técnico y queda con su página y línea literal', async () => {
  const { core, api } = await setup();
  for (const q of ['168-03', 'CID 168 FMI 3', 'cid 0168 fmi 03']) {
    const r = api.searchContent(q);
    assert.equal(r.results[0].match, 'codigo', q);
    assert.equal(r.results[0].page, 2);
    assert.match(r.results[0].snippet, /\u0002CID 0168 FMI 03\u0003/);
  }
  const [g] = api.faultCodes({ q: '168-03' });
  assert.equal(g.key, 'CID-168-3');
  assert.equal(g.protocol, 'CID-FMI');
  assert.equal(g.occurrences[0].description, 'Tensión del sistema eléctrico alta (dato ficticio)', 'descripción copiada del documento, no generada');
  assert.equal(g.occurrences[0].printedLabel, '84');
  assert.equal(api.snapshot().faultCodeCount, 1);
  // En un caso: el código leído queda vinculado a su fuente
  const machineId = api.saveMachine({ modelId: 'model-cat-329e', alias: 'Excavadora de prueba', pin: 'PRUEBA-0004' });
  const sid = api.createSession({ machineId, mode: 'codigo', description: 'Código ficticio en el monitor' });
  assert.equal(api.addCode(sid, '168-03').documented, true);
  assert.equal(api.addCode(sid, '999-09').documented, false, 'un código que no está en ningún documento queda sin evidencia');
  const c = api.getSession(sid).codes[0];
  assert.equal(c.documented_page, 2);
  assert.equal(c.documented_code, 'CID 0168 FMI 03');
  assert.equal(c.documented_applies, 1);
  core.close();
});

test('filtros por modelo y tipo; las revisiones anteriores solo aparecen si se piden', async () => {
  const { core, api, src, doc } = await setup();
  assert.equal(api.searchContent('presion', { modelId: 'model-cat-329e' }).results.length, 1);
  assert.equal(api.searchContent('presion', { modelId: 'model-cat-320cl' }).results.length, 0);
  assert.equal(api.searchContent('presion', { kind: 'servicio' }).results.length, 1);
  assert.equal(api.searchContent('presion', { kind: 'boletin' }).results.length, 0);
  await imp(core, [write(src, 'manual-rev02.pdf', manual('02'))]);
  assert.equal(api.snapshot().documents.length, 1);
  assert.equal(api.searchContent('exclusivo').results.length, 0, 'el texto que solo está en la revisión anterior no aparece por defecto');
  const old = api.searchContent('exclusivo', { includeOld: true }).results;
  assert.equal(old.length, 1);
  assert.equal(old[0].isCurrent, false);
  assert.equal(old[0].revisionLabel, '01');
  const now = api.searchContent('presion').results;
  assert.deepEqual(now.map(r => [r.revisionLabel, r.isCurrent]), [['02', true]]);
  assert.equal(now[0].documentId, doc.id);
  core.close();
});

test('reprocesar conserva los códigos (y el vínculo con los casos); reconstruir el índice no pierde nada', async () => {
  const { core, api, doc } = await setup();
  const machineId = api.saveMachine({ modelId: 'model-cat-329e', alias: 'Excavadora de prueba', pin: 'PRUEBA-0005' });
  const sid = api.createSession({ machineId, mode: 'codigo', description: 'Prueba' });
  api.addCode(sid, '168-03');
  const before = api.faultCodes({ q: '168-03' })[0].occurrences[0].faultCodeId;
  api.reprocessDocument(doc.id); await core.importer.idle();
  assert.equal(api.faultCodes({ q: '168-03' })[0].occurrences[0].faultCodeId, before);
  assert.equal(api.getSession(sid).codes[0].fault_code_id, before);
  const r = api.rebuildIndex();
  assert.ok(r.chunks > 0 && r.codes === 1);
  assert.equal(api.searchContent('presion').results.length, 1);
  core.close();
});

test('citar una página en un caso: queda en la evidencia del caso, solo con texto literal', async () => {
  const { core, api } = await setup();
  const machineId = api.saveMachine({ modelId: 'model-cat-329e', alias: 'Excavadora de prueba', pin: 'PRUEBA-0006' });
  const sid = api.createSession({ machineId, mode: 'sintoma', description: 'Prueba de cita' });
  const hit = api.searchContent('presion piloto').results[0];
  const ref = api.citeInSession(sid, hit.revisionId, hit.page, hit.snippet);
  assert.equal(api.citeInSession(sid, hit.revisionId, hit.page, hit.snippet), ref, 'no se duplica');
  let ev = api.getSession(sid).evidence;
  assert.equal(ev.length, 1);
  assert.equal(ev[0].page_index, 2);
  assert.equal(ev[0].printed_label, '84');
  assert.ok(ev[0].quote && !/[\u0002\u0003]/.test(ev[0].quote));
  const ref2 = api.citeInSession(sid, hit.revisionId, 3, 'texto que no está en la página');
  assert.equal(api.getSession(sid).evidence.find(e => e.id === ref2).quote, null, 'una cita que no es literal no se guarda como cita');
  assert.ok(api.uncite(sid, ref));
  ev = api.getSession(sid).evidence;
  assert.equal(ev.length, 1);
  core.close();
});

test('T11 · sin red: importar, leer, buscar y consultar códigos funcionan sin ninguna conexión', async () => {
  const net = require('node:net'), http = require('node:http'), https = require('node:https');
  const saved = { fetch: globalThis.fetch, connect: net.Socket.prototype.connect, hreq: http.request, sreq: https.request };
  let attempts = 0;
  const block = () => { attempts++; throw new Error('Red bloqueada en la prueba'); };
  globalThis.fetch = block; net.Socket.prototype.connect = block; http.request = block; https.request = block;
  try {
    const { core, api } = await setup();
    assert.equal(api.snapshot().documents[0].process_status, 'listo');
    assert.equal(api.searchContent('alivio').results.length, 1, 'el OCR funciona sin descargar nada');
    assert.equal(api.searchContent('168-03').results.length, 1);
    assert.equal(api.faultCodes({}).length, 1);
    assert.equal(attempts, 0, 'nadie intentó conectarse');
    core.close();
  } finally {
    globalThis.fetch = saved.fetch; net.Socket.prototype.connect = saved.connect; http.request = saved.hreq; https.request = saved.sreq;
  }
});
