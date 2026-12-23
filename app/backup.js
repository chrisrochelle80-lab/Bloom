// Backup, restore and imports.
//
// A backup is one JSON file with its parts always in this order:
//   {"app":"bloom","v":2,"at":…,"without":…,"settings":{…},"records":[…],"blobs":[{"id","mime","data"},…]}
// so photos and voice recordings can be written and read one at a time and a big library never has to fit in memory at once.
// A protected backup (v 3) has "locked" and "data" in place of settings and records, and every photo is
// encrypted too (AES-GCM, with a key made from the password). Most backups leave the photos and recordings out to
// stay small. "without" says how many, and restoring one leaves those already on the phone alone.
import { DB } from './db.js';
import * as U from './util.js';
import { S, L, F, sheet, toast, saveSet, saveFailed, rerender, shareOrDownload, closeSheet, clearDraft, DEF } from './core.js';
const { $, esc } = U;

const toDataUrl = blob => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); });
function fromDataUrl(d) { const bin = atob(d.split(',')[1]), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u.buffer; }
const bytes = s => new TextEncoder().encode(s);
// The passcode stays with the phone, not the backup. Otherwise a forgotten passcode would come back with it.
const withoutPin = ({ pin, pinTry, face, faceBy, ...rest }) => rest;

// ---------- passwords ----------
async function keyFrom(password, { salt, it }) {
  const k = await crypto.subtle.importKey('raw', bytes(password.normalize('NFKC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes(salt), iterations: it }, k, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function encrypt(key, buf, label) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return toDataUrl(new Blob([iv, await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: bytes(label) }, key, buf)]));
}
async function decrypt(key, data, label) {
  const b = new Uint8Array(fromDataUrl(data));
  return crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12), additionalData: bytes(label) }, key, b.slice(12));
}

// ---------- backup ----------
// Photos and recordings go in every time while there are only a few, and about once a month after that.
export const FEW = 12;
export const fileIds = () => [...L('photo'), ...L('voice')].map(r => r.id);
export const photosSaved = () => S.set.lastPhotos ?? S.set.lastBackup ?? '';
const photosDue = () => { const n = fileIds().length, d = photosSaved(); return n > 0 && (n <= FEW || !d || (U.diff(d, U.today()) >= 30 && [...L('photo'), ...L('voice')].some(r => U.ymd(new Date(r.at || 0)) >= d))); };
// Ones with an entry but no file here, after restoring a backup without them.
export async function lostFiles() { const have = new Set(await DB.keys('blobs')); return fileIds().filter(id => !have.has(id)).length; }
export async function makeBackup(password, progress = () => {}, whole = true) {
  const keys = await DB.keys('blobs'), own = fileIds(), ids = whole ? keys : [], want = own.filter(id => ids.includes(id)).length, without = own.length - want, at = new Date().toISOString(), all = { settings: withoutPin(S.set), records: S.recs }; let sounds = 0;
  let key = null, head = { app: 'bloom', v: 2, at, without, ...all }, n = 0;
  if (password) {
    const locked = { salt: U.uid() + [...crypto.getRandomValues(new Uint8Array(16))].map(x => x.toString(16).padStart(2, '0')).join(''), it: 600000 };
    key = await keyFrom(password, locked);
    head = { app: 'bloom', v: 3, at, without, locked, data: await encrypt(key, bytes(JSON.stringify(all)), 'journal') };
  }
  const parts = [JSON.stringify(head).slice(0, -1) + ',"blobs":['];
  for (const id of ids) {
    const b = await DB.get('blobs', id); if (!b) continue;
    const data = key ? await encrypt(key, b.buf, id) : await toDataUrl(new Blob([b.buf], { type: b.mime }));
    parts.push(new Blob([(n++ ? ',' : '') + JSON.stringify({ id: b.id, mime: b.mime, data })])); // handed over as we go
    if (/^audio/.test(b.mime)) sounds++;
    progress(n, ids.length);
  }
  parts.push(']}');
  if (n < want) throw new Error(`${want - n} photos or recordings could not be read`);
  return { n, sounds, without, file: new File(parts, `bloom-backup-${U.today()}${n > FEW ? '-with-photos' : ''}${key ? '-protected' : ''}.json`, { type: 'application/json' }) };
}
// "and 3 photos", or ", 3 photos and 2 recordings"
const files = ({ n, sounds: a, without: w }) => !n && w ? '' : a ? `, ${U.plural(n - a, 'photo')} and ${U.plural(a, 'recording')}` : ` and ${U.plural(n, 'photo')}`;
export async function backup(password, whole = photosDue()) {
  // Once a backup has had a password, the next one asks for it too. Only the choice is remembered, never the password.
  if (password === undefined && S.set.backupLock) {
    sheet('Protected backup', `<p>Your last backup had a password, so Bloom will protect this one too. Bloom doesn't keep the password, so type it here.</p>${F.text('pw', 'Password', '', 'required autocapitalize="none" autocorrect="off" spellcheck="false"')}<button type="button" class="lnk" id="bplain">Make one without a password</button>`, async fd => {
      if (fd.get('pw').trim().length < 6) { toast('Use at least 6 characters'); return false; }
      backup(fd.get('pw'), whole);
    }, { saveLabel: 'Make backup', init: f => { $('#bplain', f).onclick = () => backup('', whole); } });
    return;
  }
  sheet('Backup', `<div id="bstat" aria-live="polite"><p>${password ? 'Making a protected copy…' : 'Getting your backup ready…'}</p></div>`, null);
  let r;
  try { r = await makeBackup(password, (i, all) => { if (all > 20 && i % 10 === 0 && $('#bstat p')) $('#bstat p').textContent = `File ${i} of ${all}…`; }, whole); }
  catch (e) {
    console.error(e);
    if ($('#bstat')) $('#bstat').innerHTML = `<p><b>The backup didn't work, so no file was made.</b></p><p class="sm mut" style="margin-top:6px">${esc(e?.message || e)}. Close Bloom completely, open it and try again.</p>`;
    return;
  }
  const st = $('#bstat'); if (!st) return;
  st.innerHTML = `<p>Ready: ${U.plural(S.recs.length, 'entry', 'entries')}${files(r)} (${(r.file.size / 1048576).toFixed(1)} MB)${password ? ', protected by your password' : ''}.</p>
    <p class="sm mut" style="margin:8px 0 14px">Choose "Save to Files", then iCloud Drive, so it's safe even if something happens to this phone.${!whole && r.without ? ` Photos and recordings aren't in this one. ${photosSaved() ? `They last went in on ${U.fmt(photosSaved())}, so keep that file too.` : 'They haven\'t been saved yet.'}` : whole && r.without ? ` ${U.plural(r.without, 'photo or recording', 'photos and recordings')} couldn't go in, because the full size isn't on this phone.` : ''}</p><button type="button" class="btn wide" id="bsave">Save backup file</button>${whole ? r.n > FEW ? '<button type="button" class="lnk" id="bswap">Leave out photos and recordings</button>' : '' : r.without ? '<button type="button" class="lnk" id="bswap">Add photos and recordings</button>' : ''}
    ${password ? '' : `<details style="margin-top:14px"><summary class="lnk">Protect it with a password</summary><p class="sm mut" style="margin-bottom:12px">Without a password, anyone who gets the file can read it. With one, nobody can open it without the password. That includes you, so write it down.</p>${F.text('bpw', 'Password', '', 'autocapitalize="none" autocorrect="off" spellcheck="false"')}<button type="button" class="btn soft wide" id="bpgo" style="margin-top:12px">Make a protected copy</button></details>`}`;
  $('#bsave').onclick = async () => {
    try {
      if (await shareOrDownload(r.file) === false) return;
      await saveSet(d => { d.lastPhotos = r.n ? U.today() : photosSaved(); d.lastBackup = U.today(); d.backupLock = !!password; }); closeSheet(); rerender(); toast('Backup saved');
    } catch (e) { saveFailed(e); }
  };
  if ($('#bswap')) $('#bswap').onclick = () => backup(password || '', !whole);
  if ($('#bpgo')) $('#bpgo').onclick = () => { const p = $('[name=bpw]', st).value; if (p.trim().length < 6) toast('Use at least 6 characters'); else backup(p, whole); };
}

// ---------- restore ----------
const MARK = ',"blobs":['; // can't appear inside an entry, where every quote has a backslash before it
// Reads a backup a piece at a time. onBlob gets each photo; key opens a protected one.
// Returns the settings and records (or, for a protected file with no key, just how it's locked).
export async function readBackup(file, onBlob = () => {}, key) {
  const dec = new TextDecoder(), STEP = 1 << 20;
  let buf = '', head = null, from = 0, n = 0, sounds = 0;
  const checkHead = h => {
    if (h?.app !== 'bloom' || !(h.locked ? h.data : Array.isArray(h.records) && h.settings && typeof h.settings === 'object')) throw new Error('not a backup');
    if (!h.locked && !h.records.every(r => r && typeof r.id === 'string' && typeof r.type === 'string')) throw new Error('damaged entries');
    return h;
  };
  const photo = async b => {
    if (!b?.id || !/^data:[^,]*;base64,/.test(b.data || '')) throw new Error('damaged photos');
    n++; if (/^audio\//.test(b.mime)) sounds++;
    await onBlob({ id: tidy(b.id, 'id'), mime: /^(image|audio)\/[\w.+-]+$/.test(b.mime) ? b.mime : 'image/jpeg', data: b.data });
  };
  for (let at = 0; at < file.size; at += STEP) {
    buf += dec.decode(await file.slice(at, at + STEP).arrayBuffer(), { stream: at + STEP < file.size });
    if (!head) {
      const i = buf.indexOf(MARK, from);
      if (i < 0) { from = Math.max(0, buf.length - MARK.length); continue; }
      head = checkHead(JSON.parse(buf.slice(0, i) + '}')); buf = buf.slice(i + MARK.length); from = 0;
    }
    for (let z; (z = buf.indexOf('"}', from)) >= 0; from = 0) { await photo(JSON.parse(buf.slice(buf[0] === ',' ? 1 : 0, z + 2))); buf = buf.slice(z + 2); }
    from = Math.max(0, buf.length - 1);
  }
  if (!head) { head = checkHead(JSON.parse(buf)); for (const b of head.blobs || []) await photo(b); }
  else if (!/^\s*\]\s*\}\s*$/.test(buf)) throw new Error('damaged: the end is missing');
  if (head.locked && !key) return { at: head.at, locked: head.locked, data: head.data, n, sounds, without: U.num(head.without) || 0 };
  const all = head.locked ? JSON.parse(new TextDecoder().decode(await decrypt(key, head.data, 'journal'))) : head;
  return { at: head.at, n, sounds, without: U.num(head.without) || 0, records: all.records.filter(r => r.id !== 'settings').map(r => tidy(r)), settings: { ...DEF(), ...tidy(withoutPin(all.settings)), id: 'settings', type: 'settings', v: all.settings.v || 1 } };
}
export async function restore(file) {
  sheet('Restore', '<p role="status">Checking the backup…</p>', null);
  let b;
  try { b = await readBackup(file); }
  catch (e) { console.error(e); closeSheet(); toast(/damaged|JSON|end of/.test(e.message) && /bloom/.test(await file.slice(0, 60).text()) ? 'That backup is damaged, so nothing was changed. Try an older one.' : "That file isn't a Bloom backup. Nothing was changed.", null, null, 6000); return; }
  if (!b.locked) { await confirmRestore(file, b); return; }
  sheet('Protected backup', `<p>This backup from <b>${esc(new Date(b.at).toLocaleString())}</b> needs its password.</p>${F.text('pw', 'Password', '', 'required autocapitalize="none" autocorrect="off" spellcheck="false"')}`, async fd => {
    const key = await keyFrom(fd.get('pw'), { salt: String(b.locked.salt), it: Math.min(5e6, +b.locked.it || 0) });
    let full; try { full = { ...await openHead(b, key), n: b.n, sounds: b.sounds, without: b.without }; } catch { toast("That password doesn't open this backup"); return false; }
    await confirmRestore(file, full, key);
  }, { saveLabel: 'Open' });
}
async function openHead(b, key) {
  const all = JSON.parse(new TextDecoder().decode(await decrypt(key, b.data, 'journal')));
  return { at: b.at, records: all.records };
}
// Puts back only the files that are missing here, and leaves every entry as it is.
async function addMissing(file, key) {
  const have = new Set(await DB.keys('blobs')), want = new Set(fileIds().filter(id => !have.has(id))); let n = 0;
  await readBackup(file, async p => { if (want.delete(p.id)) { await DB.write({ putBlobs: [{ id: p.id, mime: p.mime, buf: key ? await decrypt(key, p.data, p.id) : fromDataUrl(p.data) }] }); n++; if ($('#rstat')) $('#rstat').textContent = `${n} back…`; } }, key);
  S.ui.lost = want.size; closeSheet(); rerender(); toast(n ? `${U.plural(n, 'photo or recording', 'photos and recordings')} back in place${want.size ? `, ${want.size} still missing` : ''}` : "The missing ones aren't in that backup", null, null, 5000);
}
async function confirmRestore(file, b, key) {
  const lost = b.n ? await lostFiles() : 0, stay = b.without > 0 && fileIds().length > 0;
  sheet('Restore backup', `<p>Backup from <b>${esc(new Date(b.at).toLocaleString())}</b> with ${U.plural(b.records.length, 'entry', 'entries')}${files(b)}.${b.without && !b.n ? ` It leaves out ${U.plural(b.without, 'photo or recording', 'photos and recordings')}, which are in your last backup with photos.` : ''}</p>${lost ? `<button type="button" class="btn wide" id="ronly">Only bring back missing photos</button><p class="hint" style="margin-bottom:18px">${lost} ${lost === 1 ? 'is' : 'are'} missing on this phone. Your entries stay as they are.</p>` : ''}${S.recs.length ? `<p class="sm b wr">This replaces the ${U.plural(S.recs.length, 'entry', 'entries')} in Bloom on this phone now.${stay ? ' Photos and recordings on it stay.' : ''}</p>` : ''}<p class="sm mut" id="rstat" role="status"></p>`, async () => {
    // Photos go in first, one at a time, beside what's there. Your journal is only swapped at the very
    // end, in one step, so stopping part-way leaves it exactly as it was.
    const added = [], keep = new Set(), pin = S.set.pin ? { pin: S.set.pin, ...(S.set.face ? { face: S.set.face, ...(S.set.faceBy != null ? { faceBy: S.set.faceBy } : {}) } : {}) } : {};
    try {
      const have = new Set(await DB.keys('blobs'));
      const full = await readBackup(file, async p => {
        const buf = key ? await decrypt(key, p.data, p.id) : fromDataUrl(p.data);
        if (!have.has(p.id)) added.push(p.id);
        keep.add(p.id); await DB.write({ putBlobs: [{ id: p.id, mime: p.mime, buf }] });
        if ($('#rstat') && b.n > 10) $('#rstat').textContent = `File ${keep.size} of ${b.n}…`;
      }, key);
      const day = isNaN(new Date(b.at)) ? '' : U.ymd(new Date(b.at)), { face, faceBy, ...theirs } = full.settings, { lastPhotos, lastBackup } = theirs; // Face ID belongs to a phone, like the passcode
      const set = { ...theirs, ...pin, ...(day ? { lastBackup: day } : {}), lastPhotos: b.n && day ? day : lastPhotos ?? lastBackup ?? '' };
      // Without its photos, a backup can't replace the ones here, so they stay, entries and all.
      const has = new Set(full.records.map(r => r.id)), mine = b.without ? [...L('photo'), ...L('voice')].filter(r => have.has(r.id) && !has.has(r.id)) : [];
      await DB.write({ clear: 'records', put: [...full.records, ...mine, set], delBlobs: b.without ? [] : [...have].filter(id => !keep.has(id)) });
    } catch (e) {
      console.error(e);
      await DB.write({ delBlobs: added }).catch(() => { });
      if ($('#rstat')) $('#rstat').textContent = '';
      toast(`Restore didn't work${e?.name === 'QuotaExceededError' ? ' because this phone is out of storage space' : ''}. Nothing was changed.`, null, null, 7000); return false;
    }
    clearDraft(); location.hash = ''; location.reload();
  }, { saveLabel: lost ? 'Replace everything' : 'Restore', init: f => { const x = $('#ronly', f); if (x) x.onclick = () => { x.disabled = true; addMissing(file, key).catch(e => { x.disabled = false; saveFailed(e); }); }; } });
}

// ---------- values from files ----------
// Files can be edited by hand or damaged, so numbers must be numbers and ids plain before they're kept.
const NUM = new Set('seen base target dir per conc dose doseMg interval volMl usedMl pain weight sys dia hr fat sleep remainMl totalMl stock perDose refillAt used slot count perInj lvl n w h at dur mins labEvery hz hzLo hzHi res'.split(' '));
const IDS = new Set('id k medId vialId type pose units metric state'.split(' ')), DATES = new Set('date sent check spot by next reached exp from startDate lastBackup lastPhotos awayOk healthSync lowSeen'.split(' '));
export function tidy(v, key, up) {
  if (Array.isArray(v)) return v.map(x => tidy(x, key === 'days' ? 'n' : key === 'sup' ? 'id' : key === 'ticks' ? 'date' : '', key));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k.replace(/[<>"'&]/g, ''), tidy(x, /^(vals|meas)$/.test(key) || (key === 'scales' && !up) ? 'n' : k, key || up)]));
  if (key === 'where') return [];
  if (v == null || typeof v === 'boolean') return v;
  if (NUM.has(key) || (up === 'labs' && /^(lo|hi)$/.test(key))) return U.num(v);
  if (IDS.has(key)) return String(v).replace(/[^\w:.-]/g, '');
  if (DATES.has(key)) return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '';
  if (key === 'time') return /^\d{2}:\d{2}/.test(v) ? v.slice(0, 5) : '';
  if (key === 'thumb') return /^data:image\/[\w.+-]+;base64,[\w+/=]*$/.test(v) ? v : '';
  return v;
}
