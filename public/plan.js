// The training plan, the points sheet and the food rules. No DOM here, so tests can load it in Node.
(function (root) {
  'use strict';
  const DAY = 86400000, ROLL = 0; // the day changes at midnight; raise this (in ms) to count late sessions for the day before
  const pad = n => String(n).padStart(2, '0');
  const dayNum = key => Date.UTC(+key.slice(0, 4), +key.slice(5, 7) - 1, +key.slice(8, 10)) / DAY;
  const keyOf = n => new Date(n * DAY).toISOString().slice(0, 10);
  const addDays = (key, k) => keyOf(dayNum(key) + k);
  const todayKey = (now = Date.now()) => { const d = new Date(now - ROLL); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  const weekday = key => (new Date(dayNum(key) * DAY).getUTCDay() + 6) % 7; // Monday is 0
  const mondayOf = key => addDays(key, -weekday(key));
  const FMT = new Map();
  const fmt = (key, opts) => { const id = JSON.stringify(opts); if (!FMT.has(id)) FMT.set(id, new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...opts })); return FMT.get(id).format(new Date(dayNum(key) * DAY)); };

  // Five weeks from Mon 14 Dec 2026. Week 1 was mostly missed, so Week 2 repeats its loading.
  const START = '2026-12-14';
  const UT2 = '2:24-2:27';
  const UT1 = [['2:15', '2:12', '2:09'], ['2:15', '2:12', '2:09'], ['2:14', '2:11', '2:08'], ['2:12', '2:09', '2:06'], ['2:12', '2:09', '2:06']];
  const SETS = [2, 2, 3, 3, 2];
  const RIR = [[3, 4], [3, 4], [2, 3], [1, 2], [3, 3]];
  const PHASE = ['Intro', 'Finding your weights', 'Build: add load', 'Heavy week: rep PBs', 'Lighter week'];
  const GYM = {
    A: [
      { n: 'Hack squat', r: '8-10', inc: 'lower', isNew: true },
      { n: 'Bench press', r: '6-8', inc: 'upper' },
      { n: 'Bent-over row', r: '8-10', inc: 'upper', start: '60 kg' },
      { n: 'Split squat', r: '8 a leg', inc: 'lower', isNew: true },
      { n: 'Lateral raise', r: '12-15', inc: 'iso', max: 2 },
    ],
    B: [
      { n: 'Overhead press', r: '6-8', inc: 'upper', note: 'Smith machine' },
      { n: 'Pull-ups', r: '6-10', inc: 'bw' },
      { n: '1-arm cable row', r: '10 a side', inc: 'upper' },
      { n: 'Leg press', r: '12-15 easy', inc: 'easy', max: 2 },
      { n: 'Calf raise', r: '12-15', inc: 'iso', max: 2 },
    ],
    C: [
      { n: 'Leg press', r: '8-10 heavy', inc: 'lower' },
      { n: 'Incline press', r: '8-12', inc: 'upper' },
      { n: 'Bent-over row', r: '10-12', inc: 'upper', start: "about 10 kg under Monday's row" },
      { n: 'Lateral raise', r: '12-15', inc: 'iso', max: 2 },
      { n: 'Curl, pushdown', r: '10-12', inc: 'iso', max: 2 },
    ],
  };
  const WEEK = ['A', 'UT2', 'B', 'UT1', 'Rest', 'C', 'UT2'];
  const WEEK1 = ['Pull', '-', 'B+UT2', 'UT1', 'C', 'Rest', 'UT2'];
  const TITLE = { A: 'Gym A', B: 'Gym B', C: 'Gym C', UT1: "UT1 3x10'", UT2: "UT2 2x25'", 'B+UT2': 'Gym B, then UT2', Rest: 'Rest day', Pull: 'Pull session', '-': 'Nothing planned' };
  const NOTE = { '2026-12-19': 'Travel day', '2026-12-24': 'Christmas Eve', '2026-12-25': 'Christmas Day', '2026-12-26': 'Boxing Day', '2026-12-31': "New Year's Eve", '2027-01-01': "New Year's Day" };
  const UT1FEEL = [['RPE 7', 'settle in'], ['RPE 7-8', 'hold the split'], ['RPE 8', 'hardest piece, still in control']];

  function effort(L, wk) {
    let [a, b] = RIR[wk], why = '';
    if (L.inc === 'easy') { a = 4; b = 5; why = 'light day for your legs'; }
    else if (L.isNew && wk <= 1) { a++; b++; why = 'new lift, keep the form clean'; }
    else if (L.inc === 'iso') { a = Math.max(a - 1, 0); b = Math.max(b - 1, 1); why = 'small muscle, safe to push closer'; }
    const span = (x, y) => (x === y ? String(x) : x + '-' + y);
    return { aim: span(a, b) + ' reps in reserve · RPE ' + span(10 - b, 10 - a), why };
  }

  function planOf(key) {
    const i = dayNum(key) - dayNum(START), w = Math.floor(i / 7), d = ((i % 7) + 7) % 7, wk = Math.max(0, Math.min(w, 4));
    const code = i < 0 ? '-' : w === 0 ? WEEK1[d] : WEEK[d];
    const gym = code === 'B+UT2' ? 'B' : GYM[code] ? code : null;
    const items = [], lifts = [], erg = [], add = (id, name, detail) => items.push({ id, name, detail });
    if (gym) {
      add('mobility', 'Mobility', '15 min warm-up');
      GYM[gym].forEach(L => { const sets = Math.min(SETS[wk], L.max || 9); lifts.push({ ...L, sets, target: sets + ' x ' + L.r, eff: effort(L, wk) }); });
      add('weights', 'Gym ' + gym, lifts.length + ' lifts');
    }
    if (code === 'UT2' || code === 'B+UT2') {
      add('ut2', "UT2 2x25'", UT2);
      for (let p = 1; p <= 2; p++) erg.push({ label: 'UT2 piece ' + p, target: "25' at " + UT2 + ', rate 18-20', eff: { aim: 'RPE 4', why: 'easy and steady, you could hold a chat' } });
    }
    if (code === 'UT1') {
      add('ut1', "UT1 3x10'", UT1[wk][0] + ' to ' + UT1[wk][2]);
      [22, 24, 26].forEach((r, j) => erg.push({ label: 'UT1 piece ' + (j + 1), target: "10' at " + UT1[wk][j] + ', rate ' + r + ', 5 min rest', eff: { aim: UT1FEEL[j][0], why: UT1FEEL[j][1] } }));
    }
    if (code === 'UT2') { add('stretch', 'Stretch', '15 min'); add('core', 'Core', '8 min'); add('pushups', 'Push-ups', '150'); }
    else if (code === 'UT1' || code === 'B+UT2') { add('stretch', 'Stretch', '15 min'); add('core', 'Core', '8 min'); }
    else if (gym === 'C') { add('core', 'Core', '8 min'); add('stretch', 'Stretch', '15 min'); }
    else if (gym) add('core', 'Core', '8 min');
    return { key, code, gym, week: i < 0 ? 0 : w + 1, wk, phase: i < 0 ? '' : PHASE[wk], title: TITLE[code], rest: code === 'Rest', note: NOTE[key] || '', items, lifts, erg };
  }

  // What to lift today, from the last time this lift was done on the same gym day
  const INC = { upper: 2.5, lower: 5 };
  const range = r => { const m = String(r).match(/(\d+)(?:-(\d+))?/); return m ? [+m[1], +(m[2] || m[1])] : [0, 0]; };
  function suggest(L, wk, history) {
    const prev = history.find(h => (h.sets || []).some(s => +s.reps > 0));
    if (!prev) return { last: '', when: '', aim: L.start ? 'Start at ' + L.start : 'First time: find a weight that leaves ' + (L.eff ? L.eff.aim.split(' ·')[0] : 'a few reps in reserve') };
    const sets = prev.sets.filter(s => +s.reps > 0);
    const last = sets.map(s => (s.kg ? s.kg + ' x ' : 'BW x ') + s.reps).join(', ');
    const when = fmt(prev.key, { weekday: 'short', day: 'numeric', month: 'short' });
    const hi = range(L.r)[1], top = Math.max(...sets.map(s => +s.kg || 0));
    const working = sets.filter(s => (+s.kg || 0) === top);
    const hit = working.every(s => +s.reps >= hi);
    const kg = top ? top + ' kg' : '';
    let aim;
    if (wk === 4) aim = (kg || 'Same as last time') + ', stopping earlier';
    else if (L.inc === 'easy') aim = (kg || 'Same as last time') + ', kept easy';
    else if (!hit) aim = (kg ? kg + ', ' : '') + 'aim for ' + hi + ' on every set';
    else if (L.inc === 'bw') aim = 'Add 2.5 kg, or keep adding reps';
    else if (L.inc === 'iso') aim = 'One step up from ' + (kg || 'last time');
    else aim = top + INC[L.inc] + ' kg';
    return { last, when, aim };
  }

  // The challenge's points sheet (updated version). A third field marks items counted per unit.
  const POINTS = {
    mobility: ['15 min mobility', 0.5], stretch: ['15 min stretching', 0.5], core: ['8 min core', 0.75], pushups: ['150 push-ups', 1],
    weights: ['Weights, 45-60 min', 1], weightsHeavy: ['Weights, 1.5 hr heavy', 1.25], weightsLight: ['Circuits or light weights', 0.5],
    ut2: ["UT2 2x25'", 1.25], ut1: ['UT1 piece', 1.25], water4k: ['Water rowing', 0.5, 'x 4k'],
    team: ['Team sport', 1.25], ski: ['Skiing, 2 hours', 0.5],
    run5k: ['5k run, flat out', 1], run1k: ['Running', 0.1, 'km'], marathon: ['Marathon', 8],
    swim1k: ['Swim 1k steady', 0.5], swim2k: ['Swim 2k steady', 1.25], swim3k: ['Swim 3k steady', 2], swimT: ['Threshold swim', 1],
    bike30: ['Cycling, 30 min', 0.25], bike10k: ['Cycling', 0.5, 'x 10k'], bikeInt: ['Bike intervals, 45-60 min', 1],
  };
  const liftsLogged = data => Object.values(data.lifts || {}).some(s => (s || []).some(x => x && (x.kg || x.reps)));
  const splits = data => (data.erg || []).filter(e => e && e.split).length;
  function autoDone(id, data, plan) {
    if (id === 'weights') return liftsLogged(data);
    if (id === 'ut2') return plan.items.some(x => x.id === 'ut2') && splits(data) >= 2;
    if (id === 'ut1') return plan.items.some(x => x.id === 'ut1') && splits(data) >= 3;
    return false;
  }
  const done = (id, data, plan) => (data.ticks || []).includes(id) || autoDone(id, data, plan);
  function dayLines(data, plan) {
    const lines = [];
    for (const id of ['mobility', 'stretch', 'core', 'pushups', 'ut2', 'ut1']) if (done(id, data, plan)) lines.push([id, 1]);
    if (done('weights', data, plan)) lines.push([POINTS[data.weightsType] ? data.weightsType : 'weights', 1]);
    for (const x of data.extras || []) if (POINTS[x.type]) lines.push([x.type, Math.max(0, +x.count || 0)]);
    return lines;
  }
  const linePts = lines => lines.reduce((s, [t, c]) => s + POINTS[t][1] * c, 0);
  const TIERS = [
    ['Tier 3', 1.5, { ut1: 1, ut2: 2, stretch: 3, core: 3, weights: 1 }],
    ['Tier 2', 1.25, { ut1: 1, ut2: 2, stretch: 2, core: 2 }],
    ['Tier 1', 1.05, { ut2: 1, ut1: 1 }],
  ];
  function weekSummary(keys, get, today) {
    const count = { ut1: 0, ut2: 0, stretch: 0, core: 0, weights: 0 }, days = [];
    let raw = 0;
    for (const k of keys) {
      const lines = dayLines(get(k) || {}, planOf(k)), pts = linePts(lines);
      raw += pts; days.push({ key: k, pts });
      for (const [t, c] of lines) { const g = t.startsWith('weights') ? 'weights' : t; if (g in count) count[g] += t === 'ut1' || t === 'ut2' ? c : Math.min(c, 1); }
    }
    const hit = TIERS.find(([, , need]) => Object.entries(need).every(([g, n]) => count[g] >= n));
    const restDay = days.some(d => d.key <= today && d.pts === 0);
    return { raw, count, need: TIERS[0][2], tier: hit ? hit[0] : 'No tier', mult: hit ? hit[1] : 1, rest: raw >= 10 && restDay ? 2 : 0, restDay, days };
  }

  // Food: 3,800 a day, misses and surpluses roll forward within the week, each day capped 3,000-4,600
  const KCAL = 3800, PROTEIN = 130, LOW = 3000, HIGH = 4600, FIXED = ['2026-12-25', '2026-12-26'];
  function foodTarget(key, get) {
    if (FIXED.includes(key)) return { target: KCAL, owed: 0, fixed: true };
    let owed = 0;
    for (let k = mondayOf(key); k < key; k = addDays(k, 1)) {
      if (FIXED.includes(k)) continue;
      const e = +(((get(k) || {}).food || {}).kcal) || 0;
      if (e > 0) owed += KCAL - e;
    }
    const raw = KCAL + owed;
    return { target: Math.max(LOW, Math.min(HIGH, raw)), owed, capped: raw > HIGH ? 'high' : raw < LOW ? 'low' : '' };
  }

  const Plan = { DAY, ROLL, START, POINTS, TIERS, KCAL, PROTEIN, dayNum, keyOf, addDays, todayKey, weekday, mondayOf, fmt, planOf, effort, suggest, autoDone, done, dayLines, linePts, weekSummary, foodTarget, range };
  if (typeof module === 'object' && module.exports) module.exports = Plan; else root.Plan = Plan;
})(typeof self !== 'undefined' ? self : this);
