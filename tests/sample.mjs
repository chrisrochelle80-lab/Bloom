// About ten weeks of made-up entries, so every screen has something on it. Runs inside the page.
export const sample = async ({ co, U }) => {
  const t = U.today(), D = n => U.add(t, -n), out = [], add = r => out.push(r);
  const w = (d, a, b) => Math.max(1, Math.min(5, Math.round(a + (b - a) * (1 - d / 68) + Math.sin(d * 1.7) * .9)));
  const sites = ['L thigh', 'R thigh', 'L ventrogluteal', 'R ventrogluteal'];
  add({ type: 'regimen', id: 'g1', date: D(68), medId: 'inj', dose: 2, interval: 7 }); add({ type: 'regimen', id: 'g2', date: D(33), medId: 'inj', dose: 2.5, interval: 7 });
  for (let i = 0, d = 68; d >= 5; d -= 7, i++) add({ type: 'injection', date: D(d), time: '19:10', medId: 'inj', doseMg: d > 33 ? 2 : 2.5, volMl: d > 33 ? .2 : .25, site: sites[i % 4], pain: 1 + i % 3, reactions: i % 4 === 1 ? ['Bruise'] : [], notes: '', sup: [] });
  for (let d = 68; d >= 1; d--) {
    if (d % 6 !== 2) add({ type: 'checkin', date: D(d), scales: { mood: w(d, 2.6, 4.2), energy: w(d, 3, 3.6), anxiety: w(d, 3.8, 2.2), sleep: w(d, 3, 3.8), dysphoria: w(d, 3.9, 2.1), euphoria: w(d, 2, 3.9), body: w(d, 2, 3.6), focus: w(d, 3, 3.4) }, symptoms: d % 5 === 0 ? ['Breast tenderness'] : d % 7 === 0 ? ['Fatigue', 'Headache'] : [], win: d % 9 === 1 ? 'A stranger got it right today' : '', note: d % 11 === 0 ? 'Slept badly but the afternoon turned around.' : '' });
    add({ type: 'health', id: 'h-' + D(d), date: D(d), weight: U.r1(174 - Math.sin(d / 9) * 1.5 - (68 - d) / 40), sys: 118 + d % 7, dia: 74 + d % 5, hr: 60 + d % 5, sleep: U.r1(7 + Math.sin(d) * .8) });
    if (d % 13) add({ type: 'pill', date: D(d), medId: 'p1', slot: 0 }); add({ type: 'pill', date: D(d), medId: 'p2', slot: 0 });
  }
  for (let d = 63; d > 0; d -= 7) add({ type: 'weekly', date: D(d), meas: { waist: U.r1(34 - (63 - d) / 60), hips: U.r1(38 + (63 - d) / 50) }, areas: { skin: { lvl: d < 40 ? 2 : 1 }, breast: { lvl: d < 30 ? 1 : 0 }, emotion: { lvl: 2, note: 'Closer to the surface' } }, note: '' });
  add({ type: 'lab', date: D(70), timing: '', vals: { e2: 24, t: 512, k: 4.4, alt: 31 } }); add({ type: 'lab', date: D(6), timing: 'trough', vals: { e2: 142, t: 88, k: 4.6, alt: 29 } });
  add({ type: 'appt', date: U.add(t, 9), time: '10:30', kind: 'Hormone check-in', provider: 'Clinic', notes: '' }); add({ type: 'appt', date: D(40), time: '09:00', kind: 'Blood draw', provider: 'Lab', notes: 'Quick' });
  add({ type: 'question', date: D(3), text: 'When should we recheck levels?', done: false, answer: '' }); add({ type: 'question', date: D(41), text: 'Is this normal?', done: true, answer: 'Yes' });
  add({ type: 'first', date: D(20), title: 'First time ordering with my name', note: 'They wrote it on the cup.' });
  add({ type: 'vial', id: 'v1', medId: 'inj', date: D(68), totalMl: 5, remainMl: 2.8, conc: 10, lot: 'A12', exp: U.add(t, 200), done: false });
  const c = document.createElement('canvas'); c.width = 315; c.height = 420; const x = c.getContext('2d'), blobs = [];
  for (const [i, d] of [60, 40, 20, 2].entries()) for (const [j, po] of ['front', 'face', 'left'].entries()) {
    const g = x.createLinearGradient(0, 0, 0, 420); g.addColorStop(0, `hsl(${30 + j * 20} 25% ${72 + i * 4}%)`); g.addColorStop(1, `hsl(${20 + j * 15} 22% ${52 + i * 4}%)`); x.fillStyle = g; x.fillRect(0, 0, 315, 420);
    x.fillStyle = 'rgba(60,50,45,.55)'; x.beginPath(); x.arc(157, po === 'face' ? 190 : 120, po === 'face' ? 95 : 42, 0, 7); x.fill(); if (po !== 'face') { x.beginPath(); x.roundRect(105, 170, 104, 260, 40); x.fill(); }
    const thumb = c.toDataURL('image/jpeg', .7), id = 'f' + d + po; add({ type: 'photo', id, date: D(d), pose: po, thumb, w: 315, h: 420, note: '' });
    blobs.push({ id, mime: 'image/jpeg', buf: Uint8Array.from(atob(thumb.split(',')[1]), q => q.charCodeAt(0)).buffer });
  }
  await co.commit({
    put: out, putBlobs: blobs, set: s => {
      Object.assign(s, { setup: true, v: 2, name: 'Sam', startDate: D(68), healthSync: D(1), lastBackup: D(3) });
      const pill = (id, name, strength, o = {}) => ({ id, kind: 'pill', name, strength, slots: ['Daily'], perDose: 1, stock: null, refillAt: 7, active: true, sched: [{ from: D(68), n: 1, days: null, off: false }], ...o });
      s.meds = [{ id: 'inj', kind: 'injection', name: 'Injection A', conc: 10, dose: 2.5, interval: 7, sites, active: true }, pill('p1', 'Tablet B', '50 mg', { stock: 22 }), pill('p2', 'Tablet C', '5 mg', { stock: 40 }), pill('p3', 'Vitamin D', '50,000 IU', { days: [1, 4], stock: 7, sched: [{ from: D(20), n: 1, days: [1, 4], off: false }] }), pill('p4', 'Tablet E', '60 mg', { slots: [], sched: [{ from: D(20), n: 0, days: null, off: false }] })];
      Object.assign(s.labs.find(l => l.k === 'e2'), { lo: 100, hi: 200 }); s.supplies[0].count = 12; s.supplies[3].count = 30;
    }
  });
  co.rerender();
};

// One goal of each kind, and one that has just been reached. Runs after the sample above.
export const goals = async ({ co, U }) => {
  const t = U.today(), D = n => U.add(t, -n), g = o => ({ type: 'goal', note: '', ...o });
  await co.commit({ put: [
    g({ id: 'gn', kind: 'num', date: D(60), metric: 'm:waist', title: 'Waist', base: 34, target: 32, dir: -1, by: U.add(t, 90), note: 'So my clothes sit the way I picture them.' }),
    g({ id: 'gr', kind: 'num', date: D(60), metric: 's:mood', title: 'Mood', base: 2.6, target: 3.2, dir: 1 }),
    g({ id: 'gh', kind: 'habit', date: D(30), title: 'Voice practice', per: 7, ticks: [D(12), D(9), D(1)] }),
    g({ id: 'go', kind: 'once', date: D(20), title: 'Find an outfit', by: U.add(t, 5) }),
    g({ id: 'gd', kind: 'once', date: D(20), title: 'Tell someone', reached: D(4) }), g({ id: 'gp', kind: 'habit', date: D(20), title: 'On hold', per: 2, paused: true })
  ] });
  co.rerender();
};
