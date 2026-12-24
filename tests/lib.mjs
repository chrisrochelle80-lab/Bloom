// Small test kit: a static server whose files can be swapped or made to fail, and helpers for Bloom.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { execSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
export const { chromium, devices } = createRequire(import.meta.url)('playwright');

export const ROOT = new URL('..', import.meta.url).pathname;
// The app counts the small hours as the day before, and tests compare against today. Near midnight, run them in a time
// zone where it's the middle of the day, so they give the same answer at any hour. The browser takes the same zone.
{ const h = new Date().getHours(); if (h < 6 || h > 21) { const o = new Date().getUTCHours() - 12; process.env.TZ = `Etc/GMT${o < 0 ? '-' : '+'}${Math.abs(o)}`; } }
const TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/json', '.woff2': 'font/woff2' };
export function serve(root) {
  const st = { root, fail: null };
  const s = http.createServer(async (q, r) => {
    let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
    if (st.fail?.test(p)) { q.socket.destroy(); return; }
    try { const b = await readFile(path.join(st.root, p)); r.writeHead(200, { 'content-type': TYPE[path.extname(p)] || 'text/plain', 'cache-control': 'max-age=600' }); r.end(b); }
    catch { r.writeHead(404); r.end(); }
  });
  return new Promise(res => s.listen(0, () => { st.url = `http://localhost:${s.address().port}/`; st.close = () => s.close(); res(st); }));
}
// A copy of an earlier published version, from git history.
export function version(commit) {
  const d = mkdtempSync(path.join(tmpdir(), 'bloom-'));
  execSync(`git archive ${commit} | tar x -C ${d}`, { cwd: ROOT });
  return d;
}
export const results = [];
export const check = (name, ok, got) => { results.push([ok, name, got]); };
export const eq = (name, got, want) => check(name, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)}, wanted ${JSON.stringify(want)}`);

export async function open(b, url, o = {}) {
  const c = await b.newContext({ ...devices['iPhone 14'], serviceWorkers: 'block', bypassCSP: true, ...o });
  const p = await c.newPage(); p.errs = [];
  p.on('pageerror', e => p.errs.push(e.message)); p.on('console', m => m.type() === 'error' && p.errs.push(m.text()));
  if (o.clock) { await p.clock.install({ time: new Date(o.clock) }); }
  await p.goto(url); await p.waitForSelector('#setupf, .hero h1, #view h1');
  return p;
}
export async function setup(p, o = {}) {
  await p.fill('[name=iname]', 'Test med'); await p.fill('[name=conc]', String(o.conc ?? 10)); await p.fill('[name=dose]', String(o.dose ?? 2.5));
  if (o.start) await p.fill('[name=start]', o.start);
  await p.click('text=Start my journal'); await p.waitForFunction(() => location.hash === '#today' && !document.querySelector('#setupf'));
  return p;
}
// Run code in the page with the app's own modules: ev(p, ({ co, U, DB }, arg) => ..., arg)
export const ev = (p, f, arg) => p.evaluate(async ([src, a]) => {
  const co = await import('./app/core.js'), U = await import('./app/util.js'), { DB } = await import('./app/db.js');
  return (0, eval)(`(${src})`)({ co, U, DB, S: co.S }, a);
}, [f.toString(), arg]);
export const go = async (p, h) => { await p.evaluate(h => { location.hash = h; }, h); await p.waitForTimeout(80); };
// One measurement's page, opened the way a person does it: Trends, its tab, then its row.
export const tab = async (p, k) => { await go(p, 'trends'); await p.click(`.tgrp [data-f=${k}]`); };
export const trend = async (p, k) => { await tab(p, { s: 'mind', m: 'shape', r: 'shape', l: 'labs', d: 'doses' }[/^(\w):/.exec(k)?.[1]] || 'body'); await p.click(`.tm[data-f="${k}"]`); await p.waitForTimeout(80); };
export const hide = (p, h) => p.evaluate(h => { Object.defineProperty(document, 'hidden', { value: h, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }, h);
export const saved = async p => { await p.waitForFunction(() => !document.querySelector('#sheet').open); };
