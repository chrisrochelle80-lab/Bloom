// Trends: a short list for each side of things, and a page of its own for every measurement.
import * as U from './util.js';
import { lineChart, spark, cycleChart, rangeWord, rangeBar } from './charts.js';
import { S, L, labAt, labSay, labGroups, injMeds, pillMeds, doseOn, onSchedule, offSay, adherence, siteName, LEVELS, shown, lu, rated, after } from './core.js';
import { canAim, amount, progress, live } from './goals.js';
import { measuresAll, thenNow, fromStart, show, rolling, sentence, overFor } from './views.js';
const { $, $$, esc } = U;

const TABS = { mind: 'Mind', body: 'Body', shape: 'Shape', labs: 'Labs', doses: 'Doses' };
export const tabOf = k => /^s:/.test(k) ? 'mind' : /^[mr]:/.test(k) ? 'shape' : /^l:/.test(k) ? 'labs' : /^d:/.test(k) ? 'doses' : 'body';
const TIMES = [[0, 'All time'], [30, 'Last 30 days'], [90, 'Last 90 days'], [365, 'Last year']];
const ui = () => S.ui.tr ||= { range: 0, sel: '' };
const at = d => U.ms(U.add(U.today(), d)), day = m => { const d = U.ymd(new Date(m)); return d === U.today() ? 'today' : U.fmt(d); };
// Nothing to choose between until there's more than a month to look back on.
const spanOf = first => { const long = first < at(-30), range = long ? ui().range : 0; return { long, range, x0: range ? Math.max(first, at(1 - range)) : first, x1: at(0) }; };
// A stepped dose line carries on from before the range and up to today.
const cut = (m, x0, x1) => { const l = m.pts.filter(q => q[0] >= x0); if (!m.step) return l; const b = m.pts.filter(q => q[0] < x0).at(-1), out = b ? [[x0, b[1]], ...l] : l; return out.length ? [...out, [x1, out.at(-1)[1]]] : out; };
// A number and its unit never end up on different lines.
const kept = t => esc(t).replace(/\d[\d.\/]* (?:lb|kg|in|cm|bpm|hours|Hz|mg|[pnu]g\/[md]L|mmol\/L|U\/L)(?![\w\/])/g, '<span class="nowrap">$&</span>');
const lower = l => /^[A-Z]{2,}/.test(l) ? l : l.replace(/^./, c => c.toLowerCase());
const unitOf = x => x.k === 'reso' ? 'of 100' : x.unit || '';

// ---------- the list ----------
// How far along each kind is until there's enough for a first real comparison.
function starting(tab, all) {
  const most = p => Math.max(0, ...all.filter(m => m.k.startsWith(p)).map(m => m.pts.filter(q => q[0] >= fromStart(m)).length)), t = U.today(), s = S.set;
  const [n, of, kind, why, a, go] = {
    mind: [most('s:'), 14, 'check-ins', 'After 14 check-ins, Bloom can tell a real change from an off day.', 'checkin', !L('checkin').some(r => r.date === t) && 'Check in for today'],
    shape: [most('m:'), 4, 'body checks', 'After 4 body checks, Bloom can see past a slipping tape.', 'weekly', !L('weekly').some(r => r.date > U.add(t, -6)) && 'Do a body check'],
    labs: [L('lab').filter(r => r.date <= t).length, 2, 'results', 'With 2 results, you can see what changed between them.', 'labadd', 'Add results']
  }[tab] || [];
  if (!of || n >= of) return null;
  return { why, html: `<section class="start"><div class="pips" aria-hidden="true">${Array.from({ length: of }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</div><div class="gh"><span>${n} of ${of} ${kind}</span>${go ? `<button type="button" class="lnk" data-a="${a}">${go}</button>` : ''}</div></section>` };
}
// Under each name: what it did, or how far off that is.
function did(x, v, n, early) {
  if (v?.dir) return [`${v.dir > 0 ? 'Up' : 'Down'} from ${v.text(0)}`, 1];
  if (v && !x.err) return [v.text(0) === v.text(1) ? 'Same as before' : `${v.text(0)} before`];
  if (v?.dir === 0) return ['No clear change'];
  if (!x.need) return [`${x.step ? 'Since' : 'Tested'} ${day(x.pts.at(-1)[0])}`];
  return [early ? '' : `${n} of ${x.need} ${x.of}`];
}
function headline(rows, early, range) {
  const moved = rows.filter(r => r.v?.dir), over = overFor(range, ...moved.map(r => r.x)), [a] = moved, l = moved.map(r => lower(r.x.l)), n = l.length > 4 ? 3 : l.length - 1;
  if (a && rows.length < 2) return [`${a.x.noun} is ${a.v.dir > 0 ? 'up' : 'down'}`, `From ${a.v.text(0)} to ${a.v.text(1)}${a.x.unit ? ` ${a.x.unit}` : ''}, ${over}.`];
  if (l.length > 1) return [`${l.length} of ${rows.length} have changed`, `${[l.slice(0, n).join(', '), l.length > 4 ? `${l.length - 3} more` : l.at(-1)].join(' and ')}, ${over}.`.replace(/^./, c => c.toUpperCase())];
  if (a) return [`1 of ${rows.length} has changed`, `${a.x.noun} is ${a.v.dir > 0 ? 'up' : 'down'}, from ${a.v.text(0)} to ${a.v.text(1)}${a.x.unit ? ` ${a.x.unit}` : ''}, ${over}.`];
  if (rows.some(r => r.v && r.v.dir != null)) return ['Holding steady', `Nothing here has clearly changed ${over}.`];
  return ['Your trends start here', early?.why || (rows.length ? 'Each entry fills in a little more.' : 'Weight, heart rate, sleep and your voice show here.')];
}
export function vTrends() {
  const s = S.set, t = U.today(), tr = ui(), all = measuresAll(), has = k => ({ mind: s.scales.length, shape: s.measures.length, labs: s.labs.length, doses: s.meds.length })[k] ?? 1;
  const tabs = Object.keys(TABS).filter(k => has(k) || all.some(m => tabOf(m.k) === k)), tab = tabs.includes(tr.tab) ? tr.tab : tabs[0], mine = all.filter(m => tabOf(m.k) === tab).sort((a, b) => !!b.ratio - !!a.ratio);
  const wk = rated(), firsts = [...mine.map(m => m.pts[0][0]), ...(tab === 'doses' ? [L('injection').at(-1)] : tab === 'body' ? [wk.at(-1), L('checkin').at(-1)] : []).filter(Boolean).map(r => U.ms(r.date)), at(0)];
  const { long, range, x0, x1 } = spanOf(Math.min(...firsts)), base = x => range ? x0 : fromStart(x), inR = r => U.ms(r.date) >= x0 && r.date <= t, early = starting(tab, all);
  const rows = mine.map(x => ({ x, v: thenNow(x, base(x)), n: x.pts.filter(q => q[0] >= x0).length, since: x.pts.filter(q => q[0] >= base(x)).length })).filter(r => r.n || r.x.step);
  const row = ({ x, v, n, since }) => {
    const l = x.pts.at(-1), low = x.two?.find(q => q[0] === l[0])?.[1], line = n > (x.smooth ? 4 : 1) || (x.step && x.pts.length > 1), [said, yes] = did(x, v, since, early), at = x.lab && labAt(x.lab, l[1]), words = at ? `${said}, ${labSay(at)}` : said, u = unitOf(x);
    return `<button class="tm ${line ? '' : 'solo'}" type="button" data-a="trend" data-f="${esc(x.k)}"><span><b>${esc(x.l)}</b>${words ? `<small class="${yes ? 'yes' : ''}">${words}</small>` : ''}</span>${line ? `<span class="sp" data-k="${esc(x.k)}"></span>` : ''}<span class="n">${v ? v.text(1) : show(x, l[1]) + (low ? `/${low}` : '')}${u ? `<small>${esc(u)}</small>` : ''}</span></button>`;
  };
  const list = (h, l, hint = '') => l.length ? `<section class="sec">${h ? `<h2>${h}</h2>` : ''}${l.map(row).join('')}${hint ? `<p class="hint">${hint}</p>` : ''}</section>` : '';
  const bar = (l, pct, v) => `<div><span>${esc(l)}</span><span class="tr"><i style="width:${pct}%"></i></span><span>${v}</span></div>`;
  let head = headline(rows, early, range), body = '';
  if (tab === 'mind') {
    const beat = rows.map(r => [r.x, between(r.x, x0)]).find(q => q[1]?.clear);
    body = list('', rows, 'Out of 5, averaged over your latest check-ins.') + (beat ? `<section class="sec"><h2>Between shots</h2><p>${esc(beat[1].text)}</p><button type="button" class="lnk" data-a="trend" data-f="${esc(beat[0].k)}">See it day by day</button></section>` : '');
  }
  if (tab === 'labs' && rows.length) body = labGroups(rows, r => ({ d: r.x.lab, v: r.x.pts.at(-1)[1] }), row, '');
  if (tab === 'shape') body = list('Ratios', rows.filter(r => r.x.ratio), 'One measurement divided by the other. A lower number next to your hips, or a higher bust to waist, means more curve.') + list('Measurements', rows.filter(r => !r.x.ratio), rows.some(r => r.v) ? 'Numbers are averages of your latest body checks.' : '');
  if (tab === 'body') {
    const wks = wk.filter(inR).reverse().slice(-12), areas = s.areas.filter(a => wks.some(w => w.areas?.[a.k]?.lvl > 0)), cr = L('checkin').filter(inR), sc = {};
    for (const c of cr) for (const y of c.symptoms || []) sc[y] = (sc[y] || 0) + 1;
    const sym = Object.entries(sc).sort((a, b) => b[1] - a[1]).slice(0, 8);
    body = list('', rows, rows.some(r => r.v) ? 'Numbers are averages of your latest readings.' : '')
      + (areas.length ? `<section class="sec"><h2>Changes you've noticed</h2><div class="heat" style="grid-template-columns:minmax(6.5em,9.5em) repeat(${wks.length},minmax(0,1fr))">
    ${areas.map(a => `<div class="l">${esc(a.l)}</div>${wks.map(w => { const v = w.areas?.[a.k]?.lvl; return `<div class="c" role="img" aria-label="${U.fmt(w.date)}: ${v != null ? LEVELS[v] : 'not noted'}">${v ? `<i style="opacity:${[0, .35, .65, 1][v]}"></i>` : ''}</div>`; }).join('')}`).join('')}</div>
    <p class="key"><span><i style="opacity:.35"></i>Slight</span><span><i style="opacity:.65"></i>Noticeable</span><span><i></i>Big</span></p><p class="hint">Each column is one weekly body check${wks.length > 1 ? `, ${U.fmt(wks[0].date)} to ${U.fmt(wks.at(-1).date)}` : ''}.</p>${shown('changes') ? '<a class="lnk out" href="#changes">See what usually changes when</a>' : ''}</section>` : '')
      + (sym.length ? `<section class="sec"><h2>Symptoms</h2><p class="hint" style="margin:0 0 8px">Days noted, out of ${U.plural(cr.length, 'check-in')}.</p><div class="bars">${sym.map(([k, v]) => bar(k, v / cr.length * 100, v)).join('')}</div></section>` : '');
  }
  if (tab === 'doses') {
    const ir = L('injection').filter(inR), sch = onSchedule([...ir].reverse()), { ok, n } = sch, si = {}; for (const r of ir) if (r.site) si[r.site] = (si[r.site] || 0) + 1;
    const sites = Object.entries(si).sort((a, b) => b[1] - a[1]), adh = pillMeds().filter(m => m.slots.length).map(m => [m, adherence(m, U.add(t, -29), t)]).filter(q => q[1]?.due), away = Math.max(0, ...adh.map(q => q[1].off));
    head = ir.length ? [`${U.plural(ir.length, 'shot')} logged`, n ? `${ok === n ? 'Every one' : `${ok} of ${n}`} on schedule${ok === n ? '' : `, ${offSay(sch)},`} ${overFor(range)}.` : 'Each one you log adds to this.'] : ['Your doses', 'Shots and pills show here once you log them.'];
    body = list('', rows)
      + (sites.length ? `<section class="sec"><h2>Where your shots went</h2><div class="bars">${sites.map(([k, v]) => bar(siteName(k).replace(/^./, c => c.toUpperCase()), v / sites[0][1] * 100, v)).join('')}</div></section>` : '')
      + (adh.length ? `<section class="sec"><h2>Pills taken</h2><p class="hint" style="margin:0 0 8px">Last 30 days, or since you started each one.${away ? ` ${U.plural(away, 'day')} with nothing logged ${away === 1 ? 'is' : 'are'} left out.` : ''}</p><div class="bars">${adh.map(([m, a]) => bar(m.name, a.pct, a.pct + '%')).join('')}</div><button class="lnk" data-a="day">Tick pills for an earlier day</button></section>` : '');
  }
  after(() => $$('.tm .sp').forEach(e => { const m = all.find(q => q.k === e.dataset.k), l = cut(m, x0, x1); spark(e, m.smooth ? rolling(l) : l, { x0, x1, step: m.step, span: m.span, ...(m.scale ? { min: 1, max: 5 } : {}) }); }));
  return `<header class="say"><div class="wrap"><h1>${esc(head[0])}</h1><p>${kept(head[1])}</p></div></header>
    <nav class="tgrp" aria-label="Kinds of trends"><div class="wrap">${tabs.map(k => `<button type="button" class="${k === tab ? 'on' : ''}" aria-pressed="${k === tab}" data-a="tgrp" data-f="${k}">${TABS[k]}</button>`).join('')}</div></nav>
    <div class="wrap tlist">${early ? early.html : ''}${long ? `<label class="rng"><span aria-hidden="true">${TIMES.find(q => q[0] === range)[1]}</span><select data-range aria-label="Time shown">${TIMES.map(([v, l]) => `<option value="${v}" ${v === range ? 'selected' : ''}>${l}</option>`).join('')}</select></label>` : ''}${body}</div>`;
}

// ---------- one measurement ----------
// How something runs between shots: the average for each day since the last one. Only with four shots and
// at least three readings for every day, and it only says there's a pattern when the gap is bigger than the
// usual ups and downs would give by chance (roughly a 5% Tukey test across the days).
function between(x, x0) {
  const m = injMeds(), every = m.length === 1 && doseOn(m[0]).interval;
  if (!every || every < 4 || every > 14 || x.ends || x.two) return null;
  const shots = L('injection').filter(r => r.medId === m[0].id).map(r => U.ms(r.date)).reverse(), days = Array.from({ length: every }, () => []), seen = new Set(); let i = -1;
  for (const [t, v] of x.pts) { while (shots[i + 1] <= t) i++; if (t < x0 || i < 0) continue; const d = Math.round((t - shots[i]) / 864e5); if (d < every) { days[d].push(v); seen.add(i); } }
  if (seen.size < 4 || days.some(l => l.length < 3)) return null;
  const av = days.map(U.avg), hi = av.indexOf(Math.max(...av)), lo = av.indexOf(Math.min(...av));
  const inside = Math.sqrt(U.avg(days.flatMap((l, d) => l.map(v => (v - av[d]) ** 2))) * days.flat().length / (days.flat().length - every));
  const clear = av[hi] - av[lo] > Math.max(x.near, (3 + .7 * Math.log(every)) * inside / Math.sqrt(Math.min(days[hi].length, days[lo].length)));
  const say = d => d === 0 ? 'on shot day' : `${U.plural(d, 'day')} after a shot`;
  return { av, hi, lo, n: seen.size, clear, text: clear ? `${x.noun} is usually highest ${say(hi)} (${show(x, av[hi])}) and lowest ${say(lo)} (${show(x, av[lo])}).` : `No clear pattern so far. ${x.noun} changes more from day to day than it does with the time since a shot.` };
}
// Waist to hips is the one shape ratio with averages worth showing: 0.88 for women and 0.96 for men, each give or take
// 0.08, in a US survey of 16,000 adults. A step is about what a first year does. It stops off at 0.96, then at 0.88.
const CURVE = { from: .96, to: .88, ends: [1.12, .72], near: .02, each: ['Over 0.96', '0.88 to 0.96', 'Under 0.88'] };
const nextStep = v => v < .895 ? null : U.r2(Math.max(v > .975 ? .96 : .88, v - .04));
function curve(x, tn, goal) {
  const told = tn && tn.dir != null, last = x.pts.at(-1)[1], now = U.r2(told ? tn.b : last), aim = goal ? goal.target : nextStep(now), { held, solved, at, solve } = x.ratio, inch = n => `${U.r1(n)} ${lu()}`;
  return `<section class="sec"><h2>Where that falls</h2><p>${now.toFixed(2)} is in the ${rangeWord(CURVE, now)}.${x.pts.length === 1 ? " That's your starting point." : ''}</p>${rangeBar(CURVE, now, { was: told ? U.r2(tn.a) : null, aim, aimed: goal ? 'Goal' : 'Next step' })}
    ${goal ? '' : `<p style="margin-top:14px">${aim ? `A good next step is <b>${aim.toFixed(2)}</b>. With ${held} at ${inch(at)}, that's ${solved} of ${inch(solve(aim))}, or a little more if your hips grow.` : "There's no need to aim lower than this."}</p>`}
    ${!goal && shown('goals') ? `<button type="button" class="lnk" data-a="goalfor" data-f="${x.k}" ${aim ? `data-v="${aim}"` : ''}>Set a goal for waist to hips</button>` : ''}
    <details><summary class="lnk">What this number means</summary><p>It's your waist divided by your hips, so lower means more curve. In a large US survey, women averaged 0.88 and men 0.96. About half of women are under 0.88, half of men are over 0.96, and a third of each are in between.</p>
      <p style="margin-top:8px">In one study of estrogen-based care, it went down by about 0.03 in the first year, mostly because hips grew.</p>
      <p style="margin-top:8px">There's no ideal number. You may see 0.7 called one, but very few women are near it.</p>
      <a class="lnk out" href="https://pmc.ncbi.nlm.nih.gov/articles/PMC5825095/table/pone.0193368.t001" target="_blank" rel="noopener noreferrer">See the survey</a></details></section>`;
}
const MANY = 260; // more single readings than this only blur the line
// With one entry there's no line to draw yet, so the number itself is the news.
function onlyOne(x) {
  const [d, v] = x.pts[0], n = `${x.scale ? U.r1(v) : show(x, v)}${x.two?.length ? `/${x.two[0][1]}` : ''}${x.unit ? ` ${x.unit}` : ''}`, on = day(d) === 'today' ? 'today' : `on ${day(d)}`;
  if (x.step) return [`${x.noun} is ${n}`, `Since ${day(d)}.`];
  if (x.lab) { const { lo, hi } = x.lab, where = lo == null && hi == null ? '' : lo != null && v < lo ? `, below your target of ${lo} to ${hi ?? '…'}` : hi != null && v > hi ? `, above your target of ${lo ?? 0} to ${hi}` : ', inside your target'; return [`${x.noun} is ${n}`, `Tested ${on}${where}. A second result shows what changed.`]; }
  return [`${x.noun} starts at ${n}`, `From your ${x.of.replace(/s$/, '')} ${on}. The next one starts a line here.`];
}
export function vTrend() {
  const s = S.set, tr = ui(), all = measuresAll(), x = all.find(m => m.k === tr.sel) || all.find(m => m.k === 's:mood') || all[0]; if (!x) return vTrends();
  const { long, range, x0, x1 } = spanOf(x.pts[0][0]), one = x.pts.length < 2, flat = one && x.lab?.lo == null && x.lab?.hi == null, tn = thenNow(x, range ? x0 : fromStart(x)), raw = cut(x, x0, x1), num = v => show(x, v);
  const goal = L('goal').find(g => g.kind === 'num' && live(g) && g.metric === x.k), gp = goal && progress(goal), aim = goal && amount(x, goal.target), [h, p0] = one ? onlyOne(x) : sentence(x, tn, range, raw.length), old = tn && !range && tn.ta > x.pts[0][0];
  const p = p0 + (goal && gp.cur != null ? gp.there ? ` That's your goal of ${aim}.` : ` Your goal is ${aim}.` : ''), aims = !goal && canAim(x) && shown('goals') && x.k !== 'r:waist-hips';
  const shots = L('injection').filter(r => r.date <= U.today()).reverse().map(r => U.ms(r.date)), bt = between(x, x0), last = raw.at(-1), said = tn && x.err && last && num(last[1]) !== tn.text(1) && !x.two;
  const more = x.lab && shown('labs') ? ['labs', 'See all your lab results'] : /^(pitch|reso)$/.test(x.k) && shown('voice') ? ['voice', 'See your voice recordings'] : null;
  after(() => {
    if (bt) cycleChart($('#cyc'), { av: bt.av, hi: bt.clear ? bt.hi : -1, lo: bt.clear ? bt.lo : -1, span: x.scale ? 2 : x.near * 6, max: x.scale && 5, min: x.scale && 1, fmt: v => show(x, v), label: bt.av.map((v, d) => `${d ? U.plural(d, 'day') + ' after' : 'Shot day'} ${show(x, v)}`).join(', ') });
    const el = $('#main'), two = x.two?.filter(q => q[0] >= x0);
    if (el) lineChart(el, {
      series: two?.length ? [{ pts: raw, name: 'top number' }, { pts: two, name: 'bottom number', dash: true }] : [x.smooth ? { pts: rolling(raw), raw, faint: raw.length > MANY } : { pts: raw }],
      x0, x1, h: 264, shots, start: U.ms(s.startDate), step: x.step, unit: x.unit, span: x.span, fmt: num, whole: x.round, label: `${h}. ${p}`, empty: 'Nothing in this range.',
      ...(x.scale ? { min: .8, max: 5.1, ticks: [[1, x.scale.lo || '1'], [2, ''], [3, ''], [4, ''], [5, x.scale.hi || '5']], fmt: v => Number.isInteger(v) ? String(v) : v.toFixed(1) } : {}), ...(x.lab ? { band: [x.lab.lo, x.lab.hi] } : {}), ...(goal ? { goal: goal.target } : {})
    });
    const tb = $('#nums'); if (tb) tb.ontoggle = () => { if (tb.open) $('tbody', tb).innerHTML = [...raw].reverse().slice(0, 120).map(q => `<tr><td>${U.fmt(U.ymd(new Date(q[0])), { wd: 1 })}</td><td class="n">${num(q[1])}${x.two ? '/' + (two.find(z => z[0] === q[0])?.[1] ?? '–') : ''} ${esc(x.unit || '')}</td></tr>`).join(''); };
  });
  return `<header class="say one"><div class="wrap"><a class="back" href="#${tr.from || 'trends'}">‹ ${tr.from ? 'Back' : 'Trends'}</a><h1>${esc(h)}</h1><p>${kept(p)}</p></div></header><div class="wrap">
    ${flat ? '' : '<div class="chart" id="main" style="min-height:264px"></div>'}
    ${long ? `<div class="seg" style="margin-top:14px">${[[30, '30 days'], [90, '90 days'], [365, 'Year'], [0, 'All']].map(([v, l]) => `<button type="button" class="${range === v ? 'on' : ''}" aria-pressed="${range === v}" data-a="range" data-f="${v}">${l}</button>`).join('')}</div>` : ''}
    ${one ? '' : `<p class="hint" style="margin-top:12px">${[said && `Your latest is ${x.scale ? U.r1(last[1]) : num(last[1])}${x.unit ? ` ${x.unit}` : ''}, ${day(last[0]) === 'today' ? 'today' : `on ${day(last[0])}`}.`, x.smooth && (raw.length > MANY ? 'The line is a 7-day average.' : `The line is a 7-day average, and dots are single ${x.of}.`), shots.some(q => q >= x0) && 'Pink petals are shots.', old && "Earlier readings are on the chart, but aren't compared.", 'Drag to read a day.'].filter(Boolean).join(' ')}</p>`}
    ${goal ? `<button type="button" class="lnk" data-a="goal" data-id="${goal.id}">See your goal</button>` : aims ? `<button type="button" class="lnk" data-a="goalfor" data-f="${esc(x.k)}">Set a goal for ${esc(lower(x.l))}</button>` : ''}
    ${more ? `<a class="lnk out" href="#${more[0]}">${more[1]}</a>` : ''}
    ${one ? '' : `<details id="nums"><summary class="lnk">Show ${esc(lower(x.l))} as a table</summary><table class="cmpt"><tbody></tbody></table></details>`}
    ${x.k === 'r:waist-hips' ? curve(x, tn, goal) : ''}
    ${bt ? `<section class="sec"><h2>Between shots</h2><p class="sm">${esc(bt.text)}</p><div class="chart" id="cyc"></div><p class="hint">Averages across ${bt.n} shots. Pink is shot day, and the numbers are days after it.${bt.clear ? ' Worth telling your provider about if it keeps showing up.' : ''}</p></section>` : ''}
  </div>`;
}
