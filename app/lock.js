// Passcode lock. It lives in its own modal dialog, opened last, so it always sits above any open form.
import { S, saveSet, hooks } from './core.js';
import * as U from './util.js';
const { $, esc } = U;

const el = () => $('#lock');
const AWAY = 30000;           // lock after this long out of the app
const WAITS = [0, 0, 0, 0, 30, 60, 300, 900, 3600]; // seconds to wait after each wrong try in a row
let entered = '', hiddenAt = 0, locked = false, busy = false, clock, waiting = [];

export const isLocked = () => locked;
// Run now, or as soon as the passcode has been entered.
export const whenUnlocked = fn => locked ? waiting.push(fn) : fn();

const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const bytes = s => new TextEncoder().encode(s);
async function hash(pin, p) {
  if (!p.it) return hex(await crypto.subtle.digest('SHA-256', bytes(p.salt + ':' + pin))); // older passcodes
  const k = await crypto.subtle.importKey('raw', bytes(pin), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes(p.salt), iterations: p.it }, k, 256));
}
export async function makePin(pin) {
  const p = { salt: hex(crypto.getRandomValues(new Uint8Array(16))), len: pin.length, it: 200000 };
  return { ...p, hash: await hash(pin, p) };
}

function show(cover) {
  const d = el();
  d.classList.toggle('cover', cover);
  if (cover) d.innerHTML = '<h2>Bloom</h2>';
  if (!d.open) d.showModal();
}
function hide() { const d = el(); if (d.open) d.close(); d.innerHTML = ''; }

export function lock() {
  if (!S.set.pin || locked) return;
  locked = true; entered = '';
  show(false); draw();
}
const waitLeft = () => Math.max(0, Math.ceil(((S.set.pinTry?.until || 0) - Date.now()) / 1000));
function draw(note = '') {
  clearTimeout(clock);
  const n = S.set.pin.len || 4, w = waitLeft();
  if (w) { note = `Too many tries. Wait ${w >= 60 ? U.plural(Math.ceil(w / 60), 'minute') : U.plural(w, 'second')}.`; clock = setTimeout(draw, 1000); }
  el().innerHTML = `<h2>Bloom</h2><p role="status">${esc(note || 'Enter your passcode')}</p>
    <div class="pins" role="img" aria-label="${entered.length} of ${n} digits entered">${Array.from({ length: n }, (_, i) => `<i class="${i < entered.length ? 'f' : ''}"></i>`).join('')}</div>
    <div class="kpad">${[1, 2, 3, 4, 5, 6, 7, 8, 9, '', 0, '⌫'].map(k => k === '' ? '<span></span>' : `<button type="button" data-k="${k}" aria-label="${k === '⌫' ? 'Delete' : k}" ${w ? 'disabled' : ''}>${k}</button>`).join('')}</div>`;
}
async function press(k) {
  const p = S.set.pin, n = p.len || 4;
  if (busy || waitLeft()) return;
  if (k === '⌫') entered = entered.slice(0, -1); else if (entered.length < n) entered += k;
  draw();
  if (entered.length < n) return;
  busy = true;
  const pin = entered; entered = '';
  if (await hash(pin, p) === p.hash) {
    locked = false; hide();
    // Quietly strengthen passcodes made by older versions, and clear the count of wrong tries.
    if (!p.it || S.set.pinTry) { const np = p.it ? p : await makePin(pin); saveSet(d => { d.pin = np; delete d.pinTry; }).catch(console.error); }
    for (const f of waiting.splice(0)) f();
  } else {
    const c = (S.set.pinTry?.n || 0) + 1, w = WAITS[Math.min(c, WAITS.length) - 1];
    await saveSet(d => { d.pinTry = { n: c, until: w ? Date.now() + w * 1000 : 0 }; }).catch(console.error);
    draw('That didn\'t match. Try again.');
    $('.pins', el())?.classList.add('shake');
  }
  busy = false;
}

export function initLock() {
  const d = el();
  hooks.raise = () => { if (d.open) { d.close(); d.showModal(); } };
  d.addEventListener('cancel', e => e.preventDefault());
  d.addEventListener('close', () => { if (locked) { show(false); draw(); } }); // nothing but the passcode closes it
  d.addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (b) press(b.dataset.k); });
  d.addEventListener('keydown', e => { if (locked && /^\d$/.test(e.key)) press(e.key); else if (locked && e.key === 'Backspace') press('⌫'); });
  document.addEventListener('visibilitychange', () => {
    if (!S.set?.pin) return;
    if (document.hidden) { hiddenAt = Date.now(); if (!locked) show(true); } // hides your journal in the app switcher
    else if (!locked) { if (Date.now() - hiddenAt > AWAY) lock(); else hide(); }
  });
}
