'use strict';
/* Sistemas por página (fase 04 · filtro por sistema).
   - Propuesta automática y conservadora: términos del texto de la página (español e inglés, sin acentos).
     Un término "fuerte" (p. ej. "sistema hidráulico", "alternador") basta; los "débiles" necesitan sumar dos.
   - Cada propuesta guarda como evidencia la línea literal de la página donde aparece el término.
   - Los esquemas hidráulicos / eléctricos asignan su sistema a todas sus páginas.
   - El técnico confirma, quita o agrega sistemas; sus decisiones no se pierden al reprocesar. */
const { now } = require('./db');

const fold = s => String(s || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const W = s => new RegExp(`\\b(?:${s})\\b`);

/** [sistema, peso, patrón] sobre texto sin acentos y en minúsculas. Peso 2 = fuerte, 1 = débil. */
const RULES = [
  // Motor
  ['sys-motor', 2, W('motor diesel|diesel engine|sistema de combustible|fuel system|inyector(?:es)?|injectors?|turbocompresor|turbocharger|culata|cylinder head|ciguenal|crankshaft|arbol de levas|camshaft|aceite del motor|engine oil|velocidad del motor|engine speed|bomba de inyeccion|filtro de combustible|fuel filter|admision de aire|air inlet')],
  ['sys-motor', 1, W('engine|combustible|fuel|escape|exhaust|piston(?:es)?|pistons?|rpm|carter')],
  // Hidráulico
  ['sys-hidraulico', 2, W('sistema hidraulico|hydraulic system|bomba hidraulica|hydraulic pump|valvula de control principal|main control valve|sistema piloto|pilot system|aceite hidraulico|hydraulic oil|cilindro de(?:l| la)? (?:pluma|brazo|cucharon)|(?:boom|stick|bucket) cylinder|motor de giro|swing motor|motor de traslacion|travel motor|valvula de alivio|relief valve')],
  ['sys-hidraulico', 1, W('hidraulic[oa]s?|hydraulic|presion piloto|pilot pressure|carrete|spool|acumulador|accumulator')],
  // Eléctrico
  ['sys-electrico', 2, W('sistema electrico|electrical system|esquema electrico|diagrama electrico|electrical schematic|wiring harness|arnes de cables|alternador|alternator|motor de arranque|starting motor|starter motor')],
  ['sys-electrico', 1, W('arnes|harness|conector(?:es)?|connectors?|ecm|solenoide|solenoids?|baterias?|batter(?:y|ies)|fusibles?|fuses?|reles?|relays?|sensor(?:es)?|sensors?|voltaje|voltage|circuitos?|circuits?')],
  // Monitor y cabina
  ['sys-monitor', 2, W('monitor|panel de instrumentos|instrument panel|cabina del operador|operator cab|aire acondicionado|air conditioning|asiento del operador|operator seat')],
  ['sys-monitor', 1, W('cabina|cab|pantalla|display|interruptor(?:es)?|switch(?:es)?|indicador(?:es)?|gauges?|alarma|palanca de control|joystick|consola|console')],
  // Tren de rodaje
  ['sys-rodaje', 2, W('tren de rodaje|undercarriage|cadenas? de (?:la )?oruga|track chains?|zapatas?|track shoes?|rodillos? (?:inferior|superior)(?:es)?|track rollers?|carrier rollers?|rueda guia|idler|rueda motriz|sprockets?|tension de (?:la )?(?:cadena|oruga)|track tension|track adjust\\w*')],
  ['sys-rodaje', 1, W('orugas?|tracks?|rodillos?|rollers?|mando final|final drive')],
  // Refrigeración
  ['sys-refrigeracion', 2, W('sistema de (?:enfriamiento|refrigeracion)|cooling system|refrigerante|coolant|radiador|radiator|termostato|thermostat|bomba de agua|water pump')],
  ['sys-refrigeracion', 1, W('ventilador|fan|sobrecalentamiento|overheating|enfriador|cooler')]
];
const KIND_SYSTEM = { esquema_hidraulico: 'sys-hidraulico', esquema_electrico: 'sys-electrico' };

/** Sistemas que menciona el texto de una página: [{ systemId, evidence }]. La evidencia es una línea literal del texto. */
function detectSystems(text) {
  const lines = String(text || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const folded = lines.map(fold);
  const all = folded.join('\n');
  const score = new Map(), evidence = new Map();
  for (const [sys, weight, re] of RULES) {
    const terms = new Set();
    const g = new RegExp(re.source, 'g');
    let m;
    while ((m = g.exec(all))) terms.add(m[0]);
    if (!terms.size) continue;
    // cada término distinto suma su peso una vez
    score.set(sys, (score.get(sys) || 0) + weight * terms.size);
    if (!evidence.has(sys) || weight === 2 && evidence.get(sys).weight < 2) {
      const i = folded.findIndex(l => re.test(l));
      if (i >= 0) evidence.set(sys, { weight, line: lines[i].slice(0, 200) });
    }
  }
  return [...score].filter(([, s]) => s >= 2).map(([systemId]) => ({ systemId, evidence: evidence.get(systemId)?.line || null }));
}

function systemsRepo(db) {
  const active = `status <> 'rechazado'`;
  const repo = {
    /** Sistemas del catálogo con cuántas páginas y documentos (revisión vigente) tienen asignados. */
    list() {
      const rows = db.prepare(`SELECT s.id, s.name,
          (SELECT COUNT(*) FROM page_systems ps JOIN documents d ON d.current_revision_id = ps.revision_id
             JOIN document_pages p ON p.revision_id = ps.revision_id AND p.page_index = ps.page_index
             WHERE ps.system_id = s.id AND ps.${active}) AS pages
        FROM systems s ORDER BY s.name`).all();
      const docs = db.prepare(`SELECT DISTINCT d.id FROM page_systems ps JOIN documents d ON d.current_revision_id = ps.revision_id
          JOIN document_pages p ON p.revision_id = ps.revision_id AND p.page_index = ps.page_index
          WHERE ps.system_id = ? AND ps.${active}`);
      return rows.map(r => ({ ...r, documents: docs.all(r.id).map(d => d.id) }));
    },

    /** Propone sistemas para las páginas de una revisión. Reemplaza solo las propuestas automáticas;
     *  lo que el técnico confirmó, quitó o agregó se conserva y no se vuelve a proponer. */
    indexRevision(revisionId) {
      const rev = db.prepare(`SELECT d.doc_kind FROM document_revisions r JOIN documents d ON d.id = r.document_id WHERE r.id = ?`).get(revisionId);
      if (!rev) return 0;
      db.prepare(`DELETE FROM page_systems WHERE revision_id = ? AND decided_by IS NULL AND method <> 'usuario'`).run(revisionId);
      const ins = db.prepare(`INSERT OR IGNORE INTO page_systems(revision_id, page_index, system_id, method, status, evidence_text) VALUES (?,?,?,?,'propuesto',?)`);
      const known = new Set(db.prepare('SELECT id FROM systems').all().map(s => s.id));
      const kindSys = KIND_SYSTEM[rev.doc_kind];
      let n = 0;
      for (const p of db.prepare('SELECT page_index, text FROM document_pages WHERE revision_id = ? ORDER BY page_index').all(revisionId)) {
        if (kindSys && known.has(kindSys)) n += ins.run(revisionId, p.page_index, kindSys, 'tipo_documento', null).changes;
        for (const s of detectSystems(p.text)) if (known.has(s.systemId)) n += ins.run(revisionId, p.page_index, s.systemId, 'regla', s.evidence).changes;
      }
      return n;
    },
    indexDocument(documentId) {
      return db.prepare('SELECT id FROM document_revisions WHERE document_id = ?').all(documentId).reduce((a, r) => a + repo.indexRevision(r.id), 0);
    },
    rebuild() {
      return db.prepare(`SELECT id FROM document_revisions WHERE process_status = 'listo'`).all().reduce((a, r) => a + repo.indexRevision(r.id), 0);
    },

    /** Sistemas de una página, incluidos los quitados por el técnico (para mostrarlos como tales). */
    forPage(revisionId, pageIndex) {
      return db.prepare(`SELECT ps.system_id, s.name, ps.method, ps.status, ps.evidence_text, ps.decided_by, ps.decided_at
        FROM page_systems ps JOIN systems s ON s.id = ps.system_id WHERE ps.revision_id = ? AND ps.page_index = ? ORDER BY s.name`).all(revisionId, Number(pageIndex));
    },
    activeFor(revisionId, pageIndex) {
      return db.prepare(`SELECT system_id FROM page_systems WHERE revision_id = ? AND page_index = ? AND ${active} ORDER BY system_id`).all(revisionId, Number(pageIndex)).map(r => r.system_id);
    },

    /** Decisión del técnico: on = true confirma (o agrega) el sistema en la página; false lo quita. */
    setPage(revisionId, pageIndex, systemId, on, by) {
      pageIndex = Number(pageIndex);
      if (!db.prepare('SELECT 1 FROM document_pages WHERE revision_id = ? AND page_index = ?').get(revisionId, pageIndex)) throw new Error('Página inexistente.');
      if (!db.prepare('SELECT 1 FROM systems WHERE id = ?').get(systemId)) throw new Error('Sistema inexistente.');
      const before = db.prepare('SELECT method, status FROM page_systems WHERE revision_id = ? AND page_index = ? AND system_id = ?').get(revisionId, pageIndex, systemId) || null;
      const status = on ? 'confirmado' : 'rechazado';
      db.prepare(`INSERT INTO page_systems(revision_id, page_index, system_id, method, status, decided_by, decided_at) VALUES (?,?,?,'usuario',?,?,?)
        ON CONFLICT(revision_id, page_index, system_id) DO UPDATE SET status = excluded.status, decided_by = excluded.decided_by, decided_at = excluded.decided_at`)
        .run(revisionId, pageIndex, systemId, status, by || 'técnico', now());
      return { before, after: { status } };
    }
  };
  return repo;
}

module.exports = { systemsRepo, detectSystems, KIND_SYSTEM };
