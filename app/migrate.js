// Brings data saved by older versions up to date. Only ever adds information; safe to run again.
import * as U from './util.js';
import { S, commit, reschedule, planOf } from './core.js';

export const DATA_VERSION = 3;

// Entry ids start with the time they were made, so a medicine's id tells us when it was added.
function madeOn(id) {
  const t = parseInt(String(id).slice(0, 8), 36);
  return t > Date.UTC(2024, 0, 1) && t < Date.now() + 864e5 ? U.ymd(new Date(t)) : null;
}

export async function migrate() {
  if ((S.set.v || 1) >= DATA_VERSION || !S.set.setup) return;
  const t = U.today(), old = (S.set.v || 1) < 2;
  await commit(() => ({
    // Each vial remembers its own strength.
    put: !old ? [] : S.recs.filter(r => r.type === 'vial' && r.conc == null).map(v => ({ ...v, conc: S.set.meds.find(m => m.id === v.medId)?.conc ?? null })),
    set: d => {
      // Each pill remembers when it started, so days before that don't count as missed.
      if (old) for (const m of d.meds) {
        if (m.kind !== 'pill' || m.sched) continue;
        const logs = S.recs.filter(r => r.type === 'pill' && r.medId === m.id).map(r => r.date).sort();
        const from = [logs[0], madeOn(m.id)].filter(Boolean).sort()[0] || t;
        m.sched = [{ from, ...planOf(m), off: false }];
        if (m.active === false) m.sched = reschedule(m, logs.length ? U.add(logs.at(-1), 1) : from);
      }
      // Belly joined the measurements in version 3. It goes after the waist, unless there's one already.
      if (!d.measures.some(m => m.k === 'belly' || /belly|navel|stomach|abdomen|tummy/i.test(m.l))) {
        const i = d.measures.findIndex(m => m.k === 'waist');
        d.measures.splice(i < 0 ? d.measures.length : i + 1, 0, { k: 'belly', l: 'Belly' });
      }
      d.v = DATA_VERSION;
    }
  }));
}
