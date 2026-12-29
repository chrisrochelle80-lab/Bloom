// The monthly recap: one page for each full month since the start date, comparing then and now.
import * as U from './util.js';
import { spark } from './charts.js';
import { measuresAll, rolling, thenNow, fromStart, rowText, ONE_OR_TWO } from './views.js';
import { goalName, goalMetrics, amount, progress, times } from './goals.js';
import { S, veilNote, L, LEVELS, POSES, HAIR, item, top, after, monthMarks, recapTitle, arrivals, rated, onSchedule, adherence, offDays, pillMeds } from './core.js';
const { $$, esc } = U;

export function vRecap() {
  const t = U.today(), all = monthMarks(t);
  if (!all.length) return `${top('Monthly recap', 'milestones')}<div class="wrap"><p style="margin-top:12px">Your first recap arrives on <b>${U.fmt(U.addMonths(S.set.startDate, 1), { long: 1, year: 1 })}</b>, one month after you start.</p><p class="mut" style="margin-top:10px">It puts your photos, mood, measurements and good moments side by side, then and now. A first set of photos and measurements gives it something to compare with.</p></div>`;
  const m = all.find(x => x.k === S.ui.rk) || all.at(-1), end = U.add(m.date, -1), late = U.add(m.date, 6), fresh = t <= late, latest = m === all.at(-1);
  const inM = r => r.date >= m.from && r.date < m.date, gap = r => Math.abs(U.diff(r.date, m.date));

  // Photos: the first one of each pose, next to the one closest to the month mark. A few days late still counts.
  const photos = L('photo').filter(p => p.date <= late);
  const both = list => list.map(p => {
    const l = photos.filter(x => x.pose === p.k), then = l.at(-1), now = l.filter(x => x.date >= m.from).sort((a, b) => gap(a) - gap(b))[0];
    return now && U.diff(then.date, now.date) >= 7 ? { l: p.l, then, now } : null;
  }).filter(Boolean), pairs = [...both(POSES.filter(p => p.k !== 'other' && !HAIR.includes(p.k))).slice(0, 3), ...both(POSES.filter(p => HAIR.includes(p.k)))];
  const side = (p, w, l) => `<span><img src="${p.thumb}" alt="${esc(l)}"><small>${w}, ${U.fmt(p.date)}</small></span>`;
  const photoSec = pairs.length ? `<section class="sec"><h2>Photos</h2>${veilNote()}${pairs.map(q => `<button type="button" class="pair" data-a="pair" data-id="${q.then.id}" data-b="${q.now.id}">${side(q.then, 'Then', q.l)}${side(q.now, 'Now', q.l)}</button>`).join('')}<p class="hint">Tap a pair to compare it with the slider.</p></section>` : '';

  // Numbers: the first few readings against the latest few of the month. Only what was logged this month.
  const nums = measuresAll().map(x => {
    const to = U.ms(x.ends ? late : end), n = x.pts.filter(p => p[0] >= U.ms(m.from) && p[0] <= to).length;
    const v = n >= (x.ends ? 1 : 3) && thenNow(x, fromStart(x, true), to, n);
    return v && { x, v, to, by: Math.abs(v.b - v.a) };
  }).filter(Boolean), moved = q => q.v.dir;
  const row = ({ x, v }) => `<button class="m" type="button" data-a="trend" data-f="${esc(x.k)}"><b>${esc(x.l)}</b><span class="sp" data-k="${esc(x.k)}"></span><span>${rowText(x, v)}</span></button>`;
  const mind = nums.filter(q => q.x.scale), mood = mind.find(q => q.x.k === 's:mood'), others = mind.filter(q => q !== mood && moved(q)).sort((a, b) => b.by - a.by).slice(0, mood ? 3 : 4);
  let told = false;
  const sec = (h, list, hint = '') => { if (!told && list.some(q => q.x.err)) { told = true; hint += (hint && ' ') + ONE_OR_TWO; } return list.length ? `<section class="sec"><h2>${h}</h2>${list.map(row).join('')}${hint ? `<p class="hint">${hint}</p>` : ''}</section>` : ''; };
  after(() => $$('.sp').forEach(e => {
    const q = nums.find(z => z.x.k === e.dataset.k), p = q.x.pts.filter(z => z[0] <= q.to);
    spark(e, q.x.smooth ? rolling(p) : p, { x0: p[0][0], x1: q.to, step: q.x.step, span: q.x.span, ...(q.x.scale ? { min: 1, max: 5 } : {}) });
  }));

  // Changes in the weekly body check, against the last full one before this month.
  const wk = L('weekly'), rt = rated(), now = rt.find(r => r.date >= m.from && r.date <= late), was = now && rt.find(r => r.date < m.from);
  const lvl = (r, a) => r?.areas?.[a.k]?.lvl || 0, changed = now ? S.set.areas.filter(a => lvl(now, a) !== lvl(was, a)) : [];
  const changes = changed.length ? `<section class="sec"><h2>Changes you noticed</h2>${changed.map(a => `<div class="it"><b class="grow">${esc(a.l)}</b><span class="sm">${was ? `<span class="mut">${LEVELS[lvl(was, a)]} to</span> ` : ''}${LEVELS[lvl(now, a)]}</span></div>`).join('')}</section>` : '';

  // The recap opens with the best thing from the month: a first, a good moment from the day you felt best, a goal
  // reached, a mood that's up, or every shot on time.
  const shots = L('injection').filter(inM), { ok, n } = onSchedule(shots), feel = r => r.scales?.mood || 0;
  const one = L('first').find(inM), win = L('checkin').filter(r => inM(r) && r.win).sort((a, b) => feel(b) - feel(a))[0], got = L('goal').find(g => g.reached && g.reached >= m.from && g.reached < m.date);
  const top1 = one ? [`A first, ${U.fmt(one.date)}`, one.title, 'edit', one.id] : win ? [`A good moment, ${U.fmt(win.date)}`, `“${win.win}”`, 'edit', win.id] : got ? ['You reached a goal', got.kind === 'num' ? goalName(got, goalMetrics().find(x => x.k === got.metric)) : got.title, 'goal', got.id]
    : mood?.v.dir > 0 ? ['Since you started', 'Your mood is up'] : ok === n && n >= 3 ? ['This month', 'Every shot on schedule'] : null;
  const best = !top1 ? '' : top1[2] ? `<button type="button" class="moment best ${top1[1].length > 90 ? 'long' : ''}" data-a="${top1[2]}" data-id="${top1[3]}"><em>${top1[0]}</em><b>${esc(top1[1])}</b></button>` : `<div class="moment best"><em>${top1[0]}</em><b>${top1[1]}</b></div>`;

  // The other good moments, in the order they happened.
  const good = [...L('first').filter(inM).map(r => [r, r.title]), ...L('checkin').filter(r => inM(r) && r.win).map(r => [r, `“${r.win}”`])].filter(([r]) => r.id !== top1?.[3]).sort((a, b) => a[0].date.localeCompare(b[0].date))
    .map(([r, w]) => item(esc(w), U.fmt(r.date, { wd: 1 }), { a: 'edit', data: `data-id="${r.id}"`, cls: 'chev' }));
  const moments = good.length ? `<section class="sec"><h2>${one || win ? 'More good moments' : 'Good moments'}</h2>${good.slice(0, 6).join('')}${good.length > 6 ? `<details><summary class="lnk">Show ${good.length - 6} more</summary>${good.slice(6).join('')}</details>` : ''}</section>` : '';

  const days = new Set(L('checkin').filter(inM).map(r => r.date)).size, hair = L('hair').filter(inM).length, light = L('light').filter(inM).length;
  const line = (h, sub, v) => `<div class="it"><span class="grow"><b>${h}</b>${sub ? `<small>${sub}</small>` : ''}</span><span class="val"><b>${v}</b></span></div>`;
  const routine = [
    shots.length && line('Shots', n ? (ok === n ? 'Every one on schedule' : `${ok} of ${n} on schedule`) : '', shots.length),
    ...pillMeds().filter(p => p.slots.length).map(p => [p, adherence(p, m.from, end)]).filter(q => q[1]).map(([p, a]) => line(esc(p.name), [a.due && `${a.got} of ${U.plural(a.due, 'dose')}`, a.off && offDays(a.off)].filter(Boolean).join(', '), a.due ? `${a.pct}%` : '')),
    hair && line('Hair removal', '', U.plural(hair, 'session')),
    light && line('Red light therapy', '', U.plural(light, 'session')),
    days && line('Check-ins', `Out of ${U.diff(m.from, m.date)} days`, days)
  ].filter(Boolean);

  const knows = L('person').filter(r => r.state === 'knows' && inM(r)).length;
  const life = [...L('paper').filter(r => r.state === 'done' && inM(r)).reverse().map(r => line(esc(r.title), `Done ${U.fmt(r.date)}`, '')), knows && line('People you told', '', knows)].filter(Boolean);

  // Goals that were on during the month: where a number stood at the end of it, and how often something was done.
  const gs = L('goal').filter(g => g.date < m.date && !g.paused && !(g.reached && g.reached < m.from)), gm = gs.length ? goalMetrics() : [];
  const goals = gs.reverse().map(g => {
    const met = g.reached && g.reached < m.date;
    if (g.kind === 'habit') { const n = times(g, m.from, end); return n && line(esc(g.title), 'This month', U.plural(n, 'time')); }
    if (g.kind === 'once') return met && line(esc(g.title), `Done ${U.fmt(g.reached)}`, '');
    const p = progress(g, gm, U.ms(late)); return p.cur != null && line(esc(goalName(g, p.x)), met ? `Reached ${U.fmt(g.reached)}` : `Started at ${esc(amount(p.x, p.base))}`, esc(amount(p.x, p.cur)));
  }).filter(Boolean);
  const letters = L('letter').filter(l => arrivals(l).some(a => a.n === m.k)).map(l => item('Your letter to yourself', `Written ${U.fmt(l.date, { year: 1 })}`, { a: 'letter', data: `data-id="${l.id}"`, cls: 'chev' }));
  // This month's voice recording next to the very first one.
  const vs = L('voice').filter(r => r.date <= late), vNow = vs.filter(r => r.date >= m.from).sort((a, b) => gap(a) - gap(b))[0], vThen = vs.at(-1);
  const voice = vNow && vThen.id !== vNow.id ? [item('Hear them side by side', `${U.fmt(vThen.date)} and ${U.fmt(vNow.date)}`, { a: 'voicego', data: `data-id="${vThen.id}" data-b="${vNow.id}"`, cls: 'chev' })] : [];
  const missing = fresh ? [
    !photos.some(p => gap(p) <= 7 && !HAIR.includes(p.pose)) && item('This month\'s photos', 'They\'ll show up here next to your first ones', { a: 'shoot', go: 'Take' }),
    S.set.regrow && !photos.some(p => gap(p) <= 7 && HAIR.includes(p.pose)) && item('This month\'s hairline and crown', 'To see next to your first ones', { a: 'hairshoot', go: 'Take' }),
    !wk.some(r => gap(r) <= 7) && item('This month\'s body check', 'Measurements and changes you notice', { a: 'weekly', go: 'Start' }),
    vs.length && !vs.some(r => gap(r) <= 7) && item('This month\'s voice recording', 'To play next to your first one', { a: 'voiceadd', go: 'Record' })
  ].filter(Boolean) : [];
  const group = (h, rows) => rows.length ? `<section class="sec"><h2>${h}</h2>${rows.join('')}</section>` : '';
  const parts = [photoSec, sec('Mind and mood', [mood, ...others].filter(Boolean), `Compares your first check-ins with your latest, up to ${U.fmt(end)}.${mind.some(q => !moved(q) && q !== mood) ? " Anything not listed hasn't clearly changed." : ''}`),
    sec('Body', nums.filter(q => q.x.g === 'Body')), sec('Shape', nums.filter(q => q.x.g === 'Shape')), sec('Labs', nums.filter(q => q.x.g === 'Labs')), sec('Dose', nums.filter(q => q.x.g === 'Dose')), changes, group('Your voice', voice), moments, group('Your goals', goals), group('Your routine', routine), group('Your life', life), group('From you', letters)].join('');

  return `${top(recapTitle(m.k), 'milestones')}
    <div class="wrap"><p class="mut" style="margin-top:4px">${U.fmt(m.from)} to ${U.fmt(end, { year: 1 })}, and how it compares with when you started.</p>
    ${all.length > 1 ? `<div class="scroll chips" style="margin-top:14px">${[...all].reverse().map(x => `<button type="button" class="chip ${x === m ? 'on' : ''}" aria-pressed="${x === m}" data-a="rk" data-f="${x.k}">Month ${x.k}</button>`).join('')}</div>` : ''}
    ${best}
    ${group('Add to this recap', missing)}
    ${parts || '<p class="empty">Nothing was logged this month.</p>'}
    ${latest ? `<p class="hint" style="margin-top:28px">Your next recap arrives on ${U.fmt(U.addMonths(S.set.startDate, m.k + 1), { wd: 1 })}.</p>` : ''}</div>`;
}
