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

const size = dir => fs.readdirSync(dir, { withFileTypes: true }).reduce((a, e) => a + (e.isDirectory() ? size(path.join(dir, e.name)) : fs.statSync(path.join(dir, e.name)).size), 0);
console.log(`Listo: ${path.join(out, exe)} (${Math.round(size(out) / 1048576)} MB en total)`);
