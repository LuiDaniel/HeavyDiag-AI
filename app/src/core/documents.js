'use strict';
/* Biblioteca: documentos, revisiones, aplicabilidad y correcciones de clasificación.
   Los originales nunca se modifican: se guarda ruta relativa + SHA-256. */
const path = require('node:path');
const { uuid, now, tx } = require('./db');
const { clean } = require('./catalog');

const KINDS = {
  sin_clasificar: 'Tipo sin definir', operacion_mantenimiento: 'Operación y mantenimiento', servicio: 'Servicio',
  esquema_electrico: 'Esquema eléctrico', esquema_hidraulico: 'Esquema hidráulico', boletin: 'Boletín técnico',
  codigos: 'Códigos de diagnóstico', imagen: 'Imagen / foto', otro: 'Otro'
};

function documentsRepo(db, audit, libraryPathFn) {
  const repo = {
    KINDS,
    list() {
      const docs = db.prepare(`
        SELECT d.*, r.id AS revision_id, r.revision_label, r.sha256, r.original_name, r.rel_path, r.mime_type,
               r.size_bytes, r.page_count, r.text_layer, r.imported_at, r.process_status, r.process_progress, r.process_error, r.processed_at,
               (SELECT COUNT(*) FROM document_revisions rr WHERE rr.document_id = d.id) AS revision_count,
               (SELECT COUNT(*) FROM document_pages p WHERE p.revision_id = r.id AND p.text_source = 'ocr') AS ocr_pages,
               (SELECT ROUND(AVG(p.ocr_confidence)) FROM document_pages p WHERE p.revision_id = r.id AND p.text_source = 'ocr') AS ocr_confidence,
               (SELECT COUNT(*) FROM document_pages p WHERE p.revision_id = r.id AND p.text_source <> 'ninguno') AS text_pages,
               (SELECT COUNT(*) FROM document_chunks c JOIN document_pages p ON p.id = c.page_id WHERE p.revision_id = r.id) AS chunk_count
        FROM documents d LEFT JOIN document_revisions r ON r.id = d.current_revision_id
        ORDER BY r.imported_at DESC, d.created_at DESC`).all();
      const app = db.prepare(`SELECT a.revision_id, a.model_id, a.status, e.page_index AS page, e.quote
                              FROM document_applicability a LEFT JOIN evidence_refs e ON e.id = a.evidence_ref_id
                              WHERE a.model_id IS NOT NULL AND a.status <> 'rechazado'`).all();
      const cands = db.prepare(`SELECT revision_id, field, value, method, strength, status, evidence_page, evidence_text FROM classification_candidates
                                WHERE status = 'pendiente'`).all();
      return docs.map(d => {
        const apps = app.filter(a => a.revision_id === d.revision_id);
        return {
          ...d,
          kind_label: KINDS[d.doc_kind] || d.doc_kind,
          models: apps.map(a => a.model_id),
          applicability: apps.map(({ model_id, status, page, quote }) => ({ model_id, status, page, quote })),
          candidates: cands.filter(c => c.revision_id === d.revision_id)
        };
      });
    },
    get(id) { return repo.list().find(d => d.id === id) || null; },
    /** Búsqueda por título, nombre de archivo y tipo. La búsqueda dentro del contenido está en search.js. */
    search(q) {
      q = clean(q, 100).toLowerCase();
      if (!q) return repo.list();
      const words = q.split(' ');
      return repo.list().filter(d => {
        const hay = `${d.title} ${d.original_name || ''} ${d.kind_label} ${d.publication_no || ''}`.toLowerCase();
        return words.every(w => hay.includes(w));
      });
    },
    absolutePath(id) {
      const d = db.prepare(`SELECT r.rel_path FROM documents d JOIN document_revisions r ON r.id = d.current_revision_id WHERE d.id = ?`).get(id);
      if (!d) throw new Error('Documento sin archivo original.');
      return path.join(libraryPathFn(), d.rel_path);
    },
    /** Ruta del original de una revisión concreta (vigente o anterior) y su tipo. */
    revisionPath(revisionId) {
      const r = db.prepare('SELECT rel_path, mime_type, page_count FROM document_revisions WHERE id = ?').get(revisionId);
      if (!r) throw new Error('Revisión inexistente.');
      return { path: path.join(libraryPathFn(), r.rel_path), mime: r.mime_type, pages: r.page_count };
    },
    revisions(id) {
      return db.prepare(`SELECT r.*, (r.id = d.current_revision_id) AS is_current FROM document_revisions r JOIN documents d ON d.id = r.document_id
                         WHERE r.document_id = ? ORDER BY r.imported_at`).all(id);
    },
    /** Páginas de la revisión vigente (sin el texto completo, para la lista). */
    pages(id) {
      const d = db.prepare('SELECT current_revision_id AS rev FROM documents WHERE id = ?').get(id);
      if (!d) throw new Error('Documento inexistente.');
      return db.prepare(`SELECT revision_id, page_index, printed_label, text_source, ocr_confidence, length(COALESCE(text,'')) AS chars,
                         substr(COALESCE(text,''), 1, 140) AS preview FROM document_pages WHERE revision_id = ? ORDER BY page_index`).all(d.rev);
    },
    pageText(revisionId, pageIndex) {
      const p = db.prepare(`SELECT page_index, printed_label, text, text_source, ocr_confidence FROM document_pages WHERE revision_id = ? AND page_index = ?`).get(revisionId, Number(pageIndex));
      if (!p) throw new Error('Página sin texto extraído.');
      return p;
    },
    /** Todos los candidatos de la revisión vigente, con su evidencia. */
    candidates(id) {
      const d = db.prepare('SELECT current_revision_id AS rev FROM documents WHERE id = ?').get(id);
      if (!d) throw new Error('Documento inexistente.');
      return db.prepare(`SELECT field, value, method, strength, status, evidence_page, evidence_text, created_at FROM classification_candidates
                         WHERE revision_id = ? ORDER BY CASE status WHEN 'pendiente' THEN 0 WHEN 'aceptado' THEN 1 ELSE 2 END, field`).all(d.rev);
    },
    /** Corrige la clasificación. No toca el original; reemplaza la aplicabilidad vigente y deja auditoría. */
    classify(id, { title, kind, language, revisionLabel, publicationNo, modelIds = [], evidence = 'criterio_tecnico' }) {
      return tx(db, () => {
        const before = repo.get(id);
        if (!before) throw new Error('Documento inexistente.');
        if (kind && !KINDS[kind]) throw new Error('Tipo de documento no válido.');
        for (const m of modelIds) if (!db.prepare('SELECT 1 FROM equipment_models WHERE id = ?').get(m)) throw new Error('Modelo inexistente.');
        const classification = modelIds.length ? 'validado' : (kind && kind !== 'sin_clasificar' ? 'provisional' : 'desconocido');
        db.prepare(`UPDATE documents SET title = ?, doc_kind = ?, language = ?, publication_no = ?, classification = ?, updated_at = ? WHERE id = ?`)
          .run(clean(title, 160) || before.title, kind || before.doc_kind, clean(language, 8) || null,
            clean(publicationNo, 40) || null, classification, now(), id);
        if (before.revision_id) {
          db.prepare('UPDATE document_revisions SET revision_label = ? WHERE id = ?').run(clean(revisionLabel, 20) || null, before.revision_id);
          // La evidencia documental de una asociación propuesta se conserva al confirmarla
          const prevEvidence = new Map(db.prepare(`SELECT model_id, evidence_ref_id FROM document_applicability WHERE revision_id = ? AND status <> 'rechazado' AND evidence_ref_id IS NOT NULL`)
            .all(before.revision_id).map(r => [r.model_id, r.evidence_ref_id]));
          db.prepare(`UPDATE document_applicability SET status = 'rechazado', decided_at = ? WHERE revision_id = ? AND status <> 'rechazado'`)
            .run(now(), before.revision_id);
          const ins = db.prepare(`INSERT INTO document_applicability(id, revision_id, model_id, status, evidence_ref_id, decided_by, decided_at) VALUES (?,?,?,?,?,?,?)`);
          for (const m of modelIds) ins.run(uuid(), before.revision_id, m, 'validado', prevEvidence.get(m) || null, 'técnico', now());
          db.prepare(`UPDATE classification_candidates SET status = 'corregido' WHERE revision_id = ? AND status = 'pendiente' AND field IN ('modelo','tipo')`).run(before.revision_id);
          db.prepare(`INSERT INTO classification_candidates(id, revision_id, field, value, method, strength, status)
                      VALUES (?,?,?,?,?,?,?)`).run(uuid(), before.revision_id, 'modelo', modelIds.join(',') || '(ninguno)',
            'usuario', evidence === 'tabla_aplicabilidad' ? 'fuerte' : 'media', 'aceptado');
        }
        const after = repo.get(id);
        audit.log('clasificacion.corregida', 'documents', id,
          { title: before.title, kind: before.doc_kind, models: before.models, classification: before.classification },
          { title: after.title, kind: after.doc_kind, models: after.models, classification: after.classification, evidence });
        return after;
      });
    },
    /** Confirma los modelos propuestos: asociaciones provisionales con evidencia + candidatos de modelo pendientes.
     *  Los modelos aún no registrados ("nuevo:…") no se confirman aquí: hay que agregarlos primero. */
    acceptCandidate(id) {
      const d = repo.get(id);
      if (!d) throw new Error('Documento inexistente.');
      const ids = new Set(d.applicability.map(a => a.model_id));
      for (const c of d.candidates.filter(x => x.field === 'modelo')) for (const v of c.value.split(',')) if (!v.startsWith('nuevo:')) ids.add(v);
      const valid = [...ids].filter(m => db.prepare('SELECT 1 FROM equipment_models WHERE id = ?').get(m));
      if (!valid.length) throw new Error('No hay un modelo propuesto para confirmar.');
      const fromText = d.applicability.some(a => a.quote) ? 'texto_portada' : 'criterio_tecnico';
      return repo.classify(id, { title: d.title, kind: d.doc_kind, language: d.language, revisionLabel: d.revision_label,
        publicationNo: d.publication_no, modelIds: valid, evidence: fromText });
    }
  };
  return repo;
}

module.exports = { documentsRepo, KINDS };
