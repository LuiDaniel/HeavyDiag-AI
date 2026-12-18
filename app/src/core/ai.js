'use strict';
/* Asistente con IA (fase 05).
   Reglas:
   - Nada sale de la computadora sin una vista previa que el técnico aprueba (T14). Se envía EXACTAMENTE el texto
     mostrado: la vista previa se congela con su proveedor, modelo y servidor.
   - Las claves viven en el Administrador de credenciales de Windows; nunca en la base, el registro ni los errores (T14).
   - Sin IA configurada, o sin clave, la app sigue funcionando y el modo manual está disponible (T13).
   - Recuperación limitada: máximo 3 fragmentos literales de los manuales, con documento, revisión y página.
     Sin fragmentos aplicables la IA debe decir que falta evidencia; los valores que no aparecen en los fragmentos se marcan (T15).
   - Toda respuesta queda como “no verificada” hasta que el técnico la confirme en campo. */
const crypto = require('node:crypto');
const { uuid, now, tx } = require('./db');
const providers = require('./ai-providers');
const { PROVIDERS } = providers;

const MODES = ['none', 'manual', 'api'];
const MAX_FRAGMENTS = 3;
const PREVIEW_TTL_MS = 30 * 60 * 1000;

const SYSTEM_PROMPT = [
  'Eres el asistente de diagnóstico de maquinaria pesada de HeavyDiag AI. Ayudas a un técnico de campo.',
  'Responde en español, claro y por pasos cortos.',
  'Los únicos datos técnicos confiables son los fragmentos de manual marcados [F1], [F2] o [F3] en la consulta. Usa solo esos fragmentos para valores, especificaciones, procedimientos y significados de códigos.',
  'Cita el fragmento después de cada dato que tomes de él, por ejemplo: “Comprobar la presión piloto con el motor apagado [F2]”. No cites fragmentos que no existan.',
  'Si los fragmentos no contienen lo que se pregunta, escribe “Sin evidencia en los manuales indexados” y no inventes valores, números de pieza, códigos ni procedimientos.',
  'Puedes proponer comprobaciones generales de diagnóstico, pero márcalas como “Sugerencia general (sin fuente)”.',
  'Recuerda seguir las condiciones de seguridad del manual aplicable antes de medir o desarmar.'
].join('\n');

const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const clip = (s, n) => { s = String(s ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };

/** Etiqueta legible de un fragmento: documento, revisión y página impresa/del PDF. */
function fragmentLabel(f) {
  const page = f.printedLabel && f.printedLabel !== String(f.page) ? `página ${f.printedLabel} (pág. ${f.page} del archivo)` : `página ${f.page}`;
  const ocr = f.textSource === 'ocr' ? ` · texto por OCR${f.ocrConfidence != null ? ` ${Math.round(f.ocrConfidence)} %` : ''}` : '';
  return `«${f.title}»${f.revisionLabel ? ` · rev. ${f.revisionLabel}` : ''} · ${page}${ocr}`;
}

/** Números con unidad técnica en un texto (para detectar valores que la IA no tomó de los fragmentos). */
const UNIT = '(?:mV|V|mA|A|kΩ|Ω|ohm(?:s|ios)?|kPa|MPa|bar|psi|°\\s?C|°\\s?F|rpm|r\\/min|N·m|Nm|lb·ft|l\\/min|L\\/min|gpm|mm|cm|kg|lb|ml|L|l|%|Hz|s|h)';
const VALUE_RE = new RegExp(`(\\d+(?:[.,]\\d+)?)\\s?${UNIT}(?![\\p{L}\\d])`, 'gu');
const normNum = s => s.replace(',', '.').replace(/^0+(?=\d)/, '').replace(/\.0+$/, '');
function valuesIn(text) {
  const out = [];
  for (const m of String(text || '').matchAll(VALUE_RE)) out.push({ raw: m[0].trim(), num: normNum(m[1]) });
  return out;
}

/** Revisa la respuesta: citas válidas, citas inexistentes y valores con unidad que no aparecen en ningún fragmento. */
function checkAnswer(answer, fragments) {
  const cited = new Set(), unknown = new Set();
  for (const m of String(answer).matchAll(/\[F(\d+)\]/gi)) {
    const n = Number(m[1]);
    (fragments.some(f => f.n === n) ? cited : unknown).add(n);
  }
  const known = new Set();
  for (const f of fragments) for (const v of valuesIn(f.text)) known.add(v.num);
  for (const f of fragments) for (const m of String(f.text).matchAll(/\d+(?:[.,]\d+)?/g)) known.add(normNum(m[0]));
  const unsupported = [...new Map(valuesIn(answer).filter(v => !known.has(v.num)).map(v => [v.raw, v])).keys()];
  const saysNoEvidence = /sin evidencia en los manuales/i.test(answer);
  return { cited: [...cited].sort(), unknownCitations: [...unknown].sort(), unsupportedValues: unsupported, noFragments: fragments.length === 0, saysNoEvidence };
}

function aiRepo({ db, audit, settings, sessions, search, secrets, fetch = null }) {
  const previews = new Map();
  const keyCache = new Map();   // proveedor → true/false (sin el valor de la clave)

  const config = () => {
    const provider = PROVIDERS[settings.get('aiProvider')] ? settings.get('aiProvider') : 'anthropic';
    const models = settings.get('aiModels', {}) || {};
    return {
      mode: MODES.includes(settings.get('aiMode')) ? settings.get('aiMode') : 'none',
      provider,
      model: String(models[provider] || PROVIDERS[provider].defaultModel || ''),
      baseUrl: settings.get('aiBaseUrl') || PROVIDERS.compatible.endpoint
    };
  };
  async function hasKey(provider) {
    if (!secrets.available) return false;
    if (!keyCache.has(provider)) keyCache.set(provider, !!(await secrets.get(provider)));
    return keyCache.get(provider);
  }
  const purge = () => { const t = Date.now(); for (const [k, p] of previews) if (t - p.createdMs > PREVIEW_TTL_MS) previews.delete(k); };

  /** Contexto del caso que el técnico eligió incluir. */
  function caseContext(sessionId, include) {
    const lines = [];
    const s = sessionId ? sessions.get(sessionId) : null;
    if (!s) return { lines, session: null };
    if (include.model !== false) {
      const m = db.prepare('SELECT m.name, m.equipment_type, f.name AS manufacturer FROM equipment_models m LEFT JOIN manufacturers f ON f.id = m.manufacturer_id WHERE m.id = ?').get(s.model_id) || {};
      lines.push(`Máquina: ${[m.manufacturer, m.name].filter(Boolean).join(' ')}${m.equipment_type ? ` (${m.equipment_type})` : ''}. Serie: sin verificar.`);
    }
    if (include.notes !== false) {
      lines.push(`Caso: ${s.title}.`);
      s.notes.filter(n => n.author === 'tecnico').forEach(n => lines.push(`Observación del técnico: ${clip(n.body, 600)}`));
      if (s.codes.length) lines.push('Códigos leídos en la máquina: ' + s.codes.map(c => c.code_text).join(', '));
    }
    if (include.measurements) {
      lines.push(s.measurements.length
        ? 'Mediciones registradas: ' + s.measurements.map(x => `${(s.steps.find(st => st.id === x.step_id) || {}).title || x.quantity}: ${x.value} ${x.unit}`).join('; ')
        : 'Mediciones registradas: ninguna.');
    }
    return { lines, session: s };
  }

  const api = {
    SYSTEM_PROMPT,
    config,
    /** Estado para la interfaz: proveedor, modelo, servidor y si hay clave guardada (nunca la clave). */
    async status() {
      const c = config();
      const out = { ...c, providers: Object.fromEntries(Object.entries(PROVIDERS).map(([k, p]) => [k, { label: p.label, defaultModel: p.defaultModel, needsKey: p.needsKey, keyUrl: p.keyUrl || null }])),
        secretStore: { available: !!secrets.available, kind: secrets.kind }, keys: {} };
      for (const p of Object.keys(PROVIDERS)) out.keys[p] = await hasKey(p).catch(() => false);
      try { out.endpoint = providers.endpointInfo(c.provider, c.baseUrl); } catch (e) { out.endpoint = null; out.endpointError = e.message; }
      out.ready = c.mode === 'api' && !!c.model && !!out.endpoint && (!PROVIDERS[c.provider].needsKey || out.keys[c.provider]);
      return out;
    },
    /** Cambia proveedor, modelo o servidor. */
    configure({ provider, model, baseUrl } = {}) {
      const before = config();
      if (provider !== undefined) {
        if (!PROVIDERS[provider]) throw new Error('Proveedor de IA no válido.');
        settings.set('aiProvider', provider);
      }
      const p = provider || before.provider;
      if (model !== undefined) {
        model = String(model || '').trim();
        if (model && !/^[\w.:/@+-]{1,120}$/.test(model)) throw new Error('Nombre de modelo no válido.');
        const models = { ...(settings.get('aiModels', {}) || {}) };
        if (model) models[p] = model; else delete models[p];
        settings.set('aiModels', models);
      }
      if (baseUrl !== undefined) settings.set('aiBaseUrl', providers.normalizeBaseUrl(baseUrl));
      const after = config();
      audit.log('ia.configurada', 'settings', 'ai', { provider: before.provider, model: before.model, baseUrl: before.baseUrl }, { provider: after.provider, model: after.model, baseUrl: after.baseUrl });
      previews.clear();
      return after;
    },
    /** Guarda la clave en el almacén seguro del sistema. El registro solo anota que se guardó. */
    async setKey(provider, key) {
      if (!PROVIDERS[provider]) throw new Error('Proveedor de IA no válido.');
      key = String(key || '').trim();
      if (key.length < 8 || key.length > 1000 || /\s/.test(key)) throw new Error('La clave no parece válida: pégala completa, sin espacios.');
      if (!secrets.available) throw new Error('Guardar claves requiere la app de escritorio en Windows (Administrador de credenciales).');
      await secrets.set(provider, key);
      keyCache.set(provider, true);
      audit.log('ia.clave.guardada', 'secrets', provider, null, { almacen: secrets.kind });
      return true;
    },
    async deleteKey(provider) {
      if (!PROVIDERS[provider]) throw new Error('Proveedor de IA no válido.');
      const r = await secrets.delete(provider);
      keyCache.set(provider, false);
      audit.log('ia.clave.borrada', 'secrets', provider, null, { almacen: secrets.kind });
      return r;
    },

    /**
     * Prepara la consulta y la devuelve COMPLETA para la vista previa. No usa la red.
     * @param {{question:string, sessionId?:string, include?:{model?:boolean, notes?:boolean, measurements?:boolean}, fragments?:boolean, target?:'api'|'manual'}} o
     */
    prepare({ question, sessionId = null, include = {}, fragments: useFragments = true, target = null } = {}) {
      purge();
      question = String(question || '').trim().slice(0, 2000);
      if (!question) throw new Error('Escribe tu pregunta.');
      const c = config();
      target = target || (c.mode === 'api' ? 'api' : 'manual');
      const { lines, session } = caseContext(sessionId, include);
      const modelId = session ? session.model_id : null;
      const frags = useFragments ? search.fragments([question, ...(session ? session.codes.map(x => x.code_text) : [])].join(' '), { modelId, limit: MAX_FRAGMENTS }) : [];
      const user = [
        'Consulta técnica preparada con HeavyDiag AI.',
        ...(lines.length ? ['', ...lines] : []),
        '', `Pregunta: ${question}`, '',
        `Fragmentos de los manuales del técnico (máximo ${MAX_FRAGMENTS}):`,
        ...(frags.length
          ? frags.flatMap(f => ['', `[F${f.n}] ${fragmentLabel(f)}`, '"""', `${f.cut.before ? '… ' : ''}${f.text}${f.cut.after ? ' …' : ''}`, '"""'])
          : ['(Ninguno: no hay páginas indexadas que respondan a esta pregunta' + (modelId ? ' para este modelo' : '') + '.)'])
      ].join('\n');
      let endpoint = null;
      if (target === 'api') {
        if (!c.model) throw new Error('Elige el modelo de IA en Configuración.');
        endpoint = providers.endpointInfo(c.provider, c.baseUrl);
      }
      const text = target === 'api'
        ? `[Instrucciones para la IA]\n${SYSTEM_PROMPT}\n\n[Consulta]\n${user}`
        : `${user}\n\n${SYSTEM_PROMPT.split('\n').slice(2).join('\n')}`;
      const id = uuid();
      const preview = { id, target, sessionId: session ? session.id : null, question, system: SYSTEM_PROMPT, user, text, hash: sha(text), fragments: frags,
        provider: target === 'api' ? c.provider : null, providerLabel: target === 'api' ? PROVIDERS[c.provider].label : null,
        model: target === 'api' ? c.model : null, endpoint, createdMs: Date.now() };
      if (target === 'api') previews.set(id, preview);
      const { createdMs, ...pub } = preview;
      return pub;
    },

    /** El técnico no aprobó la vista previa: no se envía nada y queda constancia. */
    discard(previewId) {
      const p = previews.get(previewId);
      if (!p) return false;
      previews.delete(previewId);
      audit.log('ia.envio.cancelado', 'ai_exchanges', previewId, null, { provider: p.provider, model: p.model, chars: p.text.length });
      return true;
    },

    /**
     * Envía la vista previa aprobada. Exige { confirmed: true } y el hash del texto que el técnico vio.
     * Devuelve la respuesta con sus citas comprobadas; si hay caso, queda como nota “Asistente · no verificado”.
     */
    async send(previewId, { confirmed = false, hash = null } = {}) {
      const p = previews.get(previewId);
      if (!p) throw new Error('La vista previa venció o ya se usó. Prepárala de nuevo.');
      if (confirmed !== true) throw new Error('Confirma el envío después de revisar la vista previa.');
      if (hash !== p.hash) throw new Error('El texto aprobado no coincide con la vista previa. Prepárala de nuevo.');
      const c = config();
      if (c.mode !== 'api') throw new Error('Activa el modo “API” del asistente para enviar.');
      if (c.provider !== p.provider || c.model !== p.model) throw new Error('La configuración de IA cambió después de preparar la consulta. Prepárala de nuevo.');
      let apiKey = null;
      if (secrets.available) apiKey = await secrets.get(p.provider);
      if (PROVIDERS[p.provider].needsKey && !apiKey) throw new Error(`Falta la clave de ${p.providerLabel}. Guárdala en Configuración.`);
      previews.delete(previewId);   // una vista previa se envía una sola vez
      const consentAt = now();
      let r;
      try {
        r = await providers.complete(p.provider, { apiKey, model: p.model, system: p.system, user: p.user, fetch, baseUrl: p.endpoint.url });
      } catch (e) {
        audit.log('ia.envio.fallido', 'ai_exchanges', previewId, null, { provider: p.provider, model: p.model, host: p.endpoint.host, motivo: e.kind || 'otro' });
        throw e;
      } finally { apiKey = null; }
      const checks = checkAnswer(r.text, p.fragments);
      const id = uuid();
      const mode = p.endpoint.local ? 'local' : 'cloud';
      tx(db, () => {
        db.prepare(`INSERT INTO ai_exchanges(id, session_id, mode, provider, payload_sent, consent_at, response, model, endpoint, fragments_json, checks_json)
                    VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
          .run(id, p.sessionId, mode, p.providerLabel, p.text, consentAt, r.text, r.model, p.endpoint.url,
            JSON.stringify(p.fragments.map(f => ({ n: f.n, documentId: f.documentId, title: f.title, revisionId: f.revisionId, revisionLabel: f.revisionLabel, page: f.page, printedLabel: f.printedLabel, text: f.text }))),
            JSON.stringify(checks));
        if (p.sessionId) {
          const src = p.fragments.filter(f => checks.cited.includes(f.n)).map(f => `[F${f.n}] ${fragmentLabel(f)}`);
          const tail = ` — ${src.length ? 'Fuentes citadas: ' + src.join('; ') : 'Sin fuentes de los manuales citadas.'}`;
          sessions.addNote(p.sessionId, clip(r.text, 4000 - tail.length) + tail, 'ia');
        }
        audit.log('ia.consulta.enviada', 'ai_exchanges', id, null, { provider: p.provider, model: r.model, host: p.endpoint.host, local: p.endpoint.local, chars: p.text.length, fragmentos: p.fragments.length, sessionId: p.sessionId });
      });
      return { id, answer: r.text, model: r.model, truncated: !!r.truncated, usage: r.usage, mode, provider: p.providerLabel, endpoint: p.endpoint,
        fragments: p.fragments, checks, sessionId: p.sessionId };
    },

    /** Consultas anteriores (sin claves: nunca se guardaron). */
    history({ sessionId = null, limit = 20 } = {}) {
      const rows = sessionId
        ? db.prepare('SELECT * FROM ai_exchanges WHERE session_id = ? ORDER BY created_at DESC, rowid DESC LIMIT ?').all(sessionId, limit)
        : db.prepare('SELECT * FROM ai_exchanges ORDER BY created_at DESC, rowid DESC LIMIT ?').all(limit);
      return rows.map(r => ({ ...r, fragments: r.fragments_json ? JSON.parse(r.fragments_json) : [], checks: r.checks_json ? JSON.parse(r.checks_json) : null }));
    }
  };
  return api;
}

module.exports = { aiRepo, checkAnswer, valuesIn, fragmentLabel, SYSTEM_PROMPT, MODES, MAX_FRAGMENTS };
