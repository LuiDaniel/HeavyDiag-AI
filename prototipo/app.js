/* HeavyDiag AI — prototipo de interfaz v0.1.1
   Vanilla JS, sin dependencias. Cada vista es una función que devuelve HTML.
   Los eventos se manejan por delegación con data-go (navegar) y data-act (acción). */
{
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
const D = window.DB;
const model = id => D.models.find(m => m.id === id);
const machine = id => D.machines.find(m => m.id === id);
const doc = id => D.documents.find(d => d.id === id);
const session = id => D.sessions.find(s => s.id === id);
const store = {
  get(k, d) { try { const v = localStorage.getItem('hd.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('hd.' + k, JSON.stringify(v)); } catch {} }
};
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ───────── Estado ───────── */
const S = {
  view: 'inicio',
  machine: store.get('machine', 'm1'),
  device: store.get('device', 'desktop'),
  theme: store.get('theme', 'dark'),
  collapsed: store.get('collapsed', false),
  aiMode: store.get('aiMode', 'none'),
  modelSel: 'cat-329e', modelTab: 'resumen', modelOpenMobile: false,
  mFilter: 'todos', mQuery: '',
  libNode: 'todo', libQuery: '',
  dtcQuery: '', dtcModule: '',
  histFilter: 'todos',
  session: 's1', diagTab: 'steps', safetyOk: false, measures: [],
  diagram: { zoom: 1, rot: 0, x: 0, y: 0, page: 2, find: '' },
  queue: [], hashes: new Map(D.documents.map(d => [d.hash, d.title])),
  report: 's3',
  chat: [], manualDraft: '',
  settings: store.get('settings', { consent: true, backupAuto: true, logs: true, ocr: true })
};
const online = () => navigator.onLine;

/* ───────── Navegación ───────── */
const NAV = [
  { g: null, items: [['inicio','Inicio','home'], ['maquinaria','Maquinaria','excavator'], ['diagnostico','Diagnóstico','pulse', () => D.sessions.filter(s => s.status === 'abierto').length]] },
  { g: 'Conocimiento', items: [['biblioteca','Biblioteca','library', () => D.documents.filter(d => d.status === 'revision' || d.status === 'desconocido').length], ['codigos','Códigos DTC','barcode'], ['diagramas','Diagramas','schematic'], ['importar','Importar','upload']] },
  { g: 'Asistencia', items: [['asistente','Asistente IA','sparkle']] },
  { g: 'Registro', items: [['historial','Historial','history'], ['informes','Informes','report']] }
];
const ALLNAV = [...NAV.flatMap(g => g.items), ['configuracion','Configuración','gear']];
const TITLES = Object.fromEntries(ALLNAV.map(([k, t]) => [k, t]));
const TABS = [['inicio','Inicio','home'], ['maquinaria','Máquinas','excavator'], ['diagnostico','Diagnóstico','pulse'], ['biblioteca','Biblioteca','library'], ['mas','Más','grid']];

function go(view, opts = {}) {
  if (!TITLES[view]) view = 'inicio';
  S.view = view;
  Object.assign(S, opts);
  if (location.hash.slice(1) !== view) { try { history.replaceState(null, '', '#' + view); } catch {} }
  render();
  $('#main').scrollTop = 0;
}

/* ───────── Utilidades de UI ───────── */
const STATUS = {
  validado: ['ok', 'Validado', 'checkc'], provisional: ['warn', 'Provisional', 'info'],
  revision: ['info', 'Revisión pendiente', 'alert'], desconocido: ['', 'Sin clasificar', 'tag'],
  abierto: ['acc', 'Abierto', 'pulse'], 'no-resuelto': ['warn', 'No resuelto', 'alert'], verificado: ['ok', 'Verificado', 'checkc']
};
const tag = (st) => { const [c, l, i] = STATUS[st] || ['', st, 'info']; return `<span class="tag ${c}">${ic(i)}${l}</span>`; };
const pend = (t = 'Pendiente') => `<span class="pend">${ic('info')}${t}</span>`;
const modelName = id => { const m = model(id); return m ? `CAT ${m.name}` : 'Sin modelo'; };
const docIcon = (d, x = '') => `<div class="doc-ic ${d.ext === 'PDF' ? '' : 'img'} ${x}">${esc(d.ext)}</div>`;
const empty = (icon, title, text, action = '') => `<div class="empty"><div class="ic">${ic(icon)}</div><b>${title}</b><p>${text}</p>${action}</div>`;
const greet = () => { const h = new Date().getHours(); return h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches'; };
const today = () => new Date().toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long' });
const isMobile = () => $('#app').clientWidth <= 760;

function toast(text, tone = 'ok') {
  const t = document.createElement('div');
  t.className = 'toast ' + tone;
  t.innerHTML = ic(tone === 'ok' ? 'checkc' : 'info') + `<span>${esc(text)}</span>`;
  $('#toasts').append(t);
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 260); }, 2600);
}

/* Muelle críticamente amortiguado (Apple: damping 1.0, response ~0.35 s) */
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
  app.dataset.appTheme = S.theme;
  app.classList.toggle('collapsed', !!S.collapsed);
  $('#frame').dataset.device = S.device;
  $$('.stage-bar [data-act=device]').forEach(b => b.setAttribute('aria-pressed', b.dataset.k === S.device));
  const m = machine(S.machine), mo = model(m.model);
  $('#sidebar').innerHTML = NAV.map(g => `
    <div class="nav-g">${g.g ? `<div class="nav-h">${g.g}</div>` : ''}
      <nav class="nav">${g.items.map(([k, t, i, b]) => {
        const n = b ? b() : 0;
        return `<a href="#${k}" data-go="${k}" ${S.view === k ? 'aria-current="page"' : ''} title="${t}">${ic(i)}<span class="lbl">${t}</span>${n ? `<span class="badge">${n}</span>` : ''}</a>`;
      }).join('')}</nav></div>`).join('') + `
    <div class="side-foot">
      <button class="ctx" data-act="pickMachine" title="Máquina activa">
        <span class="thumb">${excavator(mo.tint, mo.shade)}</span>
        <div><small>Máquina activa</small><b>${esc(m.alias)}</b><small>CAT ${esc(mo.name)} · ${esc(m.pin)}</small></div>
      </button>
      <nav class="nav"><a href="#configuracion" data-go="configuracion" ${S.view === 'configuracion' ? 'aria-current="page"' : ''} title="Configuración">${ic('gear')}<span class="lbl">Configuración</span></a></nav>
      <button class="collapse-btn" data-act="collapse" title="Contraer barra lateral">${ic('chevl')}<span class="lbl">Contraer</span></button>
    </div>`;
  $('#crumb').innerHTML = `${ic('chev')}<b>${TITLES[S.view]}</b>`;
  $('#mobTitle').textContent = TITLES[S.view];
  const net = online();
  $('#netChip').className = 'chip net ' + (net ? 'ok' : 'warn');
  $('#netChip').innerHTML = `<span class="d"></span>${net ? 'Con red' : 'Sin red'}`;
  const ai = { none: ['', 'IA: no configurada'], manual: ['info', 'IA: modo manual'], cloud: ['ok', 'IA: en línea'], local: ['', 'IA local: próximamente'] }[S.aiMode];
  $('#aiChip').className = 'chip ' + ai[0];
  $('#aiChip').innerHTML = `<span class="d"></span>${ai[1]}`;
  $('#statusbar').innerHTML = `
    <span class="s"><span class="d"></span>Base local lista</span>
    <span class="s">${ic('db')}${D.documents.length} documentos · ${D.models.length} modelos</span>
    <span class="s">${ic(net ? 'wifi' : 'wifioff')}${net ? 'Red disponible — la app no la necesita' : 'Trabajando sin red'}</span>
    <span class="sp"></span>
    <span class="s">${ai[1]}</span>
    <span class="s">Windows x64 · v0.1.1 · prototipo</span>`;
  $('#tabbar').innerHTML = TABS.map(([k, t, i]) => {
    const cur = k === S.view || (k === 'mas' && !TABS.some(x => x[0] === S.view));
    return `<button data-${k === 'mas' ? 'act="more"' : 'go="' + k + '"'} ${cur ? 'aria-current="page"' : ''}>${ic(i)}<span>${t}</span></button>`;
  }).join('');
}

function render() {
  shell();
  const v = $('#view');
  const fn = VIEWS[S.view];
  v.className = 'view' + (['diagnostico', 'diagramas', 'asistente'].includes(S.view) ? ' full' : '');
  v.innerHTML = fn();
  v.style.animation = 'none'; v.offsetHeight; v.style.animation = '';
  AFTER[S.view] && AFTER[S.view]();
  document.title = `${TITLES[S.view]} · HeavyDiag AI`;
}

/* ═════════════ VISTAS ═════════════ */
const VIEWS = {};
const AFTER = {};

/* ───── Inicio ───── */
VIEWS.inicio = () => {
  const s = session('s1'), m = machine(s.machine), mo = model(m.model);
  const open = D.sessions.filter(x => x.status !== 'verificado').length;
  return `
  <div class="hello">
    <section class="hero">
      <small>${today()}</small>
      <h1>${greet()}. ¿Qué máquina revisamos hoy?</h1>
      <p>Busca un síntoma, un código o una página de manual. Todo funciona sin conexión.</p>
      <button class="bigsearch" data-act="palette">${ic('search')}<span>Buscar síntomas, códigos, manuales, máquinas…</span><kbd>Ctrl K</kbd></button>
      <div class="qa">
        <button class="main-qa" data-act="newDiag"><span class="ic">${ic('pulse')}</span><span><b>Nuevo diagnóstico</b><br><small>Por síntoma, código o ambos</small></span></button>
        <button data-go="importar"><span class="ic">${ic('upload')}</span><span><b>Importar manual</b><br><small>PDF, imágenes o carpetas</small></span></button>
        <button data-go="biblioteca"><span class="ic">${ic('library')}</span><span><b>Abrir biblioteca</b><br><small>${D.documents.length} documentos locales</small></span></button>
      </div>
    </section>
    <section class="card cont">
      <div class="top">${tag('abierto')}<span class="faint" style="font-size:12px">${esc(s.updated)}</span></div>
      <small class="faint">Continuar caso</small>
      <h2>${esc(s.title)}</h2>
      <span class="muted" style="font-size:13px">${esc(m.alias)} · CAT ${esc(mo.name)}</span>
      <div class="machine-art">${excavator(mo.tint, mo.shade)}</div>
      <div class="steps">${s.progress.map(p => `<i class="${p === 1 ? 'on' : p === 2 ? 'now' : ''}"></i>`).join('')}</div>
      <div style="display:flex;align-items:center;gap:10px;margin-top:6px">
        <span class="faint" style="font-size:12px;flex:1">Paso 3 de 5 · medir alimentación del monitor</span>
        <button class="btn primary sm" data-act="openSession" data-id="s1">Continuar ${ic('chev')}</button>
      </div>
    </section>
  </div>
  <div class="kpis">
    <div class="card kpi"><small>${ic('excavator')}Modelos</small><b>${D.models.length}</b><span>2 en piloto · ${D.machines.length} máquinas por PIN</span></div>
    <div class="card kpi"><small>${ic('library')}Documentos</small><b>${D.documents.length}</b><span>${D.documents.filter(d => d.status === 'validado').length} validados · ${D.documents.filter(d => d.status !== 'validado').length} por revisar</span></div>
    <div class="card kpi"><small>${ic('pulse')}Casos abiertos</small><b>${open}</b><span>${D.sessions.filter(x => x.status === 'no-resuelto').length} sin resolver</span></div>
    <div class="card kpi"><small>${ic('checkc')}Verificados</small><b>${D.sessions.filter(x => x.status === 'verificado').length}</b><span>Confirmados por un técnico</span></div>
  </div>
  <div class="grid" style="grid-template-columns:minmax(0,1.5fr) minmax(0,1fr);margin-top:14px" id="homeGrid">
    <section>
      <div class="sec-h"><h2>Máquinas</h2><span class="sp"></span><button class="link" data-go="maquinaria">Ver todas ${ic('chev')}</button></div>
      <div class="mcards">${D.machines.map(mc => { const mm = model(mc.model); return `
        <button class="mcard" data-act="openModel" data-id="${mm.id}">
          <div class="machine-art">${excavator(mm.tint, mm.shade)}</div>
          <div class="row"><b>${esc(mc.alias)}</b><span class="sp" style="flex:1"></span>${mc.id === S.machine ? '<span class="tag acc">Activa</span>' : ''}</div>
          <p>CAT ${esc(mm.name)} · ${esc(mc.site)} · ${mc.hours.toLocaleString('es')} h</p>
        </button>`; }).join('')}</div>
      <div class="sec-h" style="margin-top:22px"><h2>Actividad reciente</h2></div>
      <div class="card list">${D.activity.map(a => `
        <div class="li"><span class="ic ${a.tone}">${ic(a.icon)}</span><span class="tx"><b>${esc(a.t)}</b><small>${esc(a.s)}</small></span><time>${esc(a.at)}</time></div>`).join('')}</div>
    </section>
    <section>
      <div class="sec-h"><h2>Estado del sistema</h2></div>
      <div class="card">
        <div class="sysrow">${ic('db')}<span>Base de datos local</span><span class="tag ok">Lista</span></div>
        <div class="sysrow">${ic('folder')}<span>Biblioteca</span><span class="mono faint">D:\\HeavyDiag\\Biblioteca</span></div>
        <div class="sysrow">${ic(online() ? 'wifi' : 'wifioff')}<span>Conexión</span>${online() ? '<span class="tag ok">Disponible</span>' : '<span class="tag warn">Sin red</span>'}</div>
        <div class="sysrow">${ic('sparkle')}<span>Asistente IA</span>${S.aiMode === 'none' ? '<button class="tag" data-go="asistente">No configurado</button>' : `<span class="tag info">${S.aiMode === 'manual' ? 'Manual' : 'En línea'}</span>`}</div>
        <div class="sysrow">${ic('backup')}<span>Último respaldo</span><span class="faint">Hoy, 08:00</span></div>
        <div class="sysrow">${ic('cpu')}<span>Motor de diagnóstico</span>${pend('v0.2')}</div>
      </div>
      <div class="sec-h" style="margin-top:22px"><h2>Requiere tu atención</h2></div>
      <div class="card list">
        <button class="li" data-act="libNode" data-node="revision"><span class="ic info">${ic('alert')}</span><span class="tx"><b>1 documento con aplicabilidad dudosa</b><small>Boletín técnico — varios modelos</small></span>${ic('chev')}</button>
        <button class="li" data-act="libNode" data-node="desconocido"><span class="ic warn">${ic('tag')}</span><span class="tx"><b>1 escaneo sin clasificar</b><small>Asigna modelo y tipo de documento</small></span>${ic('chev')}</button>
      </div>
    </section>
  </div>`;
};
AFTER.inicio = () => { if (isMobile()) $('#homeGrid').style.gridTemplateColumns = 'minmax(0,1fr)'; };

/* ───── Maquinaria ───── */
VIEWS.maquinaria = () => {
  const list = D.models.filter(m => (S.mFilter !== 'exc' || m.type.includes('Excavadora')) && (S.mFilter !== 'cat' || m.mfr === 'cat') && (S.mQuery === '' || (m.name + m.type).toLowerCase().includes(S.mQuery.toLowerCase())));
  const mo = model(S.modelSel);
  const showDetail = !isMobile() || S.modelOpenMobile;
  const listHtml = `
    <div class="pane">
      <label class="field">${ic('search')}<input id="mq" placeholder="Filtrar modelos" value="${esc(S.mQuery)}"></label>
      <div class="chips" style="margin-top:10px">
        ${[['todos', 'Todos'], ['cat', 'Caterpillar'], ['exc', 'Excavadoras']].map(([k, t]) => `<button class="fchip" data-act="mFilter" data-k="${k}" aria-pressed="${S.mFilter === k}">${t}</button>`).join('')}
      </div>
      <div class="mlist">${list.map(m => `
        <button class="mitem" data-act="selModel" data-id="${m.id}" aria-current="${m.id === S.modelSel}">
          <span class="thumb">${excavator(m.tint, m.shade)}</span>
          <span><b>CAT ${esc(m.name)}</b><small>${esc(m.type)} · ${D.machines.filter(x => x.model === m.id).length} máquina</small></span>
        </button>`).join('') || '<p class="faint" style="padding:10px">Ningún modelo coincide.</p>'}
      </div>
      <button class="btn" style="width:100%;margin-top:12px" data-act="addModel">${ic('plus')}Agregar modelo</button>
    </div>`;
  const docs = D.documents.filter(d => d.models.includes(mo.id));
  const machines = D.machines.filter(x => x.model === mo.id);
  const cases = D.sessions.filter(s => machines.some(x => x.id === s.machine));
  const tabs = [['resumen', 'Resumen'], ['maquinas', `Máquinas (${machines.length})`], ['docs', `Documentación (${docs.length})`], ['casos', `Casos (${cases.length})`]];
  const body = {
    resumen: `
      <div class="grid g2">
        <div class="card"><div class="card-h"><h3>Variantes y rangos de serie</h3></div>
          <table><thead><tr><th>Variante</th><th>Rango de serie</th><th>Fuente</th></tr></thead><tbody>
          ${mo.variants.map(v => `<tr><td><b>${esc(v.name)}</b></td><td>${pend('Sin verificar')}</td><td class="faint">Sin documento</td></tr>`).join('')}
          </tbody></table>
          <p class="faint" style="font-size:12px;margin:0;padding:10px 14px 14px">Los rangos de serie solo se completan con una fuente trazable (publicación, revisión y página).</p>
        </div>
        <div class="card"><div class="card-h"><h3>Sistemas</h3></div>
          <div class="chips" style="padding:14px">${mo.systems.map(s => `<span class="fchip" style="display:inline-flex;align-items:center">${esc(s)}</span>`).join('')}</div>
        </div>
      </div>`,
    maquinas: `<div class="card"><table class="stack"><thead><tr><th>Máquina</th><th>PIN / serie</th><th>Ubicación</th><th class="num">Horómetro</th><th></th></tr></thead><tbody>
      ${machines.map(x => `<tr><td><b>${esc(x.alias)}</b></td><td class="mono">${esc(x.pin)}</td><td>${esc(x.site)}</td><td class="num">${x.hours.toLocaleString('es')} h</td>
      <td class="num"><button class="btn sm" data-act="setMachine" data-id="${x.id}">${x.id === S.machine ? ic('check') + 'Activa' : 'Usar'}</button></td></tr>`).join('')}
      </tbody></table></div>`,
    docs: docs.length ? `<div class="card">${docs.map(resultRow).join('')}</div>` : empty('library', 'Sin documentación', 'Importa un manual y asígnalo a este modelo.', `<button class="btn primary" data-go="importar">${ic('upload')}Importar</button>`),
    casos: cases.length ? `<div class="card list">${cases.map(caseRow).join('')}</div>` : empty('pulse', 'Sin casos', 'Los diagnósticos de este modelo aparecerán aquí.')
  }[S.modelTab];
  const detail = `
    <div>
      ${isMobile() ? `<button class="btn ghost sm" data-act="backModels" style="margin-bottom:10px">${ic('chevl')}Modelos</button>` : ''}
      <section class="fhero">
        <div>
          <div class="chips">${tag('validado').replace('Validado', 'Modelo piloto')}<span class="tag">${esc(mo.type)}</span></div>
          <h1>CAT ${esc(mo.name)}</h1>
          <p>Caterpillar · ${mo.variants.length} variante${mo.variants.length > 1 ? 's' : ''} · ${docs.length} documentos</p>
          <div class="chips"><button class="btn primary" data-act="newDiag">${ic('pulse')}Nuevo diagnóstico</button><button class="btn" data-act="addMachine">${ic('plus')}Agregar máquina</button></div>
        </div>
        <div class="art">${excavator(mo.tint, mo.shade)}</div>
      </section>
      <div class="tabs" role="tablist">${tabs.map(([k, t]) => `<button role="tab" aria-selected="${S.modelTab === k}" data-act="modelTab" data-k="${k}">${t}</button>`).join('')}</div>
      ${body}
    </div>`;
  return `
  <div class="ph"><div><h1>Maquinaria</h1><p>Catálogo de fabricantes, modelos, variantes y máquinas identificadas por PIN.</p></div></div>
  ${isMobile() ? (showDetail ? detail : listHtml) : `<div class="split">${listHtml}${detail}</div>`}`;
};
AFTER.maquinaria = () => { const q = $('#mq'); q && q.addEventListener('input', e => { S.mQuery = e.target.value; const p = e.target.selectionStart; render(); const n = $('#mq'); n.focus(); n.setSelectionRange(p, p); }); };

function caseRow(s) {
  const m = machine(s.machine);
  return `<button class="li" data-act="openSession" data-id="${s.id}"><span class="ic ${STATUS[s.status][0]}">${ic(STATUS[s.status][2])}</span>
    <span class="tx"><b>${esc(s.title)}</b><small>${esc(m.alias)} · ${esc(modelName(m.model))} · modo ${esc(s.mode.toLowerCase())}</small></span>${tag(s.status)}<time>${esc(s.updated)}</time></button>`;
}

/* ───── Biblioteca ───── */
function hl(text, q) {
  const t = esc(text);
  if (!q) return t;
  const words = q.trim().split(/\s+/).filter(w => w.length > 1).map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return words.length ? t.replace(new RegExp('(' + words.join('|') + ')', 'gi'), '<mark>$1</mark>') : t;
}
function resultRow(d, page) {
  return `<div class="res">${docIcon(d)}
    <div class="tx"><b>${esc(d.title)}</b>
      <div class="meta">${tag(d.status)}${d.models.length ? d.models.map(m => `<span class="tag">${modelName(m)}</span>`).join('') : '<span class="tag">Sin modelo</span>'}<span class="faint" style="font-size:12px">${esc(d.kind)} · Rev. ${esc(d.rev)} · ${d.pages} pág. · ${esc(d.lang)}</span></div>
      ${page ? `<p class="snip"><b class="faint" style="font-size:12px">Página ${esc(page.label)} · </b>${hl(page.text, S.libQuery)}</p>` : `<p class="snip faint mono" style="font-size:11.5px">SHA-256 ${esc(d.hash)} · ${esc(d.size)} · importado ${esc(d.imported)}</p>`}
    </div>
    <div class="acts">
      <button class="btn sm" data-act="openDoc" data-id="${d.id}" data-page="${page ? page.page : 1}">${ic('ext')}${page ? 'Abrir pág. ' + esc(page.label) : 'Abrir original'}</button>
      ${d.status !== 'validado' ? `<button class="btn sm ghost" data-act="classify" data-id="${d.id}">${ic('edit')}Clasificar</button>` : ''}
    </div></div>`;
}
VIEWS.biblioteca = () => {
  const counts = { todo: D.documents.length };
  ['validado', 'provisional', 'revision', 'desconocido'].forEach(s => counts[s] = D.documents.filter(d => d.status === s).length);
  const filt = d => S.libNode === 'todo' ? true : S.libNode.startsWith('m:') ? d.models.includes(S.libNode.slice(2)) : S.libNode.startsWith('k:') ? d.kind === S.libNode.slice(2) : d.status === S.libNode;
  const q = S.libQuery.trim().toLowerCase();
  let results;
  if (q) {
    const words = q.split(/\s+/);
    results = D.pages.filter(p => filt(doc(p.doc)) && words.every(w => (p.text + ' ' + doc(p.doc).title).toLowerCase().includes(w)))
      .map(p => resultRow(doc(p.doc), p));
  } else results = D.documents.filter(filt).map(d => resultRow(d));
  const kinds = [...new Set(D.documents.map(d => d.kind))];
  const nb = (k, t, n, sub) => `<button class="${sub ? 'sub' : ''}" data-act="libNode" data-node="${k}" aria-pressed="${S.libNode === k}">${t}<span class="n">${n}</span></button>`;
  return `
  <div class="ph"><div><h1>Biblioteca</h1><p>Manuales y documentos locales. Los originales se conservan intactos y se identifican por SHA-256.</p></div><span class="sp"></span>
    <div class="acts"><button class="btn primary" data-go="importar">${ic('upload')}Importar</button></div></div>
  <div class="split">
    <aside class="pane card lib-tree"><div class="tree">
      ${nb('todo', 'Todos los documentos', counts.todo)}
      <div class="th">Por modelo</div>
      ${D.models.map(m => nb('m:' + m.id, 'CAT ' + m.name, D.documents.filter(d => d.models.includes(m.id)).length, 1)).join('')}
      <div class="th">Por tipo</div>
      ${kinds.map(k => nb('k:' + k, k, D.documents.filter(d => d.kind === k).length, 1)).join('')}
      <div class="th">Estado</div>
      ${nb('validado', 'Validados', counts.validado, 1)}${nb('provisional', 'Provisionales', counts.provisional, 1)}${nb('revision', 'Revisión pendiente', counts.revision, 1)}${nb('desconocido', 'Sin clasificar', counts.desconocido, 1)}
    </div></aside>
    <section>
      <label class="field" style="height:44px">${ic('search')}<input id="lq" placeholder="Buscar texto dentro de los documentos: “monitor”, “sensor”, un código…" value="${esc(S.libQuery)}"></label>
      <div class="chips" style="margin:10px 0 14px">${['monitor', 'temperatura', 'conector', 'DEMO-0110'].map(s => `<button class="fchip" data-act="libTry" data-q="${s}">${s}</button>`).join('')}</div>
      <div class="sec-h"><span class="muted" style="font-size:13px">${q ? `${results.length} página${results.length === 1 ? '' : 's'} con coincidencias` : `${results.length} documento${results.length === 1 ? '' : 's'}`}</span></div>
      <div class="card">${results.join('') || empty('search', 'Sin resultados', q ? 'Ninguna página indexada contiene ese texto. Prueba otra palabra o importa el manual que lo contiene.' : 'Esta sección está vacía.', `<button class="btn" data-go="importar">${ic('upload')}Importar documento</button>`)}</div>
    </section>
  </div>`;
};
AFTER.biblioteca = () => {
  const q = $('#lq'); let t;
  q.addEventListener('input', e => { clearTimeout(t); t = setTimeout(() => { S.libQuery = e.target.value; const p = e.target.selectionStart; render(); const n = $('#lq'); n.focus(); n.setSelectionRange(p, p); }, 120); });
};

/* ───── Importar ───── */
const STEPS = ['Validar', 'SHA-256', 'Extraer texto', 'Clasificar', 'Indexar'];
VIEWS.importar = () => `
  <div class="ph"><div><h1>Importar documentos</h1><p>Arrastra manuales, esquemas o fotos. No hace falta llenar datos antes: la app propone el modelo y tú confirmas.</p></div></div>
  <div class="drop" id="drop">
    <div class="ic">${ic('upload')}</div>
    <h2>Suelta archivos o carpetas aquí</h2>
    <p>PDF, JPG, PNG, TIFF, WEBP, DOCX y TXT · hasta 500 MB por archivo. Los originales no se modifican.</p>
    <div class="acts">
      <button class="btn primary" data-act="pickFiles">${ic('file')}Seleccionar archivos</button>
      <button class="btn" data-act="pickFolder">${ic('folder')}Seleccionar carpeta</button>
      <button class="btn ghost" data-act="demoFiles">${ic('sparkle')}Probar con archivos de ejemplo</button>
    </div>
    <input type="file" id="fileIn" multiple hidden accept=".pdf,.jpg,.jpeg,.png,.tif,.tiff,.webp,.docx,.txt">
    <input type="file" id="dirIn" webkitdirectory hidden>
  </div>
  <div class="sec-h sec"><h2>Cola de importación</h2><span class="faint" style="font-size:12.5px" id="qCount">${qCount()}</span><span class="sp"></span>
    ${S.queue.length ? `<button class="btn sm ghost" data-act="clearQueue">Limpiar terminados</button>` : ''}</div>
  <div class="card" id="queue">${S.queue.length ? S.queue.map(queueItem).join('') : empty('upload', 'La cola está vacía', 'Cada archivo pasa por: validar formato, calcular huella SHA-256, detectar duplicados, extraer texto por página, proponer modelo y tipo, e indexar para la búsqueda.')}</div>
  <p class="faint" style="font-size:12px;margin-top:10px">${ic('info')} En este prototipo el formato y la huella SHA-256 se calculan de verdad en tu navegador; la extracción de texto y la clasificación se simulan.</p>`;
function queueItem(q) {
  const icon = q.state === 'error' ? 'alert' : q.state === 'dup' ? 'copy' : q.state === 'done' ? 'checkc' : 'file';
  const tone = q.state === 'error' ? 'warn' : q.state === 'dup' ? 'info' : q.state === 'done' ? 'ok' : 'acc';
  const pipe = STEPS.map((s, i) => {
    const c = i < q.step ? 'done' : i === q.step ? (q.state === 'error' ? 'fail' : q.state === 'run' ? 'run' : '') : '';
    return `<span class="${c}">${c === 'done' ? ic('check') : c === 'run' ? '<i class="spin"></i>' : c === 'fail' ? ic('x') : ''}${s}</span>`;
  }).join('');
  let extra = '';
  if (q.state === 'error') extra = `<div class="cand"><span class="tx"><b>No se pudo importar:</b> ${esc(q.error)} Los demás archivos continúan.</span><button class="btn sm" data-act="retry" data-id="${q.id}">${ic('refresh')}Reintentar</button></div>`;
  if (q.state === 'dup') extra = `<div class="cand"><span class="tx"><b>Duplicado exacto</b> de “${esc(q.dupOf)}”. Misma huella SHA-256 con otro nombre: no se guarda una segunda copia.</span><button class="btn sm ghost" data-act="dismiss" data-id="${q.id}">Entendido</button></div>`;
  if (q.state === 'done') extra = `<div class="cand"><span class="tx">Candidato: <b>${esc(q.cand.model)}</b> · ${esc(q.cand.kind)} · evidencia: ${esc(q.cand.ev)} ${q.cand.strong ? tag('provisional') : tag('revision')}</span>
      ${q.accepted ? tag('validado') : `<button class="btn sm primary" data-act="accept" data-id="${q.id}">${ic('check')}Aceptar</button><button class="btn sm" data-act="classify" data-q="${q.id}">${ic('edit')}Corregir</button>`}</div>`;
  return `<div class="qitem" id="q-${q.id}">
    <div class="qrow"><span class="li" style="padding:0;border:0;width:auto"><span class="ic ${tone}">${ic(icon)}</span></span>
      <span class="tx"><b>${esc(q.name)}</b><small>${esc(q.sizeTxt)}${q.hash ? ` · <span class="mono">SHA-256 ${esc(q.hash.slice(0, 8))}…${esc(q.hash.slice(-4))}</span>` : ''}</small></span>
      ${q.state === 'run' ? `<button class="btn sm ghost" data-act="cancel" data-id="${q.id}">Cancelar</button>` : ''}
    </div>
    <div class="pipe">${pipe}</div>
    ${q.state === 'run' ? `<div class="bar"><i style="width:${Math.round(q.step / STEPS.length * 100)}%"></i></div>` : ''}
    ${extra}</div>`;
}
AFTER.importar = () => {
  const dz = $('#drop');
  ['dragenter', 'dragover'].forEach(e => dz.addEventListener(e, ev => { ev.preventDefault(); dz.classList.add('over'); }));
  ['dragleave', 'drop'].forEach(e => dz.addEventListener(e, ev => { ev.preventDefault(); dz.classList.remove('over'); }));
  dz.addEventListener('drop', ev => addFiles([...ev.dataTransfer.files]));
  $('#fileIn').addEventListener('change', e => addFiles([...e.target.files]));
  $('#dirIn').addEventListener('change', e => addFiles([...e.target.files]));
};
let qid = 0, qChain = Promise.resolve();
const OK_EXT = ['pdf', 'jpg', 'jpeg', 'png', 'tif', 'tiff', 'webp', 'docx', 'txt'];
const fmtSize = b => b > 1048576 ? (b / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB';
function addFiles(files) {
  if (!files.length) return;
  const items = files.map(f => ({ id: ++qid, file: f, name: f.name, sizeTxt: fmtSize(f.size), step: 0, state: 'run' }));
  S.queue.push(...items);
  if (S.view !== 'importar') go('importar'); else render();
  toast(`${files.length} archivo${files.length > 1 ? 's' : ''} en cola`);
  items.forEach(q => { qChain = qChain.then(() => processItem(q)); });
}
const wait = ms => new Promise(r => setTimeout(r, ms));
function refreshItem(q) { const el = $('#q-' + q.id); if (el && S.view === 'importar') el.outerHTML = queueItem(q); const c = $('#qCount'); if (c) c.textContent = qCount(); }
const qCount = () => S.queue.length ? `${S.queue.filter(q => q.state !== 'run').length} de ${S.queue.length} procesados` : '';
async function processItem(q) {
  q.started = true;
  const alive = () => S.queue.includes(q) && q.state === 'run';
  // 1. Validar (real: extensión, tamaño y firma de PDF)
  await wait(350); if (!alive()) return;
  const ext = q.name.split('.').pop().toLowerCase();
  if (!OK_EXT.includes(ext)) return fail(q, `Formato .${ext} no admitido.`);
  if (q.file.size > 500 * 1048576) return fail(q, 'Supera 500 MB.');
  if (ext === 'pdf') {
    const head = new TextDecoder().decode(await q.file.slice(0, 5).arrayBuffer());
    if (head !== '%PDF-') return fail(q, 'El archivo dice ser PDF pero está dañado o no tiene firma %PDF.');
  }
  q.step = 1; refreshItem(q);
  // 2. SHA-256 (real con WebCrypto)
  try {
    const buf = await crypto.subtle.digest('SHA-256', await q.file.arrayBuffer());
    q.hash = [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
  } catch { q.hash = ''; }
  if (!alive()) return;
  if (q.hash && S.hashes.has(q.hash)) { q.state = 'dup'; q.dupOf = S.hashes.get(q.hash); refreshItem(q); render(); return; }
  if (q.hash) S.hashes.set(q.hash, q.name);
  q.step = 2; refreshItem(q);
  // 3–5. Simulados en el prototipo
  for (const s of [3, 4, 5]) { await wait(600 + Math.random() * 700); if (!alive()) return; q.step = s; refreshItem(q); }
  const n = q.name.toLowerCase();
  const mm = /329/.test(n) ? 'CAT 329E' : /320/.test(n) ? 'CAT 320C L' : 'Modelo desconocido';
  q.cand = {
    model: mm,
    kind: /esquema|diagrama|electr/.test(n) ? 'Esquema eléctrico' : /codigo|dtc/.test(n) ? 'Códigos de diagnóstico' : /\.(jpg|jpeg|png|tif|tiff|webp)$/.test(n) ? 'Imagen / foto' : 'Manual',
    ev: mm === 'Modelo desconocido' ? 'ninguna en el texto' : 'solo nombre de archivo (débil); serie sin confirmar',
    strong: false
  };
  q.state = 'done'; refreshItem(q); shell();
}
function fail(q, msg) { q.state = 'error'; q.error = msg; refreshItem(q); }
function demoFiles() {
  const pdf = (t) => new Blob(['%PDF-1.7\n% Archivo sintético de prueba HeavyDiag\n' + t], { type: 'application/pdf' });
  addFiles([
    new File([pdf('manual 329E monitor')], 'manual_329E_sistema_monitor.pdf'),
    new File([pdf('esquema 320C')], 'esquema_electrico_320CL.pdf'),
    new File([pdf('manual 329E monitor')], 'copia de manual (2).pdf'),
    new File(['esto no es un pdf'], 'archivo_dañado.pdf')
  ]);
}

/* ───── Diagnóstico ───── */
VIEWS.diagnostico = () => {
  const s = session(S.session), m = machine(s.machine), mo = model(m.model);
  const detailed = s.id === 's1';
  const hyps = s.hyps.map((h, i) => `<div class="hyp ${i === 0 ? 'top' : ''}"><div class="t"><span>${esc(h.t)}</span><small>${h.w}%</small></div>
    <div class="meter"><i style="width:${h.w}%"></i></div><small>${esc(h.st)}</small></div>`).join('');
  const ev = s.evidence.length ? s.evidence.map(e => { const d = doc(e.doc); return `<div class="ev">
    <div class="h">${docIcon(d, 'sm')}<b>${esc(d.title)}</b></div>
    <q>${esc(e.q)}</q>
    <div class="f">Rev. ${esc(d.rev)} · pág. ${e.page}${e.warn ? ` · <span style="color:var(--warn)">${esc(e.warn)}</span>` : ''}<span class="sp"></span><button class="link" data-act="openDoc" data-id="${d.id}" data-page="${e.page}">Abrir ${ic('ext')}</button></div></div>`; }).join('')
    : empty('library', 'Sin evidencia todavía', 'Cuando un paso cite un manual, la fuente aparecerá aquí con su página.');
  const timeline = detailed ? `
    <div class="msg"><span class="av">T1</span><div class="bubble"><div class="who"><b>${esc(s.tech)}</b> · 10:12</div>
      <p>El monitor no enciende al girar la llave. El motor arranca normal. Sin alarmas audibles.</p></div></div>
    <div class="msg sys"><span class="av">${ic('pulse')}</span><div class="bubble"><div class="who"><b>HeavyDiag</b> · plan sugerido</div>
      <p class="muted">Ordené las comprobaciones de la más simple a la más invasiva. Las hipótesis no son diagnósticos confirmados.</p>
      <div class="stepc"><div class="h">${ic('checkc')}<b>1 · Inspección visual de fusibles de cabina</b><span class="tag ok">Realizado</span></div>
        <div class="b">Resultado del técnico: <b style="color:var(--ink)">fusibles sin daño visible</b>. Fuente: Esquema eléctrico, pág. E-2.</div></div>
    </div></div>
    <div class="msg sys"><span class="av">${ic('pulse')}</span><div class="bubble">
      <div class="stepc"><div class="h">${ic('checkc')}<b>2 · Verificar interruptor general y batería</b><span class="tag ok">Realizado</span></div>
        <div class="b">Interruptor en posición conectado. Otros consumidores de cabina funcionan.</div></div>
    </div></div>
    <div class="msg sys"><span class="av">${ic('pulse')}</span><div class="bubble">
      <div class="stepc now"><div class="h">${ic('meter')}<b>3 · Medir tensión de alimentación en el conector del monitor</b><span class="tag acc">En curso</span></div>
        <div class="b">
          <div class="safety">${ic('alert')}<div><b>Condiciones de seguridad antes de medir</b><br>Máquina estacionada en terreno nivelado, equipo de trabajo apoyado en el suelo y llave en la posición indicada por el manual (Manual de operación, pág. 84).</div></div>
          <label class="check"><input type="checkbox" id="safe" ${S.safetyOk ? 'checked' : ''}> Confirmo que se cumplen las condiciones de seguridad</label>
          <div id="measureBox" class="${S.safetyOk ? '' : 'locked'}">
            <div class="measure">
              <input class="inp" id="mval" inputmode="decimal" placeholder="Valor medido">
              <select class="inp" id="munit"><option>V</option><option>Ω</option><option>A</option><option>bar</option><option>°C</option></select>
              <button class="btn primary" data-act="saveMeasure">${ic('check')}Registrar</button>
            </div>
            <div class="noev">${ic('info')}<span><b>Sin valor esperado.</b> Ningún documento validado para esta serie indica la tensión correcta. HeavyDiag no inventa valores: compara con el manual aplicable o márcalo para revisión.</span></div>
            ${S.measures.map(x => `<div class="noev" style="border-style:solid">${ic('check')}<span>Medición registrada: <b>${esc(x.v)} ${esc(x.u)}</b> · ${esc(x.at)} · pendiente de interpretar</span></div>`).join('')}
          </div>
        </div></div>
    </div></div>
    <div class="msg sys"><span class="av">${ic('pulse')}</span><div class="bubble">
      <div class="stepc"><div class="h">${ic('info')}<b>4 · Verificar continuidad de masa del monitor</b><span class="tag">Sugerido</span></div></div>
      <div class="stepc" style="margin-top:8px"><div class="h">${ic('info')}<b>5 · Inspeccionar conector por corrosión o pines flojos</b><span class="tag">Sugerido</span></div></div>
    </div></div>` : `
    <div class="msg"><span class="av">T</span><div class="bubble"><div class="who"><b>${esc(s.tech)}</b> · ${esc(s.updated)}</div><p>${esc(s.title)}.</p></div></div>
    <div class="msg sys"><span class="av">${ic('pulse')}</span><div class="bubble">
      ${s.hyps.map((h, i) => `<div class="stepc" style="margin-bottom:8px"><div class="h">${ic(s.status === 'verificado' ? 'checkc' : 'info')}<b>${i + 1} · Comprobar: ${esc(h.t.toLowerCase())}</b>${s.status === 'verificado' ? '<span class="tag ok">Realizado</span>' : '<span class="tag">Sugerido</span>'}</div></div>`).join('')}
      ${s.status === 'verificado' ? `<div class="banner" style="margin-top:8px"><span class="ic" style="background:var(--ok-soft);color:var(--ok)">${ic('shield')}</span><div><b>Caso verificado por el técnico</b><p>La causa se confirmó en campo. Puedes generar el informe.</p></div></div>` : ''}
    </div></div>`;
  return `
  <div class="mseg"><div class="seg">${[['ctx', 'Contexto'], ['steps', 'Pasos'], ['ev', 'Evidencia']].map(([k, t]) => `<button data-act="diagTab" data-k="${k}" aria-pressed="${S.diagTab === k}">${t}</button>`).join('')}</div></div>
  <div class="diag" data-tab="${S.diagTab}">
    <aside class="dcol l">
      <div class="lbl-s">Máquina</div>
      <button class="ctx" data-act="pickMachine"><span class="thumb">${excavator(mo.tint, mo.shade)}</span><div><b>${esc(m.alias)}</b><small>CAT ${esc(mo.name)} · ${esc(m.pin)}</small></div></button>
      <div class="lbl-s">Serie</div>
      <div class="noev" style="margin:0">${ic('info')}<span>Rango de serie sin verificar: las fuentes se filtran por modelo, no por serie.</span></div>
      <div class="lbl-s">Modo</div>
      <div class="seg" style="width:100%">${['Síntoma', 'Código', 'Combinado'].map(t => `<button style="flex:1;justify-content:center" aria-pressed="${s.mode === t}" data-act="mode" data-k="${t}">${t}</button>`).join('')}</div>
      <div class="lbl-s">Hipótesis ${ic('info')}<span style="font-weight:500">ponderación orientativa</span></div>
      ${hyps}
      <div class="lbl-s">Sesiones</div>
      ${D.sessions.filter(x => x.status !== 'verificado').map(x => `<button class="mitem" style="width:100%;padding:6px 8px" data-act="openSession" data-id="${x.id}" aria-current="${x.id === s.id}"><span><b style="font-size:13px">${esc(x.title)}</b><small>${esc(machine(x.machine).alias)} · ${esc(x.updated)}</small></span></button>`).join('')}
    </aside>
    <section class="dcol c">
      <div class="dhead"><div><h1>${esc(s.title)}</h1><span class="faint" style="font-size:12px">${esc(m.alias)} · modo ${esc(s.mode.toLowerCase())} · ${esc(s.updated)}</span></div><span class="sp"></span>${tag(s.status)}
        <button class="btn sm" data-act="toReport">${ic('report')}Informe</button></div>
      <div class="timeline">${timeline}</div>
      <div class="composer"><div class="box"><textarea id="note" rows="1" placeholder="Anota una observación, un resultado o un código leído…"></textarea>
        <button class="btn sm icon" title="Adjuntar foto" data-act="soon" data-k="Adjuntar fotos a la sesión">${ic('clip')}</button><button class="btn primary sm icon" data-act="sendNote" title="Agregar">${ic('send')}</button></div></div>
    </section>
    <aside class="dcol r">
      <div class="lbl-s">Evidencia documental</div>
      ${ev}
      <div class="lbl-s">Códigos de la sesión</div>
      <p class="faint" style="font-size:12.5px;margin:0">Ninguno registrado. Escribe un código en la nota o usa el modo Código.</p>
    </aside>
  </div>`;
};
AFTER.diagnostico = () => {
  const c = $('#safe');
  c && c.addEventListener('change', e => { S.safetyOk = e.target.checked; $('#measureBox').classList.toggle('locked', !S.safetyOk); });
  const n = $('#note');
  n.addEventListener('input', () => { n.style.height = 'auto'; n.style.height = n.scrollHeight + 'px'; });
  n.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); ACT.sendNote(); } });
};

/* ───── Códigos DTC ───── */
VIEWS.codigos = () => {
  const q = S.dtcQuery.trim().toUpperCase();
  const res = D.codes.filter(c => (!S.dtcModule || c.module === S.dtcModule) && (!q || c.code.includes(q) || c.desc.toUpperCase().includes(q)));
  return `
  <div class="ph"><div><h1>Códigos DTC</h1><p>Búsqueda exacta en los códigos que aparecen en tus manuales indexados. No se incluye ningún catálogo inventado.</p></div></div>
  <div class="dtcsearch">
    <label class="field">${ic('barcode')}<input id="dq" placeholder="Ej. DEMO-0110-03" value="${esc(S.dtcQuery)}" autocomplete="off"></label>
    <div class="seg">${[['', 'Todos los módulos'], ['Motor', 'Motor'], ['Monitor', 'Monitor']].map(([k, t]) => `<button data-act="dtcMod" data-k="${k}" aria-pressed="${S.dtcModule === k}">${t}</button>`).join('')}</div>
  </div>
  <div class="banner" style="margin:14px 0">${'<span class="ic">' + ic('info') + '</span>'}<div><b>Códigos de ejemplo</b><p>Los códigos con prefijo DEMO salen de un documento sintético. Con manuales reales, aquí aparecerán los que el índice encuentre, con su página de origen.</p></div></div>
  <div class="card">${res.length ? `<table class="stack"><thead><tr><th>Código</th><th>Descripción</th><th>Módulo</th><th>Aplica a</th><th>Fuente</th></tr></thead><tbody>
    ${res.map(c => `<tr class="click" data-act="openDoc" data-id="${c.doc}" data-page="${c.page}"><td class="code">${esc(c.code)}</td><td>${esc(c.desc)}</td><td>${esc(c.module)}</td><td>${c.models.map(modelName).join(', ')}</td>
      <td class="nowrap"><span class="link">${esc(doc(c.doc).title.split(' ').slice(0, 3).join(' '))} · p. ${c.page} ${ic('ext')}</span></td></tr>`).join('')}
    </tbody></table>` : empty('barcode', `“${esc(q)}” no aparece en ningún documento`, 'No hay evidencia documental para este código. HeavyDiag no adivina su significado: importa el manual de códigos de este modelo.', `<button class="btn" data-go="importar">${ic('upload')}Importar manual</button>`)}</div>`;
};
AFTER.codigos = () => { const q = $('#dq'); q.addEventListener('input', e => { S.dtcQuery = e.target.value; const p = e.target.selectionStart; render(); const n = $('#dq'); n.focus(); n.setSelectionRange(p, p); }); };

/* ───── Diagramas ───── */
const schematic = (find = '') => {
  const f = find.toLowerCase();
  const H = k => f && k.some(w => w.includes(f)) ? 'class="hl" stroke="#E0A400"' : '';
  return `<svg viewBox="0 0 900 620" font-family="Inter,Segoe UI,sans-serif" fill="none" stroke="#1d232a" stroke-width="2">
  <rect x="16" y="16" width="868" height="588" stroke-width="1.5"/>
  <text x="34" y="48" fill="#1d232a" stroke="none" font-size="18" font-weight="700">Circuito de alimentación del monitor</text>
  <text x="34" y="70" fill="#7a838d" stroke="none" font-size="12">DIAGRAMA FICTICIO DE EJEMPLO — no corresponde a ninguna máquina real</text>
  <g ${H(['batería', 'bateria', 'bat'])}><rect x="70" y="250" width="90" height="120" rx="6"/><path d="M95 240v10M135 240v10"/></g>
  <text x="115" y="318" fill="#1d232a" stroke="none" font-size="13" text-anchor="middle">BAT</text>
  <path d="M160 280h90"/>
  <g ${H(['interruptor', 'general'])}><circle cx="262" cy="280" r="5"/><path d="M266 278l40-20"/><circle cx="312" cy="280" r="5"/></g>
  <text x="287" y="312" fill="#1d232a" stroke="none" font-size="12" text-anchor="middle">INT. GENERAL</text>
  <path d="M317 280h70"/>
  <g ${H(['fusible', 'fuse'])}><rect x="387" y="268" width="60" height="24" rx="12"/><path d="M395 280h44" stroke-dasharray="4 4"/></g>
  <text x="417" y="312" fill="#1d232a" stroke="none" font-size="12" text-anchor="middle">F-DEMO 1</text>
  <path d="M447 280h80"/>
  <g ${H(['relé', 'rele', 'relay'])}><rect x="527" y="240" width="90" height="80" rx="4"/><path d="M545 300c10-30 20 30 30 0s20 30 30 0"/></g>
  <text x="572" y="338" fill="#1d232a" stroke="none" font-size="12" text-anchor="middle">RELÉ</text>
  <path d="M617 280h80"/>
  <g ${H(['conector', 'monitor'])}><rect x="697" y="220" width="130" height="120" rx="8"/><rect x="712" y="236" width="100" height="62" rx="3"/>
  ${[0, 1, 2, 3].map(i => `<circle cx="${724 + i * 26}" cy="318" r="5"/>`).join('')}</g>
  <text x="762" y="272" fill="#1d232a" stroke="none" font-size="13" text-anchor="middle" font-weight="600">MONITOR</text>
  <path d="M750 340v110H115v-80"/>
  <g ${H(['masa', 'tierra', 'ground'])}><path d="M420 450v30M400 480h40M407 490h26M414 500h12"/></g>
  <text x="448" y="494" fill="#1d232a" stroke="none" font-size="12">MASA</text>
  <g stroke="none" fill="#7a838d" font-size="11"><text x="200" y="272">C-DEMO-1</text><text x="470" y="272">C-DEMO-2</text><text x="640" y="272">C-DEMO-3</text><text x="430" y="440">C-DEMO-4</text></g>
  <path d="M660 540h210v52H660z" stroke-width="1.2"/><g stroke="none" fill="#1d232a" font-size="11"><text x="672" y="560">Hoja E-2 · Rev. R1</text><text x="672" y="580" fill="#7a838d">Documento sintético HeavyDiag</text></g>
</svg>`;
};
VIEWS.diagramas = () => {
  const d = S.diagram;
  return `
  <div class="dtool">
    <b style="margin-right:6px">Esquema eléctrico — sistema de monitor</b>${tag('provisional')}
    <span class="sp"></span>
    <label class="field" style="height:32px;width:200px">${ic('search')}<input id="dfind" placeholder="Buscar: fusible, relé…" value="${esc(d.find)}"></label>
    <button class="btn sm icon" data-act="zoom" data-k="-1" title="Alejar">${ic('zoomout')}</button>
    <span class="zoom" id="zoomTxt">${Math.round(d.zoom * 100)} %</span>
    <button class="btn sm icon" data-act="zoom" data-k="1" title="Acercar">${ic('zoomin')}</button>
    <button class="btn sm icon" data-act="rotate" title="Rotar 90°">${ic('rotate')}</button>
    <button class="btn sm icon" data-act="fit" title="Ajustar">${ic('fit')}</button>
    <span class="faint" style="font-size:12.5px;margin:0 6px">Pág. ${d.page} de 4</span>
    <button class="btn sm" data-act="trace" title="Trazado automático">${ic('sparkle')}Trazar circuito</button>
  </div>
  <div class="dview">
    <div class="thumbs">${[1, 2, 3, 4].map(p => `<button data-act="dpage" data-k="${p}" aria-current="${d.page === p}"><div class="pg">${p === 2 ? schematic() : `<svg viewBox="0 0 90 64"><rect x="10" y="12" width="70" height="40" fill="none" stroke="#b9c0c8"/></svg>`}</div>E-${p}</button>`).join('')}</div>
    <div class="canvas" id="canvas">
      ${d.page === 2 ? `<div class="sheetpaper" id="paper">${schematic(d.find)}</div>` : `<div style="position:absolute;inset:0;display:grid;place-items:center">${empty('schematic', 'Página E-' + d.page, 'En el prototipo solo se dibuja la página E-2. La app real mostrará cada página del PDF original.')}</div>`}
    </div>
  </div>`;
};
function fitPaper() {
  const cv = $('#canvas'); if (!cv) return;
  if (!S.diagram.fitted) { S.diagram.zoom = Math.min(1, (cv.clientWidth - 40) / 900, (cv.clientHeight - 40) / 620) || .5; S.diagram.fitted = true; }
  applyPaper();
}
function applyPaper() {
  const p = $('#paper'); if (!p) return;
  const d = S.diagram;
  p.style.transform = `translate(${d.x}px,${d.y}px) rotate(${d.rot}deg) scale(${d.zoom})`;
  const z = $('#zoomTxt'); if (z) z.textContent = Math.round(d.zoom * 100) + ' %';
}
AFTER.diagramas = () => {
  const cv = $('#canvas');
  fitPaper();
  let drag = null;
  cv.addEventListener('pointerdown', e => { if (!$('#paper')) return; cv.setPointerCapture(e.pointerId); cv.classList.add('grab'); drag = { x: e.clientX - S.diagram.x, y: e.clientY - S.diagram.y }; });
  cv.addEventListener('pointermove', e => { if (!drag) return; S.diagram.x = e.clientX - drag.x; S.diagram.y = e.clientY - drag.y; applyPaper(); });
  const end = () => { drag = null; cv.classList.remove('grab'); };
  cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
  cv.addEventListener('wheel', e => { e.preventDefault(); S.diagram.zoom = Math.min(4, Math.max(.2, S.diagram.zoom * (e.deltaY < 0 ? 1.1 : .9))); applyPaper(); }, { passive: false });
  const f = $('#dfind');
  f.addEventListener('input', e => { S.diagram.find = e.target.value; const p = $('#paper'); if (p) p.innerHTML = schematic(S.diagram.find); });
};

/* ───── Asistente IA ───── */
VIEWS.asistente = () => {
  const m = machine(S.machine), mo = model(m.model);
  const modes = [['none', 'Desactivado'], ['manual', 'Manual'], ['cloud', 'En línea (API)'], ['local', 'Local']];
  let body;
  if (S.aiMode === 'none') body = `<div class="banner"><span class="ic">${ic('info')}</span><div><b>El asistente está desactivado</b><p>HeavyDiag funciona completo sin IA: biblioteca, búsqueda, diagnóstico guiado e informes. Activa el modo manual para preparar consultas y pegarlas en ChatGPT tú mismo, o configura una API oficial.</p>
      <div class="chips" style="margin-top:12px"><button class="btn primary sm" data-act="aiMode" data-k="manual">Usar modo manual</button><button class="btn sm" data-go="configuracion">Configurar API</button></div></div></div>`;
  else if (S.aiMode === 'local') body = `<div class="banner warn"><span class="ic">${ic('cpu')}</span><div><b>IA local — próximamente (v0.4)</b><p>Modelos que corren en tu computadora, sin internet. Aún no disponible en esta versión.</p></div></div>`;
  else body = `
    ${S.aiMode === 'manual' ? `<div class="banner"><span class="ic">${ic('copy')}</span><div><b>Modo manual</b><p>Escribe tu pregunta. HeavyDiag prepara la consulta con el contexto que elijas; tú la copias a ChatGPT y pegas la respuesta. Nada se envía automáticamente.</p></div></div>`
      : `<div class="banner"><span class="ic" style="background:var(--ok-soft);color:var(--ok)">${ic('shield')}</span><div><b>En línea con consentimiento</b><p>Antes de cada envío verás exactamente qué texto sale de tu computadora. En el prototipo las respuestas son simuladas.</p></div></div>`}
    <div class="timeline" style="padding:16px 0;max-width:none">
      ${S.chat.length ? S.chat.map(c => `<div class="msg ${c.who === 'ai' ? 'sys' : ''}"><span class="av">${c.who === 'ai' ? ic('sparkle') : 'T1'}</span><div class="bubble"><div class="who"><b>${c.who === 'ai' ? (c.ext ? 'Respuesta externa pegada' : 'Asistente') : 'Tú'}</b>${c.who === 'ai' ? ' · <span style="color:var(--warn)">no verificada</span>' : ''}</div><p>${esc(c.t)}</p></div></div>`).join('')
      : empty('sparkle', 'Pregunta con el contexto de tu máquina', 'Ej. “¿Qué revisar si el monitor de la 329E no enciende pero el motor arranca?” La respuesta cita fuentes de tu biblioteca cuando existen.')}
    </div>
    ${S.manualDraft ? `<div class="manual card pad"><div class="sec-h" style="margin:0"><h3>Consulta preparada</h3><span class="sp"></span><button class="btn sm" data-act="copyDraft">${ic('copy')}Copiar</button></div>
      <pre>${esc(S.manualDraft)}</pre><label class="form"><span class="faint" style="font-size:12.5px">Pega aquí la respuesta de ChatGPT</span><textarea class="inp" id="paste" placeholder="Respuesta…"></textarea></label>
      <div><button class="btn primary sm" data-act="savePaste">${ic('check')}Guardar en la sesión</button></div></div>` : ''}`;
  return `
  <div class="ai">
    <div class="ai-main"><div class="view" style="padding-top:24px;width:100%">
      <div class="ph"><div><h1>Asistente IA</h1><p>Consulta libre con el contexto de ${esc(m.alias)} (CAT ${esc(mo.name)}).</p></div><span class="sp"></span>
        <div class="seg">${modes.map(([k, t]) => `<button data-act="aiMode" data-k="${k}" aria-pressed="${S.aiMode === k}">${t}</button>`).join('')}</div></div>
      ${body}
    </div>
    ${['manual', 'cloud'].includes(S.aiMode) ? `<div class="composer"><div class="box"><textarea id="aiq" rows="1" placeholder="Escribe tu pregunta…"></textarea><button class="btn primary sm" data-act="aiSend">${S.aiMode === 'manual' ? 'Preparar' : 'Revisar envío'} ${ic('send')}</button></div></div>` : ''}
    </div>
    <aside class="dcol r">
      <div class="lbl-s">Contexto que se puede incluir</div>
      <label class="check"><input type="checkbox" checked id="cx1"> Modelo y serie de la máquina</label>
      <label class="check"><input type="checkbox" checked id="cx2"> Síntoma de la sesión abierta</label>
      <label class="check"><input type="checkbox" id="cx3"> Fragmentos de manuales (máx. 3)</label>
      <label class="check"><input type="checkbox" id="cx4"> Mediciones registradas</label>
      <div class="noev">${ic('lock')}<span>Nunca se envían manuales completos ni archivos. Las claves de API se guardan en el Administrador de credenciales de Windows.</span></div>
      <div class="lbl-s">Fuentes locales relacionadas</div>
      ${session('s1').evidence.slice(0, 2).map(e => `<div class="ev"><div class="h"><b>${esc(doc(e.doc).title)}</b></div><div class="f">pág. ${e.page}<span class="sp"></span><button class="link" data-act="openDoc" data-id="${e.doc}" data-page="${e.page}">Abrir ${ic('ext')}</button></div></div>`).join('')}
    </aside>
  </div>`;
};
AFTER.asistente = () => {
  const q = $('#aiq');
  q && q.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); ACT.aiSend(); } });
};
function aiContext(q) {
  const m = machine(S.machine), mo = model(m.model), s = session('s1');
  const lines = ['Consulta técnica (HeavyDiag AI)', ''];
  if ($('#cx1')?.checked) lines.push(`Máquina: CAT ${mo.name} (${mo.type}). Serie: sin verificar.`);
  if ($('#cx2')?.checked) lines.push(`Síntoma: ${s.title}.`);
  if ($('#cx3')?.checked) s.evidence.forEach(e => lines.push(`Fragmento [${doc(e.doc).title}, pág. ${e.page}]: ${e.q}`));
  if ($('#cx4')?.checked) lines.push(S.measures.length ? 'Mediciones: ' + S.measures.map(x => x.v + ' ' + x.u).join(', ') : 'Mediciones: ninguna registrada.');
  lines.push('', 'Pregunta: ' + q, '', 'Indica fuentes y marca como incierto lo que no puedas respaldar.');
  return lines.join('\n');
}

/* ───── Historial ───── */
VIEWS.historial = () => {
  const f = S.histFilter;
  const list = D.sessions.filter(s => f === 'todos' || s.status === f);
  return `
  <div class="ph"><div><h1>Historial</h1><p>Todas las sesiones de diagnóstico. Retoma un caso donde lo dejaste.</p></div><span class="sp"></span>
    <div class="acts"><button class="btn primary" data-act="newDiag">${ic('plus')}Nuevo diagnóstico</button></div></div>
  <div class="chips" style="margin-bottom:14px">${[['todos', 'Todos'], ['abierto', 'Abiertos'], ['no-resuelto', 'No resueltos'], ['verificado', 'Verificados']].map(([k, t]) =>
    `<button class="fchip" data-act="hist" data-k="${k}" aria-pressed="${f === k}">${t} · ${k === 'todos' ? D.sessions.length : D.sessions.filter(s => s.status === k).length}</button>`).join('')}</div>
  <div class="card">${list.length ? `<table class="stack"><thead><tr><th>Caso</th><th>Máquina</th><th>Modo</th><th>Estado</th><th>Técnico</th><th>Actualizado</th></tr></thead><tbody>
    ${list.map(s => { const m = machine(s.machine); return `<tr class="click" data-act="openSession" data-id="${s.id}"><td><b>${esc(s.title)}</b></td><td>${esc(m.alias)} <span class="faint">· ${modelName(m.model)}</span></td><td>${esc(s.mode)}</td><td>${tag(s.status)}</td><td>${esc(s.tech)}</td><td class="nowrap faint">${esc(s.updated)}</td></tr>`; }).join('')}
  </tbody></table>` : empty('history', 'Sin sesiones en este filtro', 'Cambia el filtro o inicia un diagnóstico nuevo.')}</div>`;
};

/* ───── Informes ───── */
VIEWS.informes = () => {
  const s = session(S.report), m = machine(s.machine), mo = model(m.model);
  const done = s.status === 'verificado';
  return `
  <div class="ph"><div><h1>Informes</h1><p>Vista previa del informe de una sesión. Distingue lo realizado de lo sugerido y lo pendiente.</p></div><span class="sp"></span>
    <div class="acts"><button class="btn" data-act="copyReport">${ic('copy')}Copiar texto</button><button class="btn primary" data-act="exportPdf">${ic('backup')}Exportar PDF</button></div></div>
  <div class="split" style="grid-template-columns:260px minmax(0,1fr)">
    <aside class="pane card list">${D.sessions.map(x => `<button class="li" data-act="pickReport" data-id="${x.id}" style="${x.id === s.id ? 'background:var(--accent-soft)' : ''}"><span class="tx"><b>${esc(x.title)}</b><small>${esc(machine(x.machine).alias)} · ${esc(x.updated)}</small></span></button>`).join('')}</aside>
    <article class="paper" id="paper-report">
      <div class="ph2"><div><div style="display:flex;align-items:center;gap:8px;font-weight:700">${logo.replace('class="logo"', 'width="20" height="20"')}HeavyDiag AI</div><h1 style="margin-top:12px">${esc(s.title)}</h1><span style="color:#7a838d">Informe de diagnóstico · ${esc(s.updated)}</span></div>
        <span class="st ${done ? 'ok' : 'pd'}" style="font-size:12px;padding:3px 10px">${done ? 'Verificado por técnico' : 'Caso abierto'}</span></div>
      <div class="kv"><div><small>Máquina</small><b>${esc(m.alias)}</b></div><div><small>Modelo</small><b>CAT ${esc(mo.name)}</b></div><div><small>PIN / serie</small><b>${esc(m.pin)}</b></div>
        <div><small>Horómetro</small><b>${m.hours.toLocaleString('es')} h</b></div><div><small>Modo</small><b>${esc(s.mode)}</b></div><div><small>Técnico</small><b>${esc(s.tech)}</b></div></div>
      <h4>Pruebas</h4>
      <table><thead><tr><th>Prueba</th><th>Resultado</th><th>Estado</th></tr></thead><tbody>
        ${s.hyps.map((h, i) => `<tr><td>Comprobar: ${esc(h.t.toLowerCase())}</td><td>${done ? 'Causa confirmada en campo' : i === 0 ? 'En curso' : '—'}</td><td><span class="st ${done ? 'ok' : i === 0 ? 'pd' : 'sg'}">${done ? 'Realizada' : i === 0 ? 'Pendiente' : 'Sugerida'}</span></td></tr>`).join('')}
      </tbody></table>
      <h4>Evidencia documental</h4>
      ${s.evidence.length ? `<ul style="margin:0;padding-left:18px">${s.evidence.map(e => `<li>${esc(doc(e.doc).title)}, rev. ${esc(doc(e.doc).rev)}, pág. ${e.page}${e.warn ? ` — <i>${esc(e.warn)}</i>` : ''}</li>`).join('')}</ul>` : '<p style="margin:0;color:#7a838d">Sin referencias documentales.</p>'}
      <h4>Conclusión</h4>
      <p style="margin:0">${done ? `Causa confirmada por ${esc(s.tech)}: ${esc(s.hyps[0].t.toLowerCase())}.` : 'Sin conclusión. Las hipótesis listadas no constituyen un diagnóstico confirmado.'}</p>
      <div class="foot">Generado con HeavyDiag AI v0.1.1 (prototipo) · Datos de demostración ficticios · Las especificaciones deben verificarse contra el manual aplicable a la serie.</div>
    </article>
  </div>`;
};

/* ───── Configuración ───── */
VIEWS.configuracion = () => {
  const sw = (k, label, sub, color, icon) => `<div class="set-row"><span class="ic" style="background:${color}">${ic(icon)}</span><span class="tx"><b>${label}</b><small>${sub}</small></span>
    <button class="sw" role="switch" aria-checked="${!!S.settings[k]}" data-act="toggle" data-k="${k}" aria-label="${label}"></button></div>`;
  const row = (label, sub, color, icon, right) => `<div class="set-row"><span class="ic" style="background:${color}">${ic(icon)}</span><span class="tx"><b>${label}</b><small>${sub}</small></span>${right}</div>`;
  return `
  <div style="max-width:760px;margin:0 auto">
  <div class="ph"><div><h1>Configuración</h1><p>Biblioteca, respaldo, inteligencia artificial y privacidad.</p></div></div>
  <div class="set-g"><h3>Biblioteca y datos</h3><div class="card">
    ${row('Carpeta de la biblioteca', '<span class="mono">D:\\HeavyDiag\\Biblioteca</span>', '#3B82F6', 'folder', '<button class="btn sm" data-act="soon" data-k="Cambiar carpeta">Cambiar…</button>')}
    ${row('Base de datos', 'SQLite local · 6 documentos · 4 sesiones', '#6366F1', 'db', '<span class="tag ok">Íntegra</span>')}
    ${sw('ocr', 'OCR para escaneos', 'Reconocer texto en imágenes y PDF escaneados', '#14B8A6', 'doc')}
    ${row('Reindexar búsqueda', 'Reconstruye el índice de texto sin tocar los originales', '#64748B', 'refresh', '<button class="btn sm" data-act="reindex">Reindexar</button>')}
  </div></div>
  <div class="set-g"><h3>Respaldo</h3><div class="card">
    ${sw('backupAuto', 'Respaldo automático diario', 'Base, originales y metadatos con verificación de hashes', '#22A06B', 'backup')}
    ${row('Último respaldo', 'Hoy, 08:00 · 98,6 MB · hashes verificados', '#22A06B', 'checkc', '<button class="btn sm" data-act="backupNow">Respaldar ahora</button>')}
    ${row('Restaurar', 'Recupera una copia anterior', '#64748B', 'history', '<button class="btn sm" data-act="soon" data-k="Restaurar copia">Elegir copia…</button>')}
  </div></div>
  <div class="set-g"><h3>Inteligencia artificial</h3><div class="card">
    ${row('Modo del asistente', 'Desactivado, manual o en línea con API oficial', '#A855F7', 'sparkle', `<select class="inp" style="width:170px" id="aiSel">${[['none', 'Desactivado'], ['manual', 'Manual'], ['cloud', 'En línea (API)']].map(([k, t]) => `<option value="${k}" ${S.aiMode === k ? 'selected' : ''}>${t}</option>`).join('')}</select>`)}
    ${row('Clave de API', 'Se guarda en el Administrador de credenciales de Windows, nunca en archivos', '#A855F7', 'key', '<button class="btn sm" data-act="soon" data-k="Guardar clave en el almacén seguro">Configurar…</button>')}
    ${sw('consent', 'Pedir consentimiento antes de enviar', 'Muestra exactamente qué texto saldrá de esta computadora', '#F59E0B', 'shield')}
    ${row('IA local', 'Modelos sin internet', '#64748B', 'cpu', pend('v0.4'))}
  </div></div>
  <div class="set-g"><h3>Apariencia</h3><div class="card">
    ${row('Tema', 'Oscuro industrial o claro', '#334155', S.theme === 'dark' ? 'moon' : 'sun', `<div class="seg"><button data-act="theme" data-k="dark" aria-pressed="${S.theme === 'dark'}">Oscuro</button><button data-act="theme" data-k="light" aria-pressed="${S.theme === 'light'}">Claro</button></div>`)}
    ${sw('logs', 'Registro de auditoría', 'Guarda quién cambió una clasificación o cerró un caso', '#64748B', 'history')}
  </div></div>
  <div class="set-g"><h3>Acerca de</h3><div class="card">
    ${row('HeavyDiag AI', 'Versión 0.1.1 · prototipo de interfaz · Windows x64', '#F2BD2B', 'info', '')}
  </div></div>
  </div>`;
};
AFTER.configuracion = () => { $('#aiSel').addEventListener('change', e => { S.aiMode = e.target.value; store.set('aiMode', S.aiMode); shell(); toast('Modo del asistente actualizado'); }); };

/* ═════════════ Paleta de búsqueda universal ═════════════ */
let palSel = 0, palItems = [];
function paletteItems(q) {
  q = q.trim().toLowerCase();
  const m = (t) => !q || t.toLowerCase().includes(q);
  const out = [];
  ALLNAV.filter(([, t]) => m(t)).forEach(([k, t, i]) => out.push({ g: 'Ir a', icon: i, t, s: 'Módulo', run: () => go(k) }));
  D.machines.filter(x => m(x.alias + ' ' + model(x.model).name + ' ' + x.pin)).forEach(x => out.push({ g: 'Máquinas', icon: 'excavator', t: x.alias, s: `CAT ${model(x.model).name} · ${x.pin}`, run: () => { S.modelSel = x.model; S.modelOpenMobile = true; go('maquinaria'); } }));
  if (q.length > 1) D.pages.filter(p => (p.text + doc(p.doc).title).toLowerCase().includes(q)).slice(0, 5).forEach(p => out.push({ g: 'En documentos', icon: 'doc', t: doc(p.doc).title, s: `Pág. ${p.label} · ${p.text.slice(0, 80)}…`, run: () => { S.libQuery = q; S.libNode = 'todo'; go('biblioteca'); } }));
  else D.documents.slice(0, 3).forEach(d => out.push({ g: 'Documentos', icon: 'doc', t: d.title, s: `${d.kind} · ${d.pages} págs.`, run: () => openDoc(d.id, 1) }));
  D.codes.filter(c => q.length > 1 && m(c.code + ' ' + c.desc)).forEach(c => out.push({ g: 'Códigos', icon: 'barcode', t: c.code, s: c.desc, run: () => { S.dtcQuery = c.code; go('codigos'); } }));
  D.sessions.filter(s => m(s.title)).forEach(s => out.push({ g: 'Sesiones', icon: 'pulse', t: s.title, s: `${machine(s.machine).alias} · ${STATUS[s.status][1]}`, run: () => openSession(s.id) }));
  if (q && !out.length) out.push({ g: 'Sin resultados', icon: 'info', t: `Nada coincide con “${q}”`, s: 'Prueba con un modelo, síntoma o código', run: () => {} });
  return out;
}
function drawPalette() {
  const q = $('#palIn').value;
  palItems = paletteItems(q); palSel = Math.min(palSel, palItems.length - 1);
  let g = '';
  $('#palRes').innerHTML = palItems.map((it, i) => (it.g !== g ? `<div class="pg">${g = it.g}</div>` : '') +
    `<button class="po" data-i="${i}" aria-selected="${i === palSel}"><span class="ic">${ic(it.icon)}</span><span class="tx"><b>${hlp(it.t, q)}</b><small>${esc(it.s)}</small></span></button>`).join('');
  const sel = $('#palRes [aria-selected=true]'); sel && sel.scrollIntoView({ block: 'nearest' });
}
const hlp = (t, q) => { const s = esc(t); if (!q.trim()) return s; const i = t.toLowerCase().indexOf(q.trim().toLowerCase()); return i < 0 ? s : esc(t.slice(0, i)) + '<mark>' + esc(t.slice(i, i + q.trim().length)) + '</mark>' + esc(t.slice(i + q.trim().length)); };
function openPalette(q = '') {
  closeSheet(true);
  $('#scrim').hidden = false; $('#palette').hidden = false;
  requestAnimationFrame(() => { $('#scrim').classList.add('on'); $('#palette').classList.add('on'); });
  const inp = $('#palIn'); inp.value = q; palSel = 0; drawPalette(); setTimeout(() => inp.focus(), 30);
}
function closePalette() {
  const p = $('#palette'); if (p.hidden) return;
  p.classList.remove('on'); $('#scrim').classList.remove('on');
  setTimeout(() => { p.hidden = true; if (!$('#sheet').classList.contains('on')) $('#scrim').hidden = true; }, 220);
}

/* ═════════════ Hoja (modal en escritorio, deslizable en celular) ═════════════ */
let sheetStop = null;
function openSheet(title, body, foot = '') {
  closePalette();
  const sh = $('#sheet');
  sh.innerHTML = `<div class="grab" id="grab"></div><div class="sh" id="sheetHead"><h2>${title}</h2><button class="btn sm icon ghost" data-act="closeSheet" aria-label="Cerrar">${ic('x')}</button></div><div class="sb">${body}</div>${foot ? `<div class="sf">${foot}</div>` : ''}`;
  sh.hidden = false; $('#scrim').hidden = false;
  if (isMobile() && !reduce) {
    const h = sh.offsetHeight; sh.style.transform = `translateY(${h}px)`; sh.classList.add('on');
    requestAnimationFrame(() => $('#scrim').classList.add('on'));
    sheetStop && sheetStop();
    sheetStop = spring(h, 0, 0, y => sh.style.transform = `translateY(${y}px)`, null, { response: .38, damping: 1 });
    bindSheetDrag(sh);
  } else {
    sh.style.transform = '';
    requestAnimationFrame(() => { sh.classList.add('on'); $('#scrim').classList.add('on'); });
  }
}
function closeSheet(instant, v0 = 0) {
  const sh = $('#sheet'); if (sh.hidden) return;
  $('#scrim').classList.remove('on');
  const done = () => { sh.hidden = true; sh.classList.remove('on'); sh.style.transform = ''; if ($('#palette').hidden) $('#scrim').hidden = true; };
  if (instant) return done();
  if (isMobile() && !reduce) {
    const cur = new DOMMatrix(getComputedStyle(sh).transform).m42;
    sheetStop && sheetStop();
    sheetStop = spring(cur, sh.offsetHeight + 20, v0, y => sh.style.transform = `translateY(${y}px)`, done, { response: .3, damping: 1 });
  } else { sh.classList.remove('on'); setTimeout(done, 220); }
}
function bindSheetDrag(sh) {
  const zones = [$('#grab'), $('#sheetHead')];
  let st = null;
  const down = e => { if (e.target.closest('button')) return; e.currentTarget.setPointerCapture(e.pointerId); sheetStop && sheetStop();
    st = { y0: e.clientY, base: new DOMMatrix(getComputedStyle(sh).transform).m42, hist: [[e.clientY, e.timeStamp]] }; };
  const move = e => { if (!st) return; let y = st.base + e.clientY - st.y0;
    if (y < 0) y = -(Math.abs(y) * sh.offsetHeight * .55) / (sh.offsetHeight + .55 * Math.abs(y)); // rubber band
    sh.style.transform = `translateY(${y}px)`; st.hist.push([e.clientY, e.timeStamp]); if (st.hist.length > 5) st.hist.shift(); };
  const up = () => { if (!st) return; const h = st.hist, a = h[0], b = h[h.length - 1];
    const v = b[1] > a[1] ? (b[0] - a[0]) / (b[1] - a[1]) * 1000 : 0;
    const cur = new DOMMatrix(getComputedStyle(sh).transform).m42;
    st = null;
    if (cur + project(v) > sh.offsetHeight * .45) closeSheet(false, v);
    else { sheetStop = spring(cur, 0, v, y => sh.style.transform = `translateY(${y}px)`, null, { response: .35, damping: .85 }); } };
  zones.forEach(z => { z.addEventListener('pointerdown', down); z.addEventListener('pointermove', move); z.addEventListener('pointerup', up); z.addEventListener('pointercancel', up); });
}

/* ═════════════ Acciones ═════════════ */
function openSession(id) { S.session = id; S.diagTab = 'steps'; go('diagnostico'); }
function openDoc(id, page) {
  const d = doc(id);
  if (d.id === 'd2') { S.diagram.page = Math.max(1, Math.min(4, +page || 2)); closeSheet(true); go('diagramas'); return; }
  openSheet(esc(d.title), `
    <div style="display:flex;gap:14px;align-items:center;margin-bottom:14px">${docIcon(d)}<div><div class="chips">${tag(d.status)}<span class="tag">Rev. ${esc(d.rev)}</span><span class="tag">${esc(d.lang)}</span></div>
      <div class="faint" style="font-size:12.5px;margin-top:6px">${esc(d.kind)} · ${d.pages} páginas · ${esc(d.size)}</div></div></div>
    <div style="aspect-ratio:1/1.3;max-height:340px;margin:0 auto;border-radius:6px;background:#fbfbf8;color:#1d232a;padding:22px;font-size:11px;line-height:1.6;box-shadow:0 10px 30px rgba(0,0,0,.3);overflow:hidden">
      <b style="font-size:13px">${esc(d.title)}</b><div style="color:#7a838d;margin-bottom:10px">Página ${esc(page)} · documento sintético</div>
      ${(D.pages.find(p => p.doc === id && p.page == page) || D.pages.find(p => p.doc === id) || { text: 'Vista previa de la página original. En la app real se abre el PDF con zoom y navegación.' }).text}
      ${'<div style="height:6px;background:#e7e9ec;border-radius:3px;margin-top:8px"></div>'.repeat(9)}
    </div>
    <p class="faint mono" style="font-size:11px;margin:12px 0 0">SHA-256 ${esc(d.hash)}</p>`,
    `${d.status !== 'validado' ? `<button class="btn" data-act="classify" data-id="${d.id}">${ic('edit')}Clasificar</button>` : ''}<button class="btn primary" data-act="closeSheet">Listo</button>`);
}
function classifySheet(d, q) {
  const name = d ? d.title : q.name;
  openSheet('Corregir clasificación', `
    <p class="muted" style="margin-top:0">${esc(name)}</p>
    <div class="form">
      <label>Modelo(s) aplicables<select class="inp" id="cModel">${D.models.map(m => `<option value="${m.id}" ${d && d.models[0] === m.id ? 'selected' : ''}>CAT ${esc(m.name)}</option>`).join('')}<option value="multi">Varios modelos</option><option value="">Desconocido</option></select></label>
      <label>Tipo de documento<select class="inp">${['Operación y mantenimiento', 'Servicio', 'Esquema eléctrico', 'Esquema hidráulico', 'Boletín técnico', 'Códigos de diagnóstico', 'Imagen / foto'].map(k => `<option ${d && d.kind === k ? 'selected' : ''}>${k}</option>`).join('')}</select></label>
      <label>Rango de serie (opcional)<input class="inp" placeholder="Solo si el documento lo indica"></label>
      <label>Evidencia<select class="inp"><option>Texto de la portada o primera página</option><option>Tabla de aplicabilidad del documento</option><option>Criterio del técnico</option></select></label>
      <div class="noev">${ic('info')}<span>El original no se modifica. Se guarda la corrección, quién la hizo y se reindexa solo este documento.</span></div>
    </div>`,
    `<button class="btn" data-act="closeSheet">Cancelar</button><button class="btn primary" data-act="saveClass" data-id="${d ? d.id : ''}" data-q="${q ? q.id : ''}">${ic('check')}Guardar</button>`);
}

const ACT = {
  palette: () => openPalette(),
  collapse: () => { S.collapsed = !S.collapsed; store.set('collapsed', S.collapsed); shell(); },
  device: b => { S.device = b.dataset.k; store.set('device', S.device); closeSheet(true); render(); },
  more: () => openSheet('Más', `<div class="card list">${ALLNAV.filter(([k]) => !TABS.some(t => t[0] === k)).map(([k, t, i]) =>
      `<button class="li" data-go="${k}"><span class="ic">${ic(i)}</span><span class="tx"><b>${t}</b></span>${ic('chev')}</button>`).join('')}</div>`),
  pickMachine: () => openSheet('Máquina activa', `<p class="muted" style="margin-top:0">El contexto se conserva al cambiar de módulo.</p><div class="card list">${D.machines.map(x => { const mm = model(x.model); return `
      <button class="li" data-act="setMachine" data-id="${x.id}"><span class="thumb" style="width:58px;height:40px;border-radius:8px;background:linear-gradient(160deg,#2f3946,#1a2029);display:grid;place-items:center;overflow:hidden">${excavator(mm.tint, mm.shade)}</span>
      <span class="tx"><b>${esc(x.alias)}</b><small>CAT ${esc(mm.name)} · ${esc(x.pin)} · ${esc(x.site)}</small></span>${x.id === S.machine ? ic('check') : ''}</button>`; }).join('')}</div>`,
    `<button class="btn" data-act="addMachine">${ic('plus')}Agregar máquina</button>`),
  setMachine: b => { S.machine = b.dataset.id; store.set('machine', S.machine); closeSheet(); render(); toast('Máquina activa: ' + machine(S.machine).alias); },
  newDiag: () => openSheet('Nuevo diagnóstico', `
    <div class="form">
      <label>Máquina<select class="inp">${D.machines.map(x => `<option ${x.id === S.machine ? 'selected' : ''}>${esc(x.alias)} · CAT ${esc(model(x.model).name)}</option>`).join('')}</select></label>
      <label>¿Cómo empiezas?<div class="seg" style="width:100%"><button style="flex:1;justify-content:center" aria-pressed="true">Síntoma</button><button style="flex:1;justify-content:center" aria-pressed="false">Código</button><button style="flex:1;justify-content:center" aria-pressed="false">Ambos</button></div></label>
      <label>Describe lo que pasa<textarea class="inp" placeholder="Ej. El monitor no enciende al girar la llave; el motor arranca normal."></textarea></label>
      <label class="check"><input type="checkbox" checked> Buscar en la biblioteca documentos aplicables a este modelo</label>
    </div>`, `<button class="btn" data-act="closeSheet">Cancelar</button><button class="btn primary" data-act="startDiag">${ic('pulse')}Comenzar</button>`),
  startDiag: () => { closeSheet(true); openSession('s1'); toast('Sesión creada (en el prototipo se abre el caso de ejemplo)'); },
  openSession: b => { closeSheet(true); openSession(b.dataset.id); },
  openModel: b => { S.modelSel = b.dataset.id; S.modelOpenMobile = true; S.modelTab = 'resumen'; go('maquinaria'); },
  selModel: b => { S.modelSel = b.dataset.id; S.modelOpenMobile = true; S.modelTab = 'resumen'; render(); },
  backModels: () => { S.modelOpenMobile = false; render(); },
  modelTab: b => { S.modelTab = b.dataset.k; render(); },
  mFilter: b => { S.mFilter = b.dataset.k; render(); },
  addModel: () => openSheet('Agregar modelo', `<div class="form"><label>Fabricante<select class="inp"><option>Caterpillar</option><option disabled>Otras marcas — próximamente</option></select></label>
      <label>Modelo<input class="inp" placeholder="Ej. 336D"></label><label>Tipo<select class="inp"><option>Excavadora hidráulica</option><option>Cargador frontal</option><option>Tractor de cadenas</option><option>Motoniveladora</option></select></label>
      <div class="noev">${ic('info')}<span>También se crea solo cuando importas un documento con evidencia clara del modelo.</span></div></div>`,
    `<button class="btn" data-act="closeSheet">Cancelar</button><button class="btn primary" data-act="fakeSave">Guardar</button>`),
  addMachine: () => openSheet('Agregar máquina', `<div class="form"><label>Modelo<select class="inp">${D.models.map(m => `<option>CAT ${esc(m.name)}</option>`).join('')}</select></label>
      <label>Nombre o número interno<input class="inp" placeholder="Ej. Excavadora 12"></label><label>PIN / número de serie<input class="inp" placeholder="Tal como aparece en la placa"></label>
      <label>Ubicación<input class="inp" placeholder="Obra, taller…"></label></div>`,
    `<button class="btn" data-act="closeSheet">Cancelar</button><button class="btn primary" data-act="fakeSave">Guardar</button>`),
  fakeSave: () => { closeSheet(); toast('Guardado (simulado en el prototipo)'); },
  libNode: b => { S.libNode = b.dataset.node; if (S.view !== 'biblioteca') { S.libQuery = ''; go('biblioteca'); } else render(); },
  libTry: b => { S.libQuery = b.dataset.q; render(); },
  openDoc: b => openDoc(b.dataset.id, b.dataset.page),
  classify: b => { const d = b.dataset.id ? doc(b.dataset.id) : null; const q = b.dataset.q ? S.queue.find(x => x.id == b.dataset.q) : null; classifySheet(d, q); },
  saveClass: b => {
    if (b.dataset.id) { const d = doc(b.dataset.id); const v = $('#cModel').value; d.models = v === 'multi' ? D.models.map(m => m.id) : v ? [v] : []; d.status = v ? 'validado' : 'desconocido'; if (d.kind === 'Sin clasificar') d.kind = 'Manual'; }
    if (b.dataset.q) { const q = S.queue.find(x => x.id == b.dataset.q); if (q) { const v = $('#cModel').value; q.cand.model = v ? modelName(v === 'multi' ? 'cat-329e' : v) : 'Desconocido'; q.cand.ev = 'corregido por el técnico'; q.accepted = true; } }
    closeSheet(); render(); toast('Clasificación guardada y documento reindexado');
  },
  pickFiles: () => $('#fileIn').click(),
  pickFolder: () => $('#dirIn').click(),
  demoFiles,
  cancel: b => { const q = S.queue.find(x => x.id == b.dataset.id); if (q) { q.state = 'error'; q.error = 'Cancelado por el usuario.'; render(); } },
  retry: b => { const q = S.queue.find(x => x.id == b.dataset.id); if (q) { Object.assign(q, { state: 'run', step: 0, error: '', started: false }); render(); qChain = qChain.then(() => processItem(q)); } },
  dismiss: b => { S.queue = S.queue.filter(x => x.id != b.dataset.id); render(); },
  accept: b => { const q = S.queue.find(x => x.id == b.dataset.id); q.accepted = true; render(); toast('Documento agregado a la biblioteca'); },
  clearQueue: () => { S.queue = S.queue.filter(q => q.state === 'run'); render(); },
  diagTab: b => { S.diagTab = b.dataset.k; render(); },
  mode: b => { session(S.session).mode = b.dataset.k; render(); },
  saveMeasure: () => { const v = $('#mval').value.trim(); if (!v) { $('#mval').focus(); return toast('Escribe el valor medido', 'warn'); }
    S.measures.push({ v, u: $('#munit').value, at: new Date().toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' }) }); render(); toast('Medición registrada en la sesión'); },
  sendNote: () => { const n = $('#note'); if (!n.value.trim()) return; toast('Observación agregada a la sesión'); n.value = ''; },
  toReport: () => { S.report = S.session; go('informes'); },
  zoom: b => { S.diagram.zoom = Math.min(4, Math.max(.2, S.diagram.zoom * (b.dataset.k > 0 ? 1.25 : .8))); applyPaper(); },
  rotate: () => { S.diagram.rot = (S.diagram.rot + 90) % 360; applyPaper(); },
  fit: () => { S.diagram.fitted = false; S.diagram.x = S.diagram.y = 0; S.diagram.rot = 0; fitPaper(); },
  dpage: b => { S.diagram.page = +b.dataset.k; render(); },
  trace: () => toast('Trazado automático de circuitos: llegará en la versión 0.3', 'warn'),
  aiMode: b => { S.aiMode = b.dataset.k; store.set('aiMode', S.aiMode); S.manualDraft = ''; render(); },
  aiSend: () => {
    const q = $('#aiq'); const t = q.value.trim(); if (!t) { q.focus(); return; }
    const payload = aiContext(t);
    if (S.aiMode === 'manual') { S.chat.push({ who: 'me', t }); S.manualDraft = payload; render(); return; }
    openSheet('Revisar antes de enviar', `<p class="muted" style="margin-top:0">Este es <b>todo</b> el texto que saldrá de tu computadora hacia el proveedor configurado:</p>
      <pre style="margin:0;padding:12px;border-radius:10px;background:var(--bg);border:1px solid var(--line);font:12px/1.55 var(--mono);white-space:pre-wrap;color:var(--ink-2)">${esc(payload)}</pre>`,
      `<button class="btn" data-act="closeSheet">No enviar</button><button class="btn primary" data-act="aiConfirm" data-q="${esc(t)}">${ic('send')}Enviar</button>`);
  },
  aiConfirm: b => { closeSheet(); S.chat.push({ who: 'me', t: b.dataset.q }); S.chat.push({ who: 'ai', t: 'Respuesta simulada del prototipo: revisaría primero la alimentación y la masa del monitor, citando el esquema eléctrico (pág. E-2). No hay valor de tensión documentado para esta serie, así que no propongo uno.' }); render(); },
  copyDraft: async () => { try { await navigator.clipboard.writeText(S.manualDraft); toast('Consulta copiada. Pégala en ChatGPT.'); } catch { toast('No se pudo copiar: selecciona el texto manualmente', 'warn'); } },
  savePaste: () => { const t = $('#paste').value.trim(); if (!t) return toast('Pega primero la respuesta', 'warn'); S.chat.push({ who: 'ai', ext: true, t }); S.manualDraft = ''; render(); toast('Respuesta guardada como “no verificada”'); },
  dtcMod: b => { S.dtcModule = b.dataset.k; render(); },
  soon: b => toast((b.dataset.k || 'Esta función') + ': disponible en la app de Windows', 'warn'),
  hist: b => { S.histFilter = b.dataset.k; render(); },
  pickReport: b => { S.report = b.dataset.id; render(); },
  copyReport: async () => { try { await navigator.clipboard.writeText($('#paper-report').innerText); toast('Texto del informe copiado'); } catch { toast('No se pudo copiar', 'warn'); } },
  exportPdf: () => toast('Exportar PDF llegará con la app de Windows (v0.1.1)', 'warn'),
  toggle: b => { const k = b.dataset.k; S.settings[k] = !S.settings[k]; store.set('settings', S.settings); b.setAttribute('aria-checked', S.settings[k]); },
  theme: b => { S.theme = b.dataset.k; store.set('theme', S.theme); render(); },
  reindex: () => toast('Índice reconstruido (simulado): 6 documentos, 8 páginas'),
  backupNow: () => toast('Respaldo creado y hashes verificados (simulado)'),
  closeSheet: () => closeSheet(),
  win: () => toast('Controles de ventana: funcionarán en la app de Windows', 'warn')
};

/* ═════════════ Eventos globales ═════════════ */
document.addEventListener('click', e => {
  const po = e.target.closest('.po');
  if (po) { const it = palItems[+po.dataset.i]; closePalette(); it && it.run(); return; }
  const g = e.target.closest('[data-go]');
  if (g) { e.preventDefault(); closeSheet(true); closePalette(); go(g.dataset.go); return; }
  const a = e.target.closest('[data-act]');
  if (a) { const k = a.dataset.act; ACT[k] && ACT[k](a); }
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
$('#palIn').addEventListener('input', () => { palSel = 0; drawPalette(); });
addEventListener('online', shell); addEventListener('offline', shell);
addEventListener('hashchange', () => { const v = location.hash.slice(1); if (v && v !== S.view && TITLES[v]) go(v); });
let lastMobile = null;
new ResizeObserver(() => { const m = isMobile(); if (m !== lastMobile) { lastMobile = m; render(); } }).observe($('#app'));

const start = location.hash.slice(1);
S.view = TITLES[start] ? start : 'inicio';
render();
}
