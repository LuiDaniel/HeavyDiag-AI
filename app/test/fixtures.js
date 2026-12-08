'use strict';
/* Generador de FIXTURES SINTÉTICOS para pruebas: PDF con capa de texto, PDF "escaneado"
   (solo imagen), imágenes y DOCX mínimos. El contenido es inventado y está marcado como
   sintético: no reproduce manuales reales ni datos técnicos de ningún fabricante. */
const zlib = require('node:zlib');

/** PDF válido. pages: [{ lines: ['texto', …] }] o [{ image: { width, height, rgb: Buffer } }] */
function makePdf(pages) {
  const objs = [];
  const add = body => { objs.push(body); return objs.length; };
  const catalog = add(null), pagesObj = add(null);
  const font = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const kids = [];
  for (const p of pages) {
    let content, resources;
    if (p.image) {
      const { width, height, rgb } = p.image;
      const data = zlib.deflateSync(rgb);
      const img = add({ dict: `<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /Length ${data.length} >>`, data });
      content = `q 612 0 0 ${Math.round(612 * height / width)} 0 ${792 - Math.round(612 * height / width)} cm /Im0 Do Q`;
      resources = `<< /XObject << /Im0 ${img} 0 R >> >>`;
    } else {
      const esc = s => s.replace(/[\\()]/g, m => '\\' + m);
      content = 'BT /F1 14 Tf 18 TL 60 740 Td ' + p.lines.map(l => `(${esc(l)}) Tj T*`).join(' ') + ' ET';
      resources = `<< /Font << /F1 ${font} 0 R >> >>`;
    }
    const cbuf = Buffer.from(content, 'latin1');
    const c = add({ dict: `<< /Length ${cbuf.length} >>`, data: cbuf });
    kids.push(add(`<< /Type /Page /Parent ${pagesObj} 0 R /MediaBox [0 0 612 792] /Resources ${resources} /Contents ${c} 0 R >>`));
  }
  objs[catalog - 1] = `<< /Type /Catalog /Pages ${pagesObj} 0 R >>`;
  objs[pagesObj - 1] = `<< /Type /Pages /Kids [${kids.map(k => k + ' 0 R').join(' ')}] /Count ${kids.length} >>`;
  const parts = [Buffer.from('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n', 'latin1')];
  let pos = parts[0].length;
  const offsets = [];
  objs.forEach((o, i) => {
    offsets.push(pos);
    const chunk = typeof o === 'string'
      ? Buffer.from(`${i + 1} 0 obj\n${o}\nendobj\n`, 'latin1')
      : Buffer.concat([Buffer.from(`${i + 1} 0 obj\n${o.dict}\nstream\n`, 'latin1'), o.data, Buffer.from('\nendstream\nendobj\n', 'latin1')]);
    parts.push(chunk); pos += chunk.length;
  });
  const xref = `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offsets.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('') +
    `trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${pos}\n%%EOF\n`;
  parts.push(Buffer.from(xref, 'latin1'));
  return Buffer.concat(parts);
}

/** Dibuja líneas de texto en una imagen (para simular un escaneo). Devuelve { width, height, rgb, png }. */
function textImage(lines, { width = 1275, height = 1650, size = 40 } = {}) {
  const { createCanvas } = require('@napi-rs/canvas');
  const c = createCanvas(width, height);
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, width, height);
  g.fillStyle = '#111111'; g.font = `${size}px sans-serif`;
  lines.forEach((l, i) => g.fillText(l, 90, 150 + i * size * 1.6));
  const rgba = g.getImageData(0, 0, width, height).data;
  const rgb = Buffer.alloc(width * height * 3);
  for (let i = 0, j = 0; i < rgba.length; i += 4, j += 3) { rgb[j] = rgba[i]; rgb[j + 1] = rgba[i + 1]; rgb[j + 2] = rgba[i + 2]; }
  return { width, height, rgb, png: c.toBuffer('image/png') };
}

/** DOCX mínimo (ZIP sin compresión) con un párrafo por línea. */
function makeDocx(lines) {
  const xml = s => s.replace(/[<>&]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c]));
  const files = {
    '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
    '_rels/.rels': '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    'word/document.xml': '<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
      lines.map(l => `<w:p><w:r><w:t>${xml(l)}</w:t></w:r></w:p>`).join('') + '</w:body></w:document>'
  };
  const local = [], central = [];
  let off = 0;
  for (const [name, text] of Object.entries(files)) {
    const data = Buffer.from(text, 'utf8'), n = Buffer.from(name), crc = zlib.crc32(data);
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt32LE(crc, 14); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(n.length, 26);
    local.push(h, n, data);
    const cd = Buffer.alloc(46); cd.writeUInt32LE(0x02014b50, 0); cd.writeUInt16LE(20, 4); cd.writeUInt16LE(20, 6); cd.writeUInt32LE(crc, 16); cd.writeUInt32LE(data.length, 20); cd.writeUInt32LE(data.length, 24); cd.writeUInt16LE(n.length, 28); cd.writeUInt32LE(off, 42);
    central.push(cd, n);
    off += 30 + n.length + data.length;
  }
  const cdBuf = Buffer.concat(central);
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(files).length, 8); end.writeUInt16LE(Object.keys(files).length, 10); end.writeUInt32LE(cdBuf.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...local, cdBuf, end]);
}

module.exports = { makePdf, textImage, makeDocx };
