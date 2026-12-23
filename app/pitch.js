// Pitch: how many times a second the voice repeats, worked out on this phone from the recording itself.
// The YIN method (de Cheveigné and Kawahara, 2002): slide each moment of sound along itself, and the shortest
// slide where it matches again is one beat of the voice. The answer is the middle value over the whole recording.
import { decode, sideOf } from './sound.js';
import { resonance } from './resonance.js';
const LOW = 60, HIGH = 420, SURE = .25; // the range speech falls in, and how close a match has to be
const MOMENTS = 4500; // at most, spread over the recording, so a long one doesn't take longer

// The sound as one channel. Pitch needs about 8,000 readings a second, and resonance twice that.
async function read(buf, want) {
  const a = await decode(buf, want), side = sideOf(a), n = a.numberOfChannels, use = side ? [side === 'R' ? 1 : 0] : [...Array(n).keys()], k = Math.max(1, Math.floor(a.sampleRate / want)), out = new Float32Array(Math.floor(a.length / k));
  for (const c of use) { const d = a.getChannelData(c); for (let i = 0; i < out.length; i++) { let s = 0; for (let j = 0; j < k; j++) s += d[i * k + j]; out[i] += s / k / use.length; } }
  return { d: out, rate: a.sampleRate / k, side };
}
const at = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];

// { hz, hzLo, hzHi }: the usual pitch, and the range it mostly stays in. All 0 if there's too little voice to tell.
// res is the resonance (see resonance.js), and side says whether the sound is on one side only.
export async function voiceOf(buf) {
  const { d, rate, side } = await read(buf, 8000), far = Math.ceil(rate / LOW), near = Math.floor(rate / HIGH), win = Math.round(rate * .032), size = win + far + 1;
  const hop = Math.max(Math.round(rate * .02), Math.ceil(d.length / MOMENTS)), spots = [];
  for (let i = 0; i + size < d.length; i += hop) { let e = 0; for (let j = 0; j < win; j++) e += d[i + j] ** 2; spots.push([i, Math.sqrt(e / win)]); }
  const loud = at(spots.map(s => s[1]).sort((a, b) => a - b), .95) * .1, diff = new Float32Array(far + 1), found = [], times = [];
  let n = 0;
  for (const [i, e] of spots) {
    if (++n % 400 === 0) await new Promise(r => setTimeout(r)); // let the screen breathe
    if (e < loud || e < 1e-4) continue;
    let sum = 0, best = 0;
    diff[0] = 1;
    for (let t = 1; t <= far; t++) {
      let s = 0; for (let j = 0; j < win; j++) { const x = d[i + j] - d[i + j + t]; s += x * x; }
      sum += s; diff[t] = sum ? s * t / sum : 1;
    }
    for (let t = near; t < far; t++) if (diff[t] < SURE) { while (t + 1 < far && diff[t + 1] < diff[t]) t++; best = t; break; }
    if (!best) continue;
    const a = diff[best - 1], b = diff[best], c = diff[best + 1], bend = a - 2 * b + c;
    found.push(rate / (best + (bend > 0 ? (a - c) / 2 / bend : 0))); times.push((i + size / 2) / rate);
  }
  // Less than about a second of clear voice says too little. Stray doubles and halves are left out.
  if (found.length * hop / rate < .8) return { hz: 0, hzLo: 0, hzHi: 0, res: 0, side };
  let res = 0; if (times.length * hop / rate >= 4) { const w = await read(buf, 16000); res = await resonance(w.d, w.rate, times); }
  const mid = at(found.sort((a, b) => a - b), .5), l = found.filter(f => f > mid / 1.8 && f < mid * 1.8);
  return { hz: Math.round(at(l, .5)), hzLo: Math.round(at(l, .1)), hzHi: Math.round(at(l, .9)), res, side };
}
