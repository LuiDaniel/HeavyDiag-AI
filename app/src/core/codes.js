'use strict';
/* Códigos de falla HALLADOS EN EL TEXTO de los documentos (fase 04).
   Regla del kit: nunca inventar códigos. Aquí solo se reconoce lo que está escrito en una página,
   tal cual aparece, con la línea completa como evidencia. La "descripción" es el resto de esa línea,
   copiado literalmente; nunca se genera.

   Formatos reconocidos (conservador a propósito):
   - CID-FMI (Caterpillar):  "CID 0168 FMI 03", "MID 036 CID 0168 FMI 03", "CID-FMI 168-03"
   - SPN-FMI (J1939):        "SPN 110 FMI 0", "SPN 110-FMI 0"
   - EID (eventos CAT):      "EID 0360", y "E0360" / "E360 (2)" solo si la línea habla de evento/código/advertencia
   Clave normalizada (sin ceros a la izquierda) para encontrarlos como los escribe el técnico:
   CID-168-3, SPN-110-0, EID-360. */

const VERSION = 'codigos-1';
const SEP = '\\s*[-–:#/]?\\s*';
const PATTERNS = [
  { protocol: 'CID-FMI', re: new RegExp(`\\b(?:MID${SEP}\\d{1,3}\\s*[-–]?\\s*)?CID${SEP}(\\d{1,4})${SEP}FMI${SEP}(\\d{1,2})\\b`, 'gi'), key: m => `CID-${+m[1]}-${+m[2]}` },
  { protocol: 'CID-FMI', re: /\bCID\s*[-–/]\s*FMI\s*[:#]?\s*(\d{1,4})\s*[-–]\s*(\d{1,2})\b/gi, key: m => `CID-${+m[1]}-${+m[2]}` },
  { protocol: 'SPN-FMI', re: new RegExp(`\\bSPN${SEP}(\\d{1,6})\\s*[-–/,]?\\s*FMI${SEP}(\\d{1,2})\\b`, 'gi'), key: m => `SPN-${+m[1]}-${+m[2]}` },
  { protocol: 'EID', re: /\bEID\s*[-–:#]?\s*(\d{1,4})\b(?:\s*\(([1-3])\))?/gi, key: m => `EID-${+m[1]}` },
  { protocol: 'EID', re: /\bE(\d{3,4})\b(?:\s*\(([1-3])\))?/g, key: m => `EID-${+m[1]}`, needsContext: /\b(evento|event|c[oó]digo|code|advertencia|warning|EID)\b/i }
];

/** Códigos en las páginas: [{ code, key, protocol, description, page, quote }]. Uno por clave y página. */
function findCodes(pages, max = 5000) {
  const out = [];
  for (const p of pages || []) {
    if (!p || !p.text) continue;
    const seen = new Set();
    for (const raw of String(p.text).split(/\n/)) {
      const line = raw.replace(/\s+/g, ' ').trim();
      if (line.length < 3) continue;
      const taken = [];
      for (const pat of PATTERNS) {
        if (pat.needsContext && !pat.needsContext.test(line)) continue;
        pat.re.lastIndex = 0;
        let m;
        while ((m = pat.re.exec(line))) {
          const start = m.index, end = start + m[0].length;
          if (taken.some(([a, b]) => start < b && end > a)) continue;   // ya reconocido por un formato más específico
          taken.push([start, end]);
          const key = pat.key(m);
          if (seen.has(key)) continue;
          seen.add(key);
          const description = line.slice(end).replace(/^[\s:–—\-.|]+/, '').trim().slice(0, 200) || null;
          out.push({ code: m[0].trim(), key, protocol: pat.protocol, description, page: p.index, quote: line.slice(0, 300) });
          if (out.length >= max) return out;
        }
      }
    }
  }
  return out;
}

/** Claves posibles para lo que escribe el técnico ("168-03", "CID 168 FMI 3", "E0360", "spn 110 fmi 0"). */
function codeKeys(input) {
  const s = String(input || '').trim();
  if (!s) return [];
  const keys = new Set();
  for (const pat of PATTERNS) {
    if (pat.needsContext && !/^\s*E\d{3,4}\b/i.test(s)) continue;
    const re = new RegExp(pat.re.source, 'gi');
    let m;
    while ((m = re.exec(s))) keys.add(pat.key(m));
  }
  const bare = /^\s*(\d{1,6})\s*[-–/ ]\s*(\d{1,2})\s*$/.exec(s);
  if (bare) { keys.add(`CID-${+bare[1]}-${+bare[2]}`); keys.add(`SPN-${+bare[1]}-${+bare[2]}`); }
  return [...keys];
}

module.exports = { findCodes, codeKeys, VERSION };
