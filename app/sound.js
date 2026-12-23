// Opening recorded sound, and putting a one-sided recording on both sides.
// With its clean-up turned off, Safari saves one microphone as stereo with nothing on the right
// (https://bugs.webkit.org/show_bug.cgi?id=281978). The file is kept as it was recorded, and mended when it's played.
export async function decode(buf, ...rates) {
  const Ctx = self.OfflineAudioContext || self.webkitOfflineAudioContext;
  for (const rate of [...rates, 44100]) { // older iPhones only take the last
    let x; try { x = new Ctx(1, 1, rate); } catch { continue; }
    return x.decodeAudioData(buf.slice(0));
  }
  throw new Error('no audio support');
}
// 'L' or 'R' if that's the only side with anything on it, otherwise ''.
export function sideOf(a) {
  if (a.numberOfChannels !== 2) return '';
  const [l, r] = [0, 1].map(c => { const d = a.getChannelData(c); let e = 0; for (let i = 0; i < d.length; i += 3) e += d[i] * d[i]; return Math.sqrt(e / Math.max(1, d.length / 3)); });
  return Math.max(l, r) < 1e-4 || Math.min(l, r) > .05 * Math.max(l, r) ? '' : l > r ? 'L' : 'R';
}
// The side that has the voice, as a file with a single channel. Those play in both ears.
export async function bothSides(buf, side) {
  const a = await decode(buf, 32000), d = a.getChannelData(side === 'R' ? 1 : 0), n = d.length * 2, v = new DataView(new ArrayBuffer(44 + n));
  const word = (at, s) => { for (let i = 0; i < s.length; i++) v.setUint8(at + i, s.charCodeAt(i)); };
  word(0, 'RIFF'); v.setUint32(4, 36 + n, true); word(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, a.sampleRate, true); v.setUint32(28, a.sampleRate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); word(36, 'data'); v.setUint32(40, n, true);
  for (let i = 0; i < d.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, d[i])) * 32767, true);
  return new Blob([v], { type: 'audio/wav' });
}
