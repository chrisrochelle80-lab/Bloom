// Shot day: where shots go, a picture of the spots, supplies and steps, and how the spot feels the next day.
import * as U from './util.js';
import { S, L, F, SITES, siteKind, siteName, cap, find, injMeds, vol, strength, doseOn, nextDue, offDay, activeVial, suggestSite, suggests, item, top, put, saveSet, sheet, toast, rerender, closeSheet } from './core.js';
const { $, $$, esc } = U;

export const REACT = ['Bruise', 'Bleeding', 'Lump', 'Itchy', 'Red or warm', 'Sore next day', 'Hit a nerve'];

// ---------- the picture ----------
// Drawn like a mirror, so your left is on the left. The back is only there if one of the spots is.
const BODY = `<g class="bd"><circle cx="60" cy="17" r="12.5"/><path d="M54 27h12v9H54z"/><path d="M42 38q18-6 36 0l-2 34q-2 14 3 30 4 14 2 24H39q-2-10 2-24 5-16 3-30z"/>
  <path d="M41 122h17.5l-1.5 54-2 50h-9l-3-50z"/><path d="M79 122H61.500l1.500 54 2 50h9l3-50z"/><path class="arm" d="M38 48L26 82 17 112M82 48l12 34 9 30"/></g>`;
const AT = { thigh: [46, 158], ventrogluteal: [42, 115], deltoid: [36, 53], abdomen: [51, 91], dorsogluteal: [50, 118] };
export function bodyPic(sites, { on = '', last = '' } = {}) {
  const one = (list, name) => `<figure><svg viewBox="8 0 104 232" aria-hidden="true">${BODY}${list.map(s => {
    const [x, y] = AT[siteKind(s)], cx = s[0] === 'L' ? x : 120 - x;
    return `<g data-site="${esc(s)}" class="${s === on ? 'on' : ''} ${s === last ? 'last' : ''}"><circle class="hit" cx="${cx}" cy="${y}" r="13"/><circle class="pt" cx="${cx}" cy="${y}" r="7"/></g>`;
  }).join('')}</svg><figcaption><span>Left</span>${name ? `<b>${name}</b>` : ''}<span>Right</span></figcaption></figure>`;
  const known = sites.filter(s => AT[siteKind(s)]), back = known.filter(s => siteKind(s) === 'dorsogluteal'), front = known.filter(s => !back.includes(s));
  return `${front.length || !back.length ? one(front, back.length ? 'Front' : '') : ''}${back.length ? one(back, 'Back') : ''}`;
}
// The spots to choose from: a list beside the picture, with when each was last used and how that went.
export function sitePick(sites, on, suggest, used) {
  const last = Object.entries(used).filter(([s]) => sites.includes(s)).sort((a, b) => b[1].date.localeCompare(a[1].date))[0]?.[0] || '';
  const sub = s => {
    const r = used[s], sore = (r?.reactions || []).filter(x => x !== 'Bleeding').map(x => x.toLowerCase());
    return `${s === suggest ? 'Next in turn, ' : ''}${r ? `last used ${U.fmt(r.date)}` : 'not used yet'}${sore.length ? `. ${cap(sore.join(', '))} that time` : ''}`;
  };
  return `<fieldset class="sites"><legend>Where</legend><div class="spots"><div class="pics">${bodyPic(sites, { on, last })}</div>
    <div class="list">${sites.map(s => `<label class="row pick"><input type="radio" class="cb" name="site" value="${esc(s)}" ${s === on ? 'checked' : ''}><span>${esc(cap(siteName(s)))}<small>${esc(cap(sub(s)))}</small></span></label>`).join('')}</div></div>
    <p class="hint" id="fsite" aria-live="polite"></p>${last ? '<p class="hint">The pink spot is your last shot.</p>' : ''}</fieldset>`;
}
// Keeps the picture and the note under it in step with the list. A tap on the picture picks that spot too.
export function siteInit(f) {
  const show = () => {
    const s = $('[name=site]:checked', f)?.value || '';
    $$('[data-site]', f).forEach(g => g.classList.toggle('on', g.dataset.site === s));
    $('#fsite', f).textContent = SITES[siteKind(s)]?.how || '';
  };
  $('.spots', f)?.addEventListener('click', e => {
    const g = e.target.closest('[data-site]'), r = g && $$('[name=site]', f).find(x => x.value === g.dataset.site);
    if (r && !r.checked) { r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); }
  });
  f.addEventListener('change', e => { if (e.target.name === 'site') show(); });
  show();
  return show;
}

// ---------- the next day ----------
// One question from the day after a shot until three days after it. Answering it, or noting anything on the shot, ends it.
export const spotAsk = (t = U.today()) => suggests('spot') && L('injection').find(r => U.diff(r.date, t) >= 1 && U.diff(r.date, t) <= 3 && !r.spot && !r.reactions?.length && r.site) || null;
const shotDay = r => U.diff(r.date, U.today()) === 1 ? "yesterday's" : `${U.pd(r.date).toLocaleDateString(undefined, { weekday: 'long' })}'s`;
export function spotRow() {
  const r = spotAsk(); if (!r) return '';
  return `<div class="it spot"><span class="grow"><b>How's your ${esc(siteName(r.site))}?</b><small>After ${shotDay(r)} shot</small></span><button type="button" class="lnk" data-a="spotok" data-id="${r.id}">Fine</button><button type="button" class="lnk" data-a="spotbad" data-id="${r.id}">Not great</button></div>`;
}
export async function spotOk(id) {
  const r = find(id); if (!r) return;
  await put({ ...r, spot: U.today() }); rerender();
  toast('Good', 'Undo', async () => { const { spot, ...was } = find(id) || r; await put(was); rerender(); });
}
export function spotForm(r) {
  sheet("How's the spot?", `<p>${esc(cap(siteName(r.site)))}, after ${shotDay(r)} shot.</p>
    <fieldset><legend>What do you notice?</legend><div class="chips">${REACT.map(x => F.chip('react', x, r.reactions?.includes(x))).join('')}</div></fieldset>
    ${F.area('notes', 'Notes', r.notes, 'placeholder="Where, how big, how it feels"')}
    <div class="note warn"><b>Get care today if</b><p style="margin-top:4px">redness is spreading, it's getting hotter or more painful, there's pus, or you have a fever.</p></div>`, async fd => {
    await put({ ...find(r.id), spot: U.today(), reactions: fd.getAll('react'), notes: fd.get('notes').trim() });
    rerender(); toast('Saved. Bloom shows it next time you pick a spot.', null, null, 3000);
  }, { draft: { type: 'spot', id: r.id } });
}

// ---------- supplies and steps ----------
// From patient handouts: MedlinePlus, Planned Parenthood, UMass Memorial Health, and the CDC and FDA. Only what they agree on.
const READY = [
  ['Your medicine', 'Check the name, strength and expiration date. Don\'t use it if it\'s discolored or has bits floating in it.'],
  ['A new syringe and new needles', 'Every time, even for the same vial'],
  ['Alcohol wipes', 'One for the vial and one for your skin'],
  ['Gauze or a cotton ball', ''],
  ['A sharps container', 'Or a heavy plastic one with a tight lid, like a laundry detergent bottle']
];
const steps = amount => [
  ['Wash your hands', 'Soap and water, then dry them.'],
  ['Clean the top of the vial', 'Use an alcohol wipe and let it dry.'],
  [`Draw up ${amount || 'your dose'}`, 'Pull the same amount of air into the syringe and push it into the vial first. Tap out any bubbles.'],
  ['Change the needle', 'If you were given one for drawing and one for the shot.'],
  ['Pick your spot', 'At least an inch from last time. Skip skin that\'s bruised, scarred, sore or swollen.'],
  ['Clean your skin', 'Let it air dry. Blotting it can make it sting.'],
  ['Go in straight', 'At a right angle to your skin, in one smooth motion. Then push the plunger slowly.'],
  ['Come out the same way', 'Press gauze on the spot until it stops bleeding.'],
  ['Needle straight into the sharps container', 'Don\'t put the cap back on.']
];
const ticked = () => { const t = U.today(); if (S.ui.steps?.day !== t) S.ui.steps = { day: t, on: new Set() }; return S.ui.steps.on; };
export const stepTick = (i, on) => { ticked()[on ? 'add' : 'delete'](i); };
export const stepsDone = () => { S.ui.steps = null; };
const LINKS = [['MedlinePlus, giving a shot into a muscle', 'https://medlineplus.gov/ency/patientinstructions/000935.htm'], ['FDA, getting rid of needles safely', 'https://www.fda.gov/medical-devices/consumer-products/safely-using-sharps-needles-and-syringes-home-work-and-travel']];

// ---------- a shot off its usual day ----------
const long = d => U.pd(d).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' }), weekday = d => U.pd(d).toLocaleDateString(undefined, { weekday: 'long' });
const howOff = n => `${Math.abs(n) === 1 ? 'a day' : `${Math.abs(n)} days`} ${n < 0 ? 'early' : 'late'}`;
// Which day the next one falls on: counted from this shot, or back on the usual day. It's kept with the shot.
export function nextForm(m) {
  const o = m && offDay(m); if (!o) return;
  const on = nextDue(m), row = (d, how) => `<label class="row pick"><input type="radio" class="cb" name="next" value="${d}" ${d === on ? 'checked' : ''}><span><b>${long(d)}</b><small>${how}${U.plural(U.diff(o.l.date, d), 'day')} after this one</small></span></label>`;
  sheet('Your next shot', `<p>${o.l.date === U.today() ? 'Your shot is saved. It was' : `Your last shot was`} ${howOff(o.off)}. When do you want the next one?</p>
    <fieldset class="days"><legend class="vh">Next shot</legend>${row(o.next, '')}${row(o.usual, 'Back on your usual day, ')}</fieldset>
    <p class="hint">If you're not sure which is right for you, ask your provider or pharmacist.</p>`, async fd => {
    const next = fd.get('next'); await put({ ...find(o.l.id), next }); rerender(); toast(`Next shot ${long(next)}`);
  });
}
// On Today until you've chosen, or until the usual day has passed.
export function dayRow(m) {
  const o = offDay(m); if (!o || o.l.next || o.usual < U.today()) return '';
  const every = doseOn(m).interval % 7 === 0;
  return item(every ? `Keep your shots on ${weekday(o.usual)}?` : 'Back to your usual shot day?', `The last one was ${howOff(o.off)}, so the next is ${every ? weekday(o.next) : long(o.next)} for now`, { a: 'shotday', data: `data-med="${m.id}"`, go: 'Choose' });
}

export function vShot() {
  const all = injMeds(), m = [...all].sort((a, b) => nextDue(a).localeCompare(nextDue(b)))[0]; if (!m) return `${top('Shot day', 'more')}<div class="wrap"><p class="empty">Add an injection under Medications and its steps show here.</p></div>`;
  const { dose } = doseOn(m), v = activeVial(m), ml = vol(m, dose, v), c = strength(m, v), next = suggestSite(m), on = ticked(), note = S.set.shotNote;
  const tick = (l, k) => l.map(([b, s], i) => `<label class="row pick step1"><input type="checkbox" class="cb" data-a="step" data-i="${k}${i}" ${on.has(k + i) ? 'checked' : ''}><span><b>${esc(b)}</b>${s ? `<small>${s}</small>` : ''}</span></label>`).join('');
  const used = m.sites?.length ? m.sites : [next], kinds = [...new Set(used.map(siteKind))].filter(k => SITES[k]);
  const last = L('injection').find(r => r.medId === m.id)?.site || '';
  return `${top('Shot day', 'more', `<button class="btn sm" data-a="inj" data-med="${m.id}">Log it</button>`)}<div class="wrap">
    <p style="margin-top:4px">A reminder for shots into a muscle. If your provider showed you another way, do it their way.</p>
    <div class="note draw" style="margin-top:16px"><small>Draw${all.length > 1 && m.name ? `, ${esc(m.name)}` : ''}</small><b>${ml != null ? `${ml} mL` : 'Not set'}</b><span>${ml != null ? `${dose} mg at ${c} mg/mL. ` : 'Add the strength from the vial label under Medications. '}${esc(cap(siteName(next)))} is next in turn.</span></div>
    <div style="margin-top:10px">${offDay(m) ? item(`Next shot ${long(nextDue(m))}`, `Your last one was ${howOff(offDay(m).off)}`, { a: 'shotday', data: `data-med="${m.id}"`, go: 'Change', cls: 'first' }) : ''}${item('Your notes', note ? esc(note).replace(/\n/g, '<br>') : 'Needle sizes, or what your nurse told you', { a: 'shotnote', go: note ? 'Edit' : 'Add', cls: offDay(m) ? '' : 'first' })}</div>
    <section class="sec"><h2>Get ready</h2>${tick(READY, 'r')}</section>
    <section class="sec"><h2>Steps</h2>${tick(steps(ml != null ? `${ml} mL` : ''), 's')}
      <p class="hint">Some clinics have you pull back on the plunger first to check for blood, and some don't. Do what you were shown.</p>
      <button class="btn wide" style="margin-top:18px" data-a="inj" data-med="${m.id}">Log this shot</button></section>
    <section class="sec"><h2>Where it goes</h2><div class="spots"><div class="pics">${bodyPic(used, { on: next, last })}</div><div class="list">${kinds.map(k => `<div class="how"><b>${SITES[k].title}</b><p class="sm">${SITES[k].how}</p></div>`).join('')}</div></div>
      <p class="hint">Green is next in turn.${last && last !== next ? ' Pink is your last shot.' : ''} Choose which spots you use under Medications.</p></section>
    <section class="sec"><h2>Afterwards</h2><p>Some soreness for a day or two is common. Get care if redness spreads, it gets hotter or more painful, there's pus, or you have a fever.</p><a class="lnk out" href="#signs">When to get help</a></section>
    <section class="sec"><h2>Read more</h2>${LINKS.map(([t, u]) => `<a class="it chev" href="${u}" target="_blank" rel="noopener noreferrer"><span class="grow"><b>${t}</b></span></a>`).join('')}</section></div>`;
}
export function shotNote() {
  sheet('Your notes', `${F.area('note', 'For shot day', S.set.shotNote || '', 'maxlength="600" rows="5" placeholder="Needle sizes, or what your nurse told you"')}`, async fd => {
    const v = fd.get('note').trim(); await saveSet(d => { if (v) d.shotNote = v; else delete d.shotNote; }); rerender(); toast('Saved');
  });
}
export const toSteps = () => { closeSheet(); location.hash = '#shot'; };
