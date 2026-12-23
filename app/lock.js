// Passcode lock, Face ID and blurred photos. The lock lives in its own modal dialog, opened last, so it always sits
// above any open form.
import { S, saveSet, hooks } from './core.js';
import * as U from './util.js';
const { $, esc } = U;

const el = () => $('#lock');
const AWAY = 30000;           // lock after this long out of the app
const WAITS = [0, 0, 0, 0, 30, 60, 300, 900, 3600]; // seconds to wait after each wrong try in a row
let entered = '', hiddenAt = 0, locked = false, busy = false, clock, waiting = [], asking = null, midAsk = false;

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
  show(false); draw(); askFace();
}
function unlock() {
  locked = false; asking?.abort(); hide();
  for (const f of waiting.splice(0)) f();
}
const waitLeft = () => Math.max(0, Math.ceil(((S.set.pinTry?.until || 0) - Date.now()) / 1000));
function draw(note = '') {
  clearTimeout(clock);
  const n = S.set.pin.len || 4, w = waitLeft();
  if (w) { note = `Too many tries. Wait ${w >= 60 ? U.plural(Math.ceil(w / 60), 'minute') : U.plural(w, 'second')}.`; clock = setTimeout(draw, 1000); }
  el().innerHTML = `<h2>Bloom</h2><p role="status">${esc(note || 'Enter your passcode')}</p>
    <div class="pins" role="img" aria-label="${entered.length} of ${n} digits entered">${Array.from({ length: n }, (_, i) => `<i class="${i < entered.length ? 'f' : ''}"></i>`).join('')}</div>
    <div class="kpad">${[1, 2, 3, 4, 5, 6, 7, 8, 9, '', 0, '⌫'].map(k => k === '' ? S.set.face ? `<button type="button" data-face aria-label="Use Face ID">${FACE}</button>` : '<span></span>' : `<button type="button" data-k="${k}" aria-label="${k === '⌫' ? 'Delete' : k}" ${w ? 'disabled' : ''}>${k}</button>`).join('')}</div>`;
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
    // Quietly strengthen passcodes made by older versions, and clear the count of wrong tries.
    if (!p.it || S.set.pinTry) { const np = p.it ? p : await makePin(pin); saveSet(d => { d.pin = np; delete d.pinTry; }).catch(console.error); }
    unlock();
  } else {
    const c = (S.set.pinTry?.n || 0) + 1, w = WAITS[Math.min(c, WAITS.length) - 1];
    await saveSet(d => { d.pinTry = { n: c, until: w ? Date.now() + w * 1000 : 0 }; }).catch(console.error);
    draw('That didn\'t match. Try again.');
    $('.pins', el())?.classList.add('shake');
  }
  busy = false;
}

// ---------- Face ID ----------
// A web app can't ask for Face ID directly. It can have iPhone make a passkey and then ask for that, and iPhone checks
// your face before it answers. Bloom only learns yes or no. The passcode always works too.
// That holds when Apple's Passwords app keeps the passkey. Some other password apps say yes after a tap, without checking,
// so Bloom looks at which app made it and says so before relying on it.
const APPLE = ['fbfc3007154e4ecc8c0b6e020557d7bd', 'dd4ec289e01d41c9bb8970fa845d4bf2'], APPS = {
  '50726f746f6e5061737350726f746f6e': 'Proton Pass', bada5566a7aa401fbd9645619a55120d: '1Password', d548826e79b4db40a3d811116f7e8349: 'Bitwarden', ea9b8d664d011d213ce4b6b48cb575d4: 'Google Password Manager',
  '531126d6e717415c93203d9aa6981239': 'Dashlane', b84e404815dc4dd08640f4f60813c8af: 'NordPass', '0ea242b443c44a1b8b17dd6d0b6baec6': 'Keeper', f38095407f1449c1a8b38f813b225541: 'Enpass', b78a0a556ef8d246a042ba0f6d55050c: 'LastPass', d345266801fd4c12926c83a4204853aa: 'Microsoft Password Manager'
};
// The name of the app that kept a new passkey, or '' for Apple's own and for iPhones that don't say.
function keptBy(r) {
  try {
    const id = hex(new Uint8Array(r.getAuthenticatorData()).slice(37, 53));
    return !/[1-9a-f]/.test(id) || id.length < 32 || APPLE.includes(id) ? '' : APPS[id] || 'another password app';
  } catch { return ''; }
}
const FACE = '<svg viewBox="0 0 24 24" width="32" height="32" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8V5.5A2.5 2.5 0 0 1 5.5 3H8M16 3h2.5A2.5 2.5 0 0 1 21 5.5V8M21 16v2.5a2.5 2.5 0 0 1-2.5 2.5H16M8 21H5.5A2.5 2.5 0 0 1 3 18.5V16M8.5 8.5v1.3M15.5 8.5v1.3M12.2 8.5v4h-1M8.7 15.3c1.9 1.7 4.7 1.7 6.6 0"/></svg>';
const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const un64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const random = () => crypto.getRandomValues(new Uint8Array(32));
export const hasFace = () => !!window.PublicKeyCredential && !!navigator.credentials?.create;
export async function addFace() {
  const c = await navigator.credentials.create({ publicKey: {
    rp: { name: 'Bloom' }, user: { id: bytes('bloom'), name: 'Bloom', displayName: 'Bloom' }, challenge: random(), timeout: 60000,
    pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }], authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required' }
  } });
  return { id: b64(c.rawId), by: keptBy(c.response) };
}
export const useFace = k => saveSet(d => { d.face = k.id; d.faceBy = k.by; });
// Newer iPhones can take a passkey Bloom no longer uses out of the app that keeps it.
export async function forgetFace(id) {
  try { await window.PublicKeyCredential?.signalUnknownCredential?.({ rpId: location.hostname, credentialId: id }); } catch { /* it stays there, doing nothing */ }
}
export async function dropFace() {
  const id = S.set.face; if (!id) return;
  await saveSet(d => { delete d.face; delete d.faceBy; });
  await forgetFace(id);
}
// Asked for as Bloom opens. Some iPhones only allow it after a tap, so when that fails the button is there and nothing is said.
async function askFace(tapped) {
  if (!locked || !S.set.face || !hasFace() || document.hidden || (asking && !tapped)) return;
  asking?.abort(); const mine = asking = new AbortController(), challenge = random();
  try {
    const c = await navigator.credentials.get({ signal: mine.signal, publicKey: { challenge, allowCredentials: [{ type: 'public-key', id: un64(S.set.face), transports: ['internal'] }], userVerification: 'required', timeout: 60000 } });
    const seen = new Uint8Array(c.response.authenticatorData)[32] & 4, said = JSON.parse(new TextDecoder().decode(c.response.clientDataJSON)); // 4: a face, a finger or the iPhone passcode was checked
    if (!locked || asking !== mine) return;
    if (seen && said.challenge === b64(challenge) && b64(c.rawId) === S.set.face) { unlock(); if (S.set.pinTry) saveSet(d => { delete d.pinTry; }).catch(console.error); }
    else draw("That didn't work. Enter your passcode.");
  } catch (e) { if (tapped && locked && asking === mine) draw("Face ID didn't work. Enter your passcode."); }
  finally { if (asking === mine) asking = null; }
}

// ---------- blurred photos ----------
// Photos stay blurred until one is tapped, and blur again whenever Bloom leaves the screen.
const root = document.documentElement;
export const veil = on => root.classList.toggle('veil', !!on && S.set?.blur !== false);
function unveil(e) {
  if (!root.classList.contains('veil') || e.target.closest('a')) return;
  const box = e.target.closest('img, button, figure, .cmp'), im = box && (box.matches('img') ? box : box.querySelector('img'));
  if (!im?.closest('#view, #sheet')) return;
  e.preventDefault(); e.stopPropagation(); veil(false);
}

export function initLock() {
  document.addEventListener('click', unveil, true);
  const d = el();
  hooks.raise = () => { if (d.open) { d.close(); d.showModal(); } };
  d.addEventListener('cancel', e => e.preventDefault());
  d.addEventListener('close', () => { if (locked) { show(false); draw(); } }); // nothing but the passcode closes it
  d.addEventListener('click', e => { const b = e.target.closest('[data-k], [data-face]'); if (b) b.dataset.k ? press(b.dataset.k) : askFace(true); });
  d.addEventListener('keydown', e => { if (locked && /^\d$/.test(e.key)) press(e.key); else if (locked && e.key === 'Backspace') press('⌫'); });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) veil(true);
    if (!S.set?.pin) return;
    if (document.hidden) { hiddenAt = Date.now(); midAsk = !!asking; if (!locked) show(true); } // hides your journal in the app switcher
    else if (!locked) { if (Date.now() - hiddenAt > AWAY) lock(); else hide(); }
    else if (!midAsk) askFace(); // still locked: ask again, unless it was the question itself that covered Bloom
  });
}
