// The Journal as a month: mood, shots, good moments, visits and photos at a glance. Tap a day to see it.
import * as U from './util.js';
import { S, L, ICON, word, item } from './core.js';
import { JT, dayHtml } from './views.js';
import { happened } from './papers.js';
const { esc } = U;

const ymOf = d => d.slice(0, 7), first = ym => `${ym}-01`, step = (ym, n) => ymOf(U.addMonths(first(ym), n));
// Weeks start on the day they do where the phone is set to.
const weekStart = () => { try { const l = new Intl.Locale(navigator.language); return (l.getWeekInfo?.() || l.weekInfo).firstDay % 7; } catch { return 0; } };
const PETAL = '<svg class="petal" viewBox="0 0 12 14" aria-hidden="true"><path d="M6,13.500q-9,-7 0,-13q9,6 0,13Z"/></svg>', OTHER = '<i class="oth"></i>';
export const showMonth = () => S.set.jv === 'month';

export function monthView() {
  const t = U.today(), now = ymOf(t), ym = S.ui.jm || now, sel = S.ui.jd ?? (ym === now ? t : ''), types = new Set(JT.slice(1).map(x => x[0]));
  const all = S.recs.filter(r => types.has(r.type) && r.date && happened(r)), days = new Map();
  for (const r of all) if (ymOf(r.date) === ym) days.set(r.date, [...(days.get(r.date) || []), r]);
  const from = all.reduce((a, r) => r.date < a ? r.date : a, S.set.startDate < t ? S.set.startDate : t), to = all.reduce((a, r) => r.date > a ? r.date : a, t);
  const mx = S.set.scales.find(x => x.k === 'mood') || S.set.scales[0], start = weekStart(), lead = (U.pd(first(ym)).getDay() - start + 7) % 7, last = U.add(first(step(ym, 1)), -1), seen = new Set();
  const cell = d => {
    const rs = days.get(d) || [], v = rs.find(r => r.type === 'checkin')?.scales?.[mx?.k], has = k => rs.some(r => r.type === k), good = has('first') || rs.some(r => r.type === 'checkin' && r.win), photos = rs.filter(r => r.type === 'photo').length;
    const other = rs.some(r => !['injection', 'first', 'appt', 'photo', 'checkin'].includes(r.type)) || (v == null && has('checkin'));
    const marks = [[has('injection'), 'shot', PETAL, 'Shot'], [good, 'good', ICON.first, 'A good moment'], [has('appt'), 'appt', ICON.appt, 'Visit'], [photos, 'photo', ICON.photo, U.plural(photos, 'photo')], [other, 'other', OTHER, 'Other entries']].filter(x => x[0]);
    if (v) seen.add('mood'); marks.forEach(x => seen.add(x[1]));
    const say = [U.pd(d).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }), v && `${mx.l} ${v} of 5, ${word(mx, v)}`, ...marks.map(x => x[3]), !rs.length && d <= t && 'Nothing logged'].filter(Boolean).join('. ');
    return `<button type="button" class="cell ${d === sel ? 'on' : ''} ${d === t ? 'now' : ''}" data-a="jday" data-d="${d}" aria-pressed="${d === sel}" ${d === t ? 'aria-current="date"' : ''} aria-label="${esc(say)}" ${d > t && !rs.length ? 'disabled' : ''}><span class="n">${+d.slice(8)}</span><span class="md">${v ? `<i style="--s:${(2 + v * 4.2).toFixed(1)}px"></i>` : ''}</span><span class="mk">${marks.slice(0, 3).map(x => x[2]).join('')}</span></button>`;
  };
  const cells = []; for (let d = first(ym); d <= last; d = U.add(d, 1)) cells.push(cell(d));
  const name = U.pd(first(ym)).toLocaleDateString(undefined, { month: 'long', year: 'numeric' }), go = (n, label, ok) => `<button type="button" class="mv" data-a="jmon" data-m="${step(ym, n)}" aria-label="${label}" ${ok ? '' : 'disabled'}>${n < 0 ? '‹' : '›'}</button>`;
  const key = [['mood', '<i class="big"></i>', `Bigger is a ${mx?.k === 'mood' ? 'better mood' : `higher ${esc((mx?.l || '').toLowerCase())}`}`], ['shot', PETAL, 'Shot'], ['good', ICON.first, 'Good moment'], ['appt', ICON.appt, 'Visit'], ['photo', ICON.photo, 'Photos'], ['other', OTHER, 'Something else']].filter(x => seen.has(x[0]));
  const rs = days.get(sel) || [], ask = sel && sel <= t && sel >= U.add(S.set.startDate, -60);
  return `<section class="sec month" style="margin-top:16px"><div class="mh">${go(-1, 'Month before', ymOf(from) < ym)}<h2 aria-live="polite">${name}</h2>${go(1, 'Month after', ymOf(to) > ym)}</div>
    <div class="cal wd" aria-hidden="true">${Array.from({ length: 7 }, (_, i) => `<span>${new Date(2023, 0, 1 + start + i).toLocaleDateString(undefined, { weekday: 'narrow' })}</span>`).join('')}</div>
    <div class="cal" style="--lead:${lead + 1}">${cells.join('')}</div>
    ${key.length ? `<p class="mkey xs mut">${key.map(([, i, l]) => `<span>${i}${l}</span>`).join('')}</p>` : ''}
    ${ym !== now ? '<button type="button" class="lnk" data-a="jmon" data-m="">Back to this month</button>' : ''}</section>
    <div id="jday">${!sel ? '<p class="hint" style="margin-top:14px">Tap a day to see it here.</p>' : `${dayHtml(sel, rs, '<p class="empty">Nothing logged.</p>')}${ask ? `<div class="lnks">${rs.some(r => r.type === 'checkin') ? '' : `<button type="button" class="lnk" data-a="checkday" data-d="${sel}">Add a check-in</button>`}<button type="button" class="lnk" data-a="pillon" data-d="${sel}">Pills that day</button></div>` : ''}`}</div>`;
}
