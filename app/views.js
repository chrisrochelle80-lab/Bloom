// Main screens: Today, Journal, Photos, Compare, Trends.
import * as U from './util.js';
import {
  S, L, med, injMeds, pillMeds, vol, doseOn, regimens, nextDue, lastInj, suggestSite, siteName, siteLong, activeVial, vials, expired, longOpen, dosesLeft, pillDaysLeft, planOn, drafts, draftKey, cap, milestones, poseName, POSES, HAIR,
  ICON, labLine, nextVisit, bpDays, BP_DAYS, word, monthMarks, recapTitle, arrivals, arrived, unread, shotLately, backupDue, item, top, veilNote, shown, wu, lu, standalone, suggests, fullDue, blobUrl, after, rerender, weekly, dueOn, nextDueDay
} from './core.js';
import { goalRows, goalsMet, amount } from './goals.js';
import { labRows, hairRows, hairWords, lowNote } from './care.js';
import { voiceRows, voiceWords } from './voice.js';
import { bright } from './resonance.js';
import { lightToday, regrowRows } from './regrow.js';
import { paperRows, happened } from './papers.js';
import { calendarAlert } from './remind.js';
import { awayCard } from './away.js';
import { spotRow, dayRow } from './shot.js';
import { monthView, showMonth } from './month.js';
const { $, $$, esc } = U;

const weekday = d => U.pd(d).toLocaleDateString(undefined, { weekday: 'long' });
const greet = () => {
  const h = new Date().getHours(), n = S.set.name ? `, ${esc(S.set.name)}` : '';
  return (h < 5 ? 'Up late' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening') + n;
};

// Things that need doing something about. Everything routine lives in the lists instead.
function alerts() {
  const s = S.set, t = U.today(), out = [], add = (h, p, o) => out.push({ h, p, ...o });
  for (const d of drafts()) add(`Unfinished: ${d.title}`, 'What you typed is still here.', { a: 'draft', data: `data-k="${esc(draftKey(d))}"`, go: 'Continue' });
  if (S.ui.update) add('A new version of Bloom is ready', 'Takes a second. Your entries stay as they are.', { a: 'update', go: 'Update' });
  if (!standalone()) add('Add Bloom to your Home Screen', 'In Safari, tap Share, then "Add to Home Screen". Bloom opens full screen, and iPhone keeps your journal safe from Safari\'s automatic cleanup.', {});
  const first = L('injection').at(-1)?.date;
  if (first && first !== s.startDate && !s.keepStart && Math.abs(U.diff(first, s.startDate)) <= 14) add('Which day is Day 1?', `Your first shot is logged on ${U.fmt(first)}, and your start date says ${U.fmt(s.startDate)}.`, { a: 'startfix', go: 'Choose' });
  if (S.ui.lost) add(`${S.ui.lost === 1 ? "1 photo or recording isn't" : `${S.ui.lost} photos and recordings aren't`} on this phone`, 'To bring them back, restore your latest backup with photos.', { href: '#settings' });
  const cal = calendarAlert(); if (cal) add(cal.h, cal.p, { href: '#reminders' });
  for (const m of injMeds()) {
    const n = dosesLeft(m);
    if (n != null && n <= 2) add(n === 0 ? `${m.name}: no full dose left` : `${m.name}: ${U.plural(n, 'dose')} left`, 'Time to ask for a refill or open a new vial.', { href: '#meds' });
    for (const v of vials(m.id)) if (longOpen(v)) add(`${m.name}: a vial has been open ${U.plural(Math.floor(U.diff(v.date, t) / 7), 'week')}`, 'Worth asking your pharmacist how long it\'s good for.', { href: '#meds' });
    for (const v of vials(m.id)) if (v.exp && U.diff(t, v.exp) <= 30 && v.remainMl > 0) add(`${m.name}: a vial ${expired(v) ? 'expired' : 'expires'} ${U.fmt(v.exp)}`, expired(v) ? 'Mark it finished once you\'ve replaced it.' : 'Plan for a new one.', { href: '#meds' });
  }
  for (const m of pillMeds()) { const d = pillDaysLeft(m); if (d != null && d <= (m.refillAt ?? 7)) add(`${m.name}: about ${U.plural(d, 'day')} left`, 'Time to ask for a refill.', { href: '#meds' }); }
  for (const x of s.supplies) if (x.count != null && x.count < (x.perInj || 1) * 3) add(`${x.name}: ${x.count} left`, 'Running low.', { href: '#meds' });
  if (S.recs.length >= 8 && U.diff(s.startDate, t) > 3 && (!s.lastBackup || U.diff(s.lastBackup, t) >= 14) && !backupDue()) add('Back up your journal', s.lastBackup ? `Last backup ${U.fmt(s.lastBackup)}.` : 'It only lives on this phone. Save a copy to iCloud Drive.', { href: '#settings' });
  return out;
}

// One petal for each day of the cycle. Petals fill as the days pass and it's in full bloom on shot day.
const PETAL = 'M0,-38 C-18,-54 -37,-80 -33,-103 C-30,-121 -15,-129 0,-129 C15,-129 30,-121 33,-103 C37,-80 18,-54 0,-38Z';
export function flower(n, done, big, small, fresh) {
  if (n < 5 || n > 14) { done = Math.round(done / n * 8); n = 8; }
  const w = Math.min(1.1, Math.tan(Math.PI / n) * 72 / 33).toFixed(3);
  return `<svg viewBox="-134 -134 268 268" aria-hidden="true">${Array.from({ length: n }, (_, i) => `<g style="--a:${(i * 360 / n).toFixed(2)}deg;--w:${w}"><path d="${PETAL}" class="${i < done ? 'on' : ''} ${fresh && i < done ? 'new' : ''}" vector-effect="non-scaling-stroke"/></g>`).join('')}
    ${big === '' ? '<circle r="40"/>' : `<circle r="46"/><text y="${small ? 5 : 13}" ${String(big).length > 3 ? 'style="font-size:22px"' : ''}>${big}</text><text y="25">${small}</text>`}</svg>`;
}

// Mood saves with one tap, for today or for a day that has passed.
const moodScale = () => S.set.scales.find(x => x.k === 'mood') || S.set.scales[0];
export function moodRow(d, tick) {
  const mx = moodScale(); if (!mx) return null;
  const ci = L('checkin').find(r => r.date === d), v = ci?.scales?.[mx.k], past = d !== U.today();
  return [past ? v != null : !!ci, `<div class="q5" role="group" aria-label="${esc(mx.l)} ${past ? 'that day' : 'today'}"><div><b>${esc(mx.l)}</b><small>${v ? esc(word(mx, v)) : 'Tap to rate'}</small></div><div class="dots">${[1, 2, 3, 4, 5].map(i =>
    `<button type="button" data-a="mood" data-k="${esc(mx.k)}" data-v="${i}" ${past ? `data-d="${d}"` : ''} aria-pressed="${v === i}" aria-label="${i}, ${esc(word(mx, i))}" ${v === i && tick === 'mood' ? 'class="just"' : ''}><i style="--s:${15 + i * 3.4}px"></i></button>`).join('')}</div></div>`];
}
// The rest of a day's check-in in a few words, or nothing.
export function saidOn(d) {
  const ci = L('checkin').find(r => r.date === d), mx = moodScale();
  return ci && [S.set.scales.filter(x => x !== mx && ci.scales?.[x.k] != null).slice(0, 3).map(x => `${x.l} ${ci.scales[x.k]}`).join(', '), ci.symptoms?.length && ci.symptoms.slice(0, 2).join(', '), ci.win && `“${ci.win}”`, ci.note && 'a note'].filter(Boolean).slice(0, 2).join(', ');
}

export function vToday() {
  const s = S.set, t = U.today(), n = U.diff(s.startDate, t), dayName = d => Math.abs(U.diff(t, d)) < 7 ? U.pd(d).toLocaleDateString(undefined, { weekday: 'long' }) : U.fmt(d, { year: Math.abs(U.diff(t, d)) < 300 ? 0 : 1 });
  const shots = injMeds().map(m => {
    const due = nextDue(m), last = lastInj(m.id), { dose, interval } = doseOn(m), v = activeVial(m), ml = vol(m, dose, v);
    return { m, due, dd: U.diff(t, due), interval, last, today: last?.date === t, amount: ml != null ? `${ml} mL` : dose != null ? `${dose} mg` : '', site: siteName(suggestSite(m)) };
  }).sort((a, b) => a.dd - b.dd);
  const next = shots[0], many = shots.length > 1;

  // hero
  const ms = milestones().slice(1), nx = ms.find(m => m.date > t), hit = ms.find(m => m.date === t), lines = [];
  if (n < 0) lines.push(`You start ${dayName(s.startDate)}`);
  else if (next) lines.push(next.dd < 0 ? `Shot ${U.plural(-next.dd, 'day')} late` : next.dd === 0 ? 'Shot due today' : `Next shot ${next.dd === 1 ? 'tomorrow' : dayName(next.due)}`);
  if (n >= 0) lines.push(hit ? `${hit.label} today` : nx ? `${nx.label} ${U.diff(t, nx.date) === 1 ? 'tomorrow' : `on ${dayName(nx.date)}`}` : '');
  const fl = n < 0 ? flower(7, 0, '') : !next ? flower(7, 7, '')
    : next.dd <= 0 ? flower(next.interval, next.interval, next.dd < 0 ? -next.dd : 'Today', next.dd < 0 ? (next.dd === -1 ? 'day late' : 'days late') : '')
      : flower(next.interval, Math.max(1, next.interval - next.dd), next.dd, next.dd === 1 ? 'day' : 'days', S.ui.bloomed);
  S.ui.bloomed = false;
  const hero = `<header class="hero"><div class="wrap"><span class="hi">${greet()}</span><h1>${n < 0 ? `${-n} ${n === -1 ? 'day' : 'days'} to go` : `Day ${n + 1}`}</h1><p>${lines.filter(Boolean).join('<br>')}</p>
    ${next ? `<button class="flower" data-a="inj" data-med="${next.m.id}" aria-label="Log a shot. ${esc(lines[0] || '')}">${fl}</button>` : `<div class="flower">${fl}</div>`}</div></header>`;

  // today's checklist. Mood comes first and saves with one tap; the rest of the check-in is optional.
  const list = [], tick = S.ui.ticked, mx = moodScale(), mood = moodRow(t, tick);
  S.ui.ticked = null;
  if (mood) list.push(mood);
  for (const x of shots) {
    const name = many ? `${esc(x.m.name)} shot` : 'Shot';
    if (x.today) list.push([true, item(name, `${x.last.volMl ? `${x.last.volMl} mL, ` : ''}${esc(siteName(x.last.site))}`, { a: 'edit', data: `data-id="${x.last.id}"`, tick: true, pressed: false })]);
    else if (x.dd <= 0 && n >= 0) list.push([false, item(x.dd < 0 ? `${name} from ${dayName(x.due)}` : `${name} due today`, `${esc(x.amount)}, ${esc(x.site)}`, { a: 'inj', data: `data-med="${x.m.id}"`, go: 'Log' })]);
  }
  const dueNow = n >= 0 && shots.some(x => !x.today && x.dd <= 0);
  if (backupDue()) list.push([false, item('Back up your journal', s.lastBackup ? `Last one ${U.rel(s.lastBackup)}` : 'It only lives on this phone', { a: 'backup', go: 'Back up' })]);
  else if (s.askBackup !== false && shotLately() && s.lastBackup === t) list.push([true, item('Backup', 'Saved today', { href: '#settings', tick: true, pressed: false })]);
  const pills = pillMeds(), tod = L('pill').filter(r => r.date === t), taken = m => tod.filter(r => r.medId === m.id);
  for (const m of pills) {
    const got = taken(m); if (!m.slots.length || (weekly(m) && !dueOn(m, t) && !got.length)) continue;
    m.slots.forEach((sl, i) => { const on = got.some(r => r.slot === i); list.push([on, item(esc(m.name), [esc(m.strength || ''), m.slots.length > 1 && esc(sl.toLowerCase())].filter(Boolean).join(', '), { a: 'pill', data: `data-med="${m.id}" data-slot="${i}"`, tick: on, cls: on && tick === m.id + i ? 'just' : '' })]); });
  }
  const light = lightToday(tick); if (light) list.push(light);
  const said = saidOn(t);
  const more = said ? item('More about today', esc(said), { a: 'checkin', go: 'Edit' }) : item(mx ? 'More about today' : 'Check-in', mx ? 'Energy, sleep, symptoms or a good moment' : 'How are you today?', { a: 'checkin', go: 'Add' });
  const done = list.filter(x => x[0]).length;

  // coming up
  const up = [];
  for (const x of shots) if (x.dd > 0 && !(x.today && many)) up.push(item(`${many ? `${esc(x.m.name)} shot` : 'Shot'} ${x.dd === 1 ? 'tomorrow' : `on ${dayName(x.due)}`}`, [x.amount, x.site].filter(Boolean).map(esc).join(', '), { a: 'inj', data: `data-med="${x.m.id}"`, go: 'Log' }));
  for (const x of shots) up.push(...[dayRow(x.m)].filter(Boolean));
  const visit = nextVisit(t), vd = visit && U.diff(t, visit.date);
  for (const a of L('appt').filter(a => a.date >= t && U.diff(t, a.date) <= 30).reverse().slice(0, 2)) {
    const q = a === visit && L('question').filter(x => !x.done).length;
    up.push(item(esc(a.kind), `${U.diff(t, a.date) < 2 ? U.rel(a.date).replace(/^./, c => c.toUpperCase()) : U.fmt(a.date, { wd: 1 })}${a.time ? ' at ' + U.fmtTime(a.time) : ''}${q ? `, ${U.plural(q, 'question')} to ask` : ''}`, { href: a === visit ? '#visit' : '#appts', cls: 'chev' }));
  }
  if (visit && vd > 0 && vd <= 7 && suggests('bp')) { const got = bpDays(visit.date); if (got.size < BP_DAYS && !got.has(t)) up.push(item('Blood pressure', `For your visit ${vd === 1 ? 'tomorrow' : `on ${dayName(visit.date)}`}, ${got.size} of ${BP_DAYS} days so far`, { a: 'bp', go: 'Add' })); }
  for (const m of pills) if (weekly(m) && !dueOn(m, t) && !taken(m).length) up.push(item(`${esc(m.name)} ${U.diff(t, nextDueDay(m)) === 1 ? 'tomorrow' : `on ${dayName(nextDueDay(m))}`}`, esc(m.strength || ''), { a: 'pill', data: `data-med="${m.id}" data-slot="0"`, go: 'Took it today' }));
  up.push(...labRows(), ...(shown('papers') ? paperRows() : []), ...hairRows());
  const lw = L('weekly')[0], lp = L('photo').find(p => !HAIR.includes(p.pose));
  if (suggests('weekly') && (lw ? U.diff(lw.date, t) >= 7 : n > 3)) up.push(item(lw && fullDue(t) ? 'Monthly body check' : 'Weekly body check', lw ? `Last one ${U.rel(lw.date)}` : 'Your first one sets the baseline', { a: 'weekly', go: 'Start' }));
  if (suggests('photos') && (lp ? U.diff(lp.date, t) >= 14 : n > 3)) up.push(item('Progress photos', lp ? `Last ones ${U.rel(lp.date)}` : 'Your first set to look back on', { a: 'shoot', go: 'Take' }));
  up.push(...regrowRows(), ...voiceRows());
  if (s.healthSync && shown('health') && suggests('health') && U.diff(s.healthSync, t) >= 1) up.push(item('Apple Health', `Last synced ${U.rel(s.healthSync)}`, { a: 'hrun', go: 'Sync' }));

  // Up to the first shot and a few days past it: what's worth having from the very beginning.
  // Three at a time, starting with what can't be made later.
  const m0 = injMeds()[0], early = n <= 3, once = [
    early && !lp && item('A first set of photos', 'To compare with later', { a: 'shoot', go: 'Take' }),
    early && !lw && item('Your measurements', 'A few minutes with a tape measure', { a: 'weekly', go: 'Start' }),
    n <= 14 && shown('voice') && !L('voice').length && item('A voice recording', 'How you sound before anything changes', { href: '#voice', cls: 'chev' })
  ].filter(Boolean), prep = !suggests('start') ? [] : [...once, ...[
    n <= 30 && !s.sawSigns && ['When to get help', 'Warning signs worth knowing', { href: '#signs', cls: 'chev' }],
    ...(!early ? [] : [
      !s.remind.made && ['Reminders', 'Shot days and pills in your Calendar', { href: '#reminders', cls: 'chev' }],
      m0 && !L('vial').length && ['Your vial', 'Bloom then counts the doses left in it', { a: 'addvial', data: `data-med="${m0.id}"`, go: 'Add' }],
      !L('lab').length && ['Your latest lab results', 'To see how your levels change', { a: 'labadd', go: 'Add' }],
      shown('goals') && !L('goal').length && ['A goal or two', 'Something to aim for, big or small', { href: '#goals', cls: 'chev' }],
      shown('milestones') && !L('letter').length && ['A letter to yourself', 'To read when you look back', { a: 'letternew', go: 'Write' }],
      !s.lastBackup && S.recs.length > 2 && !backupDue() && ['A first backup', 'Your journal lives only on this phone', { href: '#settings', cls: 'chev' }]])
  ].filter(Boolean)];
  const row = x => Array.isArray(x) ? item(...x) : x, later = prep.slice(3), names = later.map(x => x[0]);
  if (later.length) prep.splice(3, later.length, `<details><summary class="it"><span class="grow"><b>${later.length} more when you have time</b><small>${esc(cap(names.join(', ').replace(/(, )(\S)/g, (_, c, l) => c + l.toLowerCase())))}</small></span><span class="go">Show</span></summary>${later.map(row).join('')}</details>`);
  if (once.length && early) prep.unshift(`<p class="hint" style="margin:0 0 6px">Start with ${once.length === 1 ? 'this' : 'these'}. You can't make a "before" later.</p>`);
  // Letters that have come back, and the monthly recap for its first week.
  const news = L('letter').filter(unread).map(l => item('A letter from you has arrived', `Written ${U.fmt(l.date, { year: 1 })}`, { a: 'letter', data: `data-id="${l.id}"`, go: 'Open' })), mm = monthMarks(t).at(-1);
  if (mm && shown('milestones') && U.diff(mm.date, t) < 7) news.push(item(mm.k === 1 ? 'Your first month, then and now' : `Month ${mm.k}, then and now`, 'Photos, mood, measurements and good moments', { a: 'recap', data: `data-m="${mm.k}"`, cls: 'chev' }));
  news.push(...goalsMet());
  // Good moments and photos from about this day a month, three months, six months or a year ago.
  const back = []; if (suggests('back')) for (const [k, l] of [[12, 'A year ago'], [6, 'Six months ago'], [3, 'Three months ago'], [1, 'A month ago']]) {
    const d = U.addMonths(t, -k), gap = r => Math.abs(U.diff(r.date, d)), near = list => list.filter(r => gap(r) <= 3).sort((a, b) => gap(a) - gap(b))[0], r = near(L('first')) || near(L('checkin').filter(x => x.win)), p = near(L('photo'));
    if (r) back.push(item(l, esc(r.title || `“${r.win}”`), { a: 'edit', data: `data-id="${r.id}"`, cls: 'chev' }));
    if (p) back.push(item(`Your photos from ${l.replace(/^A/, 'a').replace(/^[ST]/, c => c.toLowerCase())}`, 'Compare them with your latest', { a: 'back', data: `data-id="${p.id}"`, cls: 'chev' }));
    if (back.length) break;
  }
  const yd = U.add(t, -1), missed = pills.reduce((k, m) => k + Math.max(0, planOn(m, yd) - L('pill').filter(r => r.date === yd && r.medId === m.id).length), 0);
  const older = n > 0 || pills.some(m => planOn(m, yd)) || S.recs.some(r => r.date < t && ['pill', 'checkin', 'injection'].includes(r.type));
  const prn = pills.filter(m => !m.slots.length).map(m => { const g = taken(m); return item(esc(m.name), [esc(m.strength || ''), g.length ? `taken at ${g.map(r => U.fmtTime(r.time)).join(' and ')}` : ''].filter(Boolean).join(', '), { a: 'prn', data: `data-med="${m.id}"`, go: 'Log' }); });
  const al = alerts().map(a => a.a || a.href ? item(esc(a.h), esc(a.p), { ...a, pre: '<span class="dot y"></span>', cls: a.href ? 'chev' : '' }) : `<div class="it"><span class="dot y"></span><span class="grow"><b>${esc(a.h)}</b><small>${esc(a.p)}</small></span></div>`);
  const group = (h, right, rows) => rows.length ? `<section class="sec" style="margin-top:18px"><div class="gh"><h2>${h}</h2>${right}</div>${rows.join('')}</section>` : '';
  const away = awayCard();
  return `${hero}<div class="wrap">${lowNote()}${away}
    ${U.lateNight() ? `<div style="margin-top:18px">${item(`Still ${weekday(t)}`, `Until 4 am, what you log counts for ${weekday(t)}`, { a: 'startday', go: `Start ${weekday(U.calendarDay())}`, cls: 'first' })}</div>` : ''}
    ${group('Today', `<span>${done === list.length ? 'All done' : `${done} of ${list.length} done`}</span>`, [...list.map(x => x[1]), spotRow(), more, dueNow ? '<a class="lnk in" href="#shot">Supplies and steps for your shot</a>' : '', older ? `<button type="button" class="it lnk first" data-a="day" data-d="${yd}">${missed && !away ? `Yesterday: ${U.plural(missed, 'pill')} not ticked` : 'Check off an earlier day'}</button>` : ''])}
    ${group('Ready for you', '', news)}
    ${group('Goals', '<a class="lnk" href="#goals">See all</a>', goalRows(tick))}
    ${group('Worth a look', '', al)}
    ${group(n < 0 ? 'Before you start' : 'Getting started', '', prep.map(row))}
    ${group('Coming up', '<button class="lnk" data-a="add">Add</button>', [...(up.length ? up : ['<p class="empty">Nothing coming up.</p>']), '<button class="lnk" data-a="suggest">Choose what Today suggests</button>'])}
    ${group('When you need it', '', prn)}
    ${group('Looking back', '', back)}</div>`;
}

// ---------- journal ----------
export const JT = [['all', 'All'], ['injection', 'Shots'], ['checkin', 'Check-ins'], ['weekly', 'Body'], ['photo', 'Photos'], ['lab', 'Labs'], ['appt', 'Visits'], ['first', 'Firsts'], ['letter', 'Letters'], ['voice', 'Voice'], ['hair', 'Hair removal'], ['light', 'Red light'], ['size', 'Sizes'], ['paper', 'Name and IDs'], ['person', 'Who knows'], ['regimen', 'Dose']];
const PAGE = { first: 'milestones', letter: 'milestones', voice: 'voice', hair: 'hair', light: 'regrow', size: 'sizes', paper: 'papers', person: 'people' }; // filters that go when their page is hidden
function entry(r) {
  const s = S.set;
  let h = '', p = [];
  switch (r.type) {
    case 'injection': { const m = med(r.medId); h = `Shot${r.volMl ? `, ${r.volMl} mL` : ''}${r.site ? ` in ${siteName(r.site)}` : ''}`; p = [[`${r.doseMg ?? '?'} mg ${m?.name || ''}`, r.time && U.fmtTime(r.time), r.pain != null && `pain ${r.pain} of 5`, ...(r.reactions || []).map(x => x.toLowerCase())].filter(Boolean).join(', '), r.notes]; break; }
    case 'checkin': h = 'Check-in'; p = [s.scales.filter(x => r.scales?.[x.k] != null).slice(0, 5).map(x => `${x.l} ${r.scales[x.k]}`).join(', '), r.symptoms?.join(', '), r.note?.slice(0, 160) + (r.note?.length > 160 ? '…' : '')]; if (!r.note) p.pop(); break;
    case 'weekly': { h = 'Body check'; const ms = [['weight', 'Weight', wu()], ...s.measures.map(m => [m.k, m.l, lu()])].filter(([k]) => r.meas?.[k] != null), ch = Object.values(r.areas || {}).filter(a => a.lvl > 0).length; p = [ms.slice(0, 5).map(([k, l, u]) => `${l} ${U.r1(r.meas[k])} ${u}`).join(', '), ch && `${U.plural(ch, 'change')} noticed`, r.note?.slice(0, 140)]; break; }
    case 'lab': h = 'Lab results'; p = [labLine(r), r.note?.length > 90 ? r.note.slice(0, 80).replace(/\s+\S*$/, '') + '…' : r.note]; break;
    case 'appt': h = r.kind; p = [[r.time && U.fmtTime(r.time), r.provider].filter(Boolean).join(', '), r.notes?.slice(0, 160)]; break;
    case 'first': h = r.title; p = [r.note]; break;
    case 'letter': h = 'Letter to yourself'; p = [unread(r) ? 'Ready to open' : arrived(r) ? r.text.slice(0, 160) + (r.text.length > 160 ? '…' : '') : `Sealed until ${U.fmt(arrivals(r)[0].date, { year: 1 })}`]; break;
    case 'voice': h = 'Voice recording'; p = [voiceWords(r), r.note]; break;
    case 'hair': h = hairWords(r); p = [[r.method, r.mins && `${r.mins} min`, r.pain != null && `pain ${r.pain} of 5`, r.who].filter(Boolean).join(', '), r.note]; break;
    case 'light': h = 'Red light therapy'; p = [r.mins && `${r.mins} min`, r.note]; break;
    case 'size': h = `${r.item}, size ${r.size}`; p = [r.note]; break;
    case 'paper': h = `${r.title}, done`; p = [r.note]; break;
    case 'person': h = `Told ${r.title}`; p = [r.note]; break;
    case 'regimen': { const m = med(r.medId); h = 'Dose set'; p = [`${m?.name || ''} ${r.dose} mg every ${r.interval} days`]; break; }
  }
  const small = p.filter(Boolean).map(esc).join('<br>'), told = r.type === 'first' ? ['A first', r.title] : r.type === 'checkin' && r.win ? ['A good moment', `“${r.win}”`] : null;
  // Good moments and firsts are what you'll want to find again, so they're the biggest thing on their day.
  if (told) return `<button type="button" class="ent moment ${told[1].length > 90 ? 'long' : ''}" data-a="edit" data-id="${r.id}"><em>${told[0]}</em><b>${esc(told[1])}</b>${small ? `<small>${small}</small>` : ''}</button>`;
  return item(esc(h), small, { a: 'edit', data: `data-id="${r.id}"`, cls: 'ent', pre: `<span class="ic ${r.type === 'injection' ? 'cyc' : ''}">${ICON[r.type]}</span>` });
}
// Everything written in an entry, for searching.
function words(r) {
  const s = S.set, m = med(r.medId), at = (l, o) => (l || []).filter(x => o?.[x.k] != null).map(x => x.l);
  return [U.fmt(r.date, { long: 1, year: 1, wd: 'long' }), U.fmt(r.date), JT.find(x => x[0] === r.type)?.[1], { injection: 'shot injection', checkin: 'check-in', weekly: 'body check', photo: 'photo', lab: 'lab results', appt: 'appointment visit', first: 'first', letter: 'letter to yourself', regimen: 'dose set', voice: 'voice recording', hair: 'hair removal', light: 'red light therapy hair regrowth', size: 'size', paper: 'name and id change paperwork', person: 'told who knows coming out' }[r.type], m?.name, r.site && `${siteName(r.site)} ${siteLong(r.site)}`, r.doseMg != null && `${r.doseMg} mg`, r.dose != null && `${r.dose} mg`,
    r.type === 'letter' && r.seen && r.text, r.notes, r.note, r.win, r.title, r.kind, r.provider, r.pose && poseName(r.pose), r.timing, r.method, r.who, r.item, r.size, ...(r.type === 'hair' ? r.where || [] : []), ...(r.symptoms || []), ...(r.reactions || []), ...at(s.labs, r.vals), ...s.areas.filter(a => r.areas?.[a.k]?.lvl > 0 || r.areas?.[a.k]?.note).flatMap(a => [a.l, r.areas[a.k].note])].filter(Boolean).join(' ').toLowerCase();
}
export function vJournal() {
  const f = S.ui.jf || 'all', month = showMonth(), [list, note] = month ? [] : journalList();
  const seg = `<div class="seg" style="margin-top:12px">${[['list', 'List'], ['month', 'Month']].map(([k, l]) => `<button type="button" class="${month === (k === 'month') ? 'on' : ''}" aria-pressed="${month === (k === 'month')}" data-a="jview" data-f="${k}">${l}</button>`).join('')}</div>`;
  if (month) return `${top('Journal', '', '<button class="btn sm" data-a="add">Add</button>')}<div class="wrap">${seg}${monthView()}</div>`;
  return `${top('Journal', '', '<button class="btn sm" data-a="add">Add</button>')}
    <div class="wrap">${seg}<label class="f" style="margin-top:12px"><input type="search" id="jq" value="${esc(S.ui.jq || '')}" placeholder="Search your journal" aria-label="Search your journal" autocomplete="off" enterkeyhint="search"></label>
    <div class="scroll chips" style="margin-top:12px">${JT.filter(x => shown(PAGE[x[0]])).map(([k, l]) => `<button class="chip ${k === f ? 'on' : ''}" aria-pressed="${k === f}" data-a="jf" data-f="${k}">${l}</button>`).join('')}</div>
    <p class="hint" id="jn" role="status">${note}</p><div id="jlist">${list}</div></div>`;
}
// For putting a day in order: the entry's own time, or when it was saved if that was the same day.
const when = r => `${r.date} ${r.time || (r.at ? U.savedAt(r.at, r.date) : '')} ${r.at || 0}`;
// One day, with everything on it.
export function dayHtml(date, rs, empty = '') {
  const all = rs.map(r => [when(r), r]).sort((a, b) => b[0] < a[0] ? -1 : 1).map(x => x[1]), ph = all.filter(r => r.type === 'photo'), n = U.diff(S.set.startDate, date);
  return `<section class="day"><header><b>${U.fmt(date, { wd: 1 })}</b><span class="sm mut">${n >= 0 ? `Day ${n + 1}` : `${U.plural(-n, 'day')} before`}</span></header>
        ${all.filter(r => r.type !== 'photo').map(entry).join('')}
        ${ph.length ? `<a class="it ent" href="#photos"><span class="ic">${ICON.photo}</span><span class="grow"><b>${U.plural(ph.length, 'photo')}</b><span class="thumbs">${ph.slice(0, 5).map(p => `<img src="${p.thumb}" alt="${esc(poseName(p.pose))}">`).join('')}</span></span></a>` : ''}${all.length ? '' : empty}</section>`;
}
// The entries that match, and how many there are when you're searching.
export function journalList() {
  const f = S.ui.jf || 'all', lim = S.ui.jlim || 60, q = (S.ui.jq || '').toLowerCase().split(/\s+/).filter(Boolean);
  const types = JT.map(x => x[0]).slice(1);
  const recs = S.recs.filter(r => types.includes(r.type) && happened(r) && (f === 'all' || r.type === f) && (!q.length || (w => q.every(x => w.includes(x)))(words(r)))).map(r => [when(r), r]).sort((a, b) => b[0] < a[0] ? -1 : 1).map(x => x[1]);
  const days = [];
  for (const r of recs) { if (!days.length || days.at(-1).date !== r.date) days.push({ date: r.date, rs: [] }); days.at(-1).rs.push(r); }
  const shown = days.slice(0, lim);
  return [`${shown.length ? shown.map(d => dayHtml(d.date, d.rs)).join('') : `<p class="empty">${q.length ? `Nothing matches “${esc(S.ui.jq.trim())}”${f === 'all' ? '' : ' in this list'}.` : S.recs.some(r => types.includes(r.type) && happened(r)) ? 'Nothing of this kind yet.' : 'Nothing here yet. Tap Add to log your first entry.'}</p>`}
    ${days.length > lim ? `<button class="btn soft wide" style="margin-top:20px" data-a="jmore">Show older</button>` : ''}`, q.length && recs.length ? `${recs.length === 1 ? '1 entry' : `${recs.length} entries`} found` : ''];
}

// ---------- photos ----------
export function vPhotos() {
  const all = L('photo'), pf = S.ui.pf || 'all', lim = S.ui.plim || 24;
  const ph = all.filter(p => pf === 'all' || p.pose === pf);
  const poses = POSES.filter(p => all.some(x => x.pose === p.k));
  const days = [];
  for (const p of ph) { if (!days.length || days.at(-1).date !== p.date) days.push({ date: p.date, ps: [] }); days.at(-1).ps.push(p); }
  return `${top('Photos', '', '<button class="btn sm" data-a="shoot">Take new</button>')}
    <div class="wrap">
 ${all.length ? veilNote() : ''}
    ${all.length >= 2 ? `<a class="btn soft wide" href="#compare" style="margin-top:12px">Compare then and now</a>` : ''}
    ${all.length ? `<div class="scroll chips" style="margin-top:14px"><button class="chip ${pf === 'all' ? 'on' : ''}" aria-pressed="${pf === 'all'}" data-a="pf" data-f="all">All</button>${poses.map(p => `<button class="chip ${pf === p.k ? 'on' : ''}" aria-pressed="${pf === p.k}" data-a="pf" data-f="${p.k}">${p.l}</button>`).join('')}</div>` : `
      <p style="margin-top:12px">Changes are slow day to day and obvious month to month. Take the same few poses every week or two, then compare them side by side or with a slider.</p>
      <button class="btn wide" style="margin-top:18px" data-a="shoot">Take your first photos</button>
      <p class="sm mut" style="margin-top:12px">Photos are stored inside Bloom on this phone. After saving you can also send them to your Photos library.</p>`}
    ${days.slice(0, lim).map(d => `<section class="day"><header><b>${U.fmt(d.date, { wd: 1 })}</b><span class="sm mut">${U.dayLabel(S.set.startDate, d.date)}</span></header>
      <div class="pgrid">${d.ps.map(p => `<button data-a="photo" data-id="${p.id}" aria-label="${esc(poseName(p.pose))}, ${U.fmt(p.date)}"><img src="${p.thumb}" alt="" loading="lazy"><span>${esc(poseName(p.pose))}</span></button>`).join('')}</div></section>`).join('')}
    ${days.length > lim ? `<button class="btn soft wide" style="margin-top:20px" data-a="pmore">Show older</button>` : ''}
    </div>`;
}

export function vCompare() {
  const all = L('photo');
  const poses = POSES.filter(p => all.some(x => x.pose === p.k));
  const c = S.ui.cmp ||= {};
  if (!poses.some(p => p.k === c.pose)) c.pose = poses.sort((a, b) => all.filter(x => x.pose === b.k).length - all.filter(x => x.pose === a.k).length)[0]?.k;
  const list = all.filter(p => p.pose === c.pose).reverse(); // oldest first
  if (list.length < 1) return `${top('Compare', 'photos')}<div class="wrap"><p class="empty">Take at least two photos of the same pose to compare.</p></div>`;
  if (!list.some(p => p.id === c.a)) c.a = list[0].id;
  if (!list.some(p => p.id === c.b) || c.b === c.a && list.length > 1) c.b = list.at(-1).id;
  const A = list.find(p => p.id === c.a), B = list.find(p => p.id === c.b), mode = c.mode || 'slide';
  const opt = sel => list.map(p => `<option value="${p.id}" ${p.id === sel ? 'selected' : ''}>${U.fmt(p.date)}, ${U.dayLabel(S.set.startDate, p.date).toLowerCase()}</option>`).join('');
  after(async () => {
    for (const [id, sel] of [[A.id, '[data-img=a]'], [B.id, '[data-img=b]']]) { const u = await blobUrl(id); if (u) $$(sel).forEach(i => i.src = u); }
    const box = $('.cmp');
    if (box) {
      const set = x => { const r = box.getBoundingClientRect(); const p = Math.max(0, Math.min(100, (x - r.left) / r.width * 100)); box.querySelector('.after').style.clipPath = `inset(0 0 0 ${p}%)`; box.querySelector('.handle').style.left = p + '%'; };
      let drag = false;
      box.addEventListener('pointerdown', e => { drag = true; box.setPointerCapture(e.pointerId); set(e.clientX); });
      box.addEventListener('pointermove', e => drag && set(e.clientX));
      box.addEventListener('pointerup', () => drag = false);
      box.addEventListener('keydown', e => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { const h = parseFloat(box.querySelector('.handle').style.left || '50'); const r = box.getBoundingClientRect(); set(r.left + r.width * (h + (e.key === 'ArrowLeft' ? -5 : 5)) / 100); } });
    }
    $$('[data-cmp]').forEach(s => s.onchange = () => { c[s.dataset.cmp] = s.value; rerender(); });
  });
  return `${top('Compare', 'photos')}
    <div class="wrap">${veilNote()}</div><div class="wrap stack" style="margin-top:10px">
      <div class="scroll chips">${poses.map(p => `<button class="chip ${p.k === c.pose ? 'on' : ''}" aria-pressed="${p.k === c.pose}" data-a="cpose" data-f="${p.k}">${p.l}</button>`).join('')}</div>
      <div class="grid2"><label class="f"><span>Before</span><select data-cmp="a">${opt(c.a)}</select></label><label class="f"><span>After</span><select data-cmp="b">${opt(c.b)}</select></label></div>
      <p class="sm mut" style="text-align:center">${U.plural(Math.abs(U.diff(A.date, B.date)), 'day')} apart</p>
      <div class="seg"><button class="${mode === 'slide' ? 'on' : ''}" aria-pressed="${mode === 'slide'}" data-a="cmode" data-f="slide">Slider</button><button class="${mode === 'side' ? 'on' : ''}" aria-pressed="${mode === 'side'}" data-a="cmode" data-f="side">Side by side</button></div>
      ${mode === 'slide'
        ? `<div class="cmp" tabindex="0" aria-label="Drag to compare"><img data-img="a" src="${A.thumb}" alt="Before"><div class="after"><img data-img="b" src="${B.thumb}" alt="After"></div><div class="handle"></div><span class="lab" style="left:10px">${U.fmt(A.date)}</span><span class="lab" style="right:10px">${U.fmt(B.date)}</span></div><p class="xs mut" style="text-align:center">Drag across the photo</p>`
        : `<div class="side"><figure><img data-img="a" src="${A.thumb}" alt="Before"><figcaption>${U.fmt(A.date)}, ${U.dayLabel(S.set.startDate, A.date).toLowerCase()}</figcaption></figure><figure><img data-img="b" src="${B.thumb}" alt="After"><figcaption>${U.fmt(B.date)}, ${U.dayLabel(S.set.startDate, B.date).toLowerCase()}</figcaption></figure></div>`}
    </div>`;
}

// ---------- trends ----------
// average of everything in the 7 days up to each point
export function rolling(pts) {
  let from = 0, sum = 0;
  return pts.map(([t, v], i) => { sum += v; while (pts[from][0] <= t - 7 * 864e5) sum -= pts[from++][1]; return [t, sum / (i - from + 1)]; });
}
const NOUN = { body: 'Feeling at home in your body', sensitivity: 'Your emotional sensitivity' };

// Proportions, worked out from two measurements in the same weekly body check. good says which way means more
// curve, and the last two are how a goal is explained: with this one as it is, that's a … of so much.
const RATIOS = [
  ['waist', 'hips', 'Waist to hips', 'waist to hip', -1, 'your hips', 'a waist'], ['belly', 'hips', 'Belly to hips', 'belly to hip', -1, 'your hips', 'a belly'],
  ['shoulders', 'hips', 'Shoulders to hips', 'shoulder to hip', -1, 'your shoulders', 'hips'], ['bust', 'waist', 'Bust to waist', 'bust to waist', 1, 'your waist', 'a bust']
];
// Everything that can be charted, in one list. k is the key, g the group it's listed under. How a change is judged:
// near is the smallest one worth a word, err how far single readings usually stray, need how many it takes to
// compare, most (or few, for a tape measure) how many are averaged at each end. span is the least a chart covers.
export function measuresAll(empty) {
  const s = S.set, big = lu() === 'cm' ? 2.54 : 1, tape = { ends: true, few: 4, need: 4, of: 'body checks' }, P = (list, get) => list.map(r => [U.ms(r.date), get(r)]).filter(p => p[1] != null).sort((a, b) => a[0] - b[0]);
  // One weight can be in the check-in, the body check and Apple Health, so each day counts once.
  const daily = l => [...l.reduce((m, [d, v]) => m.set(d, [...(m.get(d) || []), v]), new Map())].map(([d, vs]) => [d, U.avg(vs)]);
  const cis = L('checkin'), hl = L('health'), wk = L('weekly'), labs = L('lab').filter(r => r.date <= U.today()), out = [];
  for (const x of s.scales) out.push({ k: 's:' + x.k, g: 'Mind and mood', l: x.l, noun: NOUN[x.k] || `Your ${x.l.replace(/^./, c => c.toLowerCase())}`, pts: P(cis, r => r.scales?.[x.k]), scale: x, smooth: true, near: .25, err: .8, need: 14, most: 28, of: 'check-ins' });
  out.push({ k: 'weight', g: 'Body', l: 'Weight', noun: 'Your weight', unit: wu(), pts: daily(P([...cis, ...hl, ...wk], r => r.weight ?? r.meas?.weight)), near: wu() === 'kg' ? .5 : 1, err: wu() === 'kg' ? .7 : 1.5, need: 6, most: 14, span: wu() === 'kg' ? 5 : 10, of: 'readings' });
  for (const m of s.measures) out.push({ k: 'm:' + m.k, g: 'Body', l: m.l, noun: `Your ${m.l.toLowerCase()}`, unit: lu(), pts: P(wk, r => r.meas?.[m.k]), near: .5 * big, err: .4 * big, span: 3 * big, ...tape });
  for (const [a, b, l, noun, good, held, solved] of RATIOS) {
    if (![a, b].every(k => s.measures.some(m => m.k === k))) continue;
    const both = wk.filter(r => r.meas?.[a] > 0 && r.meas?.[b] > 0), last = both[0]?.meas;
    out.push({ k: `r:${a}-${b}`, g: 'Shape', l, noun: `Your ${noun} ratio`, pts: P(both, r => r.meas[a] / r.meas[b]), near: .015, err: .013, span: .1, ...tape, ratio: { good, held, solved, at: last && (a === 'shoulders' ? last[a] : last[b]), solve: t => a === 'shoulders' ? last[a] / t : last[b] * t } });
  }
  out.push({ k: 'bp', g: 'Body', l: 'Blood pressure', noun: 'Your blood pressure', pts: P([...cis, ...hl], r => r.sys), two: P([...cis, ...hl], r => r.dia), near: 4, err: 8, need: 6, most: 14, span: 30, of: 'readings', round: true });
  out.push({ k: 'hr', g: 'Body', l: 'Resting heart rate', noun: 'Your resting heart rate', unit: 'bpm', pts: P(hl, r => r.hr), near: 2, err: 3, need: 7, most: 28, span: 15, of: 'readings', round: true });
  out.push({ k: 'sleep', g: 'Body', l: 'Hours of sleep', noun: 'Your sleep', unit: 'hours', pts: P(hl, r => r.sleep), smooth: true, near: .3, err: 1, need: 14, most: 28, span: 4, of: 'nights' });
  out.push({ k: 'pitch', g: 'Body', l: 'Voice pitch', noun: 'Your voice pitch', unit: 'Hz', pts: P(L('voice'), r => r.hz || null), ends: true, few: 3, need: 4, near: 5, err: 5, span: 40, of: 'recordings', round: true });
  out.push({ k: 'reso', g: 'Body', l: 'Voice resonance', noun: 'Your voice resonance', unit: '', pts: P(L('voice'), r => r.res ? bright(r.res) : null), ends: true, few: 3, need: 4, near: 5, err: 5, span: 40, of: 'recordings', round: true });
  for (const l of s.labs) out.push({ k: 'l:' + l.k, g: 'Labs', l: l.l, noun: `Your ${/^[A-Z]{2,}/.test(l.l) ? l.l : l.l.toLowerCase()}`, unit: l.u, pts: P(labs, r => r.vals?.[l.k]), ends: true, near: 0, rel: .1, lab: l });
  for (const m of injMeds()) out.push({ k: 'd:' + m.id, g: 'Dose', l: m.name || 'Dose', noun: 'Your dose', unit: 'mg', pts: regimens(m.id).filter(r => r.date <= U.today()).map(r => [U.ms(r.date), r.dose]).filter(p => p[1] != null), ends: true, near: 0, step: true });
  for (const x of out) if (x.lab && x.pts.length) x.span = .3 * Math.max(...x.pts.map(p => p[1]));
  return empty ? out : out.filter(x => x.pts.length);
}
// How a value of this kind is written.
export const show = (x, v) => x.ratio ? v.toFixed(2) : x.scale ? v.toFixed(1) : x.round ? String(Math.round(v)) : String(x.lab ? U.r3(v) : U.r1(v));
// How far apart two averages can land by chance alone. It goes by how much the readings stray, leaning on what's
// usual for their kind while there are few, and allows for days next to each other being alike.
function chance(x, a, b) {
  const off = [a, b].map(l => l.map(v => v - U.avg(l))), sum = l => l.reduce((p, q) => p + q, 0), all = sum(off.flat().map(v => v * v));
  const alike = x.few || !all ? 0 : Math.max(0, Math.min(.5, .15 + .5 * sum(off.map(l => sum(l.slice(1).map((v, i) => v * l[i])))) / all));
  return (x.most > 14 ? 2.1 : 2) * Math.sqrt((6 * x.err ** 2 + all) / (a.length + b.length + 4) * (1 / a.length + 1 / b.length) * (1 + alike) / (1 - alike));
}
// First and latest values in the range: averages of a few, or single values for labs and doses. dir is 1 for up,
// -1 for down, 0 for no clear change and null for too early to tell. With a month of daily readings, the latest two
// weeks are looked at on their own first, so a recent change isn't blurred by the weeks before it. Neither end
// reaches further than four weeks unless that's fewer than three readings, so now means now for weekly weigh-ins too.
const MONTH = 28 * 864e5;
// Where "since you started" begins: the week before the first dose. With nothing from that week, it's the last entry
// before it (up to three months back, or any time for labs), and failing that whatever came first after it. When
// that leaves nothing to compare, everything is, as "so far" (unless only what came since will do).
export function fromStart(x, only) {
  const d = S.set.startDate; if (x.step || U.today() < d) return -Infinity;
  const week = U.ms(U.add(d, -6)), last = x.pts.filter(q => q[0] <= U.ms(d)).at(-1)?.[0];
  const from = last < week && (x.lab || last >= U.ms(U.add(d, -90))) ? last : week;
  return only || x.pts.filter(q => q[0] >= from).length > 1 ? from : -Infinity;
}
export function thenNow(x, x0, x1 = Infinity, most = Infinity) {
  const inside = q => q[0] >= x0 && q[0] <= x1, p = x.pts.filter(inside), n = p.length; if (n < 2) return null;
  const k = x.err ? Math.max(1, Math.min(x.few || x.most, most, Math.floor(n / 2))) : 1, val = l => l.map(q => q[1]), some = !x.few && k > 3, first = p.slice(0, k).filter((q, i) => !some || i < 3 || q[0] - p[0][0] <= MONTH), A = val(first), a = U.avg(A);
  let latest, b, clear;
  for (const kb of k > 14 ? [14, k] : [k]) { latest = p.slice(-kb).filter((q, i) => !some || i >= kb - 3 || p[n - 1][0] - q[0] <= MONTH); const B = val(latest); b = U.avg(B); clear = Math.abs(b - a) > Math.max(x.near, x.err ? chance(x, A, B) : (x.rel || 0) * Math.abs(a)); if (clear) break; }
  const two = x.two?.filter(inside) || [], early = val(two.filter(q => q[0] <= first.at(-1)[0])), late = val(two.filter(q => q[0] >= latest[0][0])), dia = early.length && late.length ? [U.avg(early), U.avg(late)] : null;
  const dir = x.err && n < x.need && !(x.few && clear) ? null : clear ? Math.sign(b - a) : 0;
  return { a, b, k: first.length, kb: latest.length, n, dir, ta: p[0][0], tb: p.at(-1)[0], text: i => show(x, i ? b : a) + (dia ? '/' + Math.round(dia[i]) : '') };
}
// The numbers at the end of a row. Two when there's a clear change (labs and doses always show both), otherwise one.
export const rowText = (x, v) => v.dir || !x.err ? `<em>${v.text(0)} to</em> ${v.text(1)}` : v.dir === 0 ? `<em>about</em> ${v.text(1)}` : v.text(1);
export const ONE_OR_TWO = "Two numbers mean a clear change. One means there isn't a clear change, or it's too early to tell.";
const LAST = { 30: 'the last 30 days', 90: 'the last 90 days', 365: 'the last year' };
export const overFor = (range, ...xs) => range ? `over ${LAST[range]}` : U.today() >= S.set.startDate && xs.every(x => x.step || fromStart(x) > -Infinity) ? 'since you started' : 'so far';
export function sentence(x, tn, range, n) {
  const last = LAST[range], over = overFor(range, x);
  if (!tn) { const of = x.of || (x.lab ? 'results' : 'entries'); return [n ? `Only one ${of.replace(/s$/, '')} in ${last}` : `No ${of} in ${last}`, `Choose a longer time to see ${x.noun.replace(/^./, c => c.toLowerCase())}.`]; }
  const day = m => U.fmt(U.ymd(new Date(m))), u = x.unit ? ` ${x.unit}` : '', name = x.noun.replace(/^./, c => c.toLowerCase());
  const each = `${tn.text(0)}${u} on ${day(tn.ta)}, ${tn.text(1)}${u} on ${day(tn.tb)}.`, tape = x.g === 'Shape' || x.few === 4;
  if (tn.dir == null) return [
    range ? `Not enough ${x.of} in ${last} to tell if ${name} has changed` : `Too early to tell if ${name} has changed`,
    tape ? `${tn.k === 1 && tn.n === 2 ? each : `${tn.text(1)}${u} on ${day(tn.tb)}.`} A tape measure is easily off by ${lu() === 'cm' ? 'a centimeter' : 'half an inch'}, so Bloom compares once there are ${x.need} body checks.`
      : `${U.plural(tn.n, x.of.replace(/s$/, ''))} so far, ${x.few ? `the latest ${tn.text(1)}${u}` : `lately averaging ${tn.text(1)}${u}`}. They go up and down on their own, so Bloom compares once there are ${x.need}.`];
  const head = `${x.noun} ${tn.dir > 0 ? 'is up' : tn.dir ? 'is down' : x.err && Math.abs(tn.b - tn.a) > x.near ? "hasn't clearly changed" : 'is about the same'} ${over}`;
  if (x.lab) { const { lo, hi } = x.lab, where = lo == null && hi == null ? '' : lo != null && tn.b < lo ? `, below your target of ${lo} to ${hi ?? '…'}` : hi != null && tn.b > hi ? `, above your target of ${lo ?? 0} to ${hi}` : ', inside your target'; return [head, `${tn.text(0)}${u} on ${day(tn.ta)}. ${tn.text(1)}${u} on ${day(tn.tb)}${where}.`]; }
  if (tn.k === 1) return [head, each];
  return [head, `Your ${!range && tn.ta > x.pts[0][0] ? `${tn.k} ${x.of} from when you started` : `first ${tn.k} ${x.of}`} averaged ${tn.text(0)}${u}, your latest ${tn.kb} averaged ${tn.text(1)}${u}.${tn.dir ? '' : tape ? " A tape measure can't tell those apart." : " That's within the usual ups and downs."}`];
}
