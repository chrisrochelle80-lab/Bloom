// Secondary screens: More, Medications, Labs, Appointments, Milestones, Summary, Reminders, Settings, Setup.
import { DB } from './db.js';
import * as U from './util.js';
import {
  S, L, F, find, med, injMeds, pillMeds, vol, nextDue, dosesLeft, pillDaysLeft, vials, milestones, top, after, sheet, toast,
  put, saveSet, rerender, DEF, INJ_NAMES, FREQ, SLOTS, WD, weekly, freqText, dosesExpected, nextDueDay, LEVELS, wu, lu, shareOrDownload, standalone, closeSheet
} from './core.js';
const { $, $$, esc } = U;

export function vMore() {
  const st = moreStatus();
  const items = [
    ['meds', 'Medications and supplies', 'Doses, vials, pill counts, refills'],
    ['labs', 'Lab results', 'Levels over time and your targets'],
    ['appts', 'Appointments and questions', 'Visits, and questions to bring'],
    ['milestones', 'Milestones and firsts', 'Anniversaries and moments to keep'],
    ['summary', 'Summary for your doctor', 'One page to share at appointments'],
    ['health', 'Apple Health', 'Bring in weight, blood pressure, heart rate, sleep'],
    ['reminders', 'Reminders', 'Add dose reminders to Calendar'],
    ['settings', 'Settings and backup', 'Passcode, check-in items, backup']
  ];
  const dot = c => `<span class="dot ${c || 'off'}" role="img" aria-label="${DOTL[c] || 'No status'}"></span>`;
  const line = (k, d) => `<p class="xs mut">${st[k] ? `<b class="st ${st[k][0]}">${esc(st[k][1])}</b> · ` : ''}${d}</p>`;
  return `${top('More')}<div class="wrap"><div class="list" style="margin-top:8px">
      <label class="chev">${dot()}<div><b>Import a file</b><p class="xs mut">Add labs or medications Claude prepared for you</p></div><input type="file" accept=".json,application/json" id="importfile" hidden></label>${items.map(([h, t, d]) => `<a class="chev" href="#${h}">${dot(st[h]?.[0])}<div><b>${t}</b>${line(h, d)}</div></a>`).join('')}</div>
    <p class="xs mut legend" style="margin-top:14px">${dot('g')} Up to date ${dot('y')} Due soon ${dot('r')} Needs attention</p>
    <p class="sm mut" style="margin-top:14px">Everything in Bloom is stored on this phone only. Nothing is sent anywhere. Back up from Settings so you never lose it.</p></div>`;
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
  else if (last) out.appts = [U.diff(last.date, t) <= 90 ? 'y' : 'r', `Nothing booked · last ${U.fmt(last.date)}`];
  // Apple Health: last sync. Green within 2 days, yellow within a week
  const h = L('health')[0];
  if (h) out.health = [age(h.date, 2, 7), `Latest ${ago(h.date)}`];
  // backup: green within 2 weeks, yellow within a month
  if (s.lastBackup) out.settings = [age(s.lastBackup, 14, 30), `Backed up ${ago(s.lastBackup)}`];
  else if (S.recs.length) out.settings = ['r', 'No backup yet'];
  return out;
}

// ---------- medications ----------
export function vMeds() {
  const t = U.today();
  const injCards = S.set.meds.filter(m => m.kind === 'injection').map(m => {
    const v = vol(m, m.dose), dl = dosesLeft(m), vs = vials(m.id);
    const regs = L('regimen').filter(r => r.medId === m.id);
    return `<div class="card ${m.active === false ? 'line' : ''}">
      <div class="row sb"><div><h3>${esc(m.name || 'Injection')}</h3><p class="sm mut">${m.dose ?? '?'} mg every ${m.interval} days${m.conc ? ` · ${m.conc} mg/mL · draw ${v} mL` : ''}${m.active === false ? ' · stopped' : ''}</p></div><button class="btn sm soft" data-a="med" data-id="${m.id}">Edit</button></div>
      ${m.active !== false ? `<p class="sm" style="margin-top:8px">Next due <b>${U.fmt(nextDue(m), { wd: 1 })}</b></p>` : ''}
      <h3 style="margin-top:16px;font-size:15px">Vials</h3>
      ${vs.length ? vs.map(x => `<button data-a="vial" data-id="${x.id}" style="display:block;width:100%;text-align:left;background:none;border:0;padding:10px 0;color:inherit"><div class="row sb"><span class="sm">${x.lot ? 'Lot ' + esc(x.lot) + ' · ' : ''}opened ${U.fmt(x.date)}${x.exp ? ` · exp ${U.fmt(x.exp)}` : ''}</span><b class="sm nowrap">${U.r2(x.remainMl)} / ${x.totalMl} mL</b></div><div class="meter ${x.remainMl / x.totalMl < .2 ? 'low' : ''}"><i style="width:${Math.min(100, x.remainMl / x.totalMl * 100)}%"></i></div></button>`).join('') : '<p class="sm mut">No vial tracked yet.</p>'}
      ${dl != null ? `<p class="sm" style="margin-top:6px">About <b>${U.plural(dl, 'dose')}</b> left${dl > 0 ? `, enough until around <b>${U.fmt(U.add(nextDue(m), (dl - 1) * m.interval))}</b>` : ''}.</p>` : ''}
      <button class="btn sm soft" style="margin-top:10px" data-a="addvial" data-med="${m.id}">+ Add vial</button>
      ${regs.length ? `<details style="margin-top:14px"><summary class="sm b">Dose history (${regs.length})</summary>${regs.map(r => `<p class="sm" style="margin-top:6px">${U.fmt(r.date)} · ${r.dose} mg every ${r.interval} days</p>`).join('')}</details>` : ''}
    </div>`;
  }).join('');
  const pillCards = S.set.meds.filter(m => m.kind === 'pill').map(m => {
    const d = pillDaysLeft(m);
    return `<div class="card ${m.active === false ? 'line' : ''}"><div class="row sb"><div><h3>${esc(m.name)}</h3><p class="sm mut">${esc(m.strength || '')} · ${freqText(m)}${m.perDose > 1 ? ` · ${m.perDose} per dose` : ''}${m.note ? ` · ${esc(m.note)}` : ''}${m.active === false ? ' · stopped' : ''}</p></div><button class="btn sm soft" data-a="med" data-id="${m.id}">Edit</button></div>
      <div class="row sb" style="margin-top:10px"><p class="sm">${m.stock != null ? `<b>${m.stock}</b> on hand${d != null && m.slots.length ? ` · about ${U.plural(d, 'day')}` : ''}` : '<span class="mut">Not counting pills</span>'}</p><button class="btn sm pk" data-a="refill" data-id="${m.id}">+ Refill</button></div></div>`;
  }).join('');
  const sup = S.set.supplies.map(x => `<div class="row sb" style="padding:10px 0;border-top:1px solid var(--line)"><button data-a="supply" data-id="${x.id}" style="background:none;border:0;text-align:left;color:inherit;padding:0" class="grow"><b>${esc(x.name)}</b><p class="xs mut">${x.perInj} per injection</p></button>
    ${x.count != null ? `<div class="row" style="gap:6px;flex-wrap:nowrap"><button class="btn sm soft" data-a="sup" data-id="${x.id}" data-d="-1" aria-label="One less">−</button><b style="min-width:2.5em;text-align:center">${x.count}</b><button class="btn sm soft" data-a="sup" data-id="${x.id}" data-d="1" aria-label="One more">+</button></div>` : `<button class="btn sm soft" data-a="supply" data-id="${x.id}">Count</button>`}</div>`).join('');
  return `${top('Medications', 'more', '<button class="btn em sm" data-a="med">+ Add</button>')}
    <div class="wrap stack" style="margin-top:8px">${injCards}${pillCards}
      <div class="card"><div class="row sb"><h3>Injection supplies</h3><button class="lnk" data-a="supply">+ Add</button></div><p class="xs mut" style="margin-bottom:6px">Counts go down automatically each time you log an injection.</p>${sup}</div>
    </div>`;
}

// ---------- labs ----------
export function vLabs() {
  const labs = L('lab'), defs = S.set.labs;
  const latest = defs.map(d => { const r = labs.find(x => x.vals?.[d.k] != null); return r ? { d, v: r.vals[d.k], date: r.date } : null; }).filter(Boolean);
  const status = (d, v) => d.lo != null && v < d.lo ? ['below', 'down'] : d.hi != null && v > d.hi ? ['above', 'down'] : (d.lo != null || d.hi != null) ? ['in range', 'up'] : ['', ''];
  return `${top('Lab results', 'more', '<button class="btn em sm" data-a="labadd">+ Add</button>')}
    <div class="wrap">
    ${latest.length ? `<section class="sec" style="margin-top:12px"><h2>Latest</h2><table class="cmpt"><tr><th>Test</th><th style="text-align:right">Result</th><th style="text-align:right">Target</th></tr>
      ${latest.map(({ d, v, date }) => { const [w, c] = status(d, v); return `<tr><td>${esc(d.l)}<br><span class="xs mut">${U.fmt(date)}</span></td><td class="n"><b>${v}</b> <span class="xs mut">${esc(d.u)}</span><br><span class="xs ${c}">${w}</span></td><td class="n mut">${d.lo ?? ''}${d.lo != null || d.hi != null ? '–' : ''}${d.hi ?? ''}</td></tr>`; }).join('')}</table></section>` : `<div class="card pk" style="margin-top:12px"><h3>No results yet</h3><p class="sm">When you get bloodwork back, add it here to track your levels over time. Ask your provider which numbers they're aiming for and add those as targets.</p></div>`}
    <button class="btn soft wide" style="margin-top:16px" data-a="labdefs">Edit tests and target ranges</button>
    ${labs.length ? `<section class="sec"><h2>History</h2>${labs.map(r => `<button class="ent" data-a="edit" data-id="${r.id}"><span class="tag ln">Lb</span><div class="body"><b>${U.fmt(r.date, { wd: 1 })}${r.timing ? ` · ${esc(r.timing)}` : ''}</b><p>${defs.filter(d => r.vals?.[d.k] != null).map(d => `${esc(d.l)} ${r.vals[d.k]}`).join(' · ')}</p></div></button>`).join('')}</section>` : ''}
    </div>`;
}
export function labDefsForm() {
  const defs = S.set.labs;
  const row = (d, i) => `<div class="area"><div class="grid2">${F.text('l' + i, 'Test', d.l)}${F.text('u' + i, 'Unit', d.u)}</div><div class="grid2" style="margin-top:8px">${F.num('lo' + i, 'Target low', d.lo)}${F.num('hi' + i, 'Target high', d.hi)}</div><input type="hidden" name="k${i}" value="${esc(d.k)}"></div>`;
  const body = `<p class="hint">Use the target ranges your provider gives you. Clear a test's name to remove it.</p>${defs.map(row).join('')}${row({ k: '', l: '', u: '', lo: null, hi: null }, defs.length)}`;
  sheet('Tests and targets', body, async fd => {
    const out = [];
    for (let i = 0; i <= defs.length; i++) {
      const l = (fd.get('l' + i) || '').trim(); if (!l) continue;
      out.push({ k: fd.get('k' + i) || 'x' + U.uid(), l, u: (fd.get('u' + i) || '').trim(), lo: U.num(fd.get('lo' + i)), hi: U.num(fd.get('hi' + i)) });
    }
    S.set.labs = out; await saveSet(); rerender(); toast('Saved');
  });
}

// ---------- appointments ----------
export function vAppts() {
  const t = U.today(), qs = L('question');
  const open = qs.filter(q => !q.done), done = qs.filter(q => q.done);
  const ap = L('appt'), up = ap.filter(a => a.date >= t).reverse(), past = ap.filter(a => a.date < t);
  const appt = a => `<button class="ent" data-a="edit" data-id="${a.id}"><span class="tag ln">Dr</span><div class="body"><b>${esc(a.kind)} · ${U.fmt(a.date, { wd: 1 })}${a.time ? ' ' + U.fmtTime(a.time) : ''}</b><p>${esc(a.provider || '')}${a.notes ? `<br>${esc(a.notes.slice(0, 200))}` : ''}</p></div></button>`;
  return `${top('Appointments', 'more', '<button class="btn em sm" data-a="apptadd">+ Add</button>')}
    <div class="wrap">
    <section class="sec" style="margin-top:12px"><h2>Questions to ask</h2>
      <form class="row" id="qadd" style="flex-wrap:nowrap"><label class="f grow"><input name="q" placeholder="Add a question…" aria-label="New question" autocomplete="off"></label><button class="btn em">Add</button></form>
      <div class="card" style="margin-top:12px;padding-block:4px">${open.length ? open.map(q => `<div class="q"><input type="checkbox" data-a="qdone" data-id="${q.id}" aria-label="Mark asked"><button data-a="edit" data-id="${q.id}" style="background:none;border:0;padding:0;text-align:left;color:inherit" class="grow">${esc(q.text)}<p class="xs mut">${U.fmt(q.date)}</p></button></div>`).join('') : '<p class="empty">Write questions down as they come up, then tick them off at your visit.</p>'}</div>
      ${done.length ? `<details style="margin-top:12px"><summary class="sm b">Asked (${done.length})</summary>${done.map(q => `<button class="ent" data-a="edit" data-id="${q.id}" style="margin-top:8px"><div class="body"><b>${esc(q.text)}</b><p>${esc(q.answer || 'No answer noted')}</p></div></button>`).join('')}</details>` : ''}
    </section>
    <section class="sec"><h2>Upcoming</h2>${up.length ? up.map(appt).join('') : '<p class="empty">Nothing scheduled.</p>'}</section>
    ${past.length ? `<section class="sec"><h2>Past</h2>${past.map(appt).join('')}</section>` : ''}
    </div>`;
}

// ---------- milestones ----------
export function vMilestones() {
  const t = U.today(), ms = milestones().filter((m, i, a) => m.date <= t || a.findIndex(x => x.date > t) >= i - 2);
  const fs = L('first');
  return `${top('Milestones', 'more', '<button class="btn em sm" data-a="first">+ A first</button>')}
    <div class="wrap">
    <section class="sec" style="margin-top:12px"><h2>Your HRT timeline</h2><div class="card" style="padding-block:6px">${ms.map(m => `<div class="ms ${m.date <= t ? 'done' : ''}"><span class="d"></span><div><b>${m.label}</b><p class="xs mut">${U.fmt(m.date, { wd: 1, year: 1 })}</p></div><span class="sm ${m.date <= t ? 'mut' : 'b'}">${m.date <= t ? 'Reached' : U.rel(m.date)}</span></div>`).join('')}</div></section>
    <section class="sec"><h2>Firsts</h2>${fs.length ? fs.map(f => `<button class="ent" data-a="edit" data-id="${f.id}"><span class="tag pk">1st</span><div class="body"><b>${esc(f.title)}</b><p>${U.fmt(f.date, { wd: 1 })} · Day ${U.diff(S.set.startDate, f.date) + 1}${f.note ? `<br>${esc(f.note)}` : ''}</p></div></button>`).join('') : '<div class="card pk"><p>The small moments are the ones you\'ll want to remember: the first time a stranger gets it right, the first time you catch yourself in a mirror and smile. Save them here.</p></div>'}</section>
    </div>`;
}

// ---------- summary for provider ----------
function buildSummary(from) {
  const s = S.set, t = U.today(), inR = r => r.date >= from && r.date <= t;
  const secs = [];
  secs.push({ h: 'Overview', rows: [['Name', s.name || '—'], ['HRT start', `${U.fmt(s.startDate, { year: 1 })} (day ${U.diff(s.startDate, t) + 1})`], ['Period covered', `${U.fmt(from, { year: 1 })} to ${U.fmt(t, { year: 1 })}`]] });
  secs.push({ h: 'Current medications', rows: s.meds.filter(m => m.active !== false).map(m => m.kind === 'injection' ? [m.name, `${m.dose} mg IM every ${m.interval} days (${m.conc} mg/mL, ${vol(m, m.dose)} mL)`] : [m.name, `${m.strength}, ${freqText(m).replace(/^./, c => c.toLowerCase())}`]) });
  const regs = L('regimen').filter(inR);
  if (regs.length) secs.push({ h: 'Dose changes', rows: regs.reverse().map(r => [U.fmt(r.date, { year: 1 }), `${med(r.medId)?.name || ''}: ${r.dose} mg every ${r.interval} days`]) });
  const inj = L('injection').filter(inR).reverse();
  if (inj.length) {
    let ok = 0, n = 0;
    for (let i = 1; i < inj.length; i++) { const m = med(inj[i].medId); if (inj[i].medId !== inj[i - 1].medId) continue; n++; if (U.diff(inj[i - 1].date, inj[i].date) <= (m?.interval || 7) + 1) ok++; }
    const pain = U.avg(inj.map(r => r.pain).filter(v => v != null));
    const re = {}; inj.forEach(r => (r.reactions || []).forEach(x => re[x] = (re[x] || 0) + 1));
    secs.push({ h: 'Injections', rows: [['Logged', String(inj.length)], ['On schedule', n ? `${ok} of ${n} intervals` : '—'], ['Sites', [...new Set(inj.map(r => r.site))].join(', ')], ['Average pain', pain != null ? `${U.r1(pain)} / 5` : '—'], ['Reactions', Object.entries(re).map(([k, v]) => `${k} ×${v}`).join(', ') || 'None noted']] });
  }
  const nd = U.diff(from < s.startDate ? s.startDate : from, t) + 1;
  const pstart = from < s.startDate ? s.startDate : from;
  const pills = pillMeds().filter(m => m.slots.length).map(m => { const got = S.recs.filter(r => r.type === 'pill' && r.medId === m.id && inR(r) && r.date >= s.startDate).length; return [m.name, `${got} of ${dosesExpected(m, pstart, t)} doses logged`]; });
  if (pills.length && nd > 0) secs.push({ h: 'Pills', rows: pills });
  const cis = L('checkin').filter(inR);
  if (cis.length) {
    const len = U.diff(from, t) + 1, pf = U.add(from, -len);
    const prev = L('checkin').filter(r => r.date >= pf && r.date < from);
    secs.push({ h: `Mood and wellbeing (${cis.length} check-ins, scale 1–5)`, rows: s.scales.map(x => {
      const a = U.avg(cis.map(c => c.scales?.[x.k]).filter(v => v != null)); if (a == null) return null;
      const b = U.avg(prev.map(c => c.scales?.[x.k]).filter(v => v != null));
      return [x.l, `${U.r1(a)}${b != null ? ` (previous period ${U.r1(b)})` : ''}`];
    }).filter(Boolean) });
    const sym = {}; cis.forEach(c => (c.symptoms || []).forEach(y => sym[y] = (sym[y] || 0) + 1));
    const sy = Object.entries(sym).sort((a, b) => b[1] - a[1]);
    if (sy.length) secs.push({ h: 'Symptoms reported', rows: sy.map(([k, v]) => [k, `${v} of ${cis.length} days`]) });
  }
  const body = [];
  const wts = [...L('checkin'), ...L('health'), ...L('weekly').map(w => ({ date: w.date, weight: w.meas?.weight }))].filter(r => r.weight != null && inR(r)).sort((a, b) => a.date.localeCompare(b.date));
  if (wts.length) body.push(['Weight', `${wts[0].weight} → ${wts.at(-1).weight} ${wu()}`]);
  const bp = [...cis, ...L('health').filter(inR)].filter(c => c.sys != null);
  const hrs = L('health').filter(h => h.hr != null && inR(h));
  const sls = L('health').filter(h => h.sleep != null && inR(h));
  if (sls.length) body.push(['Sleep', `average ${U.r1(U.avg(sls.map(h => h.sleep)))} hours a night (${sls.length} nights, Apple Health)`]);
  if (hrs.length) body.push(['Resting heart rate', `average ${Math.round(U.avg(hrs.map(h => h.hr)))} bpm (${hrs.length} days, Apple Health)`]);
  if (bp.length) body.push(['Blood pressure', `average ${Math.round(U.avg(bp.map(c => c.sys)))}/${Math.round(U.avg(bp.filter(c => c.dia != null).map(c => c.dia)) || 0)} (${bp.length} readings, lowest ${Math.min(...bp.map(c => c.sys))} top)`]);
  const wk = L('weekly').filter(inR).reverse();
  for (const m of s.measures) { const v = wk.filter(w => w.meas?.[m.k] != null); if (v.length) body.push([m.l, `${v[0].meas[m.k]} → ${v.at(-1).meas[m.k]} ${lu()}`]); }
  if (body.length) secs.push({ h: 'Body', rows: body });
  const lw = wk.at(-1);
  if (lw) { const ch = s.areas.filter(a => lw.areas?.[a.k]?.lvl > 0).map(a => [a.l, `${LEVELS[lw.areas[a.k].lvl]}${lw.areas[a.k].note ? ' – ' + lw.areas[a.k].note : ''}`]); if (ch.length) secs.push({ h: `Changes noticed (as of ${U.fmt(lw.date)})`, rows: ch }); }
  const labs = L('lab').filter(inR);
  if (labs.length) secs.push({ h: 'Lab results', rows: labs.flatMap(r => s.labs.filter(d => r.vals?.[d.k] != null).map(d => [`${U.fmt(r.date)} ${d.l}${r.timing ? ` (${r.timing})` : ''}`, `${r.vals[d.k]} ${d.u}`])) });
  const qs = L('question').filter(q => !q.done);
  if (qs.length) secs.push({ h: 'Questions', rows: qs.map((q, i) => [`${i + 1}.`, q.text]) });
  return secs;
}
export function vSummary() {
  const t = U.today(), s = S.set;
  const lastAppt = L('appt').find(a => a.date < t);
  const opts = [[s.startDate, 'Since starting'], [U.add(t, -29), 'Last 30 days'], [U.add(t, -89), 'Last 90 days']];
  if (lastAppt) opts.unshift([lastAppt.date, `Since last visit (${U.fmt(lastAppt.date)})`]);
  const from = S.ui.sumFrom || opts[0][0];
  const secs = buildSummary(from);
  S.ui.sumText = secs.map(x => `${x.h.toUpperCase()}\n${x.rows.map(([k, v]) => `- ${k}: ${v}`).join('\n')}`).join('\n\n');
  return `${top('Doctor summary', 'more')}
    <div class="wrap">
      <div class="noprint stack" style="margin-top:8px">${F.sel('sumfrom', 'Covering', opts, from, 'data-sum')}
        <div class="grid2"><button class="btn em" data-a="print">Print / save PDF</button><button class="btn soft" data-a="copysum">Copy as text</button></div></div>
      <div class="sum" style="margin-top:12px">${secs.map(x => `<h3>${esc(x.h)}</h3><table>${x.rows.map(([k, v]) => `<tr><th style="width:38%">${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</table>`).join('')}
      <p class="xs mut" style="margin-top:16px">Self-reported in Bloom on ${U.fmt(t, { year: 1 })}.</p></div>
    </div>`;
}

// ---------- reminders ----------
function ics() {
  const s = S.set, r = s.remind, lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Bloom//EN', 'CALSCALE:GREGORIAN'];
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const ev = (uid, date, time, rule, title, desc) => {
    const dt = date.replace(/-/g, '') + 'T' + time.replace(':', '') + '00';
    lines.push('BEGIN:VEVENT', `UID:${uid}@bloom`, `DTSTAMP:${stamp}`, `DTSTART:${dt}`, 'DURATION:PT10M', `RRULE:${rule}`, `SUMMARY:${title}`, `DESCRIPTION:${desc}`,
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${title}`, 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT');
  };
  for (const m of injMeds()) {
    let d = nextDue(m); if (d < U.today()) d = U.today();
    ev('inj-' + m.id, d, r.inj || '19:00', `FREQ=DAILY;INTERVAL=${m.interval || 7}`, s.remind.discreet ? 'Bloom' : `Injection day · ${m.dose} mg`, 'Open Bloom to log it.');
  }
  const BYDAY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
  if (s.remind.pills) for (const m of pillMeds()) m.slots.forEach(sl => ev(`pill-${m.id}-${sl}`, nextDueDay(m), r[sl] || '09:00', weekly(m) ? `FREQ=WEEKLY;BYDAY=${m.days.map(d => BYDAY[d]).join(',')}` : 'FREQ=DAILY', s.remind.discreet ? 'Bloom' : `${m.name} (${sl.toLowerCase()})`, 'Tap the pill in Bloom once taken.'));
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}
export function vReminders() {
  const s = S.set, r = s.remind;
  const slots = [...new Set(pillMeds().flatMap(m => m.slots))];
  after(() => {
    const f = $('#remf'); if (!f) return;
    const upd = async () => {
      r.inj = f.inj.value; slots.forEach(sl => r[sl] = f['t_' + sl].value); r.pills = f.pills.checked; r.discreet = f.discreet.checked;
      $('#icslink').href = 'data:text/calendar;charset=utf-8,' + encodeURIComponent(ics());
      await saveSet();
    };
    f.addEventListener('input', upd); f.addEventListener('change', upd); upd();
  });
  return `${top('Reminders', 'more')}
    <div class="wrap stack" style="margin-top:8px">
      <div class="card pk"><p>Web apps on iPhone can't send their own notifications without a server, so Bloom puts repeating reminders in your Calendar instead. They're ordinary Calendar alerts, so they work even when Bloom is closed.</p></div>
      <form id="remf" class="stack" onsubmit="return false">
        ${F.time('inj', 'Injection reminder time', r.inj)}
        <label class="row"><input type="checkbox" name="pills" ${r.pills ? 'checked' : ''} style="width:24px;height:24px;accent-color:var(--em)"> Also remind me about pills</label>
        <div class="grid2">${slots.map(sl => F.time('t_' + sl, `${sl} pills`, r[sl] || '09:00')).join('')}</div>
        <label class="row"><input type="checkbox" name="discreet" ${r.discreet ? 'checked' : ''} style="width:24px;height:24px;accent-color:var(--em)"> Discreet titles (just "Bloom")</label>
      </form>
      <a id="icslink" class="btn em wide" href="#">Add to Calendar</a>
      <button class="btn soft wide" data-a="icsfile">Share as a file instead</button>
      <p class="sm mut">Tap Add to Calendar, then "Add All". If your dose schedule changes, delete the old Bloom events in Calendar and add them again from here. Today in Bloom always shows when your next injection is due.</p>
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
    if (el) el.textContent = `${S.recs.length} entries, ${L('photo').length} photos${e ? ` · about ${(e.usage / 1048576).toFixed(1)} MB used` : ''}${p ? ' · protected storage on' : ''}${DB.persistent ? '' : ' · WARNING: storage unavailable, data will not be kept'}`;
  });
  return `${top('Settings', 'more')}
    <div class="wrap">
    <section class="sec" style="margin-top:12px"><h2>You</h2>
      <form id="setf" class="stack">${F.text('name', 'Name', s.name)}${F.date('start', 'HRT start date', s.startDate, 'required')}${F.sel('units', 'Units', [['imperial', 'Pounds and inches'], ['metric', 'Kilograms and centimetres']], s.units)}
      <button class="btn wide">Save</button></form></section>
    <section class="sec"><h2>Privacy</h2><div class="card"><div class="row sb"><div><b>Passcode lock</b><p class="sm mut">${s.pin ? 'On. Bloom locks when you leave it for 30 seconds.' : 'Off'}</p></div><button class="btn sm ${s.pin ? 'soft' : 'em'}" data-a="pin">${s.pin ? 'Change' : 'Turn on'}</button></div>${s.pin ? '<button class="lnk" data-a="pinoff" style="margin-top:6px">Turn off passcode</button>' : ''}</div></section>
    <section class="sec"><h2>Check-in items</h2><div class="list">
      <button class="chev" data-a="cust" data-f="scales"><div><b>Mood and mind scales</b><p class="xs mut">${s.scales.length} items</p></div></button>
      <button class="chev" data-a="cust" data-f="symptoms"><div><b>Symptoms</b><p class="xs mut">${s.symptoms.length} items</p></div></button>
      <button class="chev" data-a="cust" data-f="areas"><div><b>Body changes</b><p class="xs mut">${s.areas.length} items</p></div></button>
      <button class="chev" data-a="cust" data-f="measures"><div><b>Measurements</b><p class="xs mut">${s.measures.length} items</p></div></button>
    </div></section>
    <section class="sec"><h2>Backup</h2><div class="card stack">
      <p class="sm">Your journal lives only on this phone. A backup file holds everything, photos included. Save it to iCloud Drive or Files. If you ever switch phones, restore it there.</p>
      <p class="sm b">${s.lastBackup ? `Last backup: ${U.fmt(s.lastBackup, { year: 1 })}` : 'No backup yet'}</p>
      <button class="btn em wide" data-a="backup">Create backup</button>
      <label class="btn soft wide">Restore from backup<input type="file" accept=".json,application/json" id="restore" hidden></label>
      <label class="btn soft wide">Import entries<input type="file" accept=".json,application/json" id="importfile" hidden></label>
      <p class="xs mut">Import adds entries from a file (for example lab results Claude prepared for you) without touching anything already here.</p>
      <p class="xs mut" id="storeinfo"></p></div></section>
    <section class="sec"><button class="btn danger wide" data-a="erase">Erase everything</button></section>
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
    S.set[key] = c.from(fd.get('v'), S.set[key]); await saveSet(); rerender(); toast('Saved');
  }, { init: f => f.querySelector('#cdef').onclick = () => f.v.value = c.to(DEF()[key]) });
}

// ---------- backup / restore ----------
const toDataUrl = blob => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); });
function b64ToBuf(d) { const bin = atob(d.split(',')[1]); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u.buffer; }
export async function backup() {
  sheet('Backup', '<p id="bstat">Preparing your backup…</p>', null);
  const blobs = await DB.all('blobs');
  const out = [];
  for (const b of blobs) out.push({ id: b.id, mime: b.mime, data: await toDataUrl(new Blob([b.buf], { type: b.mime })) });
  const data = { app: 'bloom', v: 1, at: new Date().toISOString(), settings: S.set, records: S.recs, blobs: out };
  const file = new File([JSON.stringify(data)], `bloom-backup-${U.today()}.json`, { type: 'application/json' });
  const st = $('#bstat'); if (!st) return;
  st.outerHTML = `<p>Ready: ${S.recs.length} entries and ${out.length} photos (${(file.size / 1048576).toFixed(1)} MB).</p><p class="sm mut">Choose "Save to Files", then iCloud Drive, so it's safe even if something happens to this phone.</p><button class="btn em wide" id="bsave">Save backup file</button>`;
  $('#bsave').onclick = async () => {
    const ok = await shareOrDownload(file);
    if (ok !== false) { S.set.lastBackup = U.today(); await saveSet(); closeSheet(); rerender(); toast('Backup saved'); }
  };
}
export async function restore(file) {
  let data;
  try { data = JSON.parse(await file.text()); } catch { toast("That file isn't a Bloom backup"); return; }
  if (data?.app !== 'bloom' || !Array.isArray(data.records)) { toast("That file isn't a Bloom backup"); return; }
  sheet('Restore backup', `<p>Backup from <b>${new Date(data.at).toLocaleString()}</b> with ${data.records.length} entries and ${data.blobs?.length || 0} photos.</p><p class="sm" style="color:#d13030">This replaces everything currently in Bloom on this phone.</p>`, async () => {
    await DB.clear('records'); await DB.clear('blobs');
    for (const b of data.blobs || []) await DB.put('blobs', { id: b.id, mime: b.mime, buf: b64ToBuf(b.data) });
    for (const r of data.records) await DB.put('records', r);
    await DB.put('records', data.settings);
    location.reload();
  }, { saveLabel: 'Restore' });
}
export function eraseForm() {
  sheet('Erase everything', `<p>This deletes every entry, photo and setting in Bloom on this phone. It can't be undone. Make a backup first if you might want it back.</p>${F.text('c', 'Type ERASE to confirm', '', 'required autocapitalize="characters"')}`, async fd => {
    if (fd.get('c').trim().toUpperCase() !== 'ERASE') { toast('Type ERASE to confirm'); return false; }
    await DB.clear('records'); await DB.clear('blobs'); location.hash = ''; location.reload();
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
    for (const d of newLabs) S.set.labs.push({ k: d.k, l: String(d.l || d.k), u: String(d.u || ''), lo: U.num(d.lo), hi: U.num(d.hi) });
    for (const m of newMeds) S.set.meds.push(m);
    for (const r of fresh) await put({ ...r, id: r.id || undefined });
    await saveSet(); rerender(); toast(`Imported ${U.plural(fresh.length + newMeds.length + newLabs.length, 'item')}`);
  }, { saveLabel: 'Import' });
}
const medLine = m => m.kind === 'injection'
  ? `${m.dose ?? '?'} mg every ${m.interval ?? '?'} days${m.conc ? ` (${m.conc} mg/mL)` : ''}`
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
export async function hashPin(pin, salt) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + ':' + pin));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}
export function pinForm() {
  sheet('Passcode', `<p class="sm">Pick 4 to 6 digits. If you forget it, the only way back in is to delete Bloom and restore a backup, so keep your backups current.</p>
    ${F.text('a', 'New passcode', '', 'type="password" inputmode="numeric" pattern="[0-9]{4,6}" required autocomplete="new-password"')}${F.text('b', 'Again', '', 'type="password" inputmode="numeric" pattern="[0-9]{4,6}" required autocomplete="new-password"')}`, async fd => {
    const a = fd.get('a'), b = fd.get('b');
    if (!/^\d{4,6}$/.test(a)) { toast('Use 4 to 6 digits'); return false; }
    if (a !== b) { toast("Those don't match"); return false; }
    const salt = U.uid();
    S.set.pin = { salt, hash: await hashPin(a, salt), len: a.length };
    await saveSet(); rerender(); toast('Passcode on');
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
      const fd = new FormData(f);
      s.name = fd.get('name').trim(); s.startDate = fd.get('start'); s.units = fd.get('units');
      Object.assign(inj, { name: fd.get('iname').trim(), conc: U.num(fd.get('conc')), dose: U.num(fd.get('dose')), interval: U.num(fd.get('interval')) || 7 });
      pills.forEach((m, i) => { const n = +fd.get('pf' + i); Object.assign(m, { name: fd.get('pn' + i).trim(), strength: fd.get('ps' + i).trim(), slots: SLOTS[n], active: !!fd.get('pa' + i) }); });
      await put({ type: 'regimen', date: s.startDate, medId: inj.id, dose: inj.dose, interval: inj.interval });
      s.setup = true;
      await saveSet();
      location.hash = '#today';
      rerender();
    };
  });
  return `<section class="hero"><div class="wrap"><p class="kick">Welcome to</p><div class="big" style="font-size:clamp(80px,26vw,130px)">Bloom</div>
    <p class="sub">A private place for your doses, your changes, and the days in between. Everything stays on this phone.</p></div></section>
    <div class="wrap"><form id="setupf" class="stack" style="margin-top:20px" novalidate>
      ${F.text('name', 'What should Bloom call you? (optional)', s.name)}
      ${F.date('start', 'HRT start date (your first dose)', s.startDate, 'required')}
      <div class="formsec"><h3>Your injection</h3>
        ${F.text('iname', 'Medication', inj.name, 'list="injlist" required placeholder="e.g. Estradiol valerate"')}<datalist id="injlist">${INJ_NAMES.map(n => `<option value="${n}">`).join('')}</datalist>
        <div class="grid2">${F.num('conc', 'Strength (mg/mL)', inj.conc, 'required placeholder="on the vial"')}${F.num('dose', 'Dose (mg)', inj.dose, 'required')}</div>
        ${F.num('interval', 'Every how many days?', inj.interval, 'required min="1" inputmode="numeric"')}
        <p class="hint">The vial label says the strength, like "20 mg/mL" or "40 mg/mL". Bloom uses it to work out how many mL to draw. You can change your dose later and Bloom keeps the history.</p>
      </div>
      <div class="formsec"><h3>Pills</h3>
        ${pills.map((m, i) => `<div class="card stack"><label class="row"><input type="checkbox" name="pa${i}" checked style="width:24px;height:24px;accent-color:var(--em)"> <b>Track this one</b></label>
          <div class="grid2">${F.text('pn' + i, 'Name', m.name)}${F.text('ps' + i, 'Strength', m.strength)}</div>${F.sel('pf' + i, 'How often', FREQ.filter(f => f[0] !== 7), m.slots.length)}</div>`).join('')}
        <p class="hint">You can add more medications, pill counts and refills later under More.</p>
      </div>
      <div class="formsec"><h3>Units</h3>${F.sel('units', 'For weight and measurements', [['imperial', 'Pounds and inches'], ['metric', 'Kilograms and centimetres']], s.units)}</div>
      <button class="btn em wide" style="margin-top:24px">Start my journal</button>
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
  for (const [date, t] of Object.entries(days)) {
    const id = 'h-' + date, r = { ...(find(id) || { id, type: 'health', date }) };
    for (const [k, vs] of Object.entries(t)) r[k] = k === 'weight' ? vs.at(-1) : U.r1(U.avg(vs));
    await put(r);
  }
  S.set.healthSync = U.today();
  await saveSet(); rerender();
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
      <div class="card pk"><p>iPhone only lets App Store apps read Health directly, so Bloom uses a shortcut as a bridge. The shortcut copies your recent readings and Bloom pastes them in. Nothing goes anywhere else.</p></div>
      <div class="card"><div class="row sb"><div><h3>${s.healthSync ? `Last synced ${U.rel(s.healthSync)}` : 'Not synced yet'}</h3><p class="sm mut">${hl.length ? `${U.plural(hl.length, 'day')} of readings in Bloom` : 'Weight, blood pressure, resting heart rate, body fat, sleep'}</p></div></div>
        <button class="btn em wide" style="margin-top:14px" data-a="hrun">1 · Get my Health data</button>
        <button class="btn pk wide" style="margin-top:10px" data-a="hpaste">2 · Paste it into Bloom</button>
        <p class="xs mut" style="margin-top:10px">Step 1 opens Shortcuts. When it's done, tap "◀ Bloom" at the top left of the screen to come back, then tap the Paste button or the reminder that pops up.</p></div>
      <details ${first ? 'open' : ''} class="card"><summary class="b">One-time setup: build the shortcut (about 5 minutes)</summary>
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
