// Shared state, defaults, storage helpers, form builders and the bottom sheet.
import { DB } from './db.js';
import * as U from './util.js';
const { $, $$, esc } = U;

export const S = { set: null, recs: [], urls: new Map(), ui: {} };

export const ALL_SITES = ['L thigh', 'R thigh', 'L ventrogluteal', 'R ventrogluteal', 'L dorsogluteal', 'R dorsogluteal', 'L deltoid', 'R deltoid', 'L abdomen', 'R abdomen'];
export const INJ_NAMES = ['Estradiol valerate', 'Estradiol cypionate', 'Estradiol enanthate', 'Testosterone cypionate', 'Testosterone enanthate'];
export const FREQ = [[0, 'As needed'], [1, 'Once a day'], [2, 'Twice a day'], [3, 'Three times a day'], [7, 'Days of the week']];
export const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const SLOTS = { 0: [], 1: ['Daily'], 2: ['Morning', 'Evening'], 3: ['Morning', 'Midday', 'Evening'] };
export const LEVELS = ['None', 'Slight', 'Noticeable', 'Big'];
export const POSES = [
  { k: 'front', l: 'Front', tip: 'Stand straight, arms a little away from your body, feet hip-width apart.' },
  { k: 'left', l: 'Left side', tip: 'Turn so your left side faces the camera. Arms relaxed.' },
  { k: 'right', l: 'Right side', tip: 'Turn so your right side faces the camera. Arms relaxed.' },
  { k: 'back', l: 'Back', tip: 'Face away from the camera, same stance as the front photo.' },
  { k: 'face', l: 'Face', tip: 'Straight on, neutral expression, hair back if you can.' },
  { k: 'profile', l: 'Face profile', tip: 'Side view of your face, chin level.' },
  { k: 'chest', l: 'Chest', tip: 'Same height and distance each time, arms at your sides.' },
  { k: 'other', l: 'Other', tip: 'Anything else you want to remember: an outfit, a look, a moment.' }
];
export const poseName = k => POSES.find(p => p.k === k)?.l || 'Photo';

export const DEF = () => ({
  id: 'settings', type: 'settings', setup: false, name: '', startDate: U.today(), units: 'imperial',
  pin: null, lastBackup: null, remind: { inj: '19:00', Morning: '08:00', Midday: '13:00', Evening: '20:00', Daily: '09:00' },
  meds: [
    { id: 'inj', kind: 'injection', name: '', conc: null, dose: null, interval: 7, sites: ['L thigh', 'R thigh', 'L ventrogluteal', 'R ventrogluteal'], active: true },
    { id: 'spiro', kind: 'pill', name: 'Spironolactone', strength: '50 mg', slots: ['Morning', 'Evening'], perDose: 1, stock: null, refillAt: 10, active: true },
    { id: 'cialis', kind: 'pill', name: 'Cialis (tadalafil)', strength: '5 mg', slots: ['Daily'], perDose: 1, stock: null, refillAt: 7, active: true }
  ],
  supplies: [
    { id: 'syr', name: 'Syringes', count: null, perInj: 1 },
    { id: 'draw', name: 'Drawing needles', count: null, perInj: 1 },
    { id: 'injn', name: 'Injection needles', count: null, perInj: 1 },
    { id: 'swab', name: 'Alcohol swabs', count: null, perInj: 2 }
  ],
  scales: [
    { k: 'mood', l: 'Mood', lo: 'Low', hi: 'Great', good: 1 },
    { k: 'energy', l: 'Energy', lo: 'Drained', hi: 'Energized', good: 1 },
    { k: 'anxiety', l: 'Anxiety', lo: 'Calm', hi: 'Very anxious', good: -1 },
    { k: 'sleep', l: 'Sleep', lo: 'Poor', hi: 'Restful', good: 1 },
    { k: 'dysphoria', l: 'Dysphoria', lo: 'None', hi: 'Intense', good: -1 },
    { k: 'euphoria', l: 'Euphoria', lo: 'None', hi: 'Glowing', good: 1 },
    { k: 'body', l: 'At home in my body', lo: 'Not at all', hi: 'Completely', good: 1 },
    { k: 'libido', l: 'Libido', lo: 'None', hi: 'High', good: 0 },
    { k: 'focus', l: 'Focus', lo: 'Foggy', hi: 'Sharp', good: 1 },
    { k: 'sensitivity', l: 'Emotional sensitivity', lo: 'Muted', hi: 'Very tender', good: 0 },
    { k: 'irritability', l: 'Irritability', lo: 'Patient', hi: 'Short-fused', good: -1 }
  ],
  symptoms: ['Breast tenderness', 'Dizziness', 'Frequent urination', 'Extra thirsty', 'Fatigue', 'Headache', 'Nausea', 'Hot flashes', 'Muscle cramps', 'Brain fog', 'Crying more easily', 'Injection soreness', 'Skin breakout', 'Bloating'],
  areas: [
    { k: 'breast', l: 'Breast / chest growth' }, { k: 'nipple', l: 'Nipple sensitivity' }, { k: 'skin', l: 'Softer skin' },
    { k: 'bodyhair', l: 'Body hair' }, { k: 'facehair', l: 'Facial hair' }, { k: 'scalp', l: 'Scalp hair' },
    { k: 'face', l: 'Face shape' }, { k: 'fat', l: 'Hips / fat redistribution' }, { k: 'muscle', l: 'Muscle mass / strength' },
    { k: 'odor', l: 'Body odor' }, { k: 'sexual', l: 'Sexual function' }, { k: 'smell', l: 'Taste / smell' },
    { k: 'temp', l: 'Feeling cold' }, { k: 'emotion', l: 'Emotional range' }
  ],
  measures: [
    { k: 'bust', l: 'Bust' }, { k: 'underbust', l: 'Underbust' }, { k: 'waist', l: 'Waist' }, { k: 'hips', l: 'Hips' },
    { k: 'thigh', l: 'Thigh' }, { k: 'arm', l: 'Upper arm' }, { k: 'shoulders', l: 'Shoulders' }
  ],
  labs: [
    { k: 'e2', l: 'Estradiol', u: 'pg/mL', lo: null, hi: null },
    { k: 't', l: 'Testosterone (total)', u: 'ng/dL', lo: null, hi: null },
    { k: 'k', l: 'Potassium', u: 'mmol/L', lo: 3.5, hi: 5.0 },
    { k: 'prl', l: 'Prolactin', u: 'ng/mL', lo: null, hi: null },
    { k: 'shbg', l: 'SHBG', u: 'nmol/L', lo: null, hi: null },
    { k: 'lh', l: 'LH', u: 'mIU/mL', lo: null, hi: null },
    { k: 'cr', l: 'Creatinine', u: 'mg/dL', lo: null, hi: null },
    { k: 'alt', l: 'ALT', u: 'U/L', lo: null, hi: null },
    { k: 'hct', l: 'Hematocrit', u: '%', lo: null, hi: null }
  ]
});

// ---------- record access ----------
export const byDate = (a, b) => ((b.date || '') + (b.time || '')).localeCompare((a.date || '') + (a.time || ''));
export const L = t => S.recs.filter(r => r.type === t).sort(byDate);
export const find = id => S.recs.find(r => r.id === id);
export const med = id => S.set.meds.find(m => m.id === id);
export const injMeds = () => S.set.meds.filter(m => m.kind === 'injection' && m.active !== false);
export const pillMeds = () => S.set.meds.filter(m => m.kind === 'pill' && m.active !== false);
export const vol = (m, dose) => (m && m.conc && dose != null) ? U.r2(dose / m.conc) : null;
export const dayN = d => U.diff(S.set.startDate, d) + 1;
export const wu = () => S.set.units === 'metric' ? 'kg' : 'lb';
export const lu = () => S.set.units === 'metric' ? 'cm' : 'in';
export const hasSpiro = () => S.set.meds.some(m => /spiro/i.test(m.name) && m.active !== false);

export const lastInj = id => L('injection').find(r => r.medId === id);
export const nextDue = m => { const l = lastInj(m.id); return l ? U.add(l.date, m.interval || 7) : S.set.startDate; };
export function suggestSite(m) {
  const used = {};
  for (const r of L('injection')) if (r.medId === m.id && !(r.site in used)) used[r.site] = r.date + (r.time || '');
  const sites = m.sites?.length ? m.sites : ALL_SITES;
  let best = null;
  for (const s of sites) { if (!(s in used)) return s; if (!best || used[s] < used[best]) best = s; }
  return best;
}
export const vials = id => L('vial').filter(v => v.medId === id && !v.done).reverse();
export const activeVial = id => vials(id).find(v => v.remainMl > 0);
export function dosesLeft(m) {
  const vs = vials(m.id), v = vol(m, m.dose);
  if (!vs.length || !v) return null;
  return vs.reduce((n, x) => n + Math.floor((x.remainMl + 1e-6) / v), 0);
}
// Pills can run daily (slots per day) or on chosen weekdays (m.days = [0-6], one dose on each).
export const weekly = m => !!m.days?.length;
export const freqKey = m => weekly(m) ? 7 : m.slots.length;
export const dueOn = (m, date) => !weekly(m) || m.days.includes(U.pd(date).getDay());
export const nextDueDay = (m, from = U.today()) => { for (let i = 0; i < 7; i++) { const d = U.add(from, i); if (dueOn(m, d)) return d; } return from; };
export function freqText(m) {
  if (!weekly(m)) return FREQ.find(f => f[0] === m.slots.length)?.[1] || '';
  const n = m.days.length;
  return `${['Once', 'Twice', 'Three times'][n - 1] || n + ' times'} a week (${[...m.days].sort().map(d => WD[d]).join(', ')})`;
}
// doses expected between two dates, inclusive
export function dosesExpected(m, from, to) {
  if (!weekly(m)) return m.slots.length * Math.max(0, U.diff(from, to) + 1);
  let n = 0; for (let d = from; d <= to; d = U.add(d, 1)) if (dueOn(m, d)) n++;
  return n;
}
export const pillDaysLeft = m => {
  const perDay = (weekly(m) ? m.days.length / 7 : (m.slots.length || 1)) * (m.perDose || 1);
  return m.stock == null ? null : Math.floor(m.stock / perDay);
};

export function milestones() {
  const s = S.set.startDate, out = [
    ['First dose', s], ['1 week', U.add(s, 7)], ['2 weeks', U.add(s, 14)], ['1 month', U.addMonths(s, 1)],
    ['2 months', U.addMonths(s, 2)], ['3 months', U.addMonths(s, 3)], ['6 months', U.addMonths(s, 6)],
    ['9 months', U.addMonths(s, 9)], ['1 year', U.addMonths(s, 12)], ['18 months', U.addMonths(s, 18)]
  ];
  for (let y = 2; y <= 10; y++) out.push([`${y} years`, U.addMonths(s, 12 * y)]);
  return out.map(([label, date]) => ({ label, date }));
}

// ---------- persistence ----------
export async function put(rec) {
  rec.id ||= U.uid();
  rec.at ||= Date.now();
  const i = S.recs.findIndex(r => r.id === rec.id);
  if (i >= 0) S.recs[i] = rec; else S.recs.push(rec);
  try { await DB.put('records', rec); } catch (e) { toast('Could not save. Storage error.'); console.error(e); }
  return rec;
}
export async function drop(rec) {
  S.recs = S.recs.filter(r => r.id !== rec.id);
  await DB.del('records', rec.id);
}
export const saveSet = () => DB.put('records', S.set);

export async function blobUrl(id) {
  if (S.urls.has(id)) return S.urls.get(id);
  const b = await DB.get('blobs', id);
  if (!b) return null;
  const u = URL.createObjectURL(new Blob([b.buf], { type: b.mime || 'image/jpeg' }));
  S.urls.set(id, u);
  return u;
}
export async function photoFile(p) {
  const b = await DB.get('blobs', p.id);
  if (!b) return null;
  return new File([b.buf], `bloom-${p.date}-${p.pose}.jpg`, { type: b.mime || 'image/jpeg' });
}

// ---------- UI bits ----------
let toastT;
export function toast(msg, act, fn, ms) {
  const t = $('#toast');
  t.innerHTML = `<span>${esc(msg)}</span>${act ? `<button type="button">${esc(act)}</button>` : ''}`;
  if (act) t.querySelector('button').onclick = () => { t.classList.remove('show'); fn(); };
  t.classList.add('show');
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.remove('show'), ms || (act ? 6000 : 2200));
}

export const F = {
  text: (n, l, v = '', a = '') => `<label class="f"><span>${l}</span><input name="${n}" value="${esc(v)}" autocomplete="off" ${a}></label>`,
  num: (n, l, v, a = '') => `<label class="f"><span>${l}</span><input name="${n}" type="number" inputmode="decimal" step="any" value="${v ?? ''}" ${a}></label>`,
  date: (n, l, v, a = '') => `<label class="f"><span>${l}</span><input name="${n}" type="date" value="${esc(v || '')}" ${a}></label>`,
  time: (n, l, v, a = '') => `<label class="f"><span>${l}</span><input name="${n}" type="time" value="${esc(v || '')}" ${a}></label>`,
  area: (n, l, v = '', a = '') => `<label class="f"><span>${l}</span><textarea name="${n}" ${a}>${esc(v)}</textarea></label>`,
  sel: (n, l, opts, v, a = '') => `<label class="f"><span>${l}</span><select name="${n}" ${a}>${opts.map(o => {
    const [val, lab] = Array.isArray(o) ? o : [o, o];
    return `<option value="${esc(val)}" ${String(val) === String(v ?? '') ? 'selected' : ''}>${esc(lab)}</option>`;
  }).join('')}</select></label>`,
  // tap-to-pick scale; tap the chosen value again to clear it
  scale: (n, l, v, lo, hi, opts) => {
    opts ||= [1, 2, 3, 4, 5].map(i => [i, i]);
    return `<fieldset class="scale ${opts.length === 4 ? 'four' : ''}"><legend>${esc(l)}</legend><div class="opts">${opts.map(([val, lab]) =>
      `<label><input type="radio" name="${n}" value="${val}" ${v != null && String(v) === String(val) ? 'checked data-was="1"' : ''}><span>${esc(lab)}</span></label>`).join('')}</div>${lo || hi ? `<div class="ends"><span>${esc(lo)}</span><span>${esc(hi)}</span></div>` : ''}</fieldset>`;
  },
  chip: (n, val, on, type = 'checkbox') => `<label class="chip"><input type="${type}" name="${n}" value="${esc(val)}" ${on ? 'checked' : ''}>${esc(val)}</label>`
};

// Bottom sheet. onSave(formData, form) -> false keeps it open.
export function sheet(title, body, onSave, o = {}) {
  const d = $('#sheet');
  d.innerHTML = `<form class="sh" novalidate><header><button type="button" class="lnk" data-x>${onSave ? 'Cancel' : 'Close'}</button><h2>${esc(title)}</h2>${onSave ? `<button class="lnk" type="submit"><b>${o.saveLabel || 'Save'}</b></button>` : '<span></span>'}</header><div class="shb">${body}${o.del ? `<button type="button" class="btn danger wide" data-del style="margin-top:28px">${o.delLabel || 'Delete'}</button>` : ''}</div></form>`;
  const f = d.querySelector('form');
  f.onsubmit = async e => {
    e.preventDefault();
    if (!f.checkValidity()) { f.reportValidity(); return; }
    const r = await onSave(new FormData(f), f);
    if (r !== false) d.close();
  };
  d.querySelector('[data-x]').onclick = () => d.close();
  if (o.del) d.querySelector('[data-del]').onclick = async () => { d.close(); await o.del(); };
  f.addEventListener('click', e => {
    const r = e.target;
    if (r.type !== 'radio' || !r.closest('.scale')) return;
    if (r.dataset.was === '1') { r.checked = false; r.dataset.was = ''; }
    else { $$(`input[name="${r.name}"]`, f).forEach(x => x.dataset.was = ''); r.dataset.was = '1'; }
  });
  d.showModal();
  d.querySelector('.shb').scrollTop = 0;
  o.init?.(f, d);
  return f;
}
export const closeSheet = () => $('#sheet').open && $('#sheet').close();

export function top(title, back, right = '') {
  const names = { more: 'More', photos: 'Photos', today: 'Today' };
  return `<header class="top"><div class="wrap"><div>${back ? `<a class="back" href="#${back}">‹ ${names[back] || 'Back'}</a>` : ''}<h1>${title}</h1></div>${right}</div></header>`;
}

export async function shareOrDownload(files) {
  files = [].concat(files).filter(Boolean);
  if (!files.length) return;
  try {
    if (navigator.canShare?.({ files })) { await navigator.share({ files }); return true; }
  } catch (e) { if (e.name === 'AbortError') return false; }
  for (const f of files) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(f); a.download = f.name;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  }
  return true;
}

export const standalone = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;

// Set by app.js so modules can redraw without circular imports.
export const hooks = { render: () => {} };
export const rerender = () => hooks.render();

// Callbacks to run once the current view's HTML is in the page (charts, images).
export const afterQ = [];
export const after = f => afterQ.push(f);
