// Choosing what to track: mood scales, symptoms, body changes and measurements. Every item has a key its entries are
// stored under, so renaming one keeps its history. One that's taken off keeps its entries and can be put back.
import * as U from './util.js';
import { S, L, DEF, everyWeek, commit, sheet, toast, rerender } from './core.js';
const { $, $$, esc } = U;

// type: the entries it's in. in: where in them. goal: how a goal refers to it.
const KIND = {
  scales: { t: 'Mood and mind scales', one: 'scale', type: 'checkin', in: 'scales', goal: 's:' },
  symptoms: { t: 'Symptoms', one: 'symptom', type: 'checkin' },
  areas: { t: 'Body changes', one: 'change', type: 'weekly', in: 'areas' },
  measures: { t: 'Measurements', one: 'measurement', type: 'weekly', in: 'meas', goal: 'm:' }
};
const EARLIER = 'An earlier one', same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
// Symptoms are stored by name, so for them the name is the key.
const byName = l => ({ k: l, l }), listOf = key => key === 'symptoms' ? S.set.symptoms.map(byName) : S.set[key];
// The days each key has entries on.
function daysOf(key) {
  const c = KIND[key], out = new Map(), add = (k, d) => out.set(k, (out.get(k) || new Set()).add(d));
  for (const r of L(c.type)) {
    if (key === 'symptoms') for (const s of r.symptoms || []) add(s, r.date);
    else for (const [k, v] of Object.entries(r[c.in] || {})) if (v != null && k !== 'weight') add(k, r.date);
  }
  return out;
}
// Everything that was tracked before or comes with Bloom, but isn't on the list now.
function away(key, have) {
  const n = daysOf(key), known = [...(S.set.gone?.[key] || []), ...(key === 'symptoms' ? DEF().symptoms.map(byName) : DEF()[key])], out = new Map();
  for (const x of known) if (!have.has(x.k) && !out.has(x.k)) out.set(x.k, x);
  for (const k of n.keys()) if (!have.has(k) && !out.has(k)) out.set(k, { k, l: key === 'symptoms' ? k : EARLIER });
  return [...out.values()].map(x => ({ ...x, days: n.get(x.k) || new Set() })).sort((a, b) => b.days.size - a.days.size);
}
// Labs have a form of their own, but a test that's added again picks up where it left off in the same way.
export const labKey = l => [...(S.set.gone?.labs || []), ...DEF().labs].find(x => same(x.l, l) && !S.set.labs.some(y => y.k === x.k))?.k;
// Remember the names of what's leaving a list.
export function retire(d, key, now) {
  const left = d[key].filter(x => !now.some(y => y.k === x.k)), before = (d.gone?.[key] || []).filter(x => ![...left, ...now].some(y => y.k === x.k));
  if (left.length || d.gone?.[key]) d.gone = { ...d.gone, [key]: [...before, ...left] };
}

const OFTEN = on => on ? 'Weekly' : 'Monthly';
const PATH = { up: 'M12 19V5M6 11l6-6 6 6', off: 'M6 6l12 12M18 6 6 18' };
const btn = (k, say) => `<button type="button" data-do="${k}" aria-label="${esc(say)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${PATH[k]}"/></svg></button>`;
export function custForm(key) {
  const c = KIND[key], scale = key === 'scales', tape = key === 'measures', n = daysOf(key), has = k => n.get(k)?.size || 0;
  const row = (x, join = '') => `<div class="trk" data-k="${esc(x.k)}"><div class="tl"><input class="f" name="l" value="${esc(x.l)}" aria-label="Name" autocomplete="off" maxlength="60">${tape ? `<button type="button" class="lnk" data-do="wk" aria-label="${OFTEN(everyWeek(x))}, ${esc(x.l || 'new one')}. Change">${OFTEN(everyWeek(x))}</button>` : ''}${btn('up', `Move ${x.l || 'this'} up`)}${btn('off', `Take ${x.l || 'this'} off the list`)}</div>
      ${scale ? `<div class="grid2"><label class="f"><span>1 means</span><input name="lo" value="${esc(x.lo)}" autocomplete="off" maxlength="24"></label><label class="f"><span>5 means</span><input name="hi" value="${esc(x.hi)}" autocomplete="off" maxlength="24"></label></div>` : ''}${join}</div>`;
  const read = f => $$('.trk', f).map(e => { const v = q => $(`[name=${q}]`, e)?.value.trim() || ''; return { k: e.dataset.k, l: v('l'), lo: v('lo'), hi: v('hi'), join: v('join'), wk: $('[data-do=wk]', e)?.textContent === OFTEN(true), set: 'wk' in e.dataset }; }).filter(x => x.l);

  sheet(c.t, `<p class="hint">Change a name and its history stays with it. To track something different, add a new one.${tape ? ' Monthly ones only come up in every fourth body check.' : ''}</p>
    <div id="trows">${listOf(key).map(x => row(x)).join('')}</div>
    <button type="button" class="btn soft wide" id="tadd" style="margin-top:14px">Add a ${c.one}</button>
    <div id="tgone"></div>`, async (fd, f) => {
    const rows = read(f), main = rows.filter(x => !x.join), twin = main.find((x, i) => main.findIndex(y => same(x.l, y.l)) < i);
    if (twin) { toast(`"${twin.l}" is on the list twice`); return false; }
    await commit(() => {
      const was = listOf(key), old = away(key, new Set(rows.map(x => x.k)));
      // A new one with a name that was tracked before gets its old history back.
      for (const x of main) x.k ||= key === 'symptoms' ? x.l : old.find(o => o.l !== EARLIER && same(o.l, x.l))?.k || 'c' + U.uid();
      const moves = new Map(rows.filter(x => x.join).map(x => [x.k, x.join])), changed = new Map();
      const edit = r => { if (!changed.has(r.id)) changed.set(r.id, structuredClone(r)); return changed.get(r.id); };
      if (key === 'symptoms') {
        for (const x of main) if (x.k !== x.l) moves.set(x.k, x.l);
        for (const r of L(c.type)) if (r.symptoms?.some(s => moves.has(s))) edit(r).symptoms = [...new Set(r.symptoms.map(s => moves.get(s) ?? s))];
      } else for (const [a, b] of moves) {
        for (const r of L(c.type)) if (r[c.in]?.[a] != null && r[c.in][b] == null) { const v = edit(r)[c.in]; v[b] = v[a]; delete v[a]; }
        if (c.goal) for (const g of L('goal')) if (g.metric === c.goal + a) edit(g).metric = c.goal + b;
      }
      return {
        put: [...changed.values()], set: d => {
          if (key === 'symptoms') { d.symptoms = main.map(x => x.l); return; }
          const list = main.map(x => { const o = was.find(y => y.k === x.k) || old.find(y => y.k === x.k); return { k: x.k, l: x.l, ...(scale ? { lo: x.lo, hi: x.hi, good: o?.good ?? 0 } : {}), ...(x.set ? { wk: x.wk } : o?.wk != null ? { wk: o.wk } : {}) }; });
          retire(d, key, list); d[key] = list;
        }
      };
    });
    rerender(); toast('Saved');
  }, {
    init: f => {
      const box = $('#trows', f), rows = () => $$('.trk', f), keys = () => new Set(rows().map(e => e.dataset.k));
      const chips = a => `<div class="chips">${a.map(x => `<button type="button" class="chip" data-back="${esc(x.k)}">${esc(x.l)}${x.days.size ? `, ${U.plural(x.days.size, 'entry', 'entries')}` : ''}</button>`).join('')}</div>`;
      const draw = () => {
        const l = away(key, keys()), kept = l.filter(x => x.days.size), rest = l.filter(x => !x.days.size);
        $('#tgone', f).innerHTML = (kept.length ? `<section class="sec"><h2>Not on the list now</h2><p class="hint" style="margin:0 0 10px">Everything you logged is kept. Tap one to put it back.</p>${chips(kept)}</section>` : '')
          + (rest.length ? `<section class="sec"><h2>More to choose from</h2>${chips(rest)}</section>` : '');
      };
      // One that comes back with history can also be joined to one you've added since, as long as no day has both.
      const back = x => {
        const near = key === 'symptoms' || !x.days.size ? [] : rows().filter(e => { const k = e.dataset.k; return k && (/^c/.test(k) || !has(k)) && ![...(n.get(k) || [])].some(d => x.days.has(d)); });
        box.insertAdjacentHTML('beforeend', row(x, near.length ? `<label class="f"><span>Its ${U.plural(x.days.size, 'entry', 'entries')}</span><select name="join"><option value="">Keep apart</option>${near.map(e => `<option value="${esc(e.dataset.k)}">Join with ${esc($('[name=l]', e).value)}</option>`).join('')}</select></label>` : ''));
      };
      const last = () => { const e = rows().at(-1); $('input', e).focus({ preventScroll: true }); e.scrollIntoView({ block: 'center' }); };
      f.addEventListener('click', e => {
        const b = e.target.closest('button'), r = b?.closest('.trk'); if (!b) return;
        if (b.id === 'tadd') { box.insertAdjacentHTML('beforeend', row({ k: '', l: '', lo: '', hi: '' })); last(); }
        else if (b.dataset.do === 'up') { const p = r.previousElementSibling; if (p) { p.before(r); b.focus({ preventScroll: true }); r.scrollIntoView({ block: 'nearest' }); } }
        else if (b.dataset.do === 'wk') { const w = OFTEN(b.textContent !== OFTEN(true)); b.setAttribute('aria-label', `${w}, ${$('[name=l]', r).value || 'new one'}. Change`); b.textContent = w; r.dataset.wk = ''; }
        else if (b.dataset.do === 'off') { const next = $('[data-do=off]', r.nextElementSibling || r.previousElementSibling || box); box.removeChild(r); draw(); (next || $('#tadd', f)).focus({ preventScroll: true }); }
        else if (b.dataset.back) { back(away(key, keys()).find(x => x.k === b.dataset.back)); draw(); last(); }
      });
      draw();
    }
  });
}
