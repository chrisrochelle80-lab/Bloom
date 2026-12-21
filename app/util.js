// Small helpers shared across the app.
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

export const esc = v => String(v ?? '').replace(/[&<>"']/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

const pad = n => String(n).padStart(2, '0');
export const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const today = () => ymd(new Date());
export const nowTime = () => { const d = new Date(); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };

// Parse YYYY-MM-DD as a local date (never UTC).
export const pd = s => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, m - 1, d); };
export const ms = s => pd(s).getTime();
// Whole days from a to b (b - a).
export const diff = (a, b) => Math.round((pd(b) - pd(a)) / 864e5);
export const add = (s, n) => { const d = pd(s); d.setDate(d.getDate() + n); return ymd(d); };
export const addMonths = (s, n) => {
  const d = pd(s), day = d.getDate();
  d.setMonth(d.getMonth() + n);
  if (d.getDate() !== day) d.setDate(0);
  return ymd(d);
};

export const fmt = (s, o = {}) => {
  if (!s) return '';
  const d = pd(s);
  const otherYear = d.getFullYear() !== new Date().getFullYear();
  return d.toLocaleDateString(undefined, {
    month: o.long ? 'long' : 'short', day: 'numeric',
    ...(otherYear || o.year ? { year: 'numeric' } : {}),
    ...(o.wd ? { weekday: o.wd === 'long' ? 'long' : 'short' } : {})
  });
};
export const fmtTime = t => {
  if (!t) return '';
  const [h, m] = t.split(':').map(Number);
  const d = new Date(); d.setHours(h, m);
  return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
};
export const rel = s => {
  const n = diff(today(), s);
  if (n === 0) return 'today';
  if (n === 1) return 'tomorrow';
  if (n === -1) return 'yesterday';
  return n > 0 ? `in ${n} days` : `${-n} days ago`;
};

// "Day 12", or "3 days before" for anything ahead of the start date.
export const dayLabel = (start, d) => { const n = diff(start, d); return n >= 0 ? `Day ${n + 1}` : `${plural(-n, 'day')} before`; };

export const num = v => { if (v === '' || v == null) return null; const n = parseFloat(v); return isNaN(n) ? null : n; };
export const r2 = n => Math.round(n * 100) / 100;
export const r3 = n => Math.round(n * 1000) / 1000;
export const r1 = n => Math.round(n * 10) / 10;
export const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
export const plural = (n, w, p = w + 's') => `${n} ${n === 1 ? w : p}`;
