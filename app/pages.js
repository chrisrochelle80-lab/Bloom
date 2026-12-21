// Secondary screens: More, Medications, Labs, Appointments, Milestones, Summary, Reminders, Settings, Setup.
import { DB } from './db.js';
import * as U from './util.js';
import { makePin } from './lock.js';
import { DATA_VERSION } from './migrate.js';
import { flower } from './views.js';
import {
  S, L, F, ICON, item, cap, find, med, injMeds, pillMeds, vol, doseOn, nextChange, regimens, nextDue, dosesLeft, pillDaysLeft, vials, expired, onSchedule, adherence, reschedule, milestones, top, after, sheet, toast,
  commit, saveSet, saveFailed, rerender, DEF, INJ_NAMES, FREQ, SLOTS, WD, weekly, freqText, nextDueDay, LEVELS, wu, lu, shareOrDownload, closeSheet
} from './core.js';
const { $, $$, esc } = U;

export function vMore() {
  const st = moreStatus(), dot = c => `<span class="dot ${c || 'off'}" role="img" aria-label="${DOTL[c] || ''}" ${c ? '' : 'aria-hidden="true"'}></span>`;
  const items = [['meds', 'Medications'], ['labs', 'Lab results'], ['appts', 'Appointments and questions'], ['summary', 'Summary for your doctor'], ['milestones', 'Milestones and firsts'], ['health', 'Apple Health'], ['reminders', 'Reminders'], ['settings', 'Settings and backup']];
  return `${top('More')}<div class="wrap"><label class="it chev first">${dot()}<span class="grow"><b>Import a file</b><small>Labs or medications Claude prepared for you</small></span><input type="file" accept=".json,application/json" id="importfile" class="vh"></label>
    ${items.map(([h, t]) => item(t, st[h] ? esc(st[h][1]) : '', { href: '#' + h, pre: dot(st[h]?.[0]), cls: 'chev' })).join('')}
    <p class="xs mut legend" style="margin-top:16px">${dot('g')} Up to date ${dot('y')} Due soon ${dot('r')} Needs attention</p>
    <p class="xs mut" style="margin-top:10px">Everything is stored on this phone only. Nothing is sent anywhere.</p></div>`;
}
const DOTL = { g: 'Up to date', y: 'Due soon', r: 'Needs attention' };
// Status for each More item: [colour g|y|r, short text]. Items without data that ages get no colour.
function moreStatus() {
  const s = S.set, t = U.today(), out = {};
  const age = (d, green, yellow) => { const n = U.diff(d, t); return n <= green ? 'g' : n <= yellow ? 'y' : 'r'; };
  const ago = d => { const n = U.diff(d, t); return n <= 0 ? 'today' : n === 1 ? 'yesterday' : n < 60 ? `${n} days ago` : U.fmt(d); };
  // medications: worst of injection doses left, pill days left and supply counts
  const m = [];
  for (const x of injMeds()) { const n = dosesLeft(x); if (n != null) m.push([n <= 2 ? 'r' : n <= 4 ? 'y' : 'g', `${x.name}: ${U.plural(n, 'dose')} left`]); }
  for (const x of pillMeds()) { const d = pillDaysLeft(x), w = x.refillAt ?? 7; if (d != null) m.push([d <= w ? 'r' : d <= w * 2 ? 'y' : 'g', `${x.name}: ${U.plural(d, 'day')} left`]); }
  for (const x of s.supplies) if (x.count != null) { const n = Math.floor(x.count / (x.perInj || 1)); m.push([n < 3 ? 'r' : n < 6 ? 'y' : 'g', `${x.name}: ${x.count} left`]); }
  const rank = { r: 0, y: 1, g: 2 };
  if (m.length) { m.sort((a, b) => rank[a[0]] - rank[b[0]]); out.meds = m[0][0] === 'g' ? ['g', 'Stock looks good'] : m[0]; }
  // labs: newest result. Green within 3 months, yellow to 6, red after
  const lab = L('lab')[0];
  if (lab) out.labs = [age(lab.date, 90, 180), `Last results ${ago(lab.date)}`];
  // appointments: something booked is green; otherwise ages from the last visit
  const ap = L('appt'), next = ap.filter(a => a.date >= t).pop(), last = ap.find(a => a.date < t);
  if (next) out.appts = ['g', `Next ${U.fmt(next.date)}`];
  else if (last) out.appts = [U.diff(last.date, t) <= 90 ? 'y' : 'r', `Nothing booked, last ${U.fmt(last.date)}`];
  // Apple Health: last sync. Green within 2 days, yellow within a week
  const h = L('health')[0];
  if (h) out.health = [age(h.date, 2, 7), `Latest reading ${ago(h.date)}`];
  // backup: green within 2 weeks, yellow within a month
  if (s.lastBackup) out.settings = [age(s.lastBackup, 14, 30), `Backed up ${ago(s.lastBackup)}`];
  else if (S.recs.length) out.settings = ['r', 'No backup yet'];
  return out;
}

// ---------- medications ----------
export function vMeds() {
  const all = S.set.meds, on = m => m.active !== false, head = (m, name) => `<div class="gh"><h2>${esc(name)}</h2><button class="lnk" data-a="med" data-id="${m.id}" aria-label="Edit ${esc(name)}">Edit</button></div>`;
  const shots = all.filter(m => m.kind === 'injection' && on(m)).map(m => {
    const { dose, interval } = doseOn(m), v = vol(m, dose), dl = dosesLeft(m), vs = vials(m.id), next = nextChange(m), regs = regimens(m.id).reverse();
    const vial = x => { const left = x.remainMl / x.totalMl; return `<button class="it" data-a="vial" data-id="${x.id}"><span class="grow"><b>${x.date ? `Vial opened ${U.fmt(x.date)}` : 'Vial, not opened yet'}</b><small>${[x.conc && x.conc !== m.conc && `<b class="in">${x.conc} mg/mL</b>`, x.exp && (expired(x) ? `<b class="in wr">expired ${U.fmt(x.exp)}</b>` : `expires ${U.fmt(x.exp)}`), x.lot && `lot ${esc(x.lot)}`].filter(Boolean).join(', ')}</small><span class="meter ${left < .2 ? 'low' : ''}"><i style="width:${Math.min(100, left * 100)}%"></i></span></span><span class="sm nowrap">${x.remainMl} of ${x.totalMl} mL</span></button>`; };
    return `<section class="sec">${head(m, m.name || 'Injection')}
      <p>${dose ?? '?'} mg every ${interval} days${v != null ? `. Draw <b>${v} mL</b> of ${m.conc} mg/mL` : ''}.</p>
      <p class="sm mut" style="margin-top:4px">Next shot ${U.fmt(nextDue(m), { wd: 1 })}.${dl != null ? ` ${U.plural(dl, 'full dose')} left${dl > 0 ? `, enough until about ${U.fmt(U.add(nextDue(m), (dl - 1) * interval))}` : ''}.` : ''}</p>
      ${next ? `<p class="note sm" style="margin-top:12px">Changes to <b>${next.dose} mg every ${next.interval} days</b> on ${U.fmt(next.date, { wd: 1 })}.</p>` : ''}
      <div style="margin-top:12px">${vs.map(vial).join('')}</div>
      <button class="lnk" data-a="addvial" data-med="${m.id}">Add a vial</button>
      ${regs.length ? `<details><summary class="lnk">Dose history (${regs.length})</summary>${regs.map(r => item(`${r.dose} mg every ${r.interval} days`, `From ${U.fmt(r.date, { year: 1 })}`, { a: 'edit', data: `data-id="${r.id}"`, cls: 'chev' })).join('')}</details>` : ''}</section>`;
  }).join('');
  const pill = m => {
    const d = pillDaysLeft(m), sub = [esc(m.strength || ''), freqText(m).replace(/^./, c => c.toLowerCase()), m.perDose > 1 && `${esc(m.perDose)} per dose`, m.note && esc(m.note)].filter(Boolean).join(', ');
    return `<div class="it"><button class="plain grow" data-a="med" data-id="${m.id}"><b>${esc(m.name)}</b><small>${sub}</small>${on(m) && m.stock != null ? `<small>${m.stock} on hand${d != null && m.slots.length ? `, about ${U.plural(d, 'day')}` : ''}</small>` : ''}</button>${on(m) ? `<button class="lnk" data-a="refill" data-id="${m.id}" aria-label="${m.stock != null ? 'Refill' : 'Count'} ${esc(m.name)}">${m.stock != null ? 'Refill' : 'Count'}</button>` : ''}<button class="lnk" data-a="med" data-id="${m.id}" aria-label="Edit ${esc(m.name)}">Edit</button></div>`;
  };
  const pills = all.filter(m => m.kind === 'pill' && on(m)), off = all.filter(m => !on(m));
  const sup = S.set.supplies.map(x => `<div class="it"><button class="plain grow" data-a="supply" data-id="${x.id}"><b>${esc(x.name)}</b><small>${x.perInj} per shot</small></button>${x.count != null ? `<span class="step"><button data-a="sup" data-id="${x.id}" data-d="-1" aria-label="One less, ${esc(x.name)}">−</button><b>${x.count}</b><button data-a="sup" data-id="${x.id}" data-d="1" aria-label="One more, ${esc(x.name)}">+</button></span>` : `<button class="lnk" data-a="supply" data-id="${x.id}" aria-label="Count ${esc(x.name)}">Count</button>`}</div>`).join('');
  return `${top('Medications', 'more', '<button class="btn sm" data-a="med">Add</button>')}
    <div class="wrap">${shots}
      ${pills.length ? `<section class="sec"><h2>Pills</h2>${pills.map(pill).join('')}</section>` : ''}
      <section class="sec"><div class="gh"><h2>Shot supplies</h2><button class="lnk" data-a="supply">Add</button></div><p class="hint" style="margin:0 0 6px">Counts go down by themselves each time you log a shot.</p>${sup}</section>
      ${off.length ? `<section class="sec"><h2>Stopped</h2>${off.map(pill).join('')}</section>` : ''}
    </div>`;
}

// ---------- labs ----------
export function vLabs() {
  const labs = L('lab'), defs = S.set.labs;
  const latest = defs.map(d => { const r = labs.find(x => x.vals?.[d.k] != null); return r ? { d, v: r.vals[d.k], date: r.date } : null; }).filter(Boolean);
  const status = (d, v) => d.lo != null && v < d.lo ? ['below target', 'wr'] : d.hi != null && v > d.hi ? ['above target', 'wr'] : (d.lo != null || d.hi != null) ? ['in target', ''] : ['', ''];
  const target = d => d.lo != null && d.hi != null ? `, target ${d.lo} to ${d.hi}` : d.lo != null ? `, target ${d.lo} or more` : d.hi != null ? `, target up to ${d.hi}` : '';
  return `${top('Lab results', 'more', '<button class="btn sm" data-a="labadd">Add</button>')}
    <div class="wrap">
    ${latest.length ? `<section class="sec"><h2>Latest</h2>
      ${latest.map(({ d, v, date }) => { const [w, c] = status(d, v); return `<button class="it chev" data-a="trend" data-f="l:${esc(d.k)}"><span class="grow"><b>${esc(d.l)}</b><small>${U.fmt(date)}${target(d)}</small></span><span class="val"><b>${esc(v)}</b> <small>${esc(d.u)}</small>${w ? `<small class="${c}">${w}</small>` : ''}</span></button>`; }).join('')}</section>` : `<p style="margin-top:12px">When you get bloodwork back, add it here to see your levels over time. Ask your provider which numbers they're aiming for and add those as targets.</p>`}
    <button class="lnk" style="margin-top:10px" data-a="labdefs">Edit tests and targets</button>
    ${labs.length ? `<section class="sec"><h2>By date</h2>${labs.map(r => item(U.fmt(r.date, { wd: 1, year: 1 }), [r.timing && esc(cap(r.timing)), defs.filter(d => r.vals?.[d.k] != null).map(d => `${esc(d.l)} ${esc(r.vals[d.k])}`).join(', ')].filter(Boolean).join('<br>'), { a: 'edit', data: `data-id="${r.id}"`, cls: 'chev' })).join('')}</section>` : ''}
    </div>`;
}
export function labDefsForm() {
  const defs = S.set.labs;
  const row = (d, i) => `<div class="area"><div class="grid2">${F.text('l' + i, 'Test', d.l)}${F.text('u' + i, 'Unit', d.u)}</div><div class="grid2" style="margin-top:12px">${F.num('lo' + i, 'Target low', d.lo)}${F.num('hi' + i, 'Target high', d.hi)}</div><input type="hidden" name="k${i}" value="${esc(d.k)}"></div>`;
  const body = `<p class="hint">Use the target ranges your provider gives you. Clear a test's name to remove it.</p>${defs.map(row).join('')}${row({ k: '', l: '', u: '', lo: null, hi: null }, defs.length)}`;
  sheet('Tests and targets', body, async fd => {
    const out = [];
    for (let i = 0; i <= defs.length; i++) {
      const l = (fd.get('l' + i) || '').trim(); if (!l) continue;
      out.push({ k: fd.get('k' + i) || 'x' + U.uid(), l, u: (fd.get('u' + i) || '').trim(), lo: U.num(fd.get('lo' + i)), hi: U.num(fd.get('hi' + i)) });
    }
    await saveSet(d => { d.labs = out; }); rerender(); toast('Saved');
  });
}

// ---------- appointments ----------
export function vAppts() {
  const t = U.today(), qs = L('question');
  const open = qs.filter(q => !q.done), done = qs.filter(q => q.done);
  const ap = L('appt'), up = ap.filter(a => a.date >= t).reverse(), past = ap.filter(a => a.date < t);
  const appt = a => item(esc(a.kind), [`${U.fmt(a.date, { wd: 1 })}${a.time ? ' at ' + U.fmtTime(a.time) : ''}${a.provider ? ', ' + esc(a.provider) : ''}`, a.notes && esc(a.notes.slice(0, 200))].filter(Boolean).join('<br>'), { a: 'edit', data: `data-id="${a.id}"`, cls: 'chev' });
  return `${top('Appointments', 'more', '<button class="btn sm" data-a="apptadd">Add</button>')}
    <div class="wrap">
    <section class="sec"><h2>Coming up</h2>${up.length ? up.map(appt).join('') : '<p class="empty">Nothing booked.</p>'}</section>
    <section class="sec"><h2>Questions to ask</h2>
      <form class="row" id="qadd" style="flex-wrap:nowrap;margin:4px 0 12px"><label class="f grow"><input name="q" placeholder="Add a question" aria-label="New question" autocomplete="off" enterkeyhint="done"></label><button class="btn">Add</button></form>
      ${open.length ? open.map(q => `<div class="it"><button class="ckb" data-a="qdone" data-id="${q.id}" aria-label="Mark as asked: ${esc(q.text)}"><span class="ck">${ICON.tick}</span></button><button class="plain grow" data-a="edit" data-id="${q.id}">${esc(q.text)}<small>${U.fmt(q.date)}</small></button></div>`).join('') : '<p class="empty">Write questions down as they come up, then tick them off at your visit.</p>'}
      ${done.length ? `<details><summary class="lnk">Already asked (${done.length})</summary>${done.map(q => item(esc(q.text), esc(q.answer || 'No answer noted'), { a: 'edit', data: `data-id="${q.id}"`, cls: 'chev' })).join('')}</details>` : ''}
    </section>
    ${past.length ? `<section class="sec"><h2>Past visits</h2>${past.map(appt).join('')}</section>` : ''}
    </div>`;
}

// ---------- milestones ----------
export function vMilestones() {
  const t = U.today(), ms = milestones().filter((m, i, a) => m.date <= t || a.findIndex(x => x.date > t) >= i - 2);
  const fs = L('first');
  return `${top('Milestones', 'more', '<button class="btn sm" data-a="first">Add a first</button>')}
    <div class="wrap">
    <section class="sec"><h2>Firsts</h2>${fs.length ? fs.map(f => item(esc(f.title), [`${U.fmt(f.date, { wd: 1 })}, ${U.dayLabel(S.set.startDate, f.date).toLowerCase()}`, f.note && esc(f.note)].filter(Boolean).join('<br>'), { a: 'edit', data: `data-id="${f.id}"`, cls: 'chev' })).join('') : '<p class="empty">The small moments are the ones you\'ll want to remember: the first time a stranger gets it right, the first time you catch yourself in a mirror and smile. Save them here.</p>'}</section>
    <section class="sec"><h2>Your timeline</h2>${ms.map(m => `<div class="ms ${m.date <= t ? 'done' : ''}"><span class="d"></span><div><b>${m.label}</b><p class="xs mut">${U.fmt(m.date, { wd: 1, year: 1 })}</p></div><span class="sm ${m.date <= t ? 'mut' : 'b'}">${m.date <= t ? 'Reached' : U.rel(m.date)}</span></div>`).join('')}</section>
    </div>`;
}

// ---------- summary for provider ----------
// Periods the summary can cover. "start" also reaches back for the baseline taken before day 1.
function sumPeriod(k) {
  const t = U.today(), s = S.set.startDate, visit = L('appt').find(a => a.date < t)?.date;
  if (k === 'visit' && visit) return { from: visit };
  if (k === '30' || k === '90') return { from: U.add(t, 1 - +k) };
  return s > t ? { from: U.add(t, -90), before: true } : { from: s, base: true };
}
function buildSummary(k) {
  const { from, base, before } = sumPeriod(k);
  const s = S.set, t = U.today(), Y = d => U.fmt(d, { year: 1 }), inR = r => r.date >= from && r.date <= t;
  const oldest = (list, get) => list.filter(r => get(r) != null && r.date <= t).sort((a, b) => a.date.localeCompare(b.date));
  // first and latest value in the period; "since starting" uses the last value from before day 1 as the first
  const change = (list, get, unit) => {
    const all = oldest(list, get), a = base ? all.filter(r => r.date <= from).at(-1) || all.find(inR) : all.find(inR), z = all.filter(inR).at(-1);
    if (!a || !z) return a ? `${U.r1(get(a))} ${unit} (${U.fmt(a.date)})` : null;
    return a === z ? `${U.r1(get(z))} ${unit} (${U.fmt(z.date)})` : `${U.r1(get(a))} (${U.fmt(a.date)}) → ${U.r1(get(z))} ${unit} (${U.fmt(z.date)})`;
  };
  const secs = [], dn = U.diff(s.startDate, t);
  secs.push({ h: 'Overview', rows: [['Name', s.name || 'Not given'], ['Start date', `${Y(s.startDate)} (${dn >= 0 ? `day ${dn + 1}` : `in ${U.plural(-dn, 'day')}`})`], ['Period covered', before ? `Up to ${Y(t)}, before starting` : `${Y(from)} to ${Y(t)}`]] });
  secs.push({ h: 'Current medications', rows: s.meds.filter(m => m.active !== false).map(m => {
    if (m.kind !== 'injection') return [m.name, [m.strength, freqText(m).replace(/^./, c => c.toLowerCase()), m.perDose > 1 && `${m.perDose} per dose`].filter(Boolean).join(', ')];
    const { dose, interval } = doseOn(m), v = vol(m, dose), n = nextChange(m);
    return [m.name || 'Injection', `${dose ?? '?'} mg every ${interval} days${v != null ? ` (${v} mL of ${m.conc} mg/mL)` : ''}${n ? `, changing to ${n.dose} mg every ${n.interval} days on ${Y(n.date)}` : ''}`];
  }) });
  const regs = L('regimen').filter(inR);
  if (regs.length) secs.push({ h: 'Dose changes', rows: regs.reverse().map(r => [Y(r.date), `${med(r.medId)?.name || ''}: ${r.dose} mg every ${r.interval} days`]) });
  const inj = L('injection').filter(inR).reverse();
  if (inj.length) {
    const { ok, n } = onSchedule(inj), pain = U.avg(inj.map(r => r.pain).filter(v => v != null));
    const re = {}; inj.forEach(r => (r.reactions || []).forEach(x => re[x] = (re[x] || 0) + 1));
    secs.push({ h: 'Injections', rows: [['Logged', `${inj.length}, latest ${Y(inj.at(-1).date)}`], ['On schedule', n ? `${ok} of ${n} intervals` : 'One so far'], ['Sites', [...new Set(inj.map(r => r.site).filter(Boolean))].join(', ') || 'Not noted'], ['Average pain', pain != null ? `${U.r1(pain)} of 5` : 'Not noted'], ['Reactions', Object.entries(re).map(([k, v]) => `${k} ×${v}`).join(', ') || 'None noted']] });
  }
  const pills = pillMeds().filter(m => m.slots.length).map(m => { const a = adherence(m, from, t); return a && [m.name, `${a.got} of ${a.due} doses logged (${a.pct}%)`]; }).filter(Boolean);
  if (pills.length) secs.push({ h: 'Pills', rows: pills });
  // labs: every result in the period, plus the last one before it for comparison
  const labs = L('lab').filter(r => r.date <= t).reverse();
  const lrows = s.labs.map(d => {
    const all = labs.filter(r => r.vals?.[d.k] != null), i = all.findIndex(inR), a = i < 0 ? all.slice(-1) : all.slice(Math.max(0, i - 1));
    const tgt = d.lo != null || d.hi != null ? ` · target ${d.lo ?? ''}–${d.hi ?? ''}` : '';
    return a.length ? [`${d.l} (${d.u})`, a.map(r => `${r.vals[d.k]} on ${Y(r.date)}${r.date <= s.startDate ? ', before starting' : r.timing ? `, ${r.timing}` : ''}`).join(' → ') + tgt] : null;
  }).filter(Boolean);
  if (lrows.length) secs.push({ h: 'Lab results', rows: lrows });
  const cis = L('checkin').filter(inR);
  if (cis.length) {
    const len = U.diff(from, t) + 1, pf = base ? '' : U.add(from, -len), prev = L('checkin').filter(r => r.date >= pf && r.date < from);
    secs.push({ h: `Mood and wellbeing (${U.plural(cis.length, 'check-in')}, scale 1–5)`, rows: s.scales.map(x => {
      const a = U.avg(cis.map(c => c.scales?.[x.k]).filter(v => v != null)); if (a == null) return null;
      const b = U.avg(prev.map(c => c.scales?.[x.k]).filter(v => v != null));
      return [x.l, `${U.r1(a)}${b != null ? ` (${base ? 'before starting' : 'previous period'} ${U.r1(b)})` : ''}`];
    }).filter(Boolean) });
    const sym = {}; cis.forEach(c => (c.symptoms || []).forEach(y => sym[y] = (sym[y] || 0) + 1));
    const sy = Object.entries(sym).sort((a, b) => b[1] - a[1]);
    if (sy.length) secs.push({ h: 'Symptoms reported', rows: sy.map(([k, v]) => [k, `${v} of ${U.plural(cis.length, 'check-in')}`]) });
  }
  const body = [], hl = L('health').filter(inR), row = (k, v) => v && body.push([k, v]);
  row('Weight', change([...L('checkin'), ...L('health'), ...L('weekly')], r => r.weight ?? r.meas?.weight, wu()));
  const bp = [...cis, ...hl].filter(c => c.sys != null), dia = bp.filter(c => c.dia != null);
  if (bp.length) row('Blood pressure', `average ${Math.round(U.avg(bp.map(c => c.sys)))}/${dia.length ? Math.round(U.avg(dia.map(c => c.dia))) : '—'} (${U.plural(bp.length, 'reading')}, lowest top number ${Math.min(...bp.map(c => c.sys))})`);
  const hrs = hl.filter(h => h.hr != null), sls = hl.filter(h => h.sleep != null);
  if (hrs.length) row('Resting heart rate', `average ${Math.round(U.avg(hrs.map(h => h.hr)))} bpm (${U.plural(hrs.length, 'day')}, Apple Health)`);
  if (sls.length) row('Sleep', `average ${U.r1(U.avg(sls.map(h => h.sleep)))} hours a night (${U.plural(sls.length, 'night')}, Apple Health)`);
  for (const m of s.measures) row(m.l, change(L('weekly'), r => r.meas?.[m.k], lu()));
  if (body.length) secs.push({ h: 'Body', rows: body });
  const lw = L('weekly').find(inR);
  if (lw) { const ch = s.areas.filter(a => lw.areas?.[a.k]?.lvl > 0).map(a => [a.l, `${LEVELS[lw.areas[a.k].lvl]}${lw.areas[a.k].note ? ' – ' + lw.areas[a.k].note : ''}`]); if (ch.length) secs.push({ h: `Changes noticed (as of ${U.fmt(lw.date)})`, rows: ch }); }
  const qs = L('question').filter(q => !q.done).reverse();
  if (qs.length) secs.push({ h: 'Questions', rows: qs.map((q, i) => [`${i + 1}.`, q.text]) });
  return secs;
}
export function vSummary() {
  const t = U.today(), visit = L('appt').find(a => a.date < t);
  const opts = [['start', S.set.startDate > t ? 'Everything so far' : 'Since starting, with baseline'], ...(visit ? [['visit', `Since last visit (${U.fmt(visit.date)})`]] : []), ['30', 'Last 30 days'], ['90', 'Last 90 days']];
  const k = opts.some(o => o[0] === S.ui.sumFrom) ? S.ui.sumFrom : visit ? 'visit' : 'start';
  const secs = buildSummary(k);
  S.ui.sumText = secs.map(x => `${x.h.toUpperCase()}\n${x.rows.map(([k, v]) => `- ${k}: ${v}`).join('\n')}`).join('\n\n');
  return `${top('Doctor summary', 'more')}
    <div class="wrap">
      <div class="noprint stack" style="margin-top:12px">${F.sel('sumfrom', 'Covering', opts, k, 'data-sum')}
        <div class="grid2"><button class="btn" data-a="print">Print or PDF</button><button class="btn soft" data-a="copysum">Copy as text</button></div></div>
      <div class="sum">${secs.map(x => `<h2>${esc(x.h)}</h2><table>${x.rows.map(([k, v]) => `<tr><th scope="row">${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</table>`).join('')}
      <p class="xs mut" style="margin-top:16px">Self-reported in Bloom on ${U.fmt(t, { year: 1 })}.</p></div>
    </div>`;
}

// ---------- reminders ----------
const icsText = s => String(s).replace(/\\/g, '\\\\').replace(/([,;])/g, '\\$1').replace(/\r?\n/g, '\\n');
// Calendar lines may be at most 75 bytes; longer ones continue on the next line after a space.
function fold(l) {
  const out = []; let cur = '', n = 0;
  for (const ch of l) { const b = new TextEncoder().encode(ch).length; if (n + b > 73) { out.push(cur); cur = ' '; n = 1; } cur += ch; n += b; }
  return [...out, cur].join('\r\n');
}
export function ics() {
  const s = S.set, r = s.remind, lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Bloom//EN', 'CALSCALE:GREGORIAN'];
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const ev = (uid, date, time, rule, title, desc) => {
    const dt = date.replace(/-/g, '') + 'T' + time.replace(':', '') + '00';
    lines.push('BEGIN:VEVENT', `UID:${uid}@bloom`, `DTSTAMP:${stamp}`, `DTSTART:${dt}`, 'DURATION:PT10M', `RRULE:${rule}`, `SUMMARY:${icsText(title)}`, `DESCRIPTION:${icsText(desc)}`,
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsText(title)}`, 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT');
  };
  for (const m of injMeds()) {
    const { dose, interval } = doseOn(m);
    let d = nextDue(m); if (d < U.today()) d = U.today();
    ev('inj-' + m.id, d, r.inj || '19:00', `FREQ=DAILY;INTERVAL=${interval}`, r.discreet ? 'Bloom' : `Injection day · ${dose} mg`, 'Open Bloom to log it.');
  }
  const BYDAY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
  if (r.pills) for (const m of pillMeds()) m.slots.forEach(sl => ev(`pill-${m.id}-${sl}`.replace(/\s/g, ''), nextDueDay(m), r[sl] || '09:00', weekly(m) ? `FREQ=WEEKLY;BYDAY=${m.days.map(d => BYDAY[d]).join(',')}` : 'FREQ=DAILY', r.discreet ? 'Bloom' : `${m.name} (${sl.toLowerCase()})`, 'Tap the pill in Bloom once taken.'));
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}
export function vReminders() {
  const s = S.set, r = s.remind;
  const slots = [...new Set(pillMeds().flatMap(m => m.slots))];
  after(() => {
    const f = $('#remf'); if (!f) return;
    const link = () => { $('#icslink').href = 'data:text/calendar;charset=utf-8,' + encodeURIComponent(ics()); };
    f.addEventListener('submit', e => e.preventDefault());
    f.addEventListener('change', async () => {
      try {
        await saveSet(d => { d.remind.inj = f.inj.value; slots.forEach(sl => d.remind[sl] = f['t_' + sl].value); d.remind.pills = f.pills.checked; d.remind.discreet = f.discreet.checked; });
        link();
      } catch (e) { saveFailed(e); }
    });
    link();
  });
  const box = (n, l) => `<label class="row"><input type="checkbox" class="cb" name="${n}" ${r[n] ? 'checked' : ''}> ${l}</label>`;
  return `${top('Reminders', 'more')}
    <div class="wrap stack" style="margin-top:8px">
      <p>Bloom puts repeating reminders in your iPhone Calendar. They alert you even when Bloom is closed.</p>
      <form id="remf" class="stack">
        ${F.time('inj', 'Time on shot days', r.inj)}
        ${box('pills', 'Also remind me about pills')}
        <div class="grid2">${slots.map(sl => F.time('t_' + sl, `${sl} pills`, r[sl] || '09:00')).join('')}</div>
        ${box('discreet', 'Private titles (just "Bloom")')}
      </form>
      <a id="icslink" class="btn wide" href="#">Add to Calendar</a>
      <button class="btn soft wide" data-a="icsfile">Share as a file instead</button>
      <p class="sm mut">Tap Add to Calendar, then "Add All". If your schedule changes, delete the old Bloom events in Calendar and add them again from here.</p>
    </div>`;
}
export const icsFile = () => shareOrDownload(new File([ics()], 'bloom-reminders.ics', { type: 'text/calendar' }));

// ---------- settings ----------
export function vSettings() {
  const s = S.set;
  after(async () => {
    const e = await navigator.storage?.estimate?.().catch(() => null);
    const p = await navigator.storage?.persisted?.().catch(() => null);
    const el = $('#storeinfo');
    if (el) el.textContent = `${S.recs.length} entries, ${L('photo').length} photos${e ? `, about ${(e.usage / 1048576).toFixed(1)} MB` : ''}${p ? '. iPhone is keeping this storage safe from cleanup.' : '.'}`;
  });
  return `${top('Settings', 'more')}
    <div class="wrap">
    <section class="sec"><h2>Backup</h2>
      <p>${s.lastBackup ? `Last backup ${U.fmt(s.lastBackup, { year: 1 })}.` : 'No backup yet.'} Your journal lives only on this phone, so save a copy to iCloud Drive now and then. Photos are included.</p>
      <button class="btn wide" style="margin-top:14px" data-a="backup">Create backup</button>
      <label class="it chev" style="margin-top:12px"><span class="grow"><b>Restore from a backup</b></span><input type="file" accept=".json,application/json" id="restore" class="vh"></label>
      <label class="it chev"><span class="grow"><b>Import a file</b><small>Adds entries without touching what's here</small></span><input type="file" accept=".json,application/json" id="importfile" class="vh"></label></section>
    <section class="sec"><h2>Privacy</h2>${item('Passcode', s.pin ? 'On. Bloom locks when you leave it for 30 seconds.' : 'Off', { a: 'pin', go: s.pin ? 'Change' : 'Turn on' })}${s.pin ? '<button class="lnk" data-a="pinoff">Turn off passcode</button>' : ''}</section>
    <section class="sec"><h2>What you track</h2>
      ${[['scales', 'Mood and mind scales'], ['symptoms', 'Symptoms'], ['areas', 'Body changes'], ['measures', 'Measurements']].map(([k, l]) => item(l, `${s[k].length} items`, { a: 'cust', data: `data-f="${k}"`, cls: 'chev' })).join('')}</section>
    <section class="sec"><h2>You</h2>
      <form id="setf" class="stack">${F.text('name', 'Name', s.name)}${F.date('start', 'Start date', s.startDate, 'required')}${F.sel('units', 'Units', [['imperial', 'Pounds and inches'], ['metric', 'Kilograms and centimetres']], s.units)}
      <button class="btn soft wide">Save</button></form></section>
    <section class="sec"><button class="btn danger wide" data-a="erase">Erase everything</button><p class="xs mut" id="storeinfo" style="margin-top:14px"></p></section>
    </div>`;
}
const CUST = {
  scales: { t: 'Mood and mind scales', hint: 'One per line: Name | low end | high end', to: a => a.map(x => `${x.l} | ${x.lo} | ${x.hi}`).join('\n'), from: (txt, old) => txt.split('\n').map(l => l.split('|').map(x => x.trim())).filter(p => p[0]).map(([l, lo = '', hi = '']) => { const o = old.find(x => x.l === l); return { k: o?.k || 'c' + U.uid(), l, lo, hi, good: o?.good ?? 0 }; }) },
  symptoms: { t: 'Symptoms', hint: 'One per line', to: a => a.join('\n'), from: txt => txt.split('\n').map(x => x.trim()).filter(Boolean) },
  areas: { t: 'Body changes', hint: 'One per line', to: a => a.map(x => x.l).join('\n'), from: (txt, old) => txt.split('\n').map(x => x.trim()).filter(Boolean).map(l => ({ k: old.find(x => x.l === l)?.k || 'c' + U.uid(), l })) },
  measures: { t: 'Measurements', hint: 'One per line', to: a => a.map(x => x.l).join('\n'), from: (txt, old) => txt.split('\n').map(x => x.trim()).filter(Boolean).map(l => ({ k: old.find(x => x.l === l)?.k || 'c' + U.uid(), l })) }
};
export function custForm(key) {
  const c = CUST[key];
  sheet(c.t, `<p class="hint">${c.hint}. Past entries keep their data when you rename or remove an item here.</p>${F.area('v', '', c.to(S.set[key]), 'style="min-height:50vh"')}<button type="button" class="lnk" id="cdef">Reset to defaults</button>`, async fd => {
    const v = c.from(fd.get('v'), S.set[key]); await saveSet(d => { d[key] = v; }); rerender(); toast('Saved');
  }, { init: f => f.querySelector('#cdef').onclick = () => f.v.value = c.to(DEF()[key]) });
}

// ---------- backup / restore ----------
const toDataUrl = blob => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); });
function b64ToBuf(d) { const bin = atob(d.split(',')[1]); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u.buffer; }
// The passcode stays with the phone, not the backup. Otherwise a forgotten passcode would come back with it.
const withoutPin = ({ pin, pinTry, ...rest }) => rest;
export async function backup() {
  sheet('Backup', '<div id="bstat" aria-live="polite"><p>Preparing your backup…</p></div>', null);
  let file, n = 0;
  try {
    const want = L('photo').length, ids = await DB.keys('blobs');
    // One photo at a time, handed to a Blob as we go, so a big library doesn't fill the phone's memory.
    const parts = [JSON.stringify({ app: 'bloom', v: 2, at: new Date().toISOString(), settings: withoutPin(S.set), records: S.recs }).slice(0, -1) + ',"blobs":['];
    for (const id of ids) {
      const b = await DB.get('blobs', id); if (!b) continue;
      parts.push(new Blob([(n++ ? ',' : '') + JSON.stringify({ id: b.id, mime: b.mime, data: await toDataUrl(new Blob([b.buf], { type: b.mime })) })]));
    }
    parts.push(']}');
    file = new File(parts, `bloom-backup-${U.today()}.json`, { type: 'application/json' });
    if (n < want) throw new Error(`${want - n} photos could not be read`);
  } catch (e) {
    console.error(e);
    if ($('#bstat')) $('#bstat').innerHTML = `<p><b>The backup didn't work, so no file was made.</b></p><p class="sm mut" style="margin-top:6px">${esc(e?.message || e)}. Close Bloom completely, open it and try again.</p>`;
    return;
  }
  const st = $('#bstat'); if (!st) return;
  st.innerHTML = `<p>Ready: ${S.recs.length} entries and ${U.plural(n, 'photo')} (${(file.size / 1048576).toFixed(1)} MB).</p><p class="sm mut" style="margin:8px 0 14px">Choose "Save to Files", then iCloud Drive, so it's safe even if something happens to this phone.</p><button type="button" class="btn wide" id="bsave">Save backup file</button>`;
  $('#bsave').onclick = async () => {
    try {
      if (await shareOrDownload(file) === false) return;
      await saveSet(d => { d.lastBackup = U.today(); }); closeSheet(); rerender(); toast('Backup saved');
    } catch (e) { saveFailed(e); }
  };
}
// Check and unpack the whole file before touching anything, so a bad file can't cost you your journal.
export function readBackup(txt) {
  const d = JSON.parse(txt);
  if (d?.app !== 'bloom' || !Array.isArray(d.records) || !d.settings || typeof d.settings !== 'object') throw new Error('not a backup');
  if (!d.records.every(r => r && typeof r.id === 'string' && typeof r.type === 'string')) throw new Error('damaged entries');
  const blobs = (d.blobs || []).map(b => { if (!b?.id || !/^data:/.test(b.data || '')) throw new Error('damaged photos'); return { id: b.id, mime: b.mime, buf: b64ToBuf(b.data) }; });
  return { at: d.at, blobs, records: d.records.filter(r => r.id !== 'settings'), settings: { ...DEF(), ...withoutPin(d.settings), id: 'settings', type: 'settings', v: d.settings.v || 1 } };
}
export async function restore(file) {
  let b;
  try { b = readBackup(await file.text()); }
  catch (e) { console.error(e); toast(/damaged/.test(e.message) ? 'That backup is damaged, so nothing was changed. Try an older one.' : "That file isn't a complete Bloom backup. Nothing was changed.", null, null, 6000); return; }
  sheet('Restore backup', `<p>Backup from <b>${new Date(b.at).toLocaleString()}</b> with ${b.records.length} entries and ${U.plural(b.blobs.length, 'photo')}.</p>${S.recs.length ? `<p class="sm b wr">This replaces the ${S.recs.length} entries in Bloom on this phone now.</p>` : ''}`, async () => {
    const pin = S.set.pin ? { pin: S.set.pin } : {};
    try { await DB.write({ clear: true, put: [...b.records, { ...b.settings, ...pin }], putBlobs: b.blobs }); }
    catch (e) { console.error(e); toast(`Restore didn't work${e?.name === 'QuotaExceededError' ? ' because this phone is out of storage space' : ''}. Nothing was changed.`, null, null, 7000); return false; }
    location.hash = ''; location.reload();
  }, { saveLabel: 'Restore' });
}
export function eraseForm() {
  sheet('Erase everything', `<p>This deletes every entry, photo and setting in Bloom on this phone. It can't be undone. Make a backup first if you might want it back.</p>${F.text('c', 'Type ERASE to confirm', '', 'required autocapitalize="characters"')}`, async fd => {
    if (fd.get('c').trim().toUpperCase() !== 'ERASE') { toast('Type ERASE to confirm'); return false; }
    await DB.write({ clear: true }); location.hash = ''; location.reload();
  }, { saveLabel: 'Erase' });
}

// Merge-import: adds records from {app:'bloom-import', records:[...]} without replacing anything.
const IMPORTABLE = ['lab', 'appt', 'question', 'first', 'checkin', 'weekly', 'injection', 'regimen', 'health'];
export async function importForm(file) {
  if (!file) return;
  let data;
  try { data = JSON.parse(await file.text()); } catch { toast("Couldn't read that file"); return; }
  const recs = (data?.records || []).filter(r => r && IMPORTABLE.includes(r.type) && /^\d{4}-\d{2}-\d{2}$/.test(r.date || ''));
  const fresh = recs.filter(r => !(r.id && find(r.id)));
  const counts = {}; fresh.forEach(r => counts[r.type] = (counts[r.type] || 0) + 1);
  const names = { lab: 'lab result', appt: 'appointment', question: 'question', first: 'first', checkin: 'check-in', weekly: 'body check', injection: 'injection', regimen: 'dose change' };
  // add any lab tests the file uses that Bloom doesn't know yet
  const newLabs = (data.labs || []).filter(d => d?.k && !S.set.labs.some(x => x.k === d.k));
  // medications: add ones Bloom doesn't have; for ones it has, show the file's details to compare
  const { add: newMeds, check } = importMeds(data.meds);
  if (!fresh.length && !newLabs.length && !newMeds.length && !check.length) { toast('Nothing new to import'); return; }
  const li = a => `<ul>${a.map(x => `<li>${x}</li>`).join('')}</ul>`;
  const body = (fresh.length || newMeds.length ? `<p>This adds:</p>${li([...Object.entries(counts).map(([t, n]) => U.plural(n, names[t])), ...newMeds.map(m => `${esc(m.name)} <span class="mut">(${esc(medLine(m))})</span>`)])}` : '')
    + (newLabs.length ? `<p class="sm">and ${U.plural(newLabs.length, 'new lab test')}: ${newLabs.map(d => esc(d.l)).join(', ')}</p>` : '')
    + (check.length ? `<p class="sm b" style="margin-top:12px">Already in Bloom. Compare and edit under Medications if needed:</p>${li(check.map(([f, b]) => `<span class="sm">File: ${esc(f)}<br><span class="mut">Bloom: ${esc(b)}</span></span>`))}` : '')
    + `<p class="sm mut">Nothing already in Bloom is changed.</p>`;
  if (!fresh.length && !newLabs.length && !newMeds.length) { sheet('Import entries', body, async () => {}, { saveLabel: 'OK' }); return; }
  sheet('Import entries', body, async () => {
    await commit({
      put: fresh, set: s => {
        for (const d of newLabs) s.labs.push({ k: d.k, l: String(d.l || d.k), u: String(d.u || ''), lo: U.num(d.lo), hi: U.num(d.hi) });
        for (const m of newMeds) s.meds.push(m.kind === 'pill' ? { ...m, sched: reschedule(m, U.today()) } : m);
      }
    });
    rerender(); toast(`Imported ${U.plural(fresh.length + newMeds.length + newLabs.length, 'item')}`);
  }, { saveLabel: 'Import' });
}
const medLine = m => m.kind === 'injection'
  ? `${doseOn(m).dose ?? '?'} mg every ${doseOn(m).interval} days${m.conc ? ` (${m.conc} mg/mL)` : ''}`
  : [m.strength, freqText(m).replace(/^./, c => c.toLowerCase()), m.note].filter(Boolean).join(', ');
// File meds: {kind:'pill'|'injection', name, strength, slots|freq, perDose, note, match:'regex'} or injection {conc, dose, interval}.
function importMeds(list) {
  const add = [], check = [];
  for (const d of Array.isArray(list) ? list : []) {
    if (!d?.name) continue;
    const kind = d.kind === 'injection' ? 'injection' : 'pill';
    let re; try { re = new RegExp(d.match || d.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'); } catch { continue; }
    const have = S.set.meds.find(x => kind === 'injection' ? x.kind === 'injection' : x.kind === 'pill' && re.test(x.name))
      || [...S.set.meds, ...add].find(x => re.test(x.name));
    const m = kind === 'injection'
      ? { id: U.uid(), kind, name: String(d.name), conc: U.num(d.conc), dose: U.num(d.dose), interval: U.num(d.interval) || 7, sites: ['L thigh', 'R thigh', 'L ventrogluteal', 'R ventrogluteal'], active: true }
      : { id: U.uid(), kind, name: String(d.name), strength: String(d.strength || ''), slots: Array.isArray(d.days) && d.days.length ? ['Daily'] : Array.isArray(d.slots) ? d.slots : (SLOTS[d.freq] ?? SLOTS[1]), ...(Array.isArray(d.days) && d.days.length ? { days: d.days.map(Number).filter(n => n >= 0 && n < 7) } : {}), perDose: U.num(d.perDose) || 1, stock: null, refillAt: 7, active: true, ...(d.note ? { note: String(d.note) } : {}) };
    if (have) check.push([`${d.name}: ${medLine(m)}`, `${have.name || 'Injection'}: ${medLine(have)}`]);
    else add.push(m);
  }
  return { add, check };
}

// ---------- passcode ----------
export function pinForm() {
  sheet('Passcode', `<p class="sm">Pick 4 to 6 digits. If you forget it, the only way back in is to delete Bloom and restore a backup, so keep your backups current.</p>
    ${F.text('a', 'New passcode', '', 'type="password" inputmode="numeric" pattern="[0-9]{4,6}" required autocomplete="new-password"')}${F.text('b', 'Again', '', 'type="password" inputmode="numeric" pattern="[0-9]{4,6}" required autocomplete="new-password"')}`, async fd => {
    const a = fd.get('a'), b = fd.get('b');
    if (!/^\d{4,6}$/.test(a)) { toast('Use 4 to 6 digits'); return false; }
    if (a !== b) { toast("Those don't match"); return false; }
    const pin = await makePin(a);
    await saveSet(d => { d.pin = pin; delete d.pinTry; }); rerender(); toast('Passcode on');
  });
}

// ---------- first-run setup ----------
export function vSetup() {
  const s = S.set, inj = s.meds.find(m => m.kind === 'injection'), pills = s.meds.filter(m => m.kind === 'pill');
  after(() => {
    const f = $('#setupf');
    f.onsubmit = async e => {
      e.preventDefault();
      if (!f.checkValidity()) { f.reportValidity(); return; }
      const fd = new FormData(f), start = fd.get('start'), dose = U.num(fd.get('dose')), interval = U.num(fd.get('interval')) || 7;
      try {
        await commit({
          put: [{ type: 'regimen', date: start, medId: inj.id, dose, interval }],
          set: d => {
            Object.assign(d, { name: fd.get('name').trim(), startDate: start, units: fd.get('units'), setup: true, v: DATA_VERSION });
            Object.assign(d.meds.find(m => m.id === inj.id), { name: fd.get('iname').trim(), conc: U.num(fd.get('conc')), dose, interval });
            pills.forEach((p, i) => {
              const m = Object.assign(d.meds.find(x => x.id === p.id), { name: fd.get('pn' + i).trim(), strength: fd.get('ps' + i).trim(), slots: SLOTS[+fd.get('pf' + i)], active: !!fd.get('pa' + i) });
              m.sched = reschedule(m, U.today());
            });
          }
        });
        location.hash = '#today';
        rerender();
      } catch (e) { saveFailed(e); }
    };
  });
  return `<header class="hero"><div class="wrap"><span class="hi">Welcome to</span><h1>Bloom</h1><p>A private place for your doses, your changes and the days in between.</p><div class="flower">${flower(7, 7, '')}</div></div></header>
    <div class="wrap"><p style="margin-top:20px">Everything stays on this phone. A few details to set up, and you can change them all later.</p>
      <label class="lnk row" style="margin-top:4px">I have a backup to restore<input type="file" accept=".json,application/json" id="restore" class="vh"></label>
      <form id="setupf" class="stack" style="margin-top:12px" novalidate>
      ${F.text('name', 'What should Bloom call you? (optional)', s.name)}
      ${F.date('start', 'Start date (your first dose)', s.startDate, 'required')}
      <div class="formsec"><h2>Your injection</h2>
        ${F.text('iname', 'Medication', inj.name, 'list="injlist" required placeholder="e.g. Estradiol valerate"')}<datalist id="injlist">${INJ_NAMES.map(n => `<option value="${n}">`).join('')}</datalist>
        <div class="grid2">${F.num('conc', 'Strength (mg/mL)', inj.conc, 'required placeholder="on the vial"')}${F.num('dose', 'Dose (mg)', inj.dose, 'required')}</div>
        ${F.num('interval', 'Every how many days?', inj.interval, 'required min="1" inputmode="numeric"')}
        <p class="hint">The vial label says the strength, like "20 mg/mL" or "40 mg/mL". Bloom uses it to work out how many mL to draw. You can change your dose later and Bloom keeps the history.</p>
      </div>
      <div class="formsec"><h2>Pills</h2>
        ${pills.map((m, i) => `<div class="card stack"><label class="row"><input type="checkbox" name="pa${i}" checked class="cb"> <b>Track this one</b></label>
          <div class="grid2">${F.text('pn' + i, 'Name', m.name)}${F.text('ps' + i, 'Strength', m.strength)}</div>${F.sel('pf' + i, 'How often', FREQ.filter(f => f[0] !== 7), m.slots.length)}</div>`).join('')}
        <p class="hint">You can add more medications, pill counts and refills later under More.</p>
      </div>
      <div class="formsec"><h2>Units</h2>${F.sel('units', 'For weight and measurements', [['imperial', 'Pounds and inches'], ['metric', 'Kilograms and centimetres']], s.units)}</div>
      <button class="btn wide" style="margin-top:24px">Start my journal</button>
      <p class="xs mut" style="text-align:center;padding-bottom:20px">Bloom is a personal journal, not medical advice. Your prescriber sets your doses.</p>
    </form></div>`;
}

// ---------- Apple Health, via a Shortcut that copies readings to the clipboard ----------
// Each line: type;date;value unit   e.g.  weight;2026-12-20;172.4 lb
export const SHORTCUT = 'Bloom Health Sync';
const HT = { weight: 'weight', bodyweight: 'weight', w: 'weight', sys: 'sys', systolic: 'sys', bloodpressuresystolic: 'sys', dia: 'dia', diastolic: 'dia', bloodpressurediastolic: 'dia', hr: 'hr', resting: 'hr', restinghr: 'hr', restingheartrate: 'hr', fat: 'fat', bodyfat: 'fat', bodyfatpercentage: 'fat', sleep: 'sleep', sleepanalysis: 'sleep' };
const HN = { weight: 'weight', sys: 'blood pressure (top)', dia: 'blood pressure (bottom)', hr: 'resting heart rate', fat: 'body fat' };
const fixDate = s => s.replace(/\s+at\s+/i, ' ').replace(/\u202f/g, ' ');
// Total length of overlapping [start, end] intervals (iPhone and Watch often record the same sleep twice).
const union = a => { a.sort((x, y) => x[0] - y[0]); let tot = 0, cs = null, ce = null; for (const [s, e] of a) { if (ce == null || s > ce) { if (ce != null) tot += ce - cs; cs = s; ce = e; } else ce = Math.max(ce, e); } if (ce != null) tot += ce - cs; return tot; };
function toYmd(s) {
  const m = s.match(/\d{4}-\d{2}-\d{2}/);
  if (m) return m[0];
  const d = new Date(s.replace(/\s+at\s+/i, ' ').replace(/\u202f/g, ' '));
  return isNaN(d) ? null : U.ymd(d);
}
// Loop-free shortcut format: a header line like "weight dates", then one item per line, then
// "weight values", and so on. Items are matched up by position.
// Headers: <type> dates|values|units, and for sleep: sleep starts|ends|stages.
function sectionsToLines(txt) {
  const sec = {};
  let cur = null, found = false;
  for (const raw of String(txt || '').split(/\r?\n/)) {
    const l = raw.trim();
    const h = l.match(/^\W*([a-z ]+?)\s+(dates?|starts?|ends?|values?|units?|stages?)\W*$/i);
    const t = h && HT[h[1].toLowerCase().replace(/[^a-z]/g, '')];
    if (t) { cur = (sec[t] ||= {})[h[2].toLowerCase().replace(/s$/, '')] = []; found = true; continue; }
    if (cur && l && !l.includes(';')) cur.push(l);
    else if (l.includes(';')) cur = null;
  }
  if (!found) return '';
  const out = [];
  for (const [t, f] of Object.entries(sec)) {
    if (t === 'sleep') (f.start || []).forEach((st, i) => f.end?.[i] && out.push(`sleep;${st};${f.end[i]};${f.stage?.[i] || ''}`));
    else (f.date || []).forEach((d, i) => f.value?.[i] != null && out.push(`${t};${d};${f.value[i]} ${f.unit?.[i] || ''}`.trim()));
  }
  return out.join('\n');
}
export function parseHealth(txt) {
  txt = String(txt || '') + '\n' + sectionsToLines(txt);
  const days = {}, counts = {}, segs = {};
  let n = 0;
  for (const raw of String(txt || '').split(/\r?\n/)) {
    const parts = raw.split(';').map(x => x.trim());
    if (parts.length < 3) continue;
    const type = HT[parts[0].toLowerCase().replace(/[^a-z]/g, '')];
    if (type === 'sleep') {
      // sleep;start;end;stage  -> counted toward the morning you woke up
      const s = new Date(fixDate(parts[1])), e = new Date(fixDate(parts[2] || '')), stage = parts.slice(3).join(' ');
      if (isNaN(s) || isNaN(e) || e <= s || e - s > 16 * 36e5 || /awake/i.test(stage)) continue;
      // File each segment under the morning you woke up: anything ending after 6 PM belongs to the next day.
      const wake = new Date(e); if (wake.getHours() >= 18) wake.setDate(wake.getDate() + 1);
      const g = segs[U.ymd(wake)] ||= { asleep: [], inbed: [] };
      g[/bed/i.test(stage) ? 'inbed' : 'asleep'].push([+s, +e]);
      continue;
    }
    const date = type && toYmd(parts[1]);
    const m = date && parts.slice(2).join(' ').match(/(-?\d+(?:[.,]\d+)?)\s*([a-zA-Z%]*)/);
    if (!m) continue;
    let v = parseFloat(m[1].replace(',', '.'));
    const unit = (m[2] || '').toLowerCase(), metric = S.set.units === 'metric';
    if (type === 'weight') {
      if (unit === 'kg' && !metric) v *= 2.20462;
      else if (unit.startsWith('lb') && metric) v /= 2.20462;
      else if (unit === 'st') v = metric ? v * 14 / 2.20462 : v * 14;
      v = U.r1(v);
    }
    if (type === 'fat' && v <= 1) v *= 100;
    ((days[date] ||= {})[type] ||= []).push(v);
    counts[type] = (counts[type] || 0) + 1;
    n++;
  }
  for (const [d, g] of Object.entries(segs)) {
    const ms = g.asleep.length ? union(g.asleep) : union(g.inbed);
    if (ms <= 0) continue;
    (days[d] ||= {}).sleep = [U.r1(ms / 36e5)];
    counts.sleep = (counts.sleep || 0) + 1;
    n++;
  }
  return { days, counts, n };
}
async function finishHealth({ days, n }) {
  await commit(() => ({
    put: Object.entries(days).map(([date, t]) => {
      const id = 'h-' + date, r = { ...(find(id) || { id, type: 'health', date }) };
      for (const [k, vs] of Object.entries(t)) r[k] = k === 'weight' ? vs.at(-1) : U.r1(U.avg(vs));
      return r;
    }),
    set: d => { d.healthSync = U.today(); }
  }));
  rerender();
  toast(`Imported ${U.plural(n, 'reading')} from Apple Health`, null, null, 3000);
}
function healthSheet(res) {
  if (res.n) {
    sheet('From Apple Health', `<p>Found:</p><ul>${Object.entries(res.counts).map(([k, v]) => `<li>${k === 'sleep' ? U.plural(v, 'night of sleep', 'nights of sleep') : U.plural(v, HN[k] + ' reading')}</li>`).join('')}</ul>
      <p class="sm mut">Covering ${U.plural(Object.keys(res.days).length, 'day')}. Readings already in Bloom for those days are updated, not doubled.</p>`, () => finishHealth(res), { saveLabel: 'Import' });
  } else {
    sheet('Paste from Apple Health', `<p class="sm">Bloom didn't find Health readings on the clipboard. Run the shortcut again, or long-press the box below and choose Paste.</p>${F.area('t', 'Health data', '', 'style="min-height:30vh" placeholder="weight;2026-12-20;172.4 lb"')}`, async fd => {
      const r = parseHealth(fd.get('t'));
      if (!r.n) { toast('No readings found in that text'); return false; }
      await finishHealth(r);
    }, { saveLabel: 'Import' });
  }
}
// Must be called straight from a tap so iPhone allows the clipboard read.
export async function healthPaste() {
  let txt = '';
  try { txt = await navigator.clipboard.readText(); } catch { }
  healthSheet(parseHealth(txt));
}
export function runShortcut() {
  S.ui.hwait = Date.now();
  location.href = 'shortcuts://run-shortcut?name=' + encodeURIComponent(SHORTCUT);
}
export function vHealth() {
  const s = S.set, hl = L('health'), first = !hl.length;
  const step = (n, h, p) => `<li style="margin-top:14px"><b>${h}</b>${p ? `<p class="sm" style="margin-top:4px">${p}</p>` : ''}</li>`;
  return `${top('Apple Health', 'more')}
    <div class="wrap stack" style="margin-top:8px">
      <p>${s.healthSync ? `Last synced <b>${U.rel(s.healthSync)}</b>, with ${U.plural(hl.length, 'day')} of readings in Bloom.` : 'Bring in your weight, blood pressure, resting heart rate, body fat and sleep.'}</p>
      <button class="btn wide" data-a="hrun">1. Get my Health data</button>
      <button class="btn soft wide" data-a="hpaste">2. Paste it into Bloom</button>
      <p class="sm mut">Step 1 opens Shortcuts. When it's done, tap "◀ Bloom" at the top left to come back, then paste. iPhone only lets App Store apps read Health directly, so a shortcut copies the readings for you. Nothing goes anywhere else.</p>
      <details ${first ? 'open' : ''} class="card"><summary class="lnk">One-time setup: build the shortcut</summary>
        <ol style="padding-left:20px;margin:6px 0 0">
          ${step(1, 'Open Shortcuts, tap +, and name the shortcut exactly:', `<b>${SHORTCUT}</b> (tap the name at the top to rename it).`)}
          ${step(2, 'Add six "Find Health Samples" actions, one for each of:', '<b>Weight</b>, <b>Blood Pressure Systolic</b>, <b>Blood Pressure Diastolic</b>, <b>Resting Heart Rate</b>, <b>Body Fat Percentage</b>, <b>Sleep Analysis</b>.<br>In each, tap <b>Add Filter</b> and set <b>Start Date · is in the last · 14 days</b>. Skip any type you don\'t track.')}
          ${step(3, 'Add one "Text" action and type these headings, each on its own line, with the matching item under it:', `<code>weight dates</code> → Weight samples · Start Date<br><code>weight values</code> → Weight samples · Value<br><code>weight units</code> → Weight samples · Unit<br><code>sys dates</code> / <code>sys values</code> → Systolic samples<br><code>dia dates</code> / <code>dia values</code> → Diastolic samples<br><code>hr dates</code> / <code>hr values</code> → Resting Heart Rate samples<br><code>fat dates</code> / <code>fat values</code> → Body Fat samples<br><code>sleep starts</code> → Sleep samples · Start Date<br><code>sleep ends</code> → Sleep samples · End Date<br><code>sleep stages</code> → Sleep samples · Value`)}
          ${step(4, 'How to put an item under a heading:', 'Tap the empty line, tap <b>Select Variable</b>, and tap the output of the right Find Health Samples action. Then tap the blue bubble you just added and pick <b>Start Date</b>, <b>End Date</b>, <b>Value</b> or <b>Unit</b>. For dates, also set the format to <b>ISO 8601</b>, and for sleep turn on <b>Include ISO 8601 Time</b>.')}
          ${step(5, 'Add "Copy to Clipboard".', '')}
          ${step(6, 'Add "Show Notification" saying something like:', '"Copied. Tap ◀ Bloom at the top left, then Paste."')}
          ${step(7, 'Tap Done, then come back here and tap step 1.', 'The first time, Shortcuts asks to read Health. Tap Allow. Sync at least every two weeks so nothing is missed. Bloom never doubles up readings.')}
        </ol>
        <p class="xs mut" style="margin-top:12px">There are no "Repeat" actions in this version, so it runs in a second or two. Bloom matches each date to its value by order and converts kg and lb to your units.</p></details>
    </div>`;
}
