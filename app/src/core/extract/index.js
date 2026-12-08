'use strict';
/* Lanza la extracción en un hilo aparte y la expone como promesa cancelable. */
const { Worker } = require('node:worker_threads');
const fs = require('node:fs');
const path = require('node:path');

const VERSION = 'extractor-1 (pdfjs ' + safeVersion('pdfjs-dist') + ', tesseract.js ' + safeVersion('tesseract.js') + ')';
function safeVersion(pkg) { try { return require(`${pkg}/package.json`).version; } catch { return '?'; } }

/** Carpeta con los datos de idioma del OCR (español + inglés) juntos, como los espera Tesseract.
 *  Se copian una vez desde los paquetes incluidos en la app; nunca se descargan. */
function ensureLangDir(dataDir) {
  const dir = path.join(dataDir, 'ocr', '4.0.0_best_int');
  for (const lang of ['spa', 'eng']) {
    const dst = path.join(dir, `${lang}.traineddata.gz`);
    if (fs.existsSync(dst)) continue;
    const src = path.join(path.dirname(require.resolve(`@tesseract.js-data/${lang}/package.json`)), '4.0.0_best_int', `${lang}.traineddata.gz`);
    fs.mkdirSync(dir, { recursive: true });
    fs.copyFileSync(src, dst + '.parcial');
    fs.renameSync(dst + '.parcial', dst);
  }
  return dir;
}

/**
 * @param {string} file  ruta del original en la biblioteca
 * @param {string} ext   extensión en minúsculas
 * @param {{ocr:boolean, langDir:string}} opts
 * @param {(msg:object)=>void} onMessage  recibe total / progress / page
 * @returns {{ promise: Promise<{pages:number}>, cancel: () => void }}
 */
function extract(file, ext, opts, onMessage) {
  const worker = new Worker(path.join(__dirname, 'worker.js'), { workerData: { file, ext, ocr: !!opts.ocr, langDir: opts.langDir } });
  let settled = false, cancelled = false;
  const promise = new Promise((resolve, reject) => {
    worker.on('message', m => {
      if (m.t === 'done') { settled = true; resolve({ pages: m.pages }); worker.terminate(); }
      else if (m.t === 'error') { settled = true; reject(new Error(m.message)); worker.terminate(); }
      else onMessage(m);
    });
    worker.on('error', e => { if (!settled) { settled = true; reject(e); } });
    worker.on('exit', code => {
      if (settled) return;
      settled = true;
      const e = new Error(cancelled ? 'Cancelado por el usuario.' : `El extractor se detuvo inesperadamente (código ${code}).`);
      e.cancelled = cancelled;
      reject(e);
    });
  });
  return { promise, cancel: () => { cancelled = true; worker.terminate(); } };
}

module.exports = { extract, ensureLangDir, VERSION };
