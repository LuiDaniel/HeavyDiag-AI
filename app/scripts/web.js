'use strict';
/* Servidor web SOLO PARA DESARROLLO: sirve la misma interfaz conectada al mismo núcleo
   (base SQLite real) para revisarla en un navegador. Escucha únicamente en 127.0.0.1.
   La app real es la de escritorio (npm start); este modo no abre originales ni exporta PDF.
   Datos: HEAVYDIAG_DATA_DIR o app/.dev-data (nunca la base real del usuario). */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { createCore } = require('../src/core');

const PORT = Number(process.env.PORT || 5180);
const ROOT = path.join(__dirname, '..', 'src', 'renderer');
const dataDir = process.env.HEAVYDIAG_DATA_DIR || path.join(__dirname, '..', '.dev-data');
const uploads = path.join(dataDir, 'subidas');
const core = createCore({ dataDir });
const MAX_UPLOAD = 500 * 1024 * 1024;

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png' };
const clients = new Set();
const broadcast = (ev, data) => { for (const res of clients) res.write(`event: ${ev}\ndata: ${JSON.stringify(data)}\n\n`); };
core.importer.on('progress', r => broadcast('import:progress', r));
core.importer.on('job', j => broadcast('import:job', j));
core.importer.on('revision', r => broadcast('doc:progress', r));

/* Puente equivalente a preload.js, pero por HTTP. */
const SHIM = `'use strict';
(() => {
  const unwrap = async r => { const j = await r.json(); if (j.error) throw new Error(j.error); return j.value; };
  const call = (method, ...args) => fetch('/api/call', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ method, args }) }).then(unwrap);
  const upload = f => fetch('/api/upload', { method: 'POST', headers: { 'x-name': encodeURIComponent(f.name) }, body: f }).then(unwrap).then(p => ({ path: p, name: f.name }));
  const pick = dir => new Promise(res => {
    const i = document.createElement('input'); i.type = 'file'; i.multiple = true; if (dir) i.webkitdirectory = true;
    i.onchange = async () => res((await Promise.all([...i.files].map(upload))).map(f => f.path));
    i.oncancel = () => res([]); i.click();
  });
  const es = new EventSource('/api/events');
  const cbs = {};
  ['import:progress', 'import:job', 'doc:progress', 'toast'].forEach(ch => es.addEventListener(ch, e => (cbs[ch] || []).forEach(cb => cb(JSON.parse(e.data)))));
  const no = () => Promise.reject(new Error('Disponible solo en la app de escritorio.'));
  window.hd = {
    runtime: 'web', call,
    pickFiles: () => pick(false), pickFolderFiles: () => pick(true),
    chooseDir: no, openDocument: no, showInFolder: no, openDir: no, exportPdf: no,
    openAtPage: (rev, page) => { window.open('/api/original?rev=' + encodeURIComponent(rev) + '#page=' + page, '_blank'); return Promise.resolve({ page }); },
    droppedFiles: files => Promise.all([...files].map(upload)),
    setTheme: () => {},
    on: (ch, cb) => (cbs[ch] = cbs[ch] || []).push(cb)
  };
})();`;

function json(res, code, obj) { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(obj)); }
async function body(req, limit) {
  const chunks = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > limit) throw new Error('Archivo demasiado grande.'); chunks.push(c); }
  return Buffer.concat(chunks);
}

const server = http.createServer(async (req, res) => {
  // Solo peticiones dirigidas a esta máquina (evita DNS rebinding).
  if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host || '')) { res.writeHead(403); return res.end(); }
  const url = new URL(req.url, 'http://127.0.0.1');
  try {
    if (url.pathname === '/api/call' && req.method === 'POST') {
      const { method, args = [] } = JSON.parse(await body(req, 5 * 1024 * 1024));
      if (typeof core.api[method] !== 'function') return json(res, 200, { error: `Operación desconocida: ${method}` });
      try { return json(res, 200, { value: await core.api[method](...args) }); }
      catch (e) { return json(res, 200, { error: e.message }); }
    }
    if (url.pathname === '/api/upload' && req.method === 'POST') {
      const name = path.basename(decodeURIComponent(req.headers['x-name'] || 'archivo')).replace(/[<>:"|?*\x00-\x1f]/g, '_') || 'archivo';
      const dir = path.join(uploads, crypto.randomUUID());
      fs.mkdirSync(dir, { recursive: true });
      const p = path.join(dir, name);
      fs.writeFileSync(p, await body(req, MAX_UPLOAD));
      return json(res, 200, { value: p });
    }
    if (url.pathname === '/api/events') {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
      res.write(': ok\n\n'); clients.add(res); req.on('close', () => clients.delete(res));
      return;
    }
    if (url.pathname === '/api/original' && req.method === 'GET') {
      // Solo desarrollo: sirve el original de una revisión para verlo en el visor del navegador (#page=N).
      const f = core.api.revisionPath(url.searchParams.get('rev') || '');
      res.writeHead(200, { 'content-type': f.mime, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; object-src 'self'" });
      return fs.createReadStream(f.path).pipe(res);
    }
    if (url.pathname === '/hd-web.js') { res.writeHead(200, { 'content-type': TYPES['.js'] }); return res.end(SHIM); }
    const rel = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname).replace(/^\/+/, '');
    const file = path.join(ROOT, rel);
    if (!file.startsWith(ROOT + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end('No encontrado'); }
    let data = fs.readFileSync(file);
    if (rel === 'index.html') data = data.toString().replace('<script src="icons.js">', '<script src="hd-web.js"></script>\n<script src="icons.js">');
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(data);
  } catch (e) { json(res, 500, { error: e.message }); }
});

server.listen(PORT, '127.0.0.1', () => console.log(`HeavyDiag (desarrollo) en http://127.0.0.1:${PORT} · datos: ${dataDir}`));
const stop = () => { core.close(); process.exit(0); };
process.on('SIGINT', stop); process.on('SIGTERM', stop);
