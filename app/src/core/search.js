'use strict';
/* Búsqueda en el contenido de la biblioteca (fase 04) y códigos hallados en documentos.
   - FTS5 (unicode61, sin acentos): "presion" encuentra "presión".
   - Cada resultado cita documento, revisión y página (índice del PDF y etiqueta impresa).
   - Lo que escribe el usuario nunca se pasa crudo a FTS5: se separa en términos y cada uno va entre comillas.
   - Por defecto solo revisiones vigentes; las anteriores se marcan como tales. */
const { uuid, tx } = require('./db');
const { findCodes, codeKeys } = require('./codes');
const { KINDS } = require('./documents');

const MAX_ROWS = 400;
const FRAGMENT_CHARS = 900;
// Palabras vacías (español e inglés) que no sirven para recuperar páginas de un manual.
const STOP = new Set(('que como cual cuál cuales donde cuando porque para por con sin una uno unos unas los las del'
  + ' esta este esto estos estas ese esa eso hay tiene tengo puede pueden debo debe deberia hacer revisar revisarias'
  + ' primero despues mas muy pero entre sobre hasta desde segun the and for with what which when where how does that this from are is').split(' '));
const fold = t => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
/** Versión sin acentos ni mayúsculas que conserva la posición de cada carácter del original. */
const foldKeep = s => Array.from(s, c => (fold(c)[0] ?? c)).join('');
const tokens = s => String(s).normalize('NFC').split(/[^\p{L}\p{N}_-]+/u).map(t => t.replace(/^-+|-+$/g, '')).filter(t => t && /[\p{L}\p{N}]/u.test(t));

/** Convierte lo que escribe el técnico en una consulta FTS5 segura. "frase exacta" entre comillas; el último término busca por prefijo. */
function ftsQuery(input) {
  const parts = [];
  const re = /"([^"]*)"?|(\S+)/g;
  let m;
  while ((m = re.exec(String(input || ''))) && parts.length < 12) {
    if (m[1] !== undefined) { const t = tokens(m[1]); if (t.length) parts.push({ phrase: t }); }
    else for (const t of tokens(m[2])) parts.push({ term: t });
  }
  if (!parts.length) return null;
  const last = parts[parts.length - 1];
  return parts.map(p => p.phrase ? `"${p.phrase.join(' ')}"` : `"${p.term}"${p === last && p.term.length >= 3 ? '*' : ''}`).join(' ');
}

function searchRepo(db) {
  const modelsOf = db.prepare(`SELECT model_id, status FROM document_applicability WHERE revision_id = ? AND model_id IS NOT NULL AND status <> 'rechazado'`);
  const applies = (revId, modelId) => !modelId || modelsOf.all(revId).some(a => a.model_id === modelId);

  /** Ocurrencias de códigos: por clave normalizada o por texto. */
  function codeRows({ keys = null, text = null, modelId = null, includeOld = true, limit = 500 } = {}) {
    const where = [], args = [];
    if (keys && keys.length) { where.push(`f.code_key IN (${keys.map(() => '?').join(',')})`); args.push(...keys); }
    if (text) { where.push('(f.code LIKE ? OR f.description LIKE ? OR f.code_key LIKE ?)'); args.push(`%${text}%`, `%${text}%`, `%${text}%`); }
    if (!includeOld) where.push('d.current_revision_id = r.id');
    const rows = db.prepare(`
      SELECT f.id, f.code, f.code_key, f.protocol, f.description, e.page_index, e.printed_label, e.quote,
             r.id AS revision_id, r.revision_label, (d.current_revision_id = r.id) AS is_current,
             d.id AS document_id, d.title, d.doc_kind, d.publication_no, d.current_revision_id,
             p.text_source, p.ocr_confidence
      FROM fault_codes f JOIN evidence_refs e ON e.id = f.source_ref_id
      JOIN document_revisions r ON r.id = e.revision_id JOIN documents d ON d.id = r.document_id
      LEFT JOIN document_pages p ON p.revision_id = r.id AND p.page_index = e.page_index
      ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
      ORDER BY f.code_key, is_current DESC, d.title, e.page_index LIMIT ?`).all(...args, limit * 2);
    return rows.filter(r => applies(r.current_revision_id, modelId)).slice(0, limit)
      .map(r => ({ ...r, models: modelsOf.all(r.current_revision_id).map(a => a.model_id), kind_label: KINDS[r.doc_kind] || r.doc_kind }));
  }

  return {
    ftsQuery,
    /**
     * @returns {{query, results:[{documentId,title,revisionId,revisionLabel,isCurrent,page,printedLabel,snippet,textSource,ocrConfidence,match}], total, truncated, codeKeys}}
     */
    search(q, { modelId = null, kind = null, includeOld = false, limit = 50, offset = 0 } = {}) {
      q = String(q || '').trim().slice(0, 200);
      const match = ftsQuery(q);
      const keys = codeKeys(q);
      const results = [];
      const seenPages = new Set();
      // 1) Si parece un código, primero sus apariciones exactas en documentos
      if (keys.length) {
        for (const c of codeRows({ keys, modelId, includeOld })) {
          if (kind && c.doc_kind !== kind) continue;
          const pk = `${c.revision_id}|${c.page_index}`;
          if (seenPages.has(pk)) continue;
          seenPages.add(pk);
          const at = c.quote.indexOf(c.code);
          const snippet = at >= 0 ? c.quote.slice(0, at) + '\u0002' + c.code + '\u0003' + c.quote.slice(at + c.code.length) : c.quote;
          results.push({ match: 'codigo', code: c.code, codeKey: c.code_key, documentId: c.document_id, title: c.title, kindLabel: c.kind_label, publicationNo: c.publication_no,
            revisionId: c.revision_id, revisionLabel: c.revision_label, isCurrent: !!c.is_current, page: c.page_index, printedLabel: c.printed_label,
            snippet, textSource: c.text_source, ocrConfidence: c.ocr_confidence, models: c.models });
        }
      }
      // 2) Texto completo
      let truncated = false;
      if (match) {
        const where = ['chunks_fts MATCH ?'], args = [match];
        if (!includeOld) where.push('d.current_revision_id = r.id');
        if (kind) { where.push('d.doc_kind = ?'); args.push(kind); }
        if (modelId) { where.push(`EXISTS (SELECT 1 FROM document_applicability a WHERE a.revision_id = d.current_revision_id AND a.model_id = ? AND a.status <> 'rechazado')`); args.push(modelId); }
        let rows;
        try {
          rows = db.prepare(`
            SELECT p.id AS page_id, p.page_index, p.printed_label, p.text_source, p.ocr_confidence,
                   r.id AS revision_id, r.revision_label, (d.current_revision_id = r.id) AS is_current,
                   d.id AS document_id, d.title, d.doc_kind, d.publication_no, d.current_revision_id,
                   snippet(chunks_fts, 0, char(2), char(3), '…', 18) AS snip, bm25(chunks_fts) AS score
            FROM chunks_fts JOIN document_chunks c ON c.rowid = chunks_fts.rowid
            JOIN document_pages p ON p.id = c.page_id JOIN document_revisions r ON r.id = p.revision_id JOIN documents d ON d.id = r.document_id
            WHERE ${where.join(' AND ')} ORDER BY is_current DESC, score LIMIT ${MAX_ROWS}`).all(...args);
        } catch (e) {
          throw new Error('No se pudo interpretar la búsqueda. Prueba con otras palabras.');
        }
        truncated = rows.length >= MAX_ROWS;
        for (const r of rows) {
          const pk = `${r.revision_id}|${r.page_index}`;
          if (seenPages.has(pk)) continue;
          seenPages.add(pk);
          results.push({ match: 'texto', documentId: r.document_id, title: r.title, kindLabel: KINDS[r.doc_kind] || r.doc_kind, publicationNo: r.publication_no,
            revisionId: r.revision_id, revisionLabel: r.revision_label, isCurrent: !!r.is_current, page: r.page_index, printedLabel: r.printed_label,
            snippet: r.snip, textSource: r.text_source, ocrConfidence: r.ocr_confidence, models: modelsOf.all(r.current_revision_id).map(a => a.model_id) });
        }
      }
      return { query: q, fts: match, codeKeys: keys, total: results.length, truncated, results: results.slice(offset, offset + limit) };
    },

    /**
     * Recuperación limitada para el asistente (fase 05): como máximo `limit` páginas (3 por defecto), solo revisiones vigentes.
     * Primero las páginas donde aparece literalmente un código escrito en la pregunta; luego las de mejor puntaje FTS5
     * con cualquiera de los términos útiles. Cada fragmento es un trozo LITERAL del texto de la página (se puede citar).
     */
    fragments(question, { modelId = null, limit = 3 } = {}) {
      question = String(question || '').slice(0, 2000);
      limit = Math.max(0, Math.min(3, Number(limit) || 3));
      const out = [], seen = new Set();
      const pageRow = db.prepare(`SELECT p.text, p.printed_label, p.text_source, p.ocr_confidence, r.revision_label, d.id AS document_id, d.title, d.publication_no
        FROM document_pages p JOIN document_revisions r ON r.id = p.revision_id JOIN documents d ON d.id = r.document_id WHERE p.revision_id = ? AND p.page_index = ?`);
      const add = (revisionId, page, terms) => {
        const k = `${revisionId}|${page}`;
        if (out.length >= limit || seen.has(k)) return;
        seen.add(k);
        const p = pageRow.get(revisionId, page);
        if (!p || !String(p.text || '').trim()) return;
        const text = String(p.text);
        const folded = foldKeep(text);
        let at = -1;
        for (const t of terms) { const i = folded.indexOf(fold(t)); if (i >= 0 && (at < 0 || i < at)) at = i; }
        let start = Math.max(0, (at < 0 ? 0 : at) - 250);
        if (start > 0) { const sp = text.indexOf(' ', start); if (sp > 0 && sp - start < 40) start = sp + 1; }
        let end = Math.min(text.length, start + FRAGMENT_CHARS);
        if (end < text.length) { const sp = text.lastIndexOf(' ', end); if (sp > start + FRAGMENT_CHARS / 2) end = sp; }
        out.push({ n: out.length + 1, documentId: p.document_id, title: p.title, publicationNo: p.publication_no, revisionId, revisionLabel: p.revision_label,
          page, printedLabel: p.printed_label, textSource: p.text_source, ocrConfidence: p.ocr_confidence,
          text: text.slice(start, end).trim(), cut: { before: start > 0, after: end < text.length } });
      };
      // Códigos escritos en la pregunta: formas completas ("CID 168 FMI 3") y abreviadas sueltas ("168-03")
      const keys = [...new Set([...codeKeys(question), ...question.split(/[\s,;()]+/).filter(t => /^\d{1,6}[-–/]\d{1,2}$/.test(t)).flatMap(codeKeys)])];
      if (keys.length) for (const c of codeRows({ keys, modelId, includeOld: false, limit: 20 })) add(c.revision_id, c.page_index, [c.code]);
      const terms = [...new Set(tokens(question).filter(t => t.length >= 3 && !STOP.has(fold(t))))].slice(0, 12);
      if (terms.length && out.length < limit) {
        const where = ['chunks_fts MATCH ?', 'd.current_revision_id = r.id'], args = [terms.map(t => `"${t}"`).join(' OR ')];
        if (modelId) { where.push(`EXISTS (SELECT 1 FROM document_applicability a WHERE a.revision_id = d.current_revision_id AND a.model_id = ? AND a.status <> 'rechazado')`); args.push(modelId); }
        let rows = [];
        try {
          rows = db.prepare(`SELECT p.revision_id, p.page_index, bm25(chunks_fts) AS score FROM chunks_fts JOIN document_chunks c ON c.rowid = chunks_fts.rowid
            JOIN document_pages p ON p.id = c.page_id JOIN document_revisions r ON r.id = p.revision_id JOIN documents d ON d.id = r.document_id
            WHERE ${where.join(' AND ')} ORDER BY score LIMIT 30`).all(...args);
        } catch { rows = []; }
        for (const r of rows) add(r.revision_id, r.page_index, terms);
      }
      return out;
    },

    /** Códigos hallados en documentos, agrupados por clave. */
    codes({ q = '', modelId = null, includeOld = false } = {}) {
      q = String(q || '').trim().slice(0, 60);
      const keys = codeKeys(q);
      const rows = codeRows({ keys: keys.length ? keys : null, text: !keys.length && q ? q : null, modelId, includeOld });
      const groups = new Map();
      for (const r of rows) {
        if (!groups.has(r.code_key)) groups.set(r.code_key, { key: r.code_key, protocol: r.protocol, codes: new Set(), occurrences: [] });
        const g = groups.get(r.code_key);
        g.codes.add(r.code);
        g.occurrences.push({ faultCodeId: r.id, code: r.code, description: r.description, quote: r.quote, documentId: r.document_id, title: r.title,
          kindLabel: r.kind_label, revisionId: r.revision_id, revisionLabel: r.revision_label, isCurrent: !!r.is_current, page: r.page_index,
          printedLabel: r.printed_label, textSource: r.text_source, ocrConfidence: r.ocr_confidence, models: r.models });
      }
      return [...groups.values()].map(g => ({ ...g, codes: [...g.codes] }));
    },

    /** Busca un código leído por el técnico; prefiere revisiones vigentes de documentos del modelo indicado. */
    matchCode(input, modelId = null) {
      const keys = codeKeys(input);
      const rows = keys.length ? codeRows({ keys, includeOld: true, limit: 50 })
        : db.prepare(`SELECT f.id, d.current_revision_id, (d.current_revision_id = e.revision_id) AS is_current FROM fault_codes f JOIN evidence_refs e ON e.id = f.source_ref_id
                      JOIN document_revisions r ON r.id = e.revision_id JOIN documents d ON d.id = r.document_id WHERE f.code = ? COLLATE NOCASE LIMIT 50`).all(String(input || '').trim());
      if (!rows.length) return null;
      const score = r => (r.is_current ? 2 : 0) + (modelId && applies(r.current_revision_id, modelId) ? 4 : 0);
      return rows.slice().sort((a, b) => score(b) - score(a))[0].id;
    },

    /** Indexa los códigos de una revisión a partir de sus páginas. Conserva los ya registrados (y sus vínculos con casos). */
    indexCodes(revisionId, pages) {
      const found = findCodes(pages);
      const existing = db.prepare(`SELECT f.id, f.code, f.code_key, e.page_index, e.id AS ref FROM fault_codes f JOIN evidence_refs e ON e.id = f.source_ref_id WHERE e.revision_id = ?`).all(revisionId);
      const k = (key, page, code) => `${key}|${page}|${code}`;
      const have = new Map(existing.map(e => [k(e.code_key, e.page_index, e.code), e]));
      const keep = new Set();
      const label = new Map(db.prepare('SELECT page_index, printed_label FROM document_pages WHERE revision_id = ?').all(revisionId).map(p => [p.page_index, p.printed_label]));
      for (const f of found) {
        const e = have.get(k(f.key, f.page, f.code));
        if (e) {
          keep.add(e.id);
          db.prepare('UPDATE fault_codes SET description = ?, protocol = ? WHERE id = ?').run(f.description, f.protocol, e.id);
          db.prepare('UPDATE evidence_refs SET quote = ?, printed_label = ? WHERE id = ?').run(f.quote, label.get(f.page) ?? null, e.ref);
          continue;
        }
        const ref = uuid();
        db.prepare('INSERT INTO evidence_refs(id, revision_id, page_index, printed_label, quote) VALUES (?,?,?,?,?)').run(ref, revisionId, f.page, label.get(f.page) ?? null, f.quote);
        db.prepare('INSERT INTO fault_codes(id, code, protocol, description, source_ref_id, code_key) VALUES (?,?,?,?,?,?)').run(uuid(), f.code, f.protocol, f.description, ref, f.key);
      }
      for (const e of existing) {
        if (keep.has(e.id)) continue;
        db.prepare('DELETE FROM fault_codes WHERE id = ?').run(e.id);   // session_fault_codes → NULL (ON DELETE SET NULL)
        db.prepare(`DELETE FROM evidence_refs WHERE id = ? AND NOT EXISTS (SELECT 1 FROM session_evidence WHERE evidence_ref_id = ?)
                    AND NOT EXISTS (SELECT 1 FROM document_applicability WHERE evidence_ref_id = ?)`).run(e.ref, e.ref, e.ref);
      }
      return found.length;
    },

    /** Reconstruye el índice de texto (FTS5) y los códigos desde el texto guardado. No vuelve a leer los archivos. */
    rebuild() {
      return tx(db, () => {
        db.exec(`INSERT INTO chunks_fts(chunks_fts) VALUES('rebuild')`);
        db.exec(`INSERT INTO chunks_fts(chunks_fts) VALUES('integrity-check')`);
        let codes = 0;
        const revs = db.prepare(`SELECT id FROM document_revisions WHERE process_status = 'listo'`).all();
        const pagesOf = db.prepare('SELECT page_index AS "index", text FROM document_pages WHERE revision_id = ? ORDER BY page_index');
        for (const r of revs) codes += this.indexCodes(r.id, pagesOf.all(r.id));
        const chunks = db.prepare('SELECT COUNT(*) AS n FROM document_chunks').get().n;
        return { chunks, codes, revisions: revs.length };
      });
    },

    /** Cita una página en un caso de diagnóstico (queda en el panel de evidencia y en el informe). */
    cite(sessionId, revisionId, pageIndex, quote) {
      if (!db.prepare('SELECT 1 FROM diagnostic_sessions WHERE id = ?').get(sessionId)) throw new Error('Caso inexistente.');
      const p = db.prepare('SELECT printed_label, text FROM document_pages WHERE revision_id = ? AND page_index = ?').get(revisionId, Number(pageIndex));
      if (!p) throw new Error('Esa página no tiene texto extraído.');
      quote = String(quote || '').replace(/[\u0002\u0003]/g, '').replace(/\s+/g, ' ').trim().slice(0, 300) || null;
      if (quote && !String(p.text || '').replace(/\s+/g, ' ').includes(quote.replace(/^…|…$/g, '').trim())) quote = null;   // solo citas literales
      const dup = db.prepare(`SELECT e.id FROM session_evidence se JOIN evidence_refs e ON e.id = se.evidence_ref_id WHERE se.session_id = ? AND e.revision_id = ? AND e.page_index = ?`).get(sessionId, revisionId, Number(pageIndex));
      if (dup) return dup.id;
      const ref = uuid();
      tx(db, () => {
        db.prepare('INSERT INTO evidence_refs(id, revision_id, page_index, printed_label, quote) VALUES (?,?,?,?,?)').run(ref, revisionId, Number(pageIndex), p.printed_label, quote);
        db.prepare('INSERT INTO session_evidence(session_id, evidence_ref_id) VALUES (?,?)').run(sessionId, ref);
        db.prepare(`UPDATE diagnostic_sessions SET updated_at = strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE id = ?`).run(sessionId);
      });
      return ref;
    },
    uncite(sessionId, evidenceRefId) {
      return tx(db, () => {
        const n = db.prepare('DELETE FROM session_evidence WHERE session_id = ? AND evidence_ref_id = ?').run(sessionId, evidenceRefId).changes;
        db.prepare(`DELETE FROM evidence_refs WHERE id = ? AND NOT EXISTS (SELECT 1 FROM session_evidence WHERE evidence_ref_id = ?)
                    AND NOT EXISTS (SELECT 1 FROM fault_codes WHERE source_ref_id = ?) AND NOT EXISTS (SELECT 1 FROM document_applicability WHERE evidence_ref_id = ?)`)
          .run(evidenceRefId, evidenceRefId, evidenceRefId, evidenceRefId);
        return n > 0;
      });
    }
  };
}

module.exports = { searchRepo, ftsQuery, FRAGMENT_CHARS };
