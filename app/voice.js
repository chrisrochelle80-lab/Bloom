// Voice recordings: the same script each time, so one month can be compared with another.
// The sound is kept in the "blobs" store beside photos, under the entry's id.
import { DB } from './db.js';
import * as U from './util.js';
import { S, L, F, item, top, after, commit, find, shown, suggests, sheet, toast, rerender, blobUrl, shareOrDownload } from './core.js';
import { voiceOf } from './pitch.js';
import { bright } from './resonance.js';
import { decode, bothSides } from './sound.js';
const { $, $$, esc } = U;

// What to say, word for word, so two recordings differ only in the voice. About 45 seconds: counting for a steady
// pitch, reading for every kind of sound, and talking for melody. Changing a word here makes new recordings harder
// to compare with old ones.
const SCRIPT = [
  ['Count', 'One, two, three, four, five, six, seven, eight, nine, ten.'],
  ['Read', 'On quiet mornings I open the window and let the light in. The kettle hums, the street wakes up, and somebody\'s dog has plenty to say about it. Have you ever noticed how your voice sounds before anyone else has heard it? I love that moment! Then I pour the tea, choose something good to wear, and say good morning out loud, just to me.'],
  ['Talk, like you would to a friend', 'Hi, it\'s me! It\'s so good to hear from you. How was your week? Mine was busy, but I can\'t complain. Do you want to get coffee on Saturday? I\'d really love that. Okay, see you soon, and take care!']
];
const LIMIT = 180, BIG = 30 * 1048576;
const clock = s => { const n = Math.round(s || 0); return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`; };
export const voiceWords = (r, all) => [r.dur && clock(r.dur), r.hz && `${r.hz} Hz`, all && r.hz && `mostly ${r.hzLo} to ${r.hzHi} Hz`, r.res && `resonance ${bright(r.res)}`].filter(Boolean).join(', ');

// ---------- playing ----------
// One player for everything, so two recordings never talk over each other.
const player = new Audio(), own = new Map(); // own: a recording that hasn't been saved yet
let on = '', queue = [], len = 0;
function paint() {
  for (const b of $$('[data-voice]')) {
    const me = b.dataset.voice === on;
    b.classList.toggle('on', me); b.setAttribute('aria-label', `${me ? 'Stop' : 'Play'} ${b.dataset.l}`);
    b.style.setProperty('--p', me && len ? Math.min(1, player.currentTime / len).toFixed(3) : 0);
  }
}
// What to play for a saved recording: the file itself, or a mended copy if its sound is on one side only.
async function soundUrl(id) {
  const side = !S.urls.has(id) && find(id)?.side, b = side && await DB.get('blobs', id), w = b && await bothSides(b.buf, side).catch(console.warn);
  if (w && !S.urls.has(id)) S.urls.set(id, URL.createObjectURL(w));
  return blobUrl(id);
}
export function stopVoice() { queue = []; on = ''; player.pause(); player.removeAttribute('src'); player.load(); paint(); }
export async function playVoice(id, then) {
  if (on === id && !then) { stopVoice(); return; }
  queue = then ? [then] : []; on = id; len = L('voice').find(r => r.id === id)?.dur || own.get(id)?.dur || 0; paint();
  // iPhone only allows sound right after a tap, so the page loads what it can play ahead of time.
  const u = own.get(id)?.url || S.urls.get(id) || await soundUrl(id).catch(() => null);
  if (on !== id) return;
  if (!u) { stopVoice(); toast("That recording couldn't be opened"); return; }
  player.src = u;
  try { await player.play(); } catch (e) { if (e.name !== 'AbortError' && on === id) { console.warn(e); stopVoice(); toast("It didn't play. Tap it again."); } }
}
player.addEventListener('timeupdate', paint);
player.addEventListener('ended', () => { const n = queue.shift(); if (n) playVoice(n); else stopVoice(); });
addEventListener('hashchange', () => on && stopVoice());
document.addEventListener('visibilitychange', () => document.hidden && on && stopVoice());
const play = (id, label) => `<button type="button" class="pl" data-a="vplay" data-id="${esc(id)}" data-voice="${esc(id)}" data-l="${esc(label)}" aria-label="Play ${esc(label)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path class="go1" d="M8 5.5v13l11-6.5z"/><path class="go2" d="M7 7h10v10H7z"/></svg></button>`;
const said = r => `recording from ${U.fmt(r.date, { long: 1, year: 1 })}`;

// ---------- pitch and resonance ----------
// Recordings made before Bloom measured these or checked both sides, or whose measuring was cut short, are caught up here.
let busy = false; const gaveUp = new Set();
const waiting = r => (r.hz == null || r.res == null || r.side == null) && !gaveUp.has(r.id);
async function catchUp() {
  if (busy) return; busy = true;
  let n = 0;
  for (const r of L('voice').filter(waiting)) {
    try {
      const b = await DB.get('blobs', r.id), p = b && await voiceOf(b.buf);
      if (p) await commit(() => { const now = find(r.id); return now && { put: [{ ...now, ...p }] }; }); else gaveUp.add(r.id);
      if (p?.side) S.urls.delete(r.id); // so the mended one is made
    } catch (e) { console.warn(e); gaveUp.add(r.id); }
    n++;
  }
  busy = false;
  if (n && location.hash === '#voice' && !$('#sheet').open) rerender();
}
// Where a voice falls. The pitch ranges are the ones speech therapists use (Adler, Hirsch and Mordaunt), and the
// resonance ones are where men's and women's voices part: 27% of men and 19% of women land in the middle one, going by
// the 93 adults in Hillenbrand's 1995 measurements. ends are the first and last places a mark can go.
const RANGES = ['Masculine', 'Androgynous', 'Feminine'];
const PITCH = { h: 'Pitch', trend: 'pitch', get: r => r.hz, unit: ' Hz', big: ' Hz', from: 150, to: 185, ends: [80, 255], near: 5 };
const RESO = { h: 'Resonance', trend: 'reso', get: r => r.res && bright(r.res), unit: '', big: ' of 100', from: 40, to: 60, ends: [0, 100], near: 4 };
const rangeOf = (k, v) => v < k.from ? 0 : v <= k.to ? 1 : 2;
const rangeWord = (k, v) => { const i = rangeOf(k, v), j = [v - k.near, v + k.near].map(x => rangeOf(k, x)).find(x => x !== i); return `<b>${RANGES[i].toLowerCase()}</b> range${j == null ? '' : `, close to ${RANGES[j].toLowerCase()}`}`; };
function ranges(k, now, was) {
  const stops = [k.ends[0], k.from, k.to, k.ends[1]], at = v => { const i = rangeOf(k, v); return ((i + Math.max(.06, Math.min(.94, (v - stops[i]) / (stops[i + 1] - stops[i])))) * 100 / 3).toFixed(1); };
  return `<div class="zones"><ul>${RANGES.map((l, i) => `<li ${i === rangeOf(k, now) ? 'aria-current="true"' : ''}><b>${l}</b><small>${[`Under ${k.from}`, `${k.from} to ${k.to}`, `Over ${k.to}`][i]}${k.unit}</small></li>`).join('')}</ul>${was == null ? '' : `<i class="was" style="left:${at(was)}%"></i>`}<i style="left:${at(now)}%"></i></div>`;
}
function numSec(k, a, b, all, more, none) {
  const day = r => U.fmt(r.date), v = r => r && k.get(r), two = v(a) && v(b) && a.id !== b.id, one = !two && all.find(v), by = two && v(b) - v(a), now = two ? b : one;
  const head = two ? `<p class="bigsize">${v(a)} to ${v(b)}${k.unit}</p><p>${Math.abs(by) <= 5 ? 'About the same' : `${by > 0 ? 'Up' : 'Down'} ${Math.abs(by)}${k.unit}`} from ${day(a)} to ${day(b)}. That's now in the ${rangeWord(k, v(b))}.</p>`
    : one ? `<p class="bigsize">${v(one)}${k.big}</p><p>That's in the ${rangeWord(k, v(one))}.</p>`
      : all.some(waiting) ? '<p role="status">Working it out…</p>' : `<p>${none}</p>`;
  return `<section class="sec"><h2>${k.h}</h2>${head}${now ? ranges(k, v(now), two ? v(a) : null) : ''}${two ? '<p class="key vk"><span><i class="was"></i>Then</span><span><i></i>Now</span></p>' : ''}
    ${one ? `<p class="hint">Recorded on ${day(one)}${k === PITCH ? `, mostly between ${one.hzLo} and ${one.hzHi}\u00a0Hz` : ''}.</p>` : ''}${now && !waiting(all[0]) && !v(all[0]) ? '<p class="hint">Your latest one was too short or noisy to measure.</p>' : ''}
    <details><summary class="lnk">What this number means</summary>${more.map((p, i) => `<p${i ? ' style="margin-top:8px"' : ''}>${p}</p>`).join('')}</details>
    ${all.filter(v).length > 1 ? `<button class="lnk" data-a="trend" data-f="${k.trend}">See it in Trends</button>` : ''}</section>`;
}
const numbers = (a, b, all) => numSec(PITCH, a, b, all, [
  'Pitch is how high or low your voice is, in vibrations a second (Hz). From about 150 to 185 Hz, a voice can be heard either way. Lower is usually heard as masculine, and higher as feminine.',
  "Estrogen doesn't raise your pitch, but practice can. Stop if your throat hurts or you get hoarse. A speech therapist can show you how to do it safely.",
  'A voice is often lower in the morning, so record at about the same time of day.'
], "Bloom couldn't tell your pitch this time. Read the whole script next time, somewhere quiet.") + numSec(RESO, a, b, all, [
  "Resonance is how deep or bright your voice sounds, apart from its pitch. It comes from the size and shape of your throat and mouth, and runs from 0 (deepest) to 100 (brightest). Most men's voices land under 40 here and most women's over 60, with some of each in between.",
  "Estrogen doesn't change it, but practice can, by changing how you hold your mouth and tongue. A speech therapist can show you how.",
  "It's an estimate. A change of 5 or less is probably just the day, so look for a direction over several months."
], "Bloom couldn't tell your resonance this time. Some voices are harder to read than others. It helps to read the whole script, somewhere quiet.") + '<p class="hint" style="margin-top:14px">People hear pitch, resonance and melody together, so neither number decides how you sound. The ranges are guides, not rules.</p>';

// ---------- screens ----------
export function vVoice() {
  const all = L('voice'), old = [...all].reverse(), c = S.ui.vc ||= {}, has = id => all.some(r => r.id === id);
  // The first and the latest, unless you've picked others.
  const a = has(c.a) ? c.a : old.find(r => r.id !== c.b)?.id, b = has(c.b) && c.b !== a ? c.b : all.find(r => r.id !== a)?.id, two = { a, b };
  after(async () => {
    $$('[data-vc]').forEach(s => { s.onchange = () => { stopVoice(); c[s.dataset.vc] = s.value; rerender(); }; }); paint();
    for (const id of new Set([a, b, ...all.slice(0, 12).map(r => r.id)])) if (id) await soundUrl(id).catch(console.warn);
    if (all.some(waiting)) catchUp();
  });
  const pick = (k, l) => { const r = all.find(x => x.id === two[k]); return `<div class="vs"><label class="f"><span>${l}</span><select data-vc="${k}">${old.map(x => `<option value="${x.id}" ${x.id === two[k] ? 'selected' : ''}>${U.fmt(x.date)}, ${U.dayLabel(S.set.startDate, x.date).toLowerCase()}</option>`).join('')}</select></label>${play(r.id, `${l.toLowerCase()}, ${said(r)}`)}</div>`; };
  return `${top('Voice', 'more', all.length ? '<button class="btn sm" data-a="voiceadd">Record</button>' : '')}<div class="wrap">
    ${all.length ? '' : `<p style="margin-top:4px">You hear your voice every day, so it's hard to notice it change. Read the same short script once a month, then play the recordings side by side.</p><p style="margin-top:10px">Start now, even if you don't like how it sounds. It's the one recording you can't make later.</p><button class="btn wide" style="margin-top:18px" data-a="voiceadd">Make your first recording</button>`}
    ${all.length > 1 ? `<section class="sec"><h2>Then and now</h2><div class="vsg">${pick('a', 'Then')}${pick('b', 'Now')}</div><button class="btn soft wide" style="margin-top:14px" data-a="vboth" data-id="${a}" data-b="${b}">Play one after the other</button></section>` : ''}
    ${all.length ? numbers(all.find(r => r.id === a), all.find(r => r.id === b), all) : ''}
    ${all.length ? `<section class="sec"><h2>All recordings</h2>${all.map(r => `<div class="it">${play(r.id, said(r))}<button class="plain grow" data-a="edit" data-id="${r.id}"><b>${U.fmt(r.date, { wd: 1, year: 1 })}</b><small>${[U.dayLabel(S.set.startDate, r.date), voiceWords(r), r.note && esc(r.note)].filter(Boolean).join(', ')}</small></button></div>`).join('')}</section>` : ''}
    <p class="hint" style="margin-top:20px">Recordings stay on this phone and go into your backups.</p>
    ${shown('goals') ? '<button class="lnk" data-a="voicegoal">Set a practice goal</button>' : ''}</div>`;
}
// Once there's a first one: a nudge each month, which fades if you'd rather stop.
export function voiceRows() {
  const l = shown('voice') && suggests('voice') && L('voice')[0], n = l && U.diff(l.date, U.today());
  return l && n >= 30 && n <= 90 ? [item('Voice recording', `Last one ${U.rel(l.date)}`, { a: 'voiceadd', go: 'Record' })] : [];
}

// ---------- recording ----------
const KINDS = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'];
const plain = t => { t = (t || '').split(';')[0].toLowerCase(); return /^audio\//.test(t) ? t : 'audio/mp4'; };
const canRecord = () => !!navigator.mediaDevices?.getUserMedia && 'MediaRecorder' in self;
// How long a sound is, or null if this phone can't play it.
const measure = url => new Promise(res => {
  const a = new Audio(), end = v => { clearTimeout(t); a.removeAttribute('src'); res(v); }, t = setTimeout(() => end(0), 6000);
  a.preload = 'metadata'; a.onerror = () => end(null); a.onloadedmetadata = () => end(isFinite(a.duration) ? a.duration : 0); a.src = url;
});
// True only if it could be read and there's nothing on it. iPhone has been known to hand over silence.
async function silent(buf) {
  try {
    const a = await decode(buf);
    for (let c = 0; c < a.numberOfChannels; c++) { const d = a.getChannelData(c); for (let i = 0; i < d.length; i += 7) if (Math.abs(d[i]) > .004) return false; }
    return true;
  } catch { return false; }
}
export function voiceForm(rec, kept) {
  const isNew = !rec, t = U.today(); stopVoice();
  if (!isNew) return voiceView(rec);
  let got = kept || null, mic = null, tape = null, tick = 0, over = false, asked = false; // got: { buf, mime, dur, url }
  const id = 'new';
  if (got) own.set(id, got);
  sheet('Record your voice', `<p>Take out any headphones, hold the phone about a foot away, and read all three parts out loud in your everyday voice. The words stay the same every time.</p>
    <ol class="passage">${SCRIPT.map(([h, t]) => `<li><small>${esc(h)}</small>${esc(t)}</li>`).join('')}</ol>
    <div id="vrec" class="rec" ${canRecord() ? '' : 'hidden'}><button type="button" id="vgo" aria-label="Start recording"><i></i></button><b id="vtime" aria-hidden="true">0:00</b><small id="vstat" role="status">Tap to record</small></div>
    <div id="vgot" class="it" hidden>${play(id, 'your new recording')}<span class="grow"><b>Your recording</b><small id="vlen"></small></span><button type="button" class="lnk" id="vagain">Start over</button></div>
    <p class="note warn sm" id="vmsg" role="status" hidden></p>
    <label class="it chev" id="vlib"><span class="grow"><b>Use one you already have</b><small>In Voice Memos, share it to Files first</small></span><input type="file" class="vh" accept="audio/*,.m4a,.mp3,.wav,.qta" id="vfile"></label>
    ${F.date('date', 'Recorded on', t, `required max="${t}"`)}
    ${F.area('note', 'Notes', '', 'placeholder="What you\'re working on, or how it felt"')}`, async fd => {
    if (tape) { await halt(); }
    if (!got) { toast('Record something first, or pick a file'); return false; }
    const nid = U.uid(), g = got; await Promise.race([g.wait, new Promise(r => setTimeout(r, 4000))]); // the pitch is usually ready by now
    await commit({ put: [{ type: 'voice', id: nid, date: fd.get('date'), dur: U.r1(g.dur), ...g.tone, note: fd.get('note').trim() }], putBlobs: [{ id: nid, mime: g.mime, buf: g.buf }] });
    finish(true); if (L('voice').length === 1) toast('Saved. This is your "before".', null, null, 3500); else { S.ui.vc = {}; toast('Recording saved'); }
    rerender();
  }, {
    tall: true,
    undo: () => { const keep = got; return keep && (() => voiceForm(null, keep)); },
    init: (f, d) => {
      const say = m => { $('#vmsg', f).textContent = m || ''; $('#vmsg', f).hidden = !m; if (m) see($('#vmsg', f), 120); };
      const show = () => { $('#vrec', f).hidden = !!got || !canRecord(); $('#vgot', f).hidden = !got; $('#vlib', f).hidden = !!got; tell(); $('#vtime', f).textContent = '0:00'; };
      const tell = () => { if (got) $('#vlen', f).textContent = [[got.dur && clock(got.dur), got.tone?.hz && `about ${got.tone.hz} Hz`].filter(Boolean).join(', '), got.file && 'Check the date below'].filter(Boolean).join('. '); };
      const face = (live, w) => { $('#vrec', f).classList.toggle('live', live); $('#vgo', f).setAttribute('aria-label', live ? 'Stop recording' : 'Start recording'); $('#vstat', f).textContent = w; };
      const take = async (buf, mime, dur, file) => {
        const url = URL.createObjectURL(new Blob([buf], { type: mime }));
        const secs = dur ?? await measure(url);
        if (over || secs == null) { URL.revokeObjectURL(url); return false; }
        const mine = got = { buf, mime, dur: secs, url, file }; own.set(id, got); show(); see($('#vgot', f), 120);
        mine.wait = voiceOf(buf).then(async p => {
          mine.tone = p; if (got === mine && !over) tell();
          const w = p.side && await bothSides(buf, p.side); if (w) mine.url = URL.createObjectURL(w);
        }).catch(console.warn);
        return true;
      };
      // Only the form moves. scrollIntoView would move the whole sheet as well.
      const see = (el, room = 8) => { const box = el.closest('.shb'); box.scrollTop += el.getBoundingClientRect().top - box.getBoundingClientRect().top - room; };
      // The script is longer than the shortest screen lock, and locking stops the recording.
      let lit = null;
      const awake = async () => { try { const w = await navigator.wakeLock?.request('screen'); if (tape) lit = w; else w?.release(); } catch { /* not on this phone, or low on battery */ } };
      const free = () => { lit?.release(); lit = null; clearInterval(tick); mic?.getTracks().forEach(x => x.stop()); mic = null; tape = null; asked = false; };
      async function start() {
        if (asked) return; asked = true; say(''); stopVoice(); face(false, 'Waiting for the microphone');
        try {
          // As little processing as possible, so what changes is your voice and not the phone's clean-up.
          const m = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false } });
          if (over || document.hidden) { m.getTracks().forEach(x => x.stop()); asked = false; if (!over) face(false, 'Tap to record'); return; }
          mic = m; const type = KINDS.find(k => MediaRecorder.isTypeSupported?.(k)), parts = [];
          tape = new MediaRecorder(m, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 96000 });
          const mine = tape, began = Date.now();
          mine.ondataavailable = e => { if (e.data?.size) parts.push(e.data); };
          mine.done = new Promise(res => {
            mine.onstop = async () => {
              const dur = Math.min(LIMIT, (Date.now() - began) / 1000), b = new Blob(parts), buf = await b.arrayBuffer(), mime = plain(mine.mimeType || type); free(); face(false, 'Tap to record');
              if (over) { res(); return; }
              if (dur < 1) say('That was very short. Tap once to start, and again when you\'re done.');
              else if (b.size < 500 || await silent(buf)) say('Nothing was recorded. Close Bloom completely, open it and try again, or record in Voice Memos and add the file here.');
              else await take(buf, mime, dur);
              res();
            };
          });
          mine.onerror = () => { free(); face(false, 'Tap to record'); say('The recording stopped by itself. Please try again.'); };
          mine.start(); face(true, 'Recording. Tap to stop'); see($('.passage', f)); awake();
          tick = setInterval(() => { const n = (Date.now() - began) / 1000; $('#vtime', f).textContent = clock(n); if (n >= LIMIT) halt(); }, 250);
        } catch (e) {
          console.warn(e); free(); face(false, 'Tap to record');
          if (!over) say(e.name === 'NotAllowedError' ? 'Bloom isn\'t allowed to use the microphone. To allow it, open iPhone Settings, then Apps, Safari, Microphone. Or record in Voice Memos and add the file here.' : 'The microphone didn\'t start. Record in Voice Memos instead, and add the file here.');
        }
      }
      halt = async () => { const x = tape; if (!x) return; if (x.state !== 'inactive') x.stop(); await Promise.race([x.done, new Promise(r => setTimeout(r, 4000))]); if (tape === x) { free(); face(false, 'Tap to record'); say('The recording didn\'t finish. Please try again.'); } };
      finish = () => { if (over) return; over = true; document.removeEventListener('visibilitychange', vis); d.removeEventListener('close', shut); if (tape && tape.state !== 'inactive') tape.stop(); free(); stopVoice(); own.delete(id); };
      const vis = () => { if (document.hidden) halt(); }, shut = () => { if (!(d.open && d.contains(f))) finish(); }; // the sheet before this one may still be closing
      document.addEventListener('visibilitychange', vis); d.addEventListener('close', shut);
      $('#vgo', f).onclick = () => tape ? halt() : start();
      $('#vagain', f).onclick = () => { stopVoice(); own.delete(id); got = null; show(); };
      $('#vfile', f).onchange = async e => {
        const file = e.target.files[0]; e.target.value = ''; if (!file) return; say('');
        if (file.size > BIG) { say('That file is very big. Pick a recording under about 20 minutes.'); return; }
        if (!await take(await file.arrayBuffer(), plain(file.type), null, true)) { if (!over) say("iPhone can't play that file, so it wasn't added."); return; }
        const day = file.lastModified ? U.ymd(new Date(file.lastModified)) : t; f.date.value = day <= t ? day : t;
      };
      show();
    }
  });
}
let halt = async () => { }, finish = () => { };
const EXT = { 'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a', 'audio/mpeg': 'mp3', 'audio/webm': 'webm', 'audio/ogg': 'ogg', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/wave': 'wav' };
function voiceView(r) {
  sheet(U.fmt(r.date, { wd: 1, year: 1 }), `<div class="it first">${play(r.id, said(r))}<span class="grow"><b>${U.dayLabel(S.set.startDate, r.date)}</b><small>${voiceWords(r, true)}</small></span></div>
    ${F.date('date', 'Recorded on', r.date, `required max="${U.today()}"`)}${F.area('note', 'Notes', r.note)}<button type="button" class="btn soft wide" id="vsave">Save a copy</button>`, async fd => {
    await commit({ put: [{ ...r, date: fd.get('date'), note: fd.get('note').trim() }] }); rerender(); toast('Saved');
  }, {
    delLabel: 'Delete recording',
    del: async () => {
      const b = await DB.get('blobs', r.id); stopVoice(); await commit({ del: [r.id], delBlobs: [r.id] }); rerender();
      toast('Recording deleted', 'Undo', async () => { await commit({ put: [r], putBlobs: b ? [b] : [] }); rerender(); });
    },
    init: (f, d) => {
      const shut = () => { if (d.open && d.contains(f)) return; d.removeEventListener('close', shut); if (on) stopVoice(); }; d.addEventListener('close', shut); soundUrl(r.id).catch(console.warn);
      $('#vsave', f).onclick = async () => { const b = await DB.get('blobs', r.id); if (!b) { toast("That recording couldn't be opened"); return; } const w = find(r.id)?.side && await bothSides(b.buf, find(r.id).side).catch(console.warn), mime = w ? w.type : b.mime; await shareOrDownload(new File([w || b.buf], `bloom-voice-${r.date}.${EXT[mime] || 'm4a'}`, { type: mime })); };
    }
  });
}
