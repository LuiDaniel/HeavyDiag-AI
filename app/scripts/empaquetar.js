'use strict';
/* Arma el programa de escritorio de Windows: una carpeta con "HeavyDiag AI.exe" que se abre
   con doble clic, sin Node, sin npm y sin navegador. Usa el motor de Electron que ya está en
   node_modules (no descarga nada) y sigue la distribución manual documentada por Electron:
   el ejecutable renombrado + el código de la app en resources/app.
   Pendiente (fase 10): icono propio, instalador y firma digital. */
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const runtime = path.join(root, 'node_modules', 'electron', 'dist');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const out = path.join(root, 'dist', `${pkg.productName}-win32-x64`);
const exe = `${pkg.productName}.exe`;

if (process.platform !== 'win32') { console.error('Este empaquetado es para Windows.'); process.exit(1); }
if (!fs.existsSync(path.join(runtime, 'electron.exe'))) { console.error('Falta Electron: ejecuta "npm install" en app/.'); process.exit(1); }

console.log('Preparando', out);
fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(runtime, out, { recursive: true });
fs.renameSync(path.join(out, 'electron.exe'), path.join(out, exe));
fs.rmSync(path.join(out, 'resources', 'default_app.asar'), { force: true });

// Solo los idiomas que usa la app (los demás pesan ~40 MB y Chromium usa en-US de respaldo).
const keep = new Set(['es.pak', 'es-419.pak', 'en-US.pak']);
for (const f of fs.readdirSync(path.join(out, 'locales'))) if (!keep.has(f)) fs.rmSync(path.join(out, 'locales', f));

// Código de la app: solo lo necesario para ejecutarla (sin pruebas, scripts ni datos de desarrollo).
const app = path.join(out, 'resources', 'app');
fs.mkdirSync(app, { recursive: true });
const { devDependencies, scripts, ...runtimePkg } = pkg;
fs.writeFileSync(path.join(app, 'package.json'), JSON.stringify(runtimePkg, null, 2));
fs.cpSync(path.join(root, 'src'), path.join(app, 'src'), { recursive: true });

// Dependencias de producción (lectura de PDF, OCR y dibujo de páginas), copiadas desde node_modules
// tal cual las instaló npm: sin descargar nada. La lista sale de "npm ls --omit=dev".
const { execSync } = require('node:child_process');
const nm = path.join(root, 'node_modules');
// (npm puede ocultar parte de la ruta absoluta; se usa solo lo que va después de "node_modules").
const MARK = path.sep + 'node_modules' + path.sep;
const deps = execSync('npm ls --omit=dev --parseable --all', { cwd: root, encoding: 'utf8' })
  .split(/\r?\n/).map(s => s.trim()).filter(p => p.includes(MARK)).map(p => p.slice(p.indexOf(MARK) + MARK.length));
if (!deps.length) throw new Error('npm no listó dependencias de producción.');
for (const rel of deps) {
  const dir = path.join(nm, rel);
  if (!fs.existsSync(dir)) throw new Error('Falta la dependencia instalada: ' + rel);
  fs.cpSync(dir, path.join(app, 'node_modules', rel), { recursive: true, filter: src => path.relative(dir, src).split(path.sep)[0] !== 'node_modules' });
}
// Poda de lo que la app no usa: compilación moderna/visor/tipos de PDF.js, mapas de fuente
// y los datos de idioma "4.0.0" completos (se usan los "4.0.0_best_int").
const appNm = path.join(app, 'node_modules');
for (const p of ['pdfjs-dist/build', 'pdfjs-dist/web', 'pdfjs-dist/types', '@tesseract.js-data/spa/4.0.0', '@tesseract.js-data/eng/4.0.0'])
  fs.rmSync(path.join(appNm, p), { recursive: true, force: true });
const prune = dir => { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const f = path.join(dir, e.name); if (e.isDirectory()) prune(f); else if (e.name.endsWith('.map')) fs.rmSync(f); } };
prune(appNm);
for (const need of ['pdfjs-dist/legacy/build/pdf.mjs', 'pdfjs-dist/standard_fonts', '@napi-rs/canvas-win32-x64-msvc', '@tesseract.js-data/spa/4.0.0_best_int/spa.traineddata.gz', '@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz', 'tesseract.js-core'])
  if (!fs.existsSync(path.join(appNm, need))) throw new Error('Falta en el paquete: ' + need);

const size = dir => fs.readdirSync(dir, { withFileTypes: true }).reduce((a, e) => a + (e.isDirectory() ? size(path.join(dir, e.name)) : fs.statSync(path.join(dir, e.name)).size), 0);
console.log(`Listo: ${path.join(out, exe)} (${Math.round(size(out) / 1048576)} MB en total)`);
