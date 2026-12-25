// Hair regrowth: red light sessions on set days, hairline and crown photos, and the scalp hair rating.
// The days live in S.set.regrow = { days, mins }; each session is a { type: 'light', date, mins, note } record, one a day.
import * as U from './util.js';
import { S, L, F, veilNote, ICON, shown, suggests, WD, HAIR, LEVELS, item, top, dueOn, nextDueDay, freqText, poseName, commit, put, saveSet, sheet, toast, rerender } from './core.js';
import { deleter } from './forms.js';
import { monday } from './goals.js';
const { esc } = U;

const NAME = 'Red light therapy', LOOK = 16; // weeks before a fair first look
const on = () => S.set.regrow?.days?.length ? S.set.regrow : null;
const doneOn = d => L('light').find(r => r.date === d);
const often = r => r.days.length === 7 ? 'Every day' : freqText(r);
const inWeek = from => L('light').filter(r => r.date >= from && r.date <= U.add(from, 6)).length;
export function lightWeek() {
  const n = inWeek(monday(U.today())), of = on()?.days.length || 0;
  return of && n <= of ? `${n} of ${of} this week` : `${n} this week`;
}

// ---------- on Today ----------
// In the day's list on set days, and on any other day once it's done.
export function lightToday(tick) {
  const r = shown('regrow') && on(), t = U.today(), got = doneOn(t); if (!r || (!got && !dueOn(r, t))) return null;
  return [!!got, item(NAME, [r.mins && `${r.mins} minutes`, lightWeek()].filter(Boolean).join(', '), { a: 'light', tick: !!got, cls: got && tick === 'light' ? 'just' : '' })];
}
// For a day that has passed: whether it was one of your days, and whether it's done. Null when it isn't something you do.
export function lightOn(d) {
  const r = shown('regrow') && on(), got = doneOn(d); return r || got ? { name: NAME, mins: got?.mins ?? r?.mins, on: !!got, set: !!r && dueOn(r, d) && d >= (L('light').at(-1)?.date || U.today()) } : null;
}
const hairPhotos = () => L('photo').filter(p => HAIR.includes(p.pose));
export function regrowRows() {
  const r = shown('regrow') && on(), t = U.today(); if (!r) return [];
  const d = nextDueDay(r), last = hairPhotos()[0], rows = [];
  if (d !== t && !doneOn(t)) rows.push(item(`${NAME} ${U.diff(t, d) === 1 ? 'tomorrow' : `on ${U.pd(d).toLocaleDateString(undefined, { weekday: 'long' })}`}`, lightWeek(), { a: 'light', go: 'Did it today' }));
  if (suggests('photos') && (!last || U.diff(last.date, t) >= 30)) rows.push(item('Hairline and crown photos', last ? `Last ones ${U.rel(last.date)}` : 'Your "before", to compare with later', { a: 'hairshoot', go: 'Take' }));
  return rows;
}
// Tick a day, or take the tick off again.
export async function tickLight(d = U.today()) {
  let was;
  await commit(() => { was = doneOn(d); return was ? { del: [was.id] } : { put: [{ type: 'light', date: d, mins: on()?.mins ?? null, note: '' }] }; });
  rerender();
  if (was?.note) toast('Session removed', 'Undo', async () => { await put(was); rerender(); });
}

// ---------- the page ----------
export function vRegrow() {
  const r = on(), t = U.today(), all = L('light'), first = all.at(-1)?.date, wk = monday(t);
  const day = (d, i) => { const set = r?.days.includes(U.pd(d).getDay()); return `<button type="button" data-a="lightday" data-d="${d}" class="${set ? 'set' : ''}" aria-pressed="${!!doneOn(d)}" aria-label="${U.fmt(d, { wd: 'long' })}${set ? ', one of your days' : ''}" ${d > t ? 'disabled' : ''}><small>${'MTWTFSS'[i]}</small><span class="ck">${ICON.tick}</span></button>`; };
  const strip = (h, from) => `<h3>${h}</h3><div class="wk">${Array.from({ length: 7 }, (_, i) => day(U.add(from, i), i)).join('')}</div>`;
  const light = r ? `<section class="sec"><div class="gh"><h2>${NAME}</h2><button class="lnk" data-a="lightset">Change</button></div>
      <p>${often(r)}${r.mins ? `, ${r.mins} minutes` : ''}.</p>
      <div class="weeks">${strip('This week', wk)}${strip('Last week', U.add(wk, -7))}</div>
      <p class="hint" role="status">${lightWeek()}.${all.length ? ` ${U.plural(all.length, 'session')} so far.` : ''} Your days are in bold.</p>
      ${S.set.remind.light ? '' : '<a class="lnk out" href="#reminders">Add it to your Calendar reminders</a>'}</section>`
    : `<section class="sec"><h2>${NAME}</h2><p>${all.length ? `${U.plural(all.length, 'session')} logged. No days are set, so it isn't on Today.` : 'Pick your days and it shows up on Today, ready to tick.'}</p><button class="btn wide" style="margin-top:14px" data-a="lightset">${all.length ? 'Pick your days again' : 'Set your days'}</button></section>`;

  // The first photo of each, next to the latest one.
  const photos = hairPhotos(), pairs = HAIR.map(k => { const l = photos.filter(p => p.pose === k); return l.length > 1 && U.diff(l.at(-1).date, l[0].date) >= 7 ? [k, l.at(-1), l[0]] : null; }).filter(Boolean);
  const alone = HAIR.filter(k => !pairs.some(p => p[0] === k)).map(k => photos.find(p => p.pose === k)).filter(Boolean);
  const side = (p, w) => `<span><img src="${p.thumb}" alt="${esc(poseName(p.pose))}"><small>${w}, ${U.fmt(p.date)}</small></span>`;
  const pics = `<section class="sec"><div class="gh"><h2>Then and now</h2>${photos.length ? '<button class="lnk" data-a="hairshoot">Take new</button>' : ''}</div>${photos.length ? veilNote() : ''}
      ${pairs.map(([k, a, b]) => `<h3>${poseName(k)}</h3><button type="button" class="pair" data-a="pair" data-id="${a.id}" data-b="${b.id}">${side(a, 'Then')}${side(b, 'Now')}</button>`).join('')}
      ${alone.length ? `<div class="pgrid" style="margin-top:12px">${alone.map(p => `<button data-a="photo" data-id="${p.id}" aria-label="${esc(poseName(p.pose))}, ${U.fmt(p.date)}"><img src="${p.thumb}" alt=""><span>${esc(poseName(p.pose))}</span></button>`).join('')}</div><p class="hint">Take the same ones in about a month and they'll show up side by side.</p>` : ''}
      ${photos.length ? '' : '<p>Hair changes too slowly to see in the mirror. Take the same two photos once a month, in the same light, with dry hair.</p><button class="btn soft wide" style="margin-top:14px" data-a="hairshoot">Take your first ones</button>'}</section>`;

  // Scalp hair from the weekly body check: each time the rating changed or came with a note.
  const area = S.set.areas.find(a => a.k === 'scalp'), rated = area ? L('weekly').filter(w => w.areas?.scalp?.lvl != null || w.areas?.scalp?.note) : [];
  const turns = rated.filter((w, i) => { const x = w.areas.scalp, y = rated[i + 1]?.areas.scalp; return x.note || !y || x.lvl !== y.lvl; });
  const turn = w => { const x = w.areas.scalp; return `<button class="it" data-a="edit" data-id="${w.id}"><span class="grow"><b>${U.fmt(w.date, { wd: 1 })}</b>${x.note ? `<small>${esc(x.note)}</small>` : ''}</span><span class="val"><b>${x.lvl != null ? LEVELS[x.lvl] : ''}</b></span></button>`; };
  const seen = area ? `<section class="sec"><h2>Change you've noticed</h2>${turns.length ? `${turns.slice(0, 5).map(turn).join('')}<p class="hint">From "${esc(area.l)}" in your weekly body check.</p>` : `<p>Rate "${esc(area.l)}" in your weekly body check and it shows up here.</p><button class="lnk" data-a="weekly">Start a body check</button>`}</section>` : '';

  const look = first && U.add(first, LOOK * 7), row = x => item(U.fmt(x.date, { wd: 1, year: 1 }), [x.mins && `${x.mins} minutes`, x.note && esc(x.note)].filter(Boolean).join('<br>'), { a: 'edit', data: `data-id="${x.id}"`, cls: 'chev' });
  // Timing and frequency from two sham-controlled trials: PMC7373546 (every other day, 16 weeks) and a 26-week trial of a laser comb (three times a week).
  return `${top('Hair regrowth', 'more', r ? '<button class="btn sm" data-a="lightadd">Add</button>' : '')}<div class="wrap">
    ${light}${pics}${seen}
    <section class="sec"><h2>What to expect</h2><p>${look ? look > t ? `You're in week ${Math.floor(U.diff(first, t) / 7) + 1}. A fair first look is around ${U.fmt(look, { year: 1 })}, ${LOOK} weeks in.` : `You started ${Math.floor(U.diff(first, t) / 7)} weeks ago, long enough for a fair look at your photos.` : `It takes months. Studies measured results after 16 to 26 weeks.`}</p>
      <p style="margin-top:8px">In studies, people used it three times a week or every other day. Devices differ, so follow the instructions for yours.</p>
      <p style="margin-top:8px">Other treatments and changes in hormones affect scalp hair too. Photos can show that it's changing, but not why.</p>
      <p style="margin-top:8px">Stop and ask your provider if your scalp gets sore or burned. Some medicines make skin more sensitive to light, so check yours first.</p></section>
    ${all.length ? `<section class="sec"><h2>Sessions</h2>${all.slice(0, 6).map(row).join('')}${all.length > 6 ? `<details><summary class="lnk">Earlier sessions (${all.length - 6})</summary>${all.slice(6).map(row).join('')}</details>` : ''}</section>` : ''}</div>`;
}

// ---------- forms ----------
export function lightForm(rec) {
  const isNew = !rec, t = U.today(); rec = rec || { type: 'light', date: t, mins: on()?.mins ?? null, note: '' };
  sheet(isNew ? 'Add a session' : NAME, `${F.date('date', 'Date', rec.date, `required max="${t}"`)}
    ${F.num('mins', 'Minutes (optional)', rec.mins, 'inputmode="numeric" min="0" step="1"')}
    ${F.area('note', 'Notes', rec.note, 'placeholder="How your scalp felt"')}`, async fd => {
    const date = fd.get('date'), other = L('light').find(r => r.date === date && r.id !== rec.id);
    if (other) { toast(`${U.fmt(date)} already has a session`); return false; }
    await put({ ...rec, date, mins: U.num(fd.get('mins')), note: fd.get('note').trim() }); rerender(); toast('Saved');
  }, { draft: { type: 'light', id: rec.id }, del: isNew ? null : deleter(rec, 'Session') });
}
// A weekly goal for the same thing, which would otherwise show up twice on Today.
const sameGoal = () => L('goal').find(g => g.kind === 'habit' && /\bred ?light|light therapy|laser (cap|helmet|comb|therapy)/i.test(g.title));
export function lightSetForm() {
  const r = on() || { days: [], mins: S.set.regrow?.mins ?? null }, g = sameGoal();
  sheet(NAME, `<fieldset><legend>Which days</legend><div class="chips">${WD.map((_, i) => (i + 1) % 7).map(i => F.chip('wd', String(i), r.days.includes(i), 'checkbox', WD[i])).join('')}</div></fieldset>
    ${F.num('mins', 'Minutes each time (optional)', r.mins, 'inputmode="numeric" min="0" step="1"')}
    <p class="hint">Use the days and times your device or provider gives you.</p>
    ${g ? `<label class="row"><input type="checkbox" class="cb" name="move" checked> Move my goal "${esc(g.title)}" here</label><p class="hint">The days you've ticked come with it, so it won't show up twice on Today.</p>` : ''}`, async fd => {
    const days = fd.getAll('wd').map(Number).sort(), mins = U.num(fd.get('mins'));
    if (!days.length) { toast('Pick at least one day'); return false; }
    const moved = String(days) !== String([...r.days].sort());
    await commit(() => {
      const goal = fd.get('move') && sameGoal(), have = new Set(L('light').map(x => x.date));
      return { set: d => { d.regrow = { days, mins }; }, put: goal ? (goal.ticks || []).filter(d => !have.has(d)).map(date => ({ type: 'light', date, mins: null, note: '' })) : [], del: goal ? [goal.id] : [] };
    });
    rerender();
    if (moved && S.set.remind.light && S.set.remind.made) toast('Saved. Update your Calendar reminders too', 'Open', () => { location.hash = '#reminders'; }, 7000); else toast('Saved');
  }, on() ? { delLabel: 'Stop showing it on Today', del: async () => {
    const was = S.set.regrow; await saveSet(d => { delete d.regrow; }); rerender();
    toast('Turned off. Your sessions are kept', 'Undo', async () => { await saveSet(d => { d.regrow = was; }); rerender(); });
  } } : {});
}
