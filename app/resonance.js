// Resonance: how deep or bright a voice sounds, whatever its pitch, worked out on this phone.
// The throat and mouth ring at a ladder of notes, and the wider apart the rungs, the brighter the voice. So this finds
// the rung spacing, in Hz. Each moment of voice is fitted with four rungs (linear prediction), and that's tried with
// the top of the ladder in several places, because a fixed top hides real change. The best place is where the rungs
// look most like a person's. If two places look about as good, the answer is 0, for "can't tell".
// MID and WIDE are where a rung usually falls and how much that varies, as logs of its share of the top; the second
// four are how sharp it is. They come from 26 public sample voices, 13 women and 13 men.
const TOPS = Array.from({ length: 15 }, (_, i) => 4200 + i * 200), POLES = 10, CAP = 6, SHARP = .6, MOMENTS = 500;
const MID = [-2.335, -1.206, -.699, -.35, -3.702, -3.414, -3.023, -2.899], WIDE = [.273, .27, .11, .069, .711, .69, .634, .75];

// The peaks in one moment, given how its sound is spread below the top.
function peaks(r, top, re, im) {
  const a = [1], m = POLES; let e = r[0];
  for (let i = 1; i <= m; i++) { let k = 0; for (let j = 0; j < i; j++) k -= a[j] * r[i - j]; k /= e; const o = a.slice(); o.push(0); for (let j = 1; j <= i; j++) a[j] = o[j] + k * o[i - j]; e *= 1 - k * k; }
  for (let i = 0; i < m; i++) { const t = 2 * Math.PI * (i + .25) / m; re[i] = .95 * Math.cos(t); im[i] = .95 * Math.sin(t); }
  for (let turn = 0; turn < 60; turn++) { // every root at once (Durand and Kerner)
    let moved = 0;
    for (let i = 0; i < m; i++) {
      const x = re[i], y = im[i]; let pr = 1, pi = 0, qr = 1, qi = 0, t;
      for (let k = 1; k <= m; k++) { t = pr * x - pi * y + a[k]; pi = pr * y + pi * x; pr = t; }
      for (let j = 0; j < m; j++) if (j !== i) { const u = x - re[j], v = y - im[j]; t = qr * u - qi * v; qi = qr * v + qi * u; qr = t; }
      const q = qr * qr + qi * qi || 1e-30, dr = (pr * qr + pi * qi) / q, di = (pi * qr - pr * qi) / q;
      re[i] -= dr; im[i] -= di; moved = Math.max(moved, Math.abs(dr) + Math.abs(di));
    }
    if (moved < 1e-6) break;
  }
  const out = [];
  for (let i = 0; i < m; i++) if (im[i] > 1e-6) { const f = Math.atan2(im[i], re[i]) * top / Math.PI; if (f > 50 && f < top - 50) out.push([f, -Math.log(Math.hypot(re[i], im[i]) + 1e-12) * 2 * top / Math.PI]); }
  return out.sort((p, q) => p[0] - q[0]);
}
// d is the sound as one channel, and times are the middles of its moments of clear voice, in seconds.
export async function resonance(d, rate, times) {
  const n = Math.round(rate * .05), step = Math.max(1, times.length / MOMENTS), at = []; let size = 1; while (size < n) size *= 2;
  for (let i = 0; i < times.length; i += step) { const s = Math.round(times[Math.floor(i)] * rate - n / 2); if (s >= 0 && s + n <= d.length) at.push(s); }
  const bins = Math.floor(TOPS.at(-1) * size / rate) + 1, hz = rate / size, last = TOPS.map(t => Math.min(bins - 1, Math.floor(t / hz + 1e-9)));
  if (at.length < 25 || rate < 2 * TOPS.at(-1)) return 0;
  const fade = Float64Array.from({ length: n }, (_, i) => Math.exp(-12 * ((i - (n - 1) / 2) / n) ** 2)), cos = Float64Array.from({ length: size }, (_, i) => Math.cos(2 * Math.PI * i / size)), sin = Float64Array.from({ length: size }, (_, i) => Math.sin(2 * Math.PI * i / size));
  const lag = TOPS.map((t, k) => Array.from({ length: POLES + 1 }, (_, j) => Float64Array.from({ length: last[k] + 1 }, (_, i) => Math.cos(Math.PI * i * hz * j / t))));
  let low = 0, high = 0;
  const sum = TOPS.map(() => 0), num = TOPS.map(() => 0), re = new Float64Array(size), im = new Float64Array(size), pw = new Float64Array(bins), x = new Float64Array(POLES), y = new Float64Array(POLES), r = new Float64Array(POLES + 1);
  for (let c = 0; c < at.length; c++) {
    if (c % 10 === 9) await new Promise(ok => setTimeout(ok)); // let the screen breathe
    re.fill(0); im.fill(0); for (let i = 0; i < n; i++) re[i] = d[at[c] + i] * fade[i];
    spread(re, im, cos, sin);
    for (let i = 0; i < bins; i++) pw[i] = (re[i] ** 2 + im[i] ** 2) * ((i * hz) ** 2 + 2500);
    for (let i = Math.ceil(1000 / hz); i * hz < 3000; i++) low += pw[i]; for (let i = Math.ceil(4600 / hz); i * hz < 5400; i++) high += pw[i];
    TOPS.forEach((top, k) => {
      for (let j = 0; j <= POLES; j++) { let s = 0; const l = lag[k][j]; for (let i = 0; i <= last[k]; i++) s += pw[i] * l[i]; r[j] = s; }
      if (!(r[0] > 0)) return;
      const p = peaks(r, top, x, y); if (p.length < 4) return;
      let s = 0; for (let i = 0; i < 4; i++) s += Math.min(CAP, ((Math.log(p[i][0] / top) - MID[i]) / WIDE[i]) ** 2) + SHARP * Math.min(CAP, ((Math.log(Math.min(3000, Math.max(20, p[i][1])) / top) - MID[i + 4]) / WIDE[i + 4]) ** 2);
      sum[k] += s; num[k]++;
    });
  }
  if (high < low * 3e-4) return 0; // a phone call or an old headset cuts off the top rungs
  const off = sum.map((s, k) => num[k] ? s / num[k] : 1e9), dips = TOPS.map((_, k) => k).filter(k => k && k < TOPS.length - 1 && TOPS[k] >= 4400 && TOPS[k] <= 6800 && off[k] <= off[k - 1] && off[k] <= off[k + 1]).sort((a, b) => off[a] - off[b]);
  if (!dips.length || (dips.length > 1 && off[dips[1]] < off[dips[0]] * 1.1)) return 0;
  return Math.round(TOPS[dips[0]] * Math.exp(lowest(off, dips[0])) / 5);
}
// The bottom of the curve through the lowest place and two on either side, as a log step from the lowest.
function lowest(off, k) {
  const p = [0, 0, 0, 0, 0], q = [0, 0, 0];
  for (let i = Math.max(0, k - 2); i <= Math.min(TOPS.length - 1, k + 2); i++) { const x = Math.log(TOPS[i] / TOPS[k]); for (let j = 0; j < 5; j++) p[j] += x ** j; for (let j = 0; j < 3; j++) q[j] += off[i] * x ** j; }
  const det = (a, b, c, d, e, f, g, h, i) => a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g), all = det(p[0], p[1], p[2], p[1], p[2], p[3], p[2], p[3], p[4]);
  const one = det(p[0], q[0], p[2], p[1], q[1], p[3], p[2], q[2], p[4]) / all, two = det(p[0], p[1], q[0], p[1], p[2], q[1], p[2], p[3], q[2]) / all;
  return two > 0 ? Math.max(-.06, Math.min(.06, -one / 2 / two)) : 0;
}
// How the sound is spread over notes (a fast Fourier transform, in place).
function spread(re, im, cos, sin) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let w = 2; w <= n; w *= 2) for (let i = 0, h = w / 2, s = n / w; i < n; i += w) for (let j = 0; j < h; j++) { const c = cos[j * s], z = -sin[j * s], a = i + j, b = a + h, u = re[b] * c - im[b] * z, v = re[b] * z + im[b] * c; re[b] = re[a] - u; im[b] = im[a] - v; re[a] += u; im[a] += v; }
}

// What's shown: 0 is the deepest and 100 the brightest, with 50 halfway between men's and women's usual spacing.
export const bright = spacing => Math.max(0, Math.min(100, Math.round(50 + 270 * Math.log(spacing / 1069))));
