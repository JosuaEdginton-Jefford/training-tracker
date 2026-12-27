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
  // Back in Durham on 31 Dec after two weeks off and a chest infection: ease in, build, then push
  const UT2 = ['2:24-2:27', '2:24-2:27', '2:27-2:30', '2:24-2:27', '2:24-2:27'];
  const UT1 = [['2:15', '2:12', '2:09'], ['2:15', '2:12', '2:09'], ['2:15', '2:12', '2:09'], ['2:15', '2:12', '2:09'], ['2:14', '2:11', '2:08']];
  const SETS = [2, 2, 2, 3, 3];
  const RIR = [[3, 4], [3, 4], [3, 4], [2, 3], [1, 2]];
  const PHASE = ['Intro', 'Finding your weights', 'Back in: easy start', 'Build: add load', 'Push week'];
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
  const NOTE = { '2026-12-19': 'Travel day', '2026-12-24': 'Christmas Eve', '2026-12-25': 'Christmas Day', '2026-12-26': 'Boxing Day', '2026-12-31': "New Year's Eve, 12:53 train to Durham", '2027-01-01': "New Year's Day" };
  const UT1FEEL = [['RPE 7', 'settle in'], ['RPE 7-8', 'hold the split'], ['RPE 8', 'hardest piece, still in control']];

  function effort(L, wk) {
    let [a, b] = RIR[wk], why = '';
    if (L.inc === 'easy') { a = 4; b = 5; why = 'light day for your legs'; }
    else if (L.isNew && wk <= 3) { a++; b++; why = 'new lift, keep the form clean'; }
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
      GYM[gym].forEach((L, j) => { const sets = Math.min(SETS[wk], L.max || 9); lifts.push({ ...L, slot: gym + ':' + j, sets, target: sets + ' x ' + L.r, eff: effort(L, wk) }); });
      add('weights', 'Gym ' + gym, lifts.length + ' lifts');
    }
    if (code === 'UT2' || code === 'B+UT2') {
      add('ut2', "UT2 2x25'", UT2[wk]);
      for (let p = 1; p <= 2; p++) erg.push({ label: 'UT2 piece ' + p, target: "25' at " + UT2[wk] + ', rate 18-20', eff: { aim: 'RPE 4', why: 'easy and steady, you could hold a chat' } });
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

  // ---- Home plan: no gym, erg or weights, just a pull-up bar. Runs from HOME_FROM until the date set in the app. ----
  const HOME_FROM = '2026-12-24';
  const ROUTINES = {
    stretch: { title: 'Stretch, 15 minutes', how: "1 minute each side, and 1 minute in total for the doorway. Do it when you're warm.", moves: [
      'Kneel on one knee, push your hips forward (front of hip)', 'Heel on a low step, leg nearly straight, lean forward from the hips (hamstring)', 'On your back, ankle over the opposite knee, pull that leg in (glutes)',
      'Stand and pull your heel to your bum (quads)', 'Hands on a wall, one leg back, heel down (calf). Skip it if your foot niggles', 'Kneel with your hands on a chair, sink your chest and lean to one side (lats)',
      'Forearms on a door frame, step through (chest)', 'On your side with knees bent, open your top arm out behind you (upper back)'] },
    mobility: { title: 'Mobility, 15 minutes', how: '1 minute each, three times round.', moves: [
      'On hands and knees, slowly arch and round your back', 'Kneel on one knee, rock the front knee over your toes. Swap at 30 seconds', 'Back to a wall, slide your arms up and down it',
      'Hold a door frame and sit in a deep squat', 'Big slow arm circles, 30 seconds each way'] },
  };
  const CIRCUIT = [
    { n: 'Pull-ups', r: '8-10', inc: 'bw', note: 'Go round all five, then rest 2 minutes. 3 rounds. With the full 20 kg vest, do 3-5 reps' },
    { n: 'Split squat', r: '8-12 a leg', inc: 'bw', note: 'Wear the vest' },
    { n: 'Backpack row', r: '10-15', inc: 'bw', note: 'Bent over, with the vest or books in the backpack' },
    { n: 'Vest push-ups', r: '8-12', inc: 'bw', note: 'Chest to the floor' },
    { n: 'Pike push-ups', r: '8-12', inc: 'bw', note: 'No vest. Hips high, head towards the floor' },
  ];
  // Core is trained like any other muscle: two sessions that alternate by day, in sets and reps
  const CORE_FROM = HOME_FROM;
  const CORE_DAYS = [
    [{ n: 'Hanging leg raise', r: '8-12', inc: 'bw', note: 'Straight legs, 3 seconds to lower. At 12 reps on every set, take your feet to the bar' },
      { n: 'Weighted sit-up', r: '10-15', inc: 'bw', note: 'Feet under the sofa, hold the vest or a bag of books to your chest' }],
    [{ n: 'Towel slide-out', r: '6-12', inc: 'bw', note: 'Kneel with your hands on a towel, slide out as far as you can with a flat back, then pull back in' },
      { n: 'Side plank dips', r: '12-15 a side', inc: 'bw', note: 'Drop your hip to the floor and lift it back up' }],
  ];
  function withCore(p) {
    if (p.key < CORE_FROM || !p.items.some(it => it.id === 'core')) return p;
    const day = dayNum(p.key) % 2, core = CORE_DAYS[day].map((L, j) => ({ ...L, core: true, slot: 'core' + day + ':' + j, sets: 3, target: '3 x ' + L.r, eff: { aim: '1-3 reps in reserve · RPE 7-9', why: 'rest 60-90 seconds' } }));
    return { ...p, lifts: [...p.lifts, ...core], items: p.items.map(it => (it.id === 'core' ? { ...it, detail: '2 lifts x 3 sets' } : it)) };
  }
  const HOME_WEEK = ['circuit', 'run', 'circuit', 'run', 'rest', 'circuit', 'push'];
  const HOME_DAYS = { '2026-12-24': 'light', '2026-12-25': 'easy', '2026-12-26': 'push', '2026-12-27': 'circuit', '2026-12-28': 'push', '2026-12-29': 'circuit', '2026-12-30': 'easy', '2026-12-31': 'light' };
  const HOME_BACK = '2027-01-01'; // back in Durham the evening before
  const BOOST = ['2026-12-26', '2026-12-27', '2026-12-28', '2026-12-29'];
  // Only a date confirmed with the button (home.back) ends it. The older home.until is ignored: iPhones filled it in just from a tap.
  const backDate = home => (home && home.back) || (home && home.stay ? '' : HOME_BACK);
  const homeOn = (key, home) => key >= HOME_FROM && !(backDate(home) && key >= backDate(home));
  function homePlanOf(key) {
    const base = planOf(key), kind = HOME_DAYS[key] || HOME_WEEK[weekday(key)], clear = key <= '2027-01-03' ? ', if your chest is clear' : '';
    const items = [], lifts = [], add = (id, name, detail) => items.push({ id, name, detail });
    if (kind !== 'rest') {
      if (kind !== 'light' && kind !== 'run') add('mobility', 'Mobility', '15 min');
      if (kind === 'circuit') {
        CIRCUIT.forEach((L, j) => lifts.push({ ...L, slot: 'H:' + j, sets: 3, target: '3 x ' + L.r, eff: { aim: '2-3 reps in reserve · RPE 7-8', why: '' } }));
        add('weights', 'Circuit', '3 rounds' + clear);
      }
      if (kind === 'run') add('easy5k', 'Easy 5k', 'can talk' + clear);
      add('core', 'Core', '8 min'); add('stretch', 'Stretch', '15 min');
      if (kind === 'run' || kind === 'push') add('pushups', 'Push-ups', '150' + clear);
    }
    const title = { circuit: 'Home circuit', run: 'Easy 5k and core', push: 'Core and push-ups', easy: 'Core, stretch, mobility', light: 'Core and stretch', rest: 'Rest day' }[kind];
    const note = [base.note, BOOST.includes(key) ? 'x1.5 boost day' : ''].filter(Boolean).join(' · ');
    return withCore({ ...base, code: 'home-' + kind, gym: kind === 'circuit' ? 'H' : null, phase: 'Home plan', title, rest: kind === 'rest', note, items, lifts, erg: [], home: true, light: true });
  }

  // What to lift today, from the last time this lift was done on the same gym day
  const INC = { upper: 2.5, lower: 5 };
  const range = r => { const m = String(r).match(/(\d+)(?:-(\d+))?/); return m ? [+m[1], +(m[2] || m[1])] : [0, 0]; };
  function suggest(L, wk, history) {
    const prev = history.find(h => (h.sets || []).some(s => +s.reps > 0));
    if (!prev) return { last: '', when: '', aim: L.start ? 'Start at ' + L.start : L.inc === 'bw' ? 'go by reps, leave the kg blank if you use none' : 'find a weight that leaves ' + (L.eff ? L.eff.aim.split(' ·')[0] : 'a few reps in reserve') };
    const sets = prev.sets.filter(s => +s.reps > 0);
    const last = sets.map(s => (s.kg ? s.kg + ' x ' : 'BW x ') + s.reps).join(', ');
    const when = fmt(prev.key, { weekday: 'short', day: 'numeric', month: 'short' });
    const hi = range(L.r)[1], top = Math.max(...sets.map(s => +s.kg || 0));
    const working = sets.filter(s => (+s.kg || 0) === top);
    const hit = working.every(s => +s.reps >= hi);
    const kg = top ? top + ' kg' : '';
    let aim;
    if (L.inc === 'easy') aim = (kg || 'Same as last time') + ', kept easy';
    else if (!hit) aim = (kg ? kg + ', aim for ' : 'get ') + hi + ' on every set';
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
    team: ['Team sport', 1.25], ski: ['Skiing', 0.15, 'hours'],
    run5k: ['5k run, flat out', 1.5], run1k: ['Running', 0.2, 'km'], marathon: ['Marathon', 8],
    swim1k: ['Swim 1k steady', 0.5], swim2k: ['Swim 2k steady', 1.25], swim3k: ['Swim 3k steady', 2], swimT: ['Threshold swim', 1],
    bike30: ['Cycling, 30 min', 0.25], bike10k: ['Cycling', 0.5, 'x 10k'], bikeInt: ['Bike intervals, 45-60 min', 1],
  };
  const hasSets = s => (s || []).some(x => x && (x.kg || x.reps));
  const isCore = name => String(groupOf(name) || '').startsWith('core');
  const liftsLogged = data => Object.entries(data.lifts || {}).some(([n, s]) => !isCore(n) && hasSets(s));
  const splits = data => (data.erg || []).filter(e => e && e.split).length;
  function autoDone(id, data, plan) {
    if (id === 'weights') return liftsLogged(data);
    if (id === 'core') { const need = (plan.lifts || []).filter(L => L.core).length; return need > 0 && Object.entries(data.lifts || {}).filter(([n, s]) => isCore(n) && hasSets(s)).length >= need; }
    if (id === 'ut2') return plan.items.some(x => x.id === 'ut2') && splits(data) >= 2;
    if (id === 'ut1') return plan.items.some(x => x.id === 'ut1') && splits(data) >= 3;
    if (id === 'cardio') return (data.erg || []).some(e => e && Object.values(e).some(v => String(v).trim()));
    return false;
  }
  const done = (id, data, plan) => (data.ticks || []).includes(id) || autoDone(id, data, plan);
  function dayLines(data, plan) {
    const lines = [];
    for (const id of ['mobility', 'stretch', 'core', 'pushups', 'ut2', 'ut1']) if (done(id, data, plan)) lines.push([id, 1]);
    if (done('weights', data, plan)) lines.push([POINTS[data.weightsType] ? data.weightsType : plan.light ? 'weightsLight' : 'weights', 1]);
    if (done('easy5k', data, plan)) lines.push(['run1k', 5]);
    for (const x of data.extras || []) if (POINTS[x.type]) lines.push([x.type, Math.max(0, +x.count || 0)]);
    return lines;
  }
  const linePts = lines => lines.reduce((s, [t, c]) => s + POINTS[t][1] * c, 0);
  const TIERS = [
    ['Tier 3', 1.5, { ut1: 1, ut2: 2, stretch: 3, core: 3, weights: 1 }],
    ['Tier 2', 1.25, { ut1: 1, ut2: 2, stretch: 2, core: 2 }],
    ['Tier 1', 1.05, { ut2: 1, ut1: 1 }],
  ];
  function weekSummary(keys, get, today, pof = planOf) {
    const count = { ut1: 0, ut2: 0, stretch: 0, core: 0, weights: 0 }, days = [];
    let raw = 0;
    for (const k of keys) {
      const lines = dayLines(get(k) || {}, pof(k)), pts = linePts(lines);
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


  // ---- Similar movements, for the swap dropdown ----
  const ALTS = {
    squat: [['Hack squat', 'lower'], ['Leg press', 'lower'], ['Pendulum squat', 'lower'], ['Smith machine squat', 'lower'], ['Goblet squat', 'lower'], ['Belt squat', 'lower']],
    single: [['Split squat', 'lower'], ['Reverse lunge', 'lower'], ['Walking lunge', 'lower'], ['Step-up', 'lower'], ['Single-leg leg press', 'lower']],
    hpress: [['Bench press', 'upper'], ['DB bench press', 'upper'], ['Machine chest press', 'upper'], ['Smith machine bench press', 'upper'], ['Weighted push-ups', 'bw']],
    ipress: [['Incline press', 'upper'], ['Incline barbell press', 'upper'], ['Incline machine press', 'upper'], ['Smith machine incline press', 'upper']],
    vpress: [['Overhead press', 'upper'], ['Seated DB shoulder press', 'upper'], ['Machine shoulder press', 'upper'], ['Landmine press', 'upper'], ['Standing barbell press', 'upper']],
    hpull: [['Bent-over row', 'upper'], ['1-arm cable row', 'upper'], ['Chest-supported T-bar row', 'upper'], ['Seated cable row', 'upper'], ['Machine row', 'upper'], ['Seal row', 'upper'], ['1-arm DB row', 'upper'], ['Meadows row', 'upper']],
    vpull: [['Pull-ups', 'bw'], ['Chin-ups', 'bw'], ['Lat pulldown', 'upper'], ['Assisted pull-ups', 'bw'], ['1-arm cable pulldown', 'upper']],
    lateral: [['Lateral raise', 'iso'], ['Cable lateral raise', 'iso'], ['Machine lateral raise', 'iso'], ['Lean-away DB lateral raise', 'iso']],
    calf: [['Calf raise', 'iso'], ['Seated calf raise', 'iso'], ['Leg press calf raise', 'iso'], ['Smith machine calf raise', 'iso']],
    arms: [['Curl, pushdown', 'iso'], ['DB curl, overhead extension', 'iso'], ['Cable curl, skull crusher', 'iso'], ['Hammer curl, dip machine', 'iso'], ['Preacher curl, rope pushdown', 'iso']],
    quadiso: [['Leg extension', 'iso'], ['Sissy squat', 'iso']],
    chestiso: [['Pec deck', 'iso'], ['Cable fly', 'iso'], ['DB fly', 'iso']],
    rear: [['Rear delt fly', 'iso'], ['Face pull', 'iso'], ['Reverse pec deck', 'iso']],
    bicep: [['EZ curl', 'iso'], ['Hammer curl', 'iso'], ['Incline DB curl', 'iso'], ['Preacher curl', 'iso'], ['Cable curl', 'iso']],
    tricep: [['Rope pushdown', 'iso'], ['Overhead triceps extension', 'iso'], ['Skull crusher', 'iso'], ['Dip machine', 'iso']],
    hinge: [['Romanian deadlift', 'lower'], ['Deadlift', 'lower'], ['Trap bar deadlift', 'lower'], ['DB Romanian deadlift', 'lower'], ['Good morning', 'lower'], ['Back extension', 'iso'], ['Cable pull-through', 'iso']],
    glute: [['Hip thrust', 'lower'], ['Smith machine hip thrust', 'lower'], ['Glute bridge', 'lower']],
    kickback: [['Cable kickback', 'iso'], ['Glute kickback machine', 'iso'], ['Banded kickback', 'iso']],
    coreLegs: [['Hanging leg raise', 'bw'], ['Hanging knee raise', 'bw'], ['Lying leg raise', 'bw'], ['V-up', 'bw']],
    coreUp: [['Weighted sit-up', 'bw'], ['Sofa lean-back', 'bw'], ['Weighted crunch', 'bw'], ['Cable crunch', 'iso']],
    coreOut: [['Towel slide-out', 'bw'], ['Ab wheel', 'bw'], ['Weighted plank', 'bw']],
    coreSide: [['Side plank dips', 'bw'], ['Hanging twisting knee raise', 'bw'], ['Pallof press', 'iso']],
    ham: [['Lying leg curl', 'iso'], ['Seated leg curl', 'iso'], ['Nordic curl', 'bw']],
    abductor: [['Hip abduction machine', 'iso'], ['Cable hip abduction', 'iso'], ['Banded side walk', 'bw']],
  };
  const GROUP_NAMES = { squat: 'Squats and leg press', single: 'Lunges and split squats', hpress: 'Chest press', ipress: 'Incline press', vpress: 'Shoulder press', hpull: 'Rows', vpull: 'Pull-ups and pulldowns', lateral: 'Lateral raises', calf: 'Calves', arms: 'Arm pairs', quadiso: 'Quads', chestiso: 'Chest flys', rear: 'Rear delts', bicep: 'Biceps', tricep: 'Triceps', hinge: 'Hinges', glute: 'Glutes', kickback: 'Glute kickbacks', abductor: 'Hip abduction', ham: 'Hamstrings', coreLegs: 'Core: leg raises', coreUp: 'Core: sit-ups', coreOut: 'Core: planks and roll-outs', coreSide: 'Core: sides' };
  const CARDIO = ['Erg', 'Run', 'Run-walk', 'Walk', 'Bike', 'Swim', 'Pilates', 'Yoga', 'Core', 'Class'];
  const lc = s => String(s || '').toLowerCase();
  const groupOf = name => Object.keys(ALTS).find(g => ALTS[g].some(([n]) => lc(n) === lc(name))) || null;
  const altsFor = (L) => { const g = L.g || groupOf(L.n); return g && ALTS[g] ? ALTS[g].map(([n]) => n) : []; };
  const incOf = name => { const g = groupOf(name), hit = g && ALTS[g].find(([n]) => lc(n) === lc(name)); return hit ? hit[1] : 'upper'; };

  // Which exercise fills a slot on a day: what was logged there, else your chosen swap, else the plan's
  function resolveLifts(plan, data, swaps, effortFn) {
    const logged = Object.keys((data && data.lifts) || {});
    const taken = new Set(plan.lifts.map(L => lc(L.n)));
    return plan.lifts.map(L => {
      const group = altsFor(L).map(lc);
      const fromLog = logged.find(n => lc(n) === lc(L.n)) || logged.find(n => group.includes(lc(n)) && !taken.has(lc(n)));
      const name = fromLog || (swaps && swaps[L.slot]) || L.n;
      if (lc(name) === lc(L.n)) return { ...L, base: L.n };
      const M = { ...L, base: L.n, n: name, inc: L.inc === 'easy' ? 'easy' : incOf(name), isNew: false, start: '', note: '' };
      M.eff = effortFn ? effortFn(M) : L.eff;
      return M;
    });
  }

  // ---- A plain programme for a friend: a weekly template from a JSON file in /plans ----
  function genericEngine(cfg) {
    const week = cfg.week || [], sets = +cfg.sets || 3;
    const rr = String(cfg.rir || '2-3').split('-').map(Number), R = [rr[0], Number.isFinite(rr[1]) ? rr[1] : rr[0]];
    const kcal = +cfg.kcal || 0, protein = +cfg.protein || 0;
    const effortG = L => {
      let [a, b] = L.rir ? String(L.rir).split('-').map(Number).concat([]) : R; if (!Number.isFinite(b)) b = a;
      let why = '';
      if (L.inc === 'iso' && !L.rir) { a = Math.max(a - 1, 0); b = Math.max(b - 1, 1); why = 'small muscle, safe to push closer'; }
      const span = (x, y) => (x === y ? String(x) : x + '-' + y);
      return { aim: span(a, b) + ' reps in reserve · RPE ' + span(10 - b, 10 - a), why };
    };
    function planOfG(key) {
      const started = !cfg.start || key >= cfg.start;
      const code = started ? week[weekday(key)] || 'Rest' : '-';
      const sess = (cfg.sessions || {})[code];
      const list = sess ? (Array.isArray(sess) ? sess : sess.lifts || []) : [];
      const lifts = list.map((L, j) => { const s = +L.sets || sets, M = { ...L, inc: L.inc || incOf(L.n), slot: code + ':' + j, sets: s, target: s + ' x ' + L.r }; M.eff = effortG(M); return M; });
      const items = [], obj = sess && !Array.isArray(sess) ? sess : {};
      const erg = (obj.cardio || []).map(c => ({ label: c.label, target: c.target || '', note: c.note || '', fields: c.fields || ['split', 'rate'], eff: c.rpe ? { aim: 'RPE ' + c.rpe, why: c.why || '' } : null }));
      if (lifts.length) { if (cfg.warmup !== false) items.push({ id: 'mobility', name: 'Warm-up', detail: cfg.warmup || '10 min' }); items.push({ id: 'weights', name: code, detail: lifts.length + ' lifts', main: true }); }
      for (const x of obj.extras || []) items.push({ id: x.id || lc(x.name).replace(/[^a-z0-9]+/g, '-'), name: x.name, detail: x.detail || '', main: !!x.main });
      if (erg.length) items.push({ id: 'cardio', name: erg.length > 1 ? erg.length + ' pieces' : erg[0].label, detail: 'from what you log', main: true });
      return { key, code, gym: lifts.length ? code : null, session: !!sess, week: 0, wk: -1, phase: cfg.phase || '', title: sess ? code : started ? 'Rest day' : 'Not started yet', rest: !sess, note: '', items, lifts, erg };
    }
    const kr = cfg.kcalRange, pr = cfg.proteinRange;
    function foodTargetG(key, get) {
      if (kr) return { target: +kr[1], min: +kr[0], max: +kr[1], range: true, owed: 0 };
      if (!kcal) return { target: 0, owed: 0 };
      if (!cfg.rollover) return { target: kcal, owed: 0 };
      let owed = 0;
      for (let k = mondayOf(key); k < key; k = addDays(k, 1)) { const e = +(((get(k) || {}).food || {}).kcal) || 0; if (e > 0) owed += kcal - e; }
      const lo = +cfg.kcalMin || kcal - 800, hi = +cfg.kcalMax || kcal + 800;
      return { target: Math.max(lo, Math.min(hi, kcal + owed)), owed, capped: kcal + owed > hi ? 'high' : kcal + owed < lo ? 'low' : '' };
    }
    return { id: cfg.id || 'friend', name: cfg.name || '', challenge: false, kcal: kr ? +kr[1] : kcal, protein: pr ? +pr[0] : protein, proteinRange: pr ? [+pr[0], +pr[1]] : null, kcalRange: kr ? [+kr[0], +kr[1]] : null, rollover: !!cfg.rollover && !kr, planOf: planOfG, foodTarget: foodTargetG, effortFor: effortG };
  }
  // Your own engine: the Christmas challenge block above
  const mainEngine = { id: 'main', name: '', challenge: true, kcal: KCAL, protein: PROTEIN, rollover: true, planOf, foodTarget, effortFor: null };
  function engineFor(profile, cfg) {
    if (profile && profile !== 'main' && cfg) return genericEngine({ ...cfg, id: profile });
    return { ...mainEngine, effortFor: (L, wk) => effort(L, Math.max(0, wk || 0)) };
  }

  const Plan = { HOME_FROM, backDate, withCore, isCore, ROUTINES, homeOn, homePlanOf, GROUP_NAMES, CARDIO, ALTS, groupOf, altsFor, incOf, resolveLifts, genericEngine, engineFor, DAY, ROLL, START, POINTS, TIERS, KCAL, PROTEIN, dayNum, keyOf, addDays, todayKey, weekday, mondayOf, fmt, planOf, effort, suggest, autoDone, done, dayLines, linePts, weekSummary, foodTarget, range };
  if (typeof module === 'object' && module.exports) module.exports = Plan; else root.Plan = Plan;
})(typeof self !== 'undefined' ? self : this);
