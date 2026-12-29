// Before your visit: one page to read through first, or to hand over.
import * as U from './util.js';
import { S, L, ICON, item, top, cap, injMeds, pillMeds, regimens, adherence, onSchedule, rated, labAt, labSay, nextVisit, lastVisit, bpDays, BP_DAYS } from './core.js';
import { measuresAll, thenNow, fromStart, show } from './views.js';
import { labsDue } from './care.js';
import { summaryPdf } from './summary.js';
const { esc } = U;

const inDays = n => n === 0 ? 'today' : n === 1 ? 'tomorrow' : n < 14 ? `in ${n} days` : n < 60 ? `in ${Math.round(n / 7)} weeks` : `in ${Math.round(n / 30.4)} months`;
const and = l => l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l.at(-1)}` : l[0] || '';

// Everything the page says, worked out once so the shared copy always matches the screen. It covers the time since
// the last visit, or since starting (with what came before as the "before") when there hasn't been one.
function gather(t = U.today()) {
  const start = S.set.startDate, last = lastVisit(t), base = !last || last.date <= start, from = base ? start < t ? start : t : last.date, x0 = x => base ? fromStart(x, true) : U.ms(from), inR = r => r.date >= from && r.date <= t;
  const all = measuresAll(), rows = [], row = (l, now, was) => rows.push([l, now, was]);
  // doses first, since they explain the rest
  for (const m of injMeds()) {
    const regs = regimens(m.id).filter(r => r.date <= t), now = regs.at(-1), was = regs.filter(r => r.date <= from).at(-1) || regs[0], say = r => `${r.dose} mg every ${r.interval} days`;
    if (now && was && (now.dose !== was.dose || now.interval !== was.interval)) row(m.name || 'Dose', say(now), `Was ${say(was)} until ${U.fmt(now.date)}`);
  }
  // Weight and blood pressure are always there. Anything else has to have clearly changed.
  const unit = x => x.unit ? ` ${x.unit}` : '', told = (x, v) => v.dir ? `${v.dir > 0 ? 'Up' : 'Down'} from ${v.text(0)}` : v.dir === 0 ? 'No clear change' : 'Too early to compare';
  const moved = [];
  for (const x of all) {
    if (x.lab || x.step || x.ratio || /^(pitch|reso)$/.test(x.k)) continue;
    const since = x.pts.filter(p => p[0] >= x0(x)), pts = since.length || !base ? since : x.pts.slice(-1), v = thenNow(x, x0(x)), must = x.k === 'weight' || x.k === 'bp';
    if (must && pts.length) { const low = x.two?.find(q => q[0] === pts.at(-1)[0])?.[1]; row(x.l, `${v ? v.text(1) : show(x, pts.at(-1)[1]) + (low ? `/${low}` : '')}${unit(x)}`, v ? told(x, v) : `One reading, ${U.fmt(U.ymd(new Date(pts[0][0])))}`); }
    else if (v?.dir) moved.push([x, v]);
  }
  const group = x => x.scale ? 0 : /^m:/.test(x.k) ? 2 : 1;
  for (const [x, v] of moved.sort((a, b) => group(a[0]) - group(b[0])).slice(0, 6)) row(x.l, `${v.text(1)}${unit(x)}`, told(x, v));
  const cis = L('checkin').filter(inR), sym = {}; for (const c of cis) for (const y of c.symptoms || []) sym[y] = (sym[y] || 0) + 1;
  const sy = Object.entries(sym).sort((a, b) => b[1] - a[1]).slice(0, 4), wk = rated().find(inR), noticed = wk ? S.set.areas.filter(a => wk.areas?.[a.k]?.lvl > 0).map(a => a.l) : [];
  // missed doses
  const inj = L('injection').filter(inR), sch = onSchedule(inj), { ok, n } = sch, doses = [], fine = []; let off = 0;
  if (n && ok < n) doses.push(['Shots', sch.early ? `${sch.early} of ${n} early${sch.late ? ` and ${sch.late} late` : ''}` : `${sch.late} of ${n} late`]); else if (inj.length) fine.push('shots');
  for (const m of pillMeds().filter(m => m.slots.length)) { const a = adherence(m, from, t); if (!a) continue; off = Math.max(off, a.off); if (a.due > a.got) doses.push([m.name, `Missed ${a.due - a.got} of ${a.due}`]); else if (a.due) fine.push(m.name); }
  // the latest result of every test, and which of them are outside their target
  const labs = L('lab').filter(r => r.date <= t), latest = S.set.labs.map(d => { const r = labs.find(x => x.vals?.[d.k] != null); return r && { d, v: r.vals[d.k], date: r.date, at: labAt(d, r.vals[d.k]) }; }).filter(Boolean);
  return {
    v: nextVisit(t), from, base, rows, more: moved.length > 6, sym: sy.map(([k, c]) => `${k} on ${U.plural(c, 'day')}`), noticed, doses, early: sch.early, off, logged: !!(inj.length || fine.length || doses.length),
    out: latest.filter(x => x.at), latest, fresh: latest.some(x => x.date >= from), qs: L('question').filter(q => !q.done).reverse()
  };
}
const target = d => d.lo != null && d.hi != null ? `${d.lo} to ${d.hi}` : d.lo != null ? `${d.lo} or more` : `up to ${d.hi}`;
const doseNote = g => `${g.doses.length ? '' : g.logged ? 'No missed doses.' : 'Nothing logged yet.'}${g.off ? ` ${U.plural(g.off, 'day')} with nothing logged ${g.off === 1 ? 'is' : 'are'} left out.` : ''}`.trim();
const labNote = g => !g.latest.length ? 'No results yet.' : `${g.out.length ? 'Everything else is inside its target or has none set.' : 'Nothing outside a target.'}${g.fresh ? '' : ` Your latest results are from ${U.fmt(g.latest.reduce((a, x) => x.date > a ? x.date : a, ''))}.`}`;

export function vVisit() {
  const t = U.today(), g = gather(t), { v } = g, n = v ? U.diff(t, v.date) : 0, got = v ? bpDays(v.date).size : 0, d = labsDue(), todo = [];
  if (v && n <= 7) todo.push(got >= BP_DAYS ? item('Blood pressure', `${U.plural(got, 'reading')} this week`, { a: 'bp', tick: true, pressed: false }) : item('Blood pressure', `${got} of ${BP_DAYS} days so far`, { a: 'bp', go: 'Add' }));
  else if (v) todo.push(item('Blood pressure', `If you have a cuff, take it on ${BP_DAYS} days from ${U.fmt(U.add(v.date, -7), { wd: 1, year: 0 })}`, { still: true }));
  if (v && d?.waiting) todo.push(item('Add your lab results', `From ${U.fmt(d.waiting.date, { wd: 1 })}`, { a: 'labadd', data: `data-d="${d.waiting.date}"`, go: 'Add' }));
  else if (v && d?.booked && d.booked.date <= v.date) todo.push(item('Blood draw', `Booked for ${U.fmt(d.booked.date, { wd: 1 })}`, { a: 'edit', data: `data-id="${d.booked.id}"`, cls: 'chev' }));
  else if (v && d && !d.booked && d.date <= v.date) todo.push(item('Blood draw', 'Due before this visit', { a: 'labbook', go: 'Book' }));
  const val = (l, now, was, warn, unit) => `<div class="it"><span class="grow"><b>${esc(l)}</b>${was ? `<small>${esc(was)}</small>` : ''}</span><span class="val"><b>${esc(now)}</b>${warn ? ` <small>${esc(unit || '')}</small><small class="wr">${warn}</small>` : ''}</span></div>`;
  const line = (h, l) => l.length ? `<div class="it"><span class="grow"><b>${h}</b><small>${esc(cap(and(l.map((x, i) => i ? x.replace(/^[A-Z](?=[a-z])/, c => c.toLowerCase()) : x))))}</small></span></div>` : '';
  return `${top('Before your visit', 'appts')}<div class="wrap">
    <section class="sec" style="margin-top:0">${v ? item(esc(v.kind), `${U.fmt(v.date, { wd: 1 })}${v.time ? ` at ${U.fmtTime(v.time)}` : ''}, ${inDays(n)}`, { a: 'edit', data: `data-id="${v.id}"`, cls: 'chev first' }) : item('No visit booked', 'Add one and Bloom helps you get ready', { a: 'apptadd', go: 'Add', cls: 'first' })}</section>
    ${todo.length ? `<section class="sec"><h2>Before you go</h2>${todo.join('')}</section>` : ''}
    <section class="sec"><h2>Questions to ask</h2>${questionList(g.qs)}</section>
    <section class="sec"><h2>What's changed</h2><p class="hint" style="margin:0 0 8px">${g.base ? 'Since you started' : `Since your last visit on ${U.fmt(g.from)}`}.</p>${g.rows.map(r => val(...r)).join('')}${line('Symptoms', g.sym)}${line("Changes you've noticed", g.noticed)}${g.rows.length || g.sym.length || g.noticed.length ? '' : '<p class="empty">Nothing to compare yet. Check-ins and body checks fill this in.</p>'}<a class="lnk out" href="#trends">See everything in Trends</a></section>
    <section class="sec"><h2>${g.early ? 'Missed or off schedule' : 'Missed doses'}</h2>${g.doses.map(([l, x]) => val(l, x)).join('')}${doseNote(g) ? `<p class="${g.doses.length ? 'hint' : ''}">${doseNote(g)}</p>` : ''}</section>
    <section class="sec"><h2>Labs outside target</h2>${g.out.map(x => val(x.d.l, x.v, `${U.fmt(x.date)}, target ${target(x.d)}`, labSay(x.at), x.d.u)).join('')}<p class="${g.out.length ? 'hint' : ''}">${labNote(g)}</p></section>
    <button type="button" class="btn wide" style="margin-top:26px" data-a="visitpdf">Share this page as a PDF</button>
    <a class="lnk out" href="#summary">See the full summary</a></div>`;
}
// The questions, with a box to add one. Shared with the Appointments page.
export const questionList = open => `<form class="row" id="qadd" style="flex-wrap:nowrap;margin:4px 0 12px"><label class="f grow"><input name="q" placeholder="Add a question" aria-label="New question" autocomplete="off" enterkeyhint="done"></label><button class="btn">Add</button></form>
  ${open.length ? open.map(q => `<div class="it"><button class="ckb" data-a="qdone" data-id="${q.id}" aria-label="Mark as asked: ${esc(q.text)}"><span class="ck">${ICON.tick}</span></button><button class="plain grow" data-a="edit" data-id="${q.id}">${esc(q.text)}<small>${U.fmt(q.date)}</small></button></div>`).join('') : '<p class="empty">Write questions down as they come up, then tick them off at your visit.</p>'}`;

// The same page on paper.
export function visitPdf() {
  const t = U.today(), g = gather(t), Y = d => U.fmt(d, { year: 1 }), list = (h, rows) => rows.length ? [{ h, rows }] : [];
  const dn = U.diff(S.set.startDate, t), changed = [...g.rows.map(([l, now, was]) => [l, was ? `${now}. ${was}` : now]), ...(g.sym.length ? [['Symptoms', g.sym.join(', ')]] : []), ...(g.noticed.length ? [['Changes noticed', g.noticed.join(', ')]] : [])];
  return summaryPdf({
    brief: true, file: 'visit', secs: [
      { h: 'Overview', rows: [['Name', S.set.name || 'Not given'], ['Start date', `${Y(S.set.startDate)} (${dn >= 0 ? `day ${dn + 1}` : `in ${U.plural(-dn, 'day')}`})`], ['Period covered', `${Y(g.from)} to ${Y(t)}`]] },
      ...list('Questions', g.qs.map((q, i) => [`${i + 1}.`, q.text])), ...list("What's changed", changed),
      { h: g.early ? 'Missed or off schedule' : 'Missed doses', rows: g.doses.length ? [...g.doses, ...(g.off ? [['Not counted', doseNote(g)]] : [])] : [['Doses', doseNote(g)]] },
      { h: 'Labs outside target', rows: [...g.out.map(x => [x.d.l, `${x.v} ${x.d.u || ''}, ${labSay(x.at)} (${target(x.d)}), on ${Y(x.date)}`]), [g.out.length ? 'Others' : 'Results', labNote(g)]] }
    ]
  });
}
