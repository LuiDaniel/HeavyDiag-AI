/* HeavyDiag AI v0.2 — interfaz conectada a la base SQLite local.
   Todo dato viene de window.hd (puente seguro). Nada es de demostración.
   Vistas = funciones que devuelven HTML; eventos por delegación (data-go / data-act). */
{
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hd = window.hd;
const call = (m, ...a) => hd.call(m, ...a);
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const local = { get(k, d) { try { const v = localStorage.getItem('hd.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('hd.' + k, JSON.stringify(v)); } catch {} } };

/* ───────── Estado ───────── */
let D = null;                       // snapshot de la base
const S = {
  view: 'inicio', detail: null, session: null,
  modelSel: null, modelTab: 'resumen', modelOpenMobile: false, mQuery: '', mMfr: '',
  libNode: 'todo', libQuery: '', libOld: false, histFilter: 'todos',
  codeQ: '', codeModel: '', evq: '', evAll: false,
  composeKind: 'nota', safetyOk: false,
  report: null, reportDetail: null,
  aiSession: null, aiQuestion: '', aiPreview: null, aiResult: null, aiBusy: false,
  collapsed: local.get('collapsed', false)
};
const model = id => D.models.find(m => m.id === id);
const machine = id => D.machines.find(m => m.id === id);
const doc = id => D.documents.find(d => d.id === id);
const active = () => machine(D.settings.activeMachine);
const online = () => navigator.onLine;

/* ───────── Formatos ───────── */
const fmtSize = b => b == null ? '—' : b >= 1073741824 ? (b / 1073741824).toFixed(1).replace('.', ',') + ' GB' : b >= 1048576 ? (b / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB';
const fmtNum = n => n == null ? '—' : Number(n).toLocaleString('es', { maximumFractionDigits: 1 });
function fmtWhen(iso) {
  if (!iso) return '—';
  const d = new Date(iso), t = new Date();
  const hm = d.toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' });
  const day = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = (day(t) - day(d)) / 86400000;
  if (diff === 0) return 'Hoy, ' + hm;
  if (diff === 1) return 'Ayer, ' + hm;
  return d.toLocaleDateString('es', { day: '2-digit', month: 'short', year: 'numeric' });
}
const greet = () => { const h = new Date().getHours(); return h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches'; };
const today = () => new Date().toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long' });
const modelLabel = id => { const m = model(id); return m ? `${m.manufacturer === 'Caterpillar' ? 'CAT' : esc(m.manufacturer)} ${m.name}` : 'Modelo'; };
const MODE_L = { sintoma: 'Síntoma', codigo: 'Código', combinado: 'Combinado' };

/* ───────── Navegación ───────── */
const NAV = [
  { g: null, items: [['inicio', 'Inicio', 'home'], ['maquinaria', 'Maquinaria', 'excavator'], ['diagnostico', 'Diagnóstico', 'pulse', () => D.sessions.filter(s => s.status === 'abierto').length]] },
  { g: 'Conocimiento', items: [['biblioteca', 'Biblioteca', 'library', () => D.documents.filter(d => d.classification === 'revision' || d.classification === 'desconocido').length], ['codigos', 'Códigos DTC', 'barcode'], ['diagramas', 'Diagramas', 'schematic'], ['importar', 'Importar', 'upload', () => D.imports.filter(i => !i.outcome).length]] },
  { g: 'Asistencia', items: [['asistente', 'Asistente IA', 'sparkle']] },
  { g: 'Registro', items: [['historial', 'Historial', 'history'], ['informes', 'Informes', 'report']] }
];
const ALLNAV = [...NAV.flatMap(g => g.items), ['configuracion', 'Configuración', 'gear']];
const TITLES = Object.fromEntries(ALLNAV.map(([k, t]) => [k, t]));
const TABS = [['inicio', 'Inicio', 'home'], ['maquinaria', 'Máquinas', 'excavator'], ['diagnostico', 'Diagnóstico', 'pulse'], ['biblioteca', 'Biblioteca', 'library'], ['mas', 'Más', 'grid']];

async function go(view, opts = {}) {
  if (!TITLES[view]) view = 'inicio';
  Object.assign(S, opts);
  S.view = view;
  if (location.hash.slice(1) !== view) { try { history.replaceState(null, '', '#' + view); } catch {} }
  if (view === 'diagnostico') await loadDetail();
  if (view === 'informes') await loadReport();
  render();
  $('#main').scrollTop = 0;
}
async function loadDetail() {
  if (!S.session || !D.sessions.some(s => s.id === S.session)) S.session = (D.sessions.find(s => s.status === 'abierto') || D.sessions[0] || {}).id || null;
  S.detail = S.session ? await call('getSession', S.session) : null;
}
async function loadReport() {
  if (!S.report || !D.sessions.some(s => s.id === S.report)) S.report = (D.sessions[0] || {}).id || null;
  S.reportDetail = S.report ? await call('getSession', S.report) : null;
}
/** Vuelve a leer la base y redibuja. */
async function refresh() {
  for (const c of Object.values(asyncCache)) c.key = null;
  D = await call('snapshot');
  if (S.view === 'diagnostico') await loadDetail();
  if (S.view === 'informes') await loadReport();
  render();
}
/** Ejecuta una operación con manejo de error visible. */
async function run(fn, okText) {
  try { const r = await fn(); if (okText) toast(okText); return r; }
  catch (e) { toast(e.message, 'warn'); throw e; }
}

/* ───────── Piezas de interfaz ───────── */
const STATUS = {
  validado: ['ok', 'Validado', 'checkc'], provisional: ['warn', 'Provisional', 'info'], revision: ['info', 'Revisión pendiente', 'alert'],
  desconocido: ['', 'Sin clasificar', 'tag'], abierto: ['acc', 'Abierto', 'pulse'], no_resuelto: ['warn', 'No resuelto', 'alert'],
  verificado: ['ok', 'Verificado', 'checkc'], cerrado: ['', 'Cerrado', 'check']
};
const tag = st => { const [c, l, i] = STATUS[st] || ['', st, 'info']; return `<span class="tag ${c}">${ic(i)}${l}</span>`; };
const pend = t => `<span class="pend">${ic('info')}${t}</span>`;
const docIcon = (d, x = '') => { const e = (d.original_name || '').split('.').pop().toUpperCase().slice(0, 4) || 'DOC'; return `<div class="doc-ic ${e === 'PDF' ? '' : 'img'} ${x}">${esc(e)}</div>`; };
const empty = (icon, title, text, action = '') => `<div class="empty"><div class="ic">${ic(icon)}</div><b>${title}</b><p>${text}</p>${action}</div>`;

/* ───────── Texto extraído, clasificación y evidencia (fase 03) ───────── */
const FIELD_L = { modelo: 'Modelo', variante: 'Variante', serie: 'Serie', tipo: 'Tipo', idioma: 'Idioma', revision: 'Revisión', publicacion: 'Publicación' };
const METHOD_L = { nombre_archivo: 'nombre de archivo', texto_portada: 'texto de la portada', tabla_aplicabilidad: 'línea de aplicabilidad', ocr: 'OCR', regla: 'regla', ia: 'IA', usuario: 'técnico' };
const STRENGTH_L = { debil: ['', 'débil'], media: ['info', 'media'], fuerte: ['ok', 'fuerte'] };
const LANG_L = { es: 'Español', en: 'Inglés', pt: 'Portugués' };
const SOURCE_L = { texto: 'Texto', ocr: 'OCR', ninguno: 'Sin texto' };
/** Valor legible de un candidato; los modelos que no existen en la base se marcan como no registrados. */
function candValue(c) {
  if (c.field === 'modelo') return c.value.split(',').map(v => v.startsWith('nuevo:') ? `${esc(v.slice(6).split('|')[0])} <span class="faint">(modelo no registrado)</span>` : model(v) ? modelLabel(v) : esc(v)).join(', ');
  if (c.field === 'tipo') return esc(D.kinds[c.value] || c.value);
  if (c.field === 'idioma') return esc(LANG_L[c.value] || c.value);
  return esc(c.value);
}
const strengthTag = s => { const [c, l] = STRENGTH_L[s] || ['', s]; return `<span class="tag ${c}">evidencia ${l}</span>`; };
const quote = (page, text, max = 160) => text ? `<span class="quote">${page ? `pág. ${page} · ` : ''}«${esc(text.length > max ? text.slice(0, max) + '…' : text)}»</span>` : '';
/** Estado del texto de la revisión vigente: en cola, procesando, texto, OCR, sin texto o error. */
function textStatus(d) {
  const s = d.process_status;
  if (s === 'pendiente') return `<span class="tag" data-ts="${d.id}">${ic('history')}En cola para leer</span>`;
  if (s === 'procesando') return `<span class="tag acc" data-ts="${d.id}"><i class="spin"></i>${esc(d.process_progress || 'Leyendo…')}</span>`;
  if (s === 'error') return `<span class="tag warn" data-ts="${d.id}" title="${esc(d.process_error || '')}">${ic('alert')}Sin texto: error al leer</span>`;
  if (s === 'cancelado') return `<span class="tag" data-ts="${d.id}">${ic('x')}Lectura cancelada</span>`;
  const n = d.text_pages || 0;
  const ocr = d.ocr_pages ? ` · ${d.ocr_pages} con OCR (${d.ocr_confidence ?? '?'} %)` : '';
  if (d.text_layer === 'sin_texto') return `<span class="tag warn" data-ts="${d.id}">${ic('alert')}Sin texto legible</span>`;
  if (d.text_layer === 'ocr') return `<span class="tag info" data-ts="${d.id}">${ic('doc')}OCR · ${n} pág. (${d.ocr_confidence ?? '?'} %)</span>`;
  return `<span class="tag ok" data-ts="${d.id}">${ic('doc')}Texto · ${n} pág.${ocr}</span>`;
}
/** Modelos asociados: los provisionales (detectados automáticamente) se distinguen de los validados. */
const modelTags = d => d.applicability.map(a => a.status === 'validado'
  ? `<span class="tag">${modelLabel(a.model_id)}</span>`
  : `<span class="tag warn" title="Detectado automáticamente; falta tu confirmación">${modelLabel(a.model_id)} · por confirmar</span>`).join('');
const canConfirm = d => d.applicability.some(a => a.status === 'provisional') || d.candidates.some(c => c.field === 'modelo' && c.value.split(',').some(v => model(v)));
const busy = d => ['pendiente', 'procesando'].includes(d.process_status);
/** Líneas de evidencia y candidatos pendientes, para la biblioteca y la cola. */
function evidenceLines(d) {
  const out = [];
  const ev = d.applicability.find(a => a.quote);
  if (ev) out.push(`<p class="snip">Evidencia: ${quote(ev.page, ev.quote)}</p>`);
  for (const c of d.candidates) {
    if (c.field === 'modelo') out.push(`<p class="snip">Modelo propuesto: <b>${candValue(c)}</b> ${strengthTag(c.strength)} <span class="faint">· ${METHOD_L[c.method] || c.method}</span> ${quote(c.evidence_page, c.method === 'nombre_archivo' ? '' : c.evidence_text)}</p>`);
    else if (c.field === 'serie') out.push(`<p class="snip">Serie por confirmar: <b class="mono">${esc(c.value)}</b> <span class="faint">· no se registra como rango hasta que la confirmes</span> ${quote(c.evidence_page, c.evidence_text)}</p>`);
  }
  if (d.process_status === 'error') out.push(`<p class="snip warn-t">${ic('alert')} ${esc(d.process_error || 'No se pudo leer el texto.')} El original está guardado; puedes reprocesar.</p>`);
  else if (d.process_status === 'listo' && d.text_layer === 'sin_texto') out.push(`<p class="snip warn-t">${ic('alert')} No se encontró texto legible${D.settings.ocr === false ? '. El OCR está desactivado en Configuración.' : '.'}</p>`);
  return out.join('');
}
const isMobile = () => $('#app').clientWidth <= 760;
const art = m => excavator('#F2BD2B', '#C9951A');

function toast(text, tone = 'ok') {
  const t = document.createElement('div');
  t.className = 'toast ' + tone;
  t.innerHTML = ic(tone === 'ok' ? 'checkc' : 'info') + `<span>${esc(text)}</span>`;
  $('#toasts').append(t);
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 260); }, tone === 'ok' ? 2600 : 4200);
}

/* Muelle críticamente amortiguado (damping 1.0, response ~0.35 s) */
function spring(from, to, v0, onUpdate, onDone, { response = .35, damping = 1 } = {}) {
  const k = (2 * Math.PI / response) ** 2, c = 4 * Math.PI * damping / response;
  let x = from - to, v = v0, last = performance.now(), raf;
  const step = t => {
    const dt = Math.min(.032, (t - last) / 1000); last = t;
    for (let i = 0; i < 4; i++) { const h = dt / 4; v += (-k * x - c * v) * h; x += v * h; }
    onUpdate(to + x);
    if (Math.abs(x) < .4 && Math.abs(v) < 4) { onUpdate(to); onDone && onDone(); return; }
    raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);
  return () => cancelAnimationFrame(raf);
}
const project = (v, d = .998) => (v / 1000) * d / (1 - d);

/* ───────── Armazón ───────── */
function shell() {
  const app = $('#app');
  app.dataset.appTheme = D.settings.theme || 'dark';
  app.classList.toggle('collapsed', !!S.collapsed);
  app.classList.toggle('web', hd.runtime !== 'escritorio');
  const am = active();
  $('#sidebar').innerHTML = NAV.map(g => `
    <div class="nav-g">${g.g ? `<div class="nav-h">${g.g}</div>` : ''}
      <nav class="nav">${g.items.map(([k, t, i, b]) => { const n = b ? b() : 0;
        return `<a href="#${k}" data-go="${k}" ${S.view === k ? 'aria-current="page"' : ''} title="${t}">${ic(i)}<span class="lbl">${t}</span>${n ? `<span class="badge">${n}</span>` : ''}</a>`; }).join('')}</nav></div>`).join('') + `
    <div class="side-foot">
      ${am ? `<button class="ctx" data-act="pickMachine" title="Máquina activa"><span class="thumb">${art()}</span>
        <div><small>Máquina activa</small><b>${esc(am.alias)}</b><small>${modelLabel(am.model_id)}${am.pin ? ' · ' + esc(am.pin) : ''}</small></div></button>`
        : `<button class="ctx" data-act="machineForm"><span class="thumb">${ic('plus')}</span><div><small>Sin máquinas</small><b>Agregar máquina</b></div></button>`}
      <nav class="nav"><a href="#configuracion" data-go="configuracion" ${S.view === 'configuracion' ? 'aria-current="page"' : ''} title="Configuración">${ic('gear')}<span class="lbl">Configuración</span></a></nav>
      <button class="collapse-btn" data-act="collapse" title="Contraer barra lateral">${ic('chevl')}<span class="lbl">Contraer</span></button>
    </div>`;
  $('#crumb').innerHTML = `${ic('chev')}<b>${TITLES[S.view]}</b>`;
  const net = online();
  $('#netChip').className = 'chip net ' + (net ? 'ok' : 'warn');
  $('#netChip').innerHTML = `<span class="d"></span>${net ? 'Con red' : 'Sin red'}`;
  const ai = { manual: ['info', 'IA: modo manual'], api: ['ok', 'IA: API o local'] }[AI_MODE()] || ['', 'IA: no configurada'];
  $('#aiChip').className = 'chip ' + ai[0];
  $('#aiChip').innerHTML = `<span class="d"></span>${ai[1]}`;
  $('#statusbar').innerHTML = `
    <span class="s"><span class="d"></span>Base local · esquema v${D.schemaVersion}</span>
    <span class="s">${ic('db')}${D.documents.length} documentos · ${D.machines.length} máquinas · ${D.sessions.length} casos</span>
    <span class="s">${ic(net ? 'wifi' : 'wifioff')}${net ? 'Red disponible — la app no la necesita' : 'Trabajando sin red'}</span>
    <span class="sp"></span>
    <span class="s">${D.lastBackup ? 'Último respaldo: ' + fmtWhen(D.lastBackup.created_at) : 'Sin respaldos todavía'}</span>
    <span class="s">HeavyDiag AI v${esc(D.version)}</span>`;
  $('#tabbar').innerHTML = TABS.map(([k, t, i]) => {
    const cur = k === S.view || (k === 'mas' && !TABS.some(x => x[0] === S.view));
    return `<button ${k === 'mas' ? 'data-act="more"' : `data-go="${k}"`} ${cur ? 'aria-current="page"' : ''}>${ic(i)}<span>${t}</span></button>`;
  }).join('');
}

function render() {
  shell();
  const v = $('#view');
  v.className = 'view' + (S.view === 'diagnostico' && S.detail ? ' full' : '');
  v.innerHTML = VIEWS[S.view]();
  v.style.animation = 'none'; v.offsetHeight; v.style.animation = '';
  AFTER[S.view] && AFTER[S.view]();
  document.title = `${TITLES[S.view]} · HeavyDiag AI`;
}
/** Redibuja solo la vista sin animación (para escribir en buscadores). */
function rerenderKeepFocus(id) {
  const el = document.getElementById(id); const pos = el ? el.selectionStart : 0;
  shell(); $('#view').innerHTML = VIEWS[S.view](); AFTER[S.view] && AFTER[S.view]();
  const n = document.getElementById(id); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch {} }
}

const VIEWS = {}, AFTER = {};


const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
/* ───────── Búsqueda en el contenido (fase 04) ───────── */
let hitSeq = 0;
const HITS = new Map();   // resultados vigentes en pantalla, para los botones (abrir, ver texto, citar)
const regHit = h => { const k = ++hitSeq; HITS.set(k, h); if (HITS.size > 800) HITS.delete(HITS.keys().next().value); return k; };
const markSnip = s => esc(s || '').replace(/\u0002/g, '<mark>').replace(/\u0003/g, '</mark>');
const plainSnip = s => String(s || '').replace(/[\u0002\u0003]/g, '');
const pageLabel = (page, printed) => printed && printed !== String(page) ? `pág. ${esc(printed)} <span class="faint">(PDF ${page})</span>` : `pág. ${page}`;
const openSessions = () => D.sessions.filter(s => s.status === 'abierto');
/** Un resultado: documento, revisión, página y extracto con los términos marcados. */
function hitRow(h, { cite = null } = {}) {
  const k = regHit(h);
  const printed = h.printedLabel && h.printedLabel !== String(h.page);
  const ocr = h.textSource === 'ocr' ? `<span class="tag info" title="Texto reconocido por OCR: compáralo con el original">OCR${h.ocrConfidence != null ? ' ' + Math.round(h.ocrConfidence) + ' %' : ''}</span>` : '';
  return `<div class="res hit">
    <div class="pgb"><small>pág.</small><b>${printed ? esc(h.printedLabel) : h.page}</b>${printed ? `<small>PDF ${h.page}</small>` : ''}</div>
    <div class="tx"><b>${esc(h.title)}</b>
      <div class="meta">${h.match === 'codigo' ? `<span class="tag acc">${ic('barcode')}Código</span>` : ''}<span class="faint" style="font-size:12px">${esc(h.kindLabel || '')}${h.revisionLabel ? ' · Rev. ' + esc(h.revisionLabel) : ''}${h.publicationNo ? ' · ' + esc(h.publicationNo) : ''}</span>${h.isCurrent ? '' : '<span class="tag warn">Revisión anterior</span>'}${ocr}${(h.models || []).map(m => `<span class="tag">${modelLabel(m)}</span>`).join('')}</div>
      <p class="snip">${markSnip(h.snippet)}</p></div>
    <div class="acts">
      <button class="btn sm primary" data-act="openPage" data-h="${k}">${ic('ext')}Abrir en pág. ${h.page}</button>
      <button class="btn sm ghost" data-act="hitText" data-h="${k}">${ic('doc')}Ver texto</button>
      ${cite ? `<button class="btn sm ghost" data-act="citeHit" data-h="${k}" data-s="${cite}">${ic('plus')}Citar en el caso</button>`
        : openSessions().length ? `<button class="btn sm ghost" data-act="citeHit" data-h="${k}">${ic('plus')}Citar en un caso</button>` : ''}
    </div></div>`;
}
/** Consultas al núcleo con caché por clave; al llegar el resultado se redibuja la vista. Se invalidan en refresh(). */
const asyncCache = {};
function cached(name, key, fetch, onDone) {
  const c = asyncCache[name] || (asyncCache[name] = {});
  if (c.key === key) return c;
  Object.assign(c, { key, value: null, error: null });
  fetch().then(v => { if (c.key === key) { c.value = v; onDone(); } }).catch(e => { if (c.key === key) { c.error = e.message; onDone(); } });
  return c;
}
async function openHit(h) {
  if (!h) return;
  if (!hd.openAtPage) return toast('Abrir en la página funciona en la app de escritorio', 'warn');
  await run(() => hd.openAtPage(h.revisionId, h.page, h.title));
}
/** Hoja para buscar en los manuales desde un caso y citar páginas en él. */
function evidenceSheet() {
  const s = S.detail; if (!s) return;
  // Por defecto, el código del caso que ya aparece en un documento (o el último registrado)
  const c0 = s.codes.find(c => c.documented_code) || s.codes[s.codes.length - 1];
  const q0 = S.evq || (c0 ? c0.code_text : '');
  openSheet('Buscar evidencia en los manuales', `
    <label class="field" style="height:44px">${ic('search')}<input id="evq" placeholder="Palabras, “frase exacta” o código (168-03)" value="${esc(q0)}"></label>
    <label class="check" style="margin:10px 2px 12px"><input type="checkbox" id="evModel" ${S.evAll ? '' : 'checked'}> Solo documentos asignados a ${modelLabel(s.model_id)}</label>
    <div id="evRes"></div>
    <p class="faint" style="font-size:12px;margin-top:10px">Citar guarda la página y el extracto en el caso y en su informe. Una cita es una fuente para revisar, no una conclusión.</p>`,
    `<button class="btn primary" data-act="closeSheet">Listo</button>`);
  let seq = 0;
  const draw = async () => {
    const box = $('#evRes'), inp = $('#evq'); if (!box || !inp) return;
    const v = inp.value.trim(); S.evq = v; const my = ++seq;
    if (!v) { box.innerHTML = '<p class="faint" style="font-size:13px">Escribe qué buscar.</p>'; return; }
    box.innerHTML = '<p class="faint" style="font-size:13px">Buscando…</p>';
    try {
      const r = await call('searchContent', v, { modelId: $('#evModel').checked ? s.model_id : null, limit: 30 });
      if (my !== seq || !$('#evRes')) return;
      box.innerHTML = r.results.length ? `<div class="card">${r.results.map(h => hitRow(h, { cite: s.id })).join('')}</div>`
        : empty('search', 'Sin coincidencias', $('#evModel').checked ? 'Prueba sin limitar al modelo, o con otras palabras.' : 'Prueba con otras palabras o con una “frase exacta”.');
    } catch (e) { if (my === seq) box.innerHTML = `<p class="snip warn-t">${esc(e.message)}</p>`; }
  };
  let t; $('#evq').addEventListener('input', () => { clearTimeout(t); t = setTimeout(draw, 160); });
  $('#evModel').addEventListener('change', e => { S.evAll = !e.target.checked; draw(); });
  draw();
}

/* ═════════════ Inicio ═════════════ */
VIEWS.inicio = () => {
  const open = D.sessions.filter(s => s.status === 'abierto');
  const cont = open[0];
  const tech = (D.settings.technician || '').trim();
  const steps = [
    [!!tech, 'Escribe tu nombre', 'Aparece en las mediciones e informes', 'data-act="techForm"'],
    [D.machines.length > 0, 'Agrega tu primera máquina', 'Modelo, PIN y ubicación', 'data-act="machineForm"'],
    [D.documents.length > 0, 'Importa un manual', 'PDF o imágenes; el original se conserva', 'data-go="importar"']
  ];
  const welcome = steps.some(s => !s[0]) ? `
    <section class="welcome"><h2>Primeros pasos</h2><p>HeavyDiag guarda todo en esta computadora y funciona sin internet.</p>
      <div class="todo">${steps.map(([d, t, s, a], i) => `<button ${a} class="${d ? 'done' : ''}"><span class="n">${d ? ic('check') : i + 1}</span><span><b>${t}</b><small>${s}</small></span></button>`).join('')}</div></section>` : '';
  const attention = [];
  const unk = D.documents.filter(d => d.classification === 'desconocido').length;
  const rev = D.documents.filter(d => ['revision', 'provisional'].includes(d.classification)).length;
  const revNode = D.documents.some(d => d.classification === 'revision') ? 'revision' : 'provisional';
  const noText = D.documents.filter(d => d.process_status === 'error' || (d.process_status === 'listo' && d.text_layer === 'sin_texto')).length;
  const err = D.imports.filter(i => i.outcome === 'error').length;
  if (rev) attention.push(`<button class="li" data-act="libNode" data-node="${revNode}"><span class="ic info">${ic('alert')}</span><span class="tx"><b>${rev} documento${rev > 1 ? 's' : ''} por confirmar</b><small>Revisa el modelo detectado y su evidencia</small></span>${ic('chev')}</button>`);
  if (unk) attention.push(`<button class="li" data-act="libNode" data-node="desconocido"><span class="ic warn">${ic('tag')}</span><span class="tx"><b>${unk} documento${unk > 1 ? 's' : ''} sin clasificar</b><small>Asigna modelo y tipo</small></span>${ic('chev')}</button>`);
  if (err) attention.push(`<button class="li" data-go="importar"><span class="ic warn">${ic('alert')}</span><span class="tx"><b>${err > 1 ? err + ' archivos no se pudieron importar' : '1 archivo no se pudo importar'}</b><small>Revisa el motivo y reintenta</small></span>${ic('chev')}</button>`);
  if (noText) attention.push(`<button class="li" data-act="libNode" data-node="todo"><span class="ic warn">${ic('doc')}</span><span class="tx"><b>${noText} documento${noText > 1 ? 's' : ''} sin texto legible</b><small>El original está guardado; puedes reprocesarlo</small></span>${ic('chev')}</button>`);
  if (!D.lastBackup && D.machines.length) attention.push(`<button class="li" data-act="backupNow"><span class="ic acc">${ic('backup')}</span><span class="tx"><b>Aún no hay respaldos</b><small>Crea uno ahora</small></span>${ic('chev')}</button>`);
  return `
  ${welcome}
  <div class="hello">
    <section class="hero">
      <small>${today()}</small>
      <h1>${greet()}${tech ? ', ' + esc(tech.split(' ')[0]) : ''}. ¿Qué máquina revisamos hoy?</h1>
      <p>Busca una máquina, un documento o un caso. Todo se guarda en esta computadora.</p>
      <button class="bigsearch" data-act="palette">${ic('search')}<span>Buscar máquinas, casos o el texto de tus manuales…</span><kbd>Ctrl K</kbd></button>
      <div class="qa">
        <button class="main-qa" data-act="newDiag"><span class="ic">${ic('pulse')}</span><span><b>Nuevo diagnóstico</b><br><small>Por síntoma, código o ambos</small></span></button>
        <button data-go="importar"><span class="ic">${ic('upload')}</span><span><b>Importar manual</b><br><small>PDF, imágenes o carpetas</small></span></button>
        <button data-go="biblioteca"><span class="ic">${ic('library')}</span><span><b>Abrir biblioteca</b><br><small>${D.documents.length} documento${D.documents.length === 1 ? '' : 's'}</small></span></button>
      </div>
    </section>
    <section class="card cont">
      ${cont ? `
        <div class="top">${tag('abierto')}<span class="faint" style="font-size:12px">${fmtWhen(cont.updated_at)}</span></div>
        <small class="faint">Continuar caso</small>
        <h2>${esc(cont.title)}</h2>
        <span class="muted" style="font-size:13px">${esc(cont.machine_alias)} · ${modelLabel(cont.model_id)}</span>
        <div class="machine-art">${art()}</div>
        <div style="display:flex;align-items:center;gap:10px;margin-top:6px">
          <span class="faint" style="font-size:12px;flex:1">${cont.note_count} nota${cont.note_count === 1 ? '' : 's'} · ${cont.measurement_count} medición${cont.measurement_count === 1 ? '' : 'es'}</span>
          <button class="btn primary sm" data-act="openSession" data-id="${cont.id}">Continuar ${ic('chev')}</button>
        </div>` : `
        <small class="faint">Casos abiertos</small>
        <h2>Ningún caso en curso</h2>
        <div class="machine-art">${art()}</div>
        <p class="muted" style="margin:0 0 12px;font-size:13px">Cuando inicies un diagnóstico podrás retomarlo desde aquí.</p>
        <div><button class="btn primary sm" data-act="newDiag">${ic('pulse')}Nuevo diagnóstico</button></div>`}
    </section>
  </div>
  <div class="kpis">
    <div class="card kpi"><small>${ic('excavator')}Modelos</small><b>${D.models.length}</b><span>${D.models.filter(m => m.is_pilot).length} piloto · ${D.machines.length} máquina${D.machines.length === 1 ? '' : 's'}</span></div>
    <div class="card kpi"><small>${ic('library')}Documentos</small><b>${D.documents.length}</b><span>${D.documents.filter(d => d.classification === 'validado').length} validados · ${D.documents.filter(d => d.classification !== 'validado').length} por revisar</span></div>
    <div class="card kpi"><small>${ic('pulse')}Casos abiertos</small><b>${open.length}</b><span>${D.sessions.filter(x => x.status === 'no_resuelto').length} sin resolver</span></div>
    <div class="card kpi"><small>${ic('checkc')}Verificados</small><b>${D.sessions.filter(x => x.status === 'verificado').length}</b><span>Confirmados por un técnico</span></div>
  </div>
  <div class="grid split-home" style="grid-template-columns:minmax(0,1.5fr) minmax(0,1fr);margin-top:14px">
    <section>
      <div class="sec-h"><h2>Máquinas</h2><span class="sp"></span>${D.machines.length ? `<button class="link" data-go="maquinaria">Ver todas ${ic('chev')}</button>` : ''}</div>
      ${D.machines.length ? `<div class="mcards">${D.machines.slice(0, 4).map(mc => `
        <button class="mcard" data-act="openModel" data-id="${mc.model_id}">
          <div class="machine-art">${art()}</div>
          <div class="row"><b>${esc(mc.alias)}</b><span style="flex:1"></span>${mc.id === D.settings.activeMachine ? '<span class="tag acc">Activa</span>' : ''}</div>
          <p>${modelLabel(mc.model_id)}${mc.site ? ' · ' + esc(mc.site) : ''}${mc.hour_meter != null ? ' · ' + fmtNum(mc.hour_meter) + ' h' : ''}</p>
        </button>`).join('')}</div>`
        : `<div class="card">${empty('excavator', 'Aún no hay máquinas', 'Registra cada máquina con su PIN para guardar su historial de diagnósticos.', `<button class="btn primary" data-act="machineForm">${ic('plus')}Agregar máquina</button>`)}</div>`}
      <div class="sec-h" style="margin-top:22px"><h2>Actividad reciente</h2></div>
      <div class="card list">${D.activity.length ? D.activity.slice(0, 6).map(activityRow).join('') : `<p class="faint" style="padding:16px 18px;margin:0">Sin actividad todavía.</p>`}</div>
    </section>
    <section>
      <div class="sec-h"><h2>Estado del sistema</h2></div>
      <div class="card">
        <div class="sysrow">${ic('db')}<span>Base de datos local</span><span class="tag ok">Lista · ${fmtSize(D.dbSize)}</span></div>
        <div class="sysrow">${ic('folder')}<span>Biblioteca</span><span class="mono faint" title="${esc(D.paths.libraryPath)}">${esc(D.paths.libraryPath)}</span></div>
        <div class="sysrow">${ic(online() ? 'wifi' : 'wifioff')}<span>Conexión</span>${online() ? '<span class="tag ok">Disponible</span>' : '<span class="tag warn">Sin red</span>'}</div>
        <div class="sysrow">${ic('sparkle')}<span>Asistente IA</span>${{ manual: '<span class="tag info">Manual</span>', api: '<span class="tag ok">API o local</span>' }[AI_MODE()] || '<button class="tag" data-go="asistente">No configurado</button>'}</div>
        <div class="sysrow">${ic('backup')}<span>Último respaldo</span><span class="faint">${D.lastBackup ? fmtWhen(D.lastBackup.created_at) : 'Ninguno'}</span></div>
        <div class="sysrow">${ic('cpu')}<span>Motor de diagnóstico</span>${pend('v0.2')}</div>
      </div>
      ${attention.length ? `<div class="sec-h" style="margin-top:22px"><h2>Requiere tu atención</h2></div><div class="card list">${attention.join('')}</div>` : ''}
    </section>
  </div>`;
};
AFTER.inicio = () => { if (isMobile()) $('.split-home').style.gridTemplateColumns = 'minmax(0,1fr)'; };

const ACTIVITY = {
  'documento.importado': ['upload', 'acc', a => `Importado: ${a.after?.name || ''}`],
  'clasificacion.corregida': ['tag', 'info', a => `Clasificación guardada: ${a.after?.title || ''}`],
  'maquina.creada': ['excavator', 'acc', a => `Máquina agregada: ${a.after?.alias || ''}`],
  'maquina.editada': ['edit', '', a => `Máquina editada: ${a.after?.alias || ''}`],
  'modelo.creado': ['excavator', '', a => `Modelo agregado: ${a.after?.name || ''}${a.after?.origen ? ' (provisional, detectado en un documento)' : ''}`],
  'variante.creada': ['excavator', '', a => `Variante agregada: ${a.after?.name || ''}`],
  'sesion.creada': ['pulse', 'info', a => `Caso iniciado: ${a.after?.title || ''}`],
  'sesion.estado': ['checkc', 'ok', a => `Caso marcado como ${(STATUS[a.after?.status] || [, a.after?.status])[1].toLowerCase()}`],
  'medicion.registrada': ['meter', '', a => `Medición: ${a.after?.label || ''} = ${a.after?.value} ${a.after?.unit}`],
  'respaldo.creado': ['backup', 'ok', a => `Respaldo creado (${a.after?.files ?? 0} archivos)`],
  'respaldo.restaurado': ['backup', 'warn', () => 'Respaldo restaurado'],
  'informe.exportado': ['report', '', () => 'Informe exportado a PDF'],
  'ajuste.cambiado': ['gear', '', a => `Ajuste cambiado: ${a.entity_id}`],
  'biblioteca.ruta': ['folder', '', () => 'Carpeta de biblioteca cambiada'],
  'fabricante.creado': ['tag', '', a => `Fabricante agregado: ${a.after?.name || ''}${a.after?.origen ? ' (desde importación)' : ''}`],
  'documento.procesado': ['doc', 'ok', a => `Texto extraído: ${a.after?.pages ?? 0} pág.${a.after?.ocrPages ? ` (${a.after.ocrPages} con OCR)` : ''}${a.after?.models?.length ? ' · modelo detectado' : ''}${a.after?.codes ? ` · ${a.after.codes} código${a.after.codes > 1 ? 's' : ''}` : ''}`],
  'documento.sin_texto': ['alert', 'warn', a => `No se pudo leer el texto: ${a.after?.error || ''}`],
  'revision.agregada': ['history', 'info', a => `Nueva revisión ${a.after?.revision || ''} de ${a.after?.publicacion || ''}${a.after?.vigente ? ' (vigente)' : ' (anterior, al historial)'}`],
  'base.migrada': ['db', '', a => `Base de datos actualizada (copia previa guardada)`],
  'indice.reconstruido': ['search', '', a => `Índice de búsqueda reconstruido (${plural(a.after?.chunks ?? 0, 'fragmento', 'fragmentos')}, ${plural(a.after?.codes ?? 0, 'código', 'códigos')})`],
  'evidencia.citada': ['library', 'info', a => `Página ${a.after?.page ?? ''} citada en un caso`]
};
function activityRow(a) {
  const [i, tone, f] = ACTIVITY[a.action] || ['info', '', () => a.action];
  return `<div class="li"><span class="ic ${tone}">${ic(i)}</span><span class="tx"><b>${esc(f(a))}</b><small>${esc(a.actor)}</small></span><time>${fmtWhen(a.at)}</time></div>`;
}

/* ═════════════ Maquinaria ═════════════ */
VIEWS.maquinaria = () => {
  if (!S.modelSel || !model(S.modelSel)) S.modelSel = (D.models[0] || {}).id;
  const q = S.mQuery.toLowerCase();
  const list = D.models.filter(m => (!S.mMfr || m.manufacturer_id === S.mMfr) && (!q || `${m.manufacturer} ${m.name} ${m.equipment_type}`.toLowerCase().includes(q)));
  const mo = model(S.modelSel);
  const listHtml = `
    <div class="pane">
      <label class="field">${ic('search')}<input id="mq" placeholder="Filtrar modelos" value="${esc(S.mQuery)}"></label>
      <div class="chips" style="margin-top:10px">
        <button class="fchip" data-act="mMfr" data-k="" aria-pressed="${!S.mMfr}">Todos</button>
        ${D.manufacturers.map(f => `<button class="fchip" data-act="mMfr" data-k="${f.id}" aria-pressed="${S.mMfr === f.id}">${esc(f.name)}</button>`).join('')}
      </div>
      <div class="mlist">${list.map(m => `
        <button class="mitem" data-act="selModel" data-id="${m.id}" aria-current="${m.id === S.modelSel}">
          <span class="thumb">${art()}</span>
          <span><b>${modelLabel(m.id)}</b><small>${m.created_from === 'importacion' ? '<span class="tag warn" style="height:18px;margin-right:4px" title="Creado automáticamente a partir de un documento; revisa sus datos">Detectado en documento</span>' : ''}${esc(m.equipment_type)} · ${m.machine_count} máquina${m.machine_count === 1 ? '' : 's'}</small></span>
        </button>`).join('') || '<p class="faint" style="padding:10px">Ningún modelo coincide.</p>'}
      </div>
      <button class="btn" style="width:100%;margin-top:12px" data-act="modelForm">${ic('plus')}Agregar modelo</button>
    </div>`;
  if (!mo) return `<div class="ph"><div><h1>Maquinaria</h1></div></div>${listHtml}`;
  const docs = D.documents.filter(d => d.models.includes(mo.id));
  const machines = D.machines.filter(x => x.model_id === mo.id);
  const cases = D.sessions.filter(s => s.model_id === mo.id);
  const tabs = [['resumen', 'Resumen'], ['maquinas', `Máquinas (${machines.length})`], ['docs', `Documentación (${docs.length})`], ['casos', `Casos (${cases.length})`]];
  const body = {
    resumen: `
      <div class="grid g2">
        <div class="card"><div class="card-h"><h3>Variantes y rangos de serie</h3><span class="sp"></span><button class="btn sm" data-act="variantForm" data-id="${mo.id}">${ic('plus')}Variante</button></div>
          ${mo.variants.length ? `<table><thead><tr><th>Variante</th><th>Rango de serie</th></tr></thead><tbody>
          ${mo.variants.map(v => `<tr><td><b>${esc(v.name)}</b></td><td>${v.ranges.length ? v.ranges.map(r => esc(r.prefix)).join(', ') : pend('Sin verificar')}</td></tr>`).join('')}
          </tbody></table>` : `<p class="faint" style="margin:0;padding:14px 18px;font-size:13px">Sin variantes registradas.</p>`}
          <p class="faint" style="font-size:12px;margin:0;padding:10px 18px 14px">Los rangos de serie solo se registran con una fuente trazable (publicación, revisión y página). Las series que encuentre la importación quedan como candidatas en la Biblioteca hasta que las confirmes.</p>
        </div>
        <div class="card"><div class="card-h"><h3>Sistemas</h3></div>
          <div class="chips" style="padding:14px">${mo.systems.map(s => `<span class="fchip" style="display:inline-flex;align-items:center">${esc(s)}</span>`).join('')}</div>
        </div>
      </div>`,
    maquinas: machines.length ? `<div class="card"><table class="stack"><thead><tr><th>Máquina</th><th>PIN / serie</th><th>Ubicación</th><th class="num">Horómetro</th><th></th></tr></thead><tbody>
      ${machines.map(x => `<tr><td><b>${esc(x.alias)}</b>${x.variant_name ? `<br><small class="faint">${esc(x.variant_name)}</small>` : ''}</td><td class="mono">${esc(x.pin || '—')}</td><td>${esc(x.site || '—')}</td><td class="num">${x.hour_meter != null ? fmtNum(x.hour_meter) + ' h' : '—'}</td>
      <td class="num nowrap"><button class="btn sm ghost" data-act="machineForm" data-id="${x.id}">${ic('edit')}Editar</button> <button class="btn sm" data-act="setMachine" data-id="${x.id}">${x.id === D.settings.activeMachine ? ic('check') + 'Activa' : 'Usar'}</button></td></tr>`).join('')}
      </tbody></table></div><button class="btn" style="margin-top:12px" data-act="machineForm" data-model="${mo.id}">${ic('plus')}Agregar máquina</button>`
      : empty('excavator', 'Sin máquinas de este modelo', 'Agrega una máquina con su PIN para guardar su historial.', `<button class="btn primary" data-act="machineForm" data-model="${mo.id}">${ic('plus')}Agregar máquina</button>`),
    docs: docs.length ? `<div class="card">${docs.map(d => resultRow(d)).join('')}</div>` : empty('library', 'Sin documentación', 'Importa un manual y asígnalo a este modelo.', `<button class="btn primary" data-go="importar">${ic('upload')}Importar</button>`),
    casos: cases.length ? `<div class="card list">${cases.map(caseRow).join('')}</div>` : empty('pulse', 'Sin casos', 'Los diagnósticos de este modelo aparecerán aquí.')
  }[S.modelTab];
  const detail = `
    <div>
      ${isMobile() ? `<button class="btn ghost sm" data-act="backModels" style="margin-bottom:10px">${ic('chevl')}Modelos</button>` : ''}
      <section class="fhero">
        <div>
          <div class="chips">${mo.is_pilot ? '<span class="tag ok">' + ic('checkc') + 'Modelo piloto</span>' : ''}<span class="tag">${esc(mo.equipment_type)}</span></div>
          <h1>${modelLabel(mo.id)}</h1>
          <p>${esc(mo.manufacturer)} · ${mo.variants.length} variante${mo.variants.length === 1 ? '' : 's'} · ${docs.length} documento${docs.length === 1 ? '' : 's'}</p>
          <div class="chips"><button class="btn primary" data-act="newDiag">${ic('pulse')}Nuevo diagnóstico</button><button class="btn" data-act="machineForm" data-model="${mo.id}">${ic('plus')}Agregar máquina</button></div>
        </div>
        <div class="art">${art()}</div>
      </section>
      <div class="tabs" role="tablist">${tabs.map(([k, t]) => `<button role="tab" aria-selected="${S.modelTab === k}" data-act="modelTab" data-k="${k}">${t}</button>`).join('')}</div>
      ${body}
    </div>`;
  return `
  <div class="ph"><div><h1>Maquinaria</h1><p>Fabricantes, modelos, variantes y máquinas identificadas por PIN.</p></div></div>
  ${isMobile() ? (S.modelOpenMobile ? detail : listHtml) : `<div class="split">${listHtml}${detail}</div>`}`;
};
AFTER.maquinaria = () => { const q = $('#mq'); q && q.addEventListener('input', e => { S.mQuery = e.target.value; rerenderKeepFocus('mq'); }); };

function caseRow(s) {
  return `<button class="li" data-act="openSession" data-id="${s.id}"><span class="ic ${STATUS[s.status][0]}">${ic(STATUS[s.status][2])}</span>
    <span class="tx"><b>${esc(s.title)}</b><small>${esc(s.machine_alias)} · ${modelLabel(s.model_id)} · ${MODE_L[s.mode]}</small></span>${tag(s.status)}<time>${fmtWhen(s.updated_at)}</time></button>`;
}

/* ═════════════ Biblioteca ═════════════ */
function hl(text, q) {
  const t = esc(text);
  const words = (q || '').trim().split(/\s+/).filter(w => w.length > 1).map(w => esc(w).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return words.length ? t.replace(new RegExp('(' + words.join('|') + ')', 'gi'), '<mark>$1</mark>') : t;
}
function resultRow(d) {
  return `<div class="res" id="doc-${d.id}">${docIcon(d)}
    <div class="tx"><b>${hl(d.title, S.libQuery)}</b>
      <div class="meta">${tag(d.classification)}${modelTags(d)}${textStatus(d)}
        <span class="faint" style="font-size:12px">${esc(d.kind_label)}${d.revision_label ? ' · Rev. ' + esc(d.revision_label) : ''}${d.revision_count > 1 ? ` (${d.revision_count} revisiones)` : ''}${d.page_count ? ' · ' + d.page_count + ' pág.' : ''}${d.language ? ' · ' + esc(d.language.toUpperCase()) : ''}</span></div>
      ${evidenceLines(d)}
      <p class="snip faint mono" style="font-size:11.5px">${hl(d.original_name || '', S.libQuery)} · ${fmtSize(d.size_bytes)} · SHA-256 ${esc((d.sha256 || '').slice(0, 12))}… · ${fmtWhen(d.imported_at)}</p>
    </div>
    <div class="acts">
      <button class="btn sm" data-act="openDoc" data-id="${d.id}">${ic('ext')}Abrir original</button>
      ${canConfirm(d) ? `<button class="btn sm primary" data-act="acceptCand" data-id="${d.id}">${ic('check')}Confirmar modelo</button>` : ''}
      <button class="btn sm ghost" data-act="classify" data-id="${d.id}">${ic('edit')}${d.classification === 'validado' ? 'Editar' : 'Clasificar'}</button>
      ${busy(d) ? `<button class="btn sm ghost" data-act="cancelProc" data-id="${d.id}">${ic('x')}Cancelar lectura</button>`
        : `<button class="btn sm ghost" data-act="reprocess" data-id="${d.id}">${ic('refresh')}Reprocesar</button>`}
      <button class="btn sm ghost" data-act="docInfo" data-id="${d.id}">${ic('info')}Detalles</button>
    </div></div>`;
}
VIEWS.biblioteca = () => {
  const st = k => D.documents.filter(d => d.classification === k).length;
  const filt = d => S.libNode === 'todo' ? true : S.libNode.startsWith('m:') ? d.models.includes(S.libNode.slice(2)) : S.libNode.startsWith('k:') ? d.doc_kind === S.libNode.slice(2) : d.classification === S.libNode;
  const q = S.libQuery.trim().toLowerCase();
  const words = q ? q.split(/\s+/) : [];
  const list = D.documents.filter(filt).filter(d => !words.length || words.every(w => `${d.title} ${d.original_name} ${d.kind_label} ${d.publication_no || ''}`.toLowerCase().includes(w)));
  const kinds = [...new Set(D.documents.map(d => d.doc_kind))];
  const nb = (k, t, n, sub) => `<button class="${sub ? 'sub' : ''}" data-act="libNode" data-node="${esc(k)}" aria-pressed="${S.libNode === k}">${t}<span class="n">${n}</span></button>`;
  if (!D.documents.length) return `
    <div class="ph"><div><h1>Biblioteca</h1><p>Manuales y documentos locales. Los originales se conservan intactos y se identifican por SHA-256.</p></div></div>
    <div class="card">${empty('library', 'Tu biblioteca está vacía', 'Importa manuales de servicio, esquemas o fotos. HeavyDiag guarda una copia exacta del original, lee su texto y lo deja listo para buscar.', `<button class="btn primary" data-go="importar">${ic('upload')}Importar documentos</button>`)}</div>`;
  // Búsqueda en el texto: el filtro del árbol aplica si es de modelo o de tipo
  const opts = { modelId: S.libNode.startsWith('m:') ? S.libNode.slice(2) : null, kind: S.libNode.startsWith('k:') ? S.libNode.slice(2) : null, includeOld: !!S.libOld, limit: 60 };
  const sc = q ? cached('lib', JSON.stringify([S.libQuery.trim(), opts]), () => call('searchContent', S.libQuery.trim(), opts), () => S.view === 'biblioteca' && rerenderKeepFocus('lq')) : null;
  const filterNote = opts.modelId ? ` · solo ${modelLabel(opts.modelId)}` : opts.kind ? ` · solo ${esc(D.kinds[opts.kind] || opts.kind)}` : '';
  const content = !q ? '' : `
      <div class="sec-h"><span class="muted" style="font-size:13px"><b>En el texto</b> · ${sc.value ? `${sc.value.total}${sc.value.truncated ? '+' : ''} página${sc.value.total === 1 ? '' : 's'}` : sc.error ? 'error' : 'buscando…'}${filterNote}</span><span class="sp"></span>
        <label class="check" style="font-size:12.5px"><input type="checkbox" id="libOld" ${S.libOld ? 'checked' : ''}> Incluir revisiones anteriores</label></div>
      <div class="card">${sc.error ? empty('alert', 'No se pudo buscar', esc(sc.error))
        : !sc.value ? '<p class="faint" style="padding:16px 18px;margin:0;font-size:13px">Buscando…</p>'
        : sc.value.results.length ? sc.value.results.map(h => hitRow(h)).join('')
        : empty('search', 'Sin coincidencias en el texto', 'Prueba con otra palabra o con una “frase exacta”. Los acentos no importan, y los escaneos se buscan por su texto de OCR.')}</div>
      ${sc.value && sc.value.total > sc.value.results.length ? `<p class="faint" style="font-size:12px;margin:8px 2px 0">Se muestran las ${sc.value.results.length} páginas más relevantes. Agrega palabras para acotar.</p>` : ''}
      <div class="sec-h" style="margin-top:22px"><span class="muted" style="font-size:13px"><b>Por título o nombre de archivo</b> · ${list.length} documento${list.length === 1 ? '' : 's'}</span></div>`;
  return `
  <div class="ph"><div><h1>Biblioteca</h1><p>Manuales y documentos locales. Los originales se conservan intactos y se identifican por SHA-256.</p></div><span class="sp"></span>
    <div class="acts"><button class="btn primary" data-go="importar">${ic('upload')}Importar</button></div></div>
  <div class="split">
    <aside class="pane card lib-tree"><div class="tree">
      ${nb('todo', 'Todos los documentos', D.documents.length)}
      <div class="th">Por modelo</div>
      ${D.models.map(m => nb('m:' + m.id, modelLabel(m.id), D.documents.filter(d => d.models.includes(m.id)).length, 1)).join('')}
      <div class="th">Por tipo</div>
      ${kinds.map(k => nb('k:' + k, esc(D.kinds[k] || k), D.documents.filter(d => d.doc_kind === k).length, 1)).join('')}
      <div class="th">Estado</div>
      ${nb('validado', 'Validados', st('validado'), 1)}${nb('provisional', 'Provisionales', st('provisional'), 1)}${nb('revision', 'Revisión pendiente', st('revision'), 1)}${nb('desconocido', 'Sin clasificar', st('desconocido'), 1)}
    </div></aside>
    <section>
      <label class="field" style="height:44px">${ic('search')}<input id="lq" placeholder="Buscar en el texto de los manuales, títulos o códigos" value="${esc(S.libQuery)}"></label>
      <p class="faint" style="font-size:12px;margin:8px 2px 14px">${ic('info')} Busca palabras en cualquier página (sin importar acentos), una “frase exacta” entre comillas o un código como <span class="mono">168-03</span>. Cada resultado indica documento, revisión y página.</p>
      ${content}
      ${q ? '' : `<div class="sec-h"><span class="muted" style="font-size:13px">${list.length} documento${list.length === 1 ? '' : 's'}</span></div>`}
      ${list.length ? `<div class="card">${list.map(resultRow).join('')}</div>` : q ? '<p class="faint" style="font-size:12.5px;margin:0 2px">Ningún título ni nombre de archivo coincide.</p>' : `<div class="card">${empty('search', 'Sin resultados', 'Ningún documento coincide con este filtro.')}</div>`}
    </section>
  </div>`;
};
AFTER.biblioteca = () => {
  const q = $('#lq'); let t;
  q && q.addEventListener('input', e => { clearTimeout(t); t = setTimeout(() => { S.libQuery = e.target.value; rerenderKeepFocus('lq'); }, 160); });
  const o = $('#libOld'); o && o.addEventListener('change', e => { S.libOld = e.target.checked; rerenderKeepFocus('lq'); });
};

/* ═════════════ Importar ═════════════ */
const STEPS = [['validar', 'Validar'], ['hash', 'SHA-256'], ['copiar', 'Copiar original'], ['registrar', 'Registrar'], ['extraer', 'Extraer texto'], ['clasificar', 'Clasificar'], ['indexar', 'Indexar']];
VIEWS.importar = () => `
  <div class="ph"><div><h1>Importar documentos</h1><p>Arrastra manuales, esquemas o fotos. No hace falta llenar datos antes: después confirmas el modelo.</p></div></div>
  <div class="drop" id="drop">
    <div class="ic">${ic('upload')}</div>
    <h2>Suelta archivos o carpetas aquí</h2>
    <p>PDF, JPG, PNG, TIFF, WEBP, DOCX y TXT · hasta 500 MB por archivo. Se guarda una copia exacta; el original no se modifica.</p>
    <div class="acts">
      <button class="btn primary" data-act="pickFiles">${ic('file')}Seleccionar archivos</button>
      <button class="btn" data-act="pickFolder">${ic('folder')}Seleccionar carpeta</button>
    </div>
  </div>
  <div class="sec-h sec"><h2>Cola de importación</h2><span class="faint" style="font-size:12.5px" id="qCount">${qCount()}</span><span class="sp"></span>
    ${D.imports.some(i => !i.outcome) ? `<button class="btn sm ghost" data-act="cancelImports">Cancelar en curso</button>` : ''}
    ${D.imports.some(i => i.outcome) ? `<button class="btn sm ghost" data-act="clearQueue">Limpiar lista</button>` : ''}</div>
  <div class="card" id="queue">${D.imports.length ? D.imports.map(queueItem).join('') : empty('upload', 'La cola está vacía', 'Cada archivo pasa por: validar formato, calcular su huella SHA-256, detectar duplicados, copiar el original a la biblioteca, registrarlo, extraer su texto (con OCR si es un escaneo), clasificarlo e indexarlo.')}</div>
  <p class="faint" style="font-size:12px;margin-top:10px">${ic('info')} El texto se extrae en este equipo, sin conexión: PDF, DOCX y TXT directamente; escaneos e imágenes con OCR en español e inglés. Lo que detecte la clasificación automática queda “por confirmar” hasta que lo revises, con la página y la frase que lo respaldan.</p>`;
const qCount = () => D.imports.length ? `${D.imports.filter(q => q.outcome).length} de ${D.imports.length} procesados` : '';
/** Avance dentro del paso “Extraer texto” según “página i de n”. */
function qPercent(q, idx) {
  const m = /página (\d+) de (\d+)/.exec(q.process_progress || '');
  const inner = q.step === 'extraer' && m ? Math.min(1, Number(m[1]) / Number(m[2])) : .5;
  return Math.round(Math.max(0, idx + inner) / STEPS.length * 100);
}
function queueItem(q) {
  const ok = ['importado', 'nueva_revision'].includes(q.outcome);
  const readFail = ok && q.process_status === 'error';
  const running = !q.outcome;
  const icon = readFail ? 'alert' : { error: 'alert', cancelado: 'x', duplicado: 'copy', importado: 'checkc', nueva_revision: 'history' }[q.outcome] || 'file';
  const tone = readFail ? 'warn' : { error: 'warn', cancelado: '', duplicado: 'info', importado: 'ok', nueva_revision: 'info' }[q.outcome] || 'acc';
  const idx = STEPS.findIndex(s => s[0] === q.step);
  const failAt = readFail ? STEPS.findIndex(s => s[0] === 'extraer') : -1;
  const pipe = STEPS.map(([k, l], i) => {
    let c = '';
    if (failAt >= 0) c = i < failAt ? 'done' : i === failAt ? 'fail' : '';
    else if (ok || i < idx || (q.outcome === 'duplicado' && i <= 1)) c = 'done';
    else if (i === idx) c = running ? 'run' : (['error', 'cancelado'].includes(q.outcome) ? 'fail' : '');
    const label = c === 'run' && k === 'extraer' && q.process_progress ? `${l} · ${esc(q.process_progress)}` : l;
    return `<span class="${c}">${c === 'done' ? ic('check') : c === 'run' ? '<i class="spin"></i>' : c === 'fail' ? ic('x') : ''}${label}</span>`;
  }).join('');
  let extra = '';
  if (q.outcome === 'error' || q.outcome === 'cancelado') extra = `<div class="cand"><span class="tx"><b>${q.outcome === 'error' ? 'No se pudo importar:' : 'Cancelado.'}</b> ${esc(q.error_message || '')} ${q.outcome === 'error' ? 'Los demás archivos continúan.' : ''}</span><button class="btn sm" data-act="retry" data-id="${q.id}">${ic('refresh')}Reintentar</button></div>`;
  if (q.outcome === 'duplicado') extra = `<div class="cand"><span class="tx"><b>Duplicado exacto</b> de “${esc(q.duplicate_title || '')}”. Misma huella SHA-256: no se guarda una segunda copia.</span></div>`;
  if (ok && q.document_id) {
    const d = doc(q.document_id);
    if (d) {
      const head = q.outcome === 'nueva_revision'
        ? `<span class="qhead"><b>Nueva revisión${q.revision_label ? ' ' + esc(q.revision_label) : ''}</b> de “${esc(d.title)}”${d.revision_id === q.revision_id ? ' · ahora es la vigente' : ' · es anterior a la vigente y queda en el historial'}. Las revisiones anteriores se conservan.</span>` : '';
      const lines = evidenceLines(d) || (d.applicability.length || readFail ? '' : '<p class="snip faint">Sin modelo identificado en el texto: clasifícalo tú cuando quieras.</p>');
      extra = `<div class="cand"><span class="tx">${head}<span class="meta">${tag(d.classification)}${modelTags(d)}${textStatus(d)}</span>${lines}</span>
        ${canConfirm(d) ? `<button class="btn sm primary" data-act="acceptCand" data-id="${d.id}">${ic('check')}Confirmar</button>` : ''}
        ${readFail ? `<button class="btn sm" data-act="reprocess" data-id="${d.id}">${ic('refresh')}Reprocesar</button>` : ''}
        <button class="btn sm" data-act="classify" data-id="${d.id}">${ic('edit')}${d.classification === 'validado' ? 'Editar' : 'Clasificar'}</button>
        <button class="btn sm ghost" data-act="docInfo" data-id="${d.id}">${ic('info')}Detalles</button></div>`;
    }
  }
  return `<div class="qitem" id="q-${q.id}">
    <div class="qrow"><span class="li" style="padding:0;border:0;width:auto"><span class="ic ${tone}">${ic(icon)}</span></span>
      <span class="tx"><b>${esc(q.name)}</b><small>${esc(q.path)}${q.sha256 ? ` · <span class="mono">SHA-256 ${esc(q.sha256.slice(0, 8))}…${esc(q.sha256.slice(-4))}</span>` : ''}</small></span>
    </div>
    <div class="pipe">${pipe}</div>
    ${running ? `<div class="bar"><i style="width:${qPercent(q, idx)}%"></i></div>` : ''}
    ${extra}</div>`;
}
AFTER.importar = () => {
  const dz = $('#drop');
  ['dragenter', 'dragover'].forEach(e => dz.addEventListener(e, ev => { ev.preventDefault(); dz.classList.add('over'); }));
  ['dragleave', 'drop'].forEach(e => dz.addEventListener(e, ev => { ev.preventDefault(); dz.classList.remove('over'); }));
  dz.addEventListener('drop', async ev => {
    const files = await hd.droppedFiles(ev.dataTransfer.files);
    if (!files.length) return toast('No se pudieron leer los archivos soltados. Usa “Seleccionar archivos”.', 'warn');
    startImport(files, 'arrastrar');
  });
};
async function startImport(files, source) {
  if (!files.length) return;
  await run(() => call('importFiles', files, source));
  toast(`${files.length} archivo${files.length > 1 ? 's' : ''} en cola`);
  D = await call('snapshot');
  if (S.view !== 'importar') go('importar'); else render();
}
/* Progreso en vivo desde el proceso principal */
let importRefresh, docRefresh;
const softRefresh = () => { clearTimeout(importRefresh); importRefresh = setTimeout(() => { if ($('#sheet').hidden) refresh(); else call('snapshot').then(s => { D = s; }); }, 250); };
hd.on('import:progress', row => {
  if (!D) return;
  const i = D.imports.findIndex(x => x.id === row.id);
  if (i >= 0) D.imports[i] = row; else D.imports.unshift(row);
  if (S.view === 'importar') { const el = $('#q-' + row.id); if (el) el.outerHTML = queueItem(row); const c = $('#qCount'); if (c) c.textContent = qCount(); }
  if (row.outcome) softRefresh();
});
/* Lectura de texto (también al reprocesar o al reanudar lo pendiente al abrir la app) */
hd.on('doc:progress', r => {
  if (!D) return;
  const d = D.documents.find(x => x.revision_id === r.revisionId);
  if (d) {
    Object.assign(d, { process_status: r.status, process_progress: r.progress, process_error: r.error });
    document.querySelectorAll(`[data-ts="${d.id}"]`).forEach(el => { el.outerHTML = textStatus(d); });
  }
  if (r.status !== 'procesando') { clearTimeout(docRefresh); docRefresh = setTimeout(softRefresh, 150); }
});
hd.on('import:job', j => toast(j.status === 'terminado' ? 'Importación terminada' : j.status === 'cancelado' ? 'Importación cancelada' : 'Importación terminada con errores', j.status === 'terminado' ? 'ok' : 'warn'));
hd.on('toast', t => toast(t.text, t.tone));

/* ═════════════ Diagnóstico ═════════════ */
VIEWS.diagnostico = () => {
  const s = S.detail;
  if (!s) return `
    <div class="ph"><div><h1>Diagnóstico</h1><p>Registra el síntoma, los códigos leídos y tus mediciones. Todo queda guardado por máquina.</p></div></div>
    <div class="card">${empty('pulse', 'No hay casos todavía', D.machines.length ? 'Inicia un diagnóstico para la máquina activa.' : 'Primero agrega una máquina; después podrás iniciar su diagnóstico.',
      D.machines.length ? `<button class="btn primary" data-act="newDiag">${ic('pulse')}Nuevo diagnóstico</button>` : `<button class="btn primary" data-act="machineForm">${ic('plus')}Agregar máquina</button>`)}</div>`;
  const m = machine(s.machine_id);
  const events = [
    ...s.notes.map(n => ({ at: n.created_at, html: noteHtml(n) })),
    ...s.measurements.map(x => ({ at: x.measured_at, html: measureHtml(x, s.steps.find(st => st.id === x.step_id)) })),
    ...s.codes.map(c => ({ at: c.read_at, html: codeHtml(c) }))
  ].sort((a, b) => a.at < b.at ? -1 : a.at > b.at ? 1 : 0);
  const openState = s.status === 'abierto';
  return `
  <div class="mseg"><div class="seg">${[['ctx', 'Contexto'], ['steps', 'Registro'], ['ev', 'Evidencia']].map(([k, t]) => `<button data-act="diagTab" data-k="${k}" aria-pressed="${(S.diagTab || 'steps') === k}">${t}</button>`).join('')}</div></div>
  <div class="diag" data-tab="${S.diagTab || 'steps'}">
    <aside class="dcol l">
      <div class="lbl-s">Máquina</div>
      <div class="ctx" style="cursor:default"><span class="thumb">${art()}</span><div><b>${esc(m ? m.alias : s.machine_alias)}</b><small>${modelLabel(s.model_id)}${m && m.pin ? ' · ' + esc(m.pin) : ''}</small></div></div>
      <div class="lbl-s">Serie</div>
      <div class="noev" style="margin:0">${ic('info')}<span>Rango de serie sin verificar: las fuentes se filtrarán por modelo, no por serie.</span></div>
      <div class="lbl-s">Modo</div>
      <div><span class="tag">${MODE_L[s.mode]}</span></div>
      <div class="lbl-s">Hipótesis</div>
      <div class="noev" style="margin:0">${ic('cpu')}<span>El motor que propone causas y pasos llega en la <b>v0.2</b>. Por ahora registra observaciones, códigos y mediciones: quedarán disponibles para el motor.</span></div>
      <div class="lbl-s">Otros casos abiertos</div>
      ${D.sessions.filter(x => x.status === 'abierto' && x.id !== s.id).map(x => `<button class="mitem" style="width:100%;padding:6px 8px" data-act="openSession" data-id="${x.id}"><span><b style="font-size:13px">${esc(x.title)}</b><small>${esc(x.machine_alias)} · ${fmtWhen(x.updated_at)}</small></span></button>`).join('') || '<p class="faint" style="font-size:12.5px;margin:0">Ninguno.</p>'}
    </aside>
    <section class="dcol c">
      <div class="dhead"><div><h1>${esc(s.title)}</h1><span class="faint" style="font-size:12px">${esc(s.machine_alias)} · ${MODE_L[s.mode]} · iniciado ${fmtWhen(s.created_at)}${s.technician ? ' · ' + esc(s.technician) : ''}</span></div><span class="sp"></span>${tag(s.status)}
        ${openState ? `<button class="btn sm" data-act="statusForm">${ic('checkc')}Cerrar caso</button>` : `<button class="btn sm" data-act="reopen">${ic('refresh')}Reabrir</button>`}
        <button class="btn sm" data-act="toReport">${ic('report')}Informe</button></div>
      <div class="timeline">
        ${events.map(e => e.html).join('')}
        ${s.conclusion ? `<div class="banner"><span class="ic" style="background:var(--ok-soft);color:var(--ok)">${ic('shield')}</span><div><b>${s.status === 'verificado' ? 'Causa confirmada en campo' : 'Conclusión'}</b><p class="noteitem">${esc(s.conclusion)}</p>${s.verified_by ? `<p class="faint" style="font-size:12px;margin-top:4px">Verificado por ${esc(s.verified_by)} · ${fmtWhen(s.verified_at)}</p>` : ''}</div></div>` : ''}
        ${openState ? measureForm() : ''}
      </div>
      ${openState ? `<div class="composer"><div class="box">
        <div class="seg" style="align-self:center"><button data-act="composeKind" data-k="nota" aria-pressed="${S.composeKind === 'nota'}">Nota</button><button data-act="composeKind" data-k="codigo" aria-pressed="${S.composeKind === 'codigo'}">Código</button></div>
        <textarea id="note" rows="1" placeholder="${S.composeKind === 'codigo' ? 'Código leído en el monitor o escáner, tal cual aparece' : 'Anota una observación o un resultado…'}"></textarea>
        <button class="btn primary sm icon" data-act="sendNote" title="Agregar">${ic('send')}</button></div></div>` : ''}
    </section>
    <aside class="dcol r">
      <div class="lbl-s">Evidencia documental</div>
      ${s.evidence.length ? s.evidence.map(e => `<div class="ev"><div class="h"><b>${esc(e.title)}</b></div>${e.quote ? `<q>${esc(e.quote)}</q>` : ''}<div class="f">${pageLabel(e.page_index, e.printed_label)}${e.revision_label ? ' · Rev. ' + esc(e.revision_label) : ''}${e.is_current ? '' : ' · <span class="warn-t">rev. anterior</span>'}<span class="sp"></span><button class="link" data-act="openPage" data-rev="${e.revision_id}" data-page="${e.page_index}" data-title="${esc(e.title)}">Abrir ${ic('ext')}</button>${openState ? `<button class="link" data-act="uncite" data-id="${e.id}">Quitar</button>` : ''}</div></div>`).join('')
        : `<div class="noev" style="margin:0">${ic('library')}<span>Busca en tus manuales y cita la página que respalda cada paso. Las citas quedan en el caso y en el informe.</span></div>`}
      ${D.documents.length && openState ? `<button class="btn sm" style="width:100%;margin-top:10px" data-act="evidenceSearch">${ic('search')}Buscar en los manuales</button>` : ''}
      <div class="lbl-s">Documentos de este modelo</div>
      ${D.documents.filter(d => d.models.includes(s.model_id)).slice(0, 6).map(d => `<div class="ev"><div class="h">${docIcon(d, 'sm')}<b>${esc(d.title)}</b></div><div class="f">${esc(d.kind_label)}<span class="sp"></span><button class="link" data-act="openDoc" data-id="${d.id}">Abrir ${ic('ext')}</button></div></div>`).join('')
        || '<p class="faint" style="font-size:12.5px;margin:0">Ninguno asignado a este modelo.</p>'}
    </aside>
  </div>`;
};
function noteHtml(n) {
  const who = { tecnico: ['T', 'Técnico'], externo: [ic('sparkle'), 'Respuesta externa pegada · no verificada'], ia: [ic('sparkle'), 'Asistente · no verificado'], sistema: [ic('pulse'), 'HeavyDiag'] }[n.author] || ['?', n.author];
  return `<div class="msg ${n.author === 'externo' ? 'ext' : n.author === 'tecnico' ? '' : 'sys'}"><span class="av">${who[0]}</span><div class="bubble"><div class="who"><b>${who[1]}</b> · ${fmtWhen(n.created_at)}</div><p class="noteitem">${esc(n.body)}</p></div></div>`;
}
function measureHtml(x, step) {
  return `<div class="msg sys"><span class="av">${ic('meter')}</span><div class="bubble"><div class="stepc"><div class="h">${ic('checkc')}<b>${esc(step ? step.title : 'Medición')}</b><span class="tag ok">Realizado</span></div>
    <div class="b">Valor medido: <b style="color:var(--ink)">${fmtNum(x.value)} ${esc(x.unit)}</b> · ${fmtWhen(x.measured_at)}<br>
    ${step && step.safety_confirmed_at ? `<span class="faint">Seguridad confirmada por ${esc(step.safety_confirmed_by)}</span><br>` : ''}
    <div class="noev">${ic('info')}<span><b>Sin valor esperado.</b> Ningún documento indexado indica el valor correcto para esta serie. HeavyDiag no inventa valores: compáralo con el manual aplicable.</span></div></div></div></div></div>`;
}
function codeHtml(c) {
  return `<div class="msg"><span class="av">${ic('barcode')}</span><div class="bubble"><div class="who"><b>Código leído</b> · ${fmtWhen(c.read_at)}</div>
    <p><span class="code">${esc(c.code_text)}</span> ${c.fault_code_id ? '<span class="tag ok">Aparece en un documento</span>' : '<span class="tag warn">Sin evidencia documental</span>'}</p>
    ${c.fault_code_id ? `<p class="snip" style="margin-top:4px">${c.documented_description ? `«${esc(c.documented_description)}» · ` : ''}<span class="faint">texto de ${esc(c.documented_title)}${c.documented_revision_label ? ' Rev. ' + esc(c.documented_revision_label) : ''}, ${pageLabel(c.documented_page, c.documented_label)}</span>
      <button class="link" data-act="openPage" data-rev="${c.documented_revision}" data-page="${c.documented_page}" data-title="${esc(c.documented_title)}">Abrir ${ic('ext')}</button></p>
      ${c.documented_applies ? '' : '<p class="snip warn-t" style="margin-top:2px">Ese documento no está asignado al modelo de esta máquina: compruébalo antes de usarlo.</p>'}` : ''}</div></div>`;
}
function measureForm() {
  return `<div class="msg sys"><span class="av">${ic('meter')}</span><div class="bubble"><div class="stepc now"><div class="h">${ic('meter')}<b>Registrar una medición</b></div><div class="b">
    <div class="safety">${ic('alert')}<div><b>Antes de medir</b><br>Sigue las condiciones de seguridad del manual aplicable (máquina estacionada en terreno nivelado, equipo de trabajo apoyado, bloqueo según procedimiento).</div></div>
    <label class="check"><input type="checkbox" id="safe" ${S.safetyOk ? 'checked' : ''}> Confirmo que se cumplen las condiciones de seguridad</label>
    <div id="measureBox" class="${S.safetyOk ? '' : 'locked'}">
      <div class="measure" style="grid-template-columns:minmax(0,1.4fr) minmax(0,1fr) 90px auto">
        <input class="inp" id="mlabel" placeholder="Qué mediste (ej. tensión en el conector del monitor)" maxlength="120">
        <input class="inp" id="mval" inputmode="decimal" placeholder="Valor">
        <select class="inp" id="munit">${D.units.map(u => `<option>${esc(u)}</option>`).join('')}</select>
        <button class="btn primary" data-act="saveMeasure">${ic('check')}Registrar</button>
      </div>
    </div></div></div></div></div>`;
}
AFTER.diagnostico = () => {
  const c = $('#safe');
  c && c.addEventListener('change', e => { S.safetyOk = e.target.checked; $('#measureBox').classList.toggle('locked', !S.safetyOk); });
  const n = $('#note');
  if (n) {
    n.addEventListener('input', () => { n.style.height = 'auto'; n.style.height = n.scrollHeight + 'px'; });
    n.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); ACT.sendNote(); } });
  }
};

/* ═════════════ Códigos DTC ═════════════ */
VIEWS.codigos = () => {
  const head = `<div class="ph"><div><h1>Códigos DTC</h1><p>Códigos escritos en tus manuales, cada uno con su documento, revisión y página. La descripción es el texto del documento tal cual: HeavyDiag no agrega significados ni catálogos propios.</p></div></div>`;
  if (!D.faultCodeCount) return head + `<div class="card">${empty('barcode', 'Aún no hay códigos en tus documentos', 'Al leer tus manuales, HeavyDiag reconoce códigos escritos como “CID 0168 FMI 03”, “SPN 110 FMI 0” o “EID 0360” y guarda la página donde aparecen. Importa un manual con su tabla de códigos.',
    `<button class="btn primary" data-go="importar">${ic('upload')}Importar documentos</button><button class="btn" data-go="diagnostico">${ic('pulse')}Ir a Diagnóstico</button>`)}</div>`;
  const opts = { q: S.codeQ.trim(), modelId: S.codeModel || null, includeOld: false };
  const c = cached('codes', JSON.stringify(opts), () => call('faultCodes', opts), () => S.view === 'codigos' && rerenderKeepFocus('cq'));
  const occ = o => `<div class="li"><span class="tx"><b>${o.description ? '«' + esc(o.description) + '»' : '<span class="faint">Sin texto junto al código</span>'}</b>
      <small><span class="mono">${esc(o.code)}</span> · ${esc(o.title)}${o.revisionLabel ? ' · Rev. ' + esc(o.revisionLabel) : ''} · ${pageLabel(o.page, o.printedLabel)}${o.textSource === 'ocr' ? ` · <span class="tag info">OCR${o.ocrConfidence != null ? ' ' + Math.round(o.ocrConfidence) + ' %' : ''}</span>` : ''}${o.models.length ? '' : ' · <span class="warn-t">documento sin modelo asignado</span>'}</small></span>
      <button class="btn sm" data-act="openPage" data-rev="${o.revisionId}" data-page="${o.page}" data-title="${esc(o.title)}">${ic('ext')}Abrir en pág. ${o.page}</button></div>`;
  const groups = c.value || [];
  const models = D.models.filter(m => D.documents.some(d => d.models.includes(m.id)));
  return head + `
  <label class="field" style="height:44px">${ic('search')}<input id="cq" placeholder="Código como lo leíste (168-03 · CID 168 FMI 3 · E360) o una palabra" value="${esc(S.codeQ)}"></label>
  <div class="chips" style="margin:10px 0 14px">
    <button class="fchip" data-act="codeModel" data-k="" aria-pressed="${!S.codeModel}">Todos los documentos</button>
    ${models.map(m => `<button class="fchip" data-act="codeModel" data-k="${m.id}" aria-pressed="${S.codeModel === m.id}">${modelLabel(m.id)}</button>`).join('')}
  </div>
  <div class="sec-h"><span class="muted" style="font-size:13px">${c.error ? 'Error' : !c.value ? 'Buscando…' : `${groups.length} código${groups.length === 1 ? '' : 's'}${opts.q ? ' coinciden' : ' en tus documentos'}`}</span></div>
  ${c.error ? `<div class="card">${empty('alert', 'No se pudo buscar', esc(c.error))}</div>`
    : groups.length ? groups.map(g => `<div class="card codeg"><div class="card-h"><span class="code">${esc(g.codes.join(' · '))}</span><span class="tag">${esc(g.protocol || '')}</span><span class="sp"></span><span class="faint" style="font-size:12px">${g.occurrences.length} aparición${g.occurrences.length === 1 ? '' : 'es'}</span></div>
        <div class="list">${g.occurrences.map(occ).join('')}</div></div>`).join('')
    : c.value ? `<div class="card">${empty('search', 'Ningún documento menciona ese código', 'Si lo leíste en la máquina, regístralo en el caso: quedará marcado “sin evidencia documental” hasta que importes el manual que lo incluya.')}</div>` : ''}
  <p class="faint" style="font-size:12px;margin-top:12px">${ic('info')} Solo se muestran revisiones vigentes. Verifica siempre el código y su significado en el original, en la página indicada.</p>`;
};
AFTER.codigos = () => { const q = $('#cq'); let t; q && q.addEventListener('input', e => { clearTimeout(t); t = setTimeout(() => { S.codeQ = e.target.value; rerenderKeepFocus('cq'); }, 160); }); };

/* ═════════════ Diagramas ═════════════ */
VIEWS.diagramas = () => {
  const list = D.documents.filter(d => ['esquema_electrico', 'esquema_hidraulico'].includes(d.doc_kind));
  return `
  <div class="ph"><div><h1>Diagramas</h1><p>Esquemas eléctricos e hidráulicos de tu biblioteca. El visor integrado con zoom y trazado de circuitos llega en la fase 07; por ahora se abren en tu visor de PDF.</p></div><span class="sp"></span>${pend('Visor integrado · fase 07')}</div>
  <div class="card">${list.length ? list.map(resultRow).join('') : empty('schematic', 'Sin esquemas en la biblioteca', 'Clasifica un documento como “Esquema eléctrico” o “Esquema hidráulico” para verlo aquí.', `<button class="btn" data-go="biblioteca">${ic('library')}Ir a la biblioteca</button>`)}</div>`;
};

/* ═════════════ Asistente IA (fase 05) ═════════════ */
const AI_MODE = () => ['manual', 'api'].includes(D.settings.aiMode) ? D.settings.aiMode : 'none';
const aiStatusC = () => cached('aiStatus', 'st', () => call('aiStatus'), () => render());
/** Marca [F1] como chip y conserva los saltos de línea de la respuesta. */
const aiAnswerHtml = t => esc(t).replace(/\[F(\d+)\]/g, '<span class="tag acc" style="padding:1px 6px">F$1</span>');
function aiFragRows(frags, sessionId) {
  if (!frags.length) return `<div class="noev">${ic('info')}<span><b>Sin fragmentos de los manuales.</b> Ninguna página indexada responde a esta pregunta${sessionId ? ' para el modelo del caso' : ''}. La IA debe indicar que falta evidencia y no dar valores.</span></div>`;
  return `<div class="card list" style="margin-top:10px">${frags.map(f => {
    const k = regHit({ revisionId: f.revisionId, page: f.page, title: f.title, printedLabel: f.printedLabel, documentId: f.documentId, snippet: f.text });
    const ocr = f.textSource === 'ocr' ? ` · OCR${f.ocrConfidence != null ? ' ' + Math.round(f.ocrConfidence) + ' %' : ''}` : '';
    return `<div class="li" style="cursor:default"><span class="ic">${ic('doc')}</span><span class="tx"><b>[F${f.n}] ${esc(f.title)}</b><small>${f.revisionLabel ? 'Rev. ' + esc(f.revisionLabel) + ' · ' : ''}${pageLabel(f.page, f.printedLabel)}${ocr}</small></span>
      <span class="chips"><button class="btn sm ghost" data-act="openPage" data-h="${k}">${ic('ext')}Abrir</button>${sessionId ? `<button class="btn sm ghost" data-act="citeHit" data-h="${k}" data-s="${sessionId}">${ic('plus')}Citar en el caso</button>` : ''}</span></div>`;
  }).join('')}</div>`;
}
function aiForm(mode) {
  return `<div class="card pad" style="margin-top:14px"><div class="form">
    <label>Caso<select class="inp" id="aiSess"><option value="">Sin caso (consulta general)</option>${D.sessions.map(s => `<option value="${s.id}" ${s.id === S.aiSession ? 'selected' : ''}>${esc(s.title)} · ${esc(s.machine_alias)}</option>`).join('')}</select></label>
    <div class="checks">
      <label class="check"><input type="checkbox" id="cx1" checked> Modelo de la máquina</label>
      <label class="check"><input type="checkbox" id="cx2" checked> Notas y códigos del caso</label>
      <label class="check"><input type="checkbox" id="cx3"> Mediciones registradas</label>
      <label class="check"><input type="checkbox" id="cx4" checked> Fragmentos de mis manuales (máx. 3, con página)</label>
    </div>
    <label>Tu pregunta<textarea class="inp" id="aiq" placeholder="Ej. ¿Qué revisarías primero si el monitor no enciende pero el motor arranca?">${esc(S.aiQuestion || '')}</textarea></label>
    <div><button class="btn primary" data-act="aiPrepare" data-k="${mode}">${ic('send')}${mode === 'api' ? 'Preparar envío' : 'Preparar consulta'}</button></div>
  </div></div>`;
}
VIEWS.asistente = () => {
  const mode = AI_MODE();
  const modes = [['none', 'Desactivado'], ['manual', 'Manual'], ['api', 'API o local']];
  if (!S.aiSession || !D.sessions.some(s => s.id === S.aiSession)) S.aiSession = (D.sessions.find(s => s.status === 'abierto') || D.sessions[0] || {}).id || '';
  const pv = S.aiPreview && S.aiPreview.target === (mode === 'api' ? 'api' : 'manual') ? S.aiPreview : null;
  let body;
  if (mode === 'none') {
    body = `<div class="banner"><span class="ic">${ic('info')}</span><div><b>El asistente está desactivado</b><p>HeavyDiag funciona completo sin IA. Puedes preparar consultas para pegarlas tú mismo en ChatGPT (manual) o conectar una IA: en línea por API (Claude, ChatGPT u otra) o una IA local en tu computadora, sin internet.</p>
      <div class="chips" style="margin-top:12px"><button class="btn primary sm" data-act="aiMode" data-k="api">Conectar una IA</button><button class="btn sm" data-act="aiMode" data-k="manual">Usar modo manual</button></div></div></div>`;
  } else if (mode === 'manual') {
    body = `<div class="banner"><span class="ic">${ic('copy')}</span><div><b>Modo manual</b><p>Nada se envía automáticamente. Copias la consulta, la pegas en ChatGPT y traes la respuesta, que queda marcada como “no verificada”.</p></div></div>
      ${aiForm('manual')}
      ${pv ? `<div class="manual card pad" style="margin-top:14px"><div class="sec-h" style="margin:0"><h3>Consulta preparada — esto es todo lo que saldrá de la app</h3><span class="sp"></span><button class="btn sm" data-act="copyDraft">${ic('copy')}Copiar</button></div>
        ${aiFragRows(pv.fragments, pv.sessionId)}
        <pre>${esc(pv.text)}</pre><label class="form"><span class="faint" style="font-size:12.5px">Pega aquí la respuesta de ChatGPT</span><textarea class="inp" id="paste" placeholder="Respuesta…"></textarea></label>
        <div><button class="btn primary sm" data-act="savePaste">${ic('check')}Guardar en el caso</button></div></div>` : ''}`;
  } else {
    const c = aiStatusC();
    const st = c.value;
    const head = !st ? `<div class="card pad">${c.error ? esc(c.error) : 'Leyendo la configuración…'}</div>` : `
      <div class="card"><div class="set-row"><span class="ic" style="background:${st.endpoint && st.endpoint.local ? '#14B8A6' : '#A855F7'}">${ic(st.endpoint && st.endpoint.local ? 'cpu' : 'sparkle')}</span>
        <span class="tx"><b>${esc(st.providers[st.provider].label)} · ${esc(st.model || 'sin modelo')}</b><small>${st.endpoint ? `${esc(st.endpoint.host)} · ${st.endpoint.local ? 'en esta computadora o tu red: funciona sin internet' : 'por internet'}` : esc(st.endpointError || '')}${st.providers[st.provider].needsKey ? ` · ${st.keys[st.provider] ? 'clave guardada en el Administrador de credenciales' : 'falta la clave'}` : ''}</small></span>
        ${st.ready ? `<span class="tag ok">${ic('checkc')}Lista</span>` : `<button class="btn sm primary" data-go="configuracion">Configurar</button>`}</div></div>
      ${st.ready ? '' : `<div class="banner warn" style="margin-top:14px"><span class="ic">${ic('alert')}</span><div><b>Falta configurar la conexión</b><p>${!st.secretStore.available && st.providers[st.provider].needsKey ? 'Guardar claves requiere la app de escritorio en Windows.' : `En Configuración elige el proveedor${st.providers[st.provider].needsKey ? ' y guarda su clave' : ', el servidor'} y el modelo.`} Mientras tanto el modo manual sigue disponible.</p></div></div>`}`;
    const r = S.aiResult;
    const ck = r && r.checks;
    body = `${head}
      ${aiForm('api')}
      ${pv ? `<div class="manual card pad" style="margin-top:14px">
        <div class="sec-h" style="margin:0"><h3>Vista previa — esto es exactamente lo que se enviará</h3></div>
        <p class="muted" style="margin:0">A <b>${esc(pv.providerLabel)}</b> · modelo <b>${esc(pv.model)}</b> · ${esc(pv.endpoint.host)} ${pv.endpoint.local ? '<span class="tag ok">Sin internet</span>' : '<span class="tag warn">Por internet</span>'}. Nada sale hasta que pulses Enviar.</p>
        ${aiFragRows(pv.fragments, pv.sessionId)}
        <pre style="max-height:320px">${esc(pv.text)}</pre>
        <div class="chips"><button class="btn primary" data-act="aiSend" ${S.aiBusy ? 'disabled' : ''}>${ic('send')}${S.aiBusy ? 'Enviando…' : 'Enviar'}</button><button class="btn ghost" data-act="aiDiscard" ${S.aiBusy ? 'disabled' : ''}>Cancelar</button></div></div>` : ''}
      ${r ? `<div class="card pad" style="margin-top:14px">
        <div class="sec-h" style="margin:0"><h3>Respuesta</h3><span class="tag warn">${ic('alert')}No verificada</span><span class="sp"></span><span class="faint" style="font-size:12px">${esc(r.provider)} · ${esc(r.model)}</span></div>
        <div style="white-space:pre-wrap;line-height:1.55;margin-top:10px">${aiAnswerHtml(r.answer)}</div>
        ${ck.noFragments ? `<div class="noev">${ic('info')}<span><b>Sin evidencia documental.</b> La consulta no llevó fragmentos de tus manuales: nada de esta respuesta está respaldado por un documento.</span></div>` : ''}
        ${ck.unsupportedValues.length ? `<div class="noev">${ic('alert')}<span><b>Valores sin fuente:</b> ${ck.unsupportedValues.map(esc).join(', ')}. No aparecen en los fragmentos enviados: no los uses sin comprobarlos en el manual aplicable.</span></div>` : ''}
        ${ck.unknownCitations.length ? `<div class="noev">${ic('alert')}<span><b>Citas inexistentes:</b> ${ck.unknownCitations.map(n => 'F' + n).join(', ')}. La IA citó fragmentos que no se enviaron.</span></div>` : ''}
        ${r.truncated ? `<div class="noev">${ic('info')}<span>La respuesta se cortó por su longitud.</span></div>` : ''}
        ${r.fragments.length ? `<h3 style="margin:14px 0 0;font-size:13px">Fuentes ${ck.cited.length ? `citadas: ${ck.cited.map(n => 'F' + n).join(', ')}` : '(la respuesta no citó ninguna)'}</h3>${aiFragRows(r.fragments.filter(f => ck.cited.includes(f.n)).length ? r.fragments.filter(f => ck.cited.includes(f.n)) : r.fragments, r.sessionId)}` : ''}
        ${r.sessionId ? `<p class="faint" style="font-size:12.5px;margin:10px 0 0">Guardada en el caso como nota del asistente, no verificada. <button class="btn sm ghost" data-act="openSession" data-id="${r.sessionId}">Ir al caso</button></p>` : ''}
      </div>` : ''}`;
  }
  return `
  <div class="ph"><div><h1>Asistente IA</h1><p>Consulta con el contexto de tu caso y tus manuales. Tú decides qué sale de esta computadora.</p></div><span class="sp"></span>
    <div class="seg">${modes.map(([k, t]) => `<button data-act="aiMode" data-k="${k}" aria-pressed="${mode === k}">${t}</button>`).join('')}</div></div>
  <div style="max-width:820px">${body}
    <div class="card" style="margin-top:14px">
      <div class="set-row"><span class="ic" style="background:#64748B">${ic('cpu')}</span><span class="tx"><b>IA integrada en HeavyDiag</b><small>Modelo dentro del programa, sin instalar nada aparte. Hoy puedes usar una IA local con Ollama o LM Studio en modo “API o local”.</small></span>${pend('Fase 08')}</div>
    </div></div>`;
};
AFTER.asistente = () => {
  const q = $('#aiq'); if (q) q.addEventListener('input', e => { S.aiQuestion = e.target.value; });
  const s = $('#aiSess'); if (s) s.addEventListener('change', e => { S.aiSession = e.target.value; });
};

/* ═════════════ Historial ═════════════ */
VIEWS.historial = () => {
  const f = S.histFilter;
  const list = D.sessions.filter(s => f === 'todos' || s.status === f);
  return `
  <div class="ph"><div><h1>Historial</h1><p>Todos los casos de diagnóstico. Retoma uno donde lo dejaste.</p></div><span class="sp"></span>
    <div class="acts"><button class="btn primary" data-act="newDiag">${ic('plus')}Nuevo diagnóstico</button></div></div>
  <div class="chips" style="margin-bottom:14px">${[['todos', 'Todos'], ['abierto', 'Abiertos'], ['no_resuelto', 'No resueltos'], ['verificado', 'Verificados'], ['cerrado', 'Cerrados']].map(([k, t]) =>
    `<button class="fchip" data-act="hist" data-k="${k}" aria-pressed="${f === k}">${t} · ${k === 'todos' ? D.sessions.length : D.sessions.filter(s => s.status === k).length}</button>`).join('')}</div>
  <div class="card">${list.length ? `<table class="stack"><thead><tr><th>Caso</th><th>Máquina</th><th>Modo</th><th>Estado</th><th>Técnico</th><th>Actualizado</th></tr></thead><tbody>
    ${list.map(s => `<tr class="click" data-act="openSession" data-id="${s.id}"><td><b>${esc(s.title)}</b></td><td>${esc(s.machine_alias)} <span class="faint">· ${modelLabel(s.model_id)}</span></td><td>${MODE_L[s.mode]}</td><td>${tag(s.status)}</td><td>${esc(s.technician || '—')}</td><td class="nowrap faint">${fmtWhen(s.updated_at)}</td></tr>`).join('')}
  </tbody></table>` : empty('history', D.sessions.length ? 'Sin casos en este filtro' : 'Aún no hay casos', D.sessions.length ? 'Cambia el filtro.' : 'Los diagnósticos que inicies aparecerán aquí.')}</div>`;
};

/* ═════════════ Informes ═════════════ */
function reportHtml(s, standalone) {
  const m = machine(s.machine_id) || {};
  const done = s.status === 'verificado';
  const steps = s.measurements.map(x => { const st = s.steps.find(z => z.id === x.step_id) || {}; return `<tr><td>${esc(st.title || x.quantity)}</td><td>${fmtNum(x.value)} ${esc(x.unit)}</td><td><span class="st ok">Realizada</span></td></tr>`; }).join('');
  const body = `
    <div class="ph2"><div><div style="display:flex;align-items:center;gap:8px;font-weight:700">${logo.replace('class="logo"', 'width="20" height="20"')}HeavyDiag AI</div><h1 style="margin-top:12px">${esc(s.title)}</h1><span style="color:#7a838d">Informe de diagnóstico · ${fmtWhen(s.updated_at)}</span></div>
      <span class="st ${done ? 'ok' : 'pd'}" style="font-size:12px;padding:3px 10px">${done ? 'Verificado por técnico' : STATUS[s.status][1]}</span></div>
    <div class="kv"><div><small>Máquina</small><b>${esc(m.alias || s.machine_alias)}</b></div><div><small>Modelo</small><b>${modelLabel(s.model_id)}</b></div><div><small>PIN / serie</small><b>${esc(m.pin || '—')}</b></div>
      <div><small>Horómetro</small><b>${m.hour_meter != null ? fmtNum(m.hour_meter) + ' h' : '—'}</b></div><div><small>Modo</small><b>${MODE_L[s.mode]}</b></div><div><small>Técnico</small><b>${esc(s.technician || '—')}</b></div></div>
    <h4>Observaciones</h4>
    ${s.notes.length ? `<ul style="margin:0;padding-left:18px">${s.notes.map(n => `<li>${n.author === 'externo' ? '<i>[Respuesta externa no verificada]</i> ' : ''}${esc(n.body)}</li>`).join('')}</ul>` : '<p style="margin:0;color:#7a838d">Sin observaciones.</p>'}
    <h4>Códigos leídos</h4>
    ${s.codes.length ? `<ul style="margin:0;padding-left:18px">${s.codes.map(c => `<li>${esc(c.code_text)}${c.fault_code_id ? ` — aparece en ${esc(c.documented_title)}${c.documented_revision_label ? ' Rev. ' + esc(c.documented_revision_label) : ''}, pág. ${esc(c.documented_label || c.documented_page)}${c.documented_description ? `: «${esc(c.documented_description)}»` : ''}` : ' (sin evidencia documental)'}</li>`).join('')}</ul>` : '<p style="margin:0;color:#7a838d">Ninguno.</p>'}
    <h4>Fuentes citadas</h4>
    ${s.evidence.length ? `<ul style="margin:0;padding-left:18px">${s.evidence.map(e => `<li>${esc(e.title)}${e.revision_label ? ' Rev. ' + esc(e.revision_label) : ''}, pág. ${esc(e.printed_label || e.page_index)}${e.quote ? ` — «${esc(e.quote)}»` : ''}</li>`).join('')}</ul>` : '<p style="margin:0;color:#7a838d">Ninguna.</p>'}
    <h4>Pruebas y mediciones</h4>
    ${steps ? `<table><thead><tr><th>Prueba</th><th>Resultado</th><th>Estado</th></tr></thead><tbody>${steps}</tbody></table>
      <p style="margin:6px 0 0;color:#7a838d;font-size:11.5px">Ningún valor esperado se muestra porque no hay evidencia documental indexada para esta serie.</p>` : '<p style="margin:0;color:#7a838d">Sin mediciones registradas.</p>'}
    <h4>Conclusión</h4>
    <p style="margin:0">${s.conclusion ? esc(s.conclusion) : 'Sin conclusión. Ninguna hipótesis constituye un diagnóstico confirmado.'}</p>
    ${s.verified_by ? `<p style="margin:4px 0 0;color:#7a838d">Verificado por ${esc(s.verified_by)} · ${fmtWhen(s.verified_at)}</p>` : ''}
    <div class="foot">Generado con HeavyDiag AI v${esc(D.version)} · Las especificaciones deben verificarse contra el manual aplicable a la serie de la máquina.</div>`;
  if (!standalone) return body;
  const css = [...document.styleSheets].flatMap(sh => { try { return [...sh.cssRules].map(r => r.cssText).filter(t => t.startsWith('.paper')); } catch { return []; } }).join('\n');
  return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>${esc(s.title)}</title><style>
    body{margin:0;font:13px/1.55 "Segoe UI",system-ui,sans-serif;color:#1d232a;background:#fff}*{box-sizing:border-box}
    table{width:100%;border-collapse:collapse}th{text-align:left;font-weight:600;padding:8px 10px;border-bottom:1px solid #e3e5e8}td{padding:8px 10px;border-bottom:1px solid #eceef0}
    ${css} .paper{box-shadow:none;max-width:none;padding:0;border-radius:0}</style></head><body><article class="paper">${body}</article></body></html>`;
}
VIEWS.informes = () => {
  const s = S.reportDetail;
  if (!s) return `<div class="ph"><div><h1>Informes</h1><p>Informe de cada caso: lo realizado, lo pendiente y la conclusión.</p></div></div>
    <div class="card">${empty('report', 'Aún no hay casos', 'Cuando registres un diagnóstico podrás generar su informe en PDF.')}</div>`;
  return `
  <div class="ph"><div><h1>Informes</h1><p>Informe de cada caso: lo realizado, lo pendiente y la conclusión.</p></div><span class="sp"></span>
    <div class="acts"><button class="btn" data-act="copyReport">${ic('copy')}Copiar texto</button>${hd.runtime === 'escritorio' ? `<button class="btn primary" data-act="exportPdf">${ic('backup')}Exportar PDF</button>` : ''}</div></div>
  <div class="split" style="grid-template-columns:260px minmax(0,1fr)">
    <aside class="pane card list">${D.sessions.map(x => `<button class="li" data-act="pickReport" data-id="${x.id}" style="${x.id === s.id ? 'background:var(--accent-soft)' : ''}"><span class="tx"><b>${esc(x.title)}</b><small>${esc(x.machine_alias)} · ${fmtWhen(x.updated_at)}</small></span></button>`).join('')}</aside>
    <article class="paper" id="paper-report">${reportHtml(s)}</article>
  </div>`;
};

/* ═════════════ Configuración ═════════════ */
/** Grupo “Inteligencia artificial”: modo, proveedor, modelo, servidor y clave (la clave nunca se muestra ni se lee de vuelta). */
function aiSettings(st, row) {
  const c = aiStatusC(); const a = c.value;
  const mode = AI_MODE();
  const modeSel = row('Modo del asistente', 'Desactivado, manual (copiar y pegar con ChatGPT) o conectado: por API en línea o con una IA local sin internet', '#A855F7', 'sparkle',
    `<select class="inp" style="width:170px" id="aiSel">${[['none', 'Desactivado'], ['manual', 'Manual'], ['api', 'API o local']].map(([k, t]) => `<option value="${k}" ${mode === k ? 'selected' : ''}>${t}</option>`).join('')}</select>`);
  if (!a) return modeSel + row('Conexión', c.error ? esc(c.error) : 'Leyendo…', '#64748B', 'info', '');
  const p = a.providers[a.provider];
  const keyRow = a.provider === 'compatible' && !a.keys.compatible
    ? row('Clave de API', 'Opcional: los servidores locales (Ollama, LM Studio) no la piden. Para una IA en línea, pega aquí su clave.', '#F59E0B', 'key', keyInput())
    : row('Clave de API', a.keys[a.provider] ? `Guardada en el ${esc(a.secretStore.kind)}. HeavyDiag no la muestra ni la guarda en su base.`
        : a.secretStore.available ? `Se guarda en el ${esc(a.secretStore.kind)}, nunca en la base de datos.${p.keyUrl ? ` <a href="${esc(p.keyUrl)}" target="_blank" rel="noopener">Obtener una clave</a>` : ''}` : 'Guardar claves requiere la app de escritorio en Windows.',
      '#F59E0B', 'key', a.keys[a.provider] ? `<button class="btn sm ghost" data-act="aiDeleteKey" data-k="${a.provider}">${ic('trash')}Borrar</button>` : a.secretStore.available ? keyInput() : '');
  function keyInput() { return `<div class="inline-input"><input class="inp" id="aiKey" type="password" autocomplete="off" spellcheck="false" placeholder="Pega la clave"><button class="btn sm" data-act="aiSaveKey" data-k="${a.provider}">Guardar</button></div>`; }
  return modeSel
    + row('Proveedor', 'Claude y ChatGPT por su API oficial, o cualquier servidor compatible con la API de OpenAI: IA local (Ollama, LM Studio) u otras IA en línea', '#6366F1', 'cpu',
      `<select class="inp" style="width:230px" id="aiProv">${Object.entries(a.providers).map(([k, v]) => `<option value="${k}" ${a.provider === k ? 'selected' : ''}>${esc(v.label)}</option>`).join('')}</select>`)
    + row('Modelo', p.defaultModel ? `Nombre exacto del modelo. Predeterminado: ${esc(p.defaultModel)}` : 'Nombre exacto del modelo en tu servidor (ej. el que muestra “ollama list”)', '#6366F1', 'sparkle',
      `<div class="inline-input"><input class="inp" id="aiModel" maxlength="120" spellcheck="false" placeholder="${esc(p.defaultModel || 'modelo')}" value="${esc(a.model)}"><button class="btn sm" data-act="aiSaveModel">Guardar</button></div>`)
    + (a.provider === 'compatible' ? row('Servidor', `Ollama: http://127.0.0.1:11434/v1 · LM Studio: http://127.0.0.1:1234/v1 · otra IA en línea: su dirección https://…/v1${a.endpoint ? ` · ${a.endpoint.local ? 'sin internet' : 'por internet'}` : ''}`, '#14B8A6', 'wifi',
      `<div class="inline-input"><input class="inp" id="aiUrl" spellcheck="false" value="${esc(a.baseUrl)}"><button class="btn sm" data-act="aiSaveUrl">Guardar</button></div>`) : '')
    + keyRow
    + row('Vista previa antes de enviar', 'Siempre: ves exactamente qué texto saldrá y nada se envía hasta que pulses Enviar', '#F59E0B', 'shield', '<span class="tag ok">Obligatoria</span>');
}
VIEWS.configuracion = () => {
  const st = D.settings;
  const sw = (k, label, sub, color, icon) => `<div class="set-row"><span class="ic" style="background:${color}">${ic(icon)}</span><span class="tx"><b>${label}</b><small>${sub}</small></span>
    <button class="sw" role="switch" aria-checked="${!!st[k]}" data-act="toggle" data-k="${k}" aria-label="${label}"></button></div>`;
  const row = (label, sub, color, icon, right) => `<div class="set-row"><span class="ic" style="background:${color}">${ic(icon)}</span><span class="tx"><b>${label}</b><small>${sub}</small></span>${right}</div>`;
  const desk = hd.runtime === 'escritorio';
  return `
  <div style="max-width:780px;margin:0 auto">
  <div class="ph"><div><h1>Configuración</h1><p>Técnico, biblioteca, base de datos, respaldos e inteligencia artificial.</p></div></div>
  <div class="set-g"><h3>Técnico</h3><div class="card">
    ${row('Nombre del técnico', 'Se registra en mediciones, verificaciones e informes', '#0EA5E9', 'user', `<div class="inline-input"><input class="inp" id="techName" maxlength="60" placeholder="Tu nombre" value="${esc(st.technician || '')}"><button class="btn sm" data-act="saveTech">Guardar</button></div>`)}
  </div></div>
  <div class="set-g"><h3>Biblioteca y datos</h3><div class="card">
    ${row('Carpeta de la biblioteca', `<span class="path">${esc(D.paths.libraryPath)}</span>`, '#3B82F6', 'folder', `<div class="chips">${desk ? `<button class="btn sm ghost" data-act="openDir" data-k="library">Abrir</button><button class="btn sm" data-act="chooseLibrary">Cambiar…</button>` : ''}</div>`)}
    ${row('Base de datos', `<span class="path">${esc(D.paths.dbFile)}</span>${fmtSize(D.dbSize)} · esquema v${D.schemaVersion}`, '#6366F1', 'db', `<button class="btn sm" data-act="integrity">Comprobar</button>`)}
    ${row('Índice de búsqueda', 'Reconstruye el índice de texto y los códigos a partir del texto ya leído (no vuelve a leer los archivos)', '#0EA5E9', 'search', `<button class="btn sm" data-act="rebuildIndex">Reconstruir</button>`)}
    ${sw('ocr', 'OCR para escaneos', 'Reconocer texto en imágenes y PDF escaneados (español + inglés, sin conexión). Si lo desactivas, esas páginas quedan como “sin texto”.', '#14B8A6', 'doc')}
  </div></div>
  <div class="set-g"><h3>Respaldo</h3><div class="card">
    ${sw('backupAuto', 'Respaldo automático diario', 'Al abrir la app, si el último tiene más de 24 h', '#22A06B', 'backup')}
    ${row('Carpeta de respaldos', `<span class="path">${esc(D.paths.backupDir)}</span>`, '#22A06B', 'folder', desk ? `<div class="chips"><button class="btn sm ghost" data-act="openDir" data-k="backup">Abrir</button><button class="btn sm" data-act="chooseBackupDir">Cambiar…</button></div>` : '')}
    ${row('Último respaldo', D.lastBackup ? `${fmtWhen(D.lastBackup.created_at)} · ${fmtSize(D.lastBackup.size_bytes)} · ${D.lastBackup.files_count} originales verificados` : 'Ninguno todavía', '#22A06B', 'checkc', `<button class="btn sm primary" data-act="backupNow">Respaldar ahora</button>`)}
    ${row('Restaurar', 'Verifica cada archivo antes de restaurar y guarda una copia de la base actual', '#64748B', 'history', desk ? `<button class="btn sm" data-act="restore">Elegir respaldo…</button>` : pend('Solo en escritorio'))}
  </div></div>
  <div class="set-g"><h3>Inteligencia artificial</h3><div class="card">
    ${aiSettings(st, row)}
  </div></div>
  <div class="set-g"><h3>Apariencia</h3><div class="card">
    ${row('Tema', 'Oscuro industrial o claro', '#334155', st.theme === 'light' ? 'sun' : 'moon', `<div class="seg"><button data-act="theme" data-k="dark" aria-pressed="${st.theme !== 'light'}">Oscuro</button><button data-act="theme" data-k="light" aria-pressed="${st.theme === 'light'}">Claro</button></div>`)}
  </div></div>
  <div class="set-g"><h3>Acerca de</h3><div class="card">
    ${row('HeavyDiag AI', `Versión ${esc(D.version)} · Fase 05 · ${desk ? 'Windows x64' : 'modo navegador (desarrollo)'}`, '#F2BD2B', 'info', '')}
    ${row('Carpeta de datos', `<span class="path">${esc(D.paths.dataDir)}</span>`, '#64748B', 'folder', desk ? `<button class="btn sm ghost" data-act="openDir" data-k="data">Abrir</button>` : '')}
  </div></div>
  </div>`;
};
AFTER.configuracion = () => {
  $('#aiSel').addEventListener('change', e => { S.aiPreview = null; S.aiResult = null; setSetting('aiMode', e.target.value, 'Modo del asistente actualizado'); });
  const pv = $('#aiProv'); if (pv) pv.addEventListener('change', e => ACT.aiProvider(e.target.value));
  $('#techName').addEventListener('keydown', e => { if (e.key === 'Enter') ACT.saveTech(); });
};
async function setSetting(k, v, msg) { await run(() => call('setSetting', k, v), msg); await refresh(); }

/* ═════════════ Búsqueda universal ═════════════ */
let palSel = 0, palItems = [];
function paletteItems(q) {
  q = q.trim().toLowerCase();
  const m = t => !q || String(t).toLowerCase().includes(q);
  const out = [];
  ALLNAV.filter(([, t]) => m(t)).forEach(([k, t, i]) => out.push({ g: 'Ir a', icon: i, t, s: 'Módulo', run: () => go(k) }));
  D.machines.filter(x => m(`${x.alias} ${x.model_name} ${x.pin || ''} ${x.site || ''}`)).forEach(x => out.push({ g: 'Máquinas', icon: 'excavator', t: x.alias, s: `${modelLabel(x.model_id)}${x.pin ? ' · ' + x.pin : ''}`, run: () => { S.modelSel = x.model_id; S.modelOpenMobile = true; S.modelTab = 'maquinas'; go('maquinaria'); } }));
  D.models.filter(x => q && m(`${x.manufacturer} ${x.name}`)).forEach(x => out.push({ g: 'Modelos', icon: 'excavator', t: modelLabel(x.id), s: x.equipment_type, run: () => { S.modelSel = x.id; S.modelOpenMobile = true; S.modelTab = 'resumen'; go('maquinaria'); } }));
  D.documents.filter(d => q && m(`${d.title} ${d.original_name} ${d.kind_label}`)).slice(0, 6).forEach(d => out.push({ g: 'Documentos', icon: 'doc', t: d.title, s: `${d.kind_label} · ${d.original_name}`, run: () => { S.libQuery = d.title; S.libNode = 'todo'; go('biblioteca'); } }));
  D.sessions.filter(s => m(`${s.title} ${s.machine_alias}`)).slice(0, 6).forEach(s => out.push({ g: 'Casos', icon: 'pulse', t: s.title, s: `${s.machine_alias} · ${STATUS[s.status][1]}`, run: () => openSession(s.id) }));
  if (q && !out.length) out.push({ g: 'Sin resultados', icon: 'info', t: `Nada coincide con “${q}”`, s: 'Prueba con una máquina, un documento o un caso', run: () => {} });
  return out;
}
const hlp = (t, q) => { const s = esc(t); q = q.trim(); if (!q) return s; const i = String(t).toLowerCase().indexOf(q.toLowerCase()); return i < 0 ? s : esc(t.slice(0, i)) + '<mark>' + esc(t.slice(i, i + q.length)) + '</mark>' + esc(t.slice(i + q.length)); };
let palExtra = [], palSeq = 0;
function paletteContent(q) {
  const my = ++palSeq;
  call('searchContent', q, { limit: 5 }).then(r => {
    if (my !== palSeq || $('#palette').hidden || $('#palIn').value.trim() !== q) return;
    const G = 'En el texto de los manuales';
    palExtra = r.results.map(h => ({ g: G, icon: h.match === 'codigo' ? 'barcode' : 'doc', t: `${h.title} · pág. ${h.printedLabel || h.page}`, s: plainSnip(h.snippet).slice(0, 140), run: () => openHit(h) }));
    if (r.total > r.results.length) palExtra.push({ g: G, icon: 'search', t: `Ver las ${r.total}${r.truncated ? '+' : ''} páginas en la Biblioteca`, s: q, run: () => { S.libQuery = q; S.libNode = 'todo'; go('biblioteca'); } });
    drawPalette();
  }).catch(() => {});
}
function drawPalette() {
  const q = $('#palIn').value;
  palItems = paletteItems(q);
  if (palExtra.length) palItems = palItems.filter(it => it.g !== 'Sin resultados').concat(palExtra); palSel = Math.max(0, Math.min(palSel, palItems.length - 1));
  let g = '';
  $('#palRes').innerHTML = palItems.map((it, i) => (it.g !== g ? `<div class="pg">${esc(g = it.g)}</div>` : '') +
    `<button class="po" data-i="${i}" aria-selected="${i === palSel}"><span class="ic">${ic(it.icon)}</span><span class="tx"><b>${hlp(it.t, q)}</b><small>${esc(it.s)}</small></span></button>`).join('');
  const sel = $('#palRes [aria-selected=true]'); sel && sel.scrollIntoView({ block: 'nearest' });
}
function openPalette(q = '') {
  closeSheet(true);
  $('#scrim').hidden = false; $('#palette').hidden = false;
  requestAnimationFrame(() => { $('#scrim').classList.add('on'); $('#palette').classList.add('on'); });
  const inp = $('#palIn'); inp.value = q; palSel = 0; palExtra = []; drawPalette(); if (q.trim().length >= 3) paletteContent(q.trim()); setTimeout(() => inp.focus(), 30);
}
function closePalette() {
  const p = $('#palette'); if (p.hidden) return;
  p.classList.remove('on'); $('#scrim').classList.remove('on');
  setTimeout(() => { p.hidden = true; if ($('#sheet').hidden) $('#scrim').hidden = true; }, 220);
}

/* ═════════════ Hojas (modal en escritorio, deslizable en celular) ═════════════ */
let sheetStop = null, sheetSubmit = null;
function openSheet(title, body, foot = '', onSubmit = null) {
  closePalette();
  sheetSubmit = onSubmit;
  const sh = $('#sheet');
  sh.innerHTML = `<div class="grab" id="grab"></div><div class="sh" id="sheetHead"><h2>${title}</h2><button class="btn sm icon ghost" data-act="closeSheet" aria-label="Cerrar">${ic('x')}</button></div><form class="sb" id="sheetForm" novalidate>${body}<div id="sheetErr"></div><button type="submit" hidden></button></form>${foot ? `<div class="sf">${foot}</div>` : ''}`;
  sh.hidden = false; $('#scrim').hidden = false;
  $('#sheetForm').addEventListener('submit', e => { e.preventDefault(); submitSheet(); });
  if (isMobile() && !reduce) {
    const h = sh.offsetHeight; sh.style.transform = `translateY(${h}px)`; sh.classList.add('on');
    requestAnimationFrame(() => $('#scrim').classList.add('on'));
    sheetStop && sheetStop();
    sheetStop = spring(h, 0, 0, y => sh.style.transform = `translateY(${y}px)`, null, { response: .38 });
    bindSheetDrag(sh);
  } else {
    sh.style.transform = '';
    requestAnimationFrame(() => { sh.classList.add('on'); $('#scrim').classList.add('on'); });
  }
  setTimeout(() => { const f = sh.querySelector('input:not([type=checkbox]),select,textarea'); f && f.focus(); }, 60);
}
async function submitSheet() {
  if (!sheetSubmit) return;
  const btn = $('#sheet [data-act=submitSheet]'); if (btn) btn.disabled = true;
  try { await sheetSubmit(new FormData($('#sheetForm'))); }
  catch (e) { $('#sheetErr').innerHTML = `<div class="ferr" style="margin-top:12px">${ic('alert')}<span>${esc(e.message)}</span></div>`; }
  finally { if (btn) btn.disabled = false; }
}
function closeSheet(instant, v0 = 0) {
  const sh = $('#sheet'); if (sh.hidden) return;
  sheetSubmit = null;
  $('#scrim').classList.remove('on');
  const done = () => { sh.hidden = true; sh.classList.remove('on'); sh.style.transform = ''; if ($('#palette').hidden) $('#scrim').hidden = true; };
  if (instant) return done();
  if (isMobile() && !reduce) {
    const cur = new DOMMatrix(getComputedStyle(sh).transform).m42;
    sheetStop && sheetStop();
    sheetStop = spring(cur, sh.offsetHeight + 20, v0, y => sh.style.transform = `translateY(${y}px)`, done, { response: .3 });
  } else { sh.classList.remove('on'); setTimeout(done, 220); }
}
function bindSheetDrag(sh) {
  let st = null;
  const down = e => { if (e.target.closest('button')) return; e.currentTarget.setPointerCapture(e.pointerId); sheetStop && sheetStop();
    st = { y0: e.clientY, base: new DOMMatrix(getComputedStyle(sh).transform).m42, hist: [[e.clientY, e.timeStamp]] }; };
  const move = e => { if (!st) return; let y = st.base + e.clientY - st.y0;
    if (y < 0) y = -(Math.abs(y) * sh.offsetHeight * .55) / (sh.offsetHeight + .55 * Math.abs(y));
    sh.style.transform = `translateY(${y}px)`; st.hist.push([e.clientY, e.timeStamp]); if (st.hist.length > 5) st.hist.shift(); };
  const up = () => { if (!st) return; const h = st.hist, a = h[0], b = h[h.length - 1];
    const v = b[1] > a[1] ? (b[0] - a[0]) / (b[1] - a[1]) * 1000 : 0;
    const cur = new DOMMatrix(getComputedStyle(sh).transform).m42; st = null;
    if (cur + project(v) > sh.offsetHeight * .45) closeSheet(false, v);
    else sheetStop = spring(cur, 0, v, y => sh.style.transform = `translateY(${y}px)`, null, { response: .35, damping: .85 }); };
  [$('#grab'), $('#sheetHead')].forEach(z => { z.addEventListener('pointerdown', down); z.addEventListener('pointermove', move); z.addEventListener('pointerup', up); z.addEventListener('pointercancel', up); });
}
const sheetFoot = (label, icon = 'check') => `<button class="btn" data-act="closeSheet">Cancelar</button><button class="btn primary" data-act="submitSheet">${ic(icon)}${label}</button>`;

/* ═════════════ Formularios ═════════════ */
function machineForm(id, presetModel) {
  const x = id ? machine(id) : null;
  const mid = x ? x.model_id : (presetModel || S.modelSel || (D.models[0] || {}).id);
  const variants = mo => (model(mo) || { variants: [] }).variants;
  openSheet(x ? 'Editar máquina' : 'Agregar máquina', `
    <div class="form">
      <label>Modelo<select class="inp" name="modelId" id="fModel">${D.models.map(m => `<option value="${m.id}" ${m.id === mid ? 'selected' : ''}>${modelLabel(m.id)} · ${esc(m.equipment_type)}</option>`).join('')}</select></label>
      <label>Variante <span class="hint">opcional</span><select class="inp" name="variantId" id="fVariant"><option value="">Sin especificar</option>${variants(mid).map(v => `<option value="${v.id}" ${x && x.variant_id === v.id ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}</select></label>
      <label>Nombre o número interno<input class="inp" name="alias" maxlength="80" required placeholder="Ej. Excavadora 12" value="${esc(x ? x.alias : '')}"></label>
      <div class="row2">
        <label>PIN / número de serie <span class="hint">tal como aparece en la placa</span><input class="inp" name="pin" maxlength="40" value="${esc(x ? x.pin || '' : '')}" style="font-family:var(--mono)"></label>
        <label>Horómetro (h)<input class="inp" name="hourMeter" inputmode="decimal" value="${x && x.hour_meter != null ? esc(x.hour_meter) : ''}"></label>
      </div>
      <label>Ubicación<input class="inp" name="site" maxlength="80" placeholder="Obra, taller…" value="${esc(x ? x.site || '' : '')}"></label>
      <label>Notas <span class="hint">opcional</span><textarea class="inp" name="notes" maxlength="500" style="min-height:64px">${esc(x ? x.notes || '' : '')}</textarea></label>
    </div>`, sheetFoot(x ? 'Guardar cambios' : 'Agregar máquina'), async fd => {
    const data = Object.fromEntries(fd); if (x) data.id = x.id;
    const newId = await call('saveMachine', data);
    closeSheet(); toast(x ? 'Máquina actualizada' : 'Máquina agregada');
    if (!x && !D.machines.length) await call('setSetting', 'activeMachine', newId);
    await refresh();
  });
  $('#fModel').addEventListener('change', e => { $('#fVariant').innerHTML = '<option value="">Sin especificar</option>' + variants(e.target.value).map(v => `<option value="${v.id}">${esc(v.name)}</option>`).join(''); });
}
function modelForm() {
  openSheet('Agregar modelo', `
    <div class="form">
      <label>Fabricante<select class="inp" name="manufacturerId" id="fMfr">${D.manufacturers.map(f => `<option value="${f.id}">${esc(f.name)}</option>`).join('')}<option value="">Otro…</option></select></label>
      <label id="fMfrNew" hidden>Nombre del fabricante<input class="inp" name="manufacturerName" maxlength="80"></label>
      <label>Modelo<input class="inp" name="name" maxlength="60" required placeholder="Ej. 336D"></label>
      <label>Tipo de equipo<select class="inp" name="type">${['Excavadora hidráulica', 'Cargador frontal', 'Tractor de cadenas', 'Motoniveladora', 'Retroexcavadora', 'Camión articulado', 'Otro'].map(t => `<option>${t}</option>`).join('')}</select></label>
      <div class="noev">${ic('info')}<span>Las variantes y rangos de serie se agregan después, y los rangos solo con una fuente documental.</span></div>
    </div>`, sheetFoot('Agregar modelo'), async fd => {
    const id = await call('addModel', Object.fromEntries(fd));
    closeSheet(); toast('Modelo agregado'); S.modelSel = id; await refresh();
  });
  $('#fMfr').addEventListener('change', e => { $('#fMfrNew').hidden = !!e.target.value; });
}
function classifyForm(id) {
  const d = doc(id);
  const cand = d.candidates.find(c => c.field === 'modelo');
  const kindCand = d.candidates.find(c => c.field === 'tipo');
  const selModels = d.models.length ? d.models : cand ? cand.value.split(',') : [];
  const kind = d.doc_kind !== 'sin_clasificar' ? d.doc_kind : kindCand ? kindCand.value : 'sin_clasificar';
  openSheet('Clasificar documento', `
    <p class="muted mono" style="margin-top:0;font-size:12px">${esc(d.original_name)}</p>
    <div class="form">
      <label>Título<input class="inp" name="title" maxlength="160" value="${esc(d.title)}"></label>
      <label>Tipo de documento<select class="inp" name="kind">${Object.entries(D.kinds).map(([k, t]) => `<option value="${k}" ${k === kind ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>
      <label>Modelos a los que aplica <span class="hint">marca varios si es multimodelo; ninguno si no se sabe</span>
        <div class="checks">${D.models.map(m => `<label class="check"><input type="checkbox" name="models" value="${m.id}" ${selModels.includes(m.id) ? 'checked' : ''}> ${modelLabel(m.id)}</label>`).join('')}</div></label>
      <div class="row2">
        <label>Idioma<select class="inp" name="language"><option value="">Desconocido</option>${[['es', 'Español'], ['en', 'Inglés'], ['pt', 'Portugués']].map(([k, t]) => `<option value="${k}" ${d.language === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
        <label>Revisión <span class="hint">como la indica el documento</span><input class="inp" name="revisionLabel" maxlength="20" value="${esc(d.revision_label || '')}"></label>
      </div>
      <label>Número de publicación <span class="hint">opcional</span><input class="inp" name="publicationNo" maxlength="40" value="${esc(d.publication_no || '')}"></label>
      <label>Evidencia<select class="inp" name="evidence"><option value="texto_portada">Texto de la portada o primera página</option><option value="tabla_aplicabilidad">Tabla de aplicabilidad del documento</option><option value="criterio_tecnico">Criterio del técnico</option></select></label>
      <div class="noev">${ic('info')}<span>El archivo original no se modifica. Se guarda la corrección, quién la hizo y cuándo.</span></div>
    </div>`, sheetFoot('Guardar clasificación'), async fd => {
    await call('classifyDocument', id, { title: fd.get('title'), kind: fd.get('kind'), language: fd.get('language'), revisionLabel: fd.get('revisionLabel'),
      publicationNo: fd.get('publicationNo'), evidence: fd.get('evidence'), modelIds: fd.getAll('models') });
    closeSheet(); toast('Clasificación guardada'); await refresh();
  });
}
async function docInfo(id) {
  const d = doc(id);
  if (!d) return;
  const [revs, hist, pages, cands] = await Promise.all([call('documentRevisions', id), call('documentHistory', id), call('documentPages', id), call('documentCandidates', id)]);
  const revRow = r => `<div class="li"><span class="ic ${r.is_current ? 'ok' : ''}">${ic(r.is_current ? 'checkc' : 'history')}</span>
    <span class="tx"><b>${r.revision_label ? 'Rev. ' + esc(r.revision_label) : 'Revisión sin número'}${r.is_current ? ' · vigente' : ''}</b>
    <small class="mono">${esc(r.original_name)} · ${fmtSize(r.size_bytes)} · ${fmtWhen(r.imported_at)}</small></span>${r.is_current ? '<span class="tag ok">Vigente</span>' : '<span class="tag">Historial</span>'}</div>`;
  const CST = { pendiente: ['warn', 'Por confirmar'], aceptado: ['info', 'Aplicado automáticamente'], rechazado: ['', 'Rechazado'], corregido: ['', 'Corregido por el técnico'] };
  const candRow = c => `<div class="li"><span class="tx"><b>${FIELD_L[c.field] || c.field}: ${candValue(c)}</b>
    <small>${strengthTag(c.strength)} <span class="tag ${CST[c.status][0]}">${CST[c.status][1]}</span> · ${METHOD_L[c.method] || c.method}${c.evidence_text && c.method !== 'nombre_archivo' ? ' · ' + quote(c.evidence_page, c.evidence_text, 220) : c.method === 'nombre_archivo' ? ' · ' + esc(c.evidence_text || '') : ''}</small></span></div>`;
  const pageRow = p => `<button type="button" class="li" data-act="pageText" data-doc="${d.id}" data-rev="${p.revision_id}" data-page="${p.page_index}">
    <span class="ic ${p.text_source === 'ocr' ? 'info' : p.text_source === 'ninguno' ? 'warn' : ''}">${ic(p.text_source === 'ninguno' ? 'alert' : 'doc')}</span>
    <span class="tx"><b>Página ${p.page_index}${p.printed_label && p.printed_label !== String(p.page_index) ? ` <span class="faint">(impresa: ${esc(p.printed_label)})</span>` : ''}</b>
    <small>${SOURCE_L[p.text_source]}${p.ocr_confidence != null ? ` · confianza ${p.ocr_confidence} %` : ''} · ${p.chars} caracteres${p.preview ? ' · ' + esc(p.preview.replace(/\s+/g, ' ').slice(0, 90)) + '…' : ''}</small></span>${ic('chev')}</button>`;
  openSheet(esc(d.title), `
    <div style="display:flex;gap:14px;align-items:center;margin-bottom:14px">${docIcon(d)}<div class="chips">${tag(d.classification)}${modelTags(d)}${textStatus(d)}</div></div>
    <dl class="kvl">
      <dt>Tipo</dt><dd>${esc(d.kind_label)}</dd>
      ${d.publication_no ? `<dt>Publicación</dt><dd class="mono">${esc(d.publication_no)}</dd>` : ''}
      <dt>Archivo original</dt><dd class="mono" style="font-size:12px">${esc(d.original_name)}</dd>
      <dt>Tamaño</dt><dd>${fmtSize(d.size_bytes)}${d.page_count ? ` · ${d.page_count} páginas` : ''}</dd>
      <dt>SHA-256</dt><dd class="mono" style="font-size:11.5px">${esc(d.sha256)}</dd>
      <dt>Importado</dt><dd>${fmtWhen(d.imported_at)}</dd>
      ${d.processed_at ? `<dt>Texto leído</dt><dd>${fmtWhen(d.processed_at)}${d.chunk_count ? ` · ${d.chunk_count} fragmentos indexados` : ''}</dd>` : ''}
      ${d.process_error ? `<dt>Error de lectura</dt><dd>${esc(d.process_error)}</dd>` : ''}
    </dl>
    ${d.applicability.some(a => a.quote) ? `<div class="lbl-s" style="margin-top:18px">Evidencia de aplicabilidad</div>
      ${d.applicability.filter(a => a.quote).map(a => `<p class="snip" style="margin:0 0 6px"><b>${modelLabel(a.model_id)}</b> · ${a.status === 'validado' ? 'confirmado' : 'por confirmar'} · ${quote(a.page, a.quote, 300)}</p>`).join('')}` : ''}
    <div class="lbl-s" style="margin-top:18px">Revisiones (${revs.length})</div>
    <div class="card list">${revs.slice().reverse().map(revRow).join('')}</div>
    <div class="lbl-s" style="margin-top:18px">Clasificación automática</div>
    ${cands.length ? `<div class="card list">${cands.map(candRow).join('')}</div>` : '<p class="faint" style="font-size:12.5px">Sin datos detectados todavía.</p>'}
    <p class="faint" style="font-size:12px;margin:8px 2px 0">Nada de esto es definitivo hasta que lo confirmes. Las series detectadas nunca se registran solas como rango de serie.</p>
    <div class="lbl-s" style="margin-top:18px">Texto por página (revisión vigente)</div>
    ${pages.length ? `<div class="card list pages">${pages.map(pageRow).join('')}</div>` : `<p class="faint" style="font-size:12.5px">${busy(d) ? 'Leyendo el documento…' : 'No hay texto extraído.'}</p>`}
    <div class="lbl-s" style="margin-top:18px">Historial de cambios</div>
    ${hist.length ? hist.map(h => `<p style="margin:0 0 6px;font-size:12.5px"><b>${fmtWhen(h.at)}</b> · ${esc(h.actor)} · ${esc((ACTIVITY[h.action] || [, , () => h.action])[2]({ ...h, after: h.after_json ? JSON.parse(h.after_json) : null }))}</p>`).join('') : '<p class="faint">Sin cambios.</p>'}`,
    `${busy(d) ? `<button class="btn" data-act="cancelProc" data-id="${d.id}">${ic('x')}Cancelar lectura</button>` : `<button class="btn" data-act="reprocess" data-id="${d.id}">${ic('refresh')}Reprocesar</button>`}
     <button class="btn" data-act="openDoc" data-id="${d.id}">${ic('ext')}Abrir original</button><button class="btn primary" data-act="closeSheet">Listo</button>`);
}
/** Texto extraído de una página, tal cual: sirve para comprobar qué leyó la app (y el OCR) antes de confiar en él. */
async function pageViewer(docId, revId, page) {
  const d = doc(docId);
  let p;
  try { p = await call('documentPageText', revId, page); } catch (e) { return toast(e.message, 'warn'); }
  const total = d ? d.page_count || page : page;
  openSheet(`Página ${p.page_index}${p.printed_label && p.printed_label !== String(p.page_index) ? ` (impresa: ${esc(p.printed_label)})` : ''}`, `
    <p class="muted" style="margin-top:0;font-size:12.5px">${esc(d ? d.title : '')} · ${SOURCE_L[p.text_source]}${p.ocr_confidence != null ? ` · confianza del OCR ${p.ocr_confidence} %` : ''}</p>
    ${p.text_source === 'ocr' ? `<div class="noev">${ic('info')}<span>Texto reconocido por OCR: puede tener errores. Compáralo con el original antes de usar un valor.</span></div>` : ''}
    <pre class="ptext">${p.text ? esc(p.text) : '<span class="faint">Esta página no tiene texto legible.</span>'}</pre>`,
    `<button class="btn" data-act="docInfo" data-id="${docId}">${ic('chevl')}Volver</button>
     <button class="btn" data-act="openPage" data-rev="${revId}" data-page="${page}" data-title="${esc(d ? d.title : '')}">${ic('ext')}Abrir el original aquí</button>
     ${page > 1 ? `<button class="btn" data-act="pageText" data-doc="${docId}" data-rev="${revId}" data-page="${page - 1}">Anterior</button>` : ''}
     ${page < total ? `<button class="btn" data-act="pageText" data-doc="${docId}" data-rev="${revId}" data-page="${page + 1}">Siguiente</button>` : ''}
     <button class="btn primary" data-act="closeSheet">Listo</button>`);
}

/* ═════════════ Acciones ═════════════ */
async function openSession(id) { closeSheet(true); S.session = id; S.diagTab = 'steps'; S.safetyOk = false; await go('diagnostico'); }
const ACT = {
  palette: () => openPalette(),
  closeSheet: () => closeSheet(),
  submitSheet: () => submitSheet(),
  collapse: () => { S.collapsed = !S.collapsed; local.set('collapsed', S.collapsed); shell(); },
  more: () => openSheet('Más', `<div class="card list">${ALLNAV.filter(([k]) => !TABS.some(t => t[0] === k)).map(([k, t, i]) =>
    `<button type="button" class="li" data-go="${k}"><span class="ic">${ic(i)}</span><span class="tx"><b>${t}</b></span>${ic('chev')}</button>`).join('')}</div>`),
  pickMachine: () => openSheet('Máquina activa', `<p class="muted" style="margin-top:0">Se conserva al cambiar de módulo y se propone en los diagnósticos nuevos.</p><div class="card list">${D.machines.map(x => `
      <button type="button" class="li" data-act="setMachine" data-id="${x.id}"><span class="tx"><b>${esc(x.alias)}</b><small>${modelLabel(x.model_id)}${x.pin ? ' · ' + esc(x.pin) : ''}${x.site ? ' · ' + esc(x.site) : ''}</small></span>${x.id === D.settings.activeMachine ? ic('check') : ''}</button>`).join('')}</div>`,
    `<button class="btn" data-act="machineForm">${ic('plus')}Agregar máquina</button>`),
  setMachine: async b => { await call('setSetting', 'activeMachine', b.dataset.id); closeSheet(); await refresh(); toast('Máquina activa: ' + machine(b.dataset.id).alias); },
  machineForm: b => { closeSheet(true); if (!D.models.length) return toast('Primero agrega un modelo', 'warn'); machineForm(b.dataset.id, b.dataset.model); },
  modelForm: () => modelForm(),
  variantForm: b => openSheet('Agregar variante', `<div class="form"><label>Nombre de la variante<input class="inp" name="name" maxlength="60" placeholder="Ej. L (tren de rodaje largo)"></label>
      <div class="noev">${ic('info')}<span>El rango de serie queda “sin verificar” hasta asociarlo a un documento.</span></div></div>`, sheetFoot('Agregar'),
    async fd => { await call('addVariant', b.dataset.id, fd.get('name')); closeSheet(); toast('Variante agregada'); await refresh(); }),
  techForm: () => openSheet('Tu nombre', `<div class="form"><label>Nombre del técnico<input class="inp" name="t" maxlength="60" value="${esc(D.settings.technician || '')}"></label></div>`, sheetFoot('Guardar'),
    async fd => { await call('setSetting', 'technician', fd.get('t')); closeSheet(); toast('Nombre guardado'); await refresh(); }),
  saveTech: () => setSetting('technician', $('#techName').value, 'Nombre guardado'),
  newDiag: () => {
    if (!D.machines.length) return openSheet('Primero, una máquina', `<p class="muted" style="margin-top:0">Cada diagnóstico se guarda en el historial de una máquina.</p>`, `<button class="btn primary" data-act="machineForm">${ic('plus')}Agregar máquina</button>`);
    openSheet('Nuevo diagnóstico', `
      <div class="form">
        <label>Máquina<select class="inp" name="machineId">${D.machines.map(x => `<option value="${x.id}" ${x.id === D.settings.activeMachine ? 'selected' : ''}>${esc(x.alias)} · ${modelLabel(x.model_id)}</option>`).join('')}</select></label>
        <label>¿Cómo empiezas?<select class="inp" name="mode"><option value="sintoma">Por un síntoma</option><option value="codigo">Por un código</option><option value="combinado">Síntoma y código</option></select></label>
        <label>Describe lo que pasa<textarea class="inp" name="description" maxlength="2000" required placeholder="Ej. El monitor no enciende al girar la llave; el motor arranca normal."></textarea></label>
        <label>Título <span class="hint">opcional; si lo dejas vacío se toma de la descripción</span><input class="inp" name="title" maxlength="90"></label>
      </div>`, sheetFoot('Comenzar', 'pulse'), async fd => {
      const id = await call('createSession', Object.fromEntries(fd));
      closeSheet(); D = await call('snapshot'); toast('Caso creado'); await openSession(id);
    });
  },
  openSession: b => openSession(b.dataset.id),
  openModel: b => { S.modelSel = b.dataset.id; S.modelOpenMobile = true; S.modelTab = 'resumen'; go('maquinaria'); },
  selModel: b => { S.modelSel = b.dataset.id; S.modelOpenMobile = true; S.modelTab = 'resumen'; render(); },
  backModels: () => { S.modelOpenMobile = false; render(); },
  modelTab: b => { S.modelTab = b.dataset.k; render(); },
  mMfr: b => { S.mMfr = b.dataset.k; render(); },
  libNode: b => { S.libNode = b.dataset.node; if (S.view !== 'biblioteca') { S.libQuery = ''; go('biblioteca'); } else render(); },
  openDoc: async b => {
    if (hd.runtime !== 'escritorio') return toast('Abrir el original funciona en la app de escritorio', 'warn');
    await run(() => hd.openDocument(b.dataset.id));
  },
  classify: b => classifyForm(b.dataset.id),
  docInfo: b => docInfo(b.dataset.id),
  openPage: b => openHit(b.dataset.h ? HITS.get(+b.dataset.h) : { revisionId: b.dataset.rev, page: Number(b.dataset.page), title: b.dataset.title }),
  hitText: b => { const h = HITS.get(+b.dataset.h); if (h) pageViewer(h.documentId, h.revisionId, h.page); },
  citeHit: async b => {
    const h = HITS.get(+b.dataset.h); if (!h) return;
    if (b.dataset.s) { await run(() => call('citeInSession', b.dataset.s, h.revisionId, h.page, plainSnip(h.snippet)), 'Página citada en el caso'); b.disabled = true; b.innerHTML = `${ic('check')}Citada`; D = await call('snapshot'); if (S.view === 'diagnostico' && S.session === b.dataset.s) { await loadDetail(); if ($('#sheet').hidden) render(); } return; }
    openSheet('Citar en un caso', `<p class="muted" style="margin-top:0">${esc(h.title)} · ${pageLabel(h.page, h.printedLabel)}</p><p class="snip" style="margin:0 0 12px">${markSnip(h.snippet)}</p><div class="card list">${openSessions().map(x => `<button type="button" class="li" data-act="citeHit" data-h="${b.dataset.h}" data-s="${x.id}"><span class="ic">${ic('pulse')}</span><span class="tx"><b>${esc(x.title)}</b><small>${esc(x.machine_alias)} · ${modelLabel(x.model_id)}</small></span>${ic('plus')}</button>`).join('')}</div>`);
  },
  uncite: async b => { await run(() => call('uncite', S.session, b.dataset.id), 'Cita quitada'); await refresh(); },
  evidenceSearch: () => evidenceSheet(),
  codeModel: b => { S.codeModel = b.dataset.k; render(); },
  rebuildIndex: async () => { const r = await run(() => call('rebuildIndex')); if (r) toast(`Índice reconstruido: ${plural(r.chunks, 'fragmento', 'fragmentos')} de texto y ${plural(r.codes, 'código', 'códigos')}`); await refresh(); },
  acceptCand: async b => { await run(() => call('acceptCandidate', b.dataset.id), 'Modelo confirmado'); await refresh(); },
  reprocess: async b => { await run(() => call('reprocessDocument', b.dataset.id), 'Se volverá a leer el documento'); closeSheet(true); await refresh(); },
  cancelProc: async b => { await run(() => call('cancelProcessing', b.dataset.id), 'Cancelando la lectura…'); },
  pageText: b => pageViewer(b.dataset.doc, b.dataset.rev, Number(b.dataset.page)),
  pickFiles: async () => { const p = await run(() => hd.pickFiles()); if (p && p.length) startImport(p.map(path => ({ path })), 'archivos'); },
  pickFolder: async () => {
    const p = await run(() => hd.pickFolderFiles());
    if (p && p.length) startImport(p.map(path => ({ path })), 'carpeta');
    else if (p) toast('La carpeta no tiene archivos compatibles', 'warn');
  },
  cancelImports: async () => { for (const j of new Set(D.imports.filter(i => !i.outcome).map(i => i.job_id))) await call('cancelImport', j); toast('Cancelando…', 'warn'); },
  retry: async b => { await run(() => call('retryImport', b.dataset.id)); await refresh(); },
  clearQueue: async () => { await call('clearImports'); await refresh(); },
  diagTab: b => { S.diagTab = b.dataset.k; render(); },
  composeKind: b => { S.composeKind = b.dataset.k; render(); setTimeout(() => $('#note') && $('#note').focus(), 30); },
  sendNote: async () => {
    const n = $('#note'); const v = n.value.trim(); if (!v) return n.focus();
    if (S.composeKind === 'codigo') { const r = await run(() => call('addCode', S.session, v)); toast(r.documented ? 'Código registrado' : 'Código registrado · sin evidencia documental', r.documented ? 'ok' : 'warn'); }
    else await run(() => call('addNote', S.session, v), 'Nota agregada');
    await refresh(); setTimeout(() => { $('#main').scrollTop = 1e6; const t = $('.dcol.c'); if (t) t.scrollTop = 1e6; $('#note') && $('#note').focus(); }, 30);
  },
  saveMeasure: async () => {
    const val = $('#mval').value.trim();
    if (!val) { $('#mval').focus(); return toast('Escribe el valor medido', 'warn'); }
    await run(() => call('addMeasurement', S.session, { label: $('#mlabel').value, value: val, unit: $('#munit').value, safetyConfirmed: S.safetyOk }), 'Medición registrada');
    S.safetyOk = false; await refresh();
  },
  statusForm: () => openSheet('Cerrar caso', `
    <div class="form">
      <label>Resultado<select class="inp" name="status"><option value="verificado">Causa confirmada en campo (verificado)</option><option value="no_resuelto">No se encontró la causa (no resuelto)</option><option value="cerrado">Cerrar sin conclusión</option></select></label>
      <label>Conclusión <span class="hint">obligatoria para verificar</span><textarea class="inp" name="conclusion" maxlength="2000" placeholder="Qué se encontró y qué se hizo"></textarea></label>
      ${D.settings.technician ? '' : `<div class="noev">${ic('info')}<span>Escribe tu nombre en Configuración para que quede como quien verificó.</span></div>`}
    </div>`, sheetFoot('Guardar'), async fd => { await call('setSessionStatus', S.session, fd.get('status'), fd.get('conclusion')); closeSheet(); toast('Caso actualizado'); await refresh(); }),
  reopen: async () => { await run(() => call('setSessionStatus', S.session, 'abierto', ''), 'Caso reabierto'); await refresh(); },
  toReport: () => { S.report = S.session; go('informes'); },
  pickReport: async b => { S.report = b.dataset.id; await loadReport(); render(); },
  copyReport: async () => { try { await navigator.clipboard.writeText($('#paper-report').innerText); toast('Texto del informe copiado'); } catch { toast('No se pudo copiar', 'warn'); } },
  exportPdf: async () => {
    const s = S.reportDetail; const name = `Informe ${s.title}`.replace(/[\\/:*?"<>|]+/g, ' ').slice(0, 80);
    const p = await run(() => hd.exportPdf(reportHtml(s, true), name, s.id)); if (p) { toast('Informe guardado'); await refresh(); }
  },
  aiMode: async b => { S.aiPreview = null; S.aiResult = null; await setSetting('aiMode', b.dataset.k, { none: 'Asistente desactivado', manual: 'Modo manual activado', api: 'Modo API o local activado' }[b.dataset.k]); },
  aiPrepare: async b => {
    const q = $('#aiq').value.trim(); if (!q) { $('#aiq').focus(); return toast('Escribe tu pregunta', 'warn'); }
    S.aiSession = $('#aiSess').value; S.aiQuestion = q; S.aiResult = null;
    if (S.aiPreview && S.aiPreview.target === 'api') call('aiDiscard', S.aiPreview.id).catch(() => {});
    S.aiPreview = await run(() => call('aiPrepare', { question: q, sessionId: S.aiSession || null, target: b.dataset.k,
      include: { model: $('#cx1').checked, notes: $('#cx2').checked, measurements: $('#cx3').checked }, fragments: $('#cx4').checked }));
    render();
  },
  aiSend: async () => {
    const pv = S.aiPreview; if (!pv || S.aiBusy) return;
    S.aiBusy = true; render();
    try {
      S.aiResult = await run(() => call('aiSend', pv.id, { confirmed: true, hash: pv.hash }));
      S.aiPreview = null; S.aiQuestion = '';
      D = await call('snapshot');
    } catch { S.aiPreview = null; } finally { S.aiBusy = false; render(); }
  },
  aiDiscard: async () => { if (S.aiPreview) await run(() => call('aiDiscard', S.aiPreview.id), 'Envío cancelado: no salió nada'); S.aiPreview = null; render(); },
  copyDraft: async () => { try { await navigator.clipboard.writeText(S.aiPreview.text); toast('Consulta copiada. Pégala en ChatGPT.'); } catch { toast('No se pudo copiar: selecciona el texto', 'warn'); } },
  savePaste: async () => {
    const t = $('#paste').value.trim(); if (!t) return toast('Pega primero la respuesta', 'warn');
    await run(() => call('saveExternalAnswer', S.aiPreview.sessionId || null, S.aiPreview.text, t), S.aiPreview.sessionId ? 'Respuesta guardada en el caso como “no verificada”' : 'Respuesta registrada');
    S.aiPreview = null; S.aiQuestion = ''; await refresh();
  },
  aiProvider: async v => { await run(() => call('aiConfigure', { provider: v }), 'Proveedor cambiado'); await refresh(); },
  aiSaveModel: async () => { await run(() => call('aiConfigure', { model: $('#aiModel').value }), 'Modelo guardado'); await refresh(); },
  aiSaveUrl: async () => { await run(() => call('aiConfigure', { baseUrl: $('#aiUrl').value }), 'Servidor guardado'); await refresh(); },
  aiSaveKey: async b => {
    const i = $('#aiKey'); const v = i.value.trim(); if (!v) { i.focus(); return toast('Pega la clave', 'warn'); }
    b.disabled = true;
    try { await run(() => call('aiSetKey', b.dataset.k, v), 'Clave guardada en el Administrador de credenciales de Windows'); i.value = ''; await refresh(); } finally { b.disabled = false; }
  },
  aiDeleteKey: async b => { await run(() => call('aiDeleteKey', b.dataset.k), 'Clave borrada'); await refresh(); },
  hist: b => { S.histFilter = b.dataset.k; render(); },
  toggle: async b => { const k = b.dataset.k; b.setAttribute('aria-checked', !D.settings[k]); await setSetting(k, !D.settings[k]); },
  theme: async b => { hd.setTheme(b.dataset.k); await setSetting('theme', b.dataset.k); },
  integrity: async () => { const r = await run(() => call('integrityCheck')); toast(r.ok ? 'Base de datos íntegra' : `Problemas: ${r.integrity}, ${r.foreignKeyProblems} referencias rotas`, r.ok ? 'ok' : 'warn'); },
  backupNow: async b => { if (b) b.disabled = true; try { const r = await run(() => call('backupNow')); toast(`Respaldo creado: ${r.files} originales verificados`); await refresh(); } finally { if (b) b.disabled = false; } },
  chooseLibrary: async () => { const d = await run(() => hd.chooseDir('Carpeta de la biblioteca')); if (d) { await run(() => call('setLibraryPath', d), 'Carpeta de biblioteca cambiada'); await refresh(); } },
  chooseBackupDir: async () => { const d = await run(() => hd.chooseDir('Carpeta de respaldos')); if (d) { await run(() => call('setBackupDir', d), 'Carpeta de respaldos cambiada'); await refresh(); } },
  openDir: b => run(() => hd.openDir({ library: D.paths.libraryPath, backup: D.paths.backupDir, data: D.paths.dataDir }[b.dataset.k])),
  restore: async () => {
    const dir = await run(() => hd.chooseDir('Elige la carpeta del respaldo (HeavyDiag-respaldo-…)')); if (!dir) return;
    toast('Verificando el respaldo…', 'warn');
    const v = await run(() => call('verifyBackup', dir));
    if (!v.ok) return openSheet('Respaldo no válido', `<div class="ferr">${ic('alert')}<span>${v.problems.map(esc).join('<br>')}</span></div>`, `<button class="btn primary" data-act="closeSheet">Entendido</button>`);
    const c = v.manifest.counts;
    openSheet('Restaurar respaldo', `<p class="muted" style="margin-top:0">Respaldo del ${fmtWhen(v.manifest.createdAt)} · verificado (${v.manifest.files.length} originales con huella correcta).</p>
      <dl class="kvl"><dt>Máquinas</dt><dd>${c.machines}</dd><dt>Documentos</dt><dd>${c.documents}</dd><dt>Casos</dt><dd>${c.diagnostic_sessions}</dd><dt>Mediciones</dt><dd>${c.measurements}</dd></dl>
      <div class="safety" style="margin-top:14px">${ic('alert')}<div>La base actual se reemplaza por la del respaldo. Antes se guarda una copia de la base actual en la carpeta de datos. Los originales de la biblioteca no se borran.</div></div>`,
      sheetFoot('Restaurar', 'history'), async () => { const r = await call('restoreBackup', dir); closeSheet(); toast('Respaldo restaurado'); S.session = null; await refresh(); });
  }
};

/* ═════════════ Eventos globales ═════════════ */
document.addEventListener('click', e => {
  const po = e.target.closest('.po');
  if (po) { const it = palItems[+po.dataset.i]; closePalette(); it && it.run(); return; }
  const g = e.target.closest('[data-go]');
  if (g) { e.preventDefault(); closeSheet(true); closePalette(); go(g.dataset.go); return; }
  const a = e.target.closest('[data-act]');
  if (a) { e.preventDefault(); const f = ACT[a.dataset.act]; if (f) Promise.resolve(f(a)).catch(err => console.warn(err)); }
});
$('#scrim').addEventListener('click', () => { closePalette(); closeSheet(); });
document.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); $('#palette').hidden ? openPalette() : closePalette(); return; }
  if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { e.preventDefault(); openPalette(); return; }
  if (e.key === 'Escape') { closePalette(); closeSheet(); return; }
  if (!$('#palette').hidden) {
    if (e.key === 'ArrowDown') { e.preventDefault(); palSel = Math.min(palItems.length - 1, palSel + 1); drawPalette(); }
    if (e.key === 'ArrowUp') { e.preventDefault(); palSel = Math.max(0, palSel - 1); drawPalette(); }
    if (e.key === 'Enter') { e.preventDefault(); const it = palItems[palSel]; closePalette(); it && it.run(); }
  }
});
// Arrastrar archivos sobre cualquier parte de la ventana abre Importar
document.addEventListener('dragover', e => { if (S.view !== 'importar' && [...(e.dataTransfer?.types || [])].includes('Files')) { e.preventDefault(); go('importar'); } });
document.addEventListener('drop', e => { if (!e.target.closest('#drop')) e.preventDefault(); });
let palTimer;
$('#palIn').addEventListener('input', () => { palSel = 0; palExtra = []; palSeq++; drawPalette(); clearTimeout(palTimer); const q = $('#palIn').value.trim(); if (q.length >= 3) palTimer = setTimeout(() => paletteContent(q), 140); });
addEventListener('online', () => D && shell()); addEventListener('offline', () => D && shell());
addEventListener('hashchange', () => { const v = location.hash.slice(1); if (v && v !== S.view && TITLES[v]) go(v); });
let lastMobile = null;
new ResizeObserver(() => { if (!D) return; const m = isMobile(); if (m !== lastMobile) { lastMobile = m; render(); } }).observe($('#app'));

(async () => {
  try {
    $('#brand').innerHTML = logo + '<span>HeavyDiag AI</span>';
    D = await call('snapshot');
    hd.setTheme(D.settings.theme || 'dark');
    const start = location.hash.slice(1);
    await go(TITLES[start] ? start : 'inicio');
    $('#loading').remove();
  } catch (e) {
    $('#loading').textContent = 'No se pudo abrir la base de datos: ' + e.message;
  }
})();
}
