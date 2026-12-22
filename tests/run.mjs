// node tests/run.mjs [filter]      one group, by name
// node tests/run.mjs --part 1/3    a third of the tests, so parts can run side by side
// Needs Playwright. All data here is made up.
import { chromium, serve, version, results, check, eq, open, setup, ev, go, hide, saved, ROOT } from './lib.mjs';
import { sample, goals, extras } from './sample.mjs';
import { execSync } from 'node:child_process';
import { readFileSync, mkdtempSync, cpSync, writeFileSync, appendFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const at = process.argv.indexOf('--part'), [part, parts] = at > 0 ? process.argv[at + 1].split('/').map(Number) : [1, 1];
const only = process.argv[2]?.startsWith('-') ? '' : process.argv[2], b = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] }), s = await serve(ROOT), tests = {};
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
  await breakNext(p, 0); await p.waitForTimeout(100); await p.click('[data-x]');
  eq('failed restore changes nothing', await ev(p, async ({ DB }) => (await DB.all('records')).length), n0 + 1);
  for (const [n, t] of [['cut short', txt.slice(0, -40)], ['bad photo', txt.replace('data:image', 'dat:image')], ['no settings', JSON.stringify({ app: 'bloom', records: [] })]]) {
    await put('x.json', t); await p.waitForTimeout(150); eq(`${n} file is refused`, await p.locator('dialog[open]').count(), 0);
  }
  // full round trip into a new phone, straight from the setup screen
  const q = await open(b, s.url); await q.setInputFiles('#restore', { name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(txt) });
  await Promise.all([q.waitForEvent('load'), q.click('dialog[open] [type=submit]')]); await q.waitForSelector('.hero h1');
  eq('everything comes back', await ev(q, async ({ S, DB }) => [S.recs.length, [...new Uint8Array((await DB.get('blobs', 'ph')).buf)], S.set.pin ?? null, S.set.lastBackup]), [n0, [1, 2, 3, 250], null, day(0)]);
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
  await go(p, 'journal'); await p.click('.ent:has-text("Shot")'); await p.click('[data-del]'); await saved(p); eq('deleting gives it back', await ev(p, ({ co }) => co.L('vial')[0].remainMl), 5);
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
  const skip = /^(erase|hrun|icsfile|reload|backup|pdf|pinoff)$/, bad = [], routes = ['today', 'journal', 'photos', 'compare', 'trends', 'more', 'meds', 'labs', 'appts', 'signs', 'goals', 'milestones', 'recap', 'voice', 'hair', 'regrow', 'sizes', 'summary', 'health', 'reminders', 'settings']; let n = 0;
  // Three copies of the app share the pages between them, so it's done sooner.
  await Promise.all([0, 1, 2].map(async k => { const p = await setup(await open(b, s.url)); await ev(p, sample); await ev(p, goals); await ev(p, extras); p.setDefaultTimeout(3000); for (const route of routes.filter((_, i) => i % 3 === k)) {
    await go(p, route);
    const keys = await p.evaluate(() => { const seen = new Set(); return [...document.querySelectorAll('#view [data-a]')].map((e, i) => { const r = e.dataset.a === 'edit' ? 'edit:' + (e.querySelector('.ic')?.outerHTML || e.closest('section,details')?.textContent.slice(0, 8)) : e.dataset.a + (e.dataset.f || e.dataset.med || (e.dataset.a === 'med' ? e.dataset.id : '') || ''); if (seen.has(r)) return null; seen.add(r); return [i, r, e.dataset.a]; }).filter(Boolean); });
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
  } }));
  check(`${n} buttons tried`, n > 160, n); eq('no errors', bad, []);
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
  w.fail = /./; await p.reload(); await p.waitForSelector('.hero h1'); eq('works offline', await tag(), 'two'); w.close();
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
  w.root = ROOT; w.fail = /core\.js|sw\.js/; await p.reload(); await p.waitForTimeout(700); w.fail = null; await p.reload(); await p.waitForSelector('.hero h1', { timeout: 5000 }); check('starts', true); w.close();
});
T('protected backup', async () => {
  const p = await setup(await open(b, s.url)); await ev(p, ({ co, U }) => co.commit({ put: [{ type: 'photo', id: 'ph', date: U.today(), pose: 'front', thumb: '' }, { type: 'first', id: 'f', date: U.today(), title: 'SECRET words' }], putBlobs: [{ id: 'ph', mime: 'image/jpeg', buf: new Uint8Array([9, 8, 7]).buffer }] }));
  const txt = await p.evaluate(async () => (await (await import('./app/backup.js')).makeBackup('correct horse')).file.text());
  check('nothing readable in the file', !/SECRET|Test med|front/.test(txt) && !txt.includes(Buffer.from([9, 8, 7]).toString('base64')), txt.slice(0, 300));
  const q = await open(b, s.url); await q.setInputFiles('#restore', { name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(txt) });
  await q.waitForSelector('[name=pw]'); await q.fill('[name=pw]', 'wrong'); await q.click('dialog[open] [type=submit]'); await q.waitForFunction(() => /doesn't open/.test(document.querySelector('#toast.show')?.textContent)); eq('wrong password changes nothing', await q.locator('#setupf').count(), 1);
  await q.fill('[name=pw]', 'correct horse'); await q.click('dialog[open] [type=submit]'); await q.waitForSelector('dialog[open] :text("Restore backup")');
  await Promise.all([q.waitForEvent('load'), q.click('dialog[open] [type=submit]')]); await q.waitForSelector('.hero h1');
  eq('right password brings it all back', await ev(q, async ({ co, DB }) => [co.find('f').title, [...new Uint8Array((await DB.get('blobs', 'ph')).buf)]]), ['SECRET words', [9, 8, 7]]);
});
T('big and older backups', async () => {
  const p = await setup(await open(b, s.url));
  eq('photos that cross the reading blocks', await p.evaluate(async () => {
    const { readBackup } = await import('./app/backup.js'), mk = (n, c) => c.repeat(n), note = 'tricky ,"blobs":[ "} text é 日本';
    const ph = [['a', 1048576 - 300], ['b', 40], ['c', 3e6], ['d', 1048570], ['e', 0]].map(([id, n]) => ({ id, mime: 'image/jpeg', data: 'data:image/jpeg;base64,' + mk(n - n % 4, 'A') }));
    const f = new File([JSON.stringify({ app: 'bloom', v: 2, at: 'x', settings: { id: 'settings' }, records: [{ id: 'n', type: 'first', title: note }], blobs: ph })], 'x'), got = [], r = await readBackup(f, b => { got.push(b.id + (b.data.length - 23)); });
    return [got.join() === ph.map(x => x.id + (x.data.length - 23)).join(), r.records[0].title === note, r.n];
  }), [true, true, 5]);
  await ev(p, ({ co, U }) => co.commit({ put: [{ type: 'photo', id: 'mine', date: U.today(), pose: 'front', thumb: '' }], putBlobs: [{ id: 'mine', mime: 'image/jpeg', buf: new ArrayBuffer(4) }] }));
  const one = { app: 'bloom', v: 1, at: '2026-01-02', settings: { id: 'settings', setup: true, name: 'Old', startDate: '2026-01-01', meds: [] }, records: [{ id: 'a', type: 'photo', date: '2026-01-01', pose: 'front', thumb: '" onerror="window.bad=1' }], blobs: [{ id: 'a', mime: 'image/jpeg', data: 'data:image/jpeg;base64,AQID' }, { id: 'b', mime: 'image/jpeg', data: 'data:image/jpeg;base64,AQID' }] };
  // storage fails after the first photo went in: everything stays as it was
  await go(p, 'settings'); await p.setInputFiles('#restore', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(one)) }); await p.waitForSelector('dialog[open] :text("Restore backup")');
  await p.evaluate(() => { const o = IDBDatabase.prototype.transaction; let n = 0; window._put = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function (v) { if (this.name === 'blobs' && ++n === 2) throw new DOMException('full', 'QuotaExceededError'); return window._put.apply(this, arguments); }; });
  await p.click('dialog[open] [type=submit]'); await p.waitForFunction(() => /out of storage space.*Nothing was changed/.test(document.querySelector('#toast.show')?.textContent), null, { timeout: 8000 });
  eq('a restore that stops half-way leaves no trace', await ev(p, async ({ DB, S }) => [await DB.keys('blobs'), S.recs.some(r => r.id === 'mine')]), [['mine'], true]);
  await p.evaluate(() => { IDBObjectStore.prototype.put = window._put; }); await Promise.all([p.waitForEvent('load'), p.click('dialog[open] [type=submit]')]); await p.waitForSelector('.hero h1'); await go(p, 'photos'); await p.waitForTimeout(100);
  eq('first-version file restores, and code hidden in it is dropped', await ev(p, async ({ DB, S }) => [S.set.name, (await DB.keys('blobs')).sort(), S.recs.length, window.bad ?? null]), ['Old', ['a', 'b'], 1, null]);
});
T('what you type is kept', async () => {
  const p = await setup(await open(b, s.url)); p.setDefaultTimeout(4000); const first = d => p.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('bloom-drafts') || '{}')).length);
  await p.click('[data-a=checkin]'); await p.fill('[name=note]', 'half a thought'); await p.click('[data-k=mood] label:nth-child(4)'); await hide(p, true); eq('kept the moment Bloom is hidden', await first(), 1);
  await p.reload(); await p.waitForSelector('dialog[open] [name=note]'); eq('comes back by itself', [await p.inputValue('[name=note]'), await p.isChecked('[name=s_mood][value="4"]')], ['half a thought', true]);
  await p.click('[data-x]'); eq('cancel lets it go', await first(), 0); await p.click('#toast button'); eq('undo brings it back', await p.inputValue('[name=note]'), 'half a thought');
  await p.click('[data-fresh]'); eq('start over clears it', [await p.inputValue('[name=note]'), await p.locator('[name=s_mood]:checked').count()], ['', 0]);
  await p.fill('[name=note]', 'done'); await p.waitForTimeout(500); await p.click('dialog[open] [type=submit]'); await saved(p); eq('saving clears it', [await first(), await ev(p, ({ co }) => co.L('checkin')[0].note)], [0, 'done']);
  await p.click('.flower'); await p.fill('[name=notes]', 'later'); await p.goto(s.url + 'manifest.webmanifest'); await p.evaluate(() => { const d = JSON.parse(localStorage.getItem('bloom-drafts')); for (const k in d) d[k].at -= 36e5; localStorage.setItem('bloom-drafts', JSON.stringify(d)); });
  await p.goto(s.url); await p.waitForSelector('.hero'); eq('not pushed at you hours later', await p.locator('dialog[open]').count(), 0); await p.click('[data-a=draft]'); eq('an older one waits on Today', await p.inputValue('[name=notes]'), 'later');
  await p.click('[data-x]'); await p.waitForTimeout(100); await p.click('.flower'); await p.click('[data-x]'); eq('nothing typed, nothing kept', await first(), 0);
});
T('shot warnings', async () => {
  const p = await setup(await open(b, s.url), { start: day(-10) }), warn = async () => (await p.isHidden('#fwarn')) ? '' : p.textContent('#fwarn');
  await p.click('.flower'); eq('quiet when all is usual', await warn(), ''); await p.fill('[name=dose]', '25'); check('ten times the dose', /set to 2\.5 mg, and this says 25 mg/.test(await warn()), await warn()); await p.fill('[name=dose]', '2.5'); eq('quiet again', await warn(), '');
  await p.fill('[name=date]', day(-3)); await p.click('dialog [type=submit]'); await saved(p); await p.click('.flower'); check('too soon', /already logged a shot 3 days before/.test(await warn()), await warn()); await p.fill('[name=date]', day(-3)); check('same day', /on this day/.test(await warn()), await warn());
  await p.click('[data-x]'); await go(p, 'journal'); await p.click('.ent:has-text("Shot")'); eq('no warning when only editing', await warn(), '');
});
T('pills for a past day', async () => {
  const p = await setup(await open(b, s.url), { start: day(-10) });
  await ev(p, ({ co, U }) => co.saveSet(d => { d.meds.push({ id: 'z', kind: 'pill', name: 'Pill Z', slots: ['Daily'], perDose: 1, stock: 10, active: true, sched: [{ from: U.add(U.today(), -5), n: 1, days: null, off: false }] }); })); await go(p, 'more'); await go(p, 'today');
  await p.click('[data-a=pillday]'); await p.click('[data-p=z]'); await p.waitForSelector('[data-p=z][aria-pressed=true]'); await p.fill('[name=date]', day(-2)); await p.waitForSelector('[data-p=z][aria-pressed=false]'); await p.click('[data-p=z]'); await p.waitForSelector('[data-p=z][aria-pressed=true]'); await p.fill('[name=date]', day(-9)); check('none were due before it started', /No pills were due/.test(await p.textContent('#pd')), '');
  await p.click('[data-x]'); eq('logged on their own days', await ev(p, ({ co }) => [co.L('pill').map(r => r.date), co.med('z').stock]), [[day(-1), day(-2)], 8]); eq('the nudge goes away', await p.locator('[data-a=pillday]').count(), 0);
});
T('first shot on another day', async () => {
  const p = await setup(await open(b, s.url), { start: day(-2) }); await p.click('.flower'); await p.click('dialog [type=submit]'); await saved(p);
  await p.click('[data-a=startfix]'); await p.click('dialog [type=submit]'); await saved(p); eq('Day 1 and the first dose move together', [await p.textContent('.hero h1'), await ev(p, ({ co, S }) => [S.set.startDate, co.regimens('inj')[0].date])], ['Day 1', [day(0), day(0)]]);
});
T('lab timing', async () => {
  const p = await setup(await open(b, s.url), { start: day(-20) }); await ev(p, ({ co }, [a, z]) => co.commit({ put: [a, z].map(d => ({ type: 'injection', date: d, medId: 'inj', doseMg: 2.5, volMl: .25, site: 'L thigh', reactions: [] })) }), [day(-14), day(-7)]);
  await go(p, 'labs'); await p.click('[data-a=labadd]'); await p.fill('[name=date]', day(-7)); check('counts from the shot before', /7 days after a 2\.5 mg shot.*day of another/i.test(await p.textContent('#lwhen')), await p.textContent('#lwhen')); eq('suggests trough', await p.inputValue('[name=timing]'), 'trough');
  await p.fill('[name=date]', day(-6)); eq('suggests peak', await p.inputValue('[name=timing]'), 'peak'); await p.fill('[name=date]', day(-25)); check('baseline', /baseline/.test(await p.textContent('#lwhen')) && await p.inputValue('[name=timing]') === '', '');
  await p.fill('[name=date]', day(-6)); await p.fill('[name=l_k]', '4.5'); await p.click('dialog [type=submit]'); await saved(p); check('shown with the result', /1 day after a 2\.5 mg shot, peak/i.test(await p.textContent('#view')), '');
});
T('imported files are cleaned', async () => {
  const p = await setup(await open(b, s.url)), bad = '"><img src=x onerror=window.bad=1>';
  await go(p, 'more'); await p.setInputFiles('#importfile', { name: 'i.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'bloom-import', labs: [{ k: 'zz' + bad, l: 'Test ' + bad, u: bad, lo: bad }], meds: [{ kind: 'pill', name: 'M ' + bad, strength: bad, slots: [bad] }], records: [{ type: 'lab', id: 'x' + bad, date: '2026-01-02', vals: { k: bad, ['q' + bad]: 4 } }, { type: 'injection', date: '2026-01-03', doseMg: bad, site: bad, reactions: [bad] }, { type: 'checkin', date: '2026-01-04', scales: { mood: bad }, weight: '180', win: bad }, null, 7, { type: 'settings', id: 'settings' }] })) });
  await p.click('dialog [type=submit]'); await saved(p); for (const r of ['today', 'journal', 'trends', 'labs', 'meds', 'summary']) { await go(p, r); await p.waitForTimeout(60); } await go(p, 'journal'); for (const t of ['injection', 'checkin', 'lab']) { await p.click(`[data-f=${t}]`); await p.click('#jlist .ent'); await p.click('[data-x]'); }
  eq('no code runs and numbers are numbers', await ev(p, ({ co }) => [window.bad ?? null, co.L('checkin')[0].weight, co.L('injection')[0].doseMg]), [null, 180, null]); eq('no page errors', p.errs.filter(e => !/ERR_|404/.test(e)), []);
  const q = await open(b, s.url); await q.click('#addpill'); await q.fill('[name=pn0]', 'Pill A'); await q.fill('[name=ps0]', '5 mg'); await q.click('#addpill'); await q.selectOption('[name=pf1]', '2'); await q.fill('[name=pn1]', 'Pill B'); await q.click('#addpill'); await setup(q);
  eq('setup adds the pills you name', await ev(q, ({ S }) => S.set.meds.slice(1).map(m => [m.name, m.strength, m.slots.length])), [['Pill A', '5 mg', 1], ['Pill B', '', 2]]);
});
T('journal search', async () => {
  const p = await setup(await open(b, s.url)); await ev(p, sample); await go(p, 'journal'); const n = async q => { await p.fill('#jq', q); await p.waitForTimeout(200); return p.locator('#jlist .ent').count(); };
  const all = await n(''), slept = await n('slept badly'); check('finds words in notes', slept > 2 && slept < 10, slept); check('all words must match', await n('slept bruise') === 0 && /Nothing matches/.test(await p.textContent('#jlist')), ''); check('finds sites, symptoms and labs', await n('left thigh') > 1 && await n('headache') > 1 && await n('potassium') === 2, '');
  await p.fill('#jq', 'headache'); await p.waitForTimeout(200); await p.click('#jlist .ent'); await p.click('dialog [type=submit]'); await saved(p); eq('stays put after an edit', await p.inputValue('#jq'), 'headache'); await go(p, 'today'); await go(p, 'journal'); eq('starts fresh next time', [await p.inputValue('#jq'), await p.locator('#jlist .ent').count() >= all], ['', true]);
});
T('pattern between shots', async () => {
  const run = async f => { const p = await setup(await open(b, s.url), { start: day(-70) }); await ev(p, async ({ co, U }, src) => { const f = eval(src), t = U.today(), out = []; for (let d = 70; d >= 1; d--) { if (d % 7 === 0) out.push({ type: 'injection', date: U.add(t, -d), medId: 'inj', doseMg: 2.5, site: 'L thigh' }); out.push({ type: 'checkin', date: U.add(t, -d), scales: { mood: f(7 - (d % 7 || 7), d) } }); } await co.commit({ put: out }); }, f.toString()); await go(p, 'trends'); return p.textContent('#view'); };
  const [a, z] = await Promise.all([run((k, d) => (k === 2 ? 5 : k === 6 ? 2 : 3) + (d % 5 === 0 ? -1 : 0)), run((k, d) => 1 + (d * 7919 % 13) % 5)]);
  check('a real one is described', /Your mood is usually highest 2 days after a shot \(4\.\d\) and lowest 6 days after a shot/.test(a), a.match(/Between shots.{0,160}/)?.[0]); check('noise is called noise', /No clear pattern so far/.test(z), z.match(/Between shots.{0,160}/)?.[0]);
});
T('PDF summary', async () => {
  const p = await setup(await open(b, s.url)); await ev(p, sample); await ev(p, ({ co }) => co.put({ type: 'question', date: '2026-01-01', text: 'Łódź and 日本?', done: false })); await go(p, 'summary');
  const pdf = Buffer.from(await p.evaluate(async () => { const f = (await import('./app/summary.js')).summaryPdf(); return btoa([...new Uint8Array(await f.arrayBuffer())].map(c => String.fromCharCode(c)).join('')); }), 'base64').toString('latin1');
  const at = +pdf.match(/startxref\n(\d+)/)[1], rows = pdf.slice(at).split('\n').slice(3).filter(l => / n $/.test(l)); eq('every part is where the index says', rows.map((l, i) => pdf.startsWith(`${i + 1} 0 obj`, +l.slice(0, 10))).filter(x => !x).length, 0); check('has pages', +pdf.match(/\/Count (\d+)/)[1] >= 2, '');
  const text = [...pdf.matchAll(/<([0-9a-f]+)> Tj/g)].map(m => Buffer.from(m[1], 'hex').toString('latin1')); check('real text, with labs and medicines', ['Summary for Sam', 'Injection A', '142', 'before starting', 'Page 1 of 3'].every(t => text.includes(t)), text.slice(0, 40)); eq('other alphabets become a picture', (pdf.match(/\/DCTDecode/g) || []).length, 1);
});
T('camera with a guide', async () => {
  const p = await setup(await open(b, s.url)); await ev(p, sample); await go(p, 'photos'); await p.click('[data-a=shoot]'); await p.click('[data-slot=front]'); await p.waitForFunction(() => document.querySelector('#cam video')?.videoWidth > 0);
  check('last photo on top', /^blob:/.test(await p.getAttribute('#cam .ghost', 'src')), ''); await p.click('[data-c=go]'); await p.click('[data-c=again]'); await p.click('[data-c=go]'); await p.click('[data-c=use]'); await p.waitForSelector('#cam', { state: 'detached' }); await p.waitForFunction(() => /url/.test(document.querySelector('[data-slot=front]').style.background));
  await p.click('dialog[open] [type=submit]'); await saved(p); const [w, h, live] = await ev(p, async ({ co, DB }) => { const r = co.L('photo').find(x => x.pose === 'front'); return [r.w, r.h, !!(await DB.get('blobs', r.id)).buf.byteLength]; }); check('saved upright, 3 by 4', live && Math.abs(w / h - .75) < .01, [w, h]);
  await p.click('[data-a=shoot]'); await p.click('[data-slot=left]'); await p.waitForSelector('#cam'); await p.setInputFiles('#cam input[type=file]', { name: 'x.png', mimeType: 'image/png', buffer: readFileSync(ROOT + 'icons/icon-192.png') }); await p.waitForSelector('#cam', { state: 'detached' }); await p.waitForTimeout(200); await p.click('[data-x]'); await p.click('#toast button'); check('cancelled photos can be undone', /url/.test(await p.getAttribute('[data-slot=left]', 'style')), '');
  await p.evaluate(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('x', 'NotAllowedError')); }); await p.click('[data-slot=back]'); await p.waitForSelector('#cam .msg:not([hidden])'); check('says what to do when blocked', /iPhone Settings/.test(await p.textContent('#cam .msg')), ''); await p.click('[data-c=x]'); eq('closes', await p.locator('#cam').count(), 0);
});
T('nothing can be sent out', async () => {
  const p = await open(b, s.url, { bypassCSP: false, acceptDownloads: true }); await p.addInitScript(() => { window.viol = []; document.addEventListener('securitypolicyviolation', e => window.viol.push(e.violatedDirective + ' ' + e.blockedURI)); }); await p.reload(); await p.waitForSelector('#setupf'); await setup(p);
  await p.evaluate(`(async () => { const co = await import('./app/core.js'), U = await import('./app/util.js'); await (${sample.toString()})({ co, U }); })()`);
  for (const r of ['today', 'journal', 'photos', 'compare', 'trends', 'more', 'meds', 'labs', 'signs', 'voice', 'hair', 'regrow', 'sizes', 'recap', 'summary', 'reminders', 'settings', 'health']) { await go(p, r); await p.waitForTimeout(40); } await go(p, 'photos'); await p.click('[data-a=photo]'); await p.waitForTimeout(100); await p.click('[data-x]'); await p.click('[data-a=shoot]'); await p.click('[data-slot=front]'); await p.waitForTimeout(500); await p.click('[data-c=go]'); await p.click('[data-c=use]'); await p.waitForTimeout(200); await p.click('[data-x]');
  await p.evaluate(() => { navigator.canShare = () => false; }); await go(p, 'summary'); await Promise.all([p.waitForEvent('download'), p.click('[data-a=pdf]')]); await go(p, 'settings'); await p.click('[data-a=backup]'); await p.waitForSelector('#bsave'); await Promise.all([p.waitForEvent('download'), p.click('#bsave')]);
  eq('the app itself never trips the rules', [await p.evaluate(() => window.viol), p.errs], [[], []]);
  eq('requests, pictures and forms to anywhere else are refused', await p.evaluate(async () => { const f = await fetch('http://127.0.0.1:9/x').then(() => 'sent', () => 'blocked'), i = await new Promise(r => { const x = new Image(); x.onload = () => r('sent'); x.onerror = () => r('blocked'); x.src = 'http://127.0.0.1:9/x.png'; }); await new Promise(r => setTimeout(r, 50)); return [f, i, window.viol.length]; }), ['blocked', 'blocked', 2]);
});
T('keeps your place', async () => {
  const p = await setup(await open(b, s.url)); await ev(p, sample); await go(p, 'more'); await go(p, 'today'); const on = () => p.evaluate(() => { const e = document.activeElement; return e.dataset.med || e.dataset.a || e.id || e.tagName; });
  eq('a new screen starts at its heading', await on(), 'H1'); await p.click('[data-med=p2]'); await p.waitForSelector('[data-med=p2][aria-pressed=true]'); eq('ticking a pill stays on it', await on(), 'p2'); await p.click('[data-a=checkin]'); await p.click('dialog [type=submit]'); await saved(p); await p.waitForTimeout(50); eq('closing a form goes back to what opened it', await on(), 'checkin');
  eq('one tab is marked as current', await p.evaluate(() => [...document.querySelectorAll('[aria-current=page]')].map(e => e.dataset.tab)), ['today']); eq('no outline after a tap', await p.evaluate(() => getComputedStyle(document.activeElement).outlineStyle), 'none'); await p.keyboard.press('Tab'); eq('outline for keyboards', await p.evaluate(() => getComputedStyle(document.activeElement).outlineStyle), 'solid');
});
for (const [w, px] of [[320, 24], [390, 24], [320, 16]]) T(`large text and small screens, ${w} wide at ${px}`, async () => {
  const bad = []; const p = await setup(await open(b, s.url, { viewport: { width: w, height: 700 } })); await ev(p, sample); await ev(p, goals); await ev(p, extras); await p.evaluate(x => { document.documentElement.style.fontSize = x + 'px'; }, px);
    const wide = async n => { const o = await p.evaluate(() => { const v = document.querySelector('#sheet').open ? document.querySelector('#sheet .shb') : document.documentElement; return v.scrollWidth - v.clientWidth; }); if (o > 0) bad.push([n, w, px, o]); };
    for (const r of ['today', 'journal', 'photos', 'compare', 'trends', 'more', 'meds', 'labs', 'appts', 'signs', 'goals', 'milestones', 'recap', 'voice', 'hair', 'regrow', 'sizes', 'summary', 'reminders', 'settings', 'health']) { await go(p, r); await wide(r); } await go(p, 'today'); for (const q of ['inj', 'checkin', 'weekly', 'shoot', 'lab', 'appt', 'question', 'first', 'letter', 'voice', 'hair', 'size']) { await p.click('[data-a=add]'); await p.click(`[data-q=${q}]`); await wide(q); await p.click('[data-x]'); } await go(p, 'regrow'); for (const a of ['lightset', 'lightadd', 'hairshoot']) { await p.click(`[data-a=${a}]`); await wide(a); await p.click('[data-x]'); } await go(p, 'goals'); for (const k of ['num', 'habit', 'once']) { await p.click('[data-a=goalnew]'); await p.click(`[data-g=${k}]`); await wide('goal ' + k); await p.click('[data-x]'); } for (const g of ['gn', 'gh', 'gd']) { await p.click(`[data-a=goal][data-id=${g}]`); await wide(g); await p.click('[data-x]'); } 
  eq('nothing runs off the side', bad, []);
});
T('mood with one tap', async () => {
  const p = await setup(await open(b, s.url)), dot = v => p.locator(`[data-a=mood][data-v="${v}"]`), all = () => ev(p, async ({ co, DB }) => [co.L('checkin').map(r => r.scales), (await DB.all('records')).filter(r => r.type === 'checkin').length]);
  await dot(4).click(); await p.waitForSelector('[data-v="4"][aria-pressed=true]'); eq('saved at once', await all(), [[{ mood: 4 }], 1]); check('says it in words and counts it', /MoodGood/.test(await p.textContent('.q5')) && /1 of 2 done/.test(await p.textContent('#view')), await p.textContent('.q5'));
  eq('stays on the same circle', await p.evaluate(() => document.activeElement.dataset.v), '4');
  await dot(4).click(); await p.waitForTimeout(80); eq('a double tap does not undo it', await all(), [[{ mood: 4 }], 1]);
  await dot(2).click(); await p.waitForSelector('[data-v="2"][aria-pressed=true]'); eq('changing it keeps one entry', await all(), [[{ mood: 2 }], 1]);
  await p.waitForTimeout(750); await dot(2).click(); await p.waitForSelector('[data-v="2"][aria-pressed=false]'); eq('tapping it again later clears it, and leaves no empty entry', await all(), [[], 0]);
  // the longer check-in adds to the same entry
  await dot(5).click(); await p.waitForSelector('[data-v="5"][aria-pressed=true]'); await p.click('[data-a=checkin]'); eq('the form starts from the tap', await p.isChecked('[name=s_mood][value="5"]'), true);
  await p.fill('[name=note]', 'words'); await p.click('dialog [type=submit]'); await saved(p); eq('one entry with both', await ev(p, ({ co }) => co.L('checkin').map(r => [r.scales, r.note])), [[{ mood: 5 }, 'words']]);
  await p.waitForTimeout(750); await dot(5).click(); await p.waitForSelector('[data-v="5"][aria-pressed=false]'); eq('clearing the mood keeps the rest', await ev(p, ({ co }) => co.L('checkin').map(r => [r.scales, r.note])), [[{}, 'words']]);
  await breakNext(p, 99); await dot(3).click(); await p.waitForFunction(() => /Not saved/.test(document.querySelector('#toast.show')?.textContent), null, { timeout: 6000 }); eq('a failed save does not look saved', await p.locator('[data-a=mood][aria-pressed=true]').count(), 0);
});
T('mood next to a half-typed check-in', async () => {
  const p = await setup(await open(b, s.url)), n = () => p.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('bloom-drafts') || '{}')).length);
  await p.click('[data-a=checkin]'); await p.fill('[name=note]', 'half'); await p.goto(s.url + 'manifest.webmanifest'); await p.evaluate(() => { const d = JSON.parse(localStorage.getItem('bloom-drafts')); for (const k in d) d[k].at -= 36e5; localStorage.setItem('bloom-drafts', JSON.stringify(d)); });
  await p.goto(s.url); await p.waitForSelector('[data-a=draft]'); await p.click('[data-a=mood][data-v="4"]'); await p.waitForSelector('[data-v="4"][aria-pressed=true]'); await p.click('[data-a=draft]');
  eq('both are there', [await p.inputValue('[name=note]'), await p.isChecked('[name=s_mood][value="4"]')], ['half', true]); await p.click('dialog [type=submit]'); await saved(p); await p.waitForSelector('[data-a=draft]', { state: 'detached', timeout: 2000 }).catch(() => {}); eq('saved together, nothing left over', [await ev(p, ({ co }) => co.L('checkin').map(r => [r.scales.mood, r.note])), await n(), await p.locator('[data-a=draft]').count()], [[[4, 'half']], 0, 0]);
  // yesterday's draft never lands on today's entry
  await ev(p, ({ co, U }) => { co.keepDraft({ type: 'checkin', title: 'x', at: Date.now() - 36e5, vals: [['date', U.add(U.today(), -1)], ['symx', ''], ['note', 'late'], ['win', '']] }); co.rerender(); }); await p.click('[data-a=draft]'); await p.click('dialog [type=submit]'); await saved(p);
  eq('each day keeps its own', await ev(p, ({ co }) => co.L('checkin').map(r => [r.date, r.scales.mood ?? null, r.note])), [[day(0), 4, 'half'], [day(-1), null, 'late']]);
});
T('monthly recap', async () => {
  const p = await setup(await open(b, s.url, { clock: '2026-12-21T12:00:00' }), { start: '2026-12-10' }); await p.click('text=More'); await go(p, 'milestones'); await p.click('[data-a=recap]'); await p.waitForFunction(() => /Monthly recap/.test(document.querySelector('h1')?.textContent)); check('says when the first one comes', /arrives on January 10, 2027/.test(await p.textContent('#view')), await p.textContent('#view'));
  await ev(p, sample); await ev(p, async ({ co }) => { await co.commit({ put: co.regimens('inj').map((r, i) => i ? r : { ...r, date: '2026-10-21' }), set: d => { d.startDate = '2026-10-21'; } }); }); await go(p, 'today'); check('Today points to it on the day', /Month 2, then and now/.test(await p.textContent('#view')), '');
  await p.click('[data-a=recap]'); await p.waitForSelector('.pair'); const t = await p.textContent('#view');
  check('covers its own month', /Month 2Oct|Month 2/.test(t) && /Nov 21 to Dec 20, 2026/.test(t), t.slice(0, 200)); check('first photo next to the latest', /Then, Oct 22.*Now, Dec 19/.test(t), t.slice(0, 300)); check('mood, body and labs', /Mood\d\.\d to \d\.\d/.test(t) && /Waist34 to 3\d/.test(t) && /Estradiol24 to 142/.test(t), t);
  check('changes, moments and routine', /Breast \/ chest growthNone to Slight/.test(t) && /First time ordering with my name/.test(t) && /ShotsEvery one on schedule4/.test(t), t); check('only this month\'s moments', !/Nov 1[0-9]/.test(await p.locator('section:has-text("Good moments")').textContent()), '');
  eq('charts are drawn', await p.evaluate(() => [...document.querySelectorAll('.sp')].every(e => e.querySelector('path'))), true); await p.click('.pair'); await p.waitForSelector('.cmp .lab'); eq('a pair opens the slider on those two', await p.evaluate(() => [...document.querySelectorAll('.cmp .lab')].map(e => e.textContent)), ['Oct 22', 'Dec 19']);
  await go(p, 'recap'); await p.click('[data-a=rk][data-f="1"]'); check('earlier months stay available', /Your first month/.test(await p.textContent('h1')) && /Oct 21 to Nov 20/.test(await p.textContent('#view')), '');
  await p.clock.setSystemTime(new Date('2026-12-29T09:00:00')); await go(p, 'today'); check('leaves Today after a week', !/then and now/.test(await p.textContent('#view')), '');
  const q = await setup(await open(b, s.url), { start: day(-40) }); await go(q, 'recap'); check('an empty month is fine', /Nothing was logged this month/.test(await q.textContent('#view')), await q.textContent('#view')); eq('no errors', [p.errs, q.errs], [[], []]);
});
T('letter to yourself', async () => {
  const p = await setup(await open(b, s.url, { clock: '2026-12-21T12:00:00' }), { start: '2026-12-25' }), at = async d => { await p.clock.setSystemTime(new Date(d + 'T12:00:00')); await go(p, 'more'); await go(p, 'today'); };
  await p.click('[data-a=letternew]'); check('says when it comes back', /3 months, 6 months and 1 year, starting March 25, 2027/.test(await p.textContent('dialog')), await p.textContent('dialog')); await p.fill('[name=text]', '   '); await p.click('dialog [type=submit]'); await p.waitForTimeout(50); eq('an empty one is not saved', await p.locator('dialog[open]').count(), 1);
  await p.fill('[name=text]', 'Dear me,\n\n<b>be kind</b>'); await p.click('dialog [type=submit]'); await saved(p); check('leaves the list once written', !/A letter to yourself/.test(await p.textContent('#view')), '');
  await go(p, 'journal'); check('sealed in the journal', /Sealed until Mar 25, 2027/.test(await p.textContent('#jlist')) && !/be kind/.test(await p.textContent('#jlist')), ''); await p.fill('#jq', 'kind'); await p.clock.runFor(300); check('search does not give it away', /Nothing matches/.test(await p.textContent('#jlist')), '');
  await go(p, 'milestones'); await p.click('[data-a=letter]'); check('still yours to open or change', await p.locator('#ledit').count() && await p.locator('#lopen').count(), ''); await p.click('#lopen'); await p.waitForSelector('.letter'); eq('peeking keeps it sealed', await ev(p, ({ co }) => co.L('letter')[0].seen || 0), 0); await p.click('[data-x]'); await p.click('[data-a=letter]'); await p.click('#ledit'); await p.fill('[name=text]', 'Dear me,\n\n<b>be kind</b> always'); await p.click('dialog [type=submit]'); await saved(p);
  await at('2027-03-24'); eq('not a day early', await p.locator('[data-a=letter]').count(), 0); await at('2027-03-26'); await p.click('[data-a=letter]'); eq('arrives at three months, exactly as written', await p.evaluate(() => [document.querySelector('.letter').textContent, document.querySelector('.letter b')]), ['Dear me,\n\n<b>be kind</b> always', null]); check('says when you wrote it', /December 21, 2026, 4 days before you started/.test(await p.textContent('dialog')), ''); await p.click('#lrecap'); await p.waitForFunction(() => /Month 3/.test(document.querySelector('h1').textContent));
  check('linked from that month', /Your letter to yourself/.test(await p.textContent('#view')), ''); await at('2027-03-27'); eq('opened once', await p.locator('[data-a=letter]').count(), 0); await at('2027-06-25'); eq('back at six months', await p.locator('[data-a=letter]').count(), 1); await at('2027-12-25'); await p.click('[data-a=letter]'); await p.waitForTimeout(60); await p.click('[data-x]'); await at('2028-12-26'); eq('three times in all', await p.locator('[data-a=letter]').count(), 0);
  eq('a later letter gets later dates', await ev(p, ({ co }) => co.arrivals({ date: '2027-03-20' }).map(a => a.n)), [6, 12, 24]);
  // survives a backup, and what's typed survives a restart
  await go(p, 'milestones'); await p.click('[data-a=letternew]'); await p.fill('[name=text]', 'next'); await hide(p, true); await p.reload(); await p.waitForSelector('dialog[open] [name=text]'); eq('typed words come back', await p.inputValue('[name=text]'), 'next'); eq('no errors', p.errs, []);
});
T('backup after a shot', async () => {
  const p = await setup(await open(b, s.url, { acceptDownloads: true }), { start: day(-10) }); await ev(p, ({ co }) => { navigator.canShare = () => false; co.rerender(); }); eq('quiet before a shot', await p.locator('#view [data-a=backup]').count(), 0); await ev(p, ({ co, U }) => co.put({ type: 'letter', id: 'l1', date: U.add(U.today(), -20), text: 'Dear me,\n<b>5 > 3</b>', seen: 3 }));
  const shot = async (d = 0) => { await p.click('.flower'); await p.fill('[name=date]', day(d)); await p.click('dialog [type=submit]'); await saved(p); }, save = async () => { await p.waitForSelector('#bsave'); const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#bsave')]); await saved(p); return readFileSync(await dl.path(), 'utf8'); };
  await shot(-7); check('not for an old one', !/Back up/.test(await p.textContent('#toast')), await p.textContent('#toast')); await shot(); check('asks right after', /Shot logged.*Back up/.test(await p.textContent('#toast')), await p.textContent('#toast')); eq('and waits on Today, once', [await p.locator('#view [data-a=backup]').count(), await p.locator('#view >> text=Back up your journal').count()], [1, 1]);
  await p.click('#toast button'); const plain = await save(); check('the shot is in it', JSON.parse(plain).records.filter(r => r.type === 'injection').length === 2, ''); check('ticked off', /BackupSaved today/.test(await p.textContent('#view')), '');
  // a protected backup stays protected, and the password is never kept
  await go(p, 'settings'); await p.click('[data-a=backup]'); await p.waitForSelector('#bsave'); await p.click('dialog summary'); await p.fill('[name=bpw]', 'correct horse'); await p.click('#bpgo'); await p.waitForFunction(() => /protected by your password/.test(document.querySelector('#bstat')?.textContent)); await save();
  await p.click('[data-a=backup]'); await p.fill('[name=pw]', 'abc'); await p.click('dialog [type=submit]'); await p.waitForTimeout(50); eq('asks for a password of a fair length', await p.locator('[name=pw]').count(), 1); await p.fill('[name=pw]', 'correct horse'); await p.click('dialog [type=submit]'); check('protected again', /"v":3/.test((await save()).slice(0, 60)), ''); check('password not stored', !/correct horse/.test(await ev(p, async ({ DB }) => JSON.stringify(await DB.all('records')) + JSON.stringify(localStorage))), '');
  await p.click('[data-a=backup]'); await p.click('#bplain'); check('or a plain one', /"v":2/.test((await save()).slice(0, 60)), '');
  await p.click('[data-a=askbk]'); await p.waitForTimeout(60); await ev(p, ({ co, U }) => co.saveSet(d => { d.lastBackup = U.add(U.today(), -5); })); await go(p, 'today'); eq('can be turned off', await p.locator('#view [data-a=backup]').count(), 0);
  const q = await open(b, s.url); await q.setInputFiles('#restore', { name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(plain) }); await q.waitForSelector('dialog[open] [type=submit]'); await Promise.all([q.waitForEvent('load'), q.click('dialog[open] [type=submit]')]); await q.waitForSelector('.hero h1');
  eq('letters come back from a backup word for word', await ev(q, ({ co }) => co.L('letter').map(l => [l.id, l.text, l.seen])), [['l1', 'Dear me,\n<b>5 > 3</b>', 3]]); await go(q, 'journal'); eq('no errors', [p.errs, q.errs], [[], []]);
});
T('belly measurement', async () => {
  const p = await setup(await open(b, s.url), { start: day(-20) }), list = () => ev(p, ({ S }) => [S.set.measures.map(m => m.l), S.set.v]), older = async ms => { await ev(p, ({ co }, l) => co.saveSet(d => { d.v = 2; d.measures = l; }), ms); await p.reload(); await p.waitForSelector('.hero h1'); };
  const all = ['Bust', 'Underbust', 'Waist', 'Belly', 'Hips', 'Thigh', 'Upper arm', 'Shoulders']; eq('part of a new journal', await list(), [all, 3]);
  await ev(p, ({ co, U }) => co.commit({ put: [{ type: 'weekly', id: 'w', date: U.add(U.today(), -14), meas: { waist: 34 }, areas: {}, note: 'mine' }, { type: 'vial', id: 'v', medId: 'inj', date: U.today(), conc: null }] })); const before = await ev(p, async ({ DB }) => (await DB.all('records')).filter(r => r.id !== 'settings'));
  await older([{ k: 'waist', l: 'Waist' }, { k: 'c1', l: 'Neck' }]); eq('added after the waist, keeping your own list', await list(), [['Waist', 'Belly', 'Neck'], 3]); eq('entries untouched', await ev(p, async ({ DB }) => (await DB.all('records')).filter(r => r.id !== 'settings')), before);
  await ev(p, ({ co }) => co.saveSet(d => { d.measures = d.measures.filter(m => m.k !== 'belly'); })); await p.reload(); await p.waitForSelector('.hero h1'); eq('stays away once removed', (await list())[0], ['Waist', 'Neck']);
  await older([{ k: 'waist', l: 'Waist' }, { k: 'c2', l: 'Around belly button' }]); eq('no second one next to your own', (await list())[0], ['Waist', 'Around belly button']); await older([{ k: 'c1', l: 'Neck' }]); eq('fine without a waist', (await list())[0], ['Neck', 'Belly']);
  // entered, changed later, and followed over time
  await older([{ k: 'waist', l: 'Waist' }, { k: 'hips', l: 'Hips' }]); await go(p, 'journal'); await p.click('[data-id=w]'); check('says where to measure', /Belly \(in\)at your belly button/.test(await p.textContent('dialog')), ''); await p.fill('[name=m_belly]', '38.5'); await p.click('dialog [type=submit]'); await saved(p); eq('added to an earlier entry', await ev(p, ({ co }) => [co.find('w').meas, co.find('w').note]), [{ waist: 34, belly: 38.5 }, 'mine']);
  await ev(p, ({ co, U }) => co.put({ type: 'weekly', date: U.today(), meas: { weight: 180, bust: 38, underbust: 35, waist: 34, belly: 37.5 }, areas: {} })); await go(p, 'today'); await go(p, 'journal'); check('listed in the journal', /Belly 37\.5 in/.test(await p.textContent('#jlist')), await p.textContent('#jlist'));
  await go(p, 'trends'); await p.click('[data-f="m:belly"]'); check('has its own trend', /Your belly is down since you started/.test(await p.textContent('#view')) && /38\.5 in on .*37\.5 in on/.test(await p.textContent('#view')), (await p.textContent('#view')).slice(0, 300)); await go(p, 'summary'); check('in the doctor summary', /Belly.*38\.5.*37\.5/.test(await p.textContent('.sum')), ''); eq('no errors', p.errs, []);
});
T('a goal with a number', async () => {
  const p = await setup(await open(b, s.url, { clock: '2026-12-21T12:00:00' }), { start: '2026-12-25' }), G = () => ev(p, ({ co }) => co.L('goal').map(({ id, at, ...g }) => g)), text = () => p.textContent('#view'), body = (d, m) => ev(p, ({ co }, [d, m]) => co.put({ type: 'weekly', date: d, meas: m, areas: {} }), [d, m]);
  const day = async d => { await p.clock.setSystemTime(new Date(d + 'T12:00:00')); await go(p, 'more'); await go(p, 'today'); }, save = async () => { await p.click('dialog [type=submit]'); await saved(p); };
  check('offered before you start', /A goal or two/.test(await text()), ''); await p.click('a[href="#goals"]'); await p.waitForSelector('.ideas'); await p.click('[data-a=gidea]'); eq('starts from belly', await p.inputValue('[name=metric]'), 'm:belly'); check('says what happens with nothing logged', /your first entry becomes the starting point/.test(await p.textContent('#gnow')) && /Your goal \(in\)/.test(await p.textContent('dialog')), '');
  await p.click('dialog [type=submit]'); await p.waitForTimeout(40); eq('needs a number', (await G()).length, 0); await p.fill('[name=target]', '36'); eq('down is already chosen', await p.isChecked('[name=dir][value="-1"]'), true); await p.fill('[name=note]', 'my <i>why</i>'); await save();
  eq('kept as typed', await G(), [{ type: 'goal', kind: 'num', date: '2026-12-21', title: 'Belly', note: 'my <i>why</i>', metric: 'm:belly', target: 36, by: '', dir: -1, base: null }]); check('waits for a first measurement', /Belly down to 36 in.*Starts with your first measurement/.test(await text()), await text()); check('no longer an idea', await p.locator('.ideas [data-i="0"][data-j="0"]').count() === 0, ''); await go(p, 'today'); check('off the list', !/A goal or two/.test(await text()), '');
  await body('2026-12-24', { belly: 38.5 }); await go(p, 'goals'); check('first one is the start', /38\.5 in now, 2\.5 in to go/.test(await text()), await text()); await day('2027-01-20'); await body('2027-01-20', { belly: 37.25 }); await go(p, 'goals'); check('follows along', /37\.3 in now, 1\.3 in to go|37\.2 in now, 1\.2 in to go/.test(await text()), await text()); check('half way there', /width:(48|52)%/.test(await p.innerHTML('.pb')), await p.innerHTML('.pb'));
  await body('2027-01-20', { belly: 40 }); await go(p, 'today'); check('says nothing on a hard week', !/goal/i.test((await text()).replace('GoalsSee all', '')), ''); await ev(p, ({ co }) => co.commit({ del: [co.L('weekly').find(r => r.meas.belly === 40).id] }));
  // Trends draws it, and starts one
  await go(p, 'trends'); await p.click('[data-f="m:belly"]'); await p.waitForFunction(() => /Your goal/.test(document.querySelector('#main svg')?.textContent)); check('on the chart and in words', /Your goal is 36 in\./.test(await text()), ''); await p.click('text=See your goal'); check('opens from there', /Belly down to 36 in/.test(await p.textContent('dialog h1')), ''); eq('your words, as text', await p.evaluate(() => [document.querySelector('.why').lastChild.textContent, !!document.querySelector('.why i')]), ['my <i>why</i>', false]); await p.click('[data-x]');
  // units
  await go(p, 'settings'); await p.selectOption('[name=units]', 'metric'); await p.click('#setf .btn'); await p.waitForFunction(() => /converted/.test(document.querySelector('#toast').textContent)); await go(p, 'goals'); check('moves to centimetres with the rest', /Belly down to 91\.4 cm.*94\.6 cm now/.test(await text()), await text());
  await go(p, 'settings'); await p.selectOption('[name=units]', 'imperial'); await p.click('#setf .btn'); await p.waitForTimeout(80); eq('and back', (await G())[0].target, 36);
  // getting there
  await day('2027-03-01'); await body('2027-03-01', { belly: 36 }); await day('2027-03-02'); check('Today says so', /You reached a goalBelly down to 36 in/.test(await text()), ''); await p.click('[data-a=goal]'); check('looks back', /You got there.*started at 38\.5 in/.test(await p.textContent('dialog')) && /What you wrote when you set it/.test(await p.textContent('dialog')), await p.textContent('dialog')); await p.click('#gfirst'); eq('becomes a first', await p.inputValue('[name=title]'), 'Belly down to 36 in'); await save();
  check('said once', !/You reached a goal/.test(await text()), ''); eq('dated', (await G())[0].reached, '2027-03-02'); await go(p, 'goals'); check('kept under Reached', /ReachedBelly down to 36 in/.test(await text()), await text()); await p.click('[data-a=goal]'); await p.click('#gnext'); check('next one starts from here', /36 in on Mar 1/.test(await p.textContent('#gnow')), await p.textContent('#gnow'));
  await p.fill('[name=target]', '36'); await p.click('dialog [type=submit]'); await p.waitForTimeout(40); check('has to go somewhere', /where you are now/.test(await p.textContent('#toast')), ''); await p.fill('[name=target]', '37'); await save(); check('up works too', /Belly up to 37 in/.test(await text()), await text());
  // a kind word about pace, and scales stay between 1 and 5
  await body('2027-03-02', { weight: 190 }); await p.click('[data-a=goalnew]'); await p.click('[data-g=num]'); await p.selectOption('[name=metric]', 'weight'); await p.fill('[name=target]', '170'); await p.fill('[name=by]', '2027-04-01'); check('suggests a steadier pace', /about 4\.7 lb a week/.test(await p.textContent('#gtip')), await p.textContent('#gtip')); await p.fill('[name=by]', '2027-12-01'); check('and nothing when it is steady', !/steadier/.test(await p.textContent('#gtip')), '');
  await p.selectOption('[name=metric]', 's:anxiety'); check('explains the scale', /1 is calm, 5 is very anxious/.test(await p.textContent('#gunit')), ''); await p.fill('[name=target]', '9'); await p.click('dialog [type=submit]'); await p.waitForTimeout(40); check('1 to 5 only', /1 to 5/.test(await p.textContent('#toast')), ''); await p.click('[data-x]'); eq('no errors', p.errs, []);
});
T('goals to do', async () => {
  const p = await setup(await open(b, s.url, { clock: '2026-12-21T12:00:00', acceptDownloads: true }), { start: '2026-11-01' }), text = () => p.textContent('#view'), H = () => ev(p, ({ co }) => co.L('goal').find(g => g.kind === 'habit')?.ticks), day = async d => { await p.clock.setSystemTime(new Date(d + 'T12:00:00')); await go(p, 'more'); await go(p, 'today'); };
  await p.click('[data-a=add]'); await p.click('[data-q=goal]'); await p.click('[data-g=habit]'); await p.fill('[name=title]', 'Walk & talk'); await p.selectOption('[name=per]', '2'); await p.click('dialog [type=submit]'); await saved(p); const tap = () => p.click('[data-a=gtick]');
  check('on Today', /GoalsSee allWalk & talk0 of 2 this week/.test(await text()), await text()); const n0 = (await text()).match(/\d of \d done/)[0]; await tap(); await p.waitForSelector('[data-a=gtick][aria-pressed=true]'); eq('one tap', await H(), ['2026-12-21']); eq('apart from the daily count', (await text()).match(/\d of \d done/)[0], n0); await tap(); await p.waitForSelector('[data-a=gtick][aria-pressed=false]'); eq('and back', await H(), []); await tap();
  await day('2026-12-22'); check('next day', /1 of 2 this week/.test(await text()), ''); await tap(); await p.waitForSelector('[data-a=gtick][aria-pressed=true]'); await day('2026-12-23'); eq('done for the week, so it rests', await p.locator('[data-a=gtick]').count(), 0); await day('2026-12-27'); eq('Sunday is still this week', await p.locator('[data-a=gtick]').count(), 0); await day('2026-12-28'); check('fresh on Monday', /0 of 2 this week/.test(await text()), '');
  await go(p, 'goals'); await p.click('[data-a=goal]'); await p.click('[data-d="2026-12-26"]'); await p.waitForSelector('[data-d="2026-12-26"][aria-pressed=true]'); eq('a missed tick can be added', await H(), ['2026-12-21', '2026-12-22', '2026-12-26']); check('adds up', /0 of 2 this week\. 3 times so far/.test(await p.textContent('#gsum')), await p.textContent('#gsum')); eq('not ahead of time', await p.isDisabled('[data-d="2026-12-29"]'), true);
  await p.click('#gpause'); await saved(p); await p.waitForFunction(() => /PausedWalk/.test(document.querySelector('#view').textContent)); await go(p, 'today'); eq('paused is off Today', await p.locator('[data-a=gtick]').count(), 0); await go(p, 'goals'); await p.click('[data-a=goal]'); await p.click('#gpause'); await saved(p); eq('and comes back whole', await H(), ['2026-12-21', '2026-12-22', '2026-12-26']);
  // once
  await p.click('[data-a=goalnew]'); await p.click('[data-g=once]'); await p.fill('[name=title]', 'Buy "the" dress'); await p.fill('[name=by]', '2027-01-20'); await p.click('dialog [type=submit]'); await saved(p); await go(p, 'today'); check('not on Today until it is near', !/dress/.test(await text()), ''); await day('2027-01-08'); check('then it is', /Buy "the" dressPlanned for Jan 20/.test(await text()), await text());
  await p.click('[data-a=gdone]'); await p.waitForSelector('[data-a=gdone][aria-pressed=true]'); await p.click('#toast button'); eq('can be kept as a first', await p.inputValue('[name=title]'), 'Buy "the" dress'); await p.click('dialog [type=submit]'); await saved(p); await go(p, 'goals'); check('listed as done', /Buy "the" dressDone Jan 8/.test(await text()), await text()); await p.click('section:has-text("Reached") [data-a=goal]'); await p.click('#gundo'); await saved(p); check('or put back', /OnceBuy "the" dressPlanned/.test(await text()), await text());
  await go(p, 'recap'); check('in the recap', /Your goals.*Walk & talk.*This month3 times/.test(await text()), (await text()).slice(0, 900)); await go(p, 'summary'); check('not in the doctor summary', !/Walk|dress/.test(await text()), ''); await go(p, 'journal'); check('nor in the journal', !/Walk/.test(await p.textContent('#jlist')), '');
  // half typed, then restarted
  await go(p, 'goals'); await p.click('[data-a=goalnew]'); await p.click('[data-g=habit]'); await p.fill('[name=title]', 'half'); await hide(p, true); await p.reload(); await p.waitForSelector('dialog[open] [name=title]'); eq('typed words come back in the right form', [await p.inputValue('[name=title]'), await p.locator('[name=per]').count()], ['half', 1]); await p.click('[data-x]');
  // a backup brings everything back, and a tampered one can't break the page
  const all = await ev(p, ({ co }) => co.L('goal')); await ev(p, ({ co }) => { navigator.canShare = () => false; co.rerender(); }); await go(p, 'settings'); await p.click('[data-a=backup]'); await p.waitForSelector('#bsave'); const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#bsave')]), txt = readFileSync(await dl.path(), 'utf8');
  const back = async t => { const q = await open(b, s.url, { clock: '2027-01-08T12:00:00' }); await q.setInputFiles('#restore', { name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(t) }); await q.waitForSelector('dialog[open] [type=submit]'); await Promise.all([q.waitForEvent('load'), q.click('dialog[open] [type=submit]')]); await q.waitForSelector('.hero h1'); return q; };
  const q = await back(txt); eq('goals come back from a backup', await ev(q, ({ co }) => co.L('goal')), all);
  const r = await back(txt.replace(/"per":2/, '"per":"<img src=x onerror=alert(1)>"').replace('"2026-12-26"', '"\'><img src=x>"')); await go(r, 'goals'); eq('a tampered one stays harmless', [await r.locator('#view img').count(), r.errs], [0, []]); eq('no errors', [p.errs, q.errs], [[], []]);
});
T('body ratios', async () => {
  const p = await setup(await open(b, s.url, { clock: '2026-12-21T12:00:00' }), { start: '2026-10-01' }), text = () => p.textContent('#view'), save = async () => { await p.click('dialog [type=submit]'); await saved(p); }, body = (id, d, m) => ev(p, ({ co }, [id, d, m]) => co.put({ type: 'weekly', id, date: d, meas: m, areas: {} }), [id, d, m]);
  await body('a', '2026-10-05', { waist: 36, hips: 40, belly: 39 }); await body('b', '2026-11-05', { waist: 35.5 }); await body('c', '2026-12-05', { waist: 35.5, hips: 41, belly: 38.5, shoulders: 46, bust: 38 });
  await go(p, 'trends'); await p.click('[data-f="r:waist-hips"]'); const t = await text(); check('worked out, to two decimals', /Your waist to hip ratio is down since you started/.test(t) && /0\.90 on Oct 5, 0\.87 on Dec 5/.test(t), t.slice(0, 260)); eq('only from days with both', await ev(p, async () => (await import('./app/views.js')).measuresAll().filter(x => x.ratio).map(x => [x.k, x.pts.map(q => Math.round(q[1] * 1000) / 1000)])), [['r:waist-hips', [.9, .866]], ['r:belly-hips', [.975, .939]], ['r:shoulders-hips', [1.122]], ['r:bust-waist', [1.07]]]);
  const ticks = await p.evaluate(() => [...document.querySelectorAll('#main svg text[text-anchor=end]')].map(e => e.textContent).filter(x => /^\d/.test(x))); eq('every step on the axis is its own number', [ticks.length, new Set(ticks).size], [4, 4]);
  await p.click('[data-a=goalfor]'); eq('goal starts from there', [await p.inputValue('[name=metric]'), await p.textContent('#gnow')], ['r:waist-hips', '0.87 on Dec 5.']); await p.fill('[name=target]', '0.84'); check('says what it means on a tape', /With your hips at 41 in, that's a waist of 34\.4 in\./.test(await p.textContent('#gtip')) && /Fuller hips/.test(await p.textContent('#gtip')), await p.textContent('#gtip'));
  await p.fill('[name=target]', '0.7'); check('a big jump gets a kind word', /big change for one goal/.test(await p.textContent('#gtip')), ''); await p.fill('[name=target]', '84'); await p.click('dialog [type=submit]'); await p.waitForTimeout(40); check('84 is not a ratio', /decimal, like 0\.85/.test(await p.textContent('#toast')), await p.textContent('#toast')); await p.fill('[name=target]', '0.87'); await p.click('dialog [type=submit]'); await p.waitForTimeout(40); check('has to move', /where you are now/.test(await p.textContent('#toast')), ''); await p.fill('[name=target]', '0.85'); await save();
  await go(p, 'goals'); check('small steps count', /Waist to hips down to 0\.850\.87 now, 0\.02 to go/.test(await text()), await text()); await go(p, 'trends'); check('on its chart', /Your goal is 0\.85\./.test(await text()), '');
  // hips alone can get there
  await body('d', '2026-12-21', { waist: 35.5, hips: 42 }); await go(p, 'today'); check('fuller hips get there on their own', /You reached a goalWaist to hips down to 0\.85/.test(await text()), await text()); await p.click('[data-a=goal]'); check('told in full', /You started at 0\.87/.test(await p.textContent('dialog')), ''); await p.click('[data-x]');
  await p.click('[data-a=add]'); await p.click('[data-q=goal]'); await p.click('[data-g=num]'); await p.selectOption('[name=metric]', 'r:shoulders-hips'); await p.fill('[name=target]', '1.08'); check('the other way round for shoulders', /With your shoulders at 46 in, that's hips of 42\.6 in/.test(await p.textContent('#gtip')), await p.textContent('#gtip')); await p.selectOption('[name=metric]', 'r:bust-waist'); await p.fill('[name=target]', '1.1'); check('and bust', /With your waist at 35\.5 in, that's a bust of 39\.1 in/.test(await p.textContent('#gtip')) && !/Fuller hips/.test(await p.textContent('#gtip')), await p.textContent('#gtip')); await save(); await go(p, 'goals'); check('up for bust to waist', /Bust to waist up to 1\.10/.test(await text()), await text());
  await go(p, 'recap'); check('in the recap', /Shape.*Waist to hips0\.90 to 0\.8/.test(await text()), (await text()).slice(0, 700)); await go(p, 'settings'); await p.selectOption('[name=units]', 'metric'); await p.click('#setf .btn'); await p.waitForFunction(() => /converted/.test(document.querySelector('#toast').textContent)); await go(p, 'trends'); await p.click('[data-f="r:waist-hips"]'); check('the same in centimetres', /0\.90 on Oct 5, 0\.85 on Dec 21/.test(await text()), (await text()).slice(0, 260)); eq('goal unchanged', await ev(p, ({ co }) => co.L('goal').map(g => g.target).sort()), [.85, 1.1]);
  // a list without hips has nothing to divide by, and nothing logged yet says what's needed
  await ev(p, ({ co }) => co.saveSet(d => { d.measures = d.measures.filter(m => m.k !== 'hips'); })); await go(p, 'today'); await go(p, 'goals'); check('fine when hips are not tracked', /Bust to waist/.test(await text()) && !/Belly to hips/.test(await text()), ''); const q = await setup(await open(b, s.url)); await go(q, 'goals'); await q.click('.ideas [data-a=gidea]:has-text("Waist to hips")'); check('says what it needs', /Log both in one weekly body check/.test(await q.textContent('#gnow')) && /for example 0\.85/.test(await q.textContent('#gunit')), await q.textContent('dialog')); eq('no errors', [p.errs, q.errs], [[], []]);
});
T('when to get help', async () => {
  const p = await setup(await open(b, s.url)), text = () => p.textContent('#view'); check('on Today at the start', /When to get help/.test(await text()), ''); await p.click('a[href="#signs"]'); await p.waitForFunction(() => /Call 911 right away/.test(document.querySelector('#view').textContent));
  const t = await text(); check('the main signs are there', ['Trouble breathing', 'Chest pain', 'Coughing up blood', 'Signs of a stroke', 'in one leg or arm'].every(x => t.includes(x)), t.slice(0, 500)); check('says what you take', /What to tell them.*Test med2\.5 mg every 7 days/.test(t), t.slice(-700)); eq('calls', await p.evaluate(() => [...document.querySelectorAll('#view a[href^=tel]')].map(a => a.getAttribute('href'))), ['tel:911', 'tel:988']);
  await p.waitForTimeout(150); await go(p, 'today'); check('read once, then out of the way', !/When to get help/.test(await text()), ''); await go(p, 'more'); check('always under More', /When to get help/.test(await text()), '');
  await go(p, 'today'); await p.click('[data-a=checkin]'); await p.click('summary:has-text("Anything in your body")'); await p.fill('[name=symx]', 'sore calf'); await p.waitForTimeout(500); await p.click('dialog a[href="#signs"]'); await p.waitForFunction(() => location.hash === '#signs' && !document.querySelector('#sheet').open); await go(p, 'today'); check('a half-typed check-in is still there', /Unfinished/.test(await text()), (await text()).slice(0, 400)); eq('no errors', p.errs, []);
});
T('labs due', async () => {
  const p = await setup(await open(b, s.url, { clock: '2026-12-21T12:00:00' }), { start: '2026-06-01' }), text = () => p.textContent('#view'), lab = (id, d) => ev(p, ({ co }, [id, d]) => co.put({ type: 'lab', id, date: d, vals: { k: 4.4 } }), [id, d]), due = () => ev(p, async () => { const d = (await import('./app/care.js')).labsDue(); return d && [d.date, d.booked?.date || '', d.waiting?.date || '']; });
  eq('three months from the start', await due(), ['2026-09-01', '', '']); await go(p, 'more'); await go(p, 'today'); check('says so on Today', /Labs dueSince Sep 1/.test(await text()), await text());
  await lab('a', '2026-05-20'); eq('a baseline from before counts from the start', (await due())[0], '2026-09-01'); await lab('b', '2026-10-02'); eq('then from the last ones', (await due())[0], '2027-01-02'); await go(p, 'more'); check('green under More', /Last results Oct 2, next due Jan 2, 2027/.test(await text().then(x => x.replace(/80 days ago/, 'Oct 2'))) && await p.locator('a[href="#labs"] .dot.g').count() === 1, await p.textContent('a[href="#labs"]')); await go(p, 'today'); check('two weeks ahead', /Labs dueAround Jan 2, 2027/.test(await text()), await text());
  await p.click('[data-a=labbook]'); eq('ready to book', [await p.inputValue('[name=kind]'), await p.inputValue('[name=date]')], ['Blood draw', '2027-01-02']); await p.fill('[name=date]', '2026-12-29'); await p.click('dialog [type=submit]'); await saved(p); check('booked, so no nudge', !/Labs due/.test(await text()) && /Blood draw/.test(await text()), ''); eq('booked', (await due())[1], '2026-12-29'); await go(p, 'labs'); check('and on the labs page', /Next labsBooked for Tue, Dec 29/.test(await text()), await text());
  await ev(p, ({ co }) => co.put({ ...co.L('appt')[0], date: '2026-12-18' })); await go(p, 'today'); check('after the visit, asks for the results', /Add your lab resultsFrom Fri, Dec 18/.test(await text()) && !/Labs due/.test(await text()), await text()); await p.click('[data-a=labadd]'); eq('on the right day', await p.inputValue('dialog [name=date]'), '2026-12-18'); await p.fill('[name=l_k]', '4.5'); await p.click('dialog [type=submit]'); await saved(p); check('and then stops', !/Add your lab results/.test(await text()), ''); eq('next after that', (await due())[0], '2027-03-18');
  await go(p, 'labs'); await p.click('[data-a=labevery]'); await p.selectOption('[name=every]', '6'); await p.click('dialog [type=submit]'); await saved(p); eq('every six months', (await due())[0], '2027-06-18'); await p.click('[data-a=labevery]'); await p.selectOption('[name=every]', '0'); await p.click('dialog [type=submit]'); await saved(p); eq('off', await due(), null); check('says it is off', /No reminder/.test(await text()), ''); await p.click('[data-a=labevery]'); eq('remembers', await p.inputValue('[name=every]'), '0'); await p.selectOption('[name=every]', ''); await p.click('dialog [type=submit]'); await saved(p); eq('back to the usual', (await due())[0], '2027-03-18');
  await lab('c', '2026-12-19'); await ev(p, ({ co }) => co.saveSet(d => { d.startDate = '2025-06-01'; })); eq('every six after the first year', (await due())[0], '2027-06-19'); eq('no errors', p.errs, []);
});
T('voice recordings', async () => {
  const p = await setup(await open(b, s.url, { permissions: ['microphone'], acceptDownloads: true })), text = () => p.textContent('#view'), blob = id => ev(p, async ({ DB }, id) => { const x = await DB.get('blobs', id); return x && [x.mime, x.buf.byteLength]; }, id);
  await go(p, 'voice'); await p.click('[data-a=voiceadd]'); await p.click('dialog [type=submit]'); await p.waitForTimeout(40); check('nothing to save yet', /Record something first/.test(await p.textContent('#toast')), '');
  await p.click('#vgo'); await p.waitForSelector('.rec.live'); await p.waitForTimeout(1600); await p.click('#vgo'); await p.waitForSelector('#vgot:not([hidden])'); check('recorded', /0:0[12]/.test(await p.textContent('#vlen')), await p.textContent('#vlen')); await p.click('#vgot .pl'); await p.waitForSelector('#vgot .pl.on'); await p.click('#vgot .pl'); eq('plays and stops', await p.locator('.pl.on').count(), 0);
  await p.click('[data-x]'); await p.click('#toast button'); await p.waitForSelector('#vgot:not([hidden])'); check('cancelling can be undone', true, ''); await p.fill('[name=note]', 'Breathy'); await p.click('dialog [type=submit]'); await saved(p); const [r] = await ev(p, ({ co }) => co.L('voice')); check('saved with its sound', r.note === 'Breathy' && r.dur >= 1 && /^audio\//.test((await blob(r.id))[0]) && (await blob(r.id))[1] > 500, [r, await blob(r.id)]);
  // the microphone is let go of, even when the form is closed half-way
  await p.evaluate(() => { const g = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices); navigator.mediaDevices.getUserMedia = async o => (window._mic = await g(o)); }); await p.click('[data-a=voiceadd]'); await p.click('#vgo'); await p.waitForSelector('.rec.live'); await p.click('[data-x]'); await p.waitForFunction(() => window._mic.getTracks().every(t => t.readyState === 'ended')); check('microphone off after closing', true, ''); eq('and nothing kept', await ev(p, ({ co }) => co.L('voice').length), 1);
  await p.click('[data-a=voiceadd]'); await p.click('#vgo'); await p.waitForSelector('.rec.live'); await p.waitForTimeout(1200); await hide(p, true); await p.waitForSelector('#vgot:not([hidden])'); await hide(p, false); check('leaving the app keeps what was said', true, ''); await p.click('[data-x]');
  // a file from somewhere else
  await ev(p, extras); await go(p, 'today'); await go(p, 'voice'); eq('oldest first, then newest', await p.evaluate(() => [...document.querySelectorAll('[data-vc]')].map(x => x.value)), ['va', r.id]); await p.click('[data-a=vboth]'); await p.waitForSelector(`.vs .pl.on[data-id=va]`); await p.waitForSelector(`.vs .pl.on[data-id="${r.id}"]`, { timeout: 4000 }); check('one after the other', true, ''); await go(p, 'today'); await go(p, 'voice'); eq('stops when you leave', await p.locator('.pl.on').count(), 0); await p.selectOption('[data-vc=a]', 'vb'); eq('pick another', await p.evaluate(() => document.querySelector('[data-a=vboth]').dataset.id), 'vb');
  const wav = Buffer.from(await ev(p, async ({ DB }) => [...new Uint8Array((await DB.get('blobs', 'va')).buf)])); await p.click('[data-a=voiceadd]'); await p.setInputFiles('#vfile', { name: 'x.m4a', mimeType: 'audio/x-m4a', buffer: Buffer.from('not a sound') }); await p.waitForSelector('#vmsg:not([hidden])'); check('a file it can\'t play is turned away', /can't play that file/.test(await p.textContent('#vmsg')), ''); await p.setInputFiles('#vfile', { name: 'x.wav', mimeType: 'audio/wav', buffer: wav }); await p.waitForSelector('#vgot:not([hidden])'); await p.fill('[name=date]', day(-100)); await p.click('dialog [type=submit]'); await saved(p); eq('a file is added on its day', await ev(p, ({ co }) => co.L('voice').at(-1).date), day(-100));
  // silence, and a microphone that isn't allowed
  await p.evaluate(() => { navigator.mediaDevices.getUserMedia = async () => { const x = new AudioContext(), o = x.createGain(), d = x.createMediaStreamDestination(); o.connect(d); return d.stream; }; }); await p.click('[data-a=voiceadd]'); await p.click('#vgo'); await p.waitForSelector('.rec.live'); await p.waitForTimeout(1300); await p.click('#vgo'); await p.waitForSelector('#vmsg:not([hidden])'); check('silence is caught', /Nothing was recorded/.test(await p.textContent('#vmsg')), await p.textContent('#vmsg'));
  await p.evaluate(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('x', 'NotAllowedError')); }); await p.click('#vgo'); await p.waitForFunction(() => /iPhone Settings/.test(document.querySelector('#vmsg').textContent)); check('says what to do when blocked', true, ''); await p.click('[data-x]');
  // backup, delete and undo
  const back = await ev(p, async ({ co, DB }) => { const m = await import('./app/backup.js'), a = await m.makeBackup('secret1'), n = await m.makeBackup(), got = {}, was = (await DB.get('blobs', 'va')); const r = await m.readBackup(n.file, async x => { got[x.id] = [x.mime, x.data.length]; }); return [n.n, n.sounds, r.sounds, got.va?.[0], got.va?.[1] > was.buf.byteLength, a.sounds, r.records.filter(x => x.type === 'voice').length]; }); eq('in backups, as sound', back, [8, 4, 4, 'audio/wav', true, 4, 4]);
  await p.click('[data-a=edit][data-id=va]'); await p.click('[data-del]'); await saved(p); eq('deleted with its sound', await blob('va'), undefined); await p.click('#toast button'); await p.waitForTimeout(150); eq('undo brings both back', [await ev(p, ({ co }) => !!co.find('va')), (await blob('va'))?.[0]], [true, 'audio/wav']);
  await go(p, 'journal'); await p.click('[data-a=jf][data-f=voice]'); check('in the journal', /Voice recording/.test(await text()) && /First try/.test(await text()), ''); eq('no errors', p.errs.filter(x => !/ERR_|Failed to load|DEMUXER/i.test(x)), []);
});
T('voice reminders', async () => {
  const p = await setup(await open(b, s.url)), text = () => p.textContent('#view'), at = async d => { await ev(p, ({ co }, d) => co.put({ type: 'voice', id: 'x', date: d, dur: 20, note: '' }), d); await go(p, 'more'); await go(p, 'today'); return /Voice recordingLast one/.test(await text()); };
  check('asks for a first one', /A voice recording/.test(await text()), ''); eq('monthly, and then lets it go', [await at(day(-10)), await at(day(-31)), await at(day(-95))], [false, true, false]); check('no longer asks for a first', !/A voice recordingYour/.test(await text()), '');
  await ev(p, ({ co }) => co.commit({ del: ['x'] })); await ev(p, sample); await ev(p, extras); await go(p, 'recap'); await p.click('[data-a=rk][data-f="1"]'); check('month 1 has only the first', !/Hear them side by side/.test(await text()), ''); await ev(p, ({ co }) => co.put({ ...co.find('vb'), date: co.monthMarks().at(-1).from })); await p.click('[data-a=rk][data-f="2"]'); check('in the recap', /Your voiceHear them side by side/.test(await text()), (await text()).slice(-600)); const pair = await p.evaluate(() => { const d = document.querySelector('[data-a=voicego]').dataset; return [d.id, d.b]; }); await p.click('[data-a=voicego]'); await p.waitForSelector('[data-vc]'); eq('opens that pair', await p.evaluate(() => [...document.querySelectorAll('[data-vc]')].map(x => x.value)), pair); eq('no errors', p.errs, []);
});
T('hair removal', async () => {
  const p = await setup(await open(b, s.url, { clock: '2026-12-21T12:00:00' })), text = () => p.textContent('#view'), save = async () => { await p.click('dialog [type=submit]'); await saved(p); }, on = l => p.click(`dialog .chip:has-text("${l}")`);
  await go(p, 'hair'); await p.click('[data-a=hairadd] >> nth=0'); await p.click('dialog [type=submit]'); await p.waitForTimeout(40); check('needs an area', /at least one area/.test(await p.textContent('#toast')), ''); await p.fill('[name=date]', '2026-11-12'); await on('Face'); await p.fill('[name=other]', 'neck, Jawline'); eq('six weeks for laser', await p.inputValue('[name=next]'), '2026-12-24'); await p.fill('[name=mins]', '20'); await save();
  check('by area', /Face1 laser sessionNext Dec 24/.test(await text()) && /Neck1 laser/.test(await text()) && /Jawline1 laser/.test(await text()), await text()); await go(p, 'today'); check('due soon on Today', /Hair removalFace, neck and jawline, around Dec 24/.test(await text()), await text());
  await p.click('[data-a=hairadd]'); eq('starts from last time', await p.evaluate(() => [...document.querySelectorAll('[name=where]:checked')].map(x => x.value)), ['Face', 'Neck', 'Jawline']); eq('and the same gap', await p.inputValue('[name=next]'), '2027-02-01'); await on('Electrolysis'); eq('a week for electrolysis', await p.inputValue('[name=next]'), '2026-12-28'); await p.fill('[name=next]', '2026-12-20'); await p.click('dialog [type=submit]'); await p.waitForTimeout(40); check('next has to be later', /after this one/.test(await p.textContent('#toast')), ''); await p.fill('[name=next]', '2027-01-04'); await on('Laser'); eq('your own date stays', await p.inputValue('[name=next]'), '2027-01-04'); await save(); check('no longer due', !/Hair removal/.test(await text()), '');
  await go(p, 'hair'); check('counted', /Face2 laser sessionsNext Jan 4/.test(await text()), await text()); await p.click('[data-a=hairadd] >> nth=0'); await on('Face'); await on('Jawline'); await on('Neck'); await on('Chest'); await on('Electrolysis'); await p.fill('[name=next]', ''); await p.fill('[name=mins]', '90'); await save(); check('time for electrolysis', /Chest1 electrolysis session, 1 h 30 minLast Dec 21/.test(await text()), await text());
  await ev(p, ({ co }) => co.commit({ put: [{ ...co.L('hair').find(r => r.where.includes('Face')), next: '2026-12-22' }] })); await go(p, 'today'); check('back on Today', /Hair removalFace/.test(await text()), ''); await ev(p, ({ co }) => co.put({ type: 'appt', date: '2026-12-22', time: '', kind: 'Hair removal', provider: '', notes: '' })); await go(p, 'more'); await go(p, 'today'); eq('not twice when it is booked', (await text()).match(/Hair removal/g).length, 1);
  await go(p, 'journal'); await p.fill('#jq', 'jawline laser'); await p.waitForTimeout(250); check('found in the journal', /2 entries found/.test(await text()), (await text()).slice(0, 300)); await p.click('.it.ent >> nth=0'); await p.click('[data-del]'); await saved(p); eq('deleted', await ev(p, ({ co }) => co.L('hair').length), 2); await p.click('#toast button'); await p.waitForTimeout(100); eq('undo', await ev(p, ({ co }) => co.L('hair').length), 3); eq('no errors', p.errs, []);
});
T('sizes', async () => {
  const p = await setup(await open(b, s.url)), text = () => p.textContent('#view'), bra = (...a) => ev(p, async (_, a) => { const r = (await import('./app/care.js')).braSize(...a); return r && [r.size, r.up || '', r.down || '']; }, a), body = (d, m) => ev(p, ({ co }, [d, m]) => co.put({ type: 'weekly', date: d, meas: m, areas: {} }), [d, m]);
  eq('US sizes', [await bra(36, 34), await bra(35.6, 35), await bra(38.4, 33.4), await bra(34.2, 34)], [['34B', '36A', '32C'], ['36A', '38AA', '34B'], ['34DD', '36D', '32DDD'], ['34AA', '', '32A']]); eq('European sizes', [await bra(107, 87, true), await bra(92, 78, true), await bra(85, 76, true)], [['85D', '90C', '80E'], ['80A', '85AA', '75B'], ['75AA', '', '70A']]); eq('no size when it makes no sense', [await bra(33, 35), await bra(60, 30), await bra(null, 34)], [null, null, null]);
  await go(p, 'sizes'); check('says how to get one', /Start a body check/.test(await text()), ''); await body(day(-40), { bust: 36.4, underbust: 36 }); await body(day(-3), { bust: 37.6, underbust: 35.8 }); await go(p, 'more'); await go(p, 'sizes'); check('now and before', /36B/.test(await text()) && /it was 36AA/.test(await text()) && /cup or two too big/.test(await text()), await text());
  const add = async (n, v, o) => { await p.click('[data-a=sizeadd]'); if (o) await p.fill('[name=other]', o); else await p.click(`dialog .chip:has-text("${n}")`); if (n === 'Shoes') check('shoe tip', /1\.5 higher/.test(await p.textContent('#stip')), ''); await p.fill('[name=size]', v); await p.click('dialog [type=submit]'); await saved(p); };
  await p.click('[data-a=sizeadd]'); await p.fill('[name=size]', 'M'); await p.click('dialog [type=submit]'); await p.waitForTimeout(40); check('needs a kind', /Pick what it is/.test(await p.textContent('#toast')), ''); await p.click('[data-x]'); await add('Shoes', '10.5'); await add('Top', 'XL'); await add('', '7', 'gloves'); await add('', 'L', 'top'); check('latest of each', /TopL?.*L/.test(await text()) && /Earlier sizes \(1\)/.test(await text()) && /Gloves.*7/.test(await text()), await text()); eq('typed names match', await ev(p, ({ co }) => co.L('size').map(x => x.item).sort()), ['Gloves', 'Shoes', 'Top', 'Top']);
  await go(p, 'settings'); await p.selectOption('[name=units]', 'metric'); await p.click('#setf .btn'); await p.waitForFunction(() => /converted/.test(document.querySelector('#toast').textContent)); await go(p, 'sizes'); check('European in centimetres', /European sizes/.test(await text()) && /90AA/.test(await text()), (await text()).slice(0, 300)); eq('no errors', p.errs, []);
});
T('a day in order', async () => {
  const p = await setup(await open(b, s.url, { clock: '2026-12-22T22:00:00' }), { start: '2026-12-01' }); await ev(p, ({ co }) => { const at = h => +new Date(`2026-12-22T${h}:00`); return co.commit({ put: [{ type: 'first', title: 'breakfast', date: '2026-12-22', at: at('08:10') }, { type: 'injection', medId: 'inj', date: '2026-12-22', time: '09:00', at: at('21:30'), doseMg: 1, site: 'lt' }, { type: 'first', title: 'lunch', date: '2026-12-22', at: at('12:30') }, { type: 'injection', medId: 'inj', date: '2026-12-22', time: '19:00', at: at('19:01'), doseMg: 1, site: 'lt' }, { type: 'first', title: 'bedtime', date: '2026-12-22', at: at('21:00') }] }); });
  await go(p, 'journal'); eq('latest first, with or without a time', await p.evaluate(() => [...document.querySelector('.day').querySelectorAll('.ent b')].map(x => x.textContent.split(' ')[0])), ['bedtime', 'Shot', 'lunch', 'Shot', 'breakfast']); eq('no errors', p.errs, []);
});
T('red light days', async () => {
  const mon = await setup(await open(b, s.url, { clock: '2026-12-21T12:00:00' })), text = p => p.textContent('#view'), save = async p => { await p.click('dialog [type=submit]'); await saved(p); }, on = (p, l) => p.click(`dialog .chip:has-text("${l}")`), light = p => ev(p, ({ co }) => co.L('light').map(r => [r.date, r.mins]));
  check('not on Today until it is set up', !/Red light/.test(await text(mon)), ''); await go(mon, 'more'); check('under More', /Hair regrowthRed light therapy and photos/.test(await text(mon)), ''); await go(mon, 'regrow'); await mon.click('[data-a=lightset]'); await mon.click('dialog [type=submit]'); await mon.waitForTimeout(40); check('needs a day', /at least one day/.test(await mon.textContent('#toast')), '');
  await on(mon, 'Mon'); await on(mon, 'Thu'); await mon.fill('[name=mins]', '20'); await save(mon); check('says the plan', /Twice a week \(Mon, Thu\), 20 minutes\./.test(await text(mon)), (await text(mon)).slice(0, 200)); eq('your days are marked', await mon.locator('.wk .set').count(), 4); eq('days to come are off', await mon.locator('.wk button:disabled').count(), 6);
  await go(mon, 'today'); check('on Today on a set day', /Red light therapy20 minutes, 0 of 2 this week/.test(await text(mon)), await text(mon)); await mon.click('[data-a=light]'); await mon.waitForSelector('[data-a=light][aria-pressed=true]'); check('ticked', /1 of 2 this week/.test(await text(mon)), ''); eq('saved', await light(mon), [['2026-12-21', 20]]); await mon.click('[data-a=light]'); await mon.waitForSelector('[data-a=light][aria-pressed=false]'); eq('unticked', await light(mon), []);
  await go(mon, 'regrow'); await mon.click('[data-d="2026-12-17"]'); await mon.waitForSelector('[data-d="2026-12-17"][aria-pressed=true]'); check('last week can be ticked', /0 of 2 this week\. 1 session so far/.test(await text(mon)), ''); check('says when to look', /week 1\. A fair first look is around Apr 8, 2027/.test(await text(mon)), await text(mon));
  await mon.click('[data-a=lightadd]'); await mon.fill('[name=date]', '2026-12-17'); await mon.click('dialog [type=submit]'); await mon.waitForTimeout(40); check('one a day', /already has a session/.test(await mon.textContent('#toast')), ''); await mon.fill('[name=date]', '2026-08-20'); await mon.fill('[name=note]', 'Felt warm'); await save(mon); check('long enough to judge', /started 17 weeks ago/.test(await text(mon)), await text(mon));
  await go(mon, 'journal'); await mon.fill('#jq', 'warm regrowth'); await mon.waitForTimeout(250); check('found in the journal', /1 entry found/.test(await text(mon)), ''); await mon.click('.it.ent'); await mon.click('[data-del]'); await saved(mon); eq('deleted', (await light(mon)).length, 1); await mon.click('#toast button'); await mon.waitForTimeout(100); eq('undo', (await light(mon)).length, 2);
  // reminders
  const ics = p => ev(p, async () => (await import('./app/pages.js')).ics()); check('no reminder unless asked', !/light/i.test(await ics(mon)), ''); await go(mon, 'reminders'); await mon.check('[name=light]'); await mon.fill('[name=lightAt]', '21:15'); await mon.waitForTimeout(120); const cal = await ics(mon); check('in the calendar', /DTSTART:20261221T211500[^]*RRULE:FREQ=WEEKLY;BYDAY=MO,TH\r\nSUMMARY:Red light therapy/.test(cal), cal.slice(-700)); await mon.check('[name=discreet]'); await mon.waitForTimeout(120); check('private titles', !/Red light/.test(await ics(mon)), '');
  await ev(mon, ({ co }) => co.saveSet(d => { d.remind.made = '2026-12-01'; })); await go(mon, 'regrow'); check('the link goes once it is on', !/Add it to your Calendar/.test(await text(mon)), ''); await mon.click('[data-a=lightset]'); eq('remembers', await mon.evaluate(() => [...document.querySelectorAll('[name=wd]:checked')].map(x => x.value)), ['1', '4']); await on(mon, 'Fri'); await save(mon); check('says to update the calendar', /Update your Calendar/.test(await mon.textContent('#toast')), ''); check('three days', /Three times a week \(Mon, Thu, Fri\)/.test(await text(mon)), '');
  await mon.click('[data-a=lightset]'); await mon.click('[data-del]'); await saved(mon); await go(mon, 'today'); check('turned off', !/Red light/.test(await text(mon)) && (await light(mon)).length === 2, ''); await mon.click('#toast button'); await mon.waitForTimeout(100); check('and back on', /Red light therapy/.test(await text(mon)), ''); eq('no errors', mon.errs, []);
  // a day in between, and a goal that was tracking the same thing
  const tue = await setup(await open(b, s.url, { clock: '2026-12-22T12:00:00' })); await ev(tue, ({ co }) => co.put({ type: 'goal', id: 'g', kind: 'habit', title: 'Red light therapy', per: 2, date: '2026-12-10', ticks: ['2026-12-14', '2026-12-17'], note: '' })); await go(tue, 'regrow'); await tue.click('[data-a=lightset]'); check('offers to move the goal', /Move my goal "Red light therapy" here/.test(await tue.textContent('dialog')), ''); await on(tue, 'Mon'); await on(tue, 'Thu'); await save(tue); eq('ticks came along', [await light(tue), await ev(tue, ({ co }) => co.L('goal').length)], [[['2026-12-17', null], ['2026-12-14', null]], 0]);
  await go(tue, 'today'); eq('once on Today', (await text(tue)).match(/Red light therapy/g).length, 1); check('coming up', /Red light therapy on Thursday0 of 2 this week/.test(await text(tue)), await text(tue)); await tue.click('[data-a=light]'); await tue.waitForSelector('[data-a=light][aria-pressed=true]'); check('done on another day', /1 of 2 this week/.test(await text(tue)) && !/on Thursday0/.test(await text(tue)), ''); await ev(tue, ({ co }) => co.put({ ...co.L('light')[0], note: 'Used the cap' })); await tue.click('[data-a=light]'); await tue.click('#toast button'); await tue.waitForTimeout(100); eq('a note is not lost', await ev(tue, ({ co }) => co.L('light')[0].note), 'Used the cap');
  const back = await ev(tue, async () => { const m = await import('./app/backup.js'), r = await m.readBackup((await m.makeBackup()).file, async () => {}); return [r.settings.regrow, r.records.filter(x => x.type === 'light').length]; }); eq('in backups', back, [{ days: [1, 4], mins: null }, 3]); eq('no errors either', tue.errs, []);
});
T('hairline and crown photos', async () => {
  const p = await setup(await open(b, s.url)), text = () => p.textContent('#view'), slots = () => p.evaluate(() => [...document.querySelectorAll('dialog [data-slot]')].map(x => x.dataset.slot)), shut = async () => { await p.click('[data-x]'); await saved(p); };
  await go(p, 'photos'); await p.click('[data-a=shoot] >> nth=0'); check('not in the usual set', !(await slots()).includes('crown') && (await slots()).length === 8, await slots()); await shut(); await go(p, 'regrow'); await p.click('[data-a=hairshoot]'); eq('just the two', await slots(), ['hairline', 'crown']); check('says dry hair', /dry hair/.test(await p.textContent('dialog')), '');
  await p.click('[data-slot=hairline]'); await p.waitForFunction(() => document.querySelector('#cam video')?.videoWidth > 0); await p.click('[data-c=go]'); await p.click('[data-c=use]'); await p.waitForSelector('#cam', { state: 'detached' }); await p.waitForFunction(() => /url/.test(document.querySelector('[data-slot=hairline]').style.background)); await p.click('dialog[open] [type=submit]'); await saved(p); check('waits for the next one', /Take the same ones in about a month/.test(await text()), ''); await go(p, 'photos'); await p.click('[data-a=shoot] >> nth=0'); eq('then offered with the rest', (await slots()).filter(x => /hairline|crown/.test(x)), ['hairline']); await shut();
  const q = await setup(await open(b, s.url)), qt = () => q.textContent('#view'); await ev(q, sample); await ev(q, extras); await go(q, 'regrow'); eq('side by side', await q.evaluate(() => [...document.querySelectorAll('.pair')].map(x => [x.dataset.id, x.dataset.b])), [['head1', 'head2'], ['head3', 'head4']]); check('counts sessions', /14 sessions so far/.test(await qt()) && /Earlier sessions \(8\)/.test(await qt()), '');
  await ev(q, ({ co, U }) => { const w = co.L('weekly'); return co.commit({ put: w.map((r, i) => ({ ...r, areas: { ...r.areas, scalp: { lvl: i < 2 ? 2 : i < 4 ? 1 : 0, note: i === 1 ? 'Baby hairs' : '' } } })) }); }); await go(q, 'today'); await go(q, 'regrow'); eq('each time the rating changed', await q.evaluate(() => [...[...document.querySelectorAll('.sec')].find(x => /noticed/.test(x.querySelector('h2').textContent)).querySelectorAll('.it .val')].map(x => x.textContent)), ['Noticeable', 'Slight', 'None']);
  await q.click('.pair >> nth=1'); await q.waitForSelector('.cmp'); eq('opens the slider', await q.textContent('.chip.on'), 'Crown'); await go(q, 'today'); check('monthly nudge', /Hairline and crown photosLast ones/.test(await qt()), await qt()); await ev(q, ({ co, U }) => co.put({ ...co.find('head2'), id: 'head5', date: U.today() })); await go(q, 'more'); await go(q, 'today'); check('and then not', !/Hairline and crown photosLast/.test(await qt()), '');
  await go(q, 'recap'); check('in the recap', await q.locator('.pair[data-id=head1]').count() === 1 && /Red light therapy\d+ sessions/.test(await qt()), (await qt()).slice(-900)); eq('body photos still there', await q.locator('.pair').count() > 2, true);
  // hair photos don't count as the usual progress photos
  await ev(q, ({ co, U }) => co.commit({ del: co.L('photo').filter(x => !co.HAIR.includes(x.pose) && U.diff(x.date, U.today()) < 14).map(x => x.id) })); await go(q, 'today'); check('progress photos are still asked for', /Progress photosLast ones/.test(await qt()), ''); eq('no errors', [...p.errs, ...q.errs], []);
});

const t0 = Date.now(), names = Object.keys(tests).filter((_, i) => i % parts === part - 1);
for (let i = 0; i < names.length; i += 5) await Promise.all(names.slice(i, i + 5).map(async n => { try { await Promise.race([tests[n](), new Promise((_, r) => setTimeout(() => r(new Error('took over 25 s')), 25000))]); } catch (e) { check(`${n}: ran`, false, e.message.split('\n').slice(0, 3).join(' ')); } }));
const bad = results.filter(r => !r[0]);
for (const [ok, n, got] of results) if (!ok || process.argv.includes('-v')) console.log(ok ? 'ok  ' : 'FAIL', n, ok ? '' : `\n       ${got}`);
console.log(`${results.length - bad.length} of ${results.length} checks passed in ${names.length} tests, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
await b.close(); process.exit(bad.length ? 1 : 0);
