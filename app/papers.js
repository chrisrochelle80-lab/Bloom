// Name and ID changes, and who knows. Neither is part of the summary for appointments.
//   { type: 'paper', k, n, title, state: 'todo' | 'wait' | 'done', sent, check, date, note }   date is the day it was done
//   { type: 'person', title, state: 'knows' | 'next' | 'later', date, note }                  date is the day they were told, if known
import * as U from './util.js';
import { S, L, F, ICON, TALK, item, top, find, commit, put, sheet, toast, rerender } from './core.js';
import { deleter, firstForm } from './forms.js';
const { $, $$, esc } = U;

const cut = s => s.length > 120 ? `${s.slice(0, 120)}…` : s;
// A row that opens, with a tick of its own.
const row = (r, sub, a, on, say) => `<div class="it"><button type="button" class="plain grow" data-a="edit" data-id="${r.id}"><b>${esc(r.title)}</b>${sub ? `<small>${sub}</small>` : ''}</button><button type="button" class="ckb ${on ? 'done' : ''}" data-a="${a}" data-id="${r.id}" aria-pressed="${on}" aria-label="${say}: ${esc(r.title)}"><span class="ck">${ICON.tick}</span></button></div>`;
const sec = (h, rows) => rows.length ? `<section class="sec"><h2>${h}</h2>${rows.join('')}</section>` : '';
// Fields that only fit one answer: shown, and part of the form, when that answer is picked.
const only = (state, fields) => `<div class="stack" data-only="${state}">${fields}</div>`;
const fit = f => { const s = $('[name=state]:checked', f).value; for (const x of $$('[data-only]', f)) { x.hidden = x.dataset.only !== s; for (const i of $$('input', x)) i.disabled = x.hidden; } };
const pick = (list, now) => `<fieldset><legend>Where it stands</legend><div class="chips">${list.map(([k, l]) => F.chip('state', k, k === now, 'radio', l)).join('')}</div></fieldset>`;

// ---------- name and ID changes ----------
// The usual steps in the US, in the order that saves the most trips.
const STEPS = [
  ['court', 'Court order for your name', "Your county court's website has the forms and the fee"],
  ['copies', 'Certified copies of the order', 'Get a few, since some offices keep one'],
  ['ssa', 'Social Security card', 'Do this one early. Other offices check against it'],
  ['license', "Driver's license or state ID", 'Some states give you a deadline after the order'],
  ['passport', 'Passport', 'Read the current rules first'],
  ['birth', 'Birth certificate', 'Goes through the state you were born in'],
  ['bank', 'Bank and credit cards', ''],
  ['work', 'Work and payroll', 'So your pay and tax forms match'],
  ['care', 'Health insurance, doctor and pharmacy', 'So claims and prescriptions match'],
  ['vote', 'Voter registration', ''],
  ['rest', 'Email, phone and other accounts', '']
];
const steps = () => L('paper').sort((a, b) => (a.n ?? 99) - (b.n ?? 99) || (a.at || 0) - (b.at || 0));
const unused = () => STEPS.map((s, n) => [...s, n]).filter(([k]) => !L('paper').some(p => p.k === k));
const since = d => { const n = U.diff(d, U.today()); return n < 1 ? '' : `, ${U.plural(n, 'day')} ago`; };
export const paperStatus = () => { const l = L('paper'), w = l.filter(p => p.state === 'wait').length; return l.length ? `${l.filter(p => p.state === 'done').length} of ${l.length} done${w ? `, ${w} waiting` : ''}` : 'A checklist, one step at a time'; };
// On Today from the day you asked to be reminded.
export const paperRows = () => steps().filter(p => p.state === 'wait' && p.check && p.check <= U.today()).map(p => item(`Check on: ${esc(p.title)}`, p.sent ? `Sent ${U.fmt(p.sent)}${since(p.sent)}` : 'Waiting to hear', { a: 'edit', data: `data-id="${p.id}"`, go: 'Open' }));
export function vPapers() {
  const all = steps(), is = s => all.filter(p => p.state === s), note = p => p.note && esc(cut(p.note));
  const line = (p, sub) => row(p, [sub, note(p)].filter(Boolean).join('<br>'), 'pdone', p.state === 'done', 'Done');
  return `${top('Name and IDs', 'more', all.length ? '<button class="btn sm" data-a="paperadd">Add</button>' : '')}<div class="wrap">
    ${all.length ? `<p class="hint" role="status">${paperStatus()}</p>` : `<p style="margin-top:4px">Changing your name or your IDs takes a lot of small steps. Bloom keeps track of them, so you don't have to.</p>
      <p style="margin-top:10px">You don't need to do all of it, and you don't need to do any of it to use your name.</p>
      <button class="btn wide" style="margin-top:18px" data-a="papersteps">Pick from the usual steps</button><button class="lnk" data-a="paperadd">Add one of my own</button>`}
    ${sec('Waiting to hear', is('wait').map(p => line(p, [p.sent && `Sent ${U.fmt(p.sent)}${since(p.sent)}`, p.check && p.check > U.today() && `check ${U.fmt(p.check)}`].filter(Boolean).join(', '))))}
    ${sec('To do', is('todo').map(p => line(p, p.note ? '' : STEPS.find(s => s[0] === p.k)?.[2])))}
    ${sec('Done', is('done').sort((a, b) => b.date.localeCompare(a.date)).map(p => line(p, `Done ${U.fmt(p.date, { year: 1 })}`)))}
    ${all.length && unused().length ? '<button class="lnk" data-a="papersteps">Add from the usual steps</button>' : ''}
    <section class="sec"><h2>Before you send anything in</h2>
      <p>Check the current rules first, above all if a document already shows what you want. Rules for gender markers keep changing, and each state sets its own for driver's licenses and birth certificates.</p>
      <p style="margin-top:8px">As of December 2026, new US passports show the sex listed at birth, even if you're only changing your name. Social Security no longer changes gender markers.</p>
      <a class="lnk out" href="https://transequality.org/documents" target="_blank" rel="noopener noreferrer">See the rules for your state</a><p class="hint" style="margin-top:0">Opens the website of Advocates for Trans Equality. Nothing from Bloom goes with it.</p></section>
    <section class="sec"><h2>You can ask now</h2><p>Your doctor, your work and many other places can often use your name before it's legal.</p></section></div>`;
}
export function paperSteps() {
  const list = unused();
  sheet('The usual steps', `<p>Untick what you don't need. You can add or delete steps later.</p><div>${list.map(([k, t]) => `<label class="row pick"><input type="checkbox" class="cb" name="k" value="${k}" checked> <span>${esc(t)}</span></label>`).join('')}</div>`, async fd => {
    const on = fd.getAll('k'); if (!on.length) { toast('Tick at least one'); return false; }
    await commit({ put: list.filter(([k]) => on.includes(k)).map(([k, title, , n]) => ({ type: 'paper', k, n, title, state: 'todo', sent: '', check: '', date: U.today(), note: '' })) });
    rerender(); toast(`${U.plural(on.length, 'step')} added`);
  }, { saveLabel: 'Add these' });
}
export async function paperDone(id) {
  const [p] = await commit(() => { const o = find(id), back = o.state === 'done'; return { put: [{ ...o, state: back ? (o.sent ? 'wait' : 'todo') : 'done', date: U.today() }] }; });
  rerender();
  if (p.state === 'done') toast('Done. One less to think about', 'Keep as a first', () => firstForm(null, { title: p.title }), 7000);
}
export function paperForm(rec) {
  const isNew = !rec, t = U.today();
  rec = rec || { type: 'paper', n: 99, title: '', state: 'todo', sent: '', check: '', date: t, note: '' };
  sheet(isNew ? 'Add a step' : 'Name and ID changes', `${F.text('title', 'What needs changing?', rec.title, 'required placeholder="Library card, lease, diploma"')}
    ${pick([['todo', 'To do'], ['wait', 'Waiting to hear'], ['done', 'Done']], rec.state)}
    ${only('wait', `${F.date('sent', 'Sent on', rec.sent || t, `max="${t}"`)}${F.date('check', 'Remind me to check on it (optional)', rec.check)}<p class="hint">It shows on Today from that day.</p>`)}
    ${only('done', F.date('date', 'Done on', rec.state === 'done' ? rec.date : t, `required max="${t}"`))}
    ${F.area('note', 'Notes', rec.note, 'placeholder="What you paid, who you spoke to, what comes next"')}<p class="hint">Leave out full ID and card numbers.</p>`, async fd => {
    const title = fd.get('title').trim(), state = fd.get('state'); if (!title) { toast('Give it a name first'); return false; }
    await put({ ...rec, title, state, note: fd.get('note').trim(), ...(state === 'wait' ? { sent: fd.get('sent') || '', check: fd.get('check') || '' } : {}), date: state === 'done' ? fd.get('date') : rec.state === 'done' ? t : rec.date });
    rerender(); toast('Saved');
  }, { draft: { type: 'paper', id: rec.id }, del: isNew ? null : deleter(rec, 'Step'), init: f => { f.addEventListener('change', () => fit(f)); fit(f); return () => fit(f); } });
}

// ---------- who knows ----------
const people = s => L('person').filter(p => p.state === s);
export const peopleStatus = () => { const k = people('knows').length, n = people('next').length; return [k && `${k} told`, n && `${n} to tell`].filter(Boolean).join(', ') || "Who you've told, and who's next"; };
export const talkLink = () => `<a class="lnk out" href="tel:${TALK.tel}"><span>Call ${TALK.name}, <span class="nowrap">${TALK.show}</span></span></a>`;
export function vPeople() {
  const all = L('person'), note = p => p.note && esc(cut(p.note)), by = (a, b) => a.title.localeCompare(b.title);
  const plain = p => item(esc(p.title), note(p) || '', { a: 'edit', data: `data-id="${p.id}"`, cls: 'chev' });
  return `${top('Who knows', 'more', all.length ? '<button class="btn sm" data-a="personadd">Add</button>' : '')}<div class="wrap">
    ${all.length ? '' : `<p style="margin-top:4px">Keep track of who you've told and who you'd like to tell next. There's no right order and no deadline.</p><button class="btn wide" style="margin-top:18px" data-a="personadd">Add someone</button>`}
    ${sec('I want to tell', people('next').sort(by).map(p => row(p, note(p), 'told', false, 'Told them')))}
    ${sec('They know', people('knows').map(p => item(esc(p.title), [p.date && `Told ${U.fmt(p.date, { year: 1 })}`, note(p)].filter(Boolean).join('<br>'), { a: 'edit', data: `data-id="${p.id}"`, cls: 'chev' })))}
    ${sec('Not for now', people('later').sort(by).map(plain))}
    <section class="sec"><h2>In your own time</h2><p>You decide who hears it, when, and from whom. If you count on someone for housing, money or care and aren't sure how they'll take it, have a plan before you tell them.</p>
      <p style="margin-top:8px">To talk it through first, ${TALK.name} is answered by trans people, ${TALK.when}.</p>${talkLink()}</section>
    <p class="hint" style="margin-top:20px">Names here stay out of the summary for your doctor.</p></div>`;
}
export async function told(id) {
  const [p] = await commit(() => ({ put: [{ ...find(id), state: 'knows', date: U.today() }] })); rerender();
  toast('Saved', 'Keep as a first', () => firstForm(null, { title: `Told ${p.title}` }), 7000);
}
export function personForm(rec) {
  const isNew = !rec, t = U.today();
  rec = rec || { type: 'person', title: '', state: 'next', date: '', note: '' };
  sheet(isNew ? 'Add someone' : 'Who knows', `${F.text('title', 'Who?', rec.title, 'required placeholder="My sister, book club, work"')}
    ${pick([['next', 'I want to tell them'], ['knows', 'They know'], ['later', 'Not for now']], rec.state)}
    ${only('knows', F.date('date', 'Told on (optional)', rec.state === 'knows' ? rec.date : isNew ? '' : t, `max="${t}"`))}
    ${F.area('note', 'Notes', rec.note, 'placeholder="What you\'d like to say, or how it went"')}`, async fd => {
    const title = fd.get('title').trim(), state = fd.get('state'); if (!title) { toast('Add a name first'); return false; }
    await put({ ...rec, title, state, note: fd.get('note').trim(), date: state === 'knows' ? fd.get('date') || '' : '' }); rerender(); toast('Saved');
  }, { draft: { type: 'person', id: rec.id }, del: isNew ? null : deleter(rec, 'Entry'), init: f => { f.addEventListener('change', () => fit(f)); fit(f); return () => fit(f); } });
}
// In the Journal once it has happened.
export const happened = r => (r.type !== 'paper' && r.type !== 'person') || (!!r.date && (r.state === 'done' || r.state === 'knows'));
