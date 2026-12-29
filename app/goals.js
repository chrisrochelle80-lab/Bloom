// Goals come in three kinds: a number to reach (num), something to do each week (habit), and something
// to do once (once). Numbers are read from what's logged anyway, and habits count what was done, never
// what was missed.
import * as U from './util.js';
import { hooks, S, L, F, ICON, shown, item, top, lu, find, commit, put, sheet, toast, rerender, closeSheet } from './core.js';
import { measuresAll, show, thenNow, fromStart } from './views.js';
import { deleter, firstForm } from './forms.js';
const { $, $$, esc } = U;

const KINDS = { num: 'A number to reach', habit: 'Something to do each week', once: 'Something to do once' };
// Starting points, by area: [kind, what to follow or do, how many times a week or the number to suggest].
const IDEAS = [
  ['Body', [['num', 'm:belly'], ['habit', 'Move for 30 minutes', 5], ['habit', 'Strength training', 2]], 'Health guidelines suggest about 150 minutes of movement and two strength sessions a week.'],
  ['Shape', [['num', 'r:waist-hips'], ['num', 'r:belly-hips'], ['habit', 'Hip and glute strength', 2], ['num', 'weight']], 'Proportions say more about shape than weight does. They change over years, and fuller hips count as much as a smaller waist.'],
  ['Mind and mood', [['num', 's:mood'], ['num', 's:body'], ['habit', 'Ten quiet minutes', 4], ['habit', 'See or call someone I trust', 1]]],
  ['Sleep', [['num', 'sleep', 7], ['habit', 'Phone away before bed', 5]], 'Most adults do best with seven hours or more.'],
  ['Voice, skin and style', [['habit', 'Voice practice, ten minutes', 4], ['habit', 'Moisturizer and sunscreen', 7], ['once', 'Find an outfit that feels like me']]],
  ['Life', [['once', 'Tell someone I trust'], ['once', "Book something I've been putting off"], ['once', 'Plan a small celebration for month one']]]
];

// ---------- working out where a goal stands ----------
export const live = g => !g.reached && !g.paused;
export const canAim = x => !!x.scale || x.g === 'Shape' || (x.g === 'Body' && x.k !== 'bp');
export const goalMetrics = () => { const l = measuresAll(true).filter(canAim); return [...l.filter(x => !x.scale), ...l.filter(x => x.scale)]; };
// Proportions need two decimals, everything else one.
const near = (x, v) => x.ratio ? U.r2(v) : U.r1(v);
export const amount = (x, v) => `${x.scale ? U.r1(v) : show(x, v)}${x.unit ? ' ' + x.unit : ''}`;
// Everyday readings use the same average of the latest few as Trends, so both pages always show the same number, and
// the latest three have to agree before a goal counts as reached. Tape measurements use the latest one. A tape slips
// easily, so there it takes two body checks in a row. close means the number is there but that second look isn't yet.
export function progress(g, list = goalMetrics(), to = Infinity) {
  const x = list.find(q => q.k === g.metric), pts = x?.pts.filter(p => p[0] <= to) || [], n = pts.length; if (!n) return { x };
  const tn = !x.ends && thenNow(x, fromStart(x), to), av = l => near(x, U.avg(l.map(p => p[1]))), cur = tn ? near(x, tn.b) : av(pts.slice(-1)), base = g.base ?? (tn ? near(x, tn.a) : av(pts.slice(0, 1))), aim = near(x, g.target);
  const last = pts.at(-1)[0], met = v => g.dir < 0 ? v <= aim : v >= aim, got = last >= U.ms(g.date) && met(cur), before = x.ends && pts.filter(p => p[0] < last).at(-1);
  const there = got && (x.ends ? !!before && met(near(x, before[1])) : n >= 3 && met(av(pts.slice(-3)))), left = Math.abs(aim - cur);
  return { x, cur, base, left, there, close: got && !there, pct: base === aim ? 0 : Math.max(0, Math.min(1, (cur - base) / (aim - base))) };
}
export const goalName = (g, x) => g.kind !== 'num' ? g.title : `${x?.l || g.title} ${g.dir < 0 ? 'down' : 'up'} to ${x ? (x.k === 'sleep' ? U.r1(g.target) : amount(x, g.target)) : U.r1(g.target)}`;
function standing(g, p) {
  if (!p.x) return 'No longer in what you track';
  if (p.cur == null) return p.x.scale ? 'Starts with your first check-in' : p.x.ratio ? 'Starts once both are in one body check' : p.x.ends ? 'Starts with your first measurement' : 'Starts with your first reading';
  if (p.there) return `You're there, at ${amount(p.x, p.cur)}`;
  if (p.close) return `${amount(p.x, p.cur)} ${p.x.ends ? `now. One more ${p.x.of.replace(/s$/, '')}` : 'so far. A few more'} like it and you're there`;
  return `${amount(p.x, p.cur)} ${p.x.ends ? 'now' : 'lately'}, ${amount(p.x, p.left)} to go`;
}
export const monday = d => U.add(d, -((U.pd(d).getDay() + 6) % 7));
export const times = (g, from, to) => (g.ticks || []).filter(d => d >= from && d <= to).length;
const thisWeek = g => `${times(g, monday(U.today()), U.add(monday(U.today()), 6))} of ${g.per} this week`;
const often = n => n === 7 ? 'Every day' : n === 1 ? 'Once a week' : n === 2 ? 'Twice a week' : `${n} times a week`;
const planned = g => g.by ? `Planned for ${U.fmt(g.by)}` : '';
const bar = p => p.cur == null ? '' : `<span class="pb"><i style="width:${Math.round(p.pct * 100)}%"></i></span>`;

// ---------- on Today ----------
// Habits until this week's count is met, and plans whose day is near.
export function goalRows(tick) {
  if (!shown('goals')) return [];
  const t = U.today();
  return L('goal').filter(g => !g.paused).reverse().map(g => {
    if (g.kind === 'habit') {
      const on = !!g.ticks?.includes(t); if (!on && times(g, monday(t), t) >= g.per) return '';
      return item(esc(g.title), thisWeek(g), { a: 'gtick', data: `data-id="${g.id}"`, tick: on, cls: on && tick === g.id ? 'just' : '' });
    }
    if (g.kind !== 'once' || !(g.reached ? g.reached === t : g.by && U.diff(t, g.by) <= 14)) return '';
    return item(esc(g.title), g.reached ? 'Done today' : planned(g), { a: 'gdone', data: `data-id="${g.id}"`, tick: !!g.reached, cls: g.reached && tick === g.id ? 'just' : '' });
  }).filter(Boolean);
}
// The same habits on a day that has passed, from the week each one was added.
export function habitRows(d, tick) {
  if (!shown('goals')) return [];
  return L('goal').filter(g => g.kind === 'habit' && (g.ticks?.includes(d) || (!g.paused && monday(g.date) <= d))).reverse().map(g => { const on = !!g.ticks?.includes(d), wk = monday(d); return item(esc(g.title), `${times(g, wk, U.add(wk, 6))} of ${g.per} that week`, { a: 'gtick', data: `data-id="${g.id}" data-d="${d}"`, tick: on, cls: on && tick === g.id ? 'just' : '' }); });
}
export function goalsMet() {
  const gs = L('goal').filter(g => g.kind === 'num' && live(g)); if (!gs.length || !shown('goals')) return [];
  const list = goalMetrics();
  return gs.map(g => [g, progress(g, list)]).filter(q => q[1].there).map(([g, p]) => item('You reached a goal', esc(goalName(g, p.x)), { a: 'goal', data: `data-id="${g.id}"`, go: 'Open' }));
}
export async function tickHabit(id, d = U.today()) {
  await commit(() => { const g = find(id), l = g.ticks || []; return { put: [{ ...g, ticks: l.includes(d) ? l.filter(x => x !== d) : [...l, d].sort() }] }; });
  rerender();
}
export async function finish(id) {
  const [g] = await commit(() => { const o = find(id); return { put: [{ ...o, reached: o.reached ? '' : U.today() }] }; });
  rerender();
  if (g.reached) toast('Done. Nice work', 'Keep as a first', () => firstForm(null, { title: g.title }), 9000);
}

// ---------- the page ----------
export function vGoals() {
  const all = L('goal'), on = all.filter(live).reverse(), list = goalMetrics(), at = g => g.kind === 'num' ? progress(g, list) : {};
  const open = g => `data-a="goal" data-id="${g.id}"`, t = U.today(), sec = (h, rows, hint = '') => rows.length ? `<section class="sec"><h2>${h}</h2>${rows.join('')}${hint ? `<p class="hint">${hint}</p>` : ''}</section>` : '';
  const row = (g, sub, a, pressed) => `<div class="it"><button type="button" class="plain grow" ${open(g)}><b>${esc(g.title)}</b><small>${sub}</small></button><button type="button" class="ckb ${pressed ? 'done' : ''}" data-a="${a}" data-id="${g.id}" aria-pressed="${pressed}" aria-label="${a === 'gtick' ? 'Did it today' : 'Done'}: ${esc(g.title)}"><span class="ck">${ICON.tick}</span></button></div>`;
  const nums = on.filter(g => g.kind === 'num').map(g => { const p = at(g); return `<button type="button" class="it chev" ${open(g)}><span class="grow"><b>${esc(goalName(g, p.x))}</b><small>${esc([standing(g, p), planned(g)].filter(Boolean).join('. '))}</small>${bar(p)}</span></button>`; });
  const line = (g, sub) => item(esc(goalName(g, at(g).x)), sub, { a: 'goal', data: `data-id="${g.id}"`, cls: 'chev' });
  const used = g => all.some(x => live(x) && (x.metric || x.title) === g);
  const ideas = IDEAS.map(([h, l, hint], i) => {
    const rows = l.map(([k, w, n], j) => { const x = k === 'num' && list.find(q => q.k === w); return used(w) || (k === 'num' && !x) ? '' : item(esc(x ? x.l : w), k === 'num' ? KINDS.num : k === 'habit' ? often(n) : KINDS.once, { a: 'gidea', data: `data-i="${i}" data-j="${j}"`, go: 'Add' }); }).filter(Boolean);
    return rows.length ? `<h3>${h}</h3>${rows.join('')}${hint ? `<p class="hint">${hint}</p>` : ''}` : '';
  }).join('') + `<h3>Labs</h3>${item('Lab targets', 'Set these with your provider', { href: '#labs', cls: 'chev' })}`;
  return `${top('Goals', 'more', '<button class="btn sm" data-a="goalnew">Add a goal</button>')}<div class="wrap">
    ${on.length ? '' : `<p class="mut" style="margin-top:4px">A goal can be a number to reach, something to do each week, or something to do once. One to three at a time is easiest to keep up.</p>`}
    ${sec('Numbers', nums)}
    ${sec('Each week', on.filter(g => g.kind === 'habit').map(g => row(g, thisWeek(g), 'gtick', !!g.ticks?.includes(t))), 'Tick it on any day you do it. The count starts again on Mondays.')}
    ${sec('Once', on.filter(g => g.kind === 'once').map(g => row(g, planned(g) || 'Whenever you\'re ready', 'gdone', false)))}
    ${sec('Paused', all.filter(g => g.paused && !g.reached).map(g => line(g, 'Paused')))}
    ${sec('Reached', all.filter(g => g.reached).sort((a, b) => b.reached.localeCompare(a.reached)).map(g => line(g, `${g.kind === 'once' ? 'Done' : 'Reached'} ${U.fmt(g.reached)}`)))}
    ${on.length ? `<details class="sec ideas"><summary class="lnk">Show ideas</summary>${ideas}</details>` : `<section class="sec ideas"><h2>Ideas to start from</h2>${ideas}</section>`}</div>`;
}
export const goalIdea = (i, j) => { const [kind, w, n] = IDEAS[i][1][j]; goalForm(null, kind, kind === 'num' ? { metric: w, target: n } : { title: w, per: n }); };
export function goalNew() {
  sheet('Add a goal', `<div>${[['num', 'Belly, mood, sleep and more, from what you log'], ['habit', 'Movement, voice practice, time with people'], ['once', 'Something you want to do, big or small']].map(([k, s]) => item(KINDS[k], s, { data: `data-g="${k}"`, cls: 'chev' })).join('')}</div>`, null, {
    init: f => f.addEventListener('click', e => { const b = e.target.closest('[data-g]'); if (b) { closeSheet(); goalForm(null, b.dataset.g); } })
  });
}

// ---------- adding and changing ----------
export function goalForm(rec, kind, pre = {}) {
  const isNew = !rec, t = U.today(), list = goalMetrics();
  rec = rec || { type: 'goal', kind: KINDS[kind] ? kind : 'once', date: t, title: '', note: '', ...pre };
  kind = rec.kind;
  const pick = f => list.find(x => x.k === (isNew ? f.metric.value : rec.metric)), note = F.area('note', 'Why it matters to you (optional)', rec.note, 'placeholder="Bloom shows you this when you get there"');
  const by = F.date('by', 'By when (optional)', rec.by, `min="${rec.by && rec.by < t ? rec.by : t}"`);
  if (kind === 'num' && !isNew && !pick()) return goalView(rec);
  const first = list.find(x => x.k === rec.metric) || list.find(x => x.k === 'm:belly') || list[0];
  const body = {
    num: () => `${isNew ? F.sel('metric', 'What to follow', list.map(x => [x.k, x.l]), first.k) : `<p><b>${esc(first.l)}</b></p>`}
      <p class="hint" id="gnow"></p>
      <fieldset id="gdir" hidden><legend>Which way</legend><div class="chips">${F.chip('dir', '-1', rec.dir < 0, 'radio', 'Down to')}${F.chip('dir', '1', rec.dir > 0, 'radio', 'Up to')}</div></fieldset>
      ${F.num('target', '<bdi id="gname">Your goal</bdi><small id="gunit"></small>', rec.target, 'required')}${by}<p class="hint" id="gtip" role="status"></p>${note}`,
    habit: () => `${F.text('title', 'What do you want to do?', rec.title, 'required placeholder="A walk after dinner"')}${F.sel('per', 'How often', [7, 6, 5, 4, 3, 2, 1].map(n => [n, often(n)]), rec.per || 3)}<p class="hint">It shows on Today until you've done it that many times in the week.</p>${note}`,
    once: () => `${F.text('title', 'What do you want to do?', rec.title, 'required placeholder="Book a haircut I\'ll love"')}${by}${note}`
  }[kind]();
  let was = '';
  const refresh = f => () => {
    const x = pick(f), p = progress({ ...rec, metric: x.k, target: 0, dir: 1 }, list), v = U.num(f.target.value), last = x.pts.at(-1)?.[0];
    $('#gnow', f).textContent = p.cur == null ? (x.ratio ? 'Log both in one weekly body check, and that becomes your starting point.' : 'Nothing logged yet, so your first entry becomes the starting point.') : `${x.ends ? `${amount(x, p.cur)} on ${U.fmt(U.ymd(new Date(last)))}` : `${amount(x, p.cur)} on average lately`}.`;
    $('#gname', f).textContent = `Your goal${x.unit ? ` (${x.unit})` : ''}`; $('#gunit', f).textContent = x.scale ? `1 is ${(x.scale.lo || 'low').toLowerCase()}, 5 is ${(x.scale.hi || 'high').toLowerCase()}` : x.ratio ? `for example ${amount(x, (p.cur ?? (x.ratio.good < 0 ? .88 : 1.12)) + x.ratio.good * .03)}` : '';
    $('#gdir', f).hidden = p.cur != null;
    if (was !== x.k && !rec.dir && !$('[name=dir]:checked', f)) $(`[name=dir][value="${(x.scale ? x.scale.good < 0 : x.ratio ? x.ratio.good < 0 : /^(weight|m:waist|m:belly|hr)$/.test(x.k)) ? -1 : 1}"]`, f).checked = true;
    was = x.k;
    const weeks = f.by.value && U.diff(t, f.by.value) / 7, pace = x.k === 'weight' && weeks > 0 && v != null && p.cur > v ? (p.cur - v) / weeks : 0, most = x.unit === 'kg' ? .9 : 2;
    if (x.ratio) {
      const { at, held, solved, solve } = x.ratio, ok = v >= .4 && v <= 2.5, inch = n => `${U.r1(n)} ${lu()}`;
      $('#gtip', f).textContent = [ok && at && `With ${held} at ${inch(at)}, that's ${solved} of ${inch(solve(v))}.`, ok && p.cur != null && Math.abs(v - p.cur) > .1 ? "That's a big change for one goal." : '', 'Shape changes over years, so a step of 0.02 to 0.05 is a good first goal.', /hips$/.test(x.k) && 'Fuller hips bring it down too.'].filter(Boolean).join(' ');
      return;
    }
    $('#gtip', f).textContent = /^(pitch|reso)$/.test(x.k) ? (x.k === 'reso' ? '0 is the deepest and 100 the brightest. ' : '') + 'Go up in small steps, and stop if your throat hurts. Weekly practice is a kinder goal than a number for most people.' : pace > most ? `That's about ${U.r1(pace)} ${x.unit} a week. ${x.unit === 'kg' ? 'Half a kilo to one' : 'One to two pounds'} a week is a steadier pace, so a later date may be kinder.`
      : /^(weight|m:)/.test(x.k) ? 'Your medications can change your weight and shape too, so check this goal with your provider. Give it a few months, since shape often changes before the number does.' : '';
  };
  sheet(isNew ? KINDS[kind] : 'Edit goal', body, async (fd, f) => {
    const nr = { ...rec, note: fd.get('note').trim() };
    if (kind !== 'habit') nr.by = fd.get('by') || '';
    if (kind === 'habit') nr.per = +fd.get('per');
    if (kind !== 'num') { nr.title = fd.get('title').trim(); if (!nr.title) { toast('Give it a name first'); return false; } }
    else {
      const x = pick(f), target = U.num(fd.get('target')), p = progress({ ...rec, metric: x.k, target: 0, dir: 1 }, list), from = isNew ? p.cur : p.base;
      if (target == null || target <= 0) { toast('Type the number you want to reach'); return false; }
      if (x.scale && (target < 1 || target > 5)) { toast('Pick a number from 1 to 5'); return false; }
      if (x.ratio && (target < .4 || target > 2.5)) { toast('Type it as a decimal, like 0.85', null, null, 3000); return false; }
      if (from != null && near(x, target) === from) { toast(isNew ? "That's where you are now, so pick a number to move toward" : "That's where you started, so pick a different number", null, null, 3500); return false; }
      Object.assign(nr, { metric: x.k, title: x.l, target, dir: from != null ? (target < from ? -1 : 1) : +fd.get('dir') || 1, base: from ?? null });
    }
    await put(nr); rerender(); toast(isNew ? 'Goal added' : 'Goal saved');
  }, {
    draft: { type: 'goal', id: rec.id, med: kind }, del: isNew ? null : deleter(rec, 'Goal'),
    init: f => { if (kind !== 'num') return; const r = refresh(f); f.addEventListener('input', r); r(); return r; }
  });
}

// ---------- looking at one ----------
export function goalView(g) {
  if (g.kind === 'once' && !g.reached) return goalForm(g);
  const p = g.kind === 'num' ? progress(g) : {}, t = U.today(), got = g.reached || p.there, habit = g.kind === 'habit', name = goalName(g, p.x);
  const why = g.note ? `<blockquote class="why"><small>${got ? 'What you wrote when you set it' : 'Why it matters to you'}</small>${esc(g.note)}</blockquote>` : '';
  const day = (d, i) => `<button type="button" data-d="${d}" aria-pressed="${!!g.ticks?.includes(d)}" aria-label="${U.fmt(d, { wd: 'long' })}" ${d > t ? 'disabled' : ''}><small>${'MTWTFSS'[i]}</small><span class="ck">${ICON.tick}</span></button>`;
  const week = (h, from) => `<h2>${h}</h2><div class="wk">${Array.from({ length: 7 }, (_, i) => day(U.add(from, i), i)).join('')}</div>`;
  const total = () => { const h = find(g.id), n = h?.ticks?.length || 0; return `${thisWeek(h)}.${n ? ` ${U.plural(n, 'time')} so far.` : ''}`; };
  const body = habit ? `<p>${often(g.per)}</p>${week('This week', monday(t))}${week('Last week', U.add(monday(t), -7))}<p class="hint" id="gsum" role="status">${total()}</p>${why}`
    : g.kind === 'once' ? `<p>Done on ${U.fmt(g.reached, { long: 1, year: 1 })}.</p>${why}`
      : `<p>${got ? `You got there${g.reached ? ` on ${U.fmt(g.reached, { long: 1, year: 1 })}` : ''}.${p.base != null ? ` You started at ${esc(amount(p.x, p.base))} on ${U.fmt(g.date)}.` : ''}` : `${esc(standing(g, p))}.`}</p>${got ? '' : `${bar(p)}<p class="hint">${[p.base != null && `You started at ${esc(amount(p.x, p.base))} on ${U.fmt(g.date)}.`, planned(g) && planned(g) + '.'].filter(Boolean).join(' ')}</p>`}${why}`;
  const btn = (id, l, c = 'lnk') => `<button type="button" class="${c}" id="${id}">${l}</button>`;
  sheet(name, `<div class="goal">${body}</div>${got ? btn('gfirst', 'Keep it as a first', 'btn soft wide') : p.x || habit ? btn('gedit', 'Change it', 'btn soft wide') : ''}
    <div class="lnks">${got && p.x ? btn('gnext', 'Set the next one') : ''}${p.cur != null ? btn('gtrend', 'See it in Trends') : ''}${g.kind === 'once' ? btn('gundo', 'Not done yet') : g.reached && !p.there ? btn('gundo', 'Keep working on it') : got ? '' : btn('gpause', g.paused ? 'Pick it up again' : 'Pause it')}</div>`, null, {
    big: true, del: deleter(g, 'Goal'), delLabel: 'Delete goal',
    init: f => {
      const on = (id, fn) => { const b = $('#' + id, f); if (b) b.onclick = fn; };
      on('gfirst', () => firstForm(null, { title: name }));
      on('gnext', () => goalForm(null, 'num', { metric: g.metric }));
      on('gedit', () => goalForm(find(g.id)));
      on('gtrend', () => { closeSheet(); hooks.trend(g.metric); });
      const change = (o, said) => async () => { await put({ ...find(g.id), ...o }); closeSheet(); rerender(); toast(said); };
      on('gpause', change({ paused: !g.paused }, g.paused ? 'Back on' : 'Paused. It keeps everything so far'));
      on('gundo', change({ reached: '' }, 'Back on your list'));
      for (const b of $$('.wk button', f)) b.onclick = async () => { await tickHabit(g.id, b.dataset.d); b.setAttribute('aria-pressed', !!find(g.id).ticks.includes(b.dataset.d)); $('#gsum', f).textContent = total(); };
      if (p.there && live(g)) put({ ...g, reached: t }).then(rerender).catch(console.error);
    }
  });
}
