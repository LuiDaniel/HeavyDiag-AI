'use strict';
/* Sesiones de diagnóstico: notas, códigos leídos, mediciones con confirmación de seguridad, estado.
   El motor que propone hipótesis y pasos llega en la fase 06 (v0.2). */
const { uuid, now, tx } = require('./db');
const { clean, parseNumber } = require('./catalog');

const MODES = ['sintoma', 'codigo', 'combinado'];
const STATUSES = ['abierto', 'no_resuelto', 'verificado', 'cerrado'];
const UNITS = { V: 'tension', 'Ω': 'resistencia', A: 'corriente', bar: 'presion', kPa: 'presion', psi: 'presion', '°C': 'temperatura', rpm: 'velocidad', h: 'tiempo' };

function sessionsRepo(db, audit, technicianFn, matchCode = null) {
  const touch = id => db.prepare('UPDATE diagnostic_sessions SET updated_at = ? WHERE id = ?').run(now(), id);
  const exists = id => { if (!db.prepare('SELECT 1 FROM diagnostic_sessions WHERE id = ?').get(id)) throw new Error('Sesión inexistente.'); };

  const repo = {
    MODES, STATUSES, UNITS,
    list() {
      return db.prepare(`
        SELECT s.*, x.alias AS machine_alias, m.name AS model_name, x.model_id,
          (SELECT COUNT(*) FROM measurements me WHERE me.session_id = s.id) AS measurement_count,
          (SELECT COUNT(*) FROM session_notes n WHERE n.session_id = s.id) AS note_count
        FROM diagnostic_sessions s JOIN machines x ON x.id = s.machine_id JOIN equipment_models m ON m.id = x.model_id
        ORDER BY s.updated_at DESC`).all();
    },
    get(id) {
      const s = repo.list().find(r => r.id === id);
      if (!s) return null;
      s.notes = db.prepare('SELECT * FROM session_notes WHERE session_id = ? ORDER BY created_at, rowid').all(id);
      s.steps = db.prepare('SELECT * FROM session_steps WHERE session_id = ? ORDER BY ordinal').all(id);
      s.measurements = db.prepare('SELECT * FROM measurements WHERE session_id = ? ORDER BY measured_at, rowid').all(id);
      s.codes = db.prepare(`SELECT c.*, f.description AS documented_description, f.code AS documented_code, e.page_index AS documented_page, e.printed_label AS documented_label,
                                   e.quote AS documented_quote, e.revision_id AS documented_revision, r.revision_label AS documented_revision_label, d.id AS documented_document, d.title AS documented_title,
                                   EXISTS (SELECT 1 FROM document_applicability a WHERE a.revision_id = d.current_revision_id AND a.model_id = ? AND a.status <> 'rechazado') AS documented_applies
                            FROM session_fault_codes c LEFT JOIN fault_codes f ON f.id = c.fault_code_id LEFT JOIN evidence_refs e ON e.id = f.source_ref_id
                            LEFT JOIN document_revisions r ON r.id = e.revision_id LEFT JOIN documents d ON d.id = r.document_id
                            WHERE c.session_id = ? ORDER BY c.read_at`).all(s.model_id, id);
      s.hypotheses = db.prepare('SELECT * FROM session_hypotheses WHERE session_id = ? ORDER BY weight DESC').all(id);
      s.evidence = db.prepare(`SELECT e.*, d.title, d.id AS document_id, r.revision_label, (d.current_revision_id = r.id) AS is_current FROM session_evidence se
                               JOIN evidence_refs e ON e.id = se.evidence_ref_id JOIN document_revisions r ON r.id = e.revision_id
                               JOIN documents d ON d.id = r.document_id WHERE se.session_id = ?`).all(id);
      return s;
    },
    create({ machineId, mode = 'sintoma', description, title }) {
      if (!MODES.includes(mode)) throw new Error('Modo de diagnóstico no válido.');
      if (!db.prepare('SELECT 1 FROM machines WHERE id = ?').get(machineId)) throw new Error('Elige una máquina registrada.');
      description = clean(description, 2000);
      if (!description) throw new Error('Describe el síntoma o el código para empezar.');
      title = clean(title, 90) || (description.length > 60 ? description.slice(0, 57).replace(/\s+\S*$/, '') + '…' : description);
      return tx(db, () => {
        const id = uuid();
        db.prepare(`INSERT INTO diagnostic_sessions(id, machine_id, title, mode, technician) VALUES (?,?,?,?,?)`)
          .run(id, machineId, title, mode, technicianFn() || null);
        db.prepare(`INSERT INTO session_notes(id, session_id, author, body) VALUES (?,?,?,?)`).run(uuid(), id, 'tecnico', description);
        db.prepare('UPDATE machines SET updated_at = ? WHERE id = ?').run(now(), machineId);
        audit.log('sesion.creada', 'diagnostic_sessions', id, null, { title, machineId, mode });
        return id;
      });
    },
    addNote(sessionId, body, author = 'tecnico') {
      exists(sessionId);
      body = clean(body, 4000);
      if (!body) throw new Error('La nota está vacía.');
      const id = uuid();
      db.prepare('INSERT INTO session_notes(id, session_id, author, body, verified) VALUES (?,?,?,?,?)')
        .run(id, sessionId, author, body, author === 'tecnico' ? 1 : 0);
      touch(sessionId);
      return id;
    },
    /** Código leído por el técnico. Se enlaza a un código documentado solo si existe en los manuales indexados. */
    addCode(sessionId, code) {
      exists(sessionId);
      code = clean(code, 40).toUpperCase();
      if (!code) throw new Error('Escribe el código.');
      const model = db.prepare('SELECT x.model_id FROM diagnostic_sessions s JOIN machines x ON x.id = s.machine_id WHERE s.id = ?').get(sessionId).model_id;
      const foundId = matchCode ? matchCode(code, model) : (db.prepare('SELECT id FROM fault_codes WHERE code = ? COLLATE NOCASE LIMIT 1').get(code) || {}).id;
      const doc = foundId ? { id: foundId } : null;
      const id = uuid();
      db.prepare('INSERT INTO session_fault_codes(id, session_id, code_text, fault_code_id) VALUES (?,?,?,?)').run(id, sessionId, code, doc ? doc.id : null);
      touch(sessionId);
      return { id, documented: !!doc };
    },
    /** Medición de campo. Exige confirmación explícita de las condiciones de seguridad. */
    addMeasurement(sessionId, { label, value, unit, safetyConfirmed }) {
      exists(sessionId);
      if (safetyConfirmed !== true) throw new Error('Confirma las condiciones de seguridad antes de registrar una medición.');
      const v = parseNumber(value, { thousands: false });
      if (!Number.isFinite(v)) throw new Error('El valor medido debe ser un número.');
      if (!UNITS[unit]) throw new Error('Unidad no válida.');
      label = clean(label, 120) || `Medición de ${UNITS[unit]}`;
      return tx(db, () => {
        const ordinal = db.prepare('SELECT COALESCE(MAX(ordinal),0)+1 AS n FROM session_steps WHERE session_id = ?').get(sessionId).n;
        const stepId = uuid(), mId = uuid(), at = now();
        db.prepare(`INSERT INTO session_steps(id, session_id, ordinal, title, status, requires_safety, safety_confirmed_by, safety_confirmed_at, result_text)
                    VALUES (?,?,?,?, 'realizado', 1, ?, ?, ?)`).run(stepId, sessionId, ordinal, label, technicianFn() || 'técnico', at, `${v} ${unit}`);
        db.prepare(`INSERT INTO measurements(id, session_id, step_id, quantity, value, unit, measured_at) VALUES (?,?,?,?,?,?,?)`)
          .run(mId, sessionId, stepId, UNITS[unit], v, unit, at);
        touch(sessionId);
        audit.log('medicion.registrada', 'diagnostic_sessions', sessionId, null, { label, value: v, unit, safetyConfirmedAt: at });
        return mId;
      });
    },
    setStatus(sessionId, status, conclusion) {
      exists(sessionId);
      if (!STATUSES.includes(status)) throw new Error('Estado no válido.');
      conclusion = clean(conclusion, 2000);
      if (status === 'verificado' && !conclusion) throw new Error('Para verificar el caso escribe la causa confirmada en campo.');
      const before = db.prepare('SELECT status, conclusion FROM diagnostic_sessions WHERE id = ?').get(sessionId);
      const tech = technicianFn() || 'técnico';
      db.prepare(`UPDATE diagnostic_sessions SET status = ?, conclusion = COALESCE(?, conclusion),
                  verified_by = CASE WHEN ? = 'verificado' THEN ? ELSE NULL END,
                  verified_at = CASE WHEN ? = 'verificado' THEN ? ELSE NULL END, updated_at = ? WHERE id = ?`)
        .run(status, conclusion || null, status, tech, status, now(), now(), sessionId);
      audit.log('sesion.estado', 'diagnostic_sessions', sessionId, before, { status, conclusion });
    },
    /** Respuesta pegada desde ChatGPT u otra IA externa (modo manual). Queda marcada como no verificada. */
    saveExternalAnswer(sessionId, payload, response) {
      response = clean(response, 8000);
      if (!response) throw new Error('Pega primero la respuesta.');
      return tx(db, () => {
        db.prepare(`INSERT INTO ai_exchanges(id, session_id, mode, provider, payload_sent, consent_at, response) VALUES (?,?,?,?,?,?,?)`)
          .run(uuid(), sessionId || null, 'manual', 'externo (copiar/pegar)', String(payload || ''), now(), response);
        if (sessionId) repo.addNote(sessionId, response, 'externo');
      });
    }
  };
  return repo;
}

module.exports = { sessionsRepo, MODES, STATUSES, UNITS };
