// A small PDF writer: text, lines and simple charts on numbered pages. Measurements are in points
// (72 to an inch) from the top left. Text stays real text, so it can be searched and copied. The built-in
// PDF fonts only cover Western European letters, so a line with anything else is drawn as a picture.
const W1 = '278 278 355 556 556 889 667 191 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 278 278 584 584 584 556 1015 667 667 722 722 667 611 778 722 278 500 667 556 833 722 778 667 778 722 667 611 722 667 944 667 667 611 278 278 278 469 556 333 556 556 500 556 556 278 556 556 222 222 500 222 833 556 556 556 556 333 500 278 556 500 722 500 500 500 334 260 334 584'.split(' ').map(Number);
const W2 = '278 333 474 556 556 889 722 238 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 333 333 584 584 584 611 975 722 722 722 722 667 611 778 722 278 556 722 611 833 722 778 667 778 722 667 611 722 667 944 667 667 611 333 278 333 584 556 333 556 611 556 611 556 333 611 611 278 278 556 278 889 611 611 611 611 389 556 333 611 556 778 556 556 500 389 280 389 584'.split(' ').map(Number);
const HIGH = { '€': 128, '‚': 130, '„': 132, '…': 133, '‰': 137, 'Š': 138, '‹': 139, 'Œ': 140, 'Ž': 142, '‘': 145, '’': 146, '“': 147, '”': 148, '•': 149, '–': 150, '—': 151, '™': 153, 'š': 154, '›': 155, 'œ': 156, 'ž': 158, 'Ÿ': 159 };
const WIDE = { '…': 1000, '—': 1000, '™': 1000, 'Œ': 1000, 'œ': 944, '‘': 222, '’': 222, '•': 350, '°': 400, '·': 278 };
const clean = s => String(s ?? '').normalize('NFC').replace(/→/g, 'to').replace(/≥/g, '>=').replace(/≤/g, '<=').replace(/μ/g, 'µ').replace(/[\u202f\u2009\u00a0]/g, ' ').replace(/[\u200b-\u200f\ufeff]/g, '').replace(/\s+/g, ' ').trim();
const code = c => { const n = c.codePointAt(0); return HIGH[c] || ((n >= 32 && n < 127) || (n > 160 && n < 256) ? n : 0); };
const plain = s => [...s].every(code);
const FONT = '-apple-system, system-ui, sans-serif', SCALE = 4;
let pen; const brush = (size, bold) => { pen ||= document.createElement('canvas').getContext('2d'); pen.font = `${bold ? 600 : 400} ${size}px ${FONT}`; return pen; };
const latin = s => new TextEncoder().encode(s); // only ever given plain ASCII
const n2 = v => String(Math.round(v * 100) / 100);

export function width(s, size, bold) {
  s = clean(s);
  if (!plain(s)) return brush(size, bold).measureText(s).width;
  const t = bold ? W2 : W1; let w = 0;
  for (const c of s) w += t[c.normalize('NFD').charCodeAt(0) - 32] ?? WIDE[c] ?? 556;
  return w * size / 1000;
}
// Break text into lines that fit. A word longer than a whole line is split.
export function wrap(s, max, size, bold) {
  const out = []; let cur = '';
  for (let word of clean(s).split(' ')) {
    if (cur && width(cur + ' ' + word, size, bold) <= max) { cur += ' ' + word; continue; }
    if (cur) out.push(cur);
    while (width(word, size, bold) > max) { let i = [...word].length; const l = [...word]; while (i > 1 && width(l.slice(0, i).join(''), size, bold) > max) i--; out.push(l.slice(0, i).join('')); word = l.slice(i).join(''); }
    cur = word;
  }
  if (cur || !out.length) out.push(cur);
  return out;
}

export function makePdf({ w = 612, h = 792, title = '' } = {}) {
  const pages = [], pics = []; let ops;
  const rgb = c => [1, 3, 5].map(i => n2(parseInt(c.slice(i, i + 2), 16) / 255)).join(' ');
  const d = {
    w, h, pages,
    page() { pages.push(ops = []); return d; },
    on(i) { ops = pages[i]; return d; },
    text(x, y, s, { size = 10, bold = false, color = '#0f1311', align = 'left' } = {}) {
      s = clean(s); if (!s) return d;
      const wd = width(s, size, bold); if (align === 'right') x -= wd; else if (align === 'center') x -= wd / 2;
      if (plain(s)) ops.push(`BT /${bold ? 'B' : 'R'} ${n2(size)} Tf ${rgb(color)} rg ${n2(x)} ${n2(h - y)} Td <${[...s].map(c => code(c).toString(16).padStart(2, '0')).join('')}> Tj ET`);
      else {
        const c = document.createElement('canvas'), ht = size * 1.5; c.width = Math.ceil(wd * SCALE) + 4; c.height = Math.ceil(ht * SCALE);
        const k = c.getContext('2d'); k.fillStyle = '#fff'; k.fillRect(0, 0, c.width, c.height); k.scale(SCALE, SCALE); k.font = brush(size, bold).font; k.fillStyle = color; k.fillText(s, 0, size * 1.1);
        pics.push({ w: c.width, h: c.height, data: Uint8Array.from(atob(c.toDataURL('image/jpeg', .92).split(',')[1]), q => q.charCodeAt(0)) });
        ops.push(`q ${n2(c.width / SCALE)} 0 0 ${n2(c.height / SCALE)} ${n2(x)} ${n2(h - y - ht + size * 1.1)} cm /P${pics.length} Do Q`);
      }
      return d;
    },
    line(pts, { width: lw = 1, color = '#d5ddd9', dash } = {}) {
      if (pts.length < 2) return d;
      ops.push(`q ${n2(lw)} w 1 J 1 j ${rgb(color)} RG ${dash ? `[${dash}] 0 d ` : ''}${pts.map(([x, y], i) => `${n2(x)} ${n2(h - y)} ${i ? 'l' : 'm'}`).join(' ')} S Q`); return d;
    },
    rect(x, y, rw, rh, color) { ops.push(`${rgb(color)} rg ${n2(x)} ${n2(h - y - rh)} ${n2(rw)} ${n2(rh)} re f`); return d; },
    dot(x, y, r, color) {
      const k = r * .5523, X = n2(x), Y = h - y, p = (a, b) => `${n2(x + a)} ${n2(Y + b)}`;
      ops.push(`${rgb(color)} rg ${X} ${n2(Y + r)} m ${p(k, r)} ${p(r, k)} ${p(r, 0)} c ${p(r, -k)} ${p(k, -r)} ${p(0, -r)} c ${p(-k, -r)} ${p(-r, -k)} ${p(-r, 0)} c ${p(-r, k)} ${p(-k, r)} ${p(0, r)} c f`); return d;
    },
    blob() {
      const parts = [], at = []; let len = 0;
      const add = b => { b = typeof b === 'string' ? latin(b) : b; parts.push(b); len += b.length; };
      const obj = (id, head, stream) => { at[id] = len; add(`${id} 0 obj\n${head}`); if (stream) { add('\nstream\n'); add(stream); add('\nendstream'); } add('\nendobj\n'); };
      const first = 6 + pics.length, utf = s => 'FEFF' + [...Array(s.length)].map((_, i) => s.charCodeAt(i).toString(16).padStart(4, '0')).join('');
      add('%PDF-1.4\n');
      obj(1, '<< /Type /Catalog /Pages 2 0 R /Lang (en) /ViewerPreferences << /DisplayDocTitle true >> >>');
      obj(2, `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${first + i * 2} 0 R`).join(' ')}] >>`);
      obj(3, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
      obj(4, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
      obj(5, `<< /Title <${utf(title)}> >>`);
      pics.forEach((p, i) => obj(6 + i, `<< /Type /XObject /Subtype /Image /Width ${p.w} /Height ${p.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.data.length} >>`, p.data));
      pages.forEach((o, i) => {
        const body = latin(o.join('\n'));
        obj(first + i * 2, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${n2(w)} ${n2(h)}] /Contents ${first + i * 2 + 1} 0 R /Resources << /Font << /R 3 0 R /B 4 0 R >> ${pics.length ? `/XObject << ${pics.map((_, j) => `/P${j + 1} ${6 + j} 0 R`).join(' ')} >>` : ''} >> >>`);
        obj(first + i * 2 + 1, `<< /Length ${body.length} >>`, body);
      });
      const xref = len;
      add(`xref\n0 ${at.length}\n0000000000 65535 f \n${at.slice(1).map(o => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${at.length} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
      return new Blob(parts, { type: 'application/pdf' });
    }
  };
  return d;
}
