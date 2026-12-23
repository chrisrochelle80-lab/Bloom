// Entry forms (bottom sheets) and the actions that change data.
import { DB } from './db.js';
import { hasCamera, takePhoto } from './camera.js';
import { backup } from './backup.js';
import { goalForm, goalNew, goalView } from './goals.js';
import { hairForm, sizeForm } from './care.js';
import { voiceForm } from './voice.js';
import { lightForm } from './regrow.js';
import { paperForm, personForm } from './papers.js';
import * as U from './util.js';
import {
  S, L, F, ICON, shown, word, siteName, siteLong, cap, find, med, injMeds, commit, put, saveSet, sheet, toast, rerender, vol, strength, suggestSite, activeVial, expired,
  doseOn, nextChange, nextDue, planOn, everyWeek, rated, suggests, fullCheck, fullDue, sinceShot, startMoves, drafts, keepDraft, resumeWith, clearDraft, arrivals, arrived, unread, backupDue, monthMarks, item, reschedule, ALL_SITES, LEVELS, POSES, HAIR, poseName, FREQ, SLOTS, WD, weekly, freqKey, wu, lu, hasSpiro, blobUrl, photoFile, shareOrDownload, closeSheet
} from './core.js';
import { REACT, sitePick, siteInit, spotForm, stepsDone, toSteps } from './shot.js';
const { $, $$, esc } = U;

const today = U.today;
const check = (name, on, label) => `<label class="row"><input type="checkbox" class="cb" name="${name}" ${on ? 'checked' : ''}> ${label}</label>`;

// Generic delete with undo.
export function deleter(rec, label) {
  return async () => {
    await commit({ del: [rec.id] });
    rerender();
    toast(`${label} deleted`, 'Undo', async () => { await put(rec); rerender(); });
  };
}

// ---------- injections ----------
// What logging (sign 1) or removing (sign -1) injections does to vials and supplies.
export function injChange(put, del, moves) {
  const vs = new Map(), used = {};
  for (const [r, sign] of moves) {
    const v = r.vialId && (vs.get(r.vialId) || find(r.vialId));
    if (v && r.volMl) {
      if (sign > 0) r.usedMl = U.r3(Math.min(v.remainMl, r.volMl));
      vs.set(v.id, { ...v, date: v.date || r.date, remainMl: U.r3(v.remainMl - sign * (r.usedMl ?? r.volMl)) });
    }
    for (const id of r.sup || []) used[id] = (used[id] || 0) + sign;
  }
  return {
    put: [...put, ...vs.values()], del,
    set: d => { for (const x of d.supplies) if (used[x.id] && x.count != null) x.count = Math.max(0, x.count - used[x.id] * (x.perInj || 1)); }
  };
}

export function injForm(rec, medId) {
  const isNew = !rec;
  const meds = injMeds();
  const m = med(rec?.medId || medId) || meds[0];
  if (!m) { toast('Add your injection medication first'); location.hash = '#meds'; return; }
  const suggest = suggestSite(m), late = isNew && U.lateNight(); // past midnight, it's down as the night before
  rec = rec ? { ...rec } : { type: 'injection', date: today(), time: late ? '23:59' : U.nowTime(), medId: m.id, doseMg: doseOn(m).dose, site: suggest, vialId: activeVial(m)?.id || '', pain: null, reactions: [], notes: '' };
  const vs = L('vial').filter(v => v.medId === m.id && (!v.done || v.id === rec.vialId));
  const sites = [...new Set([...(m.sites?.length ? m.sites : ALL_SITES), rec.site].filter(Boolean))];
  const used = {}, mlNow = vol(m, rec.doseMg, find(rec.vialId)), date = F.date('date', 'Date', rec.date, `required max="${U.calendarDay()}"`), time = F.time('time', 'Time', rec.time);
  for (const r of L('injection')) if (r.medId === m.id && !(r.site in used) && r.id !== rec.id) used[r.site] = r;
  const body = `
    ${meds.length > 1 ? F.sel('med', 'Medication', meds.map(x => [x.id, x.name]), m.id) : ''}
    <div class="shotup"><div class="note draw"><small>Draw</small><b id="fbig"></b><span id="fsum"></span></div>
    <p class="note warn sm" id="fwarn" role="status" hidden></p>
    ${late ? `<p class="hint">It's past midnight, so this goes down as last night. Change the date if you'd rather.</p>` : ''}
    <details id="fmore" ${isNew && mlNow != null && !late ? '' : 'open'}><summary class="it"><span class="grow"><b>Dose, vial and time</b><small>If anything is different this time</small></span><span class="go">Change</span></summary><div class="stack">
      <div class="grid2">${date}${time}</div>
      <div class="grid2">${F.num('dose', 'Dose (mg)', rec.doseMg, 'required min="0" id="fdose"')}<label class="f"><span>Draw</span><input id="fvol" readonly tabindex="-1" value=""></label></div>
      <p class="hint" id="fcalc" aria-live="polite"></p>
      ${vs.length ? F.sel('vial', 'Drawn from vial', [['', 'Not tracked'], ...vs.map(v => [v.id, vialName(m, v)])], rec.vialId) : `<p class="hint">Tip: add your vial under More › Medications and Bloom will count how many doses are left.</p>`}</div></details>
    ${isNew ? '<button type="button" class="it chev" id="fsteps"><span class="grow"><b>Supplies and steps</b></span></button>' : ''}</div>
    ${sitePick(sites, rec.site, isNew ? suggest : '', used)}
    ${F.scale('pain', 'How much did it hurt?', rec.pain, 'Not at all', 'A lot')}
    <fieldset id="freact"><legend>Afterwards</legend><div class="chips">${REACT.map(x => F.chip('react', x, rec.reactions?.includes(x))).join('')}</div></fieldset>
    ${F.area('notes', 'Notes', rec.notes, 'placeholder="How did it go?"')}
    ${isNew && suggests('spot') ? '<p class="hint" id="fnext">Bloom asks how the spot feels tomorrow.</p>' : ''}`;
  sheet(isNew ? 'Log a shot' : 'Shot', body, async fd => {
    const mm = med(fd.get('med') || m.id);
    const nr = {
      ...rec, medId: mm.id, date: fd.get('date'), time: fd.get('time'), doseMg: U.num(fd.get('dose')),
      site: fd.get('site') || '', vialId: fd.get('vial') || '', pain: U.num(fd.get('pain')),
      reactions: fd.getAll('react'), notes: fd.get('notes').trim()
    };
    delete nr.usedMl;
    nr.volMl = vol(mm, nr.doseMg, find(nr.vialId));
    if (isNew) nr.sup = S.set.supplies.filter(s => s.count != null).map(s => s.id);
    await commit(() => injChange([nr], [], isNew ? [[nr, 1]] : [[rec, -1], [nr, 1]]));
    if (isNew && nr.date === today()) { S.ui.bloomed = true; stepsDone(); } // open the first petal of the new cycle
    rerender();
    const ask = isNew && backupDue();
    toast(isNew ? `Shot logged${nr.site ? `, ${siteName(nr.site)}` : ''}` : 'Saved', ask && 'Back up', ask && (() => backup()), ask ? 9000 : 0);
  }, {
    draft: { type: 'injection', id: rec.id, med: m.id },
    del: isNew ? null : async () => {
      await commit(() => injChange([], [rec.id], [[rec, -1]]));
      rerender();
      toast('Shot deleted', 'Undo', async () => { const r = { ...rec }; await commit(() => injChange([r], [], [[r, 1]])); rerender(); });
    },
    init: f => {
      const spot = siteInit(f), steps = $('#fsteps', f); if (steps) steps.onclick = toSteps;
      f.addEventListener('invalid', () => { $('#fmore', f).open = true; }, true);
      const upd = () => {
        const mm = med(f.med?.value || m.id), v = find(f.vial?.value), mg = U.num(f.dose.value), c = strength(mm, v), ml = vol(mm, mg, v);
        $('#fvol', f).value = ml != null ? `${ml} mL` : '—';
        $('#fcalc', f).innerHTML = ml == null ? 'Add the strength from the vial label under More › Medications to see how much to draw.' : `${mg} mg ÷ ${c} mg/mL = ${ml} mL.`;
        const on = f.date.value === today(), soon = isNew && on && suggests('spot');
        $('#fbig', f).textContent = ml != null ? `${ml} mL` : mg != null ? `${mg} mg` : 'Add your dose';
        $('#fsum', f).innerHTML = [`${ml != null ? `${mg} mg at ${c} mg/mL, ` : ''}${on ? ml != null ? 'today' : 'Today' : U.fmt(f.date.value, { wd: 1 })}${f.time.value ? ` at ${U.fmtTime(f.time.value)}` : ''}`, v?.date && `From the vial opened ${U.fmt(v.date)}`].filter(Boolean).map(esc).join('<br>');
        $('#freact', f).hidden = soon; if ($('#fnext', f)) $('#fnext', f).hidden = !soon;
        const w = [], date = f.date.value, usual = doseOn(mm, date).dose, last = L('injection').find(r => r.medId === mm.id && r.id !== rec.id && r.date <= date), gap = last && U.diff(last.date, date);
        if (isNew && last && gap < doseOn(mm, date).interval - 1) w.push(`You already logged a shot ${gap ? `${U.plural(gap, 'day')} before this` : 'on this day'}${date === today() ? `. The next one is due ${U.fmt(nextDue(mm), { wd: 1 })}` : ''}.`);
        if (mg && usual && (mg >= usual * 1.5 || mg <= usual / 1.5)) w.push(`Your dose is set to ${usual} mg, and this says ${mg} mg.`);
        if (ml != null && mm.conc && c !== mm.conc) w.push(`This vial is ${c} mg/mL, not your usual ${mm.conc}. Check the label.`);
        if (v && isNew && expired(v)) w.push(`This vial expired ${U.fmt(v.exp)}.`);
        if (v && isNew && ml > v.remainMl + 1e-6) w.push(`Only ${v.remainMl} mL is left in this vial.`);
        $('#fwarn', f).innerHTML = w.map(esc).join('<br>'); $('#fwarn', f).hidden = !w.length;
      };
      f.dose.addEventListener('input', upd); f.date.addEventListener('change', () => { if (late) f.time.value = f.date.value === today() ? '23:59' : U.nowTime(); upd(); }); f.time.addEventListener('change', upd); f.vial?.addEventListener('change', upd); upd();
      // Another medication has its own dose, sites and vials, so start the form again for it.
      f.med?.addEventListener('change', () => { if (isNew) injForm(null, f.med.value); else upd(); });
      return () => { spot(); upd(); };
    }
  });
}
export const vialName = (m, v) => [v.lot && `Lot ${v.lot}`, v.conc && v.conc !== m.conc && `${v.conc} mg/mL`, v.date ? `opened ${U.fmt(v.date)}` : 'not opened yet', `${v.remainMl} mL left`, expired(v) && 'expired'].filter(Boolean).join(', ');

// ---------- pills ----------
// Stock is adjusted by what was really taken off the count, so unticking puts back the same amount.
export async function togglePill(medId, slot, t = today()) {
  await commit(() => {
    const ex = S.recs.find(r => r.type === 'pill' && r.date === t && r.medId === medId && r.slot === slot);
    const m = med(medId), n = m.perDose || 1, used = m.stock == null ? null : Math.min(m.stock, n);
    return {
      put: ex ? [] : [{ type: 'pill', date: t, time: t === today() ? U.nowTime() : '', medId, slot, used }], del: ex ? [ex.id] : [],
      set: d => { const x = d.meds.find(y => y.id === medId); if (x.stock != null) x.stock = U.r2(ex ? x.stock + (ex.used ?? n) : x.stock - used); }
    };
  });
  rerender();
}
// Ticking pills for a day that has passed.
export function pillDay(date = U.add(today(), -1)) {
  const rows = d => S.set.meds.filter(m => m.kind === 'pill' && planOn(m, d)).flatMap(m => m.slots.map((sl, i) => item(esc(m.name), [esc(m.strength || ''), m.slots.length > 1 && esc(sl.toLowerCase())].filter(Boolean).join(', '),
    { data: `data-p="${m.id}" data-slot="${i}"`, tick: S.recs.some(r => r.type === 'pill' && r.date === d && r.medId === m.id && r.slot === i) }))).join('') || '<p class="empty">No pills were due that day.</p>';
  sheet('Pills on a past day', `${F.date('date', 'Day', date, `required max="${today()}"`)}<div id="pd">${rows(date)}</div>`, null, {
    init: f => {
      const draw = () => { $('#pd', f).innerHTML = rows(f.date.value || date); };
      f.date.addEventListener('change', draw);
      f.addEventListener('click', async e => { const b = e.target.closest('[data-p]'); if (!b) return; try { await togglePill(b.dataset.p, +b.dataset.slot, f.date.value); draw(); } catch (err) { console.error(err); toast('Not saved. Please try again.'); } });
    }
  });
}
export async function prnPill(medId) {
  const t = today();
  const [r] = await commit(() => {
    const m = med(medId), used = m.stock == null ? null : Math.min(m.stock, m.perDose || 1);
    return {
      put: [{ type: 'pill', date: t, time: U.nowTime(), medId, slot: 100 + S.recs.filter(r => r.type === 'pill' && r.date === t && r.medId === medId).length, used }],
      set: d => { const x = d.meds.find(y => y.id === medId); if (x.stock != null) x.stock = U.r2(x.stock - used); }
    };
  });
  rerender();
  toast(`${med(medId).name} logged at ${U.fmtTime(r.time)}`, 'Undo', async () => {
    await commit({ del: [r.id], set: d => { const x = d.meds.find(y => y.id === medId); if (x?.stock != null) x.stock = U.r2(x.stock + (r.used ?? 1)); } });
    rerender();
  });
}

// ---------- which day is Day 1 ----------
export function startFix() {
  const was = S.set.startDate, first = L('injection').at(-1)?.date; if (!first) return;
  sheet('Which day is Day 1?', `<p>Your first shot is logged on <b>${U.fmt(first, { wd: 1 })}</b>, and your start date is set to <b>${U.fmt(was, { wd: 1 })}</b>. Day counts and milestones run from the start date.</p><button type="button" class="btn soft wide" id="keepst">Keep ${U.fmt(was)}</button>`, async () => {
    await commit({ put: startMoves(first), set: d => { d.startDate = first; } }); rerender(); toast(`${U.fmt(first)} is now Day 1`);
  }, { saveLabel: `Make ${U.fmt(first)} Day 1`, init: f => { $('#keepst', f).onclick = async () => { await saveSet(d => { d.keepStart = true; }); closeSheet(); rerender(); }; } });
}

// ---------- daily check-in ----------
export const blank = date => ({ type: 'checkin', date, scales: {}, symptoms: [], weight: null, sys: null, dia: null, win: '', note: '' });
// One tap on Today saves at once. Tapping the chosen one again clears it, unless it's the second half of a double tap.
let lastTap = {};
export async function tapMood(k, v) {
  const t = today(), again = lastTap.k === k && lastTap.v === v && Date.now() - lastTap.at < 700;
  if (again) return;
  lastTap = { k, v, at: Date.now() };
  const [r] = await commit(() => {
    const ci = L('checkin').find(x => x.date === t), nr = { ...(ci || blank(t)), scales: { ...ci?.scales } };
    if (nr.scales[k] === v) delete nr.scales[k]; else nr.scales[k] = v;
    const rest = Object.keys(nr.scales).length || nr.symptoms?.length || nr.weight != null || nr.sys != null || nr.dia != null || nr.win || nr.note;
    return rest ? { put: [nr] } : { del: ci ? [ci.id] : [] };
  });
  // A check-in that's half typed for today has to agree with the tap.
  for (const d of drafts()) if (d.type === 'checkin' && draftDate(d) === t) {
    clearDraft(d); keepDraft({ ...d, id: r?.id, vals: [...d.vals.filter(x => x[0] !== 's_' + k), ...(r?.scales[k] ? [['s_' + k, String(r.scales[k])]] : [])] });
  }
  rerender();
}
// Blood pressure on its own, for the week before a visit. It goes into the day's check-in, one reading a day.
export function bpForm() {
  const t = U.today(), ci = L('checkin').find(x => x.date === t);
  sheet('Blood pressure', `<p class="hint" style="margin-top:0">Sit quietly for five minutes first, with your back supported, feet flat and your arm resting at heart height. It's best without coffee, nicotine or exercise in the half hour before.</p>
    <div class="grid2">${F.num('sys', 'Top number', ci?.sys, 'required inputmode="numeric" min="0"')}${F.num('dia', 'Bottom number', ci?.dia, 'required inputmode="numeric" min="0"')}</div>`, async fd => {
    const sys = Math.round(U.num(fd.get('sys'))), dia = Math.round(U.num(fd.get('dia')));
    if (!(sys > dia && sys >= 50 && sys <= 280 && dia >= 25 && dia <= 180)) { toast('Check those two numbers. The top one is the bigger one.', null, null, 3500); return false; }
    const [r] = await commit(() => { const now = L('checkin').find(x => x.date === t); return { put: [{ ...(now || blank(t)), sys, dia }] }; });
    for (const d of drafts()) if (d.type === 'checkin' && draftDate(d) === t) { clearDraft(d); keepDraft({ ...d, id: r.id, vals: [...d.vals.filter(x => !/^(sys|dia)$/.test(x[0])), ['sys', String(sys)], ['dia', String(dia)]] }); }
    rerender(); toast('Reading saved'); bpNote(sys, dia);
  });
}
// The American Heart Association's limit for a very high reading, and the usual one for a low one.
export function bpNote(sys, dia) {
  const high = sys > 180 || dia > 120, low = sys < 90 || dia < 60; if (!high && !low) return;
  setTimeout(() => sheet(high ? "That's very high" : "That's on the low side", high
    ? `<p>Sit quietly for a few minutes and take it again. If it's still that high, call your provider now.</p><p style="margin-top:12px"><b>Call 911</b> if you also have chest pain, back pain, trouble breathing, numbness or weakness, or trouble seeing or speaking.</p><a class="btn danger wide" style="margin-top:18px" href="tel:911">Call 911</a><a class="lnk out" href="#signs">When to get help</a>`
    : `<p>That's normal for some people. If you feel dizzy, faint or unusually tired, sit or lie down, and call your provider today. Some medicines lower blood pressure.</p><a class="lnk out" href="#signs">When to get help</a>`, null), 60);
}
const draftDate = d => d.vals.find(x => x[0] === 'date')?.[1];
export function checkinForm(rec) {
  const t = U.today(), s = S.set;
  const isNew = !rec && !L('checkin').find(r => r.date === t);
  rec = rec || L('checkin').find(r => r.date === t) || blank(t);
  const syms = [...new Set([...s.symptoms, ...(rec.symptoms || [])])];
  // Six scales up front and the rest one tap away, or all together if you use them.
  const six = s.scales.slice(0, 6), rest = s.scales.slice(6), last = L('checkin').find(r => r.id !== rec.id && Object.keys(r.scales || {}).length > 1);
  const used = (r, l) => l.some(x => r?.scales?.[x.k] != null), names = l => cap(l.map(x => x.l.toLowerCase()).join(', '));
  const more = (open, title, sub, id, html) => `<details ${open ? 'open' : ''}><summary class="it"><span class="grow"><b>${title}</b><small ${id ? `id="${id}"` : ''}>${sub}</small></span><span class="go">Show</span></summary>${html}</details>`;
  const body = `<div>${six.map(x => F.dots(x, rec.scales?.[x.k])).join('')}
    ${rest.length ? (used(rec, rest) || used(last, rest) ? '' : `<details><summary class="it"><span class="grow"><b>${rest.length} more</b><small>${esc(names(rest))}</small></span><span class="go">Show</span></summary>`) + rest.map(x => F.dots(x, rec.scales?.[x.k])).join('') + (used(rec, rest) || used(last, rest) ? '' : '</details>') : ''}
    ${more(false, 'Anything in your body?', rec.symptoms?.length ? esc(rec.symptoms.join(', ')) : 'Symptoms and changes you noticed', 'symsum', `<div class="chips" style="padding:4px 0 14px">${syms.map(y => F.chip('sym', y, rec.symptoms?.includes(y))).join('')}</div>${F.text('symx', 'Something else (separate with commas)', '', 'placeholder="vivid dreams"')}<p class="hint">Swelling or pain in one leg, chest pain and trouble breathing need care right away. <a href="#signs">When to get help</a></p><div style="height:16px"></div>`)}
    ${more(rec.weight != null || rec.sys != null, 'Weight and blood pressure', 'Only if you measured today', '', `<div class="grid3" style="padding-bottom:6px">${F.num('weight', `Weight (${wu()})`, rec.weight, 'min="0"')}${F.num('sys', 'BP top', rec.sys, 'inputmode="numeric" min="0"')}${F.num('dia', 'BP bottom', rec.dia, 'inputmode="numeric" min="0"')}</div>${hasSpiro() ? '<p class="hint">Spironolactone can lower blood pressure, so a reading now and then is useful.</p>' : ''}<div style="height:16px"></div>`)}
    <div style="border-top:1px solid var(--line);padding-top:18px" class="stack">${F.text('win', 'A good moment', rec.win, 'placeholder="A win, a laugh, a bit of euphoria"')}
      ${F.area('note', 'Anything on your mind', rec.note)}</div></div>`;
  sheet(rec.date === t ? 'How was today?' : `How was ${U.fmt(rec.date)}?`, body, async fd => {
    const date = fd.get('date');
    const other = L('checkin').find(r => r.date === date && r.id !== rec.id);
    const extra = fd.get('symx').split(',').map(x => x.trim()).filter(Boolean);
    const nr = {
      ...rec, id: other?.id || rec.id, date,
      scales: { ...rec.scales, ...Object.fromEntries(s.scales.map(x => [x.k, U.num(fd.get('s_' + x.k))])) },
      symptoms: [...new Set([...fd.getAll('sym'), ...extra])], weight: U.num(fd.get('weight')), sys: U.num(fd.get('sys')), dia: U.num(fd.get('dia')),
      win: fd.get('win').trim(), note: fd.get('note').trim()
    };
    for (const k of Object.keys(nr.scales)) if (nr.scales[k] == null) delete nr.scales[k];
    // Moving an entry onto a day that already has one replaces that day's entry.
    await commit({ put: [nr], del: other && rec.id && rec.id !== other.id ? [rec.id] : [] }); rerender();
    toast('Check-in saved');
    if (date === t && nr.sys != null && nr.dia != null && (nr.sys !== rec.sys || nr.dia !== rec.dia)) bpNote(nr.sys, nr.dia);
  }, {
    big: true, tall: true, saveLabel: 'Save check-in', draft: { type: 'checkin', id: rec.id }, del: rec.id ? deleter(rec, 'Check-in') : null,
    right: `<label class="when"><input type="date" name="date" value="${rec.date}" max="${t}" required aria-label="Date"></label>`,
    init: f => {
      const upd = () => { // the word under each scale follows your choice
        for (const q of $$('.q5', f)) { const v = $('input:checked', q)?.value; $('small', q).textContent = v ? word(s.scales.find(x => x.k === q.dataset.k), +v) : ''; }
        const y = $$('[name=sym]:checked', f).map(i => i.value); $('#symsum', f).textContent = y.length ? y.join(', ') : 'Symptoms and changes you noticed';
        $('h1', f).textContent = f.date.value === today() || !f.date.value ? 'How was today?' : `How was ${U.fmt(f.date.value)}?`;
      };
      f.addEventListener('click', () => setTimeout(upd)); f.date.addEventListener('change', upd);
      return upd;
    }
  });
}

// Values saved for things that aren't tracked any more. They have no box in the form, so editing must carry them over.
const untracked = (was, list) => Object.fromEntries(Object.entries(was || {}).filter(([k]) => !list.some(x => x.k === k)));

// ---------- weekly body check ----------
// Measuring the same place each time matters more than which place.
const WHERE = { bust: 'fullest part', underbust: 'just below, snug', waist: 'narrowest part', belly: 'at your belly button', hips: 'widest part', thigh: 'widest part', arm: 'halfway, relaxed', shoulders: 'widest part' };
// Two weeks in is the earliest there's a change to rate. Ratings saved before then can still be edited.
const tooSoon = d => U.diff(S.set.startDate, d) < 14;
const both = (a, b) => { const l = [a, b].map(U.num).filter(v => v != null); return l.length ? U.r2(U.avg(l)) : null; };
export function weeklyForm(rec) {
  const s = S.set, isNew = !rec, full = rec ? !!Object.keys(rec.areas || {}).length : fullDue(U.today());
  const others = L('weekly').filter(r => !rec || r.id !== rec.id), prev = others[0], lastRated = rated().find(r => r.id !== rec?.id);
  const ask = !!s.areas.length && (!!Object.keys(rec?.areas || {}).length || !tooSoon(rec?.date || U.today()));
  rec = rec || { type: 'weekly', date: U.today(), meas: {}, areas: ask ? Object.fromEntries(Object.entries(lastRated?.areas || {}).map(([k, v]) => [k, { lvl: v.lvl }])) : {} };
  const ms = [{ k: 'weight', l: `Weight (${wu()})`, wk: true }, ...s.measures.map(m => ({ ...m, wk: everyWeek(m), l: `${esc(m.l)} (${lu()})${WHERE[m.k] ? `<small>${WHERE[m.k]}</small>` : ''}` }))];
  const often = ms.filter(m => m.wk), slow = ms.filter(m => !m.wk), open = full || slow.some(m => rec.meas?.[m.k] != null);
  // The belly is measured twice and averaged, since the tape rarely lands in exactly the same place.
  const was = m => { const r = others.find(x => x.meas?.[m.k] != null); return r ? `placeholder="${U.r1(r.meas[m.k])}"` : ''; };
  const field = m => m.k !== 'belly' ? F.num('m_' + m.k, m.l, rec.meas?.[m.k], was(m))
    : `<div class="twice"><div class="grid2">${F.num('m_belly', m.l, rec.meas?.belly, was(m))}${F.num('belly2', `${esc(m.l.split(' (')[0])} again (${lu()})<small>tape off, then back on</small>`, '')}</div><p class="hint" id="avg" aria-live="polite"></p></div>`;
  const names = [...slow.slice(0, 3).map(m => s.measures.find(x => x.k === m.k).l), ask && 'what has changed'].filter(Boolean), next = fullCheck();
  const body = `
    ${F.date('date', 'Date', rec.date, `required max="${today()}"`)}
    <div class="formsec"><h3>Measurements</h3><p class="hint">Same time of day each week, tape level and snug but not tight.${prev ? ' Last time is in grey.' : ''}</p>
      <div class="grid2">${often.map(field).join('')}</div></div>
    ${slow.length || ask ? `<details class="formsec" id="slow" ${open ? 'open' : ''}><summary class="it"><span class="grow"><b>Once a month</b><small>${open ? (isNew ? 'Everything else. Leave out what you like.' : 'Everything else') : `${esc(cap(joined(names).toLowerCase()))}. Next around ${U.fmt(next, { year: 0 })}.`}</small></span><span class="go">Show</span></summary>
      ${slow.length ? `<div class="grid2">${slow.map(field).join('')}</div>` : ''}
      ${!ask && s.areas.length && isNew ? `<p class="hint">From ${U.fmt(U.add(s.startDate, 14))}, this also asks what has changed since you started.</p>` : ''}
      ${ask ? `<h3>What has changed since you started?</h3><p class="hint">Rate the change, not how much there is.${lastRated && isNew ? ' Your last ratings are filled in, so adjust what has moved.' : ''}</p>
      ${s.areas.map(a => `<div class="area">${F.scale('a_' + a.k, a.l, rec.areas?.[a.k]?.lvl, '', '', LEVELS.map((l, i) => [i, i ? l : 'No change']))}
        <input name="n_${a.k}" class="f" style="margin-top:10px" aria-label="Note about ${esc(a.l.toLowerCase())}" placeholder="Note (optional)" value="${esc(rec.areas?.[a.k]?.note || '')}"></div>`).join('')}` : ''}</details>` : ''}
    <div class="formsec"><h3>Reflection</h3>${F.area('note', 'How do you feel, in your body and in your head?', rec.note)}</div>`;
  let seen = open; // ratings are only saved once you've looked at them
  sheet(isNew && full && prev ? 'Monthly body check' : 'Body check', body, async fd => {
    const nr = {
      ...rec, date: fd.get('date'),
      meas: { ...untracked(rec.meas, ms), ...Object.fromEntries(ms.map(m => [m.k, m.k === 'belly' ? both(fd.get('m_belly'), fd.get('belly2')) : U.num(fd.get('m_' + m.k))]).filter(([, v]) => v != null)) },
      areas: !seen ? (isNew ? {} : rec.areas || {}) : { ...(isNew ? {} : untracked(rec.areas, s.areas)), ...Object.fromEntries(s.areas.map(a => [a.k, { lvl: U.num(fd.get('a_' + a.k)), note: (fd.get('n_' + a.k) || '').trim() }]).filter(([, v]) => v.lvl != null || v.note)) },
      note: fd.get('note').trim()
    };
    await put(nr); rerender(); toast('Body check saved');
  }, {
    draft: { type: 'weekly', id: rec.id }, del: isNew ? null : deleter(rec, 'Body check'),
    init: f => {
      const far = lu() === 'cm' ? 1 : .5, more = $('#slow', f), upd = () => {
        if (!f.belly2) return;
        const a = U.num(f.m_belly.value), b = U.num(f.belly2.value), gap = a != null && b != null && U.r2(Math.abs(a - b));
        $('#avg', f).textContent = gap === false ? 'Measure twice and Bloom averages the two.' : gap > far ? `Those are ${gap} ${lu()} apart. Measure once more and keep the two that are closest.` : `Bloom saves the average, ${both(a, b)} ${lu()}.`;
      };
      more?.addEventListener('toggle', () => { if (more.open) seen = true; });
      f.addEventListener('input', upd); upd();
      // Words that come back after a restart may be in the part that's folded away.
      const at = k => $(`[name=a_${k}]:checked`, more)?.value ?? '';
      return () => { upd(); if (more && ($$('input[type=number], input.f', more).some(x => x.value) || s.areas.some(a => at(a.k) !== String(rec.areas?.[a.k]?.lvl ?? '')))) more.open = seen = true; };
    }
  });
}

// ---------- labs ----------
export function labForm(rec, date) {
  const isNew = !rec;
  rec = rec || { type: 'lab', date: date || U.today(), vals: {} };
  const body = `${F.date('date', 'Date of blood draw', rec.date, `required max="${today()}"`)}
    ${F.sel('timing', 'Timing', [['', 'Not sure'], ['trough', 'Trough (right before an injection)'], ['peak', 'Peak (1–2 days after)'], ['mid', 'Mid-cycle']], rec.timing)}
    <p class="hint" id="lwhen"></p>
    <p class="hint">Fill in the ones you got. Edit the list and your provider's targets on the Lab results page.</p>
    <div class="grid2">${S.set.labs.map(l => F.num('l_' + l.k, `${esc(l.l)} (${esc(l.u)})`, rec.vals?.[l.k])).join('')}</div>
    ${F.area('note', 'Notes', rec.note, 'placeholder="What did your provider say?"')}`;
  sheet(isNew ? 'Add lab results' : 'Lab results', body, async fd => {
    const nr = { ...rec, date: fd.get('date'), timing: fd.get('timing'), note: fd.get('note').trim(), vals: { ...untracked(rec.vals, S.set.labs), ...Object.fromEntries(S.set.labs.map(l => [l.k, U.num(fd.get('l_' + l.k))]).filter(([, v]) => v != null)) } };
    await put(nr); rerender(); toast('Lab results saved');
  }, {
    draft: { type: 'lab', id: rec.id }, del: isNew ? null : deleter(rec, 'Lab results'),
    init: f => {
      let own = !isNew; f.timing.addEventListener('change', () => { own = true; });
      const upd = () => { // levels depend on how long after a shot the blood was drawn
        const w = sinceShot(f.date.value), every = doseOn(injMeds()[0] || {}, f.date.value).interval;
        $('#lwhen', f).textContent = w ? `${cap(w.text)} on ${U.fmt(w.date)}${w.same ? ', and on the day of another' : ''}.` : f.date.value && f.date.value <= S.set.startDate ? 'From before you started, so this is your baseline.' : '';
        if (!own) f.timing.value = !w ? '' : w.days >= every - 1 ? 'trough' : w.days <= 2 ? 'peak' : 'mid';
      };
      f.date.addEventListener('change', upd); upd();
      return () => { own = true; upd(); };
    }
  });
}

// ---------- appointments, questions, firsts ----------
export function apptForm(rec, pre) {
  const isNew = !rec;
  rec = rec || { type: 'appt', date: U.add(U.today(), 7), time: '', provider: '', kind: 'Hormone check-in', notes: '', ...pre };
  const body = `<div class="grid2">${F.date('date', 'Date', rec.date, 'required')}${F.time('time', 'Time', rec.time)}</div>
    ${F.sel('kind', 'Type', ['Hormone check-in', 'Blood draw', 'Primary care', 'Therapy', 'Surgery consult', 'Voice training', 'Hair removal', 'Other'], rec.kind)}
    ${F.text('provider', 'Who / where', rec.provider)}
    ${F.area('notes', 'Notes: what was discussed, what changed', rec.notes)}`;
  sheet(isNew ? 'New appointment' : 'Appointment', body, async fd => {
    await put({ ...rec, date: fd.get('date'), time: fd.get('time'), kind: fd.get('kind'), provider: fd.get('provider').trim(), notes: fd.get('notes').trim() });
    rerender(); toast('Appointment saved');
  }, { draft: { type: 'appt', id: rec.id }, del: isNew ? null : deleter(rec, 'Appointment') });
}
export function questionForm(rec) {
  const isNew = !rec;
  rec = rec || { type: 'question', date: U.today(), text: '', done: false, answer: '' };
  const body = `${F.area('text', 'Question for your provider', rec.text, 'required placeholder="e.g. Can we check my potassium?"')}
    ${check('done', rec.done, 'Asked')}
    ${F.area('answer', 'Answer', rec.answer)}`;
  sheet(isNew ? 'New question' : 'Question', body, async fd => {
    await put({ ...rec, text: fd.get('text').trim(), done: !!fd.get('done'), answer: fd.get('answer').trim() });
    rerender();
  }, { draft: { type: 'question', id: rec.id }, del: isNew ? null : deleter(rec, 'Question') });
}
export function firstForm(rec, pre) {
  const isNew = !rec;
  rec = rec || { type: 'first', date: U.today(), title: '', note: '', ...pre };
  const body = `${F.date('date', 'Date', rec.date, `required max="${today()}"`)}
    ${F.text('title', 'What happened?', rec.title, 'required placeholder="First time someone used my name, first bra, first compliment…"')}
    ${F.area('note', 'The story', rec.note)}`;
  sheet(isNew ? 'A first worth keeping' : 'A first', body, async fd => {
    await put({ ...rec, date: fd.get('date'), title: fd.get('title').trim(), note: fd.get('note').trim() });
    rerender(); toast('Saved to your milestones');
  }, { draft: { type: 'first', id: rec.id }, del: isNew ? null : deleter(rec, 'Entry') });
}

// ---------- letters to yourself ----------
const span = n => n < 12 ? `${n} months` : U.plural(n / 12, 'year');
const joined = l => l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l.at(-1)}` : l[0];
export function letterForm(rec) {
  const isNew = !rec;
  rec = rec || { type: 'letter', date: today(), text: '' };
  const to = arrivals(rec);
  sheet(isNew ? 'A letter to yourself' : 'Edit your letter', `<p>Write to the person you'll be. Bloom brings it back to you at ${joined(to.map(a => span(a.n)))}, starting ${U.fmt(to[0].date, { long: 1, year: 1 })}.</p>
    ${F.area('text', 'Dear me,', rec.text, 'required style="min-height:38vh" placeholder="How do you feel today? What are you hoping for? What are you nervous about? What do you want to remember about right now?"')}`, async fd => {
    const text = fd.get('text').trim(); if (!text) { toast('Write a few words first'); return false; }
    await put({ ...rec, text }); rerender(); toast(isNew ? `Sealed until ${U.fmt(to[0].date)}` : 'Letter saved');
  }, { tall: true, saveLabel: isNew ? 'Seal it' : 'Save', draft: { type: 'letter', id: rec.id }, del: isNew ? null : deleter(rec, 'Letter') });
}
// Until its day comes a letter stays sealed, but it's yours, so you can still open or change it.
export function letterView(l, early) {
  const due = arrived(l), next = arrivals(l).find(a => a.date > today());
  if (!due && !early) {
    sheet('Sealed letter', `<p>You wrote this on <b>${U.fmt(l.date, { long: 1, year: 1 })}</b>. It comes back to you on <b>${U.fmt(next.date, { long: 1, year: 1 })}</b>.</p>
      <button type="button" class="btn soft wide" id="ledit">Change it</button><button type="button" class="lnk" id="lopen">Read it now</button>`, null, {
      init: f => { $('#ledit', f).onclick = () => letterForm(l); $('#lopen', f).onclick = () => letterView(l, true); }
    });
    return;
  }
  const month = due && monthMarks().find(m => m.k === due.n);
  sheet('A letter from you', `<p class="sm mut">You wrote this on ${U.fmt(l.date, { long: 1, year: 1 })}, ${l.date < S.set.startDate ? `${U.plural(U.diff(l.date, S.set.startDate), 'day')} before you started` : `on day ${U.diff(S.set.startDate, l.date) + 1}`}.</p>
    <div class="letter">${esc(l.text)}</div>
    ${due ? `<button type="button" class="btn soft wide" id="lnew">Write the next one</button>${month ? `<button type="button" class="lnk" id="lrecap">See your month ${month.k} recap</button>` : ''}` : ''}
    ${next && due ? `<p class="hint">This one comes back again on ${U.fmt(next.date, { long: 1, year: 1 })}.</p>` : ''}`, null, {
    tall: true, del: deleter(l, 'Letter'), delLabel: 'Delete letter',
    init: f => {
      if ($('#lnew', f)) $('#lnew', f).onclick = () => letterForm();
      if ($('#lrecap', f)) $('#lrecap', f).onclick = () => { S.ui.rk = month.k; closeSheet(); if (location.hash === '#recap') rerender(); else location.hash = '#recap'; };
      if (unread(l)) put({ ...l, seen: due.n }).then(rerender).catch(console.error);
    }
  });
}

// ---------- medications & supplies ----------
export function medForm(m) {
  const isNew = !m;
  m = m ? structuredClone(m) : { id: U.uid(), kind: 'pill', name: '', strength: '', slots: ['Daily'], perDose: 1, stock: null, refillAt: 7, conc: null, dose: null, interval: 7, sites: ALL_SITES.slice(0, 4), active: true };
  const inj = m.kind === 'injection', now = inj ? doseOn(m) : {}, next = inj && nextChange(m), since = m.sched?.[0]?.from || today();
  const body = `
    ${isNew ? F.sel('kind', 'Type', [['pill', 'Pill / tablet'], ['injection', 'Injection']], m.kind) : ''}
    ${F.text('name', 'Name', m.name, 'required')}
    <div data-k="injection" ${inj ? '' : 'hidden'}>
      <div class="grid2">${F.num('conc', 'Usual strength (mg/mL)', m.conc, 'min="0"')}${F.num('dose', 'Dose (mg)', now.dose, 'min="0"')}</div>
      <div class="grid2" style="margin-top:14px">${F.num('interval', 'Every (days)', now.interval || 7, 'min="1" max="365" step="1" inputmode="numeric"')}${F.date('eff', isNew ? 'First dose on' : 'Dose change starts', today())}</div>
      ${next ? `<p class="hint"><b>Changing to ${next.dose} mg every ${next.interval} days on ${U.fmt(next.date)}.</b> Edit or delete that from the Journal.</p>` : ''}
      <p class="hint">If you change the dose or schedule, Bloom uses it from the date you pick and keeps the history for your charts.</p>
      <fieldset style="margin-top:14px"><legend>Sites you rotate through</legend><div class="chips">${ALL_SITES.map(s => F.chip('sites', s, m.sites?.includes(s), 'checkbox', cap(siteLong(s)))).join('')}</div></fieldset>
    </div>
    <div data-k="pill" ${inj ? 'hidden' : ''}>
      <div class="grid2">${F.text('strength', 'Strength', m.strength, 'placeholder="50 mg"')}${F.sel('freq', 'How often', FREQ, freqKey(m))}</div>
      <fieldset data-f="7" style="margin-top:14px" ${weekly(m) ? '' : 'hidden'}><legend>Which days</legend><div class="chips">${WD.map((d, i) => `<label class="chip"><input type="checkbox" name="wd" value="${i}" ${m.days?.includes(i) ? 'checked' : ''}>${d}</label>`).join('')}</div></fieldset>
      <div class="grid3" style="margin-top:14px">${F.num('perDose', 'Pills per dose', m.perDose, 'min="0"')}${F.num('stock', 'Pills on hand', m.stock, 'min="0"')}${F.num('refillAt', 'Warn at (days)', m.refillAt, 'min="0"')}</div>
      <div style="margin-top:14px">${F.date('since', 'Count doses from', since, `max="${today()}"`)}</div>
      <p class="hint">Used for the "taken" percentage, so days before this don't count as missed.</p>
    </div>
    ${check('active', m.active !== false, 'Currently taking')}`;
  sheet(isNew ? 'Add medication' : m.name, body, async fd => {
    const kind = fd.get('kind') || m.kind;
    const nm = { ...m, kind, name: fd.get('name').trim(), active: !!fd.get('active') };
    const add = [];
    if (kind === 'injection') {
      const dose = U.num(fd.get('dose')), interval = U.num(fd.get('interval')) || 7, eff = fd.get('eff') || today();
      Object.assign(nm, { conc: U.num(fd.get('conc')), sites: fd.getAll('sites') });
      if (isNew || dose !== now.dose || interval !== now.interval) {
        // Changing the same start date twice replaces it rather than stacking up.
        const same = S.recs.find(r => r.type === 'regimen' && r.medId === m.id && r.date === eff);
        add.push({ ...(same || { type: 'regimen', medId: nm.id }), date: eff, dose, interval });
        if (eff <= today() || isNew) Object.assign(nm, { dose, interval });
      }
    } else {
      const n = +fd.get('freq');
      if (n === 7) {
        const days = fd.getAll('wd').map(Number);
        if (!days.length) { toast('Pick at least one day'); return false; }
        nm.days = days.sort();
        if (/a week/i.test(nm.note || '')) delete nm.note;
      } else delete nm.days;
      Object.assign(nm, { strength: fd.get('strength').trim(), slots: n === 7 ? ['Daily'] : (m.slots?.length === n && !weekly(m) ? m.slots : SLOTS[n]), perDose: U.num(fd.get('perDose')) || 1, stock: U.num(fd.get('stock')), refillAt: U.num(fd.get('refillAt')) ?? 7 });
      const from = fd.get('since') || today();
      nm.sched = isNew ? reschedule(nm, from) : reschedule(nm, today());
      if (!isNew && from !== since) nm.sched = nm.sched.filter((x, i, a) => !a[i + 1] || a[i + 1].from > from).map((x, i) => i ? x : { ...x, from });
    }
    await commit({ put: add, set: d => { const i = d.meds.findIndex(x => x.id === m.id); if (i >= 0) d.meds[i] = nm; else d.meds.push(nm); } });
    rerender(); toast('Saved');
  }, {
    del: isNew ? null : async () => {
      const was = structuredClone(med(m.id)), i = S.set.meds.findIndex(x => x.id === m.id);
      await saveSet(d => { d.meds = d.meds.filter(x => x.id !== m.id); }); rerender();
      toast('Medication removed', 'Undo', async () => { await saveSet(d => d.meds.splice(i, 0, was)); rerender(); });
    },
    delLabel: 'Remove medication',
    init: f => {
      f.kind?.addEventListener('change', () => $$('[data-k]', f).forEach(d => d.hidden = d.dataset.k !== f.kind.value));
      f.freq?.addEventListener('change', () => $('[data-f="7"]', f).hidden = f.freq.value !== '7');
    }
  });
}
// One step in a medicine's dose history.
export function regimenForm(rec) {
  const m = med(rec.medId);
  sheet('Dose change', `<p class="sm mut">${esc(m?.name || 'Medication')}</p>${F.date('date', 'Starts', rec.date, 'required')}
    <div class="grid2">${F.num('dose', 'Dose (mg)', rec.dose, 'required min="0"')}${F.num('interval', 'Every (days)', rec.interval, 'required min="1" max="365" step="1" inputmode="numeric"')}</div>`, async fd => {
    await put({ ...rec, date: fd.get('date'), dose: U.num(fd.get('dose')), interval: U.num(fd.get('interval')) || 7 }); rerender(); toast('Saved');
  }, { del: deleter(rec, 'Dose change') });
}
export function refillForm(m) {
  sheet(`Refill ${m.name}`, `${F.num('n', 'Pills added', '', 'required autofocus')}<p class="hint">Currently ${m.stock ?? 'not counted'}.</p>`, async fd => {
    await saveSet(d => { const x = d.meds.find(y => y.id === m.id); x.stock = U.r2((x.stock || 0) + (U.num(fd.get('n')) || 0)); });
    rerender(); toast(`${m.name}: ${med(m.id).stock} on hand`);
  });
}
export function vialForm(v, medId) {
  const isNew = !v;
  const m = med(v?.medId || medId);
  if (!m) { toast('That medication was removed'); return; }
  v = v || { type: 'vial', medId: m.id, date: today(), totalMl: 5, remainMl: 5, conc: m.conc, lot: '', exp: '', done: false };
  const body = `<p class="sm mut">${esc(m.name)}</p>
    ${F.num('conc', 'Strength on this vial\'s label (mg/mL)', v.conc ?? m.conc, 'required min="0.01"')}
    <p class="hint" id="vwarn"></p>
    <div class="grid2">${F.num('totalMl', 'Vial size (mL)', v.totalMl, 'required min="0"')}${F.num('remainMl', 'mL left', v.remainMl, 'required min="0"')}</div>
    <div class="grid2">${F.date('date', 'Opened', v.date, `max="${today()}"`)}${F.date('exp', 'Expires', v.exp)}</div>
    ${F.text('lot', 'Lot number', v.lot)}
    ${isNew ? '' : check('done', v.done, 'Finished / thrown away')}
    <p class="hint">Bloom works out how much to draw from this vial's own strength, and subtracts each logged dose. Leave Opened empty for a spare. Correct "mL left" any time.</p>`;
  sheet(isNew ? 'Add vial' : 'Vial', body, async fd => {
    await put({ ...v, conc: U.num(fd.get('conc')), totalMl: U.num(fd.get('totalMl')), remainMl: U.num(fd.get('remainMl')), date: fd.get('date'), exp: fd.get('exp'), lot: fd.get('lot').trim(), done: !!fd.get('done') });
    rerender(); toast('Vial saved');
  }, {
    draft: { type: 'vial', id: v.id, med: m.id }, del: isNew ? null : deleter(v, 'Vial'),
    init: f => {
      if (isNew) f.totalMl.addEventListener('input', () => f.remainMl.value = f.totalMl.value);
      const upd = () => { const c = U.num(f.conc.value), d = doseOn(m).dose; $('#vwarn', f).innerHTML = c && d ? `Your ${d} mg dose is ${U.r3(d / c)} mL from this vial.${m.conc && c !== m.conc ? ` <b class="wr">Different from your usual ${m.conc} mg/mL. Check the label.</b>` : ''}` : ''; };
      f.conc.addEventListener('input', upd); upd();
    }
  });
}
export function supplyForm(s) {
  const isNew = !s;
  s = s ? { ...s } : { id: U.uid(), name: '', count: null, perInj: 1 };
  sheet(isNew ? 'Add supply' : s.name, `${F.text('name', 'Name', s.name, 'required')}
    <div class="grid2">${F.num('count', 'How many on hand', s.count)}${F.num('perInj', 'Used per shot', s.perInj)}</div>
    <p class="hint">Leave "on hand" empty to stop counting this one.</p>`, async fd => {
    const ns = { ...s, name: fd.get('name').trim(), count: U.num(fd.get('count')), perInj: U.num(fd.get('perInj')) ?? 1 };
    await saveSet(d => { const i = d.supplies.findIndex(x => x.id === s.id); if (i >= 0) d.supplies[i] = ns; else d.supplies.push(ns); }); rerender();
  }, { del: isNew ? null : async () => { await saveSet(d => { d.supplies = d.supplies.filter(x => x.id !== s.id); }); rerender(); }, delLabel: 'Remove' });
}

// ---------- photos ----------
function canvasFrom(img, max) {
  const r = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.round(img.naturalWidth * r); c.height = Math.round(img.naturalHeight * r);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c;
}
export async function processImage(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const big = canvasFrom(img, 1800);
    const blob = await new Promise(r => big.toBlob(r, 'image/jpeg', 0.86));
    const thumb = canvasFrom(img, 420).toDataURL('image/jpeg', 0.72);
    return { blob, thumb, w: big.width, h: big.height };
  } finally { URL.revokeObjectURL(url); }
}

// only: the poses to take, or all of them. Hairline and crown join the full set once hair regrowth is in use.
export function shootForm(only, shots = {}) {
  const lastOf = k => L('photo').find(p => p.pose === k), look = s => s ? `style="background:center/cover url(${s.thumb})"` : '';
  const hair = only === HAIR, poses = POSES.filter(p => only ? only.includes(p.k) : !HAIR.includes(p.k) || S.set.regrow || lastOf(p.k));
  const body = `${F.date('date', 'Date', today(), `required max="${today()}"`)}
    <p class="note sm">Same spot, same light, same distance, ${hair ? 'dry hair' : 'similar clothes'}. ${hasCamera() ? 'The camera shows your last photo faintly, so you can line up with it.' : 'Your last photo of each pose is on the left to line up with.'} Take as many or as few as you like.</p>
    <div>${poses.map(p => {
      const last = lastOf(p.k);
      return `<div class="pose"><div class="ref">${last ? `<img src="${last.thumb}" alt="Last ${esc(p.l)} photo">` : 'No photo yet'}</div>
        <div><b>${esc(p.l)}</b><p class="xs mut">${esc(p.tip)}</p>${last ? `<p class="xs mut">Last: ${U.fmt(last.date)}</p>` : ''}</div>
        ${hasCamera() ? `<button type="button" class="btn soft take" data-slot="${p.k}" ${look(shots[p.k])} aria-label="${shots[p.k] ? 'Retake' : 'Take'} ${esc(p.l.toLowerCase())} photo">${shots[p.k] ? '' : 'Take'}</button>`
          : `<label class="btn soft take" data-slot="${p.k}" ${look(shots[p.k])}><span>${shots[p.k] ? '' : 'Take'}</span><input type="file" accept="image/*" data-pose="${p.k}" aria-label="Take ${esc(p.l.toLowerCase())} photo"></label>`}</div>`;
    }).join('')}</div>
    ${F.text('note', 'Note (optional)', '', `placeholder="${hair ? 'Days since washing, products you use…' : 'How you felt, what you were wearing…'}"`)}`;
  sheet('New photos', body, async fd => {
    const ks = Object.keys(shots);
    if (!ks.length) { toast('Take at least one photo first'); return false; }
    const date = fd.get('date'), note = fd.get('note').trim(), files = [], recs = [], blobs = [];
    for (const k of ks) {
      const s = shots[k], id = U.uid();
      blobs.push({ id, mime: 'image/jpeg', buf: await s.blob.arrayBuffer() });
      recs.push({ type: 'photo', id, date, pose: k, thumb: s.thumb, w: s.w, h: s.h, note });
      files.push(new File([s.blob], `bloom-${date}-${k}.jpg`, { type: 'image/jpeg' }));
    }
    await commit({ put: recs, putBlobs: blobs });
    rerender();
    toast(`${ks.length} photo${ks.length > 1 ? 's' : ''} saved in Bloom`, 'Save to Photos', () => shareOrDownload(files), 9000);
  }, {
    saveLabel: 'Save', undo: () => Object.keys(shots).length && (() => shootForm(only, shots)),
    init: f => {
      const add = async (k, file) => {
        const b = $(`[data-slot="${k}"]`, f), w = b.querySelector('span') || b; w.textContent = '…';
        try {
          shots[k] = await processImage(file);
          b.style.background = `center/cover url(${shots[k].thumb})`; w.textContent = '';
          (b.querySelector('input') || b).setAttribute('aria-label', `Retake ${poseName(k).toLowerCase()} photo`);
        } catch (err) { console.error(err); w.textContent = shots[k] ? '' : 'Take'; toast("Couldn't read that photo"); }
      };
      f.addEventListener('change', async e => { const i = e.target.closest('input[type=file]'); if (i?.files?.[0]) { await add(i.dataset.pose, i.files[0]); i.value = ''; } });
      f.addEventListener('click', async e => {
        const b = e.target.closest('button[data-slot]'); if (!b) return;
        const k = b.dataset.slot, last = lastOf(k), p = POSES.find(x => x.k === k), pic = await takePhoto({ label: p.l, tip: p.tip, guide: last && (await blobUrl(last.id).catch(() => null) || last.thumb) });
        if (pic) await add(k, pic);
      });
    }
  });
}

export function photoView(p) {
  const same = L('photo').filter(x => x.pose === p.pose);
  const body = `<img class="full" id="pfull" src="${p.thumb}" alt="${esc(poseName(p.pose))} photo">
    <div class="row sb"><div><b>${esc(poseName(p.pose))}</b><p class="sm mut">${U.fmt(p.date, { wd: 1 })}, ${U.dayLabel(S.set.startDate, p.date).toLowerCase()}</p></div></div>
    ${F.text('note', 'Note', p.note)}
    <div class="grid2"><button type="button" class="btn soft" id="psave">Save to Photos</button>${same.length > 1 ? `<a class="btn soft" href="#compare" id="pcmp">Compare</a>` : '<span></span>'}</div>`;
  sheet('Photo', body, async fd => { await put({ ...p, note: fd.get('note').trim() }); rerender(); }, {
    del: async () => {
      const b = await DB.get('blobs', p.id);
      await commit({ del: [p.id], delBlobs: [p.id] }); rerender();
      toast('Photo deleted', 'Undo', async () => { await commit({ put: [p], putBlobs: b ? [b] : [] }); rerender(); });
    },
    init: async f => {
      f.querySelector('#psave').onclick = async () => { const x = await photoFile(p); if (x) shareOrDownload(x); else toast('Only the small version is on this phone. The full one is in your backup with photos.', null, null, 5000); };
      const c = f.querySelector('#pcmp');
      if (c) c.onclick = () => { S.ui.cmp = { pose: p.pose, b: p.id }; closeSheet(); };
      const u = await blobUrl(p.id); if (u) f.querySelector('#pfull').src = u;
    }
  });
}

// ---------- quick add ----------
export function quickAdd() {
  const most = [['inj', 'Shot', 'injection'], ['checkin', 'Check-in', 'checkin'], ['shoot', 'Photos', 'photo'], ['weekly', 'Body check', 'weekly']];
  const rest = [
    ['Your care', [['lab', 'Lab results', 'lab'], ['appt', 'Appointment', 'appt'], ['question', 'Question to ask', 'question'], ['hair', 'Hair removal', 'hair', 'hair']]],
    ['To look back on', [['first', 'A first', 'first', 'milestones'], ['letter', 'Letter to yourself', 'letter', 'milestones'], ['voice', 'Voice recording', 'voice', 'voice'], ['goal', 'A goal', 'goal', 'goals']]],
    ['Your life', [['size', 'A size that fits', 'size', 'sizes'], ['paper', 'Name or ID change', 'paper', 'papers'], ['person', 'Someone who knows', 'person', 'people']]]
  ].map(([h, l]) => [h, l.filter(x => shown(x[3]))]).filter(x => x[1].length);
  const tile = ([a, t, ic]) => `<button type="button" data-q="${a}"><span class="ic ${a === 'inj' ? 'cyc' : ''}">${ICON[ic]}</span><b>${t}</b></button>`;
  sheet('Add', `<div class="tiles big">${most.map(tile).join('')}</div>${rest.map(([h, l]) => `<section class="tset"><h3>${h}</h3><div class="tiles">${l.map(tile).join('')}</div></section>`).join('')}`, null, {
    init: f => f.addEventListener('click', e => {
      const b = e.target.closest('[data-q]'); if (!b) return;
      closeSheet();
      ({ inj: () => injForm(), checkin: () => checkinForm(), weekly: () => weeklyForm(), shoot: () => shootForm(), lab: () => labForm(), appt: () => apptForm(), question: () => questionForm(), first: () => firstForm(), letter: () => letterForm(), goal: () => goalNew(), voice: () => voiceForm(), hair: () => hairForm(), size: () => sizeForm(), paper: () => paperForm(), person: () => personForm() })[b.dataset.q]();
    })
  });
}

// Open a form again with what was typed in it before.
const OPEN = {
  spot: d => find(d.id) && spotForm(find(d.id)),
  injection: d => injForm(find(d.id), d.med), letter: d => letterForm(find(d.id)), goal: d => goalForm(find(d.id), d.med), weekly: d => weeklyForm(find(d.id)), lab: d => labForm(find(d.id)),
  appt: d => apptForm(find(d.id)), question: d => questionForm(find(d.id)), first: d => firstForm(find(d.id)), vial: d => vialForm(find(d.id), d.med),
  light: d => lightForm(find(d.id)), hair: d => hairForm(find(d.id)), size: d => sizeForm(find(d.id)), paper: d => paperForm(find(d.id)), person: d => personForm(find(d.id))
};
// A check-in belongs to its day, which may have been saved some other way or have passed since.
OPEN.checkin = d => { const day = draftDate(d); checkinForm(find(d.id) || (day && (L('checkin').find(r => r.date === day) || blank(day)))); };
export function reopen(d) {
  if (!OPEN[d?.type] || (d.id && !find(d.id))) { clearDraft(d); rerender(); return; }
  resumeWith(d, () => OPEN[d.type](d));
}

export const FORMS = { injection: r => injForm(r), checkin: r => checkinForm(r), weekly: r => weeklyForm(r), lab: r => labForm(r), appt: r => apptForm(r), question: r => questionForm(r), first: r => firstForm(r), photo: r => photoView(r), vial: r => vialForm(r), regimen: r => regimenForm(r), letter: r => letterView(r), goal: r => goalView(r), voice: r => voiceForm(r), hair: r => hairForm(r), light: r => lightForm(r), size: r => sizeForm(r), paper: r => paperForm(r), person: r => personForm(r) };
