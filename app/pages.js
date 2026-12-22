// Secondary screens: More, Medications, Labs, Appointments, Milestones, Summary, Reminders, Settings, Setup.
import { DB } from './db.js';
import * as U from './util.js';
import { makePin } from './lock.js';
import { tidy } from './backup.js';
import { DATA_VERSION } from './migrate.js';
import { flower } from './views.js';
import {
  S, L, F, ICON, shown, item, cap, find, med, injMeds, pillMeds, vol, doseOn, nextChange, regimens, nextDue, dosesLeft, pillDaysLeft, vials, expired, onSchedule, adherence, reschedule, milestones, top, after, sheet, toast,
  commit, saveSet, saveFailed, rerender, DEF, INJ_NAMES, FREQ, SLOTS, WD, weekly, freqText, nextDueDay, LEVELS, wu, lu, shareOrDownload, sinceShot, clearDraft, monthMarks, arrivals, arrived, unread
} from './core.js';
import { labsDue, labNext, hairNext } from './care.js';
import { lightWeek } from './regrow.js';
import { changesStatus } from './changes.js';
import { paperStatus, peopleStatus } from './papers.js';
const { $, $$, esc } = U;

const GROUPS = [
  ['Your care', [['meds', 'Medications'], ['labs', 'Lab results'], ['appts', 'Appointments and questions'], ['summary', 'Summary for your doctor'], ['signs', 'When to get help']]],
  ['Your changes', [['goals', 'Goals'], ['changes', 'What changes when'], ['milestones', 'Milestones, recaps and letters'], ['voice', 'Voice recordings'], ['hair', 'Hair removal'], ['regrow', 'Hair regrowth'], ['sizes', 'Sizes']]],
  ['Your life', [['papers', 'Name and ID changes'], ['people', 'Who knows']]],
  ['Bloom', [['health', 'Apple Health'], ['reminders', 'Reminders'], ['settings', 'Settings and backup']]]
];
const FIXED = ['meds', 'labs', 'appts', 'summary', 'signs', 'reminders', 'settings']; // these always show
export function vMore() {
  const st = moreStatus(), dot = c => `<span class="dot ${c || 'off'}" role="img" aria-label="${DOTL[c] || ''}" ${c ? '' : 'aria-hidden="true"'}></span>`;
  const groups = GROUPS.map(([g, l]) => [g, l.filter(([h]) => shown(h))]).filter(g => g[1].length), gone = (S.set.hide || []).length;
  return `${top('More')}<div class="wrap"><label class="it chev first">${dot()}<span class="grow"><b>Import a file</b><small>Labs or medications Claude prepared for you</small></span><input type="file" accept=".json,application/json" id="importfile" class="vh"></label>
    ${groups.map(([g, items]) => `<section class="sec"><h2>${g}</h2>${items.map(([h, t]) => item(t, st[h] ? esc(st[h][1]) : '', { href: '#' + h, pre: dot(st[h]?.[0]), cls: 'chev' })).join('')}</section>`).join('')}
    <button class="lnk" style="margin-top:10px" data-a="pages">Choose what shows here${gone ? ` (${gone} hidden)` : ''}</button>
    <p class="xs mut legend" style="margin-top:16px">${dot('g')} Up to date ${dot('y')} Due soon ${dot('r')} Needs attention</p>
    <p class="xs mut" style="margin-top:10px">Everything is stored on this phone only. Bloom isn't able to send it anywhere.</p></div>`;
}
// Pages that aren't used can leave More. Their entries stay in the Journal and in backups.
export function pagesForm() {
  const can = GROUPS.map(([g, l]) => [g, l.filter(([h]) => !FIXED.includes(h))]).filter(g => g[1].length);
  sheet('Choose your pages', `<p>Untick what you don't use. It also leaves Today and the Add list. Nothing you've logged is deleted, and you can bring a page back here.</p>
    ${can.map(([g, l]) => `<fieldset><legend>${g}</legend>${l.map(([h, t]) => `<label class="row pick"><input type="checkbox" class="cb" name="pg" value="${h}" ${shown(h) ? 'checked' : ''}> <span>${t}</span></label>`).join('')}</fieldset>`).join('')}
    <p class="hint">Your care, reminders and settings always show.</p>`, async fd => {
    const on = fd.getAll('pg'), hide = can.flatMap(g => g[1].map(x => x[0])).filter(h => !on.includes(h));
    await saveSet(d => { if (hide.length) d.hide = hide; else delete d.hide; }); S.ui.jf = 'all'; rerender(); toast('Saved');
  });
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
  // labs: green until the next ones are due, yellow for 3 months after, then red. Without a reminder, 3 and 6 months
  const lab = L('lab')[0], due = labsDue();
  if (lab) out.labs = [!due ? age(lab.date, 90, 180) : due.booked ? 'g' : age(due.date, 0, 90), `Last results ${ago(lab.date)}${due?.booked ? `, next booked ${U.fmt(due.booked.date)}` : due ? `, next due ${U.fmt(due.date)}` : ''}`];
  // appointments: something booked is green; otherwise ages from the last visit
  const ap = L('appt'), next = ap.filter(a => a.date >= t).pop(), last = ap.find(a => a.date < t);
  if (next) out.appts = ['g', `Next ${U.fmt(next.date)}`];
  else if (last) out.appts = [U.diff(last.date, t) <= 90 ? 'y' : 'r', `Nothing booked, last ${U.fmt(last.date)}`];
  // Apple Health: last sync. Green within 2 days, yellow within a week
  const h = L('health')[0];
  if (h) out.health = [age(h.date, 2, 7), `Latest reading ${ago(h.date)}`];
  const gs = L('goal').filter(g => !g.reached && !g.paused).length;
  if (gs) out.goals = ['', `${gs} in progress`];
  out.signs = ['', 'Warning signs, and who to call']; out.changes = ['', changesStatus()]; out.papers = ['', paperStatus()]; out.people = ['', peopleStatus()]; out.sizes = ['', 'Bra size, clothes and shoes'];
  const v = L('voice')[0], hr = hairNext().find(x => U.diff(x.date, t) <= 28), hl = L('hair')[0];
  if (v) out.voice = ['', `Last one ${ago(v.date)}`];
  if (hl) out.hair = ['', hr ? `Next around ${U.fmt(hr.date)}` : `Last session ${ago(hl.date)}`];
  out.regrow = ['', s.regrow ? `Red light, ${lightWeek()}` : 'Red light therapy and photos'];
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
    ${labNext()}
    ${labs.length ? `<section class="sec"><h2>By date</h2>${labs.map(r => item(U.fmt(r.date, { wd: 1, year: 1 }), [[r.date < S.set.startDate ? 'Before starting' : sinceShot(r.date) && cap(sinceShot(r.date).text), r.timing && esc(r.timing)].filter(Boolean).join(', '), defs.filter(d => r.vals?.[d.k] != null).map(d => `${esc(d.l)} ${esc(r.vals[d.k])}`).join(', ')].filter(Boolean).join('<br>'), { a: 'edit', data: `data-id="${r.id}"`, cls: 'chev' })).join('')}</section>` : ''}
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
// A flower for every month since the start date. It grows with time alone, so there's nothing to keep up with.
// Full years fold away, except in the month after they're completed.
function garden(t) {
  const start = S.set.startDate, done = monthMarks(t).length, year = Math.floor(done / 12), begun = t >= start;
  const from = U.addMonths(start, done), to = U.addMonths(start, done + 1), left = U.diff(t, to), open = begun ? Math.max(1, Math.round(U.diff(from, t) / U.diff(from, to) * 7)) : 0;
  const bud = k => {
    const now = k === done + 1, tap = k <= done || k === 1, tag = tap ? 'button' : 'div';
    return `<${tag} class="bud ${k <= done || now && begun ? '' : 'later'}" ${tap ? `type="button" data-a="recap" data-m="${k <= done ? k : 0}"` : ''}><span class="flower">${flower(7, k <= done ? 7 : now ? open : 0, '')}</span><b>Month ${k}</b><small>${k <= done ? 'See recap' : now && begun ? `${U.plural(left, 'day')} to go` : U.fmt(U.addMonths(start, k))}</small></${tag}>`;
  };
  const beds = (a, n) => `<div class="beds">${Array.from({ length: n }, (_, i) => bud(a + i + 1)).join('')}</div>`, here = done - year * 12;
  return `<div class="garden"><div class="wrap"><p>${begun ? `A flower for every month since ${U.fmt(start, { long: 1 })}.` : `A flower for every month, starting ${U.fmt(start, { long: 1 })}.`}</p>
    ${year ? `<h2>Year ${year + 1}</h2>` : ''}${beds(year * 12, Math.min(12, Math.max(6, Math.ceil((here + 1) / 3) * 3)))}
    ${Array.from({ length: year }, (_, i) => year - 1 - i).map(y => `<details ${!here && y === year - 1 ? 'open' : ''}><summary>Year ${y + 1}, 12 flowers</summary>${beds(y * 12, 12)}</details>`).join('')}</div></div>`;
}
export function vMilestones() {
  const t = U.today(), ms = milestones().filter((m, i, a) => m.date <= t || a.findIndex(x => x.date > t) >= i - 2);
  const fs = L('first'), ls = L('letter');
  return `${top('Milestones', 'more')}${garden(t)}
    <div class="wrap">
    <section class="sec"><div class="gh"><h2>Letters to yourself</h2><button class="lnk" data-a="letternew">Write one</button></div>${ls.length ? ls.map(l => item(`Written ${U.fmt(l.date, { year: 1 })}`, unread(l) ? 'Ready to open' : arrived(l) ? 'Opened' : `Sealed until ${U.fmt(arrivals(l)[0].date, { year: 1 })}`, { a: 'letter', data: `data-id="${l.id}"`, cls: 'chev' })).join('') : '<p class="empty">Write to the person you\'ll be. Bloom brings your letter back at 3, 6 and 12 months.</p>'}</section>
    <section class="sec"><div class="gh"><h2>Firsts</h2><button class="lnk" data-a="first">Add one</button></div>${fs.length ? fs.map(f => item(esc(f.title), [`${U.fmt(f.date, { wd: 1 })}, ${U.dayLabel(S.set.startDate, f.date).toLowerCase()}`, f.note && esc(f.note)].filter(Boolean).join('<br>'), { a: 'edit', data: `data-id="${f.id}"`, cls: 'chev' })).join('') : '<p class="empty">The small moments are the ones you\'ll want to remember: the first time a stranger gets it right, the first time you catch yourself in a mirror and smile. Save them here.</p>'}</section>
    <section class="sec"><h2>Your timeline</h2>${ms.map(m => `<div class="ms ${m.date <= t ? 'done' : ''}"><span class="d"></span><div><b>${m.label}</b><p class="xs mut">${U.fmt(m.date, { wd: 1, year: 1 })}</p></div><span class="sm ${m.date <= t ? 'mut' : 'b'}">${m.date <= t ? 'Reached' : U.rel(m.date)}</span></div>`).join('')}${shown('changes') ? '<a class="lnk out" href="#changes">See what usually changes when</a>' : ''}</section>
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
  if (r.check) ev('checkin', U.today(), r.checkAt || '21:00', 'FREQ=DAILY', r.discreet ? 'Bloom' : 'Daily check-in', 'One tap in Bloom.');
  for (const m of injMeds()) {
    const { dose, interval } = doseOn(m);
    let d = nextDue(m); if (d < U.today()) d = U.today();
    ev('inj-' + m.id, d, r.inj || '19:00', `FREQ=DAILY;INTERVAL=${interval}`, r.discreet ? 'Bloom' : `Injection day, ${dose} mg`, 'Open Bloom to log it.');
  }
  const BYDAY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
  if (r.pills) for (const m of pillMeds()) m.slots.forEach(sl => ev(`pill-${m.id}-${sl}`.replace(/\s/g, ''), nextDueDay(m), r[sl] || '09:00', weekly(m) ? `FREQ=WEEKLY;BYDAY=${m.days.map(d => BYDAY[d]).join(',')}` : 'FREQ=DAILY', r.discreet ? 'Bloom' : `${m.name} (${sl.toLowerCase()})`, 'Tap the pill in Bloom once taken.'));
  if (r.light && s.regrow) ev('light', nextDueDay(s.regrow), r.lightAt || '20:00', `FREQ=WEEKLY;BYDAY=${s.regrow.days.map(d => BYDAY[d]).join(',')}`, r.discreet ? 'Bloom' : 'Red light therapy', 'Tick it in Bloom once it\'s done.');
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
        await saveSet(d => { d.remind.inj = f.inj.value; slots.forEach(sl => d.remind[sl] = f['t_' + sl].value); d.remind.pills = f.pills.checked; d.remind.discreet = f.discreet.checked; d.remind.check = f.check.checked; d.remind.checkAt = f.checkAt.value; if (f.light) { d.remind.light = f.light.checked; d.remind.lightAt = f.lightAt.value; } });
        link();
      } catch (e) { saveFailed(e); }
    });
    link();
    $('#icslink').onclick = () => { saveSet(d => { d.remind.made = U.today(); }).catch(console.error); };
  });
  const box = (n, l) => `<label class="row"><input type="checkbox" class="cb" name="${n}" ${r[n] ? 'checked' : ''}> ${l}</label>`;
  return `${top('Reminders', 'more')}
    <div class="wrap stack" style="margin-top:8px">
      <p>Bloom puts repeating reminders in your iPhone Calendar. They alert you even when Bloom is closed.</p>
      <form id="remf" class="stack">
        ${F.time('inj', 'Time on shot days', r.inj)}
        ${box('pills', 'Also remind me about pills')}
        <div class="grid2">${slots.map(sl => F.time('t_' + sl, `${sl} pills`, r[sl] || '09:00')).join('')}</div>
        ${box('check', 'Also remind me to check in')}
        ${F.time('checkAt', 'Check-in', r.checkAt || '21:00')}
        ${s.regrow ? `${box('light', 'Also remind me about red light therapy')}${F.time('lightAt', 'Red light therapy', r.lightAt || '20:00')}` : ''}
        ${box('discreet', 'Private titles (just "Bloom")')}
      </form>
      <a id="icslink" class="btn wide" href="#">Add to Calendar</a>
      <button class="btn soft wide" data-a="icsfile">Share as a file instead</button>
      <p class="sm mut">Tap Add to Calendar, then "Add All". If your schedule changes, delete the old Bloom events in Calendar and add them again from here.</p>
    </div>`;
}
export const icsFile = async () => { if (await shareOrDownload(new File([ics()], 'bloom-reminders.ics', { type: 'text/calendar' })) !== false) await saveSet(d => { d.remind.made = U.today(); }); };

// ---------- settings ----------
export function vSettings() {
  const s = S.set;
  after(async () => {
    const e = await navigator.storage?.estimate?.().catch(() => null);
    const p = await navigator.storage?.persisted?.().catch(() => null);
    const el = $('#storeinfo');
    if (el) el.textContent = `${S.recs.length} entries, ${L('photo').length} photos${L('voice').length ? `, ${U.plural(L('voice').length, 'recording')}` : ''}${e ? `, about ${(e.usage / 1048576).toFixed(1)} MB` : ''}${p ? '. iPhone is keeping this storage safe from cleanup.' : '.'}`;
  });
  return `${top('Settings', 'more')}
    <div class="wrap">
    <section class="sec"><h2>Backup</h2>
      <p>${s.lastBackup ? `Last backup ${U.fmt(s.lastBackup, { year: 1 })}.` : 'No backup yet.'} Your journal lives only on this phone, so save a copy to iCloud Drive now and then. Photos and recordings are included.</p>
      <button class="btn wide" style="margin-top:14px" data-a="backup">Create backup</button>
      <label class="row" style="margin-top:10px"><input type="checkbox" class="cb" data-a="askbk" ${s.askBackup === false ? '' : 'checked'}> Remind me after each shot</label>
      <label class="it chev" style="margin-top:12px"><span class="grow"><b>Restore from a backup</b></span><input type="file" accept=".json,application/json" id="restore" class="vh"></label>
      <label class="it chev"><span class="grow"><b>Import a file</b><small>Adds entries without touching what's here</small></span><input type="file" accept=".json,application/json" id="importfile" class="vh"></label></section>
    <section class="sec"><h2>Privacy</h2>${item('Passcode', s.pin ? 'On. Bloom locks when you leave it for 30 seconds.' : 'Off', { a: 'pin', go: s.pin ? 'Change' : 'Turn on' })}${s.pin ? '<button class="lnk" data-a="pinoff">Turn off passcode</button>' : ''}</section>
    <section class="sec"><h2>What you track</h2>
      ${[['scales', 'Mood and mind scales'], ['symptoms', 'Symptoms'], ['areas', 'Body changes'], ['measures', 'Measurements']].map(([k, l]) => item(l, `${s[k].length} items`, { a: 'cust', data: `data-f="${k}"`, cls: 'chev' })).join('')}${item('Pages', s.hide?.length ? `${s.hide.length} hidden` : 'All of them show', { a: 'pages', cls: 'chev' })}</section>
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

// ---------- erase and import ----------
export function eraseForm() {
  sheet('Erase everything', `<p>This deletes every entry, photo and setting in Bloom on this phone. It can't be undone. Make a backup first if you might want it back.</p>${F.text('c', 'Type ERASE to confirm', '', 'required autocapitalize="characters"')}`, async fd => {
    if (fd.get('c').trim().toUpperCase() !== 'ERASE') { toast('Type ERASE to confirm'); return false; }
    await DB.write({ clear: true }); clearDraft(); location.hash = ''; location.reload();
  }, { saveLabel: 'Erase' });
}

// Merge-import: adds records from {app:'bloom-import', records:[...]} without replacing anything.
const IMPORTABLE = ['lab', 'appt', 'question', 'first', 'checkin', 'weekly', 'injection', 'regimen', 'health'];
export async function importForm(file) {
  if (!file) return;
  let data;
  try { data = JSON.parse(await file.text()); } catch { toast("Couldn't read that file"); return; }
  const recs = (Array.isArray(data?.records) ? data.records : []).filter(r => r && typeof r === 'object').map(r => tidy(r)).filter(r => IMPORTABLE.includes(r.type) && /^\d{4}-\d{2}-\d{2}$/.test(r.date || ''));
  const fresh = recs.filter(r => !(r.id && find(r.id)));
  const counts = {}; fresh.forEach(r => counts[r.type] = (counts[r.type] || 0) + 1);
  const names = { lab: 'lab result', appt: 'appointment', question: 'question', first: 'first', checkin: 'check-in', weekly: 'body check', injection: 'shot', regimen: 'dose change' };
  // add any lab tests the file uses that Bloom doesn't know yet
  const newLabs = tidy(Array.isArray(data?.labs) ? data.labs : [], 'labs').filter(d => d?.k && !S.set.labs.some(x => x.k === d.k));
  // medications: add ones Bloom doesn't have; for ones it has, show the file's details to compare
  const { add: newMeds, check } = importMeds(data?.meds);
  if (!fresh.length && !newLabs.length && !newMeds.length && !check.length) { toast('Nothing new to import'); return; }
  const li = a => `<ul>${a.map(x => `<li>${x}</li>`).join('')}</ul>`;
  const body = (fresh.length || newMeds.length ? `<p>This adds:</p>${li([...Object.entries(counts).map(([t, n]) => t === 'health' ? `${n === 1 ? 'A day' : `${n} days`} of Apple Health readings` : U.plural(n, names[t])), ...newMeds.map(m => `${esc(m.name)} <span class="mut">(${esc(medLine(m))})</span>`)])}` : '')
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
  sheet('Passcode', `<p class="sm">Pick 4 to 6 digits. This keeps someone holding your unlocked phone out of Bloom. The files themselves are protected by your iPhone passcode.</p><p class="sm">If you forget it, the only way back in is to delete Bloom and restore a backup, so keep your backups current.</p>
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
  const s = S.set, inj = s.meds.find(m => m.kind === 'injection');
  const row = i => `<div class="card stack" data-pill="${i}"><div class="grid2">${F.text('pn' + i, 'Name')}${F.text('ps' + i, 'Strength', '', 'placeholder="50 mg"')}</div>${F.sel('pf' + i, 'How often', FREQ.filter(f => f[0] !== 7), 1)}</div>`;
  after(() => {
    const f = $('#setupf');
    $('#addpill').onclick = () => { const n = $$('[data-pill]').length; $('#pills').insertAdjacentHTML('beforeend', row(n)); $(`[name=pn${n}]`).focus(); };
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
            $$('[data-pill]').forEach((_, i) => {
              const name = fd.get('pn' + i).trim(); if (!name) return;
              const m = { id: U.uid() + i, kind: 'pill', name, strength: fd.get('ps' + i).trim(), slots: SLOTS[+fd.get('pf' + i)], perDose: 1, stock: null, refillAt: 7, active: true };
              d.meds.push({ ...m, sched: reschedule(m, U.today()) });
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
        ${F.text('iname', 'Medication', inj.name, 'list="injlist" required placeholder="Name on the vial"')}<datalist id="injlist">${INJ_NAMES.map(n => `<option value="${n}">`).join('')}</datalist>
        <div class="grid2">${F.num('conc', 'Strength (mg/mL)', inj.conc, 'required placeholder="on the vial"')}${F.num('dose', 'Dose (mg)', inj.dose, 'required')}</div>
        ${F.num('interval', 'Every how many days?', inj.interval, 'required min="1" max="365" step="1" inputmode="numeric"')}
        <p class="hint">The vial label says the strength, like "20 mg/mL" or "40 mg/mL". Bloom uses it to work out how many mL to draw. You can change your dose later and Bloom keeps the history.</p>
      </div>
      <div class="formsec"><h2>Pills</h2>
        <p class="hint">Any pills you'd like to tick off each day. You can add more, with pill counts and refills, later.</p>
        <div id="pills"></div><button type="button" class="btn soft wide" id="addpill">Add a pill</button>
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
