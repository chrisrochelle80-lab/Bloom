// Boot, router, new-day refresh, updates and click actions.
import { DB } from './db.js';
import * as U from './util.js';
import { S, DEF, find, med, hooks, afterQ, toast, saveSet, saveFailed, commit, put, regimens, sheet, initSheet, closeSheet } from './core.js';
import { vToday, vJournal, vPhotos, vCompare, vTrends } from './views.js';
import { vMore, vMeds, vLabs, vAppts, vMilestones, vSummary, vReminders, vSettings, vSetup, labDefsForm, custForm, backup, restore, eraseForm, pinForm, icsFile, importForm, vHealth, healthPaste, runShortcut } from './pages.js';
import { injForm, checkinForm, weeklyForm, labForm, apptForm, questionForm, firstForm, medForm, refillForm, vialForm, supplyForm, shootForm, photoView, quickAdd, togglePill, prnPill, FORMS } from './forms.js';
import { initLock, lock, whenUnlocked } from './lock.js';
import { migrate } from './migrate.js';
const { $, $$ } = U;

const VIEWS = { today: vToday, journal: vJournal, photos: vPhotos, compare: vCompare, trends: vTrends, more: vMore, meds: vMeds, labs: vLabs, appts: vAppts, milestones: vMilestones, summary: vSummary, reminders: vReminders, settings: vSettings, setup: vSetup, health: vHealth };
const PARENT = { compare: 'photos', meds: 'more', labs: 'more', appts: 'more', milestones: 'more', summary: 'more', reminders: 'more', settings: 'more', health: 'more' };
const view = $('#view');

let shownDay = '';
function render() {
  shownDay = U.today();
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
addEventListener('hashchange', () => { closeSheet(); render(); scrollTo(0, 0); });
// Charts are drawn to fit, so redraw them when the width changes. Never redraw a page being typed in.
let rt, wide = innerWidth;
addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { if (innerWidth !== wide) { wide = innerWidth; if ($('#view .chart')) render(); } }, 200); });

// A new day: Bloom often stays open in the background overnight. Redraw so the day count and pills
// are right, but never under a form that's being filled in.
const typing = () => $('#sheet').open || (document.activeElement?.matches?.('#view input, #view textarea, #view select'));
const newDay = () => { if (S.set?.setup && shownDay && shownDay !== U.today() && !typing()) render(); };
addEventListener('pageshow', newDay);
addEventListener('focus', newDay);
document.addEventListener('visibilitychange', () => { if (!document.hidden) newDay(); });
setInterval(newDay, 30000);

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
  sup: async d => { await saveSet(s => { const x = s.supplies.find(y => y.id === d.id); x.count = Math.max(0, (x.count || 0) + +d.d); }); render(); },
  labadd: () => labForm(),
  labdefs: labDefsForm,
  apptadd: () => apptForm(),
  qdone: async d => { const q = find(d.id); await put({ ...q, done: true }); render(); toast('Marked as asked', 'Undo', async () => { await put({ ...q, done: false }); render(); }); },
  print: () => { try { print(); } catch { toast('Use Share › Print from Safari'); } },
  copysum: async () => { try { await navigator.clipboard.writeText(S.ui.sumText); toast('Copied. Paste it into a message or your patient portal.', null, null, 3000); } catch { toast("Couldn't copy"); } },
  icsfile: icsFile,
  hrun: runShortcut,
  hpaste: () => healthPaste(),
  hhide: async () => { await saveSet(d => { d.healthHide = true; }); render(); },
  cust: d => custForm(d.f),
  backup, erase: eraseForm, pin: pinForm,
  pinoff: async () => { await saveSet(d => { d.pin = null; delete d.pinTry; }); render(); toast('Passcode off'); },
  reload: () => location.reload(),
  update: () => applyUpdate()
};
document.addEventListener('click', async e => {
  const el = e.target.closest('[data-a]');
  if (!el || !ACT[el.dataset.a]) return;
  if (el.type !== 'checkbox') e.preventDefault();
  try { await ACT[el.dataset.a](el.dataset, el, e); }
  catch (err) { saveFailed(err); if (el.type === 'checkbox') el.checked = !el.checked; }
});
document.addEventListener('submit', async e => {
  if (e.target.id !== 'qadd' && e.target.id !== 'setf') return;
  e.preventDefault();
  try {
    if (e.target.id === 'qadd') {
      const v = e.target.q.value.trim(); if (!v) return;
      await put({ type: 'question', date: U.today(), text: v, done: false, answer: '' });
      render(); $('#qadd input')?.focus();
    } else {
      const fd = new FormData(e.target), start = fd.get('start') || S.set.startDate, units = fd.get('units'), was = S.set.startDate;
      const switched = units !== S.set.units;
      await commit(() => ({
        put: [
          ...(switched ? toUnits(units) : []),
          // The first dose of each injection moves with the start date.
          ...S.set.meds.map(m => regimens(m.id)[0]).filter(r => r && start !== was && r.date === was).map(r => ({ ...r, date: start }))
        ],
        set: d => Object.assign(d, { name: fd.get('name').trim(), startDate: start, units })
      }));
      render(); toast(switched ? 'Saved. Your past weights and measurements were converted.' : 'Saved', null, null, switched ? 4000 : 0);
    }
  } catch (err) { saveFailed(err); }
});
// Every stored weight and measurement, converted. Two decimals are kept so switching back is exact enough.
function toUnits(units) {
  const kg = 0.45359237, cm = 2.54, metric = units === 'metric';
  const w = v => v == null ? v : U.r2(metric ? v * kg : v / kg), l = v => v == null ? v : U.r2(metric ? v * cm : v / cm);
  return S.recs.filter(r => r.weight != null || r.type === 'weekly').map(r => r.type === 'weekly'
    ? { ...r, meas: Object.fromEntries(Object.entries(r.meas || {}).map(([k, v]) => [k, k === 'weight' ? w(v) : l(v)])) }
    : { ...r, weight: w(r.weight) });
}
document.addEventListener('change', e => {
  if (e.target.id === 'restore' && e.target.files[0]) { restore(e.target.files[0]); e.target.value = ''; }
  if (e.target.id === 'importfile' && e.target.files[0]) { importForm(e.target.files[0]); e.target.value = ''; }
  if (e.target.matches('[data-sum]')) { S.ui.sumFrom = e.target.value; render(); }
});

// ---------- coming back from Shortcuts ----------
document.addEventListener('visibilitychange', () => {
  if (document.hidden || !S.ui.hwait || Date.now() - S.ui.hwait > 600000) return;
  S.ui.hwait = 0;
  // A tap is needed before iPhone lets Bloom read the clipboard, so offer one big button.
  setTimeout(() => whenUnlocked(() => sheet('Apple Health', '<p>Welcome back. Tap below to bring in the readings the shortcut copied.</p><button type="button" class="btn em wide" id="hgo">Paste Health data</button>', null, { init: f => f.querySelector('#hgo').onclick = () => { closeSheet(); healthPaste(); } })), 300);
});

// ---------- updates ----------
// A new version downloads completely in the background, then waits. It takes over when you tap
// Update, or by itself the next time Bloom is fully closed and opened.
let reg, lastCheck = 0;
const updateReady = async () => {
  // Coming from the first releases, which swapped files one at a time: move over right away.
  if ((await caches.keys()).some(k => k.startsWith('bloom-v'))) { reg.waiting?.postMessage('update'); return; }
  S.ui.update = true; if (!typing()) render();
};
async function applyUpdate() {
  if (!reg?.waiting) { location.reload(); return; }
  navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
  reg.waiting.postMessage('update');
}
async function initUpdates() {
  if (!('serviceWorker' in navigator) || !(location.protocol === 'https:' || location.hostname === 'localhost')) return;
  try {
    reg = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
    const watch = w => w?.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) updateReady(); });
    if (reg.waiting && navigator.serviceWorker.controller) updateReady();
    // Sweep up the first releases' cache once the new kind is in charge.
    if (!reg.waiting && !reg.installing) {
      const ks = await caches.keys();
      if (ks.some(k => k.startsWith('bloom-app-'))) await Promise.all(ks.filter(k => k.startsWith('bloom-v')).map(k => caches.delete(k)));
    }
    watch(reg.installing);
    reg.addEventListener('updatefound', () => watch(reg.installing));
    document.addEventListener('visibilitychange', () => {
      if (document.hidden || Date.now() - lastCheck < 36e5) return;
      lastCheck = Date.now(); reg.update().catch(() => { });
    });
  } catch (e) { console.warn(e); }
}

// ---------- boot ----------
async function boot() {
  initLock();
  initSheet(() => { if (!$('#sheet').open && (S.ui.update || shownDay !== U.today())) render(); });
  let recs;
  try { recs = await DB.all('records'); }
  catch (e) {
    // Never show the setup screen here: it would look as if everything was gone.
    console.error(e);
    view.innerHTML = `<div class="wrap" style="padding-top:22vh"><h1>Bloom couldn't open your journal</h1><p style="margin-top:12px">iPhone storage didn't answer. Your entries haven't been changed. Close Bloom completely, then open it again.</p><button class="btn wide" style="margin-top:20px" data-a="reload">Try again</button><p class="xs mut" style="margin-top:14px">${U.esc(e?.message || e)}</p></div>`;
    document.body.classList.add('setup');
    window.bloomStarted = true;
    return;
  }
  const st = recs.find(r => r.id === 'settings'), d = DEF();
  S.recs = recs.filter(r => r.id !== 'settings');
  S.set = Object.assign(d, st || {});
  S.set.remind = { ...DEF().remind, ...(st?.remind || {}) };
  lock();
  try { await migrate(); } catch (e) { console.error(e); }
  render();
  window.bloomStarted = true;
  navigator.storage?.persist?.().catch(() => { });
  initUpdates();
}
boot();
