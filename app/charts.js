// SVG line charts. One line colour; anything else is told apart by shape, dashes and labels, so the
// charts still work for colour-blind eyes. Drag across a chart (or use the arrow keys) to read a day.
import { esc, ms, today } from './util.js';

const DAY = 864e5;
const short = t => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
// Chart text grows with the iPhone text size, up to a point.
const zoom = () => Math.min(1.3, (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16) / 16);
const num = v => Math.abs(v) >= 100 ? String(Math.round(v)) : String(+v.toFixed(1));

// A chart covers at least this much, so a small change doesn't look like a cliff.
export const roomy = (lo, hi, span = 0) => { const more = Math.max(0, span - (hi - lo)) / 2; return [lo - more, hi + more]; };

// Three to seven round numbers that fall between two others, to label a scale with.
export function rounds(lo, hi, least = 0) {
  const size = 10 ** Math.floor(Math.log10((hi - lo) / 3)), by = Math.max(least, [1, 2, 5, 10].map(n => n * size).filter(s => Math.floor(hi / s + 1e-9) - Math.ceil(lo / s - 1e-9) < 7)[0]), out = [];
  for (let n = Math.ceil(lo / by - 1e-9); n * by <= hi + by * 1e-9; n++) out.push(+(n * by).toFixed(6));
  return out;
}

// o: { series: [{ pts: [[ms, v]], raw: [[ms, v]], dash, name }], x0, x1, min, max, ticks: [[v, label]], band, goal, span, shots: [ms], start, step, fmt, unit, label }
export function lineChart(el, o) {
  const all = o.series.flatMap(s => [...s.pts, ...(s.raw || [])]);
  if (!all.length) { el.innerHTML = `<p class="empty">${esc(o.empty || 'Nothing here yet.')}</p>`; return; }
  const W = Math.max(240, el.clientWidth || 320), z = zoom(), H = o.h || 216, f = o.fmt || num, foot = o.shots ? 36 + 16 * z : 12 + 16 * z;
  let x0 = o.x0 ?? Math.min(...all.map(p => p[0])), x1 = o.x1 ?? Math.max(...all.map(p => p[0]));
  if (x1 - x0 < 6 * DAY) x0 = x1 - 6 * DAY;
  const reach = more => {
    const ys = [...all.map(p => p[1]), ...(o.band || []), more].filter(v => v != null), [a, b] = roomy(Math.min(...ys), Math.max(...ys), o.span), pad = (b - a) * .14 || Math.max(1, Math.abs(b) * .02);
    return [a - pad, b + pad];
  };
  // A goal that would squeeze the readings into less than half the chart gets a note at the edge instead: far is 1 above, -1 below.
  let [y0, y1] = o.min != null ? [o.min, o.max] : reach(o.goal), far = 0;
  if (o.min == null && o.goal != null) { const [a, b] = reach(); if (y1 - y0 > 2 * (b - a)) { far = o.goal > b ? 1 : -1; [y0, y1] = [a, b]; } }
  const B = foot + (far < 0 ? 20 * z : 0), T = (o.ticks ? 8 + 16 * z : 14) + (far > 0 ? 16 * z : 0);
  const ticks = o.ticks || rounds(y0, y1, o.whole ? 1 : 0).map(v => [v, f(v)]);
  const L = o.ticks ? 4 : 8 + Math.max(...ticks.map(t => t[1].length)) * 7.4 * z, R = W - 10;
  const X = t => L + (t - x0) / (x1 - x0) * (R - L), Y = v => T + (y1 - v) / (y1 - y0) * (H - T - B);
  let g = '', words = ''; // words are drawn last, so they stay readable over the line
  if (o.band && (o.band[0] != null || o.band[1] != null)) {
    const a = Y(o.band[1] ?? y1), z = Y(o.band[0] ?? y0);
    g += `<rect x="${L}" y="${a}" width="${R - L}" height="${Math.max(2, z - a)}" fill="var(--soft)"/><text x="${R - 4}" y="${a + 16}" text-anchor="end">Your target</text>`;
  }
  for (const [v, l] of ticks) {
    g += `<line x1="${o.ticks ? 0 : L}" x2="${W}" y1="${Y(v)}" y2="${Y(v)}" class="g"/>`;
    if (l) words += o.ticks ? `<text x="0" y="${Y(v) - 7}">${esc(l)}</text>` : `<text x="${L - 8}" y="${Y(v) + 4.5}" text-anchor="end">${esc(l)}</text>`;
  }
  if (far) {
    const y = far > 0 ? 12 * z : H - B + 15 * z, x = L + 9, d = 4.5 * far;
    g += `<path d="M${x},${y - 4.5 * z + d}V${y - 4.5 * z - d}M${x - 4},${y - 4.5 * z - d + 4 * far}l4,${-4 * far}l4,${4 * far}" fill="none" stroke="var(--ink)" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/>`; words += `<text x="${L + 19}" y="${y}">Your goal, ${esc(f(o.goal))}${o.unit ? ` ${esc(o.unit)}` : ''}</text>`;
  } else if (o.goal != null) {
    const y = Y(o.goal), r = !!o.ticks; // the name goes where the line is least likely to be
    g += `<line x1="${L}" x2="${R}" y1="${y}" y2="${y}" stroke="var(--ink)" stroke-width="1.5" stroke-dasharray="6 5"/>`; words += `<text x="${r ? R : L + 4}" y="${y - 7}" ${r ? 'text-anchor="end"' : ''}>Your goal</text>`;
  }
  if (o.start > x0 + DAY && o.start < x1) g += `<line x1="${X(o.start)}" x2="${X(o.start)}" y1="${T}" y2="${H - B}" stroke="var(--edge)" stroke-dasharray="3 4"/>`, words += `<text x="${X(o.start) + 6}" y="${T + 14}">Day 1</text>`;
  g += `<text x="${L}" y="${H - 4}">${short(x0)}</text><text x="${W}" y="${H - 4}" text-anchor="end">${x1 >= ms(today()) ? 'Today' : short(x1)}</text>`;
  if (R - L > 230 * z) g += `<text x="${(L + R) / 2}" y="${H - 4}" text-anchor="middle">${short((x0 + x1) / 2)}</text>`;
  // shots: small petals along the bottom
  const sh = (o.shots || []).filter(t => t >= x0 && t <= x1), sy = H - 16 - 16 * z;
  if (o.shots) {
    g += sh.map(t => `<path d="M${X(t).toFixed(1)},${sy + 6}q-6,-7 0,-13q6,6 0,13Z" fill="var(--rose)"/>`).join('');
  }
  const path = pts => pts.map((p, i) => i ? (o.step ? `H${X(p[0]).toFixed(1)}V${Y(p[1]).toFixed(1)}` : `L${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`) : `M${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join('');
  for (const [i, s] of o.series.entries()) {
    const pts = [...s.pts].sort((a, b) => a[0] - b[0]); if (!pts.length) continue;
    const end = pts.at(-1);
    if (!i && !o.step && o.series.length === 1 && pts.length > 1) g += `<path d="${path(pts)}L${X(end[0]).toFixed(1)},${H - B}L${X(pts[0][0]).toFixed(1)},${H - B}Z" fill="var(--act)" opacity=".07"/>`;
    if (s.raw && !s.faint) g += s.raw.map(p => `<circle cx="${X(p[0]).toFixed(1)}" cy="${Y(p[1]).toFixed(1)}" r="2.4" fill="var(--act)" opacity=".28"/>`).join('');
    g += `<path d="${path(pts)}" fill="none" stroke="var(--act)" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" ${s.dash ? 'stroke-dasharray="2 7"' : ''}/>`;
    if (!s.raw && (R - L) / pts.length > 18 && !o.step) g += pts.slice(0, -1).map(p => `<circle cx="${X(p[0]).toFixed(1)}" cy="${Y(p[1]).toFixed(1)}" r="4" fill="var(--act)" stroke="var(--bg)" stroke-width="2"/>`).join('');
    g += `<circle cx="${X(end[0])}" cy="${Y(end[1])}" r="6" fill="var(--act)" stroke="var(--bg)" stroke-width="2.5"/>`;
    if (s.name) words += `<text x="${L + 4}" y="${Y(pts[0][1]) - 9}">${esc(s.name)}</text>`;
  }
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" height="${H}" style="font-size:${13 * z}px" role="img" aria-label="${esc(o.label || 'Chart')}">${g}${words}<g class="cur" visibility="hidden"><line y1="${T}" y2="${H - B}" stroke="var(--ink)" stroke-width="1.5"/></g></svg><div class="tip" hidden></div>`;

  // reading a day
  const main = [...(o.series[0].raw || o.series[0].pts)].sort((a, b) => a[0] - b[0]), cur = el.querySelector('.cur'), tip = el.querySelector('.tip');
  let at = -1;
  const show = i => {
    at = Math.max(0, Math.min(main.length - 1, i));
    const p = main[at], x = X(p[0]), more = o.series.slice(1).map(s => s.pts.find(q => q[0] === p[0])?.[1]).filter(v => v != null);
    cur.setAttribute('visibility', 'visible'); cur.firstChild.setAttribute('x1', x); cur.firstChild.setAttribute('x2', x);
    tip.replaceChildren(Object.assign(document.createElement('b'), { textContent: [f(p[1]), ...more.map(f)].join('/') + (o.unit ? ' ' + o.unit : '') }), ` ${short(p[0])}`);
    tip.hidden = false; const h = tip.offsetWidth / 2; tip.style.left = Math.max(h, Math.min(W - h, x)) + 'px';
  };
  const near = e => { const x = e.clientX - el.getBoundingClientRect().left; let b = 0; main.forEach((p, i) => { if (Math.abs(X(p[0]) - x) < Math.abs(X(main[b][0]) - x)) b = i; }); show(b); };
  const off = () => { at = -1; cur.setAttribute('visibility', 'hidden'); tip.hidden = true; };
  el.tabIndex = 0;
  el.onpointerdown = near; el.onpointermove = e => { if (e.pointerType === 'mouse' || e.buttons || e.pressure) near(e); };
  el.onpointerleave = el.onblur = off;
  el.onkeydown = e => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); show(at < 0 ? main.length - 1 : at + d); } };
}

// A small line with no axes, for the list under the main chart.
export function spark(el, pts, { x0, x1, step, min, max, span }) {
  const W = el.clientWidth, H = 34; if (!W || !pts.length) return;
  if (pts.length > W) { const k = Math.ceil(pts.length / W); pts = pts.filter((_, i) => (pts.length - 1 - i) % k === 0); } // no finer than the screen
  let lo = min ?? Math.min(...pts.map(p => p[1])), hi = max ?? Math.max(...pts.map(p => p[1])); if (min == null) [lo, hi] = roomy(lo, hi, span); if (hi === lo) { lo -= 1; hi += 1; }
  const X = t => 3 + (t - x0) / (x1 - x0 || 1) * (W - 8), Y = v => 5 + (hi - v) / (hi - lo) * (H - 10), e = pts.at(-1);
  const d = pts.map((p, i) => i ? (step ? `H${X(p[0]).toFixed(1)}V${Y(p[1]).toFixed(1)}` : `L${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`) : `M${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join('');
  el.innerHTML = `<svg width="${W}" height="${H}" aria-hidden="true"><path d="${d}" fill="none" stroke="var(--act)" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${X(e[0])}" cy="${Y(e[1])}" r="3.6" fill="var(--act)"/></svg>`;
}

// The average for each day since a shot. Day 0 is the shot itself, marked with a petal.
export function cycleChart(el, { av, hi, lo, span, min, max, fmt, label }) {
  if (!el) return;
  const W = Math.max(240, el.clientWidth), z = zoom(), H = 100 + 20 * z, T = 22 * z, B = 24 * z, n = av.length, pad = 22;
  let a = Math.min(...av), b = Math.max(...av); const grow = Math.max(0, span - (b - a)) / 2; a -= grow; b += grow;
  if (min) { if (a < min) { b += min - a; a = min; } if (b > max) { a -= b - max; b = max; } }
  const X = i => pad + i * (W - 2 * pad) / (n - 1), Y = v => T + (b - v) / (b - a || 1) * (H - T - B - 8), p = av.map((v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`);
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" height="${H}" style="font-size:${13 * z}px" role="img" aria-label="${esc(label)}"><line x1="0" x2="${W}" y1="${H - B}" y2="${H - B}" class="g"/>
    <polyline points="${p.join(' ')}" fill="none" stroke="var(--act)" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>
    ${av.map((v, i) => `<circle cx="${X(i)}" cy="${Y(v)}" r="${i === hi || i === lo ? 6 : 4}" fill="var(--act)" stroke="var(--bg)" stroke-width="2"/>${i === hi || i === lo ? `<text x="${X(i)}" y="${Y(v) + (i === hi ? -11 : 11 + 11 * z)}" text-anchor="middle" class="v">${esc(fmt(v))}</text>` : ''}
      ${i ? `<text x="${X(i)}" y="${H - 5}" text-anchor="middle">${i}</text>` : `<path d="M${X(0)},${H - 4}q-6,-7 0,-14q6,7 0,14Z" fill="var(--rose)"/>`}`).join('')}</svg>`;
}

// ---------- ranges ----------
// Where a number falls among three ranges side by side, always masculine to feminine, left to right. from and to are
// the edges of the middle one, and ends the first and last places a mark can go. They can run high to low.
const RANGES = ['Masculine', 'Androgynous', 'Feminine'];
export const rangeOf = (k, v) => { const d = Math.sign(k.to - k.from), n = Math.round(v * 1000) / 1000 * d; return n < k.from * d ? 0 : n <= k.to * d ? 1 : 2; };
export const rangeWord = (k, v) => { const i = rangeOf(k, v), j = [v - k.near, v + k.near].map(x => rangeOf(k, x)).find(x => x !== i); return `<b>${RANGES[i].toLowerCase()}</b> range${j == null ? '' : `, close to ${RANGES[j].toLowerCase()}`}`; };
// A solid mark for now, with a ring for then and a line for what you're aiming at if there are any.
export function rangeBar(k, now, { was, aim, aimed = 'Goal' } = {}) {
  const stops = [k.ends[0], k.from, k.to, k.ends[1]], put = (v, c) => { if (v == null) return ''; const i = rangeOf(k, v), part = (v - stops[i]) / (stops[i + 1] - stops[i]); return `<i class="${c}" style="left:${((i + Math.max(.06, Math.min(.94, part))) * 100 / 3).toFixed(1)}%"></i>`; };
  return `<div class="zones"><ul>${RANGES.map((l, i) => `<li ${i === rangeOf(k, now) ? 'aria-current="true"' : ''}><b>${l}</b><small>${k.each[i]}</small></li>`).join('')}</ul>${put(aim, 'aim')}${put(was, 'was')}${put(now, 'now')}</div>
    ${was == null && aim == null ? '' : `<p class="key vk">${was == null ? '' : '<span><i class="was"></i>Then</span>'}<span><i></i>Now</span>${aim == null ? '' : `<span><i class="aim"></i>${aimed}</span>`}</p>`}`;
}
