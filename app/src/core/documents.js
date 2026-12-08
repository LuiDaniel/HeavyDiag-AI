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
               r.size_bytes, r.page_count, r.text_layer, r.imported_at,
               (SELECT COUNT(*) FROM document_revisions rr WHERE rr.document_id = d.id) AS revision_count
        FROM documents d LEFT JOIN document_revisions r ON r.id = d.current_revision_id
        ORDER BY r.imported_at DESC, d.created_at DESC`).all();
      const app = db.prepare(`SELECT a.revision_id, a.model_id, a.status FROM document_applicability a
                              WHERE a.model_id IS NOT NULL AND a.status <> 'rechazado'`).all();
      const cands = db.prepare(`SELECT revision_id, field, value, method, strength, status FROM classification_candidates
                                WHERE status = 'pendiente'`).all();
      return docs.map(d => ({
        ...d,
        kind_label: KINDS[d.doc_kind] || d.doc_kind,
        models: app.filter(a => a.revision_id === d.revision_id).map(a => a.model_id),
        candidates: cands.filter(c => c.revision_id === d.revision_id)
      }));
    },
    get(id) { return repo.list().find(d => d.id === id) || null; },
    /** Búsqueda por título, nombre de archivo y tipo. La búsqueda dentro del contenido llega en la fase 04 (FTS5). */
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
    revisions(id) {
      return db.prepare('SELECT * FROM document_revisions WHERE document_id = ? ORDER BY imported_at').all(id);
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
          db.prepare(`UPDATE document_applicability SET status = 'rechazado', decided_at = ? WHERE revision_id = ? AND status <> 'rechazado'`)
            .run(now(), before.revision_id);
          const ins = db.prepare(`INSERT INTO document_applicability(id, revision_id, model_id, status, decided_by, decided_at) VALUES (?,?,?,?,?,?)`);
          for (const m of modelIds) ins.run(uuid(), before.revision_id, m, 'validado', 'técnico', now());
          db.prepare(`UPDATE classification_candidates SET status = 'corregido' WHERE revision_id = ? AND status = 'pendiente'`).run(before.revision_id);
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
    /** Acepta el candidato pendiente de modelo propuesto en la importación. */
    acceptCandidate(id) {
      const d = repo.get(id);
      const c = d && d.candidates.find(x => x.field === 'modelo');
      if (!c) throw new Error('No hay candidato pendiente.');
      return repo.classify(id, { title: d.title, kind: d.doc_kind, language: d.language, revisionLabel: d.revision_label,
        modelIds: c.value.split(','), evidence: 'criterio_tecnico' });
    }
  };
  return repo;
}

module.exports = { documentsRepo, KINDS };
