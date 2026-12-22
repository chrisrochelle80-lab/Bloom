// What changes when: the ranges in the WPATH Standards of Care (version 8, Appendix C, Table 1), next to
// what's been noted in the weekly body check.
import * as U from './util.js';
import { S, L, rated, LEVELS, shown, item, top, monthMarks } from './core.js';
import { measuresAll } from './views.js';
const { esc } = U;

// [heading, first and last month it usually starts in, [what, how it goes on from there, body check areas]]
const WHEN = [
  ['Months 1 to 3', 1, 3, [
    ['Lower sex drive', "How long it keeps changing isn't known", ['sexual']],
    ['Fewer spontaneous erections', 'Most of the change is there by months 3 to 6', []]]],
  ['Months 3 to 6', 4, 6, [
    ['Breast growth', 'Carries on for 2 to 5 years. How far it goes varies a lot', ['breast']],
    ['Fuller hips and thighs', 'Body fat moves over 2 to 5 years', ['fat']],
    ['Softer, less oily skin', "How long it keeps changing isn't known", ['skin']],
    ['Less muscle and strength', 'Carries on for 1 to 2 years', ['muscle']],
    ['Smaller testicles', 'How long it takes varies', []]]],
  ['Months 6 to 12', 7, 12, [
    ['Slower body and facial hair', 'Carries on for more than 3 years', ['bodyhair', 'facehair']]]],
  ['No set time', 0, 0, [
    ['More scalp hair', 'Whether and when varies from person to person', ['scalp']],
    ['Fewer sperm', "Lowest by about 2 years, but it can start much sooner. If you might want to freeze some, ask before your first dose or as soon as you can. Hormones aren't birth control", []]]]
];
// The month since the start date, counting from 1. 0 before then.
export const monthNow = (t = U.today()) => t < S.set.startDate ? 0 : monthMarks(t).length + 1;
export const changesStatus = () => { const m = monthNow(); return !m ? 'What to expect, and when' : m > 12 ? 'What carries on after the first year' : `You're in month ${m}`; };

export function vChanges() {
  const now = monthNow(), start = S.set.startDate, wk = rated().filter(r => r.date >= start).reverse();
  // The first body check that marked one of these areas, and how it was in the latest one.
  const noted = keys => {
    const has = r => keys.some(k => r.areas?.[k]?.lvl > 0), first = wk.find(has); if (!first) return null;
    const lvl = Math.max(...keys.map(k => wk.at(-1).areas?.[k]?.lvl || 0)), note = [...wk].reverse().flatMap(r => keys.map(k => r.areas?.[k]?.note)).find(Boolean);
    return { id: first.id, text: `You first noted it ${U.fmt(first.date)}, in month ${monthNow(first.date)}. ${lvl ? `${LEVELS[lvl]} now.` : 'Not there in your latest check.'}${note ? ` “${note}”` : ''}` };
  };
  const row = ([h, p, keys]) => { const n = noted(keys); return item(h, `${p}.${n ? `<span class="mine">${esc(n.text)}</span>` : ''}`, n ? { a: 'edit', data: `data-id="${n.id}"`, cls: 'chev' } : { still: true }); };
  const all = measuresAll(true), r = all.find(x => x.k === 'r:belly-hips'), at = r?.pts.at(-1), tall = S.set.units === 'metric' ? '3 cm' : '1¼ inches';
  return `${top('What changes when', 'more')}<div class="wrap">
    <p style="margin-top:4px">When each change usually starts, from the WPATH Standards of Care for estrogen-based care. ${now ? `<b>You're in month ${now}.</b>` : `You start ${U.fmt(start, { long: 1 })}.`}</p>
    <p class="mut" style="margin-top:8px">These ranges are wide because people are. Being early or late says little about where you'll end up.</p>
    ${WHEN.map(([h, a, b, rows]) => `<section class="sec"><div class="gh"><h2>${h}</h2>${a && now >= a && now <= b ? '<span class="here">You\'re here</span>' : ''}</div>${rows.map(row).join('')}</section>`).join('')}
    <section class="sec"><h2>Your voice and height</h2><p>These don't change with estrogen. Practice does change a voice.</p>${shown('voice') ? '<a class="lnk out" href="#voice">Voice recordings</a>' : ''}</section>
    <section class="sec"><h2>Following your shape</h2><p>Hips can tell you more than your belly alone. In one study, waist to hip ratios went down over the first year mostly because hips grew, by about ${tall}.</p>
      ${!r ? '' : at ? item('Your belly to hips', `${at[1].toFixed(2)} on ${U.fmt(U.ymd(new Date(at[0])))}${r.pts.length > 1 ? `, ${r.pts[0][1].toFixed(2)} on ${U.fmt(U.ymd(new Date(r.pts[0][0])))}` : ''}. Lower means more curve`, { a: 'trend', data: 'data-f="r:belly-hips"', cls: 'chev' }) : item('Belly to hips', 'Measure both in one body check to follow it', { a: 'weekly', go: 'Start' })}</section>
    <p class="hint" style="margin-top:24px">What you mark in the weekly body check shows up here, next to each change. This isn't medical advice, so bring questions to your provider.</p>
    <a class="lnk out" href="https://pmc.ncbi.nlm.nih.gov/articles/PMC9553112/" target="_blank" rel="noopener noreferrer">Read the Standards of Care</a>
    <a class="lnk out" href="https://pubmed.ncbi.nlm.nih.gov/29183889/" target="_blank" rel="noopener noreferrer">See the study on body shape</a></div>`;
}
