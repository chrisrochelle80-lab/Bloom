// Entry forms (bottom sheets) and the actions that change data.
import { DB } from './db.js';
import * as U from './util.js';
import {
  S, L, F, find, med, injMeds, put, drop, saveSet, sheet, toast, rerender, vol, suggestSite, activeVial,
  ALL_SITES, LEVELS, POSES, poseName, FREQ, SLOTS, WD, weekly, freqKey, wu, lu, hasSpiro, blobUrl, photoFile, shareOrDownload, closeSheet
} from './core.js';
const { $, $$, esc } = U;

// Generic delete with undo. fx(sign) reverses side effects (stock, vial volume).
function deleter(rec, label, fx) {
  return async () => {
    await fx?.(-1);
    await drop(rec);
    await saveSet();
    rerender();
    toast(`${label} deleted`, 'Undo', async () => { await fx?.(1); await put(rec); await saveSet(); rerender(); });
  };
}

// ---------- injections ----------
async function applyInj(r, sign) {
  if (r.vialId && r.volMl) {
    const v = find(r.vialId);
    if (v) { v.remainMl = Math.max(0, U.r2(v.remainMl - sign * r.volMl)); await put(v); }
  }
  for (const id of r.sup || []) {
    const s = S.set.supplies.find(x => x.id === id);
    if (s && s.count != null) s.count = Math.max(0, s.count - sign * (s.perInj || 1));
  }
}

export function injForm(rec, medId) {
  const isNew = !rec;
  const meds = injMeds();
  const m = med(rec?.medId || medId) || meds[0];
  if (!m) { toast('Add your injection medication first'); location.hash = '#meds'; return; }
  const suggest = suggestSite(m);
  rec = rec ? { ...rec } : { type: 'injection', date: U.today(), time: U.nowTime(), medId: m.id, doseMg: m.dose, site: suggest, vialId: activeVial(m.id)?.id || '', pain: null, reactions: [], notes: '' };
  const vs = L('vial').filter(v => v.medId === m.id && (!v.done || v.id === rec.vialId));
  const sites = [...new Set([...(m.sites?.length ? m.sites : ALL_SITES), rec.site].filter(Boolean))];
  const lastUse = {};
  for (const r of L('injection')) if (r.medId === m.id && !(r.site in lastUse) && r.id !== rec.id) lastUse[r.site] = r.date;
  const body = `
    ${meds.length > 1 ? F.sel('med', 'Medication', meds.map(x => [x.id, x.name]), m.id) : ''}
    <div class="grid2">${F.date('date', 'Date', rec.date, 'required')}${F.time('time', 'Time', rec.time)}</div>
    <div class="grid2">${F.num('dose', 'Dose (mg)', rec.doseMg, 'required id="fdose"')}<label class="f"><span>Draw</span><input id="fvol" readonly tabindex="-1" value=""></label></div>
    <fieldset><legend>Injection site</legend><div class="chips">${sites.map(s => F.chip('site', s, s === rec.site, 'radio')).join('')}</div>
      <p class="hint">Suggested: <b>${esc(suggest)}</b>, the one you used longest ago.${Object.keys(lastUse).length ? ' Last used: ' + Object.entries(lastUse).slice(0, 4).map(([s, d]) => `${esc(s)} ${U.fmt(d)}`).join(', ') : ''}</p></fieldset>
    ${vs.length ? F.sel('vial', 'Drawn from vial', [['', 'Not tracked'], ...vs.map(v => [v.id, `${v.lot ? 'Lot ' + v.lot + ' · ' : ''}opened ${U.fmt(v.date)} · ${U.r2(v.remainMl)} mL left`])], rec.vialId) : `<p class="hint">Tip: add your vial under More › Medications and Bloom will count how many doses are left.</p>`}
    ${F.scale('pain', 'How much did it hurt?', rec.pain, 'Not at all', 'A lot')}
    <fieldset><legend>Afterwards</legend><div class="chips">${['Bruise', 'Bleeding', 'Lump', 'Itchy', 'Sore next day', 'Hit a nerve'].map(x => F.chip('react', x, rec.reactions?.includes(x))).join('')}</div></fieldset>
    ${F.area('notes', 'Notes', rec.notes, 'placeholder="How did it go?"')}`;
  sheet(isNew ? 'Log injection' : 'Injection', body, async fd => {
    const mm = med(fd.get('med') || m.id);
    const nr = {
      ...rec, medId: mm.id, date: fd.get('date'), time: fd.get('time'), doseMg: U.num(fd.get('dose')),
      site: fd.get('site') || '', vialId: fd.get('vial') || '', pain: U.num(fd.get('pain')),
      reactions: fd.getAll('react'), notes: fd.get('notes').trim()
    };
    nr.volMl = vol(mm, nr.doseMg);
    if (isNew) nr.sup = S.set.supplies.filter(s => s.count != null).map(s => s.id);
    else await applyInj(rec, -1);
    await applyInj(nr, 1);
    await put(nr); await saveSet(); rerender();
    toast(isNew ? `Injection logged · ${nr.site}` : 'Saved');
  }, {
    del: isNew ? null : deleter(rec, 'Injection', s => applyInj(rec, s)),
    init: f => {
      const upd = () => { const mm = med(f.med?.value || m.id); const v = vol(mm, U.num(f.dose.value)); f.querySelector('#fvol').value = v != null ? `${v} mL` : '—'; };
      f.dose.addEventListener('input', upd); f.med?.addEventListener('change', upd); upd();
    }
  });
}

// ---------- pills ----------
export async function togglePill(medId, slot) {
  const t = U.today(), m = med(medId);
  const ex = S.recs.find(r => r.type === 'pill' && r.date === t && r.medId === medId && r.slot === slot);
  if (ex) { await drop(ex); if (m.stock != null) m.stock += m.perDose || 1; }
  else { await put({ type: 'pill', date: t, time: U.nowTime(), medId, slot }); if (m.stock != null) m.stock = Math.max(0, m.stock - (m.perDose || 1)); }
  await saveSet(); rerender();
}
export async function prnPill(medId) {
  const t = U.today(), m = med(medId);
  const n = S.recs.filter(r => r.type === 'pill' && r.date === t && r.medId === medId).length;
  await put({ type: 'pill', date: t, time: U.nowTime(), medId, slot: n });
  if (m.stock != null) m.stock = Math.max(0, m.stock - (m.perDose || 1));
  await saveSet(); rerender();
  toast(`${m.name} logged`);
}

// ---------- daily check-in ----------
export function checkinForm(rec) {
  const t = U.today(), s = S.set;
  const isNew = !rec && !L('checkin').find(r => r.date === t);
  rec = rec || L('checkin').find(r => r.date === t) || { type: 'checkin', date: t, scales: {}, symptoms: [] };
  const syms = [...new Set([...s.symptoms, ...(rec.symptoms || [])])];
  const body = `
    ${F.date('date', 'Date', rec.date, 'required')}
    <div class="formsec"><h3>Mind and mood</h3><p class="hint">Tap a number. Tap it again to clear. Skip anything that doesn't fit today.</p>
      ${s.scales.map(x => F.scale('s_' + x.k, x.l, rec.scales?.[x.k], x.lo, x.hi)).join('')}</div>
    <div class="formsec"><h3>Body today</h3>
      <fieldset><legend>Anything you noticed?</legend><div class="chips">${syms.map(y => F.chip('sym', y, rec.symptoms?.includes(y))).join('')}</div></fieldset>
      ${F.text('symx', 'Something else (comma separated)', '', 'placeholder="e.g. vivid dreams"')}
      <div class="grid3">${F.num('weight', `Weight (${wu()})`, rec.weight)}${F.num('sys', 'BP top', rec.sys, 'inputmode="numeric"')}${F.num('dia', 'BP bottom', rec.dia, 'inputmode="numeric"')}</div>
      ${hasSpiro() ? '<p class="hint">Spironolactone can lower blood pressure, so a reading now and then is useful. Leave blank if you didn\'t take one.</p>' : ''}</div>
    <div class="formsec"><h3>In your words</h3>
      ${F.text('win', 'A good moment, a win, a bit of euphoria', rec.win)}
      ${F.area('note', 'Journal', rec.note, 'placeholder="Anything on your mind…"')}</div>`;
  sheet('Daily check-in', body, async fd => {
    const date = fd.get('date');
    const other = L('checkin').find(r => r.date === date && r.id !== rec.id);
    const extra = fd.get('symx').split(',').map(x => x.trim()).filter(Boolean);
    const nr = {
      ...rec, id: other?.id || rec.id, date,
      scales: Object.fromEntries(s.scales.map(x => [x.k, U.num(fd.get('s_' + x.k))]).filter(([, v]) => v != null)),
      symptoms: [...fd.getAll('sym'), ...extra], weight: U.num(fd.get('weight')), sys: U.num(fd.get('sys')), dia: U.num(fd.get('dia')),
      win: fd.get('win').trim(), note: fd.get('note').trim()
    };
    if (other && rec.id && rec.id !== other.id) await drop(rec);
    await put(nr); rerender();
    toast(isNew ? 'Check-in saved. Nice work showing up for yourself.' : 'Saved', null, null, 3000);
  }, { del: rec.id ? deleter(rec, 'Check-in') : null });
}

// ---------- weekly body check ----------
export function weeklyForm(rec) {
  const s = S.set, isNew = !rec;
  const prev = L('weekly').find(r => !rec || r.id !== rec.id);
  rec = rec || { type: 'weekly', date: U.today(), meas: {}, areas: { ...(prev?.areas ? Object.fromEntries(Object.entries(prev.areas).map(([k, v]) => [k, { lvl: v.lvl }])) : {}) } };
  const ms = [{ k: 'weight', l: `Weight (${wu()})` }, ...s.measures.map(m => ({ ...m, l: `${m.l} (${lu()})` }))];
  const body = `
    ${F.date('date', 'Date', rec.date, 'required')}
    <div class="formsec"><h3>Measurements</h3><p class="hint">Same time of day each week, tape level and snug but not tight.${prev ? ` Last time (${U.fmt(prev.date)}) in grey.` : ''}</p>
      <div class="grid2">${ms.map(m => F.num('m_' + m.k, m.l, rec.meas?.[m.k], prev?.meas?.[m.k] != null ? `placeholder="${prev.meas[m.k]}"` : '')).join('')}</div></div>
    <div class="formsec"><h3>Changes you've noticed so far</h3><p class="hint">Compared with before you started. ${prev && isNew ? 'Carried over from last week, so adjust what has moved.' : ''}</p>
      ${s.areas.map(a => `<div class="area">${F.scale('a_' + a.k, a.l, rec.areas?.[a.k]?.lvl, '', '', LEVELS.map((l, i) => [i, l]))}
        <input name="n_${a.k}" class="f" style="margin-top:8px;width:100%;min-height:44px;border-radius:12px;border:1.5px solid var(--line);background:var(--bg);padding:8px 12px;font-size:16px" placeholder="Note (optional)" value="${esc(rec.areas?.[a.k]?.note || '')}"></div>`).join('')}</div>
    <div class="formsec"><h3>Reflection</h3>${F.area('note', 'How did this week feel, in your body and in your head?', rec.note)}</div>`;
  sheet('Weekly body check', body, async fd => {
    const nr = {
      ...rec, date: fd.get('date'),
      meas: Object.fromEntries(ms.map(m => [m.k, U.num(fd.get('m_' + m.k))]).filter(([, v]) => v != null)),
      areas: Object.fromEntries(s.areas.map(a => [a.k, { lvl: U.num(fd.get('a_' + a.k)), note: (fd.get('n_' + a.k) || '').trim() }]).filter(([, v]) => v.lvl != null || v.note)),
      note: fd.get('note').trim()
    };
    await put(nr); rerender(); toast('Body check saved');
  }, { del: isNew ? null : deleter(rec, 'Body check') });
}

// ---------- labs ----------
export function labForm(rec) {
  const isNew = !rec;
  rec = rec || { type: 'lab', date: U.today(), vals: {} };
  const body = `${F.date('date', 'Date of blood draw', rec.date, 'required')}
    ${F.sel('timing', 'Timing', [['', 'Not sure'], ['trough', 'Trough (right before an injection)'], ['peak', 'Peak (1–2 days after)'], ['mid', 'Mid-cycle']], rec.timing)}
    <p class="hint">Fill in the ones you got. Edit the list and your provider's target ranges under Labs.</p>
    <div class="grid2">${S.set.labs.map(l => F.num('l_' + l.k, `${l.l} (${l.u})`, rec.vals?.[l.k])).join('')}</div>
    ${F.area('note', 'Notes', rec.note, 'placeholder="What did your provider say?"')}`;
  sheet(isNew ? 'Add lab results' : 'Lab results', body, async fd => {
    const nr = { ...rec, date: fd.get('date'), timing: fd.get('timing'), note: fd.get('note').trim(), vals: Object.fromEntries(S.set.labs.map(l => [l.k, U.num(fd.get('l_' + l.k))]).filter(([, v]) => v != null)) };
    await put(nr); rerender(); toast('Lab results saved');
  }, { del: isNew ? null : deleter(rec, 'Lab results') });
}

// ---------- appointments, questions, firsts ----------
export function apptForm(rec) {
  const isNew = !rec;
  rec = rec || { type: 'appt', date: U.add(U.today(), 7), time: '', provider: '', kind: 'Hormone check-in', notes: '' };
  const body = `<div class="grid2">${F.date('date', 'Date', rec.date, 'required')}${F.time('time', 'Time', rec.time)}</div>
    ${F.sel('kind', 'Type', ['Hormone check-in', 'Blood draw', 'Primary care', 'Therapy', 'Surgery consult', 'Voice training', 'Hair removal', 'Other'], rec.kind)}
    ${F.text('provider', 'Who / where', rec.provider)}
    ${F.area('notes', 'Notes: what was discussed, what changed', rec.notes)}`;
  sheet(isNew ? 'New appointment' : 'Appointment', body, async fd => {
    await put({ ...rec, date: fd.get('date'), time: fd.get('time'), kind: fd.get('kind'), provider: fd.get('provider').trim(), notes: fd.get('notes').trim() });
    rerender(); toast('Appointment saved');
  }, { del: isNew ? null : deleter(rec, 'Appointment') });
}
export function questionForm(rec) {
  const isNew = !rec;
  rec = rec || { type: 'question', date: U.today(), text: '', done: false, answer: '' };
  const body = `${F.area('text', 'Question for your provider', rec.text, 'required placeholder="e.g. Can we check my potassium?"')}
    <label class="row"><input type="checkbox" name="done" ${rec.done ? 'checked' : ''} style="width:24px;height:24px;accent-color:var(--em)"> Asked</label>
    ${F.area('answer', 'Answer', rec.answer)}`;
  sheet(isNew ? 'New question' : 'Question', body, async fd => {
    await put({ ...rec, text: fd.get('text').trim(), done: !!fd.get('done'), answer: fd.get('answer').trim() });
    rerender();
  }, { del: isNew ? null : deleter(rec, 'Question') });
}
export function firstForm(rec) {
  const isNew = !rec;
  rec = rec || { type: 'first', date: U.today(), title: '', note: '' };
  const body = `${F.date('date', 'Date', rec.date, 'required')}
    ${F.text('title', 'What happened?', rec.title, 'required placeholder="First time someone used my name, first bra, first compliment…"')}
    ${F.area('note', 'The story', rec.note)}`;
  sheet(isNew ? 'A first worth keeping' : 'A first', body, async fd => {
    await put({ ...rec, date: fd.get('date'), title: fd.get('title').trim(), note: fd.get('note').trim() });
    rerender(); toast('Saved to your milestones');
  }, { del: isNew ? null : deleter(rec, 'Entry') });
}

// ---------- medications & supplies ----------
export function medForm(m) {
  const isNew = !m;
  m = m ? { ...m } : { id: U.uid(), kind: 'pill', name: '', strength: '', slots: ['Daily'], perDose: 1, stock: null, refillAt: 7, conc: null, dose: null, interval: 7, sites: ALL_SITES.slice(0, 4), active: true };
  const inj = m.kind === 'injection';
  const body = `
    ${isNew ? F.sel('kind', 'Type', [['pill', 'Pill / tablet'], ['injection', 'Injection']], m.kind) : ''}
    ${F.text('name', 'Name', m.name, 'required')}
    <div data-k="injection" ${inj ? '' : 'hidden'}>
      <div class="grid2">${F.num('conc', 'Concentration (mg/mL)', m.conc)}${F.num('dose', 'Dose (mg)', m.dose)}</div>
      <div class="grid2" style="margin-top:14px">${F.num('interval', 'Every (days)', m.interval)}${F.date('eff', 'Dose change starts', U.today())}</div>
      <p class="hint">If you change the dose or schedule, Bloom keeps a history so you can see it on your charts.</p>
      <fieldset style="margin-top:14px"><legend>Sites you rotate through</legend><div class="chips">${ALL_SITES.map(s => F.chip('sites', s, m.sites?.includes(s))).join('')}</div></fieldset>
    </div>
    <div data-k="pill" ${inj ? 'hidden' : ''}>
      <div class="grid2">${F.text('strength', 'Strength', m.strength, 'placeholder="50 mg"')}${F.sel('freq', 'How often', FREQ, freqKey(m))}</div>
      <fieldset data-f="7" style="margin-top:14px" ${weekly(m) ? '' : 'hidden'}><legend>Which days</legend><div class="chips">${WD.map((d, i) => `<label class="chip"><input type="checkbox" name="wd" value="${i}" ${m.days?.includes(i) ? 'checked' : ''}>${d}</label>`).join('')}</div></fieldset>
      <div class="grid3" style="margin-top:14px">${F.num('perDose', 'Pills per dose', m.perDose)}${F.num('stock', 'Pills on hand', m.stock)}${F.num('refillAt', 'Warn at (days)', m.refillAt)}</div>
    </div>
    <label class="row"><input type="checkbox" name="active" ${m.active !== false ? 'checked' : ''} style="width:24px;height:24px;accent-color:var(--em)"> Currently taking</label>`;
  sheet(isNew ? 'Add medication' : m.name, body, async fd => {
    const kind = fd.get('kind') || m.kind;
    const nm = { ...m, kind, name: fd.get('name').trim(), active: !!fd.get('active') };
    if (kind === 'injection') {
      Object.assign(nm, { conc: U.num(fd.get('conc')), dose: U.num(fd.get('dose')), interval: U.num(fd.get('interval')) || 7, sites: fd.getAll('sites') });
      if (isNew || nm.dose !== m.dose || nm.interval !== m.interval) await put({ type: 'regimen', date: fd.get('eff') || U.today(), medId: nm.id, dose: nm.dose, interval: nm.interval });
    } else {
      const n = +fd.get('freq');
      if (n === 7) {
        const days = fd.getAll('wd').map(Number);
        if (!days.length) { toast('Pick at least one day'); return false; }
        nm.days = days.sort();
        if (/a week/i.test(nm.note || '')) delete nm.note;
      } else delete nm.days;
      Object.assign(nm, { strength: fd.get('strength').trim(), slots: n === 7 ? ['Daily'] : (m.slots?.length === n && !weekly(m) ? m.slots : SLOTS[n]), perDose: U.num(fd.get('perDose')) || 1, stock: U.num(fd.get('stock')), refillAt: U.num(fd.get('refillAt')) ?? 7 });
    }
    const i = S.set.meds.findIndex(x => x.id === m.id);
    if (i >= 0) S.set.meds[i] = nm; else S.set.meds.push(nm);
    await saveSet(); rerender(); toast('Saved');
  }, {
    del: isNew ? null : async () => { S.set.meds = S.set.meds.filter(x => x.id !== m.id); await saveSet(); rerender(); toast('Medication removed', 'Undo', async () => { S.set.meds.push(m); await saveSet(); rerender(); }); },
    delLabel: 'Remove medication',
    init: f => {
      f.kind?.addEventListener('change', () => $$('[data-k]', f).forEach(d => d.hidden = d.dataset.k !== f.kind.value));
      f.freq?.addEventListener('change', () => $('[data-f="7"]', f).hidden = f.freq.value !== '7');
    }
  });
}
export function refillForm(m) {
  sheet(`Refill ${m.name}`, `${F.num('n', 'Pills added', '', 'required autofocus')}<p class="hint">Currently ${m.stock ?? 'not counted'}.</p>`, async fd => {
    m.stock = (m.stock || 0) + (U.num(fd.get('n')) || 0); await saveSet(); rerender(); toast(`${m.name}: ${m.stock} on hand`);
  });
}
export function vialForm(v, medId) {
  const isNew = !v;
  const m = med(v?.medId || medId);
  v = v || { type: 'vial', medId: m.id, date: U.today(), totalMl: 5, remainMl: 5, lot: '', exp: '', done: false };
  const body = `<p class="sm mut">${esc(m.name)}${m.conc ? ` · ${m.conc} mg/mL` : ''}</p>
    <div class="grid2">${F.num('totalMl', 'Vial size (mL)', v.totalMl, 'required')}${F.num('remainMl', 'mL left', v.remainMl, 'required')}</div>
    <div class="grid2">${F.date('date', 'Opened', v.date)}${F.date('exp', 'Expires', v.exp)}</div>
    ${F.text('lot', 'Lot number', v.lot)}
    ${isNew ? '' : `<label class="row"><input type="checkbox" name="done" ${v.done ? 'checked' : ''} style="width:24px;height:24px;accent-color:var(--em)"> Finished / thrown away</label>`}
    <p class="hint">Bloom subtracts each logged dose from this vial. Correct "mL left" any time.</p>`;
  sheet(isNew ? 'Add vial' : 'Vial', body, async fd => {
    await put({ ...v, totalMl: U.num(fd.get('totalMl')), remainMl: U.num(fd.get('remainMl')), date: fd.get('date'), exp: fd.get('exp'), lot: fd.get('lot').trim(), done: !!fd.get('done') });
    rerender(); toast('Vial saved');
  }, {
    del: isNew ? null : deleter(v, 'Vial'),
    init: f => { if (isNew) f.totalMl.addEventListener('input', () => f.remainMl.value = f.totalMl.value); }
  });
}
export function supplyForm(s) {
  const isNew = !s;
  s = s ? { ...s } : { id: U.uid(), name: '', count: null, perInj: 1 };
  sheet(isNew ? 'Add supply' : s.name, `${F.text('name', 'Name', s.name, 'required')}
    <div class="grid2">${F.num('count', 'How many on hand', s.count)}${F.num('perInj', 'Used per injection', s.perInj)}</div>
    <p class="hint">Leave "on hand" empty to stop counting this one.</p>`, async fd => {
    const ns = { ...s, name: fd.get('name').trim(), count: U.num(fd.get('count')), perInj: U.num(fd.get('perInj')) ?? 1 };
    const i = S.set.supplies.findIndex(x => x.id === s.id);
    if (i >= 0) S.set.supplies[i] = ns; else S.set.supplies.push(ns);
    await saveSet(); rerender();
  }, { del: isNew ? null : async () => { S.set.supplies = S.set.supplies.filter(x => x.id !== s.id); await saveSet(); rerender(); }, delLabel: 'Remove' });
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

export function shootForm(onlyPose) {
  const shots = {};
  const lastOf = k => L('photo').find(p => p.pose === k);
  const poses = onlyPose ? POSES.filter(p => p.k === onlyPose) : POSES;
  const body = `${F.date('date', 'Date', U.today(), 'required')}
    <div class="card pk sm"><b>For photos you can compare:</b> same spot, same light, same distance, similar clothes. Your last photo of each pose is on the left to line up with. Take as many or as few as you like.</div>
    <div>${poses.map(p => {
      const last = lastOf(p.k);
      return `<div class="pose"><div class="ref">${last ? `<img src="${last.thumb}" alt="Last ${esc(p.l)} photo">` : 'No photo yet'}</div>
        <div><b>${esc(p.l)}</b><p class="xs mut">${esc(p.tip)}</p>${last ? `<p class="xs mut">Last: ${U.fmt(last.date)}</p>` : ''}</div>
        <label class="btn sm soft" data-slot="${p.k}" style="width:72px;height:96px;padding:0;overflow:hidden;position:relative">Take<input type="file" accept="image/*" data-pose="${p.k}" style="position:absolute;inset:0;opacity:0"></label></div>`;
    }).join('')}</div>
    ${F.text('note', 'Note (optional)', '', 'placeholder="How you felt, what you were wearing…"')}`;
  sheet('New photos', body, async fd => {
    const ks = Object.keys(shots);
    if (!ks.length) { toast('Take at least one photo first'); return false; }
    const date = fd.get('date'), note = fd.get('note').trim(), files = [];
    for (const k of ks) {
      const s = shots[k], id = U.uid();
      await DB.put('blobs', { id, mime: 'image/jpeg', buf: await s.blob.arrayBuffer() });
      await put({ type: 'photo', id, date, pose: k, thumb: s.thumb, w: s.w, h: s.h, note });
      files.push(new File([s.blob], `bloom-${date}-${k}.jpg`, { type: 'image/jpeg' }));
    }
    rerender();
    toast(`${ks.length} photo${ks.length > 1 ? 's' : ''} saved in Bloom`, 'Save to Photos', () => shareOrDownload(files), 9000);
  }, {
    saveLabel: 'Save',
    init: f => f.addEventListener('change', async e => {
      const inp = e.target.closest('input[type=file]');
      if (!inp?.files?.[0]) return;
      const k = inp.dataset.pose, lab = f.querySelector(`[data-slot="${k}"]`);
      lab.firstChild.textContent = '…';
      try {
        shots[k] = await processImage(inp.files[0]);
        lab.style.background = `center/cover url(${shots[k].thumb})`;
        lab.firstChild.textContent = '';
        lab.setAttribute('aria-label', 'Retake');
      } catch (err) { console.error(err); lab.firstChild.textContent = 'Take'; toast("Couldn't read that photo"); }
      inp.value = '';
    })
  });
}

export function photoView(p) {
  const same = L('photo').filter(x => x.pose === p.pose);
  const body = `<img class="full" id="pfull" src="${p.thumb}" alt="${esc(poseName(p.pose))} photo">
    <div class="row sb"><div><b>${esc(poseName(p.pose))}</b><p class="sm mut">${U.fmt(p.date, { wd: 1 })} · Day ${U.diff(S.set.startDate, p.date) + 1}</p></div></div>
    ${F.text('note', 'Note', p.note)}
    <div class="grid2"><button type="button" class="btn pk" id="psave">Save to Photos</button>${same.length > 1 ? `<a class="btn soft" href="#compare" id="pcmp">Compare</a>` : '<span></span>'}</div>`;
  sheet('Photo', body, async fd => { p.note = fd.get('note').trim(); await put(p); rerender(); }, {
    del: async () => {
      const b = await DB.get('blobs', p.id);
      await DB.del('blobs', p.id); await drop(p); rerender();
      toast('Photo deleted', 'Undo', async () => { if (b) await DB.put('blobs', b); await put(p); rerender(); });
    },
    init: async f => {
      f.querySelector('#psave').onclick = async () => shareOrDownload(await photoFile(p));
      const c = f.querySelector('#pcmp');
      if (c) c.onclick = () => { S.ui.cmp = { pose: p.pose, b: p.id }; closeSheet(); };
      const u = await blobUrl(p.id); if (u) f.querySelector('#pfull').src = u;
    }
  });
}

// ---------- quick add ----------
export function quickAdd() {
  const items = [
    ['inj', 'Injection', 'Dose, site, how it went'], ['checkin', 'Daily check-in', 'Mood, body, journal'],
    ['weekly', 'Body check', 'Measurements and changes'], ['shoot', 'Photos', 'Guided progress photos'],
    ['lab', 'Lab results', 'Hormone levels and more'], ['appt', 'Appointment', 'Upcoming or past visit'],
    ['question', 'Question for provider', 'Bring it to your next visit'], ['first', 'A first', 'A moment worth keeping']
  ];
  sheet('Add', `<div class="list">${items.map(([a, t, d]) => `<button type="button" class="chev" data-q="${a}"><div><b>${t}</b><p class="xs mut">${d}</p></div></button>`).join('')}</div>`, null, {
    init: f => f.addEventListener('click', e => {
      const b = e.target.closest('[data-q]'); if (!b) return;
      closeSheet();
      ({ inj: () => injForm(), checkin: () => checkinForm(), weekly: () => weeklyForm(), shoot: () => shootForm(), lab: () => labForm(), appt: () => apptForm(), question: () => questionForm(), first: () => firstForm() })[b.dataset.q]();
    })
  });
}

export const FORMS = { injection: r => injForm(r), checkin: r => checkinForm(r), weekly: r => weeklyForm(r), lab: r => labForm(r), appt: r => apptForm(r), question: r => questionForm(r), first: r => firstForm(r), photo: r => photoView(r), vial: r => vialForm(r) };
