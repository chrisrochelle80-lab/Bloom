// node tests/run.mjs [filter]      one group, by name
// node tests/run.mjs --part 1/3    a third of the tests, so parts can run side by side
// Needs Playwright. All data here is made up.
import { chromium, serve, version, results, check, eq, open, setup, ev, go, hide, saved, ROOT } from './lib.mjs';
import { sample } from './sample.mjs';
import { execSync } from 'node:child_process';
import { readFileSync, mkdtempSync, cpSync, writeFileSync, appendFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const at = process.argv.indexOf('--part'), [part, parts] = at > 0 ? process.argv[at + 1].split('/').map(Number) : [1, 1];
const only = process.argv[2]?.startsWith('-') ? '' : process.argv[2], b = await chromium.launch(), s = await serve(ROOT), tests = {};
const T = (n, f) => { if (!only || n.includes(only)) tests[n] = f; };
const day = n => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const breakNext = (p, times, name) => p.evaluate(([times, name]) => {
  const o = window._tx ||= IDBDatabase.prototype.transaction; let n = 0;
  IDBDatabase.prototype.transaction = function (...a) { if (n++ < times) throw new DOMException('Connection to Indexed Database server lost', name); return o.apply(this, a); };
}, [times, name || 'UnknownError']);

T('storage: a dropped connection is retried and nothing is lost', async () => {
  const p = await setup(await open(b, s.url));
  await breakNext(p, 2);
  await ev(p, async ({ co, U }) => { await co.put({ type: 'first', id: 'a', date: U.today(), title: 'A' }); await co.put({ type: 'first', id: 'b', date: U.today(), title: 'B' }); });
  await p.reload(); await p.waitForSelector('.hero');
  eq('both entries survive a restart', await ev(p, ({ co }) => ['a', 'b'].filter(co.find).length), 2);
});
T('storage: a failed save says so and keeps the form', async () => {
  const p = await setup(await open(b, s.url));
  await p.click('[data-a=checkin]'); await p.fill('[name=note]', 'keep me');
  await breakNext(p, 99); await p.click('dialog[open] [type=submit]');
  await p.waitForFunction(() => /Not saved/.test(document.querySelector('#toast.show')?.textContent), null, { timeout: 5000 });
  check('message can be seen on top of the form', await p.evaluate(() => { const r = document.querySelector('#toast').getBoundingClientRect(); return !!document.elementFromPoint(r.x + 20, r.y + r.height / 2)?.closest('#toast'); }));
  eq('text still there', await p.inputValue('[name=note]'), 'keep me');
  eq('screen does not pretend it saved', await ev(p, ({ co }) => co.L('checkin').length), 0);
  await breakNext(p, 0); await p.click('dialog[open] [type=submit]'); await saved(p);
  eq('second try saves once', await ev(p, async ({ DB }) => (await DB.all('records')).filter(r => r.type === 'checkin').length), 1);
});
T('storage: unreadable at start never shows setup', async () => {
  const c = await b.newContext({ serviceWorkers: 'block' }), p = await c.newPage();
  await p.addInitScript(() => { IDBDatabase.prototype.transaction = () => { throw new DOMException('x', 'UnknownError'); }; });
  await p.goto(s.url); await p.waitForSelector('text=couldn\'t open your journal');
  eq('no setup form', await p.locator('#setupf').count(), 0);
});
T('double taps log once', async () => {
  const p = await setup(await open(b, s.url));
  await ev(p, async ({ co }) => co.saveSet(d => { d.meds.push({ id: 'z', kind: 'pill', name: 'Pill Z', slots: ['Daily'], perDose: 2, stock: 1, active: true, sched: [{ from: '2020-01-01', n: 1, days: null, off: false }] }); }));
  await go(p, 'today'); await ev(p, ({ co }) => co.rerender());
  await p.click('[data-a=inj]'); await p.evaluate(() => { const x = document.querySelector('dialog [type=submit]'); x.click(); x.click(); x.click(); }); await saved(p);
  eq('one injection', await ev(p, ({ co }) => co.L('injection').length), 1);
  await p.evaluate(() => { const q = () => document.querySelector('[data-med=z]').click(); q(); q(); q(); }); await p.waitForTimeout(300);
  eq('on, off, on = one pill', await ev(p, ({ S }) => S.recs.filter(r => r.type === 'pill' && r.medId === 'z').length), 1);
  await p.click('[data-med=z]'); await p.waitForTimeout(150);
  eq('unticking restores the real count', await ev(p, ({ co }) => co.med('z').stock), 1);
});
T('backup and restore', async () => {
  const p = await setup(await open(b, s.url, { acceptDownloads: true }));
  await ev(p, async ({ co, U }) => {
    const pin = { salt: 'x', hash: 'h', len: 4 };
    await co.commit({ put: [{ type: 'photo', id: 'ph', date: U.today(), pose: 'front', thumb: '' }, ...Array.from({ length: 20 }, (_, i) => ({ id: 'old' + i, type: 'first', title: 'old', date: '2026-01-01' }))], putBlobs: [{ id: 'ph', mime: 'image/jpeg', buf: new Uint8Array([1, 2, 3, 250]).buffer }], set: d => { d.pin = pin; } });
    navigator.canShare = () => false;
  });
  await go(p, 'settings'); await p.click('[data-a=backup]'); await p.waitForSelector('#bsave');
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#bsave')]), f = await dl.path(), txt = readFileSync(f, 'utf8'), bk = JSON.parse(txt);
  eq('backup has the photo', bk.blobs.map(x => x.data), ['data:image/jpeg;base64,AQID+g==']);
  eq('backup leaves the passcode out', bk.settings.pin, undefined);
  await saved(p); eq('backup date recorded', await ev(p, ({ S, U }) => S.set.lastBackup === U.today()), true);
  // failure part-way
  const put = (name, t) => p.setInputFiles('#restore', { name, mimeType: 'application/json', buffer: Buffer.from(t) });
  await breakNext(p, 99, 'QuotaExceededError'); await put('b.json', JSON.stringify({ app: 'bloom', v: 1, at: new Date(), settings: { id: 'settings', setup: true }, records: [{ id: 'new', type: 'first', title: 'n', date: '2026-01-01' }], blobs: [] }));
  const n0 = await ev(p, ({ S }) => S.recs.length);
  await p.click('dialog[open] [type=submit]'); await p.waitForFunction(() => /Nothing was changed/.test(document.querySelector('#toast.show')?.textContent));
  await breakNext(p, 0); await p.click('[data-x]');
  eq('failed restore changes nothing', await ev(p, async ({ DB }) => (await DB.all('records')).length), n0 + 1);
  for (const [n, t] of [['cut short', txt.slice(0, -40)], ['bad photo', txt.replace('data:image', 'dat:image')], ['no settings', JSON.stringify({ app: 'bloom', records: [] })]]) {
    await put('x.json', t); await p.waitForTimeout(150); eq(`${n} file is refused`, await p.locator('dialog[open]').count(), 0);
  }
  // full round trip into a new phone, straight from the setup screen
  const q = await open(b, s.url); await q.setInputFiles('#restore', { name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(txt) });
  await Promise.all([q.waitForEvent('load'), q.click('dialog[open] [type=submit]')]); await q.waitForSelector('.hero .big');
  eq('everything comes back', await ev(q, async ({ S, DB }) => [S.recs.length, [...new Uint8Array((await DB.get('blobs', 'ph')).buf)], S.set.pin ?? null]), [n0, [1, 2, 3, 250], null]);
});
T('passcode covers an open entry', async () => {
  const p = await setup(await open(b, s.url, { clock: '2026-12-21T20:00:00' }));
  await go(p, 'settings'); await p.click('[data-a=pin]'); await p.fill('[name=a]', '4321'); await p.fill('[name=b]', '4321'); await p.click('dialog[open] [type=submit]'); await saved(p);
  await go(p, 'today'); await p.click('[data-a=checkin]'); await p.fill('[name=note]', 'private');
  const top = () => p.evaluate(() => document.elementFromPoint(195, 300).closest('dialog')?.id);
  await hide(p, true); eq('covered as soon as it is hidden', await top(), 'lock');
  await hide(p, false); eq('back within 30 s, no passcode', await top(), 'sheet');
  await hide(p, true); await p.clock.setSystemTime(new Date('2026-12-21T21:00:00')); await hide(p, false);
  eq('locked on top of the form', await top(), 'lock');
  await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); await p.waitForTimeout(100); eq('Escape does not open it', await top(), 'lock');
  await ev(p, ({ co }) => { co.sheet('Later', 'x', null); }); eq('nothing opens above it', await top(), 'lock');
  const type = async c => { for (const k of c) await p.click(`[data-k="${k}"]`); await p.waitForTimeout(250); };
  for (let i = 0; i < 5; i++) await type('1111');
  check('waits after 5 wrong tries', /Wait/.test(await p.textContent('#lock')), await p.textContent('#lock'));
  await p.reload(); await p.waitForSelector('#lock[open]'); check('restart does not skip the wait', /Wait/.test(await p.textContent('#lock')), '');
  await p.clock.setSystemTime(new Date('2026-12-21T21:05:00')); await p.clock.runFor(1500); await type('4321');
  eq('right passcode opens', await p.locator('#lock[open]').count(), 0);
});
T('older passcode still works and is upgraded', async () => {
  const p = await setup(await open(b, s.url));
  await ev(p, async ({ co }) => { const h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('x:1234')))].map(v => v.toString(16).padStart(2, '0')).join(''); await co.saveSet(d => { d.pin = { salt: 'x', hash: h, len: 4 }; }); });
  await p.reload(); await p.waitForSelector('#lock[open]'); for (const k of '1234') await p.click(`[data-k="${k}"]`);
  await p.waitForSelector('#lock:not([open])', { state: 'attached' }); await p.waitForFunction(async () => (await import('./app/core.js')).S.set.pin.it > 0);
  await p.reload(); await p.waitForSelector('#lock[open]'); for (const k of '1234') await p.click(`[data-k="${k}"]`); await p.waitForTimeout(400);
  eq('unlocks after the upgrade', await p.locator('#lock[open]').count(), 0);
});
T('a new day refreshes the screen', async () => {
  const p = await setup(await open(b, s.url, { clock: '2026-12-21T20:00:00' }), { start: '2026-12-20' });
  await ev(p, async ({ co }) => { await co.put({ type: 'checkin', date: '2026-12-21', scales: { mood: 4 } }); co.rerender(); });
  const txt = () => p.textContent('#view'); check('day 2, checked in', /Day 2/.test(await txt()), '');
  await p.clock.setSystemTime(new Date('2026-12-22T09:00:00')); await hide(p, false); await p.clock.runFor(300);
  check('day 3 after midnight', /Day 3/.test(await txt()), (await txt()).slice(0, 80));
  await p.click('[data-a=checkin]'); await p.fill('[name=note]', 'typing'); await p.clock.setSystemTime(new Date('2026-12-23T00:01:00')); await p.clock.runFor(31000);
  eq('never disturbs an open form', await p.inputValue('[name=note]'), 'typing');
  await p.click('[data-x]'); await p.clock.runFor(200); await p.waitForTimeout(100).catch(() => {}); check('refreshes once closed', /Day 4/.test(await txt()), (await txt()).slice(0, 80));
});
T('switching units converts history', async () => {
  const p = await setup(await open(b, s.url));
  await ev(p, ({ co, U }) => co.commit({ put: [{ type: 'checkin', id: 'c', date: U.today(), scales: {}, weight: 180 }, { type: 'health', id: 'h-1', date: U.today(), weight: 181, hr: 60 }, { type: 'weekly', id: 'w', date: U.today(), meas: { weight: 180, waist: 34 }, areas: {} }] }));
  await go(p, 'settings'); await p.selectOption('[name=units]', 'metric'); await p.click('#setf .btn'); await p.waitForTimeout(200);
  eq('pounds and inches become kg and cm', await ev(p, ({ co }) => [co.find('c').weight, co.find('h-1').weight, co.find('w').meas, co.find('h-1').hr]), [81.65, 82.1, { weight: 81.65, waist: 86.36 }, 60]);
  await p.selectOption('[name=units]', 'imperial'); await p.click('#setf .btn'); await p.waitForTimeout(200);
  eq('and back', await ev(p, ({ co, U }) => [U.r1(co.find('c').weight), U.r1(co.find('w').meas.waist)]), [180, 34]);
});
T('doctor summary', async () => {
  const p = await setup(await open(b, s.url), { start: day(-60) });
  await ev(p, ({ co }, [a, z]) => co.commit({ put: [{ type: 'lab', date: a, vals: { k: 4.4 } }, { type: 'lab', date: z, vals: { k: 4.9 } }, { type: 'checkin', date: a, scales: { mood: 2 }, weight: 180 }, { type: 'checkin', date: z, scales: { mood: 4 }, weight: 176 }] }), [day(-62), day(-10)]);
  await go(p, 'summary'); const t = (await p.textContent('.sum')).replace(/\s+/g, ' ');
  check('baseline lab next to the latest', /Potassium.*4\.4 on .*before starting → 4\.9/.test(t), t); check('weight from baseline', /180 \(.*\) → 176/.test(t), t); check('mood before starting', /Mood4 \(before starting 2\)/.test(t), t);
  await p.selectOption('[data-sum]', '30'); check('last 30 days still shows the previous lab', /4\.4 on .* → 4\.9/.test(await p.textContent('.sum')), '');
  await go(p, 'settings'); await p.fill('[name=start]', day(3)); await p.click('#setf .btn'); await p.waitForTimeout(150); await go(p, 'summary'); const f = (await p.textContent('.sum')).replace(/\s+/g, ' ');
  check('start date in the future reads properly', /in 3 days/.test(f) && /before starting/.test(f) && !/-|NaN|null|undefined/.test(f.slice(0, 160)), f.slice(0, 200));
  eq('first dose moved with the start date', await ev(p, ({ co }) => co.regimens('inj').map(r => r.date)), [day(3)]);
});
T('pills taken', async () => {
  const p = await setup(await open(b, s.url), { start: day(-60) });
  eq('percentages', await ev(p, async ({ co, U, S }) => {
    const t = U.today(), d = n => U.add(t, n), P = (id, n) => ({ type: 'pill', date: d(n), medId: id, slot: 0 });
    const mk = (id, sched, o = {}) => ({ id, kind: 'pill', name: id, slots: ['Daily'], perDose: 1, stock: null, active: true, sched, ...o });
    await co.commit({
      put: [P('new', 0), ...[-9, -8, -7, -6, -5].map(n => P('half', n)), ...[-4, -3, -2, -1].map(n => P('changed', n)), P('changed', -4.5 | 0)],
      set: s => s.meds.push(mk('new', [{ from: t, n: 1, days: null, off: false }]), mk('half', [{ from: d(-10), n: 1, days: null, off: false }]),
        mk('changed', [{ from: d(-8), n: 0, days: null, off: false }, { from: d(-4), n: 1, days: null, off: false }]), mk('none', [{ from: t, n: 1, days: null, off: false }]))
    });
    return ['new', 'half', 'changed', 'none'].map(i => co.adherence(co.med(i), d(-29), t)?.pct ?? null);
  }), [100, 50, 100, null]);
  // through the form: added today, then changed, keeps one tidy history entry
  await go(p, 'meds'); await p.click('.top [data-a=med]'); await p.fill('dialog [name=name]', 'Weekly one'); await p.selectOption('[name=freq]', '7'); await p.click('dialog .chip:has-text("Mon")'); await p.click('dialog .chip:has-text("Thu")'); await p.click('dialog [type=submit]'); await saved(p);
  eq('new pill counts from today', await ev(p, ({ S, U }) => { const m = S.set.meds.at(-1); return [m.sched.length, m.sched[0].from === U.today(), m.sched[0].days]; }), [1, true, [1, 4]]);
});
T('vial strength decides the draw', async () => {
  const p = await setup(await open(b, s.url));
  await go(p, 'meds'); await p.click('[data-a=addvial]'); await p.fill('[name=conc]', '20'); check('warns on a different strength', /0\.125 mL[\s\S]*Check the label/.test(await p.textContent('#vwarn')), await p.textContent('#vwarn'));
  await p.click('dialog [type=submit]'); await saved(p);
  await go(p, 'today'); check('Today shows this vial\'s draw', /0\.125 mL/.test(await p.textContent('#view')), '');
  await p.click('[data-a=inj]'); eq('form', await p.inputValue('#fvol'), '0.125 mL'); check('shows the working', /2\.5 mg ÷ 20 mg\/mL = 0\.125 mL/.test(await p.textContent('#fcalc')), await p.textContent('#fcalc'));
  await p.fill('[name=date]', day(2)); await p.click('dialog [type=submit]'); await p.waitForTimeout(150); eq('future date is refused', await p.locator('dialog[open]').count(), 1);
  await p.fill('[name=date]', day(0)); await p.click('dialog [type=submit]'); await saved(p);
  eq('vial goes down', await ev(p, ({ co }) => [co.L('vial')[0].remainMl, co.dosesLeft(co.med('inj'))]), [4.875, 39]);
  await go(p, 'journal'); await p.click('.ent:has-text("Test med")'); await p.click('[data-del]'); await saved(p); eq('deleting gives it back', await ev(p, ({ co }) => co.L('vial')[0].remainMl), 5);
  await p.click('#toast button'); await p.waitForTimeout(150); eq('undo takes it again', await ev(p, ({ co }) => [co.L('vial')[0].remainMl, co.L('injection').length]), [4.875, 1]);
});
T('dose changes apply from their date', async () => {
  const p = await setup(await open(b, s.url), { start: day(-20) });
  await go(p, 'meds'); await p.click('[data-a=med][data-id=inj]'); await p.fill('[name=dose]', '3'); await p.fill('[name=eff]', day(5)); await p.click('dialog [type=submit]'); await saved(p);
  eq('today unchanged, later new', await ev(p, ({ co, U }) => [co.doseOn(co.med('inj')).dose, co.doseOn(co.med('inj'), U.add(U.today(), 5)).dose]), [2.5, 3]);
  check('change is announced', /Changes to 3 mg/.test(await p.textContent('#view')), ''); await go(p, 'journal'); await p.click('.ent:has-text("3 mg")'); eq('history entry opens', await p.inputValue('dialog [name=dose]'), '3');
});
T('calendar file', async () => {
  const p = await setup(await open(b, s.url), { start: day(0) });
  const t = await ev(p, async ({ co }) => { await co.saveSet(d => { d.remind.pills = true; d.meds.push({ id: 'w', kind: 'pill', name: 'Vitamin, D; "x" with a really long name that goes on well past seventy-five bytes é', slots: ['Daily'], days: [1, 4], perDose: 1, active: true }); }); return (await import('./app/pages.js')).ics(); });
  check('weekly pill repeats on its days', /RRULE:FREQ=WEEKLY;BYDAY=MO,TH/.test(t), ''); check('injection repeats weekly', /RRULE:FREQ=DAILY;INTERVAL=7/.test(t), ''); check('commas are escaped', /Vitamin\\, D\\;/.test(t), '');
  check('no line over 75 bytes', t.split('\r\n').every(l => Buffer.byteLength(l) <= 75), ''); eq('events balance', [t.match(/BEGIN:VEVENT/g).length, t.match(/END:VEVENT/g).length].join(), [t.match(/END:VALARM/g).length, t.match(/BEGIN:VALARM/g).length].join());
});
T('every button works and every form saves', async () => {
  const p = await setup(await open(b, s.url)); await ev(p, sample); await p.evaluate(() => { window.print = () => {}; }); p.setDefaultTimeout(3000);
  const skip = /^(erase|hrun|icsfile|reload|backup|print|pinoff)$/, bad = []; let n = 0;
  for (const route of ['today', 'journal', 'photos', 'compare', 'trends', 'more', 'meds', 'labs', 'appts', 'milestones', 'summary', 'health', 'reminders', 'settings']) {
    await go(p, route);
    const keys = await p.evaluate(() => { const seen = new Set(); return [...document.querySelectorAll('#view [data-a]')].map((e, i) => { const r = e.dataset.a === 'edit' ? 'edit:' + (e.querySelector('.tag')?.outerHTML || e.closest('section,details')?.textContent.slice(0, 8)) : e.dataset.a + (e.dataset.f || e.dataset.med || (e.dataset.a === 'med' ? e.dataset.id : '') || ''); if (seen.has(r)) return null; seen.add(r); return [i, r, e.dataset.a]; }).filter(Boolean); });
    for (const [i, k, a] of keys) {
      if (skip.test(a)) continue;
      p.errs.length = 0; n++;
      await p.evaluate(i => document.querySelectorAll('#view [data-a]')[i]?.click(), i); await p.waitForTimeout(40);
      if (p.errs.length) bad.push(`${route} ${k}: ${p.errs[0].slice(0, 90)}`);
      if (/Something went wrong/.test(await p.textContent('#view'))) bad.push(`${route} ${k}: broke the page`);
      const f = await p.evaluate(() => { const d = document.querySelector('#sheet'); if (!d.open) return null; const s = d.querySelector('[type=submit]'); if (s) s.click(); return !!s; });
      if (f !== null) { await p.waitForTimeout(60); if (p.errs.length) bad.push(`${route} ${k} save: ${p.errs[0].slice(0, 90)}`); await p.evaluate(() => document.querySelector('#sheet').open && document.querySelector('#sheet').close()); }
      await p.evaluate(h => { if (location.hash !== '#' + h) location.hash = h; }, route); await p.waitForTimeout(20);
    }
  }
  check(`${n} buttons tried`, n > 60, n); eq('no errors', bad, []);
});
T('nothing leaves the site', async () => {
  const c = await b.newContext({ serviceWorkers: 'block' }), p = await c.newPage(), out = new Set(); p.on('request', r => { const h = new URL(r.url()); if (/^http/.test(h.protocol) && h.hostname !== 'localhost') out.add(h.host); });
  await p.goto(s.url); await p.waitForSelector('#setupf'); await p.waitForTimeout(300); eq('outside requests', [...out], []);
});
T('updates are all or nothing', async () => {
  const mk = tag => { const d = mkdtempSync(path.join(tmpdir(), 'bloom-')); for (const f of ['app', 'icons', 'tools', 'index.html', 'manifest.webmanifest']) cpSync(ROOT + f, `${d}/${f}`, { recursive: true }); appendFileSync(`${d}/app/util.js`, `\nexport const TAG='${tag}';`); appendFileSync(`${d}/app/core.js`, `\nimport { TAG } from './util.js'; window.TAG = TAG;`); execSync('node tools/stamp.mjs', { cwd: d }); return d; };
  const w = await serve(mk('one')), p = await setup(await open(b, w.url, { serviceWorkers: 'allow' })), tag = () => p.evaluate(() => window.TAG);
  await p.waitForFunction(() => navigator.serviceWorker.controller); await p.reload(); await p.waitForSelector('.hero');
  const two = mk('two'); w.root = two; w.fail = /core\.js/; await p.reload(); await p.waitForTimeout(700); await p.reload(); await p.waitForSelector('.hero'); eq('cut-off download: old version keeps working', await tag(), 'one');
  w.fail = null; writeFileSync(`${two}/app/charts.js`, '// half published'); await p.reload(); await p.waitForTimeout(700); await p.reload(); await p.waitForSelector('.hero'); eq('half-published site: old version keeps working', await tag(), 'one');
  cpSync(ROOT + 'app/charts.js', `${two}/app/charts.js`); await p.reload(); await p.waitForSelector('[data-a=update]', { timeout: 5000 }); eq('not swapped under you', await tag(), 'one');
  await Promise.all([p.waitForEvent('load'), p.click('[data-a=update]')]); await p.waitForSelector('.hero'); eq('tap Update: new version', await tag(), 'two');
  w.fail = /./; await p.reload(); await p.waitForSelector('.hero .big'); eq('works offline', await tag(), 'two'); w.close();
});
T('moving up from the previous version', async () => {
  const w = await serve(version('44e1985')), c = await b.newContext({ serviceWorkers: 'allow' }), p = await c.newPage(); await p.route(/googleapis|gstatic/, r => r.abort());
  await p.goto(w.url); await setup(p, { start: day(-30) });
  await p.evaluate(async ([d0, d1, d2]) => {
    const co = await import('./js/core.js'), pg = await import('./js/pages.js'), { DB } = await import('./js/db.js');
    co.S.set.name = 'Sam'; co.S.set.pin = { salt: 'x', hash: await pg.hashPin('1234', 'x'), len: 4 }; co.S.set.meds.push({ id: Date.now().toString(36) + 'abcde', kind: 'pill', name: 'Added today', slots: ['Daily'], days: [1, 4], perDose: 1, stock: 9, refillAt: 7, active: true });
    await co.put({ type: 'vial', id: 'v1', medId: 'inj', date: d0, totalMl: 5, remainMl: 4.25, lot: '', exp: '', done: false }); await co.put({ type: 'injection', id: 'i1', date: d1, time: '19:00', medId: 'inj', doseMg: 2.5, volMl: .25, vialId: 'v1', site: 'L thigh', reactions: [], sup: [] });
    for (const d of [d1, d2]) await co.put({ type: 'pill', date: d, medId: 'cialis', slot: 0 });
    await co.put({ type: 'lab', id: 'lab-1', date: d0, vals: { k: 4.4 } }); await co.put({ type: 'checkin', id: 'c1', date: d2, scales: { mood: 4 }, weight: 180.5, note: 'hello' }); await DB.put('blobs', { id: 'ph', mime: 'image/jpeg', buf: new Uint8Array([9, 8]).buffer }); await co.put({ type: 'photo', id: 'ph', date: d2, pose: 'front', thumb: '' }); await co.saveSet();
  }, [day(-32), day(-6), day(-5)]);
  const dump = () => p.evaluate(() => new Promise(r => { const o = indexedDB.open('bloom'); o.onsuccess = () => { const t = o.result.transaction(['records', 'blobs']), a = t.objectStore('records').getAll(), z = t.objectStore('blobs').getAll(); t.oncomplete = () => { r([a.result, z.result.map(x => [x.id, ...new Uint8Array(x.buf)])]); o.result.close(); }; }; }));
  const [was, wb] = await dump(); await p.waitForFunction(() => navigator.serviceWorker.controller); await p.waitForTimeout(500);
  w.root = ROOT; await p.reload(); await p.waitForTimeout(1200); // old version opens, new one arrives
  await p.goto('about:blank'); await p.goto(w.url); // closed and opened again
  await p.waitForSelector('#lock[open]', { timeout: 5000 }); for (const k of '1234') await p.click(`[data-k="${k}"]`); await p.waitForSelector('#lock:not([open])', { state: 'attached' }); await p.waitForTimeout(400);
  const [now, nb] = await dump(), by = l => Object.fromEntries(l.map(r => [r.id, r])), N = by(now);
  eq('no entries lost', was.filter(r => !N[r.id]).map(r => r.id), []); eq('photos intact', nb, wb);
  eq('entries unchanged apart from what the update adds', was.filter(r => r.type !== 'settings').filter(r => JSON.stringify({ ...r, conc: 0 }) !== JSON.stringify({ ...N[r.id], conc: 0 })).map(r => r.id), []);
  const S0 = by(was).settings, S1 = N.settings; eq('settings kept', ['name', 'startDate', 'units', 'scales', 'labs', 'supplies', 'remind'].filter(k => JSON.stringify(S0[k]) !== JSON.stringify(S1[k])), []);
  eq('medicines kept', S1.meds.map(({ sched, ...m }) => m), S0.meds); eq('vial knows its strength', N.v1.conc, 10); eq('pills count from first use', S1.meds.filter(m => m.kind === 'pill').map(m => m.sched[0].from), [day(0), day(-6), day(0)]);
check('Today opens', /Day 31/.test(await p.textContent('#view')), '');
  await p.goto('about:blank'); await p.goto(w.url); await p.waitForSelector('#lock[open]'); await p.waitForTimeout(400); eq('old copy removed', await p.evaluate(async () => (await caches.keys()).filter(k => /^bloom-v/.test(k))), []); w.close();
});
T('an interrupted move from the previous version still starts', async () => {
  const w = await serve(version('44e1985')), c = await b.newContext({ serviceWorkers: 'allow' }), p = await c.newPage(); await p.route(/googleapis|gstatic/, r => r.abort());
  await p.goto(w.url); await setup(p); await p.waitForFunction(() => navigator.serviceWorker.controller); await p.waitForTimeout(400);
  w.root = ROOT; w.fail = /core\.js|sw\.js/; await p.reload(); await p.waitForTimeout(700); w.fail = null; await p.reload(); await p.waitForSelector('.hero .big', { timeout: 5000 }); check('starts', true); w.close();
});

const t0 = Date.now(), names = Object.keys(tests).filter((_, i) => i % parts === part - 1);
for (let i = 0; i < names.length; i += 5) await Promise.all(names.slice(i, i + 5).map(async n => { try { await Promise.race([tests[n](), new Promise((_, r) => setTimeout(() => r(new Error('took over 25 s')), 25000))]); } catch (e) { check(`${n}: ran`, false, e.message.split('\n').slice(0, 3).join(' ')); } }));
const bad = results.filter(r => !r[0]);
for (const [ok, n, got] of results) if (!ok || process.argv.includes('-v')) console.log(ok ? 'ok  ' : 'FAIL', n, ok ? '' : `\n       ${got}`);
console.log(`${results.length - bad.length} of ${results.length} checks passed in ${names.length} tests, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
await b.close(); process.exit(bad.length ? 1 : 0);
