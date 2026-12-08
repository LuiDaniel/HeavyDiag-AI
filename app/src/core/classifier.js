'use strict';
/* Clasificación por contenido (fase 03). Funciones puras: reciben el texto de las páginas
   y devuelven candidatos con evidencia (página + cita literal), método y fuerza.

   Reglas del kit que se respetan aquí:
   - Nunca inventar: todo candidato cita la línea del documento de donde sale.
   - Nunca inferir una serie a partir del nombre comercial: solo se proponen series escritas
     explícitamente en el documento, y quedan pendientes de confirmación.
   - Alta automática de un modelo nuevo solo con evidencia explícita en la portada
     (fabricante + tipo de equipo + modelo).

   Fuerza:  débil = nombre de archivo · media = mencionado en la portada ·
            fuerte = identificación explícita (tipo de equipo + modelo) o tabla de aplicabilidad. */

const VERSION = 'clasificador-1';
const COVER_PAGES = 3;   // páginas con texto que cuentan como portada / primeras páginas

/** Quita acentos sin cambiar la longitud (un carácter por carácter) para poder citar el original. */
const fold = s => Array.from(String(s), ch => ch.normalize('NFD')[0]).join('');
const low = s => fold(s).toLowerCase();
const quote = s => String(s).replace(/\s+/g, ' ').trim().slice(0, 160);

/* ── Tipos de documento ── (orden: lo más específico primero) */
const KIND_RULES = [
  ['esquema_electrico', /esquema(s)? electric|diagrama(s)? electric|electrical schematic|wiring (diagram|schematic)/],
  ['esquema_hidraulico', /esquema(s)? hidraulic|diagrama(s)? hidraulic|hydraulic (system )?schematic/],
  ['codigos', /codigos? de (diagnostico|falla|evento|error)|diagnostic (trouble )?codes?|fault codes?|event codes?/],
  ['boletin', /boletin|bulletin|service letter|carta de servicio|instruccion especial|special instruction/],
  ['servicio', /manual de (servicio|taller|reparacion)|service manual|repair manual|pruebas y ajustes|testing and adjusting|localizacion y solucion de (fallas|problemas|averias)|troubleshooting|funcionamiento de sistemas|systems operation|desarmado y armado|disassembly and assembly/],
  ['operacion_mantenimiento', /manual de operacion y mantenimiento|operation (and|&) maintenance manual|manual del operador|operator'?s manual|operation manual/]
];

/* ── Tipos de equipo (para identificar modelos explícitos) ── */
const EQUIPMENT = [
  ['Excavadora hidráulica', 'excavadoras? hidraulicas?|excavadoras?|hydraulic excavators?|excavators?'],
  ['Cargador frontal', 'cargador(es)? (de ruedas|frontal(es)?)|wheel loaders?'],
  ['Tractor de cadenas', 'tractor(es)? de cadenas|track[- ]type tractors?|bulldozers?'],
  ['Motoniveladora', 'motoniveladoras?|motor graders?'],
  ['Retroexcavadora', 'retroexcavadoras?|backhoe loaders?'],
  ['Camión articulado', 'camion(es)? articulados?|articulated trucks?']
];
const EQUIP_ANY = new RegExp(`(?<![a-z])(${EQUIPMENT.map(e => e[1]).join('|')})(?![a-z])`, 'g');
const equipType = phrase => (EQUIPMENT.find(([, re]) => new RegExp(`^(${re})$`).test(phrase)) || [])[0];

/* ── Fabricantes conocidos (solo para reconocerlos cuando aparecen escritos) ── */
const MAKERS = ['Caterpillar', 'Komatsu', 'Volvo', 'John Deere', 'Hitachi', 'Liebherr', 'Doosan', 'Develon', 'Hyundai',
  'Kobelco', 'Sany', 'XCMG', 'Kubota', 'Takeuchi', 'Bobcat', 'JCB', 'New Holland', 'Case', 'LiuGong', 'Link-Belt', 'Hidromek'];

/** Token de modelo: letras opcionales + 2–4 dígitos + letras de variante (ej. 329E, 320C L, SX-900). */
const MODEL_TOKEN = /^([A-Z]{0,3}-?\d{2,4}[A-Z]{0,2}(?:[ -](?:L|LC|LN|NL|ME))?)(?![A-Za-z0-9])/;
const validModelToken = t => /\d/.test(t) && (/[A-Z]/.test(t) || t.replace(/\D/g, '').length >= 3) && !/^(19|20)\d\d$/.test(t);

/** Expresión para encontrar un modelo ya registrado, tolerante a espacios y guiones ("320C L" = "320CL" = "320C-L"). */
function modelRegex(name) {
  const parts = low(name).match(/[a-z]+|\d+/g) || [];
  if (!parts.length) return null;
  return new RegExp(`(?<![a-z0-9])${parts.join('[\\s-]*')}(?![a-z0-9])`);
}

const lines = text => String(text || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean);

/** Etiqueta impresa de la página (número al pie o encabezado), si se reconoce. */
function printedLabel(text) {
  const ls = lines(text);
  const pool = [...ls.slice(-3).reverse(), ...ls.slice(0, 2)];
  for (const l of pool) {
    let m = l.match(/^(?:p[aá]gina|page|p[aá]g\.?)\s*([A-Z]{0,3}-?\d{1,4})$/i);
    if (m) return m[1];
    m = l.match(/^([A-Z]{1,3}-\d{1,4}|\d{1,4})$/);
    if (m) return m[1];
  }
  return null;
}

/** Idioma por palabras frecuentes. Devuelve { lang, strength } o null si no hay texto suficiente. */
const STOP = {
  es: ['de', 'la', 'el', 'los', 'las', 'y', 'en', 'que', 'para', 'con', 'del', 'se', 'por', 'una', 'un', 'no', 'es', 'al', 'su', 'lo'],
  en: ['the', 'and', 'of', 'to', 'in', 'for', 'with', 'is', 'on', 'be', 'this', 'that', 'are', 'from', 'as', 'or', 'by', 'not', 'it', 'an'],
  pt: ['de', 'da', 'do', 'os', 'as', 'e', 'em', 'que', 'para', 'com', 'nao', 'uma', 'um', 'ao', 'dos', 'das', 'na', 'no', 'pelo', 'se']
};
function detectLanguage(text) {
  const words = low(text).match(/[a-z]+/g) || [];
  if (words.length < 25) return null;
  const score = Object.fromEntries(Object.entries(STOP).map(([k, list]) => { const set = new Set(list); return [k, words.filter(w => set.has(w)).length]; }));
  // "de/que/para" son comunes a es y pt: se desempata con palabras propias de cada idioma
  score.es += words.filter(w => ['el', 'los', 'las', 'del', 'y', 'una', 'por', 'su'].includes(w)).length;
  score.pt += words.filter(w => ['da', 'do', 'os', 'nao', 'em', 'dos', 'das', 'pelo', 'na'].includes(w)).length;
  const ranked = Object.entries(score).sort((a, b) => b[1] - a[1]);
  const [best, second] = ranked;
  if (best[1] < 5) return null;
  const ratio = best[1] / Math.max(1, second[1]);
  if (ratio < 1.3) return null;
  return { lang: best[0], strength: ratio >= 2 && best[1] >= 12 ? 'fuerte' : 'media' };
}

/** Divide el texto de una página en fragmentos para el índice (≈ maxLen caracteres, cortando en saltos de línea). */
function chunkText(text, maxLen = 900) {
  const out = [];
  const t = String(text || '');
  let start = 0;
  while (start < t.length) {
    let end = Math.min(t.length, start + maxLen);
    if (end < t.length) {
      const nl = t.lastIndexOf('\n', end);
      const dot = t.lastIndexOf('. ', end);
      const cut = nl > start + maxLen * 0.4 ? nl : dot > start + maxLen * 0.4 ? dot + 1 : end;
      end = cut;
    }
    const piece = t.slice(start, end).trim();
    if (piece) out.push({ text: piece, start, end });
    start = end;
    while (start < t.length && /\s/.test(t[start])) start++;
  }
  return out;
}

/**
 * Clasifica un documento a partir de sus primeras páginas con texto.
 * @param {object} input
 * @param {{index:number, text:string, source:string, label?:string}[]} input.pages
 * @param {{id:string, name:string, manufacturer:string}[]} input.models   modelos registrados
 * @param {string[]} input.manufacturers  fabricantes registrados
 */
function classify({ pages, models = [], manufacturers = [] }) {
  const withText = pages.filter(p => (p.text || '').replace(/\s/g, '').length >= 20);
  const cover = withText.slice(0, COVER_PAGES);
  const method = p => (p.source === 'ocr' ? 'ocr' : 'texto_portada');
  const out = { version: VERSION, kind: null, title: null, language: null, publication: null, revision: null,
    models: [], newModels: [], serials: [], manufacturer: null };

  // Tipo y título: primera línea de la portada con una frase de tipo de documento
  for (const p of cover) {
    for (const l of lines(p.text)) {
      const rule = KIND_RULES.find(([, re]) => re.test(low(l)));
      if (rule) { out.kind = { value: rule[0], page: p.index, text: quote(l), method: method(p), strength: 'media' }; if (l.length <= 120) out.title = quote(l); break; }
    }
    if (out.kind) break;
  }

  // Idioma: sobre todo el texto disponible de las primeras páginas
  const sample = withText.slice(0, 6).map(p => p.text).join('\n');
  const lang = detectLanguage(sample);
  if (lang) out.language = { value: lang.lang, page: withText[0].index, text: null, method: 'regla', strength: lang.strength };

  // Fabricante escrito en la portada
  for (const p of cover) {
    for (const l of lines(p.text)) {
      const lab = l.match(/^(?:fabricante|manufacturer|marca|brand)\s*[:：]\s*(.{2,60})$/i);
      if (lab) { out.manufacturer = { value: lab[1].trim(), page: p.index, text: quote(l) }; break; }
      const known = [...manufacturers, ...MAKERS].find(mk => new RegExp(`(?<![A-Za-z])${mk.replace(/[-]/g, '[- ]?')}(?![A-Za-z])`, 'i').test(fold(l)));
      if (known) { out.manufacturer = { value: manufacturers.find(m => low(m) === low(known)) || known, page: p.index, text: quote(l) }; break; }
    }
    if (out.manufacturer) break;
  }

  // Publicación y revisión
  for (const p of cover) {
    for (const l of lines(p.text)) {
      const f = fold(l);
      let m = f.match(/(?:publicacion|publication|formulario|form|numero de medio|media number)\s*(?:n[o°º.]*\s*|number\s*|numero\s*)?[:#]?\s*([A-Z]{2,6}\d{3,6})(?:-(\d{1,3}))?\b/i)
        || f.match(/(?<![A-Za-z0-9])([A-Z]{4}\d{4})-(\d{2})(?![A-Za-z0-9])/);
      if (m && !out.publication) {
        out.publication = { value: m[1].toUpperCase(), page: p.index, text: quote(l), method: method(p), strength: 'media' };
        if (m[2]) out.revision = { value: m[2], page: p.index, text: quote(l), method: method(p), strength: 'media' };
      }
      m = f.match(/(?:revision|rev\.|edicion|edition)\s*(?:n[o°º.]*\s*)?[:#]?\s*(\d{1,3}|[A-Z]\d?)(?![A-Za-z0-9])/i);
      if (m && !out.revision) out.revision = { value: m[1].toUpperCase(), page: p.index, text: quote(l), method: method(p), strength: 'media' };
    }
  }

  // Modelos registrados mencionados en la portada; fuerza según el contexto de la línea
  const applicLine = l => /(aplica(ble)?s? (a|para)|aplicabilidad|applicab|maquinas cubiertas|machines? covered|modelos?\s*:|models?\s*:|se aplica)/.test(low(l));
  for (const m of models) {
    const re = modelRegex(m.name);
    if (!re) continue;
    let best = null;
    for (const p of cover) {
      const ls = lines(p.text);
      ls.forEach((l, i) => {
        if (!re.test(low(l))) return;
        const ctx = [ls[i - 1], l, ls[i - 2]].filter(Boolean);
        let strength = 'media', how = method(p);
        if (ctx.some(applicLine)) { strength = 'fuerte'; how = 'tabla_aplicabilidad'; }
        else {
          // tipo de equipo justo antes o después del modelo en la misma línea
          const L = low(l), mm = L.match(re), at = mm.index;
          const before = L.slice(Math.max(0, at - 40), at), after = L.slice(at + mm[0].length, at + mm[0].length + 40);
          if (new RegExp(`(${EQUIPMENT.map(e => e[1]).join('|')})\\s*(modelo\\s*)?$`).test(before.trim() + ' ') ||
              new RegExp(`^\\s*(${EQUIPMENT.map(e => e[1]).join('|')})`).test(after)) strength = 'fuerte';
        }
        const cand = { value: m.id, name: m.name, page: p.index, text: quote(l), method: how, strength };
        if (!best || (best.strength !== 'fuerte' && strength === 'fuerte')) best = cand;
      });
    }
    if (best) out.models.push(best);
  }

  // Modelos NO registrados escritos explícitamente con su tipo de equipo ("Excavadora hidráulica SX-900")
  const known = new Set(models.map(m => low(m.name).replace(/[^a-z0-9]/g, '')));
  for (const p of cover) {
    for (const l of lines(p.text)) {
      const f = fold(l), L = f.toLowerCase();
      for (const mt of L.matchAll(EQUIP_ANY)) {
        const type = equipType(mt[1]);
        const afterRaw = f.slice(mt.index + mt[0].length).replace(/^\s+(?:modelo|model)?\s*/i, '');
        const beforeRaw = f.slice(0, mt.index).trimEnd();
        let tok = (afterRaw.match(MODEL_TOKEN) || [])[1];
        if (!tok) { const b = beforeRaw.match(/([A-Z]{0,3}-?\d{2,4}[A-Z]{0,2}(?:[ -](?:L|LC|LN|NL|ME))?)$/); tok = b && b[1]; }
        if (!tok || !validModelToken(tok)) continue;
        const name = tok.trim();
        if (known.has(low(name).replace(/[^a-z0-9]/g, ''))) continue;
        if (out.newModels.some(n => n.name === name)) continue;
        out.newModels.push({ name, type, page: p.index, text: quote(l), method: method(p), strength: 'fuerte' });
      }
    }
  }

  // Series escritas explícitamente (nunca deducidas del modelo): "PRB00001-UP", "DKY1-ARRIBA", "ABC00001-02500"
  for (const p of cover) {
    for (const l of lines(p.text)) {
      const f = fold(l);
      for (const m of f.matchAll(/(?<![A-Za-z0-9])([A-Z]{2,4}\d?)(\d{1,5})\s*-\s*(UP|ARRIBA|EN ADELANTE)(?![A-Za-z0-9])|(?<![A-Za-z0-9])([A-Z]{3})(\d{5})\s*-\s*(\d{5})(?![A-Za-z0-9])/g)) {
        const value = m[0].replace(/\s+/g, '');
        if (!out.serials.some(s => s.value === value)) out.serials.push({ value, page: p.index, text: quote(l), method: method(p), strength: applicLine(l) ? 'fuerte' : 'media' });
      }
    }
  }
  return out;
}

/** Compara etiquetas de revisión ("02" < "10", "A" < "B"). Devuelve null si no son comparables. */
function compareRevisions(a, b) {
  if (!a || !b) return null;
  const na = /^\d+$/.test(a), nb = /^\d+$/.test(b);
  if (na && nb) return Number(a) - Number(b);
  if (!na && !nb) return a.localeCompare(b, 'es', { numeric: true });
  return null;
}

module.exports = { classify, detectLanguage, printedLabel, chunkText, compareRevisions, modelRegex, fold, VERSION };
