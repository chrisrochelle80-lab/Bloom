// Main screens: Today, Journal, Photos, Compare, Trends.
import * as U from './util.js';
import { lineChart, C } from './charts.js';
import {
  S, L, med, injMeds, pillMeds, vol, doseOn, regimens, nextDue, lastInj, suggestSite, activeVial, vials, expired, dosesLeft, pillDaysLeft, onSchedule, adherence, milestones, poseName, POSES,
  LEVELS, top, wu, lu, standalone, blobUrl, after, rerender, weekly, dueOn, nextDueDay
} from './core.js';
const { $, $$, esc } = U;

const greet = () => {
  const h = new Date().getHours(), n = S.set.name ? `, ${esc(S.set.name)}` : '';
  return (h < 5 ? 'Up late' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening') + n;
};

export function alerts() {
  const s = S.set, t = U.today(), out = [];
  if (s.setup && S.ui.update) out.push({ c: 'line', h: 'A new version of Bloom is ready', p: 'Takes a second. Your entries stay as they are.', btn: ['update', 'Update now'] });
  if (!standalone()) out.push({ c: 'pk', h: 'Add Bloom to your Home Screen', p: 'In Safari, tap the Share button, then "Add to Home Screen". It opens full screen like an app, and iPhone keeps your journal safe from Safari\'s automatic cleanup.' });
  for (const m of injMeds()) {
    const n = dosesLeft(m);
    if (n != null && n <= 2) out.push({ c: 'warn', h: n === 0 ? `${m.name}: vial empty` : `${m.name}: ${U.plural(n, 'dose')} left`, p: 'Time to request a refill or open a new vial.', href: '#meds' });
    for (const v of vials(m.id)) if (v.exp && U.diff(t, v.exp) <= 30 && v.remainMl > 0) out.push({ c: 'warn', h: expired(v) ? `${m.name}: a vial expired ${U.fmt(v.exp)}` : `${m.name}: a vial expires ${U.fmt(v.exp)}`, p: expired(v) ? 'Mark it finished under Medications once you\'ve replaced it.' : 'Plan for a new one.', href: '#meds' });
  }
  for (const m of pillMeds()) {
    const d = pillDaysLeft(m);
    if (d != null && d <= (m.refillAt ?? 7)) out.push({ c: 'warn', h: `${m.name}: about ${U.plural(d, 'day')} left`, p: 'Request a refill soon.', href: '#meds' });
  }
  for (const x of s.supplies) if (x.count != null && x.count < (x.perInj || 1) * 3) out.push({ c: 'warn', h: `${x.name}: ${x.count} left`, p: 'Running low.', href: '#meds' });
  const appt = L('appt').filter(a => a.date >= t).pop();
  if (appt && U.diff(t, appt.date) <= 14) {
    const q = L('question').filter(x => !x.done).length;
    out.push({ c: 'line', h: `${appt.kind} ${U.rel(appt.date)}`, p: `${U.fmt(appt.date, { wd: 1 })}${appt.time ? ' at ' + U.fmtTime(appt.time) : ''}${appt.provider ? ' · ' + esc(appt.provider) : ''}${q ? ` · ${U.plural(q, 'question')} to ask` : ''}`, href: '#appts' });
  }
  const n = S.recs.length;
  if (n >= 8 && (!s.lastBackup || U.diff(s.lastBackup, t) >= 14)) out.push({ c: 'line', h: 'Back up your journal', p: s.lastBackup ? `Last backup ${U.fmt(s.lastBackup)}.` : 'Your journal only lives on this phone. Save a backup to Files or iCloud Drive.', href: '#settings' });
  return out;
}

export function vToday() {
  const s = S.set, t = U.today(), n = U.diff(s.startDate, t);
  let hero;
  if (n < 0) {
    hero = `<p class="kick">${greet()}</p><div class="big">${-n}</div><p class="sub">${-n === 1 ? 'day' : 'days'} until you start · ${U.fmt(s.startDate, { wd: 'long', long: 1 })}</p>`;
  } else {
    const ms = milestones(), nx = ms.find(m => m.date > t), pv = [...ms].reverse().find(m => m.date <= t);
    const pct = nx ? Math.round(U.diff(pv.date, t) / U.diff(pv.date, nx.date) * 100) : 100;
    hero = `<p class="kick">${greet()}</p><div class="big">Day ${n + 1}</div>
      <p class="sub">${n >= 7 ? `${U.plural(Math.floor(n / 7), 'week')}${n % 7 ? `, ${U.plural(n % 7, 'day')}` : ''} on HRT` : 'Your first week'} · since ${U.fmt(s.startDate, { long: 1 })}</p>
      ${nx ? `<div class="bar"><i style="width:${pct}%"></i></div><div class="next"><span>Next: ${nx.label}</span><span>${U.rel(nx.date)}</span></div>` : ''}`;
  }

  const inj = injMeds().map(m => {
    const due = nextDue(m), dd = U.diff(t, due), site = suggestSite(m), { dose } = doseOn(m), v = vol(m, dose, activeVial(m)), last = lastInj(m.id);
    const hot = dd <= 0;
    const status = dd < 0 ? `${U.plural(-dd, 'day')} overdue` : dd === 0 ? 'Injection day' : dd === 1 ? 'Tomorrow' : U.fmt(due, { wd: 'long' });
    return `<div class="card ${hot ? 'em' : 'pk'}">
      <div class="row sb"><div><p class="sm">${esc(m.name)} · next injection</p><h2 style="font-size:28px">${status}</h2></div>${dd > 1 ? `<div class="stat">${dd}<small> days</small></div>` : ''}</div>
      <p class="sm" style="margin-top:10px">${dose ?? '?'} mg${v != null ? ` · draw <b>${v} mL</b>` : ''} · site <b>${esc(site)}</b>${last ? `<br>Last: ${U.fmt(last.date)}, ${esc(last.site)}` : ''}</p>
      <button class="btn ${hot ? 'on-em' : ''} wide" style="margin-top:14px" data-a="inj" data-med="${m.id}">Log injection</button></div>`;
  }).join('');

  const pills = pillMeds();
  const pillCard = pills.length ? `<div class="card"><h3>Today's pills</h3><div style="margin-top:12px">${pills.map(m => {
    const taken = S.recs.filter(r => r.type === 'pill' && r.date === t && r.medId === m.id);
    const wk = weekly(m), due = dueOn(m, t);
    const btns = wk
      ? `<button class="tick ${taken.length ? 'on' : ''}" data-a="pill" data-med="${m.id}" data-slot="0" aria-pressed="${!!taken.length}">${due || taken.length ? 'Took it' : 'Took one today'}</button>`
      : m.slots.length
      ? m.slots.map((sl, i) => `<button class="tick ${taken.some(r => r.slot === i) ? 'on' : ''}" data-a="pill" data-med="${m.id}" data-slot="${i}" aria-pressed="${taken.some(r => r.slot === i)}">${esc(sl)}</button>`).join('')
      : `<button class="tick" data-a="prn" data-med="${m.id}">+ Took one${taken.length ? ` (${taken.length})` : ''}</button>`;
    const when = wk ? (due ? ' · <b>due today</b>' : ` · next ${U.fmt(nextDueDay(m), { wd: 1 })}`) : '';
    return `<div class="pill ${wk && !due && !taken.length ? 'off' : ''}"><div class="grow"><b>${esc(m.name)}</b><p class="xs mut">${esc(m.strength || '')}${m.stock != null ? ` · ${m.stock} left` : ''}${when}</p></div><div class="row" style="justify-content:flex-end;gap:6px">${btns}</div></div>`;
  }).join('')}</div></div>` : '';

  const ci = L('checkin').find(r => r.date === t);
  const ciCard = ci
    ? `<button class="card" data-a="checkin" style="display:block;width:100%;text-align:left;border:0;color:inherit"><div class="row sb"><h3>Today's check-in</h3><span class="lnk">Edit</span></div>
        <div class="chips" style="margin-top:10px">${S.set.scales.filter(x => ci.scales?.[x.k] != null).slice(0, 6).map(x => `<span class="chip">${esc(x.l)} <b>${ci.scales[x.k]}</b></span>`).join('')}</div>
        ${ci.win ? `<p class="sm" style="margin-top:10px">“${esc(ci.win)}”</p>` : ''}</button>`
    : `<div class="card line"><h3>How are you today?</h3><p class="sm mut">About 30 seconds: mood, energy, body, anything new.</p><button class="btn em wide" style="margin-top:12px" data-a="checkin">Daily check-in</button></div>`;

  const lw = L('weekly')[0];
  const wDue = n >= 0 && (!lw || U.diff(lw.date, t) >= 7);
  const lp = L('photo')[0];
  const wCard = wDue ? `<div class="card"><h3>Weekly body check</h3><p class="sm mut">${lw ? `Last one ${U.rel(lw.date)}.` : 'Your first one sets the baseline.'} Measurements, changes you've noticed${!lp || U.diff(lp.date, t) >= 7 ? ', and progress photos' : ''}.</p>
    <div class="grid2" style="margin-top:12px"><button class="btn" data-a="weekly">Body check</button><button class="btn pk" data-a="shoot">Photos</button></div></div>` : '';

  const hs = S.set.healthSync;
  const hCard = S.set.healthHide ? '' : !hs
    ? `<div class="card line"><div class="row sb"><h3>Bring in Apple Health</h3><button class="lnk" data-a="hhide">Hide</button></div><p class="sm mut">Weight, blood pressure, heart rate and sleep, in two taps once the shortcut is set up.</p><a class="btn soft wide" href="#health" style="margin-top:12px">Set it up</a></div>`
    : U.diff(hs, t) >= 1 ? `<div class="card line"><h3>Sync Apple Health</h3><p class="sm mut">Last synced ${U.rel(hs)}. Tap Get data, then come back with ◀ Bloom at the top left and tap Paste.</p><div class="grid2" style="margin-top:12px"><button class="btn em" data-a="hrun">Get data</button><button class="btn pk" data-a="hpaste">Paste</button></div></div>` : '';
  const al = alerts().map(a => `<${a.href ? `a href="${a.href}"` : 'div'} class="card ${a.c}" style="display:block;text-decoration:none"><h3>${esc(a.h)}</h3><p class="sm">${a.p}</p>${a.btn ? `<button class="btn em wide" style="margin-top:12px" data-a="${a.btn[0]}">${a.btn[1]}</button>` : ''}</${a.href ? 'a' : 'div'}>`).join('');

  const fs = L('first')[0];
  return `<section class="hero"><div class="wrap">${hero}<button class="icon plus" data-a="add" aria-label="Add an entry">+</button></div></section>
    <div class="wrap stack" style="margin-top:16px">${inj}${pillCard}${ciCard}${wCard}${hCard}${al}
    ${fs ? `<a class="card line" href="#milestones" style="display:block;text-decoration:none"><p class="xs mut">Latest first · ${U.fmt(fs.date)}</p><h3>${esc(fs.title)}</h3></a>` : `<button class="card line" data-a="first" style="display:block;width:100%;text-align:left;color:inherit"><h3>Keep your firsts</h3><p class="sm mut">First time someone gets your name right, first outfit that feels like you. Tap to save one.</p></button>`}
    </div>`;
}

// ---------- journal ----------
const JT = [['all', 'All'], ['injection', 'Injections'], ['checkin', 'Check-ins'], ['weekly', 'Body'], ['photo', 'Photos'], ['lab', 'Labs'], ['appt', 'Visits'], ['first', 'Firsts'], ['regimen', 'Dose']];
function entry(r) {
  const s = S.set;
  const tag = (t, c = '') => `<span class="tag ${c}">${t}</span>`;
  let h = '', p = '', tg = '';
  switch (r.type) {
    case 'injection': { const m = med(r.medId); tg = tag('Rx'); h = `${r.doseMg ?? ''} mg ${esc(m?.name || 'injection')}`; p = [r.time && U.fmtTime(r.time), r.site, r.volMl && `${r.volMl} mL`, r.pain != null && `pain ${r.pain}/5`, ...(r.reactions || [])].filter(Boolean).map(esc).join(' · ') + (r.notes ? `<br>${esc(r.notes)}` : ''); break; }
    case 'checkin': tg = tag('Me', 'pk'); h = 'Check-in'; p = s.scales.filter(x => r.scales?.[x.k] != null).slice(0, 5).map(x => `${esc(x.l)} ${r.scales[x.k]}`).join(' · ') + (r.symptoms?.length ? `<br>${r.symptoms.map(esc).join(', ')}` : '') + (r.win ? `<br>“${esc(r.win)}”` : '') + (r.note ? `<br>${esc(r.note.slice(0, 160))}${r.note.length > 160 ? '…' : ''}` : ''); break;
    case 'weekly': { tg = tag('Bd', 'ink'); h = 'Body check'; const ms = [['weight', 'Weight', wu()], ...s.measures.map(m => [m.k, m.l, lu()])].filter(([k]) => r.meas?.[k] != null); const ch = Object.values(r.areas || {}).filter(a => a.lvl > 0).length; p = ms.slice(0, 4).map(([k, l, u]) => `${esc(l)} ${U.r1(r.meas[k])} ${u}`).join(' · ') + (ch ? `<br>${U.plural(ch, 'change')} noticed` : '') + (r.note ? `<br>${esc(r.note.slice(0, 140))}` : ''); break; }
    case 'lab': tg = tag('Lb', 'ln'); h = 'Lab results'; p = s.labs.filter(l => r.vals?.[l.k] != null).map(l => `${esc(l.l)} ${r.vals[l.k]} ${esc(l.u)}`).join(' · '); break;
    case 'appt': tg = tag('Dr', 'ln'); h = esc(r.kind); p = [r.time && U.fmtTime(r.time), r.provider].filter(Boolean).map(esc).join(' · ') + (r.notes ? `<br>${esc(r.notes.slice(0, 160))}` : ''); break;
    case 'first': tg = tag('1st', 'pk'); h = esc(r.title); p = esc(r.note || ''); break;
    case 'regimen': { const m = med(r.medId); tg = tag('Dx', 'ink'); h = 'Dose set'; p = `${esc(m?.name || '')} ${r.dose} mg every ${r.interval} days`; break; }
  }
  return `<button class="ent" data-a="edit" data-id="${r.id}">${tg}<div class="body"><b>${h}</b><p>${p}</p></div></button>`;
}
export function vJournal() {
  const f = S.ui.jf || 'all', lim = S.ui.jlim || 60;
  const types = JT.map(x => x[0]).slice(1);
  const recs = S.recs.filter(r => types.includes(r.type) && (f === 'all' || r.type === f)).sort((a, b) => (b.date + (b.time || '') + (b.at || 0)).localeCompare(a.date + (a.time || '') + (a.at || 0)));
  const days = [];
  for (const r of recs) { if (!days.length || days.at(-1).date !== r.date) days.push({ date: r.date, rs: [] }); days.at(-1).rs.push(r); }
  const shown = days.slice(0, lim);
  return `${top('Journal', '', '<button class="btn em sm" data-a="add">+ Add</button>')}
    <div class="wrap"><div class="scroll chips" style="margin-top:8px">${JT.map(([k, l]) => `<button class="chip ${k === f ? 'on' : ''}" data-a="jf" data-f="${k}">${l}</button>`).join('')}</div>
    ${shown.length ? shown.map(d => {
      const ph = d.rs.filter(r => r.type === 'photo'), rest = d.rs.filter(r => r.type !== 'photo');
      const n = U.diff(S.set.startDate, d.date);
      return `<section class="day"><header><b>${U.fmt(d.date, { wd: 1 })}</b><span class="sm mut">${n >= 0 ? `Day ${n + 1}` : `${-n} days before`}</span></header>
        ${rest.map(entry).join('')}
        ${ph.length ? `<a class="ent" href="#photos" style="text-decoration:none"><span class="tag pk">Ph</span><div class="body"><b>${U.plural(ph.length, 'photo')}</b><div class="thumbs">${ph.slice(0, 6).map(p => `<img src="${p.thumb}" alt="${esc(poseName(p.pose))}">`).join('')}</div></div></a>` : ''}</section>`;
    }).join('') : `<p class="empty" style="padding:60px 0">Nothing here yet. Tap + Add to log your first entry.</p>`}
    ${days.length > lim ? `<button class="btn soft wide" style="margin-top:20px" data-a="jmore">Show older</button>` : ''}</div>`;
}

// ---------- photos ----------
export function vPhotos() {
  const all = L('photo'), pf = S.ui.pf || 'all';
  const ph = all.filter(p => pf === 'all' || p.pose === pf);
  const poses = POSES.filter(p => all.some(x => x.pose === p.k));
  const days = [];
  for (const p of ph) { if (!days.length || days.at(-1).date !== p.date) days.push({ date: p.date, ps: [] }); days.at(-1).ps.push(p); }
  return `${top('Photos', '', '<button class="btn em sm" data-a="shoot">+ New</button>')}
    <div class="wrap">
    ${all.length >= 2 ? `<a class="btn pk wide" href="#compare" style="margin-top:8px">Compare then and now</a>` : ''}
    ${all.length ? `<div class="scroll chips" style="margin-top:14px"><button class="chip ${pf === 'all' ? 'on' : ''}" data-a="pf" data-f="all">All</button>${poses.map(p => `<button class="chip ${pf === p.k ? 'on' : ''}" data-a="pf" data-f="${p.k}">${p.l}</button>`).join('')}</div>` : `
      <div class="card pk" style="margin-top:12px"><h2>Your progress, in pictures</h2><p style="margin-top:8px">Changes on HRT are slow day to day and obvious month to month. Take the same few poses every week or two, then use Compare to see them side by side or with a slider.</p>
      <button class="btn wide" style="margin-top:14px" data-a="shoot">Take your first photos</button></div>
      <p class="sm mut" style="margin-top:12px">Photos are stored inside Bloom on this phone. After saving you can also send them to your Photos library.</p>`}
    ${days.map(d => `<section class="day"><header><b>${U.fmt(d.date, { wd: 1 })}</b><span class="sm mut">Day ${U.diff(S.set.startDate, d.date) + 1}</span></header>
      <div class="pgrid">${d.ps.map(p => `<button data-a="photo" data-id="${p.id}"><img src="${p.thumb}" alt="${esc(poseName(p.pose))}" loading="lazy"><span>${esc(poseName(p.pose))}</span></button>`).join('')}</div></section>`).join('')}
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
  const opt = sel => list.map(p => `<option value="${p.id}" ${p.id === sel ? 'selected' : ''}>${U.fmt(p.date)} · Day ${U.diff(S.set.startDate, p.date) + 1}</option>`).join('');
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
    <div class="wrap stack">
      <div class="scroll chips">${poses.map(p => `<button class="chip ${p.k === c.pose ? 'on' : ''}" data-a="cpose" data-f="${p.k}">${p.l}</button>`).join('')}</div>
      <div class="grid2"><label class="f"><span>Before</span><select data-cmp="a">${opt(c.a)}</select></label><label class="f"><span>After</span><select data-cmp="b">${opt(c.b)}</select></label></div>
      <p class="sm mut" style="text-align:center">${U.plural(Math.abs(U.diff(A.date, B.date)), 'day')} apart</p>
      <div class="seg"><button class="${mode === 'slide' ? 'on' : ''}" data-a="cmode" data-f="slide">Slider</button><button class="${mode === 'side' ? 'on' : ''}" data-a="cmode" data-f="side">Side by side</button></div>
      ${mode === 'slide'
        ? `<div class="cmp" tabindex="0" aria-label="Drag to compare"><img data-img="a" src="${A.thumb}" alt="Before"><div class="after"><img data-img="b" src="${B.thumb}" alt="After"></div><div class="handle"></div><span class="lab" style="left:10px">${U.fmt(A.date)}</span><span class="lab" style="right:10px">${U.fmt(B.date)}</span></div><p class="xs mut" style="text-align:center">Drag across the photo</p>`
        : `<div class="side"><figure><img data-img="a" src="${A.thumb}" alt="Before"><figcaption>${U.fmt(A.date)} · Day ${U.diff(S.set.startDate, A.date) + 1}</figcaption></figure><figure><img data-img="b" src="${B.thumb}" alt="After"><figcaption>${U.fmt(B.date)} · Day ${U.diff(S.set.startDate, B.date) + 1}</figcaption></figure></div>`}
    </div>`;
}

// ---------- trends ----------
const COLORS = [C.em, C.rose, C.gold, C.blue];
function rolling(points, days = 7) {
  // points: [[ms, v]] sorted; average of values within previous `days` days
  return points.map(([t], i) => {
    const w = points.filter(([u]) => u <= t && u > t - days * 864e5).map(p => p[1]);
    return [t, U.avg(w)];
  });
}
export function vTrends() {
  const s = S.set, t = U.today(), tr = S.ui.tr ||= { range: 90, sc: ['mood', 'dysphoria', 'energy'], meas: 'waist', lab: 'e2' };
  const first = Math.min(U.ms(s.startDate), ...S.recs.filter(r => r.date && r.type !== 'appt').map(r => U.ms(r.date)));
  const x0 = Math.max(first, tr.range ? U.ms(U.add(t, -tr.range)) : first);
  const x1 = U.ms(t);
  const inR = r => U.ms(r.date) >= x0;
  const cis = L('checkin').reverse(), wks = L('weekly').reverse();
  const scaleOn = s.scales.filter(x => tr.sc.includes(x.k));

  // then vs now
  let tvn = '';
  if (cis.length >= 6) {
    const k = Math.min(7, Math.floor(cis.length / 2));
    const first = cis.slice(0, k), last = cis.slice(-k);
    const rows = s.scales.map(x => {
      const a = U.avg(first.map(c => c.scales?.[x.k]).filter(v => v != null)), b = U.avg(last.map(c => c.scales?.[x.k]).filter(v => v != null));
      if (a == null || b == null) return '';
      const d = b - a, better = x.good === 0 ? null : d * x.good > 0.2 ? true : d * x.good < -0.2 ? false : null;
      return `<tr><td>${esc(x.l)}</td><td class="n">${U.r1(a)}</td><td class="n">${U.r1(b)}</td><td class="n ${better === true ? 'up' : better === false ? 'down' : ''}">${d > 0 ? '+' : ''}${U.r1(d)}</td></tr>`;
    }).join('');
    tvn = `<section class="sec"><h2>Then and now</h2><p class="sm mut">Your first ${k} check-ins (from ${U.fmt(first[0].date)}) next to your latest ${k}.</p>
      <table class="cmpt" style="margin-top:8px"><tr><th>Scale (1–5)</th><th class="n" style="text-align:right">Then</th><th class="n" style="text-align:right">Now</th><th class="n" style="text-align:right">Change</th></tr>${rows}</table></section>`;
  }

  const hl = L('health').reverse();
  const wpts = [...cis.filter(c => c.weight != null).map(c => [U.ms(c.date), c.weight]), ...hl.filter(h => h.weight != null).map(h => [U.ms(h.date), h.weight]), ...wks.filter(w => w.meas?.weight != null).map(w => [U.ms(w.date), w.meas.weight])].filter(p => p[0] >= x0).sort((a, b) => a[0] - b[0]);
  const mList = s.measures.filter(m => wks.some(w => w.meas?.[m.k] != null));
  if (mList.length && !mList.some(m => m.k === tr.meas)) tr.meas = mList[0].k;
  const bp = [...cis, ...hl].filter(c => c.sys != null && inR(c));
  const hr = hl.filter(h => h.hr != null && inR(h));
  const slp = hl.filter(h => h.sleep != null && inR(h)).map(h => [U.ms(h.date), h.sleep]);
  const labs = L('lab').reverse();
  const labList = s.labs.filter(l => labs.some(r => r.vals?.[l.k] != null));
  if (labList.length && !labList.some(l => l.k === tr.lab)) tr.lab = labList[0].k;
  const labDef = s.labs.find(l => l.k === tr.lab);

  after(() => {
    const el = id => document.getElementById(id);
    if (el('ch-mood')) lineChart(el('ch-mood'), scaleOn.flatMap((x, i) => {
      const pts = cis.filter(c => c.scales?.[x.k] != null && inR(c)).map(c => [U.ms(c.date), c.scales[x.k]]);
      return [{ color: COLORS[i], pts, faint: true }, { color: COLORS[i], pts: rolling(pts), nodots: true }];
    }), { min: 1, max: 5, ticks: [1, 2, 3, 4, 5], x0, x1, empty: 'Do a few daily check-ins to see this.' });
    if (el('ch-weight')) lineChart(el('ch-weight'), [{ color: C.em, pts: wpts }], { x0, x1, empty: 'Add your weight in a check-in or body check.' });
    if (el('ch-meas')) lineChart(el('ch-meas'), [{ color: C.rose, pts: wks.filter(w => w.meas?.[tr.meas] != null && inR(w)).map(w => [U.ms(w.date), w.meas[tr.meas]]) }], { x0, x1, empty: 'No measurements in this range.' });
    if (el('ch-sleep')) lineChart(el('ch-sleep'), [{ color: C.blue, pts: slp, faint: true }, { color: C.blue, pts: rolling(slp), nodots: true }], { x0, x1, fmt: v => U.r1(v) });
    if (el('ch-hr')) lineChart(el('ch-hr'), [{ color: C.rose, pts: hr.map(h => [U.ms(h.date), h.hr]) }], { x0, x1, fmt: v => Math.round(v) });
    if (el('ch-bp')) lineChart(el('ch-bp'), [{ color: C.rose, pts: bp.map(c => [U.ms(c.date), c.sys]) }, { color: C.em, pts: bp.filter(c => c.dia != null).map(c => [U.ms(c.date), c.dia]) }], { x0, x1, fmt: v => Math.round(v) });
    if (el('ch-lab') && labDef) lineChart(el('ch-lab'), [{ color: C.em, pts: labs.filter(r => r.vals?.[tr.lab] != null).map(r => [U.ms(r.date), r.vals[tr.lab]]) }], { band: [labDef.lo, labDef.hi], empty: 'No results yet.' });
    if (el('ch-dose')) {
      const ser = injMeds().map((m, i) => {
        const regs = regimens(m.id).filter(r => r.date <= t).map(r => [U.ms(r.date), r.dose]);
        if (regs.length) regs.push([x1, regs.at(-1)[1]]);
        return { color: COLORS[i], pts: regs };
      });
      lineChart(el('ch-dose'), ser, { step: true, h: 140, fmt: v => U.r1(v) });
    }
  });

  // changes heat grid
  const wkR = wks.slice(-12);
  const heat = wkR.length ? `<div class="heat" style="grid-template-columns: minmax(7em, 11em) repeat(${wkR.length}, minmax(0, 1fr))">
    ${s.areas.map(a => `<div class="l">${esc(a.l)}</div>${wkR.map(w => { const v = w.areas?.[a.k]?.lvl; return `<div class="c" title="${U.fmt(w.date)}: ${v != null ? LEVELS[v] : '—'}" style="${v ? `background:${C.em};opacity:${0.25 + v * 0.25}` : ''}"></div>`; }).join('')}`).join('')}
    <div></div>${wkR.map((w, i) => `<div class="xs mut" style="text-align:center">${i === 0 || i === wkR.length - 1 ? U.fmt(w.date).replace(/ \d{4}$/, '') : ''}</div>`).join('')}</div>
    <p class="xs mut" style="margin-top:8px">Darker means more change noticed. Each column is one weekly body check.</p>` : '<p class="empty">Do a weekly body check to start this.</p>';

  // symptoms
  const symCount = {};
  const ciR = cis.filter(inR);
  for (const c of ciR) for (const y of c.symptoms || []) symCount[y] = (symCount[y] || 0) + 1;
  const sym = Object.entries(symCount).sort((a, b) => b[1] - a[1]).slice(0, 10);
  const symMax = sym[0]?.[1] || 1;

  // injections
  const injs = L('injection').reverse();
  let onTime = '', siteBars = '';
  if (injs.length >= 2) {
    const { ok, n: tot } = onSchedule(injs);
    if (tot) onTime = `${Math.round(ok / tot * 100)}%`;
  }
  const sites = {};
  for (const r of injs.filter(inR)) sites[r.site] = (sites[r.site] || 0) + 1;
  const sMax = Math.max(1, ...Object.values(sites));
  siteBars = Object.entries(sites).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<div><span>${esc(k)}</span><span class="tr"><i style="width:${v / sMax * 100}%"></i></span><span class="mut">${v}</span></div>`).join('');

  // pill adherence (last 30 days or since start)
  const from = U.add(t, -29);
  const adh = pillMeds().filter(m => m.slots.length).map(m => {
    const a = adherence(m, from, t);
    return a ? `<div><span>${esc(m.name)}</span><span class="tr"><i style="width:${a.pct}%"></i></span><span class="mut">${a.pct}%</span></div>` : '';
  }).join('');

  return `${top('Trends')}
    <div class="wrap">
      <div class="seg" style="margin-top:8px">${[[30, '30 days'], [90, '90 days'], [365, '1 year'], [0, 'All']].map(([v, l]) => `<button class="${tr.range === v ? 'on' : ''}" data-a="range" data-f="${v}">${l}</button>`).join('')}</div>
      ${tvn}
      <section class="sec"><h2>Mind and mood</h2><p class="sm mut">7-day average, with each check-in as a faint dot. Pick up to 4.</p>
        <div class="scroll chips" style="margin-top:10px">${s.scales.map(x => { const i = tr.sc.indexOf(x.k); return `<button class="chip ${i >= 0 ? 'on' : ''}" data-a="sc" data-f="${x.k}" ${i >= 0 ? `style="background:${COLORS[i]};border-color:${COLORS[i]}"` : ''}>${esc(x.l)}</button>`; }).join('')}</div>
        <div class="chart" id="ch-mood"></div></section>
      <section class="sec"><h2>Body</h2>
        <h3>Weight (${wu()})</h3><div class="chart" id="ch-weight"></div>
        ${mList.length ? `<h3 style="margin-top:18px">Measurements (${lu()})</h3><div class="scroll chips" style="margin-top:8px">${mList.map(m => `<button class="chip ${m.k === tr.meas ? 'on' : ''}" data-a="meas" data-f="${m.k}">${esc(m.l)}</button>`).join('')}</div><div class="chart" id="ch-meas"></div>` : ''}
        ${bp.length ? `<h3 style="margin-top:18px">Blood pressure</h3><p class="xs mut"><span style="color:${C.rose}">●</span> top &nbsp; <span style="color:${C.em}">●</span> bottom</p><div class="chart" id="ch-bp"></div>` : ''}
        ${slp.length ? `<h3 style="margin-top:18px">Sleep (hours)</h3><p class="xs mut">From Apple Health, by the morning you woke up. Line is the 7-day average.</p><div class="chart" id="ch-sleep"></div>` : ''}
        ${hr.length ? `<h3 style="margin-top:18px">Resting heart rate</h3><p class="xs mut">From Apple Health</p><div class="chart" id="ch-hr"></div>` : ''}
        ${!hl.length ? `<p class="sm mut" style="margin-top:14px"><a href="#health">Bring in weight, blood pressure, heart rate and sleep from Apple Health</a></p>` : ''}
      </section>
      <section class="sec"><h2>Changes noticed</h2>${heat}</section>
      ${sym.length ? `<section class="sec"><h2>Symptoms</h2><p class="sm mut">Days reported, out of ${U.plural(ciR.length, 'check-in')} in this range.</p><div class="bars" style="margin-top:10px">${sym.map(([k, v]) => `<div><span>${esc(k)}</span><span class="tr"><i style="width:${v / symMax * 100}%;background:${C.rose}"></i></span><span class="mut">${v}</span></div>`).join('')}</div></section>` : ''}
      <section class="sec"><h2>Labs</h2>${labList.length ? `<div class="scroll chips">${labList.map(l => `<button class="chip ${l.k === tr.lab ? 'on' : ''}" data-a="lab" data-f="${l.k}">${esc(l.l)}</button>`).join('')}</div><p class="xs mut" style="margin-top:8px">${esc(labDef.u)}${labDef.lo != null || labDef.hi != null ? ` · shaded band is your target (${labDef.lo ?? '…'}–${labDef.hi ?? '…'})` : ' · set a target range under More › Lab results'}</p><div class="chart" id="ch-lab"></div>` : '<p class="empty">Add lab results under More › Lab results.</p>'}</section>
      <section class="sec"><h2>Injections</h2>
        ${injs.length ? `<div class="grid2"><div class="card"><div class="stat">${injs.length}</div><p class="sm mut">logged in total</p></div><div class="card"><div class="stat">${onTime || '—'}</div><p class="sm mut">on schedule</p></div></div>
        <h3 style="margin-top:18px">Dose over time (mg)</h3><div class="chart" id="ch-dose"></div>
        <h3 style="margin-top:18px">Sites used in this range</h3><div class="bars" style="margin-top:10px">${siteBars || '<p class="empty">None in this range.</p>'}</div>` : '<p class="empty">Log an injection to see this.</p>'}
      </section>
      ${adh ? `<section class="sec"><h2>Pills taken</h2><p class="sm mut">Last 30 days, or since you started each one.</p><div class="bars" style="margin-top:10px">${adh}</div></section>` : ''}
    </div>`;
}
