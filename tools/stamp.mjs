// Run before every publish: node tools/stamp.mjs
// Writes sw.js with a fingerprint of each file, so a phone only switches to a new version once every
// file has arrived and matches. Also lets index.html's own small script past its content rules.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';

const root = new URL('..', import.meta.url).pathname;
const list = d => readdirSync(root + d, { withFileTypes: true }).filter(f => f.isFile() && !f.name.startsWith('.')).map(f => `${d}/${f.name}`);
const files = ['index.html', 'manifest.webmanifest', ...list('app'), ...list('icons')].sort();
const page = readFileSync(root + 'index.html', 'utf8'), inline = createHash('sha256').update(page.match(/<script>([\s\S]*?)<\/script>/)[1]).digest('base64');
const wantPage = page.replace(/'sha256-[^']*'/, `'sha256-${inline}'`), checking = process.argv.includes('--check');
if (page !== wantPage) { if (checking) { console.error('index.html is out of date. Run: node tools/stamp.mjs'); process.exit(1); } writeFileSync(root + 'index.html', wantPage); }
const sha = b => createHash('sha256').update(b).digest('hex').slice(0, 16);
const map = Object.fromEntries(files.map(f => [f, sha(readFileSync(root + f))]));
const src = readFileSync(root + 'tools/sw.template.js', 'utf8');
const version = sha(JSON.stringify(map) + src).slice(0, 10);
const out = src.replace('__VERSION__', version).replace('__FILES__', JSON.stringify(map, null, 2));
if (checking) {
  if (readFileSync(root + 'sw.js', 'utf8') !== out) { console.error('sw.js is out of date. Run: node tools/stamp.mjs'); process.exit(1); }
} else writeFileSync(root + 'sw.js', out);
console.log(version, files.length + ' files');
