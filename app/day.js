// Earlier days: the same checklist as Today, for a day that has passed. Everything ticked here is saved on that day.
import * as U from './util.js';
import { S, L, ICON, med, injMeds, pillMeds, planOn, vol, doseOn, siteName, item, top } from './core.js';
import { moodRow, saidOn } from './views.js';
import { shotsDue } from './away.js';
import { habitRows } from './goals.js';
import { lightOn } from './regrow.js';
const { esc } = U;

const yesterday = () => U.add(U.today(), -1);
const oldest = () => S.recs.reduce((a, r) => r.date && r.type !== 'letter' && r.date < a ? r.date : a, U.add(S.set.startDate < U.today() ? S.set.startDate : U.today(), -60));
export const theDay = () => { const d = S.ui.day, y = yesterday(); return d && d <= y ? d : y; };
const many = () => injMeds().length > 1;

// What was due on a day, whether it's ticked or not: { shots, pills: [{ m, slot, on }], light }
function due(d) {
  const inj = L('injection').filter(r => r.date === d), took = L('pill').filter(r => r.date === d);
  const pills = S.set.meds.filter(m => m.kind === 'pill').flatMap(m => {
    const got = took.filter(r => r.medId === m.id && r.slot < 100).map(r => r.slot), n = planOn(m, d);
    return [...new Set([...Array(n).keys(), ...got])].sort((a, b) => a - b).map(slot => ({ m, slot, of: n, on: got.includes(slot) }));
  });
  return { inj, missing: injMeds().filter(m => !inj.some(r => r.medId === m.id)).flatMap(m => shotsDue(m, d, d)), pills, light: lightOn(d) };
}
const open = d => { const x = due(d); return x.missing.length + x.pills.filter(p => !p.on).length + (x.light?.set && !x.light.on ? 1 : 0); };

export function vDay() {
  const d = theDay(), y = yesterday(), tick = S.ui.ticked, x = due(d); S.ui.ticked = null;
  // The seven days that hold the chosen one, ending yesterday or a number of weeks before.
  const end = U.add(y, -7 * Math.floor(U.diff(d, y) / 7)), days = Array.from({ length: 7 }, (_, i) => U.add(end, i - 6)), first = oldest(), left = days.map(open);
  const wd = (z, w) => U.pd(z).toLocaleDateString(undefined, { weekday: w }), go = (n, to, label, ok) => `<button type="button" class="mv" data-a="day" data-d="${to}" aria-label="${label}" ${ok ? '' : 'disabled'}>${n < 0 ? '‹' : '›'}</button>`;
  const cell = (z, i) => `<button type="button" data-a="day" data-d="${z}" aria-pressed="${z === d}" aria-label="${wd(z, 'short')} ${+z.slice(8)}${left[i] ? `, ${left[i]} not ticked` : ''}" ${z < first ? 'disabled' : ''}><small>${wd(z, 'short')}</small> <b>${+z.slice(8)}</b><i class="${left[i] ? 'left' : ''}"></i></button>`;
  const yr = z => U.diff(z, y) > 180 ? 1 : 0; // the year only once it isn't clear which one
  const strip = `<section class="sec" style="margin-top:14px"><div class="mh">${go(-1, U.add(d, -7), 'Week before', days[0] > first)}<h2 aria-live="polite">${U.fmt(days[0], { year: 0 })} to ${days[0].slice(0, 7) === end.slice(0, 7) ? `${+end.slice(8)}${yr(end) ? `, ${end.slice(0, 4)}` : ''}` : U.fmt(end, { year: yr(end) })}</h2>${go(1, U.add(d, 7) > y ? y : U.add(d, 7), 'Week after', end < y)}</div>
    <div class="wk past">${days.map(cell).join('')}</div>${left.some(Boolean) ? '<p class="hint undone"><i></i> Something wasn\'t ticked</p>' : ''}</section>`;

  const list = [], mood = moodRow(d, tick); if (mood) list.push(mood);
  for (const r of x.inj) list.push([true, item(many() ? `${esc(med(r.medId)?.name || '')} shot` : 'Shot', [r.volMl ? `${r.volMl} mL` : r.doseMg ? `${r.doseMg} mg` : '', r.site && esc(siteName(r.site))].filter(Boolean).join(', '), { a: 'edit', data: `data-id="${r.id}"`, tick: true, pressed: false })]);
  for (const { m } of x.missing) { const ml = vol(m, doseOn(m, d).dose); list.push([false, item(many() ? `${esc(m.name)} shot` : 'Shot', ml != null ? `Due that day, ${ml} mL` : 'Due that day', { a: 'inj', data: `data-med="${m.id}" data-d="${d}"`, go: 'Log' })]); }
  for (const { m, slot, of, on } of x.pills) list.push([on, item(esc(m.name), [esc(m.strength || ''), of > 1 && esc((m.slots[slot] || '').toLowerCase())].filter(Boolean).join(', '), { a: 'pill', data: `data-med="${m.id}" data-slot="${slot}" data-d="${d}"`, tick: on, cls: on && tick === m.id + slot ? 'just' : '' })]);
  const lightRow = l => item(l.name, l.mins ? `${l.mins} minutes` : '', { a: 'lightday', data: `data-d="${d}"`, tick: l.on, cls: l.on && tick === 'light' ? 'just' : '' });
  if (x.light && (x.light.set || x.light.on)) list.push([x.light.on, lightRow(x.light)]);
  const done = list.filter(r => r[0]).length, said = saidOn(d), habits = habitRows(d, tick);

  // Things that can happen on any day, whether they were due or not.
  const also = [
    ...pillMeds().filter(m => !m.slots.length).map(m => { const n = L('pill').filter(r => r.date === d && r.medId === m.id).length; return item(esc(m.name), [esc(m.strength || ''), n && `logged ${n === 1 ? 'once' : `${n} times`}`].filter(Boolean).join(', '), { a: 'prn', data: `data-med="${m.id}" data-d="${d}"`, go: 'Log' }); }),
    ...injMeds().filter(m => !x.inj.some(r => r.medId === m.id) && !x.missing.some(z => z.m === m)).map(m => item(many() ? `${esc(m.name)} shot` : 'A shot', 'If you took one that day', { a: 'inj', data: `data-med="${m.id}" data-d="${d}"`, go: 'Log' })),
    x.light && !x.light.set && !x.light.on ? lightRow(x.light) : ''
  ].filter(Boolean);
  const group = (h, right, rows) => rows.length ? `<section class="sec"><div class="gh"><h2>${h}</h2>${right}</div>${rows.join('')}</section>` : '';
  const n = U.diff(S.set.startDate, d) + 1;
  return `${top('Earlier days', S.ui.dayFrom?.page || 'today')}<div class="wrap">${strip}
    ${group(d === y ? 'Yesterday' : wd(d, 'long'), `<span>${list.length && done === list.length ? 'All done' : `${done} of ${list.length} done`}</span>`, [`<p class="hint" style="margin:-8px 0 8px">${U.fmt(d, { year: yr(d) })}${n > 0 ? `, day ${n}` : ''}</p>`, ...list.map(r => r[1]), said ? item('More about that day', esc(said), { a: 'checkday', data: `data-d="${d}"`, go: 'Edit' }) : item('More about that day', 'Energy, sleep, symptoms or a good moment', { a: 'checkday', data: `data-d="${d}"`, go: 'Add' })])}
    ${group('Goals', '', habits)}
    ${group('Also that day', '', also)}</div><div class="clear"></div>`;
}
