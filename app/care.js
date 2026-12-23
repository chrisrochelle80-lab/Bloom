// Looking after yourself: when to get help, when labs are due, hair removal, and sizes.
import * as U from './util.js';
import { S, L, F, TALK, shown, item, top, after, lu, cap, siteLong, injMeds, pillMeds, lastInj, nextDue, doseOn, freqText, put, saveSet, sheet, toast, rerender } from './core.js';
import { deleter, apptForm } from './forms.js';
const { $, $$, esc } = U;

const and = l => l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l.at(-1)}` : l[0] || '';

// ---------- when to get help ----------
// General warning signs from public health guidance (CDC pages on blood clots and stroke). Not a full list, and the page says so.
const NOW = [
  ['Trouble breathing', 'Sudden, or getting worse'], ['Chest pain or tightness', 'Often worse when you breathe in or cough'], ['Coughing up blood', ''], ['Fainting', 'Above all with chest pain or trouble breathing'],
  ['Signs of a stroke', 'A drooping face, weakness or numbness on one side, trouble speaking or seeing, or a sudden, very bad headache'], ['A severe reaction', 'Swelling of the face, lips or throat, or hives with trouble breathing']
];
const TODAY = [
  ['Swelling, pain, warmth or redness in one leg or arm', 'It can be a blood clot, even when it\'s mild'], ['A shot spot that\'s getting worse', 'Spreading redness, heat, pus or a fever'],
  ['Weak muscles, or a heartbeat that\'s slow or uneven', 'Some medicines can raise potassium too far'], ['Dizziness that won\'t pass, or nearly fainting', 'Your blood pressure may be too low'], ['Yellow skin or eyes, or dark urine', 'It can be your liver']
];
export function vSigns() {
  after(() => { if (!S.set.sawSigns) saveSet(d => { d.sawSigns = true; }).catch(console.error); });
  const list = l => l.map(([b, s]) => `<li><b>${b}</b>${s ? `<small>${s}</small>` : ''}</li>`).join('');
  const meds = [
    ...injMeds().filter(m => m.name).map(m => { const l = lastInj(m.id), { dose, interval } = doseOn(m); return [m.name, [dose != null && `${dose} mg every ${interval} days`, l && `last shot ${U.fmt(l.date)}${l.time ? ` at ${U.fmtTime(l.time)}` : ''}${l.site ? `, ${siteLong(l.site)}` : ''}`].filter(Boolean).join(', ')]; }),
    ...pillMeds().map(m => [m.name, [m.strength, freqText(m).replace(/^./, c => c.toLowerCase())].filter(Boolean).join(', ')])
  ];
  return `${top('When to get help', 'more')}<div class="wrap">
    <p style="margin-top:4px">These are uncommon. Some hormones and other medicines raise the chance of a blood clot, so they're worth knowing by heart.</p>
    <section class="sec"><h2>Call 911 right away</h2><ul class="signs">${list(NOW)}</ul>
      <a class="btn danger wide" href="tel:911">Call 911</a><p class="hint">Outside the US, call your local emergency number. Don't drive yourself.</p></section>
    <section class="sec"><h2>Get care today</h2><p class="hint">Call your provider or go to urgent care, even if you feel fine otherwise. If nobody can see you today, go to an emergency room.</p><ul class="signs">${list(TODAY)}</ul></section>
    <section class="sec"><h2>If your mood drops</h2><p>Call your provider if feeling low doesn't lift, or comes on hard after a change in dose. If you think about hurting yourself, call or text 988 in the US, any time.</p><a class="btn soft wide" style="margin-top:14px" href="tel:988">Call 988</a></section>
    <section class="sec"><h2>Someone who gets it</h2><p>${TALK.name} is answered by trans people, for a bad day as much as a crisis. They won't call 911 or the police unless you ask them to.</p><a class="btn soft wide" style="margin-top:14px" href="tel:${TALK.tel}">Call ${TALK.name}</a><p class="hint">${TALK.show}, ${TALK.when}, though hours can change. In Canada, call ${TALK.canada}. If they're closed and it can't wait, call or text 988.</p></section>
    <section class="sec"><h2>What to tell them</h2><p>Everything you take. Some medicines can't be mixed with ones used in an emergency.</p>${meds.length ? meds.map(([b, s]) => `<div class="it"><span class="grow"><b>${esc(b)}</b><small>${esc(s)}</small></span></div>`).join('') : '<p class="empty">Add your medications and they\'ll be listed here.</p>'}</section>
    <section class="sec"><h2>Lowering your chances</h2><p>Don't smoke or vape nicotine. Get up and move on long trips. Before any surgery, tell the team what you take. Don't change a dose on your own.</p></section>
    <p class="xs mut" style="margin-top:24px">This isn't a full list, and it isn't medical advice. If something feels wrong, get help. You don't need to be sure.</p></div>`;
}

// ---------- a long low stretch ----------
// About two weeks of mostly low moods is when health guidance (NIMH) says to talk to someone. It takes at least five
// check-ins over ten days or more, with mood at 1 or 2 on most of them and on most of the latest three.
export function lowStretch(t = U.today()) {
  if (!S.set.scales.some(x => x.k === 'mood') || (S.set.lowSeen && U.diff(S.set.lowSeen, t) < 14)) return false;
  const l = L('checkin').filter(r => r.scales?.mood != null && r.date <= t && U.diff(r.date, t) < 14), low = x => x.filter(r => r.scales.mood <= 2).length;
  return l.length >= 5 && U.diff(l.at(-1).date, l[0].date) >= 10 && U.diff(l[0].date, t) <= 3 && low(l) >= .6 * l.length && low(l.slice(0, 3)) >= 2;
}
export function lowNote() {
  if (!lowStretch()) return '';
  const n = U.diff(S.set.startDate, U.today());
  return `<section class="sec hard" aria-labelledby="lowh"><h2 id="lowh">It's been a hard stretch</h2>
    <p>Your mood has been low on most of your check-ins for about two weeks. That's worth a call to your provider now, without waiting for your next visit. It's something they can help with.${n >= 0 && n <= 92 ? ' Some people dip in the first few months, and it still counts.' : ''}</p>
    ${item(`Call ${TALK.name}`, `Answered by trans people, ${TALK.when}`, { href: `tel:${TALK.tel}`, go: 'Call' })}${item('Call or text 988', 'Any time, day or night, in the US', { href: 'tel:988', go: 'Call' })}
    <div class="lnks"><a class="lnk out" href="#signs">When to get help</a><button type="button" class="lnk" data-a="lowok">Hide for two weeks</button></div></section>`;
}
export const lowOk = async () => { await saveSet(d => { d.lowSeen = U.today(); }); rerender(); toast('Hidden. The numbers are always under More, in When to get help.', null, null, 4500); };

// ---------- labs due ----------
// Every 3 months in the first year and every 6 after that, unless you've picked something else. 0 turns it off.
export function labsDue(t = U.today()) {
  const { labEvery: every, startDate: start } = S.set; if (every === 0) return null;
  const last = L('lab')[0]?.date || '', from = last > start ? last : start, draws = L('appt').filter(a => a.kind === 'Blood draw');
  const months = every || (U.addMonths(from, 3) <= U.addMonths(start, 12) ? 3 : 6), due = U.addMonths(from, months), soon = due > t ? due : t;
  // A hormone check-in close to then goes better with the results in hand, so aim for a week before it. One that's
  // much earlier than the labs doesn't move them.
  const visit = L('appt').filter(a => a.kind === 'Hormone check-in' && a.date >= t && a.date < U.add(soon, 7) && U.diff(a.date, due) <= Math.min(45, 10 * months)).at(-1)?.date || '', aim = visit && U.add(visit, -7);
  return {
    date: aim && aim < due ? aim : due, visit,
    booked: draws.filter(a => a.date >= t).at(-1), // the soonest one
    waiting: draws.find(a => a.date < t && a.date > last && U.diff(a.date, t) <= 30) // drawn, but no results yet
  };
}
// The day midway between shots closest to a date, when levels are in the middle too. A working day where there is one,
// since many labs close at weekends and on big holidays. Only with one kind of shot, at least four days apart.
// With a visit to be ready for, it's before that, and three days before or more where it can be.
export function labDay(near, visit = '', t = U.today()) {
  const ms = injMeds(), m = ms[0], every = m && doseOn(m).interval; if (ms.length !== 1 || every < 4) return null;
  const from = near > t ? near : t, last = lastInj(m.id)?.date, due = nextDue(m) < t ? t : nextDue(m), days = [];
  for (let shot = last || due, next = last ? due : U.add(due, every); shot <= U.add(from, every); shot = next, next = U.add(next, every))
    for (let off = 2; off <= every - 2; off++) {
      const d = U.add(shot, off), mid = Math.abs(off - every / 2), shut = !(U.pd(d).getDay() % 6) || /-(01-01|07-04|12-25)$/.test(d);
      if (d >= t && d < next && mid <= 1.5 && !(visit && d >= visit)) days.push([Math.abs(U.diff(d, from)) + 3 * mid + (shut ? 20 : 0) + (visit && U.diff(d, visit) < 3 ? 20 : 0), d]);
    }
  return days.sort((a, b) => a[0] - b[0])[0]?.[1] || null;
}
export function labRows() {
  const t = U.today(), d = labsDue(); if (!d) return [];
  if (d.waiting) return [item('Add your lab results', `From ${U.fmt(d.waiting.date, { wd: 1 })}`, { a: 'labadd', data: `data-d="${d.waiting.date}"`, go: 'Add' })];
  if (d.booked || U.diff(t, d.date) > 14) return [];
  const mid = labDay(d.date, d.visit);
  return [item('Labs due', `${d.visit ? `Before your visit ${d.visit === t ? 'today' : `on ${U.fmt(d.visit, { wd: 1, year: 0 })}`}` : d.date < t ? `Since ${U.fmt(d.date)}` : d.date === t ? 'Today' : `Around ${U.fmt(d.date)}`}${mid ? `. ${mid === t ? 'Today' : U.fmt(mid, { wd: 1 })} is about midway between shots` : ''}`, { a: 'labbook', go: 'Book' })];
}
const EVERY = [['', 'Every 3 months, then every 6'], [1, 'Every month'], [2, 'Every 2 months'], [3, 'Every 3 months'], [4, 'Every 4 months'], [6, 'Every 6 months'], [12, 'Once a year'], [0, "Don't remind me"]];
export function labNext() {
  const d = labsDue(), t = U.today(), mid = d && !d.booked && labDay(d.date, d.visit), how = EVERY.find(e => String(e[0]) === String(S.set.labEvery ?? ''))?.[1] || '';
  const title = !d ? 'No reminder' : d.booked ? `Booked for ${U.fmt(d.booked.date, { wd: 1 })}` : d.visit ? `Due before your visit ${d.visit === t ? 'today' : `on ${U.fmt(d.visit, { wd: 1, year: 0 })}`}` : d.date < t ? `Due since ${U.fmt(d.date)}` : `Due around ${U.fmt(d.date, { year: 1 })}`;
  return `<section class="sec"><h2>Next labs</h2>${item(title, d ? how : '', { a: 'labevery', go: 'Change' })}${mid ? `<p class="sm" style="margin-top:8px"><b>${mid === t ? 'Today' : U.fmt(mid, { wd: 1 })}</b> would be a good day. ${!d.visit ? "It's about" : U.diff(mid, d.visit) < 3 ? "It's before your visit and about" : "It leaves time for results to come back, and it's about"} midway between shots, when levels are neither at their highest nor their lowest. Check with your provider first, since some want a different day${d.visit ? ' or draw it at the visit' : ''}.</p>` : ''}${d && !d.booked ? '<button class="lnk" data-a="labbook">Book a blood draw</button>' : ''}</section>`;
}
export function labEveryForm() {
  sheet('When labs are due', `${F.sel('every', 'Remind me', EVERY, S.set.labEvery ?? '')}
    <p class="hint">Guidelines suggest every 3 months in the first year, then once or twice a year. If your provider gives you a different plan, use theirs.</p>
    <p class="hint">Ask which day to go, too. Levels are highest a day or two after a shot and lowest right before the next one, so midway is a common choice.</p>`, async fd => {
    const v = U.num(fd.get('every')); await saveSet(d => { if (v == null) delete d.labEvery; else d.labEvery = v; }); rerender(); toast('Saved');
  });
}
export const labBook = () => { const d = labsDue(), t = U.today(); apptForm(null, { kind: 'Blood draw', date: labDay(d?.date || t, d?.visit) || (d && d.date > t ? d.date : U.add(t, 1)) }); };

// ---------- hair removal ----------
const WHERE = ['Face', 'Neck', 'Chest', 'Stomach', 'Back', 'Underarms', 'Arms', 'Bikini area', 'Legs'];
const WAIT = { Laser: 42, Electrolysis: 7, Other: 0 };
const TIPS = { Laser: 'Laser is usually 4 to 8 weeks apart.', Electrolysis: 'Electrolysis is often every week or two.', Other: '' };
const low = l => and(l.map(x => x.toLowerCase()));
// The next session for each place, with places due on the same day together. Soonest first.
export function hairNext() {
  const seen = new Set(), by = {};
  for (const r of L('hair')) for (const w of r.where || []) if (!seen.has(w)) { seen.add(w); if (r.next) (by[r.next] ||= []).push(w); }
  return Object.entries(by).map(([date, where]) => ({ date, where })).sort((a, b) => a.date.localeCompare(b.date));
}
export function hairRows() {
  const t = U.today(); if (!shown('hair') || L('appt').some(a => a.kind === 'Hair removal' && a.date >= t)) return [];
  return hairNext().filter(x => U.diff(t, x.date) <= 7 && U.diff(x.date, t) <= 28).slice(0, 2).map(x => item('Hair removal', `${esc(cap(low(x.where)))}, ${x.date === t ? 'due today' : `${x.date < t ? 'due since' : 'around'} ${U.fmt(x.date)}`}`, { a: 'hairadd', data: `data-w="${esc(x.where.join('|'))}"`, go: 'Log' }));
}
export const hairWords = r => `Hair removal${r.where?.length ? `, ${low(r.where)}` : ''}`;
const spent = m => m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`;
export function vHair() {
  const all = L('hair'), next = hairNext(), places = [...new Set(all.flatMap(r => r.where || []))].sort((a, b) => (WHERE.indexOf(a) + 1 || 99) - (WHERE.indexOf(b) + 1 || 99));
  const place = w => {
    const l = all.filter(r => r.where?.includes(w)), n = next.find(x => x.where.includes(w))?.date, by = Object.keys(WAIT).map(k => [k, l.filter(r => r.method === k).length]).filter(x => x[1]), mins = l.reduce((k, r) => k + (r.where.length === 1 && r.mins || 0), 0);
    return `<div class="it"><span class="grow"><b>${esc(w)}</b><small>${by.map(([k, c]) => U.plural(c, k === 'Other' ? 'session' : `${k.toLowerCase()} session`)).join(', ')}${mins ? `, ${spent(mins)}` : ''}</small></span><span class="val sm">${n ? `Next ${U.fmt(n)}` : `Last ${U.fmt(l[0].date)}`}</span></div>`;
  };
  return `${top('Hair removal', 'more', '<button class="btn sm" data-a="hairadd">Add</button>')}<div class="wrap">
    ${all.length ? `<section class="sec"><h2>By area</h2>${places.map(place).join('')}</section>` : `<p style="margin-top:4px">Log each laser or electrolysis session. Bloom counts them by area and reminds you when the next one is due.</p><button class="btn wide" style="margin-top:18px" data-a="hairadd">Log a session</button>`}
    <section class="sec"><h2>What to expect</h2><p>Laser often takes 6 to 12 sessions for an area and works best on dark hair. Electrolysis takes many more, since it treats one hair at a time, but it works on any hair color.</p><p style="margin-top:8px">Shaving in between is fine. Plucking and waxing aren't, because both methods need the root.</p></section>
    ${all.length ? `<section class="sec"><h2>Sessions</h2>${all.map(r => item(U.fmt(r.date, { wd: 1, year: 1 }), [`${esc(r.method)}, ${esc(low(r.where || []))}`, [r.mins && spent(r.mins), r.who && esc(r.who)].filter(Boolean).join(', ')].filter(Boolean).join('<br>'), { a: 'edit', data: `data-id="${r.id}"`, cls: 'chev' })).join('')}</section>` : ''}</div>`;
}
export function hairForm(rec, pre) {
  const isNew = !rec, t = U.today(), last = L('hair').find(r => !pre || r.where?.some(w => pre.includes(w))) || L('hair')[0];
  const gap = m => last?.method === m && last.next ? U.diff(last.date, last.next) : WAIT[m];
  rec = rec || { type: 'hair', date: t, method: last?.method || 'Laser', where: pre || last?.where || [], mins: null, next: '', who: last?.who || '', pain: null, note: '' };
  const places = [...new Set([...WHERE, ...L('hair').flatMap(r => r.where || []), ...rec.where])];
  sheet(isNew ? 'Log hair removal' : 'Hair removal', `${F.date('date', 'Date', rec.date, `required max="${t}"`)}
    <fieldset><legend>Method</legend><div class="chips">${Object.keys(WAIT).map(m => F.chip('method', m, m === rec.method, 'radio')).join('')}</div></fieldset>
    <fieldset><legend>Where</legend><div class="chips">${places.map(w => F.chip('where', w, rec.where.includes(w))).join('')}</div></fieldset>
    ${F.text('other', 'Somewhere else', '')}
    ${F.date('next', 'Next one around', rec.next)}<p class="hint" id="htip"></p>
    <div class="grid2">${F.num('mins', 'Minutes (optional)', rec.mins, 'inputmode="numeric" min="0" step="1"')}${F.text('who', 'Who / where', rec.who)}</div>
    ${F.scale('pain', 'How much did it hurt?', rec.pain, 'Not at all', 'A lot')}
    ${F.area('note', 'Notes', rec.note, 'placeholder="Settings, how your skin felt after"')}`, async fd => {
    // A place typed in is matched to one that's already there, whatever its capitals.
    const typed = fd.get('other').split(',').map(x => x.trim()).filter(Boolean).map(x => places.find(w => w.toLowerCase() === x.toLowerCase()) || cap(x)), where = [...new Set([...fd.getAll('where'), ...typed])];
    if (!where.length) { toast('Pick at least one area'); return false; }
    const date = fd.get('date'), next = fd.get('next');
    if (next && next <= date) { toast('The next one has to be after this one'); return false; }
    await put({ ...rec, date, method: fd.get('method') || 'Other', where, mins: U.num(fd.get('mins')), next, who: fd.get('who').trim(), pain: U.num(fd.get('pain')), note: fd.get('note').trim() });
    rerender(); toast(isNew && next ? `Saved. Next one around ${U.fmt(next)}` : 'Saved', null, null, 3000);
  }, {
    draft: { type: 'hair', id: rec.id }, del: isNew ? null : deleter(rec, 'Session'),
    init: f => {
      let own = !isNew; f.next.addEventListener('input', () => { own = true; });
      const upd = () => { const m = $('[name=method]:checked', f)?.value, d = f.date.value; $('#htip', f).textContent = TIPS[m] || ''; if (!own) f.next.value = d && gap(m) ? U.add(d, gap(m)) : ''; };
      f.addEventListener('change', e => { if (e.target !== f.next) upd(); }); upd();
      return () => { own = true; upd(); };
    }
  });
}

// ---------- sizes ----------
// A bra size from the tape: the band is the underbust, the cup is how much bigger the bust is.
// US sizes go by the inch. In centimetres it's the European standard, EN 13402: bands by 5, cups by 2 (over 10 up to 12 is AA, up to 14 is A).
const US = ['AA', 'A', 'B', 'C', 'D', 'DD', 'DDD', 'G', 'H', 'I', 'J'], EU = ['AA', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'];
export function braSize(bust, under, metric) {
  if (!(bust > 0 && under > 0)) return null;
  const step = metric ? 5 : 2, cups = metric ? EU : US, band = Math.round(under / step) * step, gap = bust - under, i = metric ? Math.max(0, Math.ceil((gap - 10) / 2 - 1e-9) - 1) : Math.round(gap);
  if (gap < 0 || band < (metric ? 55 : 26) || band > (metric ? 140 : 56) || i >= cups.length) return null;
  const at = (b, c) => cups[c] && `${b}${cups[c]}`;
  return { size: at(band, i), up: at(band + step, i - 1), down: at(band - step, i + 1) };
}
const ITEMS = ['Bra', 'Top', 'Dress', 'Pants', 'Skirt', 'Shoes', 'Ring'];
export function vSizes() {
  const metric = S.set.units === 'metric', wk = L('weekly').filter(r => r.meas?.bust && r.meas?.underbust), r = wk[0], b = r && braSize(r.meas.bust, r.meas.underbust, metric);
  const was = b && wk.map(x => [x, braSize(x.meas.bust, x.meas.underbust, metric)]).filter(x => x[1]).at(-1), all = L('size'), names = [...new Set(all.map(x => x.item))].sort((a, z) => (ITEMS.indexOf(a) + 1 || 99) - (ITEMS.indexOf(z) + 1 || 99));
  const row = x => `<button class="it" data-a="edit" data-id="${x.id}"><span class="grow"><b>${esc(x.item)}</b><small>${[x.note && esc(x.note), U.fmt(x.date)].filter(Boolean).join(', ')}</small></span><span class="val"><b>${esc(x.size)}</b></span></button>`;
  const old = names.flatMap(n => all.filter(x => x.item === n).slice(1));
  return `${top('Sizes', 'more', '<button class="btn sm" data-a="sizeadd">Add</button>')}<div class="wrap">
    <section class="sec"><h2>Bra size to try first</h2>${b ? `<p class="bigsize">${b.size}</p><p>From your body check on ${U.fmt(r.date)}: bust ${U.r1(r.meas.bust)} ${lu()}, underbust ${U.r1(r.meas.underbust)} ${lu()}.${was[1].size !== b.size ? ` On ${U.fmt(was[0].date)} it was ${was[1].size}.` : ''}</p>
      ${b.up || b.down ? `<p style="margin-top:8px">${[b.up && `If the band feels tight, try ${b.up}.`, b.down && `If it rides up, try ${b.down}.`].filter(Boolean).join(' ')}</p>` : ''}
      <p class="hint">${metric ? 'European' : 'US'} sizes, and brands differ. The tape counts chest and back muscle too, so early on this can come out a cup or two too big.</p>`
    : r ? `<p>Your last bust and underbust don't work out to a standard size. Check them in your next body check, or start with a soft bralette sized S, M or L.</p>` : `<p>Measure your bust and underbust in the weekly body check, and Bloom works out a size to start from.</p><button class="lnk" data-a="weekly">Start a body check</button>`}</section>
    <section class="sec"><h2>Your sizes</h2>${names.length ? names.map(n => row(all.find(x => x.item === n))).join('') : '<p class="empty">Keep what fits here: tops, dresses, shoes, rings. Handy when you\'re in a store or ordering online.</p>'}
      ${old.length ? `<details><summary class="lnk">Earlier sizes (${old.length})</summary>${old.map(row).join('')}</details>` : ''}</section></div>`;
}
export function sizeForm(rec) {
  const isNew = !rec, names = [...new Set([...ITEMS, ...L('size').map(x => x.item)])];
  rec = rec || { type: 'size', date: U.today(), item: '', size: '', note: '' };
  sheet(isNew ? 'Add a size' : 'Size', `<fieldset><legend>What is it?</legend><div class="chips">${names.map(n => F.chip('item', n, n === rec.item, 'radio')).join('')}</div></fieldset>
    ${F.text('other', 'Something else', '')}
    ${F.text('size', 'Size that fits', rec.size, 'required maxlength="24"')}<p class="hint" id="stip"></p>
    ${F.text('note', 'Brand, or how it fits', rec.note)}
    ${F.date('date', 'Date', rec.date, `required max="${U.today()}"`)}`, async fd => {
    const o = fd.get('other').trim(), name = o ? names.find(n => n.toLowerCase() === o.toLowerCase()) || cap(o) : fd.get('item'), size = fd.get('size').trim();
    if (!name) { toast('Pick what it is first'); return false; }
    if (!size) { toast('Add the size'); return false; }
    await put({ ...rec, date: fd.get('date'), item: name, size, note: fd.get('note').trim() }); rerender(); toast('Saved');
  }, {
    draft: { type: 'size', id: rec.id }, del: isNew ? null : deleter(rec, 'Size'),
    init: f => { const upd = () => { $('#stip', f).textContent = $('[name=item]:checked', f)?.value === 'Shoes' && !f.other.value ? "In US sizes, women's shoes run about 1.5 higher than men's." : ''; }; f.addEventListener('input', upd); f.addEventListener('change', upd); upd(); return upd; }
  });
}
