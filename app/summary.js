// The summary for appointments: on screen, as text, and as a PDF.
import * as U from './util.js';
import { S, L, F, med, injMeds, pillMeds, vol, doseOn, nextChange, onSchedule, offSay, adherence, top, freqText, siteLong, LEVELS, wu, lu, sinceShot, rated, lastVisit, shareOrDownload } from './core.js';
import { measuresAll, rolling } from './views.js';
import { makePdf, wrap, width } from './pdf.js';
import { roomy } from './charts.js';
const { esc } = U;

// Periods the summary can cover. "start" also reaches back for the baseline taken before day 1.
function sumPeriod(k) {
  const t = U.today(), s = S.set.startDate, visit = lastVisit(t)?.date;
  if (k === 'visit' && visit) return { from: visit };
  if (k === '30' || k === '90') return { from: U.add(t, 1 - +k) };
  return s > t ? { from: U.add(t, -90), before: true } : { from: s, base: true };
}
const range = d => d.lo != null && d.hi != null ? `${d.lo} to ${d.hi}` : d.lo != null ? `${d.lo} or more` : `up to ${d.hi}`;
function buildSummary(k) {
  const { from, base, before } = sumPeriod(k);
  const s = S.set, t = U.today(), Y = d => U.fmt(d, { year: 1 }), inR = r => r.date >= from && r.date <= t;
  const oldest = (list, get) => list.filter(r => get(r) != null && r.date <= t).sort((a, b) => a.date.localeCompare(b.date));
  // first and latest value in the period; "since starting" uses the last value from before day 1 as the first
  const change = (list, get, unit) => {
    const all = oldest(list, get), a = base ? all.filter(r => r.date <= from).at(-1) || all.find(inR) : all.find(inR), z = all.filter(inR).at(-1);
    if (!a || !z) return a ? `${U.r1(get(a))} ${unit} (${U.fmt(a.date)})` : null;
    return a === z ? `${U.r1(get(z))} ${unit} (${U.fmt(z.date)})` : `${U.r1(get(a))} (${U.fmt(a.date)}) → ${U.r1(get(z))} ${unit} (${U.fmt(z.date)})`;
  };
  const secs = [], dn = U.diff(s.startDate, t);
  secs.push({ h: 'Overview', rows: [['Name', s.name || 'Not given'], ['Start date', `${Y(s.startDate)} (${dn >= 0 ? `day ${dn + 1}` : `in ${U.plural(-dn, 'day')}`})`], ['Period covered', before ? `Up to ${Y(t)}, before starting` : `${Y(from)} to ${Y(t)}`]] });
  secs.push({ h: 'Current medications', rows: s.meds.filter(m => m.active !== false).map(m => {
    if (m.kind !== 'injection') return [m.name, [m.strength, freqText(m).replace(/^./, c => c.toLowerCase()), m.perDose > 1 && `${m.perDose} per dose`].filter(Boolean).join(', ')];
    const { dose, interval } = doseOn(m), v = vol(m, dose), n = nextChange(m);
    return [m.name || 'Injection', `${dose ?? '?'} mg every ${interval} days${v != null ? ` (${v} mL of ${m.conc} mg/mL)` : ''}${n ? `, changing to ${n.dose} mg every ${n.interval} days on ${Y(n.date)}` : ''}`];
  }) });
  const regs = L('regimen').filter(inR);
  if (regs.length) secs.push({ h: 'Dose changes', rows: regs.reverse().map(r => [Y(r.date), `${med(r.medId)?.name || ''}: ${r.dose} mg every ${r.interval} days`]) });
  const inj = L('injection').filter(inR).reverse();
  if (inj.length) {
    const sch = onSchedule(inj), { ok, n } = sch, pain = U.avg(inj.map(r => r.pain).filter(v => v != null));
    const re = {}; inj.forEach(r => (r.reactions || []).forEach(x => re[x] = (re[x] || 0) + 1));
    secs.push({ h: 'Injections', rows: [['Logged', `${inj.length}, latest ${Y(inj.at(-1).date)}`], ['On schedule', n ? `${ok} of ${n} intervals${ok < n ? `, ${offSay(sch)}` : ''}` : 'One so far'], ['Sites', [...new Set(inj.map(r => siteLong(r.site)).filter(Boolean))].join(', ') || 'Not noted'], ['Average pain', pain != null ? `${U.r1(pain)} of 5` : 'Not noted'], ['Reactions', Object.entries(re).map(([k, v]) => v > 1 ? `${k} (${v} times)` : k).join(', ') || 'None noted']] });
  }
  const pills = pillMeds().filter(m => m.slots.length).map(m => { const a = adherence(m, from, t); return a && [m.name, [a.due && `${a.got} of ${a.due} doses ticked (${a.pct}%)`, a.off && `${U.plural(a.off, 'day')} with nothing logged${a.due ? ', left out' : ''}`].filter(Boolean).join('. ')]; }).filter(Boolean);
  if (pills.length) secs.push({ h: 'Pills', rows: pills });
  // labs: every result in the period, plus the last one before it for comparison
  const labs = L('lab').filter(r => r.date <= t).reverse();
  const lrows = s.labs.map(d => {
    const all = labs.filter(r => r.vals?.[d.k] != null), i = all.findIndex(inR), a = i < 0 ? all.slice(-1) : all.slice(Math.max(0, i - 1));
    const tgt = d.lo != null || d.hi != null ? `. Target ${range(d)}` : '';
    return a.length ? [`${d.l} (${d.u})`, a.map(r => `${r.vals[d.k]} on ${Y(r.date)}${r.date <= s.startDate ? ', before starting' : `${sinceShot(r.date) ? `, ${sinceShot(r.date).text}` : ''}${r.timing ? ` (${r.timing})` : ''}`}`).join(' → ') + tgt] : null;
  }).filter(Boolean);
  // for the PDF: a column for each blood draw, the first and the latest three
  const used = labs.filter(r => inR(r) || r === labs.filter(x => x.date < from).at(-1)), cols = used.length > 4 ? [used[0], ...used.slice(-3)] : used;
  const when = r => r.date <= s.startDate ? 'before starting' : [sinceShot(r.date)?.text, r.timing && `(${r.timing})`].filter(Boolean).join(' ');
  if (lrows.length) secs.push({ h: 'Lab results', rows: lrows, labs: cols.length ? { cols: cols.map(r => [Y(r.date), when(r)]), rows: s.labs.filter(d => cols.some(r => r.vals?.[d.k] != null)).map(d => ({ l: d.l, u: d.u, target: d.lo != null || d.hi != null ? range(d) : '', v: cols.map(r => { const v = r.vals?.[d.k]; return v == null ? null : [v, d.lo != null && v < d.lo ? 'below' : d.hi != null && v > d.hi ? 'above' : '']; }) })) } : null });
  const cis = L('checkin').filter(inR);
  if (cis.length) {
    const len = U.diff(from, t) + 1, pf = base ? '' : U.add(from, -len), prev = L('checkin').filter(r => r.date >= pf && r.date < from);
    secs.push({ h: `Mood and wellbeing (${U.plural(cis.length, 'check-in')}, scale of 1 to 5)`, rows: s.scales.map(x => {
      const a = U.avg(cis.map(c => c.scales?.[x.k]).filter(v => v != null)); if (a == null) return null;
      const b = U.avg(prev.map(c => c.scales?.[x.k]).filter(v => v != null));
      return [x.l, `${U.r1(a)}${b != null ? ` (${base ? 'before starting' : 'previous period'} ${U.r1(b)})` : ''}`];
    }).filter(Boolean) });
    const sym = {}; cis.forEach(c => (c.symptoms || []).forEach(y => sym[y] = (sym[y] || 0) + 1));
    const sy = Object.entries(sym).sort((a, b) => b[1] - a[1]);
    if (sy.length) secs.push({ h: 'Symptoms reported', rows: sy.map(([k, v]) => [k, `${v} of ${U.plural(cis.length, 'check-in')}`]) });
  }
  const body = [], hl = L('health').filter(inR), row = (k, v) => v && body.push([k, v]);
  row('Weight', change([...L('checkin'), ...L('health'), ...L('weekly')], r => r.weight ?? r.meas?.weight, wu()));
  const bp = [...cis, ...hl].filter(c => c.sys != null), dia = bp.filter(c => c.dia != null);
  if (bp.length) row('Blood pressure', `average ${Math.round(U.avg(bp.map(c => c.sys)))}/${dia.length ? Math.round(U.avg(dia.map(c => c.dia))) : '?'} (${U.plural(bp.length, 'reading')}, lowest top number ${Math.min(...bp.map(c => c.sys))})`);
  const hrs = hl.filter(h => h.hr != null), sls = hl.filter(h => h.sleep != null);
  if (hrs.length) row('Resting heart rate', `average ${Math.round(U.avg(hrs.map(h => h.hr)))} bpm (${U.plural(hrs.length, 'day')}, Apple Health)`);
  if (sls.length) row('Sleep', `average ${U.r1(U.avg(sls.map(h => h.sleep)))} hours a night (${U.plural(sls.length, 'night')}, Apple Health)`);
  for (const m of s.measures) row(m.l, change(L('weekly'), r => r.meas?.[m.k], lu()));
  if (body.length) secs.push({ h: 'Body', rows: body });
  const lw = rated().find(inR);
  if (lw) { const ch = s.areas.filter(a => lw.areas?.[a.k]?.lvl > 0).map(a => [a.l, `${LEVELS[lw.areas[a.k].lvl]}${lw.areas[a.k].note ? ': ' + lw.areas[a.k].note : ''}`]); if (ch.length) secs.push({ h: `Changes noticed (as of ${U.fmt(lw.date)})`, rows: ch }); }
  const qs = L('question').filter(q => !q.done).reverse();
  if (qs.length) secs.push({ h: 'Questions', rows: qs.map((q, i) => [`${i + 1}.`, q.text]) });
  return secs;
}
export function vSummary() {
  const t = U.today(), visit = lastVisit(t);
  const opts = [['start', S.set.startDate > t ? 'Everything so far' : 'Since starting, with baseline'], ...(visit ? [['visit', `Since last visit (${U.fmt(visit.date)})`]] : []), ['30', 'Last 30 days'], ['90', 'Last 90 days']];
  const k = opts.some(o => o[0] === S.ui.sumFrom) ? S.ui.sumFrom : visit ? 'visit' : 'start';
  const secs = buildSummary(k);
  S.ui.sum = { secs, k };
  S.ui.sumText = secs.map(x => `${x.h.toUpperCase()}\n${x.rows.map(([k, v]) => `- ${k}: ${v}`).join('\n')}`).join('\n\n');
  return `${top('Doctor summary', 'more')}
    <div class="wrap">
      <div class="noprint stack" style="margin-top:12px"><a class="lnk out" href="#visit">Just the essentials, on one page</a>${F.sel('sumfrom', 'Covering', opts, k, 'data-sum')}
        <button class="btn wide" data-a="pdf">Share as a PDF</button><button class="btn soft wide" data-a="copysum" style="margin-top:10px">Copy as text</button></div>
      <div class="sum">${secs.map(x => `<h2>${esc(x.h)}</h2><table>${x.rows.map(([k, v]) => `<tr><th scope="row">${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</table>`).join('')}
      <p class="xs mut" style="margin-top:16px">Self-reported in Bloom on ${U.fmt(t, { year: 1 })}.</p></div>
    </div>`;
}

// ---------- as a PDF ----------
// Up to four small charts: the lab results with the most history, then mood, weight and blood pressure.
function chartList(k) {
  const all = measuresAll(), { from, base } = sumPeriod(k), x0 = base ? 0 : U.ms(from), cut = m => ({ ...m, pts: m.pts.filter(p => p[0] >= x0), two: m.two?.filter(p => p[0] >= x0) });
  const labs = all.filter(m => m.lab).map(cut).filter(m => m.pts.length > 2).sort((a, b) => b.pts.length - a.pts.length).slice(0, 2);
  return [...labs, ...['s:mood', 'weight', 'bp'].map(q => all.find(m => m.k === q)).filter(Boolean).map(cut).filter(m => m.pts.length > 5)].slice(0, 4);
}
export function summaryPdf({ secs, k, brief, file = 'summary' } = S.ui.sum) {
  const s = S.set, metric = s.units === 'metric', [W, H] = metric ? [595, 842] : [612, 792], M = 50, IN = W - 2 * M, LAB = 158, INK = '#0f1311', MUT = '#55625b', GREEN = '#006747', LINE = '#d5ddd9';
  const info = Object.fromEntries(secs[0].rows), d = makePdf({ w: W, h: H, title: s.name ? `Summary for ${s.name}` : 'Health summary' });
  let y = 0;
  const page = () => { d.page(); y = M + 6; }, room = n => { if (y + n > H - M - 14) page(); };
  const head = (h, first = 24) => { room(34 + first); y += 26; d.text(M, y, h, { size: 13, bold: true, color: GREEN }); y += 7; d.line([[M, y], [W - M, y]], { width: 1, color: GREEN }); };
  const size = (a, b, lab = LAB) => { const l = wrap(a, lab - 12, 10), r = wrap(b, IN - lab, 10); return [l, r, Math.max(l.length, r.length) * 13.5 + 8]; };
  const row = (a, b, i, lab = LAB) => {
    const [l, r, ht] = size(a, b, lab);
    room(ht); if (i && y > M + 6) d.line([[M, y], [W - M, y]], { width: .6, color: LINE });
    l.forEach((t, j) => d.text(M, y + 14 + j * 13.5, t, { color: MUT })); r.forEach((t, j) => d.text(M + lab, y + 14 + j * 13.5, t)); y += ht;
  };
  page();
  y += 14; d.text(M, y, s.name ? `Summary for ${s.name}` : 'Health summary', { size: 21, bold: true });
  y += 18; d.text(M, y, `Self-reported in a personal journal. Made on ${U.fmt(U.today(), { year: 1 })}.`, { color: MUT });
  y += 14; d.text(M, y, `Covers ${info['Period covered'].replace(/^U/, 'u')}. Start date ${info['Start date'].replace(' (', ', ').replace(')', '')}.`, { color: MUT });
  // what a visit usually needs first: questions, medicines and labs
  const first = ['Questions', 'Current medications', 'Dose changes', 'Lab results'], rank = x => (first.indexOf(x.h) + 1) || 9, list = secs.slice(1).map((x, i) => [x, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map(x => x[0]);
  let charts = brief ? [] : chartList(k);
  const drawCharts = () => {
    if (!charts.length) return;
    head('Over time', 140);
    const gap = 26, cw = (IN - gap) / 2, ch = 96;
    charts.forEach((m, i) => {
      if (i % 2 === 0) { if (i) y += ch + 46; room(ch + 46); }
      const x = M + (i % 2) * (cw + gap), t = y + 34, pts = m.smooth ? rolling(m.pts) : m.pts, all = [...pts, ...(m.two || [])].map(p => p[1]);
      let lo = m.scale ? 1 : Math.min(...all), hi = m.scale ? 5 : Math.max(...all); if (!m.scale) [lo, hi] = roomy(lo, hi, m.span); if (hi === lo) { lo -= 1; hi += 1; }
      const x0 = pts[0][0], x1 = Math.max(pts.at(-1)[0], x0 + 864e5), lab = m.scale ? [m.scale.lo || '1', m.scale.hi || '5'] : [lo, hi].map(v => String(m.round ? Math.round(v) : U.r1(v))), lw = Math.max(...lab.map(q => width(q, 8))) + 8;
      const X = v => x + lw + (v - x0) / (x1 - x0) * (cw - lw - 4), Y = v => t + (hi - v) / (hi - lo) * ch, day = v => U.fmt(U.ymd(new Date(v)));
      d.text(x, y + 18, `${m.l}${m.two ? ', top and bottom number' : m.unit ? ` (${m.unit})` : ''}`, { bold: true });
      for (const [j, v] of [lo, hi].entries()) { d.line([[x + lw, Y(v)], [x + cw, Y(v)]], { width: .6, color: LINE }); d.text(x, Y(v) + 3, lab[j], { size: 8, color: MUT }); }
      d.line(pts.map(p => [X(p[0]), Y(p[1])]), { width: 1.6, color: GREEN }); if (m.two?.length) d.line(m.two.map(p => [X(p[0]), Y(p[1])]), { width: 1.6, color: GREEN, dash: '1 3' });
      if (pts.length < 13) for (const p of pts) d.dot(X(p[0]), Y(p[1]), 2.4, GREEN); else d.dot(X(pts.at(-1)[0]), Y(pts.at(-1)[1]), 2.6, GREEN);
      d.text(x + lw, t + ch + 12, day(x0), { size: 8, color: MUT }); d.text(x + cw, t + ch + 12, day(pts.at(-1)[0]), { size: 8, color: MUT, align: 'right' });
    });
    y += ch + 50;
    if (charts.some(m => m.smooth)) y += 12, d.text(M, y, 'Mood is a 7-day average on a scale of 1 to 5.', { size: 8.5, color: MUT }), y += 4;
    charts = [];
  };
  for (const x of list) {
    if (rank(x) === 9) drawCharts();
    // short sections stay in one piece
    const lab = x.h === 'Questions' ? 24 : LAB;
    if (!x.labs) { const all = x.rows.reduce((n, [a, b]) => n + size(a, b, lab)[2], 0); head(x.h, all < 170 ? all : 60); x.rows.forEach(([a, b], i) => row(a, b, i, lab)); continue; }
    // labs as a table, one column for each blood draw
    const { cols, rows } = x.labs, tg = rows.some(r => r.target), cw = (IN - LAB - (tg ? 84 : 0)) / Math.max(cols.length, 2), sub = cols.map(c => wrap(c[1], cw - 8, 8)), hh = 18 + Math.max(...sub.map(l => c0(l))) * 10;
    const all = hh + 6 + rows.length * 22; head(x.h, all < H / 2 ? all : hh + 28);
    cols.forEach((c, i) => { d.text(M + LAB + i * cw, y + 14, c[0], { size: 9.5, bold: true }); sub[i].forEach((t, j) => d.text(M + LAB + i * cw, y + 25 + j * 10, t, { size: 8, color: MUT })); });
    if (tg) d.text(W - M, y + 14, 'Target', { size: 9.5, bold: true, align: 'right' });
    y += hh + 6;
    for (const r of rows) {
      room(22); d.line([[M, y], [W - M, y]], { width: .6, color: LINE });
      const l = wrap(`${r.l} (${r.u})`, LAB - 12, 10); l.forEach((t, j) => d.text(M, y + 14 + j * 13, t, { color: MUT }));
      r.v.forEach((v, i) => { if (!v) return; d.text(M + LAB + i * cw, y + 14, v[0], { bold: true }); if (v[1]) d.text(M + LAB + i * cw + width(v[0], 10, true) + 5, y + 14, v[1], { size: 8.5, color: '#a83a00' }); });
      if (r.target) d.text(W - M, y + 14, r.target, { size: 9.5, color: MUT, align: 'right' });
      y += 8 + l.length * 13.5;
    }
  }
  drawCharts();
  d.pages.forEach((_, i) => { d.on(i).text(M, H - 30, 'Self-reported. Not a medical record.', { size: 8, color: MUT }).text(W - M, H - 30, `Page ${i + 1} of ${d.pages.length}`, { size: 8, color: MUT, align: 'right' }); });
  return new File([d.blob()], `${file}-${U.today()}.pdf`, { type: 'application/pdf' });
}
const c0 = l => l.length === 1 && !l[0] ? 0 : l.length;
export const sharePdf = () => shareOrDownload(summaryPdf());
