// Coming back after a few days with nothing logged. One card asks if you took everything as usual, so the pills and
// shots from those days can be filled in with a tap or two, or left blank.
import * as U from './util.js';
import { S, L, F, hooks, injMeds, activeVial, vol, doseOn, planOn, nextDue, daysLogged, commit, saveSet, sheet, toast, rerender, closeSheet } from './core.js';
import { injChange } from './forms.js';
const { $, $$, esc } = U;

const LOOK = 7, MOST = 120; // how recently the blank days must have ended, and how far back they can go
const and = l => l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l.at(-1)}` : l[0] || '';
const day = d => U.fmt(d, { wd: 1 });

// Shots that were due between two dates and have nothing logged near them.
export function shotsDue(m, from, to) {
  const logged = L('injection').filter(r => r.medId === m.id), out = [];
  let last = logged.find(r => r.date < from)?.date, due = last ? U.add(last, doseOn(m, last).interval) : logged.length ? '' : nextDue(m);
  while (due && due <= to) {
    const every = doseOn(m, due).interval, near = logged.find(r => Math.abs(U.diff(r.date, due)) < every / 2);
    if (!near && due >= from) out.push({ m, date: due });
    due = U.add(near && near.date > due ? near.date : due, every);
  }
  return out;
}
// The latest run of two or more blank days: { from, to, pills: [{ m, days, n }], shots: [{ m, date }] }, or null.
export function gap(t = U.today()) {
  const on = daysLogged(), first = S.set.startDate, floor = U.add(t, -LOOK), done = S.set.awayOk || '';
  const blank = d => d >= first && d > done && !on.has(d);
  for (let to = U.add(t, -1); to >= floor; to = U.add(to, -1)) {
    if (!blank(to)) continue;
    let from = to; while (U.diff(from, to) < MOST && blank(U.add(from, -1))) from = U.add(from, -1);
    if (from !== to) {
      const days = U.diff(from, to) + 1, all = Array.from({ length: days }, (_, i) => U.add(from, i));
      const pills = S.set.meds.filter(m => m.kind === 'pill').map(m => { const l = all.flatMap(d => Array.from({ length: planOn(m, d) }, (_, slot) => ({ d, slot }))); return { m, l, n: l.length }; }).filter(p => p.n);
      const shots = injMeds().flatMap(m => shotsDue(m, from, to)).sort((a, b) => a.date.localeCompare(b.date));
      // A late shot on its own has its own line on Today.
      if (pills.length || shots.some(x => U.diff(x.date, t) >= 4)) return { from, to, days, pills, shots };
    }
    to = from;
  }
  return null;
}
const name = x => injMeds().length > 1 ? `${x.m.name} shot` : 'shot';

export function awayCard() {
  const g = gap(); if (!g) return '';
  const n = g.pills.reduce((k, p) => k + p.n, 0), what = and([n && U.plural(n, 'pill dose'), g.shots.length && (g.shots.length === 1 ? `your ${name(g.shots[0])} on ${day(g.shots[0].date)}` : `${g.shots.length} shots`)].filter(Boolean));
  return `<section class="sec note away"><h2>${g.to === U.add(U.today(), -1) ? 'Welcome back' : 'A few blank days'}</h2>
    <p>Nothing is logged from ${day(g.from)} to ${day(g.to)}. Did you take everything as usual?</p>
    <div class="grid2"><button type="button" class="btn" data-a="awayall">Yes, I did</button><button type="button" class="btn soft" data-a="awaysome">Not quite</button></div>
    <p class="hint">Yes fills in ${esc(what)}.</p><button type="button" class="lnk" data-a="awayno">Leave those days blank</button></section>`;
}

// pills: [{ m, l: [{ d, slot }] }]. Everything goes in with one save, and Undo takes all of it out again.
async function fill(to, pills, shots) {
  const recs = [], took = new Map(), ids = () => recs.map(r => r.id);
  await commit(() => {
    for (const { m, l } of pills) for (const { d, slot } of l) {
      const left = m.stock == null ? null : U.r2(m.stock - (took.get(m.id) || 0)), used = left == null ? null : Math.max(0, Math.min(left, m.perDose || 1));
      if (used != null) took.set(m.id, U.r2((took.get(m.id) || 0) + used));
      recs.push({ type: 'pill', id: U.uid(), date: d, time: '', medId: m.id, slot, used });
    }
    const sup = S.set.supplies.filter(s => s.count != null).map(s => s.id);
    const inj = shots.map(({ m, date }) => { const v = activeVial(m), { dose } = doseOn(m, date); return { type: 'injection', id: U.uid(), date, time: '', medId: m.id, doseMg: dose, volMl: vol(m, dose, v), site: '', vialId: v?.id || '', pain: null, reactions: [], notes: '', sup }; });
    const c = injChange([...recs, ...inj], [], inj.map(r => [r, 1])); recs.push(...inj);
    return { ...c, set: d => { c.set(d); d.awayOk = to; for (const m of d.meds) if (took.has(m.id)) m.stock = U.r2(m.stock - took.get(m.id)); } };
  });
  rerender();
  if (!recs.length) { toast('Those days stay blank'); return; }
  toast(shots.length ? 'Filled in. To add where a shot went, tap it in the Journal.' : 'Filled in', 'Undo', async () => {
    await commit(() => {
      const c = injChange([], ids(), recs.filter(r => r.type === 'injection').map(r => [r, -1]));
      return { ...c, set: d => { c.set(d); delete d.awayOk; for (const m of d.meds) if (took.has(m.id) && m.stock != null) m.stock = U.r2(m.stock + took.get(m.id)); } };
    });
    rerender();
  }, 9000);
}
export const awayAll = async () => { const g = gap(); if (g) await fill(g.to, g.pills, g.shots); };
export const awayNo = async () => { const g = gap(); if (!g) return; await saveSet(d => { d.awayOk = g.to; }); rerender(); toast('Left blank. Those days don\'t count as missed.', null, null, 4000); };
export function awayForm() {
  const g = gap(); if (!g) return;
  const box = (n, l, sub) => `<label class="row pick"><input type="checkbox" class="cb" name="${n}" checked> <span>${l}<small>${sub}</small></span></label>`;
  sheet('Fill in those days', `<p>${day(g.from)} to ${day(g.to)}. Untick what you didn't take.</p>
    ${g.pills.map((p, i) => box('p' + i, esc(p.m.name), `${U.plural(p.n, 'dose')}`)).join('')}
    ${g.shots.map((x, i) => `<div class="area">${box('s' + i, esc(name(x).replace(/^s/, 'S')), `Due ${day(x.date)}`)}${F.date('d' + i, 'The day you took it', x.date, `max="${U.today()}"`)}</div>`).join('')}
    ${g.pills.length || g.shots.length ? '<button type="button" class="lnk" id="byday">Go through them day by day</button>' : ''}`, async fd => {
    await fill(g.to, g.pills.filter((_, i) => fd.get('p' + i)), g.shots.map((x, i) => ({ m: x.m, date: fd.get('d' + i) || x.date, on: fd.get('s' + i) })).filter(x => x.on));
  }, { saveLabel: 'Fill in', init: f => { const b = $('#byday', f); if (b) b.onclick = () => { closeSheet(); hooks.day(g.from); }; } });
}
