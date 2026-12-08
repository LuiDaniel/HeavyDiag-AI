'use strict';
/* Puente mínimo y seguro entre la interfaz y el proceso principal (contextIsolation + sandbox).
   La interfaz no tiene acceso a Node ni al sistema de archivos: solo a estas funciones. */
const { contextBridge, ipcRenderer, webUtils } = require('electron');

const unwrap = async p => { const r = await p; if (r && r.error) throw new Error(r.error); return r ? r.value : undefined; };
const EVENTS = ['import:progress', 'import:job', 'doc:progress', 'toast'];

contextBridge.exposeInMainWorld('hd', {
  runtime: 'escritorio',
  call: (method, ...args) => unwrap(ipcRenderer.invoke('core', method, args)),
  pickFiles: () => unwrap(ipcRenderer.invoke('dialog:files')),
  pickFolderFiles: () => unwrap(ipcRenderer.invoke('dialog:folderFiles')),
  chooseDir: title => unwrap(ipcRenderer.invoke('dialog:dir', title)),
  openDocument: id => unwrap(ipcRenderer.invoke('doc:open', id)),
  /** Abre el original de una revisión en la página indicada (visor de solo lectura). */
  openAtPage: (revisionId, page, title) => unwrap(ipcRenderer.invoke('doc:openPage', { revisionId, page, title })),
  showInFolder: p => unwrap(ipcRenderer.invoke('shell:show', p)),
  openDir: p => unwrap(ipcRenderer.invoke('shell:openDir', p)),
  exportPdf: (html, name, sessionId) => unwrap(ipcRenderer.invoke('report:pdf', { html, name, sessionId })),
  /** Rutas de archivos soltados: se devuelven como { path, name } para importarlos. */
  droppedFiles: files => Array.from(files).map(f => ({ path: webUtils.getPathForFile(f), name: f.name })).filter(f => f.path),
  setTheme: t => ipcRenderer.send('theme', t),
  on: (ch, cb) => { if (EVENTS.includes(ch)) ipcRenderer.on(ch, (_e, d) => cb(d)); }
});
