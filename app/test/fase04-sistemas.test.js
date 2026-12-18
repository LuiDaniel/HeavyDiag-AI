'use strict';
/* Pruebas del filtro por sistema (fase 04) con FIXTURES SINTÉTICOS.
   Los textos son inventados y están marcados como ficticios: no son datos de Caterpillar. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { createCore } = require('../src/core');
const { detectSystems } = require('../src/core/systems');
const { makePdf } = require('./fixtures');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'hd-sys-'));
const write = (dir, name, data) => { const p = path.join(dir, name); fs.writeFileSync(p, data); return p; };
async function imp(core, files) { const r = core.importer.start(files.map(p => ({ path: p })), 'archivos'); await r.done; await core.importer.idle(); return r.itemIds; }

const manual = () => makePdf([
  { lines: ['Manual de servicio (SINTÉTICO)', 'Excavadora hidráulica 329E', 'Publicación PRUESYS-01', 'Documento de prueba: todos los datos son ficticios.'] },
  { lines: ['Sistema hidráulico (SINTÉTICO)', 'Prueba de presión de la bomba hidráulica con el motor apagado (ficticio)'] },
  { lines: ['Alternador (SINTÉTICO)', 'Prueba de presión: revisar el conector del alternador (texto ficticio)'] },
  { lines: ['Radiador y refrigerante (SINTÉTICO)', 'Comprobar la presión del tapón del radiador (dato ficticio)'] },
  { lines: ['Notas generales (SINTÉTICO)', 'Presión registrada en la libreta del técnico (ficticio)'] }
]);

async function setup() {
  const dataDir = tmp(), src = tmp();
  const core = createCore({ dataDir });
  await imp(core, [write(src, 'manual-sistemas.pdf', manual())]);
  const doc = core.api.snapshot().documents[0];
  return { core, api: core.api, dataDir, doc, rev: doc.current_revision_id || doc.revision_id };
}
const pagesOf = (r) => r.results.map(h => h.page).sort((a, b) => a - b);

test('sistemas: términos fuertes bastan, uno débil solo no; sin acentos y con la línea literal como evidencia', () => {
  const h = detectSystems('Título\nPrueba del Sistema Hidráulico en taller\notra línea');
  assert.deepEqual(h.map(s => s.systemId), ['sys-hidraulico']);
  assert.equal(h[0].evidence, 'Prueba del Sistema Hidráulico en taller', 'evidencia literal, con sus acentos');
  assert.deepEqual(detectSystems('Revisar el sensor'), [], 'un término débil no alcanza');
  assert.deepEqual(detectSystems('Revisar el sensor y el conector').map(s => s.systemId), ['sys-electrico'], 'dos términos débiles distintos sí');
  assert.deepEqual(detectSystems('con el motor apagado'), [], '"motor" a secas no asigna el sistema Motor');
  assert.deepEqual(detectSystems('Check the TRACK TENSION and the idler').map(s => s.systemId), ['sys-rodaje']);
  assert.deepEqual(detectSystems(''), []);
});

test('filtro por sistema: la búsqueda solo devuelve páginas de ese sistema y cada resultado dice sus sistemas', async () => {
  const { core, api } = await setup();
  try {
    assert.deepEqual(pagesOf(api.searchContent('presion')), [2, 3, 4, 5]);
    assert.deepEqual(pagesOf(api.searchContent('presion', { systemId: 'sys-hidraulico' })), [2]);
    assert.deepEqual(pagesOf(api.searchContent('presion', { systemId: 'sys-electrico' })), [3]);
    assert.deepEqual(pagesOf(api.searchContent('presion', { systemId: 'sys-refrigeracion' })), [4]);
    assert.deepEqual(pagesOf(api.searchContent('presion', { systemId: 'sys-rodaje' })), []);
    const hit = api.searchContent('alternador').results[0];
    assert.deepEqual(hit.systems, ['sys-electrico']);
    // el catálogo cuenta páginas y documentos por sistema
    const sys = Object.fromEntries(api.snapshot().systems.map(s => [s.id, s]));
    assert.equal(sys['sys-hidraulico'].pages, 1);
    assert.equal(sys['sys-hidraulico'].documents.length, 1);
    assert.equal(sys['sys-rodaje'].pages, 0);
    // la página muestra su propuesta con la evidencia literal
    const p2 = api.documentPageText(hit.revisionId, 2);
    const hid = p2.systems.find(s => s.system_id === 'sys-hidraulico');
    assert.equal(hid.status, 'propuesto');
    assert.equal(hid.method, 'regla');
    assert.ok(p2.text.includes(hid.evidence_text), 'la evidencia está tal cual en la página');
  } finally { core.close(); }
});

test('el técnico quita y agrega sistemas; sus decisiones sobreviven al reprocesar y a reconstruir el índice', async () => {
  const { core, api, doc } = await setup();
  try {
    const revId = api.searchContent('alternador').results[0].revisionId;
    api.setPageSystem(revId, 2, 'sys-hidraulico', false);                 // quitar la propuesta
    api.setPageSystem(revId, 5, 'sys-motor', true);                       // agregar a mano
    assert.throws(() => api.setPageSystem(revId, 99, 'sys-motor', true), /Página inexistente/);
    assert.throws(() => api.setPageSystem(revId, 2, 'sys-nada', true), /Sistema inexistente/);
    const check = () => {
      assert.deepEqual(pagesOf(api.searchContent('presion', { systemId: 'sys-hidraulico' })), []);
      assert.deepEqual(pagesOf(api.searchContent('presion', { systemId: 'sys-motor' })), [5]);
      const s = api.documentPageText(revId, 2).systems.find(x => x.system_id === 'sys-hidraulico');
      assert.equal(s.status, 'rechazado', 'lo quitado queda registrado y no se vuelve a proponer');
    };
    check();
    api.reprocessDocument(doc.id); await core.importer.idle();
    check();
    api.rebuildIndex();
    check();
    assert.ok(api.snapshot().activity.some(a => a.action === 'sistema.quitado'), 'queda en la auditoría');
  } finally { core.close(); }
});

test('un esquema hidráulico asigna el sistema hidráulico a todas sus páginas', async () => {
  const { core, api, doc } = await setup();
  try {
    assert.deepEqual(pagesOf(api.searchContent('presion', { systemId: 'sys-hidraulico' })), [2]);
    api.classifyDocument(doc.id, { title: doc.title, kind: 'esquema_hidraulico', modelIds: [] });
    assert.deepEqual(pagesOf(api.searchContent('presion', { systemId: 'sys-hidraulico' })), [2, 3, 4, 5]);
    const s = api.documentPageText(api.searchContent('alternador').results[0].revisionId, 5).systems;
    assert.deepEqual(s.map(x => [x.system_id, x.method]), [['sys-hidraulico', 'tipo_documento']]);
  } finally { core.close(); }
});

test('migración 0005: una base v0.4 recibe los sistemas de sus documentos ya leídos, sin volver a leerlos', async () => {
  const { core, dataDir } = await setup();
  core.close();
  const raw = new DatabaseSync(path.join(dataDir, 'heavydiag.db'));
  raw.exec('DROP TABLE page_systems; DELETE FROM schema_migrations WHERE version = 5;');
  raw.close();
  const again = createCore({ dataDir, autoProcess: false });
  try {
    assert.ok(again.api.snapshot().migrationBackup, 'copia de la base antes de migrar');
    assert.deepEqual(pagesOf(again.api.searchContent('presion', { systemId: 'sys-electrico' })), [3]);
  } finally { again.close(); }
});
