'use strict';
/* Pruebas de la fase 05 (asistente con IA) con FIXTURES SINTÉTICOS y una red simulada:
   ninguna prueba se conecta a internet ni usa claves reales. Los datos de los manuales son ficticios. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createCore } = require('../src/core');
const { memoryStore, unavailableStore, script } = require('../src/core/credman');
const { checkAnswer } = require('../src/core/ai');
const { normalizeBaseUrl, endpointInfo } = require('../src/core/ai-providers');
const { makePdf } = require('./fixtures');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'hd-f05-'));
const KEY = 'sk-prueba-FICTICIA-0123456789abcdef';

/** fetch simulado: registra cada petición y responde como el proveedor indicado. */
function fakeNet(reply = 'Comprobar la presión piloto con el motor apagado [F1].', { status = 200 } = {}) {
  const calls = [];
  const fetch = async (url, init = {}) => {
    const u = String(url);
    const body = init.body ? JSON.parse(init.body) : null;
    const headers = Object.fromEntries(new Headers(init.headers || {}).entries());
    calls.push({ url: u, body, headers });
    if (status !== 200) return new Response(JSON.stringify({ type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } }), { status, headers: { 'content-type': 'application/json' } });
    let json;
    if (u.includes('/v1/messages')) json = { id: 'msg_1', type: 'message', role: 'assistant', model: body.model, content: [{ type: 'text', text: reply }], stop_reason: 'end_turn', stop_details: null, usage: { input_tokens: 10, output_tokens: 5 } };
    else if (u.endsWith('/responses')) json = { id: 'resp_1', object: 'response', model: body.model, status: 'completed', output: [{ type: 'message', id: 'm1', role: 'assistant', status: 'completed', content: [{ type: 'output_text', text: reply, annotations: [] }] }], usage: { input_tokens: 10, output_tokens: 5 } };
    else if (u.endsWith('/chat/completions')) json = { id: 'c1', object: 'chat.completion', model: body.model, choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content: reply } }], usage: { prompt_tokens: 10, completion_tokens: 5 } };
    else return new Response('{}', { status: 404 });
    return new Response(JSON.stringify(json), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  return { fetch, calls };
}

const manual = makePdf([
  { lines: ['Manual de servicio (SINTÉTICO)', 'Excavadora hidráulica 329E', 'Publicación PRUE0005-01', 'Documento de prueba: todos los datos son ficticios.'] },
  { lines: ['Sistema piloto (SINTÉTICO)', 'La presión del sistema piloto se comprueba con el motor apagado (texto ficticio)', 'Presión piloto de prueba: 3900 kPa (dato ficticio)', 'Página 84'] },
  { lines: ['Tabla de códigos (SINTÉTICO)', 'CID 0168 FMI 03 Tensión del sistema eléctrico alta (dato ficticio)'] }
]);

async function setup({ secrets = memoryStore(), net = fakeNet(), withDoc = true } = {}) {
  const dataDir = tmp(), src = tmp();
  const core = createCore({ dataDir, secrets, fetch: net.fetch });
  if (withDoc) {
    const p = path.join(src, 'manual.pdf'); fs.writeFileSync(p, manual);
    const r = core.importer.start([{ path: p }], 'archivos'); await r.done; await core.importer.idle();
  }
  return { core, api: core.api, net, secrets, dataDir };
}
function addCase(api) {
  const machineId = api.saveMachine({ alias: 'Excavadora de prueba', modelId: 'model-cat-329e' });
  return api.createSession({ machineId, mode: 'sintoma', description: 'Movimientos lentos del brazo (caso ficticio)' });
}
const scan = dir => {
  let all = '';
  const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else all += fs.readFileSync(p).toString('latin1'); } };
  walk(dir); return all;
};

test('T13 · IA no configurada: la app funciona, el modo manual prepara la consulta y nada sale de la computadora', async () => {
  const { api, net } = await setup({ secrets: unavailableStore() });
  const st = await api.aiStatus();
  assert.equal(st.mode, 'none');
  assert.equal(st.ready, false);
  assert.equal(st.keys.anthropic, false);
  // La búsqueda y el resto siguen funcionando
  assert.equal(api.searchContent('presion piloto').results.length, 1);
  // Modo manual: consulta lista para copiar, con fragmentos citados
  api.setSetting('aiMode', 'manual');
  const pv = api.aiPrepare({ question: '¿Cómo compruebo la presión piloto?' });
  assert.equal(pv.target, 'manual');
  assert.match(pv.text, /\[F1\] «.+» · rev\. .+ · página 84/);
  await assert.rejects(api.aiSend(pv.id, { confirmed: true, hash: pv.hash }), /venció|ya se usó/);
  // Sin clave el modo API no envía y lo explica
  api.setSetting('aiMode', 'api');
  const pv2 = api.aiPrepare({ question: 'presión piloto' });
  await assert.rejects(api.aiSend(pv2.id, { confirmed: true, hash: pv2.hash }), /Falta la clave/);
  await assert.rejects(api.aiSetKey('anthropic', KEY), /Windows/);
  assert.equal(net.calls.length, 0, 'ninguna conexión');
});

test('T14 · rechazar el envío: sin consentimiento no sale nada; se envía exactamente la vista previa', async () => {
  const { core, api, net } = await setup();
  await api.aiSetKey('anthropic', KEY);
  api.setSetting('aiMode', 'api');
  const sid = addCase(api);
  const pv = api.aiPrepare({ question: '¿Cómo compruebo la presión piloto?', sessionId: sid });
  assert.equal(net.calls.length, 0, 'preparar no usa la red');
  assert.equal(pv.provider, 'anthropic');
  assert.equal(pv.model, 'claude-opus-5-5');
  assert.ok(pv.fragments.length >= 1 && pv.fragments.length <= 3);
  // sin confirmar o con otro texto: rechazado
  await assert.rejects(api.aiSend(pv.id, {}), /Confirma el envío/);
  await assert.rejects(api.aiSend(pv.id, { confirmed: true, hash: 'otro' }), /no coincide/);
  // cancelar: no se envía y queda constancia
  assert.equal(api.aiDiscard(pv.id), true);
  await assert.rejects(api.aiSend(pv.id, { confirmed: true, hash: pv.hash }), /venció|ya se usó/);
  assert.equal(net.calls.length, 0);
  assert.ok(core.db.prepare("SELECT 1 FROM audit_log WHERE action = 'ia.envio.cancelado'").get());
  // aprobado: viaja exactamente lo mostrado
  const ok = api.aiPrepare({ question: '¿Cómo compruebo la presión piloto?', sessionId: sid });
  const r = await api.aiSend(ok.id, { confirmed: true, hash: ok.hash });
  assert.equal(net.calls.length, 1);
  const sent = net.calls[0];
  assert.match(sent.url, /^https:\/\/api\.anthropic\.com\/v1\/messages/);
  assert.equal(sent.body.system, ok.system);
  assert.deepEqual(sent.body.messages, [{ role: 'user', content: ok.user }]);
  assert.equal(ok.text, `[Instrucciones para la IA]\n${ok.system}\n\n[Consulta]\n${ok.user}`);
  assert.ok([sent.headers['x-api-key'], sent.headers.authorization].some(h => h && h.includes(KEY)), 'la clave va solo en la cabecera de la petición');
  assert.ok(!JSON.stringify(sent.body).includes(KEY), 'la clave no va en el cuerpo');
  // una vista previa se envía una sola vez
  await assert.rejects(api.aiSend(ok.id, { confirmed: true, hash: ok.hash }), /venció|ya se usó/);
  assert.deepEqual(r.checks.cited, [1]);
  // la clave no aparece en la base, el registro ni la carpeta de datos
  core.close();
  assert.ok(!scan(core.dataDir).includes(KEY), 'la clave no está en ningún archivo de datos');
});

test('T14 · errores del proveedor: mensaje claro y sin la clave', async () => {
  const { core, api } = await setup({ net: fakeNet('', { status: 401 }) });
  await api.aiSetKey('anthropic', KEY);
  api.setSetting('aiMode', 'api');
  const pv = api.aiPrepare({ question: 'presión piloto' });
  await assert.rejects(api.aiSend(pv.id, { confirmed: true, hash: pv.hash }), e => /rechazó la clave/.test(e.message) && !e.message.includes(KEY));
  assert.ok(core.db.prepare("SELECT 1 FROM audit_log WHERE action = 'ia.envio.fallido'").get());
  assert.ok(!JSON.stringify(core.db.prepare('SELECT * FROM audit_log').all()).includes(KEY));
});

test('T15 · sin documento aplicable: la consulta lo dice y los valores sin fuente se marcan', async () => {
  const net = fakeNet('La presión de alivio principal es 34300 kPa.');
  const { api } = await setup({ withDoc: false, net });
  await api.aiSetKey('anthropic', KEY);
  api.setSetting('aiMode', 'api');
  const pv = api.aiPrepare({ question: '¿Cuál es la presión de alivio principal?' });
  assert.equal(pv.fragments.length, 0);
  assert.match(pv.user, /Ninguno: no hay páginas indexadas/);
  assert.match(pv.system, /Sin evidencia en los manuales indexados/);
  const r = await api.aiSend(pv.id, { confirmed: true, hash: pv.hash });
  assert.equal(r.checks.noFragments, true);
  assert.deepEqual(r.checks.unsupportedValues, ['34300 kPa']);
});

test('citas: valores que sí están en el fragmento, citas inexistentes y nota “no verificada” en el caso', async () => {
  const net = fakeNet('Presión piloto: 3900 kPa [F1]. Revisar también [F7].');
  const { core, api } = await setup({ net });
  await api.aiSetKey('anthropic', KEY);
  api.setSetting('aiMode', 'api');
  const sid = addCase(api);
  const pv = api.aiPrepare({ question: 'presión piloto', sessionId: sid });
  assert.equal(pv.fragments[0].page, 2);
  assert.equal(pv.fragments[0].printedLabel, '84');
  const r = await api.aiSend(pv.id, { confirmed: true, hash: pv.hash });
  assert.deepEqual(r.checks.cited, [1]);
  assert.deepEqual(r.checks.unknownCitations, [7]);
  assert.deepEqual(r.checks.unsupportedValues, []);
  const s = api.getSession(sid);
  const note = s.notes.find(n => n.author === 'ia');
  assert.ok(note && note.verified === 0, 'nota del asistente no verificada');
  assert.match(note.body, /Fuentes citadas: \[F1\] «.+» · rev\. .+ · página 84/);
  // el fragmento es texto literal de la página: se puede citar en el caso
  api.citeInSession(sid, pv.fragments[0].revisionId, pv.fragments[0].page, pv.fragments[0].text.slice(0, 200));
  assert.ok(api.getSession(sid).evidence.some(e => e.quote));
  const h = api.aiHistory({ sessionId: sid })[0];
  assert.equal(h.mode, 'cloud');
  assert.equal(h.model, 'claude-opus-5-5');
  assert.equal(h.fragments.length, pv.fragments.length);
  assert.equal(h.payload_sent, pv.text);
  core.close();
});

test('recuperación limitada: máximo 3 fragmentos, el código escrito va primero', async () => {
  const { api } = await setup();
  const pv = api.aiPrepare({ question: 'El monitor muestra 168-03 y la presión piloto baja, ¿qué reviso del sistema eléctrico?', target: 'manual' });
  assert.ok(pv.fragments.length <= 3);
  assert.equal(pv.fragments[0].page, 3, 'la página del código primero');
  assert.match(pv.fragments[0].text, /CID 0168 FMI 03/);
});

test('OpenAI y servidor compatible (IA local sin internet) usan la misma vista previa', async () => {
  const { core, api, net } = await setup();
  api.setSetting('aiMode', 'api');
  await api.aiSetKey('openai', KEY);
  api.aiConfigure({ provider: 'openai' });
  let pv = api.aiPrepare({ question: 'presión piloto' });
  assert.equal(pv.model, 'gpt-6.3-astra');
  await api.aiSend(pv.id, { confirmed: true, hash: pv.hash });
  assert.match(net.calls[0].url, /^https:\/\/api\.openai\.com\/v1\/responses/);
  assert.equal(net.calls[0].body.instructions, pv.system);
  assert.equal(net.calls[0].body.input, pv.user);
  // Servidor local (Ollama, LM Studio…): sin clave y sin internet
  api.aiConfigure({ provider: 'compatible', model: 'modelo-local-prueba', baseUrl: 'http://127.0.0.1:11434/v1/' });
  const st = await api.aiStatus();
  assert.equal(st.ready, true);
  assert.equal(st.endpoint.local, true);
  pv = api.aiPrepare({ question: 'presión piloto' });
  const r = await api.aiSend(pv.id, { confirmed: true, hash: pv.hash });
  assert.equal(net.calls[1].url, 'http://127.0.0.1:11434/v1/chat/completions');
  assert.deepEqual(net.calls[1].body.messages, [{ role: 'system', content: pv.system }, { role: 'user', content: pv.user }]);
  assert.equal(r.mode, 'local');
  // cambiar la configuración invalida una vista previa ya preparada
  pv = api.aiPrepare({ question: 'presión piloto' });
  api.aiConfigure({ model: 'otro-modelo' });
  await assert.rejects(api.aiSend(pv.id, { confirmed: true, hash: pv.hash }), /venció|cambió/);
  core.close();
});

test('direcciones de servidor: http solo en la red local; nunca credenciales en la dirección', () => {
  assert.equal(normalizeBaseUrl('http://localhost:1234/v1/'), 'http://localhost:1234/v1');
  assert.equal(normalizeBaseUrl('http://192.168.1.20:11434/v1'), 'http://192.168.1.20:11434/v1');
  assert.throws(() => normalizeBaseUrl('http://ejemplo.com/v1'), /https/);
  assert.throws(() => normalizeBaseUrl('https://user:pass@ejemplo.com/v1'), /usuario ni clave/);
  assert.throws(() => normalizeBaseUrl('ftp://x'), /http/);
  assert.equal(endpointInfo('compatible', 'https://openrouter.ai/api/v1').local, false);
  assert.equal(endpointInfo('anthropic').local, false);
});

test('comprobación de respuestas: valores con unidad que no están en los fragmentos', () => {
  const frags = [{ n: 1, text: 'Tensión de prueba 24,5 V (ficticio)' }];
  const c = checkAnswer('Debe medir 24.5 V [F1] y 12 V en la otra línea; la corriente 3 A.', frags);
  assert.deepEqual(c.cited, [1]);
  assert.deepEqual(c.unsupportedValues, ['12 V', '3 A']);
});

test('Administrador de credenciales: la clave nunca va en la línea de comandos', () => {
  const s = script('set', 'HeavyDiag AI/anthropic');
  assert.match(s, /\[Console\]::In\.ReadToEnd\(\)/);
  assert.match(s, /CredWriteW/);
  assert.doesNotMatch(s, /sk-/);
});
