'use strict';
/* Hilo auxiliar de extracción (worker_threads): fuera del hilo principal para que la app no se congele.
   - PDF: texto por página con PDF.js; páginas sin capa de texto → se dibujan a 300 ppp y se pasan por OCR.
   - Imágenes (JPG, PNG, WEBP, TIFF): OCR directo.
   - DOCX: texto de word/document.xml.  TXT: texto plano (UTF-8 o Latin-1).
   OCR con Tesseract (tesseract.js, WebAssembly) en español + inglés, con los datos de idioma
   incluidos en la app: nunca descarga nada de internet.
   Mensajes al proceso principal: total, progress, page, done, error. */
const { parentPort, workerData } = require('node:worker_threads');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const { file, ext, ocr, langDir, langs = 'spa+eng' } = workerData;
const MIN_TEXT = 25;           // caracteres visibles mínimos para considerar que una página tiene texto
const DPI = 300, MAX_SIDE = 4200;

const send = m => parentPort.postMessage(m);
const tidy = s => String(s || '').replace(/\u0000/g, '').replace(/[ \t ]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
const visible = s => String(s || '').replace(/\s/g, '').length;

let ocrWorker = null;
async function getOcr() {
  if (ocrWorker) return ocrWorker;
  const T = require('tesseract.js');
  ocrWorker = await T.createWorker(langs.split('+'), 1, { langPath: langDir, cacheMethod: 'none', gzip: true, errorHandler: () => {} });
  return ocrWorker;
}
async function runOcr(image) {
  const w = await getOcr();
  const r = await w.recognize(image);
  return { text: tidy(r.data.text), confidence: Math.round(r.data.confidence) };
}

/** Texto de una página de PDF.js respetando saltos de línea por posición vertical. */
function pageText(tc) {
  let out = '', lastY = null;
  for (const it of tc.items) {
    if (typeof it.str !== 'string') continue;
    const y = it.transform ? it.transform[5] : null;
    if (lastY !== null && y !== null && Math.abs(y - lastY) > 2) out += '\n';
    else if (out && !out.endsWith(' ') && !out.endsWith('\n') && it.str && !it.str.startsWith(' ')) out += ' ';
    out += it.str;
    if (it.hasEOL) { out += '\n'; lastY = null; } else lastY = y;
  }
  return tidy(out);
}

async function extractPdf() {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const base = path.dirname(require.resolve('pdfjs-dist/package.json'));
  const url = d => path.join(base, d).split(path.sep).join('/') + '/';
  let doc;
  try {
    doc = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(file)), isEvalSupported: false, disableFontFace: true,
      useSystemFonts: false, standardFontDataUrl: url('standard_fonts'), cMapUrl: url('cmaps'), cMapPacked: true,
      wasmUrl: url('wasm'), verbosity: 0 }).promise;
  } catch (e) {
    if (e && e.name === 'PasswordException') throw new Error('El PDF está protegido con contraseña: no se puede leer su texto.');
    throw new Error('No se pudo leer el PDF (dañado o en un formato no compatible).');
  }
  const total = doc.numPages;
  send({ t: 'total', total });
  for (let i = 1; i <= total; i++) {
    const page = await doc.getPage(i);
    send({ t: 'progress', index: i, total, phase: 'texto' });
    let text = '';
    try { text = pageText(await page.getTextContent()); } catch { text = ''; }
    if (visible(text) >= MIN_TEXT) { send({ t: 'page', index: i, text, source: 'texto' }); page.cleanup(); continue; }
    if (!ocr) { send({ t: 'page', index: i, text, source: text ? 'texto' : 'ninguno' }); page.cleanup(); continue; }
    send({ t: 'progress', index: i, total, phase: 'ocr' });
    try {
      const { createCanvas } = require('@napi-rs/canvas');
      const v0 = page.getViewport({ scale: 1 });
      const scale = Math.min(DPI / 72, MAX_SIDE / Math.max(v0.width, v0.height));
      const vp = page.getViewport({ scale });
      const canvas = createCanvas(Math.ceil(vp.width), Math.ceil(vp.height));
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas, canvasContext: ctx, viewport: vp }).promise;
      const r = await runOcr(canvas.toBuffer('image/png'));
      send({ t: 'page', index: i, text: visible(r.text) ? r.text : text, source: visible(r.text) ? 'ocr' : 'ninguno', confidence: r.confidence });
    } catch (e) {
      send({ t: 'page', index: i, text, source: text ? 'texto' : 'ninguno', warning: 'OCR falló en esta página: ' + e.message });
    }
    page.cleanup();
  }
  await (doc.destroy ? doc.destroy() : doc.loadingTask?.destroy?.());
  return total;
}

async function extractImage() {
  send({ t: 'total', total: 1 });
  if (!ocr) { send({ t: 'page', index: 1, text: '', source: 'ninguno' }); return 1; }
  send({ t: 'progress', index: 1, total: 1, phase: 'ocr' });
  let img = fs.readFileSync(file);
  if (['tif', 'tiff', 'webp'].includes(ext)) {
    // Tesseract lee PNG/JPG de forma fiable; otros formatos se convierten primero cuando es posible.
    try { const { loadImage, createCanvas } = require('@napi-rs/canvas'); const im = await loadImage(img); const c = createCanvas(im.width, im.height); c.getContext('2d').drawImage(im, 0, 0); img = c.toBuffer('image/png'); }
    catch { /* se intenta directo con Tesseract */ }
  }
  try {
    const r = await runOcr(img);
    send({ t: 'page', index: 1, text: r.text, source: visible(r.text) ? 'ocr' : 'ninguno', confidence: r.confidence });
  } catch (e) {
    throw new Error(`No se pudo leer la imagen para OCR (${ext.toUpperCase()}).`);
  }
  return 1;
}

/** Lector ZIP mínimo (solo lo necesario para DOCX). */
function unzipEntry(buf, name) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('El DOCX está dañado (no es un ZIP válido).');
  let p = buf.readUInt32LE(eocd + 16);
  const n = buf.readUInt16LE(eocd + 10);
  for (let k = 0; k < n; k++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break;
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20);
    const nlen = buf.readUInt16LE(p + 28), xlen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32), off = buf.readUInt32LE(p + 42);
    const entry = buf.subarray(p + 46, p + 46 + nlen).toString('utf8');
    if (entry === name) {
      const lnlen = buf.readUInt16LE(off + 26), lxlen = buf.readUInt16LE(off + 28);
      const data = buf.subarray(off + 30 + lnlen + lxlen, off + 30 + lnlen + lxlen + csize);
      if (method === 0) return data;
      if (method === 8) return zlib.inflateRawSync(data);
      throw new Error('Compresión de DOCX no compatible.');
    }
    p += 46 + nlen + xlen + clen;
  }
  throw new Error('El DOCX no contiene word/document.xml.');
}
function extractDocx() {
  send({ t: 'total', total: 1 });
  const xml = unzipEntry(fs.readFileSync(file), 'word/document.xml').toString('utf8');
  const text = xml.replace(/<w:tab\/>/g, '\t').replace(/<w:br[^>]*\/>/g, '\n').replace(/<\/w:p>/g, '\n').replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
  send({ t: 'page', index: 1, text: tidy(text), source: 'texto' });
  return 1;
}
function extractTxt() {
  send({ t: 'total', total: 1 });
  const buf = fs.readFileSync(file);
  let text;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { text = buf.toString('latin1'); }
  send({ t: 'page', index: 1, text: tidy(text.replace(/^﻿/, '')), source: 'texto' });
  return 1;
}

(async () => {
  try {
    let pages;
    if (ext === 'pdf') pages = await extractPdf();
    else if (['jpg', 'jpeg', 'png', 'tif', 'tiff', 'webp'].includes(ext)) pages = await extractImage();
    else if (ext === 'docx') pages = extractDocx();
    else if (ext === 'txt') pages = extractTxt();
    else throw new Error(`Formato .${ext} sin extractor.`);
    if (ocrWorker) await ocrWorker.terminate();
    send({ t: 'done', pages });
  } catch (e) {
    if (ocrWorker) await ocrWorker.terminate().catch(() => {});
    send({ t: 'error', message: e.message || String(e) });
  }
})();
