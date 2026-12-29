// Shared state, defaults, storage helpers, form builders and the bottom sheet.
import { DB } from './db.js';
import * as U from './util.js';
const { $, $$, esc } = U;

export const S = { set: null, recs: [], urls: new Map(), ui: {} };

export const ALL_SITES = ['L thigh', 'R thigh', 'L ventrogluteal', 'R ventrogluteal', 'L dorsogluteal', 'R dorsogluteal', 'L deltoid', 'R deltoid', 'L abdomen', 'R abdomen'];
export const INJ_NAMES = ['Estradiol valerate', 'Estradiol cypionate', 'Estradiol enanthate', 'Testosterone cypionate', 'Testosterone enanthate'];
export const FREQ = [[0, 'As needed'], [1, 'Once a day'], [2, 'Twice a day'], [3, 'Three times a day'], [7, 'Days of the week']];
export const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const SLOTS = { 0: [], 1: ['Daily'], 2: ['Morning', 'Evening'], 3: ['Morning', 'Midday', 'Evening'] };
export const LEVELS = ['None', 'Slight', 'Noticeable', 'Big'];
export const POSES = [
  { k: 'front', l: 'Front', tip: 'Stand straight, arms a little away from your body, feet hip-width apart.' },
  { k: 'left', l: 'Left side', tip: 'Turn so your left side faces the camera. Arms relaxed.' },
  { k: 'right', l: 'Right side', tip: 'Turn so your right side faces the camera. Arms relaxed.' },
  { k: 'back', l: 'Back', tip: 'Face away from the camera, same stance as the front photo.' },
  { k: 'face', l: 'Face', tip: 'Straight on, neutral expression, hair back if you can.' },
  { k: 'profile', l: 'Face profile', tip: 'Side view of your face, chin level.' },
  { k: 'hairline', l: 'Hairline', tip: 'Hair pulled back, phone level with your forehead.' },
  { k: 'crown', l: 'Crown', tip: 'Part your hair the same way. Set a timer and hold the phone above your head, or ask someone.' },
  { k: 'chest', l: 'Chest', tip: 'Same height and distance each time, arms at your sides.' },
  { k: 'other', l: 'Other', tip: 'Anything else you want to remember: an outfit, a look, a moment.' }
];
export const HAIR = ['hairline', 'crown']; // for hair regrowth, taken on their own
// A support line answered by trans people. Number, hours and policy from translifeline.org/hotline, checked December 2026.
export const TALK = { name: 'Trans Lifeline', tel: '+18775658860', show: '877-565-8860', canada: '877-330-6366', when: 'weekdays from 1 to 9 PM Eastern' };
export const poseName = k => POSES.find(p => p.k === k)?.l || 'Photo';

// Words for each step of the built-in scales. A scale you've renamed falls back to its two end words.
export const WORDS = {
  mood: ['Low', 'A bit low', 'Okay', 'Good', 'Great'], energy: ['Drained', 'Tired', 'Steady', 'Good', 'Energized'], anxiety: ['Calm', 'A little', 'Some', 'A lot', 'Very anxious'],
  sleep: ['Poor', 'Light', 'Okay', 'Good', 'Restful'], dysphoria: ['None', 'A little', 'Some', 'A lot', 'Intense'], euphoria: ['None', 'A little', 'Some', 'A lot', 'Glowing'],
  body: ['Not at all', 'A little', 'Somewhat', 'Mostly', 'Completely'], libido: ['None', 'Low', 'Some', 'Fairly high', 'High'], focus: ['Foggy', 'Patchy', 'Okay', 'Clear', 'Sharp'],
  sensitivity: ['Muted', 'A little', 'Some', 'Tender', 'Very tender'], irritability: ['Patient', 'A little short', 'On edge', 'Irritable', 'Short-fused']
};
export const word = (x, v) => { const w = WORDS[x.k]; return w && w[0] === x.lo && w[4] === x.hi ? w[v - 1] : v <= 1 && x.lo ? x.lo : v >= 5 && x.hi ? x.hi : `${v} of 5`; };
// What each spot is called, and how to find it. Handouts and clinics use the longer names, so summaries do too.
export const SITES = {
  thigh: { name: 'thigh', title: 'Thigh', how: 'The outer side of your thigh, in the middle third between hip and knee.' },
  ventrogluteal: { name: 'hip', title: 'Hip', how: "The side of your hip, called ventrogluteal. It's hard to reach on your own, so many guides say to have someone help." },
  dorsogluteal: { name: 'buttock', title: 'Buttock', how: 'The upper, outer part of your buttock, called dorsogluteal. A large nerve runs near it, so ask your provider before using this one.' },
  deltoid: { name: 'upper arm', title: 'Upper arm', how: 'The muscle at the top of your arm, called the deltoid. Skip it if the muscle is small or hard to feel.' },
  abdomen: { name: 'belly', title: 'Belly', how: 'For shots under the skin, not into a muscle. Stay away from your belly button.' }
};
export const siteKind = s => (s || '').slice(2);
const side = s => (s || '').replace(/^L /, 'left ').replace(/^R /, 'right ');
export const siteName = s => { const k = SITES[siteKind(s)]; return k ? side(s.slice(0, 2) + k.name) : side(s); };
export const siteLong = s => { const k = siteKind(s), n = SITES[k]?.name; return !n || n === k ? siteName(s) : `${siteName(s)} (${k})`; };
export const cap = s => String(s ?? '').replace(/^./, c => c.toUpperCase());

const svg = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
export const ICON = {
  tick: svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
  injection: svg('<path d="M17.5 2.5l4 4M19.5 4.5L16 8M13 5l6 6M14.8 6.8L6.5 15v2.5H9l8.2-8.3M6.5 17.5L2.5 21.5M11.5 10l2 2M9 12.5l2 2"/>'),
  checkin: svg('<circle cx="12" cy="12" r="9"/><path d="M8.5 14.5c1.8 2.2 5.2 2.2 7 0M9 9.5v.6M15 9.5v.6"/>'),
  weekly: svg('<rect x="2" y="8" width="20" height="8.5" rx="2"/><path d="M6 8v3M10 8v4.5M14 8v3M18 8v4.5"/>'),
  lab: svg('<path d="M9 3h6M10 3v6.5L5 18.2A2 2 0 0 0 6.7 21h10.6a2 2 0 0 0 1.7-2.8L14 9.5V3M7.7 14.5h8.6"/>'),
  appt: svg('<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 2.5V6.5M16 2.5V6.5"/>'),
  first: svg('<path d="M12 3.5l2.5 5.3 5.8.7-4.3 4 1.1 5.7L12 16.4l-5.1 2.8L8 13.5l-4.3-4 5.8-.7z"/>'),
  regimen: svg('<path d="M4 7.5h9M18 7.5h2M4 16.5h2M11 16.5h9"/><circle cx="15.5" cy="7.5" r="2.5"/><circle cx="8.5" cy="16.5" r="2.5"/>'),
  question: svg('<path d="M4 5.5h16v11h-8.5L7 20.5v-4H4z"/><path d="M10.2 9.4a1.9 1.9 0 1 1 2.5 1.9c-.5.2-.7.5-.7 1M12 14v.1"/>'),
  goal: svg('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4.6"/><circle cx="12" cy="12" r=".6"/>'),
  letter: svg('<rect x="3" y="5.5" width="18" height="13.5" rx="2.5"/><path d="M4 7.5l8 6 8-6"/>'),
  voice: svg('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3M9 21h6"/>'),
  hair: svg('<path d="M13 2.5L5.5 13.5h5L10 21.5 18.5 10h-5.5z"/>'),
  light: svg('<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6L7 7M17 17l1.4 1.4M18.4 5.6L17 7M7 17l-1.4 1.4"/>'),
  paper: svg('<path d="M6 2.8h8l4.5 4.5v14H6z"/><path d="M13.8 3v4.6h4.6M9 12.2h6.4M9 16h6.4"/>'),
  person: svg('<circle cx="12" cy="8" r="4"/><path d="M4.5 20.5c.6-4 3.6-6.3 7.5-6.3s6.9 2.3 7.5 6.3"/>'),
  size: svg('<path d="M3.5 11.5v-8h8l9 9-8 8z"/><circle cx="8" cy="8" r="1.4"/>'),
  pill: svg('<rect x="2.6" y="7.800" width="18.8" height="8.400" rx="4.200" transform="rotate(-45 12 12)"/><path d="M9 9l6 6"/>'),
  help: svg('<path d="M12 3.800l9 15.700H3z"/><path d="M12 10v4.200M12 16.700v.1"/>'),
  clock: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5.300l3.500 2"/>'),
  heart: svg('<path d="M12 20.200S3.300 15.200 3.300 9.100A4.700 4.700 0 0 1 12 6.600a4.700 4.700 0 0 1 8.700 2.500c0 6.100-8.700 11.100-8.700 11.100z"/>'),
  bell: svg('<path d="M6 16.500V11a6 6 0 0 1 12 0v5.500l1.800 2H4.200zM10 21.500h4"/>'),
  clip: svg('<rect x="4.800" y="4.500" width="14.400" height="16.500" rx="2.500"/><path d="M9 4.500V2.800h6v1.700M9 10.500h6M9 14.800h6"/>'),
  photo: svg('<rect x="3" y="6" width="18" height="14" rx="3"/><circle cx="12" cy="13" r="3.5"/><path d="M9 6l1.5-2h3L15 6"/>')
};
// One row in a list. go: words on the right; tick: true or false for a check circle; still: nothing to tap.
export function item(title, sub, o = {}) {
  const tag = o.still ? 'div' : o.href ? 'a' : 'button', on = o.tick === true;
  return `<${tag} class="it ${on ? 'done' : ''} ${o.cls || ''}" ${o.still ? '' : o.href ? `href="${o.href}"` : `type="button" ${o.a ? `data-a="${o.a}"` : ''}`} ${o.data || ''} ${o.tick != null && o.pressed !== false ? `aria-pressed="${on}"` : ''}>${o.pre || ''}<span class="grow"><b>${title}</b>${sub ? `<small>${sub}</small>` : ''}</span>${o.go ? `<span class="go">${o.go}</span>` : ''}${o.tick != null ? `<span class="ck">${ICON.tick}</span>` : ''}</${tag}>`;
}

export const DEF = () => ({
  id: 'settings', type: 'settings', setup: false, name: '', startDate: U.today(), units: 'imperial',
  pin: null, lastBackup: null, remind: { inj: '19:00', Morning: '08:00', Midday: '13:00', Evening: '20:00', Daily: '09:00' },
  meds: [
    { id: 'inj', kind: 'injection', name: '', conc: null, dose: null, interval: 7, sites: ['L thigh', 'R thigh', 'L ventrogluteal', 'R ventrogluteal'], active: true }
  ],
  supplies: [
    { id: 'syr', name: 'Syringes', count: null, perInj: 1 },
    { id: 'draw', name: 'Drawing needles', count: null, perInj: 1 },
    { id: 'injn', name: 'Injection needles', count: null, perInj: 1 },
    { id: 'swab', name: 'Alcohol swabs', count: null, perInj: 2 }
  ],
  scales: [
    { k: 'mood', l: 'Mood', lo: 'Low', hi: 'Great', good: 1 },
    { k: 'energy', l: 'Energy', lo: 'Drained', hi: 'Energized', good: 1 },
    { k: 'anxiety', l: 'Anxiety', lo: 'Calm', hi: 'Very anxious', good: -1 },
    { k: 'sleep', l: 'Sleep', lo: 'Poor', hi: 'Restful', good: 1 },
    { k: 'dysphoria', l: 'Dysphoria', lo: 'None', hi: 'Intense', good: -1 },
    { k: 'euphoria', l: 'Euphoria', lo: 'None', hi: 'Glowing', good: 1 },
    { k: 'body', l: 'At home in my body', lo: 'Not at all', hi: 'Completely', good: 1 },
    { k: 'libido', l: 'Libido', lo: 'None', hi: 'High', good: 0 },
    { k: 'focus', l: 'Focus', lo: 'Foggy', hi: 'Sharp', good: 1 },
    { k: 'sensitivity', l: 'Emotional sensitivity', lo: 'Muted', hi: 'Very tender', good: 0 },
    { k: 'irritability', l: 'Irritability', lo: 'Patient', hi: 'Short-fused', good: -1 }
  ],
  symptoms: ['Breast tenderness', 'Dizziness', 'Frequent urination', 'Extra thirsty', 'Fatigue', 'Headache', 'Nausea', 'Hot flashes', 'Muscle cramps', 'Brain fog', 'Crying more easily', 'Injection soreness', 'Skin breakout', 'Bloating'],
  areas: [
    { k: 'breast', l: 'Breast / chest growth' }, { k: 'nipple', l: 'Nipple sensitivity' }, { k: 'skin', l: 'Softer skin' },
    { k: 'bodyhair', l: 'Body hair' }, { k: 'facehair', l: 'Facial hair' }, { k: 'scalp', l: 'Scalp hair' },
    { k: 'face', l: 'Face shape' }, { k: 'fat', l: 'Hips / fat redistribution' }, { k: 'muscle', l: 'Muscle mass / strength' },
    { k: 'odor', l: 'Body odor' }, { k: 'sexual', l: 'Sexual function' }, { k: 'smell', l: 'Taste / smell' },
    { k: 'temp', l: 'Feeling cold' }, { k: 'emotion', l: 'Emotional range' }
  ],
  measures: [
    { k: 'bust', l: 'Bust' }, { k: 'underbust', l: 'Underbust' }, { k: 'waist', l: 'Waist' }, { k: 'belly', l: 'Belly' }, { k: 'hips', l: 'Hips' },
    { k: 'thigh', l: 'Thigh' }, { k: 'arm', l: 'Upper arm' }, { k: 'shoulders', l: 'Shoulders' }
  ],
  labs: [
    { k: 'e2', l: 'Estradiol', u: 'pg/mL', lo: null, hi: null },
    { k: 't', l: 'Testosterone (total)', u: 'ng/dL', lo: null, hi: null },
    { k: 'k', l: 'Potassium', u: 'mmol/L', lo: 3.5, hi: 5.0 },
    { k: 'prl', l: 'Prolactin', u: 'ng/mL', lo: null, hi: null },
    { k: 'shbg', l: 'SHBG', u: 'nmol/L', lo: null, hi: null },
    { k: 'lh', l: 'LH', u: 'mIU/mL', lo: null, hi: null },
    { k: 'cr', l: 'Creatinine', u: 'mg/dL', lo: null, hi: null },
    { k: 'alt', l: 'ALT', u: 'U/L', lo: null, hi: null },
    { k: 'hct', l: 'Hematocrit', u: '%', lo: null, hi: null }
  ]
});

// Pages under More can be hidden. They also leave Today, the Add list and the Journal's filters; entries are kept.
export const shown = page => !(S.set.hide || []).includes(page);
// Things Today suggests on its own. Any of them can be turned off.
export const SUGGEST = [['start', 'Getting started', 'The first few days'], ['weekly', 'Body check', 'Once a week'], ['photos', 'Photos', 'Progress, hairline and crown'], ['spot', 'After a shot', 'How the spot feels the next day'], ['voice', 'Voice recording', 'Once a month'], ['bp', 'Blood pressure', 'In the week before a visit'], ['health', 'Apple Health', 'When it hasn\'t synced today'], ['back', 'Looking back', 'Good moments and photos from months ago']];
export const suggests = k => !(S.set.quiet || []).includes(k);

// ---------- body checks ----------
// Most weeks are a few numbers. Everything else changes slowly, so it's asked about once a month.
export const everyWeek = m => m.wk ?? (['waist', 'belly', 'hips'].includes(m.k) || L('goal').some(g => !g.reached && !g.paused && g.metric?.split(/[:-]/).slice(1).includes(m.k)));
// Body checks that rated the changes you notice, newest first. The short ones don't.
export const rated = () => L('weekly').filter(r => Object.keys(r.areas || {}).length);
// The day the next full one is due, or '' if there hasn't been one. A few days early is fine.
export function fullCheck(but) {
  const slow = S.set.measures.filter(m => !everyWeek(m)), last = L('weekly').find(r => r.id !== but && (Object.keys(r.areas || {}).length || slow.some(m => r.meas?.[m.k] != null)));
  return last ? U.add(last.date, 28) : '';
}
export const fullDue = (date, but) => { const d = fullCheck(but); return !d || U.diff(date, d) <= 3; };

// ---------- record access ----------
export const byDate = (a, b) => ((b.date || '') + (b.time || '')).localeCompare((a.date || '') + (a.time || ''));
// Entries of one type, newest first. Kept until something changes, since screens ask for them often.
let kept = new Map(), keptFrom = null;
export function L(t) {
  if (keptFrom !== S.recs) { kept = new Map(); keptFrom = S.recs; }
  if (!kept.has(t)) kept.set(t, S.recs.filter(r => r.type === t).sort(byDate));
  return kept.get(t).slice();
}
export const find = id => S.recs.find(r => r.id === id);
export const med = id => S.set.meds.find(m => m.id === id);
export const injMeds = () => S.set.meds.filter(m => m.kind === 'injection' && m.active !== false);
export const pillMeds = () => S.set.meds.filter(m => m.kind === 'pill' && m.active !== false);
// Millilitres to draw. The vial in hand decides the strength; the prescription is the fallback.
export const strength = (m, v) => v?.conc || m?.conc || null;
export const vol = (m, dose, v) => (strength(m, v) && dose != null) ? U.r3(dose / strength(m, v)) : null;
export const dayN = d => U.diff(S.set.startDate, d) + 1;
export const wu = () => S.set.units === 'metric' ? 'kg' : 'lb';
export const lu = () => S.set.units === 'metric' ? 'cm' : 'in';
// ---------- visits ----------
// The ones where someone looks at how you're doing, so not blood draws and the like.
const ASIDE = ['Blood draw', 'Therapy', 'Voice training', 'Hair removal'], clinic = a => !ASIDE.includes(a.kind);
export const nextVisit = (t = U.today()) => L('appt').filter(a => a.date >= t && clinic(a)).at(-1) || null;
export const lastVisit = (t = U.today()) => L('appt').find(a => a.date < t && clinic(a)) || null;
// Days with a blood pressure reading in the week up to a visit. Three or more is worth showing someone.
export const BP_DAYS = 3;
export const bpDays = date => new Set([...L('checkin'), ...L('health')].filter(r => r.sys != null && r.date <= date && U.diff(r.date, date) <= 7).map(r => r.date));

// ---------- lab results ----------
// 1 above the target, -1 below it, 0 inside, and null when there's no target to go by.
export const labAt = (d, v) => d.hi != null && v > d.hi ? 1 : d.lo != null && v < d.lo ? -1 : d.lo == null && d.hi == null ? null : 0;
export const labSay = at => at > 0 ? 'above target' : at < 0 ? 'below target' : at === 0 ? 'in target' : '';
// One set of results in a line: up to three in full, or how many there are and which ones are outside.
export function labLine(r) {
  const got = S.set.labs.filter(d => r.vals?.[d.k] != null).map(d => ({ d, v: r.vals[d.k], at: labAt(d, r.vals[d.k]) })), out = got.filter(x => x.at);
  if (got.length < 4) return got.map(({ d, v, at }) => `${d.l} ${v}${d.u ? ` ${d.u}` : ''}${at ? ` (${labSay(at)})` : ''}`).join(', ');
  const some = at => { const l = out.filter(x => x.at === at).map(x => x.d.l); return l.length && `${l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l.at(-1)}` : l[0]} ${labSay(at)}`; };
  return `${got.length} results, ${!out.length ? 'nothing outside a target' : out.length > 3 ? `${out.length} outside target` : [some(1), some(-1)].filter(Boolean).join(', ')}`;
}
// What needs a look comes first, then the ones hormone care goes by, then the rest folded away. Short lists stay whole.
const KEY_LABS = ['e2', 't', 'k'];
export function labGroups(rows, def, row, h = 'Latest') {
  const out = rows.filter(r => labAt(def(r).d, def(r).v)), key = rows.filter(r => !out.includes(r) && KEY_LABS.includes(def(r).d.k)), rest = rows.filter(r => !out.includes(r) && !key.includes(r));
  if (rest.length < 4) return `<section class="sec">${h ? `<h2>${h}</h2>` : ''}${[...out, ...key, ...rest].map(row).join('')}</section>`;
  const n = rest.filter(r => labAt(def(r).d, def(r).v) === 0).length, sec = (t, l, hint = '') => l.length ? `<section class="sec"><h2>${t}</h2>${l.map(row).join('')}${hint}</section>` : '';
  after(() => { const e = $('#labrest'); if (e) e.ontoggle = () => { S.ui.labsOpen = e.open; }; });
  return `${sec('Outside your target', out, '<p class="hint">A result outside its target isn\'t always a problem. Your provider can tell you what it means for you.</p>')}${sec('Key results', key)}
    <details class="sec" id="labrest" ${S.ui.labsOpen ? 'open' : ''}><summary class="it"><span class="grow"><b>${out.length || key.length ? `${rest.length} more` : U.plural(rest.length, 'result')}</b><small>${n === rest.length ? 'All in target' : `${n ? `${n} in target, ` : ''}${rest.length - n} with no target set`}</small></span><span class="go">Show</span></summary>${rest.map(row).join('')}</details>`;
}

export const hasSpiro = () => S.set.meds.some(m => /spiro/i.test(m.name) && m.active !== false);

// Dose history for a medicine, oldest first.
export const regimens = id => L('regimen').filter(r => r.medId === id).sort((a, b) => a.date.localeCompare(b.date) || (a.at || 0) - (b.at || 0));
// The dose and interval in force on a date. A change set for a future date doesn't apply until then.
export function doseOn(m, date = U.today()) {
  const rs = regimens(m.id), r = rs.filter(x => x.date <= date).at(-1) || rs[0];
  return { dose: r?.dose ?? m.dose, interval: r?.interval || m.interval || 7 };
}
export const nextChange = m => regimens(m.id).slice(1).find(r => r.date > U.today());
export const lastInj = id => L('injection').find(r => r.medId === id);
// When the shot after this one is due: the day picked for it (its next), or its interval later. A day that was picked
// before the interval changed no longer holds.
export function dueAfter(m, l, on = U.today()) {
  const { interval } = doseOn(m, on); return l.next > l.date && interval === doseOn(m, l.date).interval ? l.next : U.add(l.date, interval);
}
export const nextDue = m => { const l = lastInj(m.id); return l ? dueAfter(m, l) : (regimens(m.id)[0]?.date || S.set.startDate); };
// When the latest shot came a few days off its day, the next one can count from it or go back to the usual day:
// { l, off: days late or -early, next, usual }. Further off than that, it's simply a new day.
export function offDay(m) {
  const [l, p] = L('injection').filter(r => r.medId === m.id); if (!p) return null;
  const { interval } = doseOn(m), was = dueAfter(m, p, l.date), off = U.diff(was, l.date);
  return off && Math.abs(off) < interval / 2 ? { l, off, next: U.add(l.date, interval), usual: U.add(was, interval) } : null;
}
// How injections fell against the day each was due. Within a day of it counts as on schedule.
export function onSchedule(injs) {
  const prev = {}; let n = 0, early = 0, late = 0;
  for (const r of [...injs].sort((a, b) => byDate(b, a))) {
    const m = med(r.medId), p = prev[r.medId]; prev[r.medId] = r;
    if (!m || !p || p.date === r.date) continue;
    const off = U.diff(dueAfter(m, p, p.date), r.date); n++; if (off < -1) early++; else if (off > 1) late++;
  }
  return { ok: n - early - late, n, early, late };
}
export const offSay = q => [q.early && `${q.early} early`, q.late && `${q.late} late`].filter(Boolean).join(' and ');
// The shot before a date, for reading a lab result: levels depend on how long ago it was.
export function sinceShot(date) {
  const l = L('injection'), p = l.find(r => r.date < date), days = p && U.diff(p.date, date);
  return p && days <= 60 ? { days, dose: p.doseMg, date: p.date, same: l.some(r => r.date === date), text: `${U.plural(days, 'day')} after a ${p.doseMg ?? '?'} mg shot` } : null;
}
// Moving the start date moves the first dose of each injection with it.
export const startMoves = to => S.set.meds.map(m => regimens(m.id)[0]).filter(r => r && to !== S.set.startDate && r.date === S.set.startDate).map(r => ({ ...r, date: to }));
export function suggestSite(m) {
  const used = {};
  for (const r of L('injection')) if (r.medId === m.id && !(r.site in used)) used[r.site] = r.date + (r.time || '');
  const sites = m.sites?.length ? m.sites : ALL_SITES;
  let best = null;
  for (const s of sites) { if (!(s in used)) return s; if (!best || used[s] < used[best]) best = s; }
  return best;
}
// Vials in use, first opened first. Ones not opened yet come last.
export const vials = id => L('vial').filter(r => r.medId === id && !r.done).sort((a, b) => (a.date || '9').localeCompare(b.date || '9') || (a.at || 0) - (b.at || 0));
export const expired = v => !!v.exp && v.exp < U.today();
// Clinics stop using a vial 28 days after it's opened unless the maker says otherwise (CDC), so it's worth one question.
export const longOpen = v => !!v.date && v.remainMl > 0 && !v.openOk && !expired(v) && U.diff(v.date, U.today()) >= 28;
const holds = (m, v) => { const n = vol(m, doseOn(m).dose, v); return n ? Math.floor((v.remainMl + 1e-6) / n) : 0; };
// The vial to draw from: the first one with a full dose left, otherwise whatever has something in it.
export const activeVial = m => { const vs = vials(m.id).filter(v => !expired(v) && v.remainMl > 0); return vs.find(v => holds(m, v) >= 1) || vs[0]; };
export function dosesLeft(m) {
  const vs = vials(m.id);
  if (!vs.length || !doseOn(m).dose || !vs.some(v => strength(m, v))) return null;
  return vs.filter(v => !expired(v)).reduce((n, v) => n + holds(m, v), 0);
}
// Pills can run daily (slots per day) or on chosen weekdays (m.days = [0-6], one dose on each).
export const weekly = m => !!m.days?.length;
export const freqKey = m => weekly(m) ? 7 : m.slots?.length ?? 1;
export const dueOn = (m, date) => !weekly(m) || m.days.includes(U.pd(date).getDay());
export const nextDueDay = (m, from = U.today()) => { for (let i = 0; i < 7; i++) { const d = U.add(from, i); if (dueOn(m, d)) return d; } return from; };
export function freqText(m) {
  if (!weekly(m)) return FREQ.find(f => f[0] === m.slots.length)?.[1] || '';
  const n = m.days.length;
  return `${['Once', 'Twice', 'Three times'][n - 1] || n + ' times'} a week (${[...m.days].sort().map(d => WD[d]).join(', ')})`;
}
// Schedule history: m.sched = [{ from, n, days, off }], oldest first, so a medicine that was
// added, changed or stopped part-way is only counted for the days it applied.
export const planOf = m => ({ n: weekly(m) ? 1 : m.slots.length, days: weekly(m) ? [...m.days] : null, off: m.active === false });
export function planOn(m, date) {
  const p = m.sched ? m.sched.filter(x => x.from <= date).at(-1) : (date >= S.set.startDate ? planOf(m) : null);
  return !p || p.off ? 0 : p.days ? +p.days.includes(U.pd(date).getDay()) : p.n;
}
// Record the current schedule as starting on a date. Returns the new history.
export function reschedule(m, from) {
  const plan = planOf(m), old = (m.sched || []).filter(x => x.from < from), last = old.at(-1);
  const same = last && last.n === plan.n && !!last.off === plan.off && String(last.days || '') === String(plan.days || '');
  return same ? old : [...old, { from, ...plan }];
}
// Days with something written down by hand. On any other day, an unticked pill says nothing about whether it was taken.
const BY_HAND = ['pill', 'checkin', 'injection', 'weekly', 'light'];
export function daysLogged() {
  const any = L('pill'); // also clears what's kept if something has changed
  if (!kept.has('#days')) kept.set('#days', new Set([...any, ...BY_HAND.slice(1).flatMap(t => L(t))].map(r => r.date)));
  return kept.get('#days');
}
// Scheduled doses taken between two dates. Doses still to come today don't count as missed, and days with nothing
// logged at all are counted apart, in off. pct is null when there's nothing to go by.
export function adherence(m, from, to) {
  const t = U.today(), logs = L('pill').filter(r => r.medId === m.id && r.date >= from && r.date <= to), on = daysLogged();
  let due = 0, off = 0;
  for (let d = from; d <= to && d < t; d = U.add(d, 1)) { const n = planOn(m, d); if (on.has(d)) due += n; else if (n) off++; }
  if (to >= t) due += Math.min(planOn(m, t), logs.filter(r => r.date === t).length);
  const got = Math.min(due, logs.length);
  return due || off ? { got, due, off, pct: due ? Math.round(got / due * 100) : null } : null;
}
export const offDays = n => `${U.plural(n, 'day')} not logged`;
export const pillDaysLeft = m => {
  const perDay = (weekly(m) ? m.days.length / 7 : (m.slots.length || 1)) * (m.perDose || 1);
  return m.stock == null ? null : Math.floor(m.stock / perDay);
};

export function milestones() {
  const s = S.set.startDate, out = [
    ['First dose', s], ['1 week', U.add(s, 7)], ['2 weeks', U.add(s, 14)], ['1 month', U.addMonths(s, 1)],
    ['2 months', U.addMonths(s, 2)], ['3 months', U.addMonths(s, 3)], ['6 months', U.addMonths(s, 6)],
    ['9 months', U.addMonths(s, 9)], ['1 year', U.addMonths(s, 12)], ['18 months', U.addMonths(s, 18)]
  ];
  for (let y = 2; y <= 10; y++) out.push([`${y} years`, U.addMonths(s, 12 * y)]);
  return out.map(([label, date]) => ({ label, date }));
}

// Each full month since the start date, oldest first. date is the month mark, the day after the month ends.
export function monthMarks(t = U.today()) {
  const s = S.set.startDate, out = [];
  for (let k = 1, date; (date = U.addMonths(s, k)) <= t; k++) out.push({ k, from: U.addMonths(s, k - 1), date });
  return out;
}
export const recapTitle = k => k === 1 ? 'Your first month' : `Month ${k}`;
// A letter comes back at 3, 6 and 12 months, or at the next yearly marks if it was written after those.
export const arrivals = l => [3, 6, ...Array.from({ length: 20 }, (_, y) => 12 * (y + 1))].map(n => ({ n, date: U.addMonths(S.set.startDate, n) })).filter(a => U.diff(l.date, a.date) >= 14).slice(0, 3);
export const arrived = l => arrivals(l).filter(a => a.date <= U.today()).at(-1);
export const unread = l => (arrived(l)?.n || 0) > (l.seen || 0);

// Bloom asks for a backup after a shot, until there's one from that day or later. It can be turned off.
export const shotLately = () => { const d = L('injection').find(r => r.date <= U.today())?.date; return d && U.diff(d, U.today()) <= 2 ? d : ''; };
export const backupDue = () => S.set.askBackup !== false && !!shotLately() && (S.set.lastBackup || '') < shotLately();

// ---------- persistence ----------
// Every change goes through commit(). It writes to disk first, in one transaction, and only then
// updates what's on screen, so the two can't disagree. Changes run one at a time and in order, so a
// double tap can't log something twice. If the write fails, commit() throws and nothing has changed.
//   commit(() => ({ put: [records], del: [ids], set: draft => {...}, putBlobs: [...], delBlobs: [ids] }))
let line = Promise.resolve();
export function commit(change) {
  const run = async () => {
    const c = typeof change === 'function' ? change() : change;
    if (!c) return [];
    const put = (c.put || []).map(r => ({ ...r, id: r.id || U.uid(), at: r.at || Date.now() })), del = c.del || [];
    let set;
    if (c.set) { set = structuredClone(S.set); c.set(set); }
    await DB.write({ put: set ? [...put, set] : put, del, putBlobs: c.putBlobs, delBlobs: c.delBlobs });
    if (del.length) S.recs = S.recs.filter(r => !del.includes(r.id));
    kept = new Map();
    if (put.length) {
      const at = new Map(S.recs.map((r, i) => [r.id, i]));
      for (const r of put) { if (at.has(r.id)) S.recs[at.get(r.id)] = r; else S.recs.push(r); }
    }
    if (set) { for (const k of Object.keys(S.set)) if (!(k in set)) delete S.set[k]; Object.assign(S.set, set); }
    for (const id of c.delBlobs || []) { if (S.urls.has(id)) URL.revokeObjectURL(S.urls.get(id)); S.urls.delete(id); }
    return put;
  };
  const p = line.then(run);
  line = p.catch(() => { });
  return p;
}
export const put = async rec => (await commit({ put: [rec] }))[0];
export const drop = rec => commit({ del: [rec.id] });
export const saveSet = fn => commit({ set: fn });
export function saveFailed(e, kept) {
  console.error(e);
  const why = e?.name === 'QuotaExceededError' ? 'This phone is out of storage space.' : 'iPhone storage had a problem.';
  toast(`Not saved. ${why} ${kept ? 'Your entry is still open, so try Save again.' : 'Please try again.'}`, null, null, 7000);
}

export async function blobUrl(id) {
  if (S.urls.has(id)) return S.urls.get(id);
  const b = await DB.get('blobs', id);
  if (!b) return null;
  const u = URL.createObjectURL(new Blob([b.buf], { type: b.mime || 'image/jpeg' }));
  S.urls.set(id, u);
  return u;
}
export async function photoFile(p) {
  const b = await DB.get('blobs', p.id);
  if (!b) return null;
  return new File([b.buf], `bloom-${p.date}-${p.pose}.jpg`, { type: b.mime || 'image/jpeg' });
}

// ---------- UI bits ----------
let toastT;
// While a sheet is open it covers the page, so the message has to sit inside it to be seen.
const placeToast = () => ($('#sheet').open ? $('#sheet') : document.body).append($('#toast'));
export function toast(msg, act, fn, ms) {
  const t = $('#toast');
  placeToast();
  t.innerHTML = `<span>${esc(msg)}</span>${act ? `<button type="button">${esc(act)}</button>` : ''}`;
  if (act) t.querySelector('button').onclick = async () => { t.classList.remove('show'); try { await fn(); } catch (e) { saveFailed(e); } };
  t.classList.add('show');
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.remove('show'), ms || (act ? 6000 : 2200));
}

export const F = {
  text: (n, l, v = '', a = '') => `<label class="f"><span>${l}</span><input name="${n}" value="${esc(v)}" autocomplete="off" ${a}></label>`,
  num: (n, l, v, a = '') => `<label class="f"><span>${l}</span><input name="${n}" type="number" ${/inputmode/.test(a) ? '' : 'inputmode="decimal"'} ${/step/.test(a) ? '' : 'step="any"'} value="${v ?? ''}" ${a}></label>`,
  date: (n, l, v, a = '') => `<label class="f"><span>${l}</span><input name="${n}" type="date" value="${esc(v || '')}" ${a}></label>`,
  time: (n, l, v, a = '') => `<label class="f"><span>${l}</span><input name="${n}" type="time" value="${esc(v || '')}" ${a}></label>`,
  area: (n, l, v = '', a = '') => `<label class="f"><span>${l}</span><textarea name="${n}" ${a}>${esc(v)}</textarea></label>`,
  sel: (n, l, opts, v, a = '') => `<label class="f"><span>${l}</span><select name="${n}" ${a}>${opts.map(o => {
    const [val, lab] = Array.isArray(o) ? o : [o, o];
    return `<option value="${esc(val)}" ${String(val) === String(v ?? '') ? 'selected' : ''}>${esc(lab)}</option>`;
  }).join('')}</select></label>`,
  // 1 to 5, as circles that grow. Tap the chosen one again to clear it.
  dots: (x, v) => `<fieldset class="q5 scale" data-k="${x.k}"><legend>${esc(x.l)}<small>${v ? esc(word(x, v)) : ''}</small></legend><div><div class="dots">${[1, 2, 3, 4, 5].map(i =>
    `<label><input type="radio" name="s_${x.k}" value="${i}" aria-label="${i}, ${esc(word(x, i))}" ${v === i ? 'checked data-was="1"' : ''}><i style="--s:${15 + i * 3.4}px"></i></label>`).join('')}</div>${x.lo || x.hi ? `<div class="ends"><span>${esc(x.lo)}</span><span>${esc(x.hi)}</span></div>` : ''}</div></fieldset>`,
  // tap-to-pick scale; tap the chosen value again to clear it
  scale: (n, l, v, lo, hi, opts) => {
    opts ||= [1, 2, 3, 4, 5].map(i => [i, i]);
    return `<fieldset class="scale ${opts.length === 4 ? 'four' : ''}"><legend>${esc(l)}</legend><div class="opts">${opts.map(([val, lab]) =>
      `<label><input type="radio" name="${n}" value="${val}" ${v != null && String(v) === String(val) ? 'checked data-was="1"' : ''}><span>${esc(lab)}</span></label>`).join('')}</div>${lo || hi ? `<div class="ends"><span>${esc(lo)}</span><span>${esc(hi)}</span></div>` : ''}</fieldset>`;
  },
  chip: (n, val, on, type = 'checkbox', label = val) => `<label class="chip"><input type="${type}" name="${n}" value="${esc(val)}" ${on ? 'checked' : ''}>${esc(label)}</label>`
};

// ---------- drafts ----------
// What you type is kept as you go, so it survives iPhone closing Bloom while you look something up.
// One draft for each form: { key: { type, id, med, title, at, vals: [[name, value]] } }
const DK = 'bloom-drafts';
export const draftKey = d => [d.type, d.id || 'new', d.med || ''].join(':');
export function drafts() {
  try { return Object.values(JSON.parse(localStorage.getItem(DK)) || {}).filter(d => Date.now() - d.at < 7 * 864e5).sort((a, b) => b.at - a.at); } catch { return []; }
}
const setDrafts = l => { try { if (l.length) localStorage.setItem(DK, JSON.stringify(Object.fromEntries(l.map(d => [draftKey(d), d])))); else localStorage.removeItem(DK); } catch { } };
export const clearDraft = d => setDrafts(d ? drafts().filter(x => draftKey(x) !== draftKey(d)) : []);
export const keepDraft = d => setDrafts([d, ...drafts().filter(x => draftKey(x) !== draftKey(d))]);
let resume = null, keepNow = null; // the draft being reopened; and a way to save the open form's draft at once
export const resumeWith = (d, open) => { resume = d; try { open(); } finally { resume = null; } };
document.addEventListener('visibilitychange', () => document.hidden && keepNow?.());
const typed = f => [...new FormData(f)].filter(([, v]) => typeof v === 'string');
function fill(f, vals) {
  const by = {}; for (const [n, v] of vals) (by[n] ||= []).push(v);
  for (const i of f.elements) {
    if (!i.name || i.type === 'file') continue;
    const l = by[i.name] || [];
    if (i.type === 'radio' || i.type === 'checkbox') { i.checked = l.includes(i.value); if (i.type === 'radio') i.dataset.was = i.checked ? '1' : ''; }
    else if (l.length) i.value = l[0];
  }
  for (const d of $$('details', f)) if ($$('input, textarea', d).some(i => /radio|checkbox/.test(i.type) ? i.checked : i.value)) d.open = true;
}

// Bottom sheet. onSave(formData, form) -> false keeps it open. o.draft says which form this is, so what's
// typed can be kept; o.init may return a function that refreshes the form after it's filled in.
export function sheet(title, body, onSave, o = {}) {
  const d = $('#sheet');
  document.body.append($('#toast'));
  d.className = o.tall ? 'tall' : '';
  d.setAttribute('aria-label', title);
  d.innerHTML = `<form class="sh" novalidate><header><button type="button" class="lnk" data-x>${onSave ? 'Cancel' : 'Close'}</button>${o.big ? '<span></span>' : `<h2>${esc(title)}</h2>`}<span>${o.right || ''}</span></header>
    <div class="shb">${o.big ? `<h1>${esc(title)}</h1>` : ''}${body}${o.del ? `<button type="button" class="btn danger wide" data-del style="margin-top:32px">${o.delLabel || 'Delete'}</button>` : ''}</div>
    ${onSave ? `<footer class="shf"><button class="btn wide" type="submit">${o.saveLabel || 'Save'}</button></footer>` : ''}</form>`;
  const f = d.querySelector('form');
  let busy = false, was = '', wait;
  const changed = () => JSON.stringify(typed(f)) !== was;
  const act = async fn => { // one tap at a time; on failure the form stays open with everything in it
    if (busy) return;
    busy = true;
    try {
      if (await fn() !== false) {
        if (o.draft) { clearTimeout(wait); keepNow = null; clearDraft(o.draft); if ($('#view [data-a=draft]')) rerender(); } // or Today would still call it unfinished for a moment
        if (d.contains(f)) d.close();
      }
    }
    catch (e) { saveFailed(e, true); }
    busy = false;
  };
  f.onsubmit = e => {
    e.preventDefault();
    if (!onSave) return;
    if (!f.checkValidity()) { f.reportValidity(); return; }
    act(() => onSave(new FormData(f), f));
  };
  d.querySelector('[data-x]').onclick = () => {
    const back = o.draft && changed() ? { ...o.draft, title, at: Date.now(), vals: typed(f) } : null, undo = !back && o.undo?.();
    clearTimeout(wait); keepNow = null;
    if (o.draft) clearDraft(o.draft);
    d.close();
    if (back) toast('Not saved', 'Undo', () => { keepDraft(back); hooks.reopen(back); });
    else if (undo) toast('Not saved', 'Undo', undo);
  };
  if (o.del) d.querySelector('[data-del]').onclick = () => act(o.del);
  f.addEventListener('click', e => {
    const r = e.target;
    if (r.type !== 'radio' || !r.closest('.scale')) return;
    if (r.dataset.was === '1') { r.checked = false; r.dataset.was = ''; }
    else { $$(`input[name="${r.name}"]`, f).forEach(x => x.dataset.was = ''); r.dataset.was = '1'; }
  });
  if (!d.open) { d.showModal(); hooks.raise?.(); } // the lock screen stays on top
  d.querySelector('.shb').scrollTop = 0;
  const refresh = o.init?.(f, d), redo = () => typeof refresh === 'function' && refresh();
  keepNow = null;
  if (o.draft) {
    was = JSON.stringify(typed(f));
    let old = resume || drafts().find(x => draftKey(x) === draftKey(o.draft) && Date.now() - x.at < 12 * 36e5);
    if (old) {
      if (draftKey(old) !== draftKey(o.draft)) { clearDraft(old); keepDraft(old = { ...old, ...o.draft }); } // its entry has been saved since
      fill(f, old.vals); redo();
      $('.shb', d).insertAdjacentHTML('afterbegin', '<div class="note sm row sb" data-old><span>Picked up where you left off.</span><button type="button" class="lnk" data-fresh>Start over</button></div>');
      $('[data-fresh]', d).onclick = () => { fill(f, JSON.parse(was)); redo(); clearDraft(old); $('[data-old]', d).hidden = true; };
    }
    keepNow = () => {
      clearTimeout(wait);
      if (!d.open || !d.contains(f)) return;
      if (changed()) keepDraft({ ...o.draft, title, at: Date.now(), vals: typed(f) }); else clearDraft(o.draft);
    };
    for (const ev of ['input', 'change', 'click']) f.addEventListener(ev, () => { clearTimeout(wait); wait = setTimeout(() => keepNow?.(), 400); });
  }
  return f;
}
// Keep the Save button above the iPhone keyboard.
if (self.visualViewport) {
  const fit = () => document.documentElement.style.setProperty('--kb', visualViewport.scale > 1.01 ? '0px' : Math.max(0, Math.round(innerHeight - visualViewport.height - visualViewport.offsetTop)) + 'px');
  visualViewport.addEventListener('resize', fit); visualViewport.addEventListener('scroll', fit);
}
export const initSheet = onClose => $('#sheet').addEventListener('close', () => { placeToast(); onClose(); });
export const closeSheet = () => $('#sheet').open && $('#sheet').close();

export function top(title, back, right = '') {
  const names = { more: 'More', photos: 'Photos', today: 'Today', journal: 'Journal', trends: 'Trends', milestones: 'Milestones', appts: 'Appointments' };
  return `<header class="top ${back ? 'sub' : ''}"><div class="wrap"><div>${back ? `<a class="back" href="#${back}">‹ ${names[back] || 'Back'}</a>` : ''}<h1>${title}</h1></div>${right}</div></header>`;
}

// Under a title where there are photos: how to see them, or how to blur them again. CSS shows the one that fits.
export const veilNote = () => S.set.blur === false ? '' : '<p class="hint ifveil">Your photos are blurred. Tap one to see them all.</p><button type="button" class="lnk unveil" data-a="veil">Blur photos again</button>';

export async function shareOrDownload(files) {
  files = [].concat(files).filter(Boolean);
  if (!files.length) return;
  try {
    if (navigator.canShare?.({ files })) { await navigator.share({ files }); return true; }
  } catch (e) { if (e.name === 'AbortError') return false; }
  for (const f of files) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(f); a.download = f.name;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  }
  return true;
}

export const standalone = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;

// Set by app.js so modules can redraw without circular imports.
export const hooks = { render: () => {}, reopen: () => {} };
export const rerender = () => hooks.render();

// Callbacks to run once the current view's HTML is in the page (charts, images).
export const afterQ = [];
export const after = f => afterQ.push(f);
