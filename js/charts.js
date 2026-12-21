// Tiny SVG line chart. series: [{color, pts:[[timeMs, value]], faint, label}]
export const C = { em: '#00a86b', rose: '#e0507a', ink: 'var(--ink)', gold: '#c98a00', blue: '#2f6fdf' };

export function lineChart(el, series, o = {}) {
  const all = series.flatMap(s => s.pts);
  if (!all.length) { el.innerHTML = `<p class="empty">${o.empty || 'Nothing logged yet.'}</p>`; return; }
  const W = Math.max(260, el.clientWidth || 320), H = o.h || 180;
  const P = { l: 40, r: 14, t: 12, b: 26 };
  let x0 = o.x0 ?? Math.min(...all.map(p => p[0]));
  let x1 = o.x1 ?? Math.max(...all.map(p => p[0]));
  if (x1 <= x0) { x0 -= 3 * 864e5; x1 += 3 * 864e5; }
  const ys = all.map(p => p[1]);
  if (o.band) o.band.forEach(v => v != null && ys.push(v));
  let y0 = o.min ?? Math.min(...ys), y1 = o.max ?? Math.max(...ys);
  if (y1 === y0) { y0 -= 1; y1 += 1; }
  const padY = (y1 - y0) * 0.12;
  if (o.min == null) y0 -= padY;
  if (o.max == null) y1 += padY;
  const X = t => P.l + (t - x0) / (x1 - x0) * (W - P.l - P.r);
  const Y = v => P.t + (1 - (v - y0) / (y1 - y0)) * (H - P.t - P.b);
  const f = o.fmt || (v => Math.abs(v) >= 100 ? Math.round(v) : +v.toFixed(1));
  let g = '';

  if (o.band && (o.band[0] != null || o.band[1] != null)) {
    const top = Y(o.band[1] ?? y1), bot = Y(o.band[0] ?? y0);
    g += `<rect x="${P.l}" y="${top}" width="${W - P.l - P.r}" height="${Math.max(0, bot - top)}" fill="${C.em}" opacity=".12"/>`;
    g += `<text x="${W - P.r}" y="${top + 13}" text-anchor="end" class="cl" fill="${C.em}">target</text>`;
  }
  const yt = o.ticks || [0, 1, 2, 3].map(i => y0 + (y1 - y0) * i / 3);
  for (const v of yt) {
    g += `<line x1="${P.l}" x2="${W - P.r}" y1="${Y(v)}" y2="${Y(v)}" class="grid"/>`;
    g += `<text x="${P.l - 6}" y="${Y(v) + 4}" text-anchor="end" class="cl">${o.tickLabels ? o.tickLabels[v] ?? '' : f(v)}</text>`;
  }
  const nx = W < 400 ? 3 : 4;
  for (let i = 0; i < nx; i++) {
    const t = x0 + (x1 - x0) * i / (nx - 1);
    const lab = new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    g += `<text x="${X(t)}" y="${H - 6}" text-anchor="${i === 0 ? 'start' : i === nx - 1 ? 'end' : 'middle'}" class="cl">${lab}</text>`;
  }
  for (const s of series) {
    const pts = [...s.pts].sort((a, b) => a[0] - b[0]);
    if (!pts.length) continue;
    if (!s.faint && pts.length > 1) {
      let d = '';
      pts.forEach((p, i) => {
        if (i === 0) d += `M${X(p[0])},${Y(p[1])}`;
        else if (o.step) d += `H${X(p[0])}V${Y(p[1])}`;
        else d += `L${X(p[0])},${Y(p[1])}`;
      });
      if (o.step && o.x1) d += `H${X(o.x1)}`;
      g += `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>`;
    }
    if (s.faint || (pts.length <= 40 && !s.nodots)) {
      for (const p of pts) g += `<circle cx="${X(p[0])}" cy="${Y(p[1])}" r="${s.faint ? 2.5 : 3.5}" fill="${s.color}" opacity="${s.faint ? .3 : 1}"/>`;
    }
  }
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${o.label || 'chart'}">${g}</svg>`;
}
