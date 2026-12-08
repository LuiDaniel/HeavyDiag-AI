'use strict';
/* Proceso principal de Electron: ventana de Windows, diálogos del sistema y puente IPC hacia el núcleo. */
const { app, BrowserWindow, ipcMain, dialog, shell, Menu } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const { pathToFileURL } = require('node:url');
const { createCore } = require('../core');
const { TYPES } = require('../core/importer');

const local = process.env.LOCALAPPDATA || path.join(app.getPath('home'), 'AppData', 'Local');
app.setPath('userData', path.join(process.env.HEAVYDIAG_DATA_DIR || path.join(local, 'HeavyDiag'), 'electron'));
app.setAppUserModelId('ai.heavydiag.app');

const args = process.argv.slice(1);
const flag = name => { const a = args.find(x => x.startsWith(`--${name}`)); return a ? (a.split('=')[1] ?? true) : null; };
const SCREENSHOT = flag('screenshot');

if (!SCREENSHOT && !app.requestSingleInstanceLock()) app.quit();

let core, win;
const THEMES = { dark: { color: '#191E25', symbolColor: '#A9B3BF' }, light: { color: '#E9ECEF', symbolColor: '#4E5865' } };

function createWindow() {
  const theme = core.api.snapshot().settings.theme === 'light' ? 'light' : 'dark';
  win = new BrowserWindow({
    width: 1440, height: 900, minWidth: 380, minHeight: 600,
    show: false, backgroundColor: theme === 'light' ? '#F3F4F6' : '#11151A',
    title: 'HeavyDiag AI',
    titleBarStyle: 'hidden',
    titleBarOverlay: { ...THEMES[theme], height: 44 },
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false, backgroundThrottling: !SCREENSHOT }
  });
  const view = flag('view');
  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'), view ? { hash: String(view) } : undefined);
  win.once('ready-to-show', () => { if (!SCREENSHOT) win.show(); });
  // Los enlaces externos se abren en el navegador, nunca dentro de la app.
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type === 'keyDown' && input.key === 'F12' && !app.isPackaged) win.webContents.toggleDevTools();
  });
  win.webContents.once('did-finish-load', async () => {
    if (SCREENSHOT) return takeScreenshot();
    const mig = core.api.snapshot().migrationBackup;
    if (mig) send('toast', { text: 'Base de datos actualizada a la nueva versión. Se guardó una copia previa por seguridad.', tone: 'ok' });
    try {
      const r = await core.autoBackupIfDue();
      if (r) send('toast', { text: `Respaldo automático creado (${r.files} archivos verificados)`, tone: 'ok' });
    } catch (e) { send('toast', { text: 'No se pudo crear el respaldo automático: ' + e.message, tone: 'warn' }); }
  });
}

async function takeScreenshot() {
  const [w, h] = String(flag('size') || '1366x768').split('x').map(Number);
  win.setContentSize(w, h);
  await new Promise(r => setTimeout(r, Number(flag('wait') || 1500)));
  let target = win;
  // --abrir-busqueda=texto: abre el primer resultado en su página y captura el visor (verificación de la fase 04)
  const q = flag('abrir-busqueda');
  if (q) {
    const hit = core.api.searchContent(String(q)).results[0];
    if (!hit) { console.error('sin resultados para', q); app.exit(2); return; }
    await openAtPage(hit.revisionId, hit.page, hit.title);
    target = viewers.get(hit.revisionId);
    target.setContentSize(w, h);
    await new Promise(r => setTimeout(r, Number(flag('wait') || 1500) + 1500));
    console.log('visor:', hit.title, 'rev', hit.revisionLabel, 'página', hit.page);
  }
  const img = await target.webContents.capturePage();
  const out = typeof SCREENSHOT === 'string' ? SCREENSHOT : path.join(process.cwd(), 'captura.png');
  fs.writeFileSync(out, img.toPNG());
  console.log('captura:', out);
  app.quit();
}

const send = (ch, data) => { if (win && !win.isDestroyed()) win.webContents.send(ch, data); };
const wrap = fn => async (e, ...a) => { try { return { value: await fn(...a) } } catch (err) { return { error: err.message } } };

const SUPPORTED = Object.keys(TYPES);
async function walk(dir, out = [], depth = 0) {
  if (depth > 8 || out.length >= 5000) return out;
  for (const ent of await fsp.readdir(dir, { withFileTypes: true }).catch(() => [])) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) await walk(p, out, depth + 1);
    else if (SUPPORTED.includes(path.extname(ent.name).slice(1).toLowerCase())) out.push(p);
  }
  return out;
}

/* Visor del original en la página exacta (fase 04): una ventana propia con el visor de PDF de Chromium
   (sin Node, aislada y sin navegación). PDF → #page=N; imágenes → la imagen; DOCX/TXT → el programa de Windows. */
const viewers = new Map();
async function openAtPage(revisionId, page, title) {
  const f = core.api.revisionPath(revisionId);
  const n = Math.max(1, Math.min(Number(page) || 1, f.pages || Number(page) || 1));
  if (!/^(application\/pdf|image\/)/.test(f.mime)) {
    const err = await shell.openPath(f.path);
    if (err) throw new Error(err);
    return { external: true };
  }
  const url = pathToFileURL(f.path).href + (f.mime === 'application/pdf' ? `#page=${n}` : '');
  let v = viewers.get(revisionId);
  if (!v || v.isDestroyed()) {
    v = new BrowserWindow({
      width: 1100, height: 900, minWidth: 380, minHeight: 400, title: 'Original', backgroundColor: '#11151A', autoHideMenuBar: true, show: !SCREENSHOT,
      webPreferences: { plugins: true, sandbox: true, contextIsolation: true, nodeIntegration: false, javascript: true, spellcheck: false, backgroundThrottling: !SCREENSHOT }
    });
    v.setMenu(null);
    v.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    v.webContents.on('will-navigate', (e, to) => { if (to.split('#')[0] !== url.split('#')[0]) e.preventDefault(); });
    v.on('page-title-updated', e => e.preventDefault());
    viewers.set(revisionId, v);
    v.on('closed', () => viewers.delete(revisionId));
  }
  v.setTitle(`${title || 'Original'}${f.mime === 'application/pdf' ? ` · página ${n}` : ''} — HeavyDiag AI (solo lectura)`);
  await v.loadURL(url);
  if (!SCREENSHOT) { if (v.isMinimized()) v.restore(); v.focus(); }
  return { page: n };
}

function registerIpc() {
  ipcMain.handle('core', wrap((method, a = []) => {
    if (typeof core.api[method] !== 'function') throw new Error(`Operación desconocida: ${method}`);
    return core.api[method](...a);
  }));
  ipcMain.handle('dialog:files', wrap(async () => {
    const r = await dialog.showOpenDialog(win, { title: 'Importar documentos', properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Documentos e imágenes', extensions: SUPPORTED }, { name: 'Todos', extensions: ['*'] }] });
    return r.canceled ? [] : r.filePaths;
  }));
  ipcMain.handle('dialog:folderFiles', wrap(async () => {
    const r = await dialog.showOpenDialog(win, { title: 'Importar una carpeta', properties: ['openDirectory'] });
    return r.canceled ? [] : walk(r.filePaths[0]);
  }));
  ipcMain.handle('dialog:dir', wrap(async title => {
    const r = await dialog.showOpenDialog(win, { title: title || 'Elegir carpeta', properties: ['openDirectory', 'createDirectory'] });
    return r.canceled ? null : r.filePaths[0];
  }));
  ipcMain.handle('doc:open', wrap(async id => {
    const p = core.api.documentPath(id);
    const err = await shell.openPath(p);
    if (err) throw new Error(err);
    return p;
  }));
  ipcMain.handle('doc:openPage', wrap(({ revisionId, page, title }) => openAtPage(revisionId, page, title)));
  ipcMain.handle('shell:show',wrap(p => { shell.showItemInFolder(p); return true; }));
  ipcMain.handle('shell:openDir', wrap(async p => { const err = await shell.openPath(p); if (err) throw new Error(err); return true; }));
  ipcMain.handle('report:pdf', wrap(async ({ html, name, sessionId }) => {
    const r = await dialog.showSaveDialog(win, { title: 'Guardar informe', defaultPath: path.join(app.getPath('documents'), `${name}.pdf`), filters: [{ name: 'PDF', extensions: ['pdf'] }] });
    if (r.canceled) return null;
    const pw = new BrowserWindow({ show: false, webPreferences: { sandbox: true, javascript: false } });
    await pw.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
    const pdf = await pw.webContents.printToPDF({ pageSize: 'A4', printBackground: true, margins: { marginType: 'default' } });
    pw.destroy();
    await fsp.writeFile(r.filePath, pdf);
    core.api.recordReport(sessionId, r.filePath, pdf);
    return r.filePath;
  }));
  ipcMain.on('theme', (e, t) => { if (win && THEMES[t]) { win.setTitleBarOverlay({ ...THEMES[t], height: 44 }); win.setBackgroundColor(t === 'light' ? '#F3F4F6' : '#11151A'); } });
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  try {
    core = createCore();
  } catch (e) {
    dialog.showErrorBox('HeavyDiag AI no pudo abrir su base de datos', e.message);
    app.quit(); return;
  }
  core.importer.on('progress', row => send('import:progress', row));
  core.importer.on('job', j => send('import:job', j));
  core.importer.on('revision', r => send('doc:progress', r));
  registerIpc();
  createWindow();
});
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.on('window-all-closed', () => app.quit());
app.on('will-quit', () => core && core.close());
