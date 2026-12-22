// Reminders for the iPhone Calendar. Bloom can't change what's already in Calendar, so it remembers what it last
// put there (S.set.remind.cal), and says so when your shots or pills have moved on since.
import * as U from './util.js';
import { S, L, F, after, injMeds, pillMeds, med, regimens, doseOn, nextDue, nextDueDay, weekly, item, top, saveSet, saveFailed, shareOrDownload, rerender, toast } from './core.js';
const { $, esc } = U;

const BYDAY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const byday = m => `FREQ=WEEKLY;BYDAY=${m.days.map(d => BYDAY[d]).join(',')}`;
// Where a repeating date falls in its cycle, and the next date like it. Two shots a week apart have the same place.
const place = (date, every) => ((U.diff('2024-01-01', date) % every) + every) % every;
const nextAt = (n, every) => U.add(U.today(), ((n - place(U.today(), every)) % every + every) % every);

// Everything Calendar should have: { uid, date, time, rule, name, title, desc }, and key, which changes when it has to be replaced.
function wanted() {
  const s = S.set, r = s.remind, t = U.today(), out = [];
  const add = (uid, date, time, rule, name, title, desc, at = rule) => out.push({ uid: uid.replace(/\s/g, ''), date, time, rule, name, title, desc, key: [uid.replace(/\s/g, ''), at, time].join('|') });
  if (r.check) add('checkin', t, r.checkAt || '21:00', 'FREQ=DAILY', 'Check-in', 'Daily check-in', 'One tap in Bloom.');
  for (const m of injMeds()) {
    const every = doseOn(m).interval, due = nextDue(m);
    add('inj-' + m.id, due < t ? t : due, r.inj || '19:00', `FREQ=DAILY;INTERVAL=${every}`, 'Shot', 'Injection day', 'Open Bloom to see your dose and log it.', `${every}|${place(due, every)}`);
  }
  if (r.pills) for (const m of pillMeds()) m.slots.forEach(sl => add(`pill-${m.id}-${sl}`, nextDueDay(m), r[sl] || '09:00', weekly(m) ? byday(m) : 'FREQ=DAILY', m.name, `${m.name} (${sl.toLowerCase()})`, 'Tap the pill in Bloom once taken.'));
  if (r.light && s.regrow) add('light', nextDueDay(s.regrow), r.lightAt || '20:00', byday(s.regrow), 'Red light therapy', 'Red light therapy', 'Tick it in Bloom once it\'s done.');
  return out;
}

// ---------- the file ----------
const icsText = s => String(s).replace(/\\/g, '\\\\').replace(/([,;])/g, '\\$1').replace(/\r?\n/g, '\\n');
// Calendar lines may be at most 75 bytes; longer ones continue on the next line after a space.
function fold(l) {
  const out = []; let cur = '', n = 0;
  for (const ch of l) { const b = new TextEncoder().encode(ch).length; if (n + b > 73) { out.push(cur); cur = ' '; n = 1; } cur += ch; n += b; }
  return [...out, cur].join('\r\n');
}
// only: the ones to put in the file, by uid, or all of them.
export function ics(only) {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, ''), quiet = S.set.remind.discreet;
  const evs = wanted().filter(e => !only || only.includes(e.uid)).flatMap(e => {
    const title = icsText(quiet ? 'Bloom' : e.title);
    return ['BEGIN:VEVENT', `UID:${e.uid}@bloom`, `DTSTAMP:${stamp}`, `DTSTART:${e.date.replace(/-/g, '')}T${e.time.replace(':', '')}00`, 'DURATION:PT10M', `RRULE:${e.rule}`, `SUMMARY:${title}`, `DESCRIPTION:${icsText(e.desc)}`,
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${title}`, 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT'];
  });
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Bloom//EN', 'CALSCALE:GREGORIAN', ...evs, 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n';
}
const keep = () => saveSet(d => { d.remind.made = U.today(); d.remind.cal = wanted().map(e => e.key); delete d.remind.calOk; });
export const icsFile = async () => { if (await shareOrDownload(new File([ics(changed())], 'bloom-reminders.ics', { type: 'text/calendar' })) !== false) { await keep(); rerender(); } };

// ---------- does Calendar still match? ----------
// A shot's place in words: a weekday when it's a number of weeks apart, otherwise the next date.
const when = (n, every) => every % 7 ? U.fmt(nextAt(n, every), { wd: 1 }) : U.pd(nextAt(n, every)).toLocaleDateString(undefined, { weekday: 'long' });
// Reminders made before Bloom kept a note of them: only the shots can be worked out, from the last one before that day.
function guess(made) {
  return injMeds().map(m => {
    const l = L('injection').filter(r => r.medId === m.id), last = l.find(r => r.date < made), first = regimens(m.id)[0]?.date || S.set.startDate, then = doseOn(m, made);
    if (l.some(r => r.date === made)) return null;
    const due = last ? U.add(last.date, then.interval) : first;
    return { m, every: then.interval, n: place(due < made ? made : due, then.interval), dose: then.dose };
  }).filter(Boolean);
}
// What's different: [{ uid, name, was, now, k }]. was is empty for something new and now is empty for something to delete.
export function calendarOff() {
  const r = S.set.remind; if (!r.made) return [];
  const want = wanted(), out = [];
  if (!Array.isArray(r.cal)) {
    for (const g of guess(r.made)) {
      const every = doseOn(g.m).interval, n = place(nextDue(g.m), every), dose = doseOn(g.m).dose, uid = 'inj-' + g.m.id, k = [every, n, dose].join();
      if (g.every !== every || g.n !== n) out.push({ uid, name: 'Shot', was: when(g.n, g.every), now: when(n, every), day: true, k });
      else if (g.dose !== dose && !r.discreet) out.push({ uid, name: 'Shot', was: `${g.dose} mg`, now: `${dose} mg`, k });
    }
    return out;
  }
  const had = new Map(r.cal.map(k => [String(k).split('|')[0], String(k)]));
  for (const e of want) {
    const old = had.get(e.uid); had.delete(e.uid);
    if (old === e.key) continue;
    if (!old) { out.push({ uid: e.uid, name: e.name, was: '', now: 'new', k: e.key }); continue; }
    const a = old.split('|'), b = e.key.split('|'), shot = e.uid.startsWith('inj-'), at = x => when(+x[2], +x[1]), day = shot && (a[1] !== b[1] || a[2] !== b[2]), t = [a, b].map(x => U.fmtTime(x.at(-1)));
    out.push(day ? { uid: e.uid, name: e.name, was: at(a), now: at(b), day, k: e.key } : { uid: e.uid, name: e.name, k: e.key, was: t[0] === t[1] ? 'the old days' : t[0], now: t[0] === t[1] ? 'the new ones' : t[1] });
  }
  for (const [uid] of had) out.push({ uid, name: uid === 'checkin' ? 'Check-in' : uid === 'light' ? 'Red light therapy' : uid.startsWith('inj-') ? 'Shot' : med(uid.split('-')[1])?.name || 'A pill you no longer track', was: 'old', now: '', k: '' });
  return out;
}
const sign = off => off.map(o => `${o.uid}:${o.k}`).join(';');
// The ones to add: only what's new or moved, or all of them when nothing is in Calendar yet.
const changed = () => { const o = calendarOff().filter(x => x.now); return o.length ? o.map(x => x.uid) : null; };
// For Today: what to say, unless you've chosen to leave Calendar as it is.
export function calendarAlert() {
  const off = calendarOff(); if (!off.length || S.set.remind.calOk === sign(off)) return null;
  const s = off.find(o => o.day);
  return s ? { h: `Calendar still says ${s.was}`, p: `Your next shot is ${s.now} now.` } : { h: 'Calendar reminders are out of date', p: `${[...new Set(off.map(o => o.name))].slice(0, 3).join(', ')} changed since you added them.` };
}
export const calendarLeave = async () => { await saveSet(d => { d.remind.calOk = sign(calendarOff()); }); rerender(); toast('Left as it is. Bloom won\'t mention it again unless something else changes.', null, null, 4000); };

// ---------- the page ----------
function note() {
  const r = S.set.remind, off = calendarOff(), fresh = off.some(o => o.now);
  if (!off.length) return `<p>Bloom puts repeating reminders in your iPhone Calendar. They alert you even when Bloom is closed.</p>${r.made ? `<p class="hint">Added ${U.rel(r.made)}. Nothing has changed since.</p>` : ''}`;
  const say = o => item(esc(o.name), !o.was ? 'Not in Calendar yet' : !o.now ? 'Still in Calendar, not in Bloom' : `Calendar says ${esc(o.was)}, Bloom says ${esc(o.now)}`, { still: true });
  return `<section class="note"><b>Calendar doesn't match Bloom</b>${off.map(say).join('')}
    <p class="sm" style="margin-top:12px">${off.some(o => o.was) ? `Bloom can't change Calendar by itself. In Calendar, open the old ${r.discreet ? '"Bloom" ' : ''}reminder, tap Delete Event, then Delete All Future Events.${fresh ? ' Then add the new one from the button below.' : ''}` : 'Add what\'s missing from the button below.'}</p>
    ${fresh ? '' : '<button type="button" class="lnk" data-a="calgone">I\'ve deleted it</button>'}<button type="button" class="lnk" data-a="calleave">Leave Calendar as it is</button></section>`;
}
export function vReminders() {
  const s = S.set, r = s.remind, slots = [...new Set(pillMeds().flatMap(m => m.slots))];
  after(() => {
    const f = $('#remf'), a = $('#icslink'); if (!f) return;
    const link = () => { const only = changed(); a.href = 'data:text/calendar;charset=utf-8,' + encodeURIComponent(ics(only)); a.textContent = only ? 'Add the new ones to Calendar' : 'Add to Calendar'; $('#calnote').innerHTML = note(); };
    f.addEventListener('submit', e => e.preventDefault());
    f.addEventListener('change', async () => {
      try {
        await saveSet(d => { d.remind.inj = f.inj.value; slots.forEach(sl => d.remind[sl] = f['t_' + sl].value); d.remind.pills = f.pills.checked; d.remind.discreet = f.discreet.checked; d.remind.check = f.check.checked; d.remind.checkAt = f.checkAt.value; if (f.light) { d.remind.light = f.light.checked; d.remind.lightAt = f.lightAt.value; } });
        link();
      } catch (e) { saveFailed(e); }
    });
    link();
    // iPhone needs the link as it was when it was tapped, so the page catches up a moment later.
    a.onclick = () => { keep().then(() => setTimeout(() => a.isConnected && link(), 1500)).catch(console.error); };
  });
  const box = (n, l) => `<label class="row"><input type="checkbox" class="cb" name="${n}" ${r[n] ? 'checked' : ''}> ${l}</label>`;
  return `${top('Reminders', 'more')}
    <div class="wrap stack" style="margin-top:8px">
      <div id="calnote">${note()}</div>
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
      <p class="sm mut">Tap the button, then "Add All". If your shots or pills change later, Bloom tells you when Calendar needs an update.</p>
    </div>`;
}
export const calendarGone = async () => { await keep(); rerender(); toast('Calendar matches again'); };
