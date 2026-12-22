// Pitch: how many times a second the voice repeats, worked out on this phone from the recording itself.
// The YIN method (de Cheveigné and Kawahara, 2002): slide each moment of sound along itself, and the shortest
// slide where it matches again is one beat of the voice. The answer is the middle value over the whole recording.
const LOW = 60, HIGH = 420, SURE = .25; // the range speech falls in, and how close a match has to be
const MOMENTS = 4500; // at most, spread over the recording, so a long one doesn't take longer

// The sound as one channel at about 8,000 readings a second, which is plenty for pitch.
async function read(buf) {
  const Ctx = self.OfflineAudioContext || self.webkitOfflineAudioContext;
  for (const rate of [8000, 44100]) { // older iPhones only take the second
    let x; try { x = new Ctx(1, 1, rate); } catch { continue; }
    const a = await x.decodeAudioData(buf.slice(0)), n = a.numberOfChannels, k = Math.max(1, Math.floor(a.sampleRate / 8000)), out = new Float32Array(Math.floor(a.length / k));
    for (let c = 0; c < n; c++) { const d = a.getChannelData(c); for (let i = 0; i < out.length; i++) { let s = 0; for (let j = 0; j < k; j++) s += d[i * k + j]; out[i] += s / k / n; } }
    return { d: out, rate: a.sampleRate / k };
  }
  throw new Error('no audio support');
}
const at = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];

// { hz, hzLo, hzHi }: the usual pitch, and the range it mostly stays in. All 0 if there's too little voice to tell.
export async function pitchOf(buf) {
  const { d, rate } = await read(buf), far = Math.ceil(rate / LOW), near = Math.floor(rate / HIGH), win = Math.round(rate * .032), size = win + far + 1;
  const hop = Math.max(Math.round(rate * .02), Math.ceil(d.length / MOMENTS)), spots = [];
  for (let i = 0; i + size < d.length; i += hop) { let e = 0; for (let j = 0; j < win; j++) e += d[i + j] ** 2; spots.push([i, Math.sqrt(e / win)]); }
  const loud = at(spots.map(s => s[1]).sort((a, b) => a - b), .95) * .1, diff = new Float32Array(far + 1), found = [];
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
    found.push(rate / (best + (bend > 0 ? (a - c) / 2 / bend : 0)));
  }
  // Less than about a second of clear voice says too little. Stray doubles and halves are left out.
  if (found.length * hop / rate < .8) return { hz: 0, hzLo: 0, hzHi: 0 };
  const mid = at(found.sort((a, b) => a - b), .5), l = found.filter(f => f > mid / 1.8 && f < mid * 1.8);
  return { hz: Math.round(at(l, .5)), hzLo: Math.round(at(l, .1)), hzHi: Math.round(at(l, .9)) };
}
