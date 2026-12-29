// Boot, router, new-day refresh, updates and click actions.
import { DB } from './db.js';
import * as U from './util.js';
import { S, L, DEF, HAIR, find, med, hooks, afterQ, toast, saveSet, saveFailed, commit, put, startMoves, drafts, draftKey, sheet, initSheet, closeSheet, shareOrDownload } from './core.js';
import { vToday, vJournal, journalList, vPhotos, vCompare } from './views.js';
import { vTrends, vTrend, tabOf } from './trends.js';
import { vMore, vMeds, vLabs, vAppts, vMilestones, vSettings, vSetup, labDefsForm, eraseForm, pinForm, faceForm, importForm, vHealth, healthPaste, runShortcut, pagesForm, suggestForm } from './pages.js';
import { injForm, checkinForm, weeklyForm, labForm, bpForm, apptForm, questionForm, firstForm, letterForm, letterView, tapMood, medForm, refillForm, vialForm, supplyForm, shootForm, photoView, blank, quickAdd, togglePill, prnPill, startFix, reopen, FORMS } from './forms.js';
import { vSummary, sharePdf } from './summary.js';
import { vVisit, visitPdf } from './visit.js';
import { vDay } from './day.js';
import { vRecap } from './recap.js';
import { vGoals, goalNew, goalForm, goalIdea, goalView, tickHabit, finish } from './goals.js';
import { vSigns, lowOk, vHair, vSizes, labEveryForm, labBook, hairForm, sizeForm } from './care.js';
import { vChanges } from './changes.js';
import { vVoice, voiceForm, playVoice } from './voice.js';
import { vRegrow, lightForm, lightSetForm, tickLight } from './regrow.js';
import { vPapers, vPeople, paperSteps, paperForm, paperDone, personForm, told } from './papers.js';
import { custForm } from './track.js';
import { vReminders, icsFile, calendarLeave, calendarGone } from './remind.js';
import { awayAll, awayForm, awayNo } from './away.js';
import { vShot, nextForm, shotNote, stepTick, spotOk, spotForm } from './shot.js';
import { backup, restore, lostFiles } from './backup.js';
import { initLock, lock, whenUnlocked, dropFace, veil } from './lock.js';
import { migrate } from './migrate.js';
const { $, $$ } = U;

const VIEWS = { today: vToday, journal: vJournal, photos: vPhotos, compare: vCompare, trends: vTrends, trend: vTrend, more: vMore, meds: vMeds, labs: vLabs, appts: vAppts, visit: vVisit, day: vDay, milestones: vMilestones, summary: vSummary, reminders: vReminders, settings: vSettings, setup: vSetup, health: vHealth, recap: vRecap, goals: vGoals, signs: vSigns, shot: vShot, changes: vChanges, voice: vVoice, hair: vHair, regrow: vRegrow, sizes: vSizes, papers: vPapers, people: vPeople };
const PARENT = { compare: 'photos', trend: 'trends', meds: 'more', labs: 'more', appts: 'more', visit: 'more', day: 'today', milestones: 'more', summary: 'more', reminders: 'more', settings: 'more', health: 'more', recap: 'more', goals: 'more', signs: 'more', shot: 'more', changes: 'more', voice: 'more', hair: 'more', regrow: 'more', sizes: 'more', papers: 'more', people: 'more' };
const view = $('#view');

const theDay = () => U.today() + (U.lateNight() ? ' late' : '');
let shownDay = '', shownPage = '', tapped = '';
// VoiceOver and keyboards lose their place when a page is redrawn, so find the same button again after.
const SPOTS = '[data-a], a[href], input, select, textarea, summary';
const mark = e => { const x = e?.closest?.(SPOTS); return x && view.contains(x) ? [x.tagName, x.name, x.id, x.getAttribute('href'), JSON.stringify(x.dataset)].join('|') : ''; };
const goTo = m => { const x = m && $$(SPOTS, view).find(e => mark(e) === m); if (x && x !== document.activeElement) x.focus({ preventScroll: true }); return !!x; };
const toTop = () => { const h = $('h1', view); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); } };
// The outline is for keyboards. Moving focus after a tap shouldn't draw one.
addEventListener('pointerdown', () => document.documentElement.classList.add('touch'), true);
addEventListener('keydown', () => document.documentElement.classList.remove('touch'), true);
function render() {
  shownDay = theDay();
  let r = location.hash.slice(1) || 'today';
  if (!S.set.setup) r = 'setup';
  else if (!VIEWS[r] || r === 'setup') r = 'today';
  const place = r === shownPage && !$('#sheet').open ? tapped || mark(document.activeElement) : '';
  shownPage = r;
  document.body.classList.toggle('setup', r === 'setup');
  afterQ.length = 0;
  try { view.innerHTML = VIEWS[r](); }
  catch (e) { console.error(e); view.innerHTML = `<div class="wrap" style="padding-top:80px"><h2>Something went wrong</h2><p class="mut" style="margin-top:8px">${U.esc(e.message)}</p><a class="btn" href="#today" style="margin-top:16px">Back to Today</a></div>`; }
  $$('#tabs a').forEach(a => { const on = a.dataset.tab === (PARENT[r] || r); a.classList.toggle('on', on); if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  for (const f of afterQ.splice(0)) Promise.resolve().then(f).catch(console.error);
  if (place) goTo(place);
}
hooks.render = render;
hooks.reopen = reopen;
addEventListener('hashchange', () => { if (!S.set) return; tapped = ''; S.ui.jq = ''; S.ui.plim = 0; closeSheet(); const back = shownPage === 'trend' && location.hash === `#${S.ui.tr.from || 'trends'}`; const list = shownPage === 'day' && location.hash === `#${S.ui.dayFrom?.page}` && S.ui.dayFrom; render(); scrollTo(0, back ? S.ui.tr.y || 0 : list ? list.y : 0); if (list) return; if (!back || !goTo(mark($$('[data-a=trend]', view).find(e => e.dataset.f === S.ui.tr.sel)))) toTop(); });
// Charts are drawn to fit, so redraw them when the width changes. Never redraw a page being typed in.
let rt, wide = innerWidth;
addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { if (innerWidth !== wide) { wide = innerWidth; if ($('#view .chart')) render(); } }, 200); });

// A new day: Bloom often stays open in the background overnight. Redraw so the day count and pills
// are right, but never under a form that's being filled in.
const typing = () => $('#sheet').open || (document.activeElement?.matches?.('#view input:not([type=checkbox]), #view textarea'));
const newDay = () => { if (S.set?.setup && shownDay && shownDay !== theDay() && !typing()) render(); };
addEventListener('pageshow', newDay);
addEventListener('focus', newDay);
document.addEventListener('visibilitychange', () => { if (!document.hidden) newDay(); });
setInterval(newDay, 30000);

// ---------- actions ----------
// One measurement's own page. Going back returns to the same place in the list, or to wherever it was opened from.
function openTrend(k) {
  const list = shownPage === 'trends', tr = S.ui.tr || {};
  if (shownPage !== 'trend') S.ui.tr = { range: list ? tr.range : 0, tab: tabOf(k), sel: k, y: scrollY, from: list ? '' : shownPage };
  location.hash = '#trend';
}
hooks.trend = openTrend;
// A day's checklist: Today for today, and Earlier days for the rest. Going back returns to where it was opened from.
function openDay(d) {
  if (d === U.today()) { location.hash = '#today'; return; }
  S.ui.day = d;
  if (shownPage === 'day') { render(); return; }
  S.ui.dayFrom = { page: ['journal', 'trends'].includes(shownPage) ? shownPage : 'today', y: scrollY };
  location.hash = '#day';
}
hooks.day = openDay;
const ACT = {
  add: quickAdd,
  inj: d => injForm(null, d.med, d.d),
  pill: d => { S.ui.ticked = d.med + d.slot; return togglePill(d.med, +d.slot, d.d); },
  prn: d => prnPill(d.med, d.d),
  day: d => openDay(d.d),
  back: d => { const p = find(d.id); S.ui.cmp = { pose: p.pose, a: p.id }; location.hash = '#compare'; },
  pmore: () => { S.ui.plim = (S.ui.plim || 24) + 24; render(); },
  jclear: () => { S.ui.jq = ''; render(); $('#jq')?.focus(); },
  startfix: startFix,
  startday: () => { U.startDay(); render(); },
  draft: d => { const x = drafts().find(y => draftKey(y) === d.k); if (x) reopen(x); },
  mood: d => { S.ui.ticked = 'mood'; return tapMood(d.k, +d.v, d.d); },
  checkin: () => checkinForm(),
  letternew: () => letterForm(),
  letter: d => letterView(find(d.id)),
  recap: d => { S.ui.rk = +d.m; location.hash = '#recap'; },
  rk: d => { S.ui.rk = +d.f; render(); },
  pair: d => { S.ui.cmp = { pose: find(d.id).pose, a: d.id, b: d.b }; location.hash = '#compare'; },
  goalnew: () => goalNew(),
  goalfor: d => goalForm(null, 'num', { metric: d.f, ...(d.v ? { target: +d.v } : {}) }),
  gidea: d => goalIdea(+d.i, +d.j),
  goal: d => goalView(find(d.id)),
  gtick: d => { S.ui.ticked = d.id; return tickHabit(d.id, d.d); },
  gdone: d => { S.ui.ticked = d.id; return finish(d.id); },
  askbk: (d, el) => saveSet(x => { x.askBackup = el.checked; }),
  weekly: () => weeklyForm(),
  shoot: () => shootForm(),
  first: () => firstForm(),
  edit: d => { const r = find(d.id); if (r && FORMS[r.type]) FORMS[r.type](r); },
  photo: d => photoView(find(d.id)),
  jview: async d => { await saveSet(x => { if (d.f === 'month') x.jv = 'month'; else delete x.jv; }); render(); },
  jday: d => { S.ui.jd = d.d; render(); const s = $('#jday'), over = s && s.getBoundingClientRect().top + 150 - (innerHeight - 90); if (over > 0) scrollBy({ top: over, behavior: 'smooth' }); },
  jmon: d => { S.ui.jm = d.m || ''; S.ui.jd = undefined; render(); },
  checkday: d => checkinForm(L('checkin').find(r => r.date === d.d) || blank(d.d)),
  shotnote: shotNote, shotday: d => nextForm(med(d.med)), step: (d, el) => stepTick(d.i, el.checked), spotok: d => spotOk(d.id), spotbad: d => spotForm(find(d.id)),
  jf: d => { S.ui.jf = d.f; S.ui.jlim = 60; render(); },
  jmore: () => { S.ui.jlim = (S.ui.jlim || 60) + 60; render(); },
  pf: d => { S.ui.pf = d.f; render(); },
  cpose: d => { S.ui.cmp = { ...S.ui.cmp, pose: d.f, a: null, b: null }; render(); },
  cmode: d => { S.ui.cmp.mode = d.f; render(); },
  range: d => { S.ui.tr.range = +d.f; render(); },
  // Changing tabs keeps them where they are on the screen, with the new list starting right under them.
  tgrp: d => { S.ui.tr.tab = d.f; render(); const n = $('.tgrp'), y = n.previousElementSibling.offsetHeight - parseFloat(getComputedStyle(n).top); if (scrollY > y) scrollTo(0, y); },
  trend: d => openTrend(d.f),
  med: d => medForm(d.id ? med(d.id) : null),
  refill: d => refillForm(med(d.id)),
  addvial: d => vialForm(null, d.med),
  vial: d => vialForm(find(d.id)),
  supply: d => supplyForm(S.set.supplies.find(x => x.id === d.id)),
  sup: async d => { await saveSet(s => { const x = s.supplies.find(y => y.id === d.id); x.count = Math.max(0, (x.count || 0) + +d.d); }); render(); },
  labadd: d => labForm(null, d.d),
  bp: () => bpForm(), visitpdf: () => shareOrDownload(visitPdf()),
  labevery: () => labEveryForm(),
  labbook: () => labBook(),
  lowok: () => lowOk(),
  voiceadd: () => voiceForm(),
  vplay: d => playVoice(d.id),
  vboth: d => playVoice(d.id, d.b),
  voicego: d => { S.ui.vc = { a: d.id, b: d.b }; location.hash = '#voice'; },
  voicegoal: () => goalForm(null, 'habit', { title: 'Voice practice, ten minutes', per: 4 }),
  hairadd: d => hairForm(null, d.w ? d.w.split('|') : null),
  light: () => { S.ui.ticked = 'light'; return tickLight(); },
  lightday: d => { if (shownPage === 'day') S.ui.ticked = 'light'; return tickLight(d.d); },
  lightadd: () => lightForm(),
  lightset: () => lightSetForm(),
  hairshoot: () => shootForm(HAIR),
  sizeadd: () => sizeForm(),
  papersteps: () => paperSteps(),
  paperadd: () => paperForm(),
  pdone: d => paperDone(d.id),
  personadd: () => personForm(),
  told: d => told(d.id),
  pages: () => pagesForm(), suggest: () => suggestForm(),
  awayall: () => awayAll(), awaysome: () => awayForm(), awayno: () => awayNo(),
  vialok: async d => { await put({ ...find(d.id), openOk: true }); render(); },
  labdefs: labDefsForm,
  apptadd: () => apptForm(),
  qdone: async d => { const q = find(d.id); await put({ ...q, done: true }); render(); toast('Marked as asked', 'Undo', async () => { await put({ ...q, done: false }); render(); }); },
  pdf: () => sharePdf(),
  copysum: async () => { try { await navigator.clipboard.writeText(S.ui.sumText); toast('Copied. Paste it into a message or your patient portal.', null, null, 3000); } catch { toast("Couldn't copy"); } },
  icsfile: icsFile, calleave: () => calendarLeave(), calgone: () => calendarGone(),
  hrun: runShortcut,
  hpaste: () => healthPaste(),
  cust: d => custForm(d.f),
  backup: () => backup(), backupall: () => backup(undefined, true), erase: eraseForm, pin: pinForm,
  pinoff: async () => { await dropFace(); await saveSet(d => { d.pin = null; delete d.pinTry; }); render(); toast('Passcode off'); },
  face: () => faceForm(), faceoff: async () => { await dropFace(); render(); toast('Face ID off'); },
  veil: () => { veil(true); toTop(); }, blur: async (d, el) => { await saveSet(x => { if (el.checked) delete x.blur; else x.blur = false; }); veil(el.checked); },
  reload: () => location.reload(),
  update: () => applyUpdate()
};
document.addEventListener('click', async e => {
  const el = e.target.closest('[data-a]');
  if (!el || !ACT[el.dataset.a]) return;
  if (el.type !== 'checkbox') e.preventDefault();
  if (view.contains(el)) tapped = mark(el);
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
      const fd = new FormData(e.target), start = fd.get('start') || S.set.startDate, units = fd.get('units');
      const switched = units !== S.set.units;
      await commit(() => ({
        put: [
          ...(switched ? toUnits(units) : []),
          ...startMoves(start)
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
  const goal = r => { const f = r.metric === 'weight' ? w : l; return { ...r, base: f(r.base), target: f(r.target) }; };
  return S.recs.filter(r => r.weight != null || r.type === 'weekly' || (r.type === 'goal' && /^(weight$|m:)/.test(r.metric))).map(r => r.type === 'goal' ? goal(r) : r.type === 'weekly'
    ? { ...r, meas: Object.fromEntries(Object.entries(r.meas || {}).map(([k, v]) => [k, k === 'weight' ? w(v) : l(v)])) }
    : { ...r, weight: w(r.weight) });
}
let searching;
document.addEventListener('input', e => {
  if (view.contains(e.target)) tapped = mark(e.target);
  if (e.target.id !== 'jq') return;
  S.ui.jq = e.target.value; S.ui.jlim = 60; clearTimeout(searching); searching = setTimeout(() => { const l = $('#jlist'); if (l) [l.innerHTML, $('#jn').textContent] = journalList(); }, 120);
});
document.addEventListener('change', e => {
  if (e.target.id === 'restore' && e.target.files[0]) { restore(e.target.files[0]); e.target.value = ''; }
  if (e.target.id === 'importfile' && e.target.files[0]) { importForm(e.target.files[0]); e.target.value = ''; }
  if (e.target.matches('[data-range]')) { S.ui.tr.range = +e.target.value; render(); }
  if (e.target.matches('[data-sum]')) { S.ui.sumFrom = e.target.value; render(); }
});

// ---------- coming back from Shortcuts ----------
document.addEventListener('visibilitychange', () => {
  if (document.hidden || !S.ui.hwait || Date.now() - S.ui.hwait > 600000) return;
  S.ui.hwait = 0;
  // A tap is needed before iPhone lets Bloom read the clipboard, so offer one big button.
  setTimeout(() => whenUnlocked(() => sheet('Apple Health', '<p>Welcome back. Tap below to bring in the readings the shortcut copied.</p><button type="button" class="btn wide" id="hgo">Paste Health data</button>', null, { init: f => f.querySelector('#hgo').onclick = () => { closeSheet(); healthPaste(); } })), 300);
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

// ---------- text size ----------
// Follow the size chosen in iPhone Settings. -apple-system-body is 17 px at the usual setting.
function textSize() {
  if (!('standalone' in navigator)) return;
  const p = document.createElement('span'); p.style.cssText = 'font:-apple-system-body;position:absolute;visibility:hidden'; p.textContent = 'A';
  document.body.append(p); const px = parseFloat(getComputedStyle(p).fontSize); p.remove();
  const to = `${(16 * Math.max(.9, Math.min(1.5, px / 17))).toFixed(1)}px`, el = document.documentElement;
  if (px && el.style.fontSize !== to) { el.style.fontSize = to; if (window.bloomStarted && !typing()) render(); }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) textSize(); });

// ---------- boot ----------
async function boot() {
  textSize();
  initLock();
  initSheet(() => { if ($('#sheet').open) return; if ((S.ui.update || shownDay !== theDay() || drafts().length || $('[data-a=draft]', view))) render(); if (tapped && !goTo(tapped)) toTop(); });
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
  veil(true); lock();
  try { await migrate(); } catch (e) { console.error(e); }
  render();
  window.bloomStarted = true;
  // iPhone may have closed Bloom while you were looking something up. Carry straight on.
  const last = drafts()[0]; if (last && Date.now() - last.at < 15 * 6e4) whenUnlocked(() => reopen(last));
  navigator.storage?.persist?.().catch(() => { });
  initUpdates();
  lostFiles().then(n => { if (n) { S.ui.lost = n; if (!typing()) render(); } }).catch(console.error);
}
boot();
