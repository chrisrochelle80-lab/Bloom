// Boot, router, passcode lock and click actions.
import { DB } from './db.js';
import * as U from './util.js';
import { S, DEF, L, find, med, hooks, afterQ, toast, saveSet, put, rerender, sheet, closeSheet } from './core.js';
import { vToday, vJournal, vPhotos, vCompare, vTrends } from './views.js';
import { vMore, vMeds, vLabs, vAppts, vMilestones, vSummary, vReminders, vSettings, vSetup, labDefsForm, custForm, backup, restore, eraseForm, pinForm, hashPin, icsFile, importForm, vHealth, healthPaste, runShortcut } from './pages.js';
import { injForm, checkinForm, weeklyForm, labForm, apptForm, questionForm, firstForm, medForm, refillForm, vialForm, supplyForm, shootForm, photoView, quickAdd, togglePill, prnPill, FORMS } from './forms.js';
const { $, $$ } = U;

const VIEWS = { today: vToday, journal: vJournal, photos: vPhotos, compare: vCompare, trends: vTrends, more: vMore, meds: vMeds, labs: vLabs, appts: vAppts, milestones: vMilestones, summary: vSummary, reminders: vReminders, settings: vSettings, setup: vSetup, health: vHealth };
const PARENT = { compare: 'photos', meds: 'more', labs: 'more', appts: 'more', milestones: 'more', summary: 'more', reminders: 'more', settings: 'more', health: 'more' };
const view = $('#view');

function render() {
  let r = location.hash.slice(1) || 'today';
  if (!S.set.setup) r = 'setup';
  else if (!VIEWS[r] || r === 'setup') r = 'today';
  document.body.classList.toggle('setup', r === 'setup');
  afterQ.length = 0;
  try { view.innerHTML = VIEWS[r](); }
  catch (e) { console.error(e); view.innerHTML = `<div class="wrap" style="padding-top:80px"><h2>Something went wrong</h2><p class="mut" style="margin-top:8px">${U.esc(e.message)}</p><a class="btn" href="#today" style="margin-top:16px">Back to Today</a></div>`; }
  $$('#tabs a').forEach(a => a.classList.toggle('on', a.dataset.tab === (PARENT[r] || r)));
  for (const f of afterQ.splice(0)) Promise.resolve().then(f).catch(console.error);
}
hooks.render = render;
addEventListener('hashchange', () => { if ($('#sheet').open) $('#sheet').close(); render(); scrollTo(0, 0); });
let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(render, 200); });

// ---------- actions ----------
const ACT = {
  add: quickAdd,
  inj: d => injForm(null, d.med),
  pill: d => togglePill(d.med, +d.slot),
  prn: d => prnPill(d.med),
  checkin: () => checkinForm(),
  weekly: () => weeklyForm(),
  shoot: () => shootForm(),
  first: () => firstForm(),
  edit: d => { const r = find(d.id); if (r && FORMS[r.type]) FORMS[r.type](r); },
  photo: d => photoView(find(d.id)),
  jf: d => { S.ui.jf = d.f; S.ui.jlim = 60; render(); },
  jmore: () => { S.ui.jlim = (S.ui.jlim || 60) + 60; render(); },
  pf: d => { S.ui.pf = d.f; render(); },
  cpose: d => { S.ui.cmp = { ...S.ui.cmp, pose: d.f, a: null, b: null }; render(); },
  cmode: d => { S.ui.cmp.mode = d.f; render(); },
  range: d => { S.ui.tr.range = +d.f; render(); },
  sc: d => { const a = S.ui.tr.sc, i = a.indexOf(d.f); if (i >= 0) a.splice(i, 1); else { if (a.length >= 4) a.shift(); a.push(d.f); } render(); },
  meas: d => { S.ui.tr.meas = d.f; render(); },
  lab: d => { S.ui.tr.lab = d.f; render(); },
  med: d => medForm(d.id ? med(d.id) : null),
  refill: d => refillForm(med(d.id)),
  addvial: d => vialForm(null, d.med),
  vial: d => vialForm(find(d.id)),
  supply: d => supplyForm(S.set.supplies.find(x => x.id === d.id)),
  sup: async d => { const x = S.set.supplies.find(s => s.id === d.id); x.count = Math.max(0, (x.count || 0) + +d.d); await saveSet(); render(); },
  labadd: () => labForm(),
  labdefs: labDefsForm,
  apptadd: () => apptForm(),
  qdone: async d => { const q = find(d.id); q.done = true; await put(q); render(); toast('Marked as asked', 'Undo', async () => { q.done = false; await put(q); render(); }); },
  print: () => { try { print(); } catch { toast('Use Share › Print from Safari'); } },
  copysum: async () => { try { await navigator.clipboard.writeText(S.ui.sumText); toast('Copied. Paste it into a message or your patient portal.', null, null, 3000); } catch { toast("Couldn't copy"); } },
  icsfile: icsFile,
  hrun: runShortcut,
  hpaste: () => healthPaste(),
  hhide: async () => { S.set.healthHide = true; await saveSet(); render(); },
  cust: d => custForm(d.f),
  backup, erase: eraseForm, pin: pinForm,
  pinoff: async () => { S.set.pin = null; await saveSet(); render(); toast('Passcode off'); }
};
document.addEventListener('click', e => {
  const el = e.target.closest('[data-a]');
  if (!el || !ACT[el.dataset.a]) return;
  if (el.type !== 'checkbox') e.preventDefault();
  ACT[el.dataset.a](el.dataset, el, e);
});
document.addEventListener('submit', async e => {
  if (e.target.id === 'qadd') {
    e.preventDefault();
    const v = e.target.q.value.trim(); if (!v) return;
    await put({ type: 'question', date: U.today(), text: v, done: false, answer: '' });
    render(); $('#qadd input')?.focus();
  } else if (e.target.id === 'setf') {
    e.preventDefault();
    const fd = new FormData(e.target);
    Object.assign(S.set, { name: fd.get('name').trim(), startDate: fd.get('start') || S.set.startDate, units: fd.get('units') });
    await saveSet(); render(); toast('Saved');
  }
});
document.addEventListener('change', e => {
  if (e.target.id === 'restore' && e.target.files[0]) { restore(e.target.files[0]); e.target.value = ''; }
  if (e.target.id === 'importfile' && e.target.files[0]) { importForm(e.target.files[0]); e.target.value = ''; }
  if (e.target.matches('[data-sum]')) { S.ui.sumFrom = e.target.value; render(); }
});

// ---------- passcode lock ----------
let entered = '', hiddenAt = 0;
function lock() {
  const el = $('#lock'), p = S.set.pin;
  if (!p) return;
  entered = '';
  el.hidden = false;
  const dots = () => `<div class="pins">${Array.from({ length: p.len || 4 }, (_, i) => `<i class="${i < entered.length ? 'f' : ''}"></i>`).join('')}</div>`;
  const draw = () => {
    el.innerHTML = `<h2 style="font-size:28px">Bloom</h2><p style="margin-top:6px;opacity:.9">Enter your passcode</p>${dots()}
      <div class="kpad">${[1, 2, 3, 4, 5, 6, 7, 8, 9, '', 0, '⌫'].map(k => k === '' ? '<span></span>' : `<button type="button" data-k="${k}" aria-label="${k === '⌫' ? 'Delete' : k}">${k}</button>`).join('')}</div>`;
  };
  draw();
  el.onclick = async e => {
    const b = e.target.closest('[data-k]'); if (!b) return;
    const k = b.dataset.k;
    if (k === '⌫') entered = entered.slice(0, -1); else if (entered.length < (p.len || 4)) entered += k;
    draw();
    if (entered.length === (p.len || 4)) {
      if (await hashPin(entered, p.salt) === p.hash) { el.hidden = true; el.innerHTML = ''; }
      else { entered = ''; draw(); el.querySelector('.pins').classList.add('shake'); }
    }
  };
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && S.ui.hwait && Date.now() - S.ui.hwait < 600000) {
    S.ui.hwait = 0;
    // A tap is needed before iPhone lets Bloom read the clipboard, so offer one big button.
    setTimeout(() => sheet('Apple Health', '<p>Welcome back. Tap below to bring in the readings the shortcut copied.</p><button type="button" class="btn em wide" id="hgo">Paste Health data</button>', null, { init: f => f.querySelector('#hgo').onclick = () => { closeSheet(); healthPaste(); } }), 300);
  }
  if (!S.set?.pin) return;
  if (document.hidden) { hiddenAt = Date.now(); document.body.style.filter = 'blur(18px)'; }
  else { document.body.style.filter = ''; if (Date.now() - hiddenAt > 30000) lock(); }
});

// ---------- boot ----------
async function boot() {
  let recs = [];
  try { recs = await DB.all('records'); } catch (e) { console.error(e); }
  const st = recs.find(r => r.id === 'settings');
  S.recs = recs.filter(r => r.id !== 'settings');
  const d = DEF();
  S.set = Object.assign(d, st || {});
  S.set.remind = { ...d.remind, ...(st?.remind || {}) };
  navigator.storage?.persist?.().catch(() => {});
  if (S.set.pin) lock();
  render();
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('sw.js').catch(console.warn);
  }
}
boot();
