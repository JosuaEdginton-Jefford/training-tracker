// Run with: node tests/test.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const P = require('../public/plan.js');

// ---- Plan ----
const p = k => P.planOf(k);
assert.equal(p('2026-12-21').code, 'A');
assert.equal(p('2026-12-21').week, 2);
assert.equal(p('2026-12-21').lifts[0].target, '2 x 8-10', 'Week 2 repeats 2 sets');
assert.match(p('2026-12-21').lifts[0].eff.aim, /^4-5 reps in reserve/, 'hack squat is new in week 2');
assert.match(p('2027-01-04').lifts[1].eff.aim, /^2-3 reps in reserve/, 'week 4 builds');
assert.equal(p('2027-01-04').lifts[1].target, '3 x 6-8');
assert.equal(p('2026-12-24').code, 'UT1');
assert.match(p('2026-12-24').erg[0].target, /2:15, rate 22/);
assert.match(p('2027-01-14').erg[2].target, /2:08, rate 26/);
assert.equal(p('2026-12-25').rest, true);
assert.equal(p('2026-12-16').gym, 'B', 'week 1 Wednesday was Gym B plus UT2');
assert.deepEqual(p('2026-12-27').items.map(i => i.id), ['ut2', 'stretch', 'core', 'pushups']);
assert.equal(P.mondayOf('2026-12-27'), '2026-12-21');
assert.equal(P.todayKey(new Date(2026, 11, 21, 0, 5).getTime()), '2026-12-21', 'the day changes at midnight');
assert.equal(P.todayKey(new Date(2026, 11, 20, 23, 55).getTime()), '2026-12-20');
assert.equal(P.todayKey(new Date(2026, 11, 21, 6, 0).getTime()), '2026-12-21');

// ---- Suggestions ----
const bench = p('2026-12-21').lifts[1];
assert.equal(P.suggest(bench, 1, []).aim, 'find a weight that leaves 3-4 reps in reserve');
assert.equal(P.suggest(bench, 2, [{ key: '2026-12-21', sets: [{ kg: '50', reps: '8' }, { kg: '50', reps: '8' }] }]).aim, '52.5 kg');
assert.equal(P.suggest(bench, 2, [{ key: '2026-12-21', sets: [{ kg: '50', reps: '8' }, { kg: '50', reps: '6' }] }]).aim, '50 kg, aim for 8 on every set');
const row = p('2026-12-21').lifts[2];
assert.equal(P.suggest(row, 1, []).aim, 'Start at 60 kg');
const pull = p('2026-12-23').lifts[1];
assert.equal(P.suggest(pull, 2, [{ key: '2026-12-23', sets: [{ reps: '10' }, { reps: '10' }] }]).aim, 'Add 2.5 kg, or keep adding reps');
assert.equal(P.suggest(pull, 2, [{ key: '2026-12-23', sets: [{ reps: '10' }, { reps: '10' }] }]).last, 'BW x 10, BW x 10');

// ---- Food: reproduces the week 1 food log ----
const days = { '2026-12-14': 4271, '2026-12-15': 2360, '2026-12-16': 2300, '2026-12-17': 2100, '2026-12-18': 2950 };
const get = k => (days[k] ? { food: { kcal: String(days[k]) } } : null);
assert.equal(P.foodTarget('2026-12-14', get).target, 3800);
assert.equal(P.foodTarget('2026-12-15', get).target, 3329);
assert.equal(P.foodTarget('2026-12-16', get).target, 4600);
assert.equal(P.foodTarget('2026-12-17', get).target, 4600);
assert.equal(P.foodTarget('2026-12-19', get).owed, 5019, '5,019 owed by Saturday, as in the plan');
assert.equal(P.foodTarget('2026-12-21', get).target, 3800, 'resets on Monday');
assert.equal(P.foodTarget('2026-12-25', () => ({ food: { kcal: '1000' } })).target, 3800, 'Christmas is fixed');
const xmas = { '2026-12-25': 1000, '2026-12-26': 6000 };
assert.equal(P.foodTarget('2026-12-27', k => (xmas[k] ? { food: { kcal: String(xmas[k]) } } : null)).target, 3800, 'Christmas and Boxing Day count as 3,800');
assert.equal(P.foodTarget('2026-12-22', () => ({ food: { kcal: '1000' } })).target, 4600);
assert.equal(P.foodTarget('2026-12-22', () => ({ food: { kcal: '5000' } })).target, 3000, 'floor of 3,000');

// ---- Points: a full Week 2 reaches Tier 3 ----
const W2 = {
  '2026-12-21': { lifts: { 'Hack squat': [{ kg: '60', reps: '10' }] }, ticks: ['mobility', 'core'] },
  '2026-12-22': { ticks: ['ut2', 'stretch', 'core', 'pushups'] },
  '2026-12-23': { lifts: { 'Overhead press': [{ kg: '40', reps: '8' }] }, ticks: ['mobility', 'core'] },
  '2026-12-24': { erg: [{ split: '2:15' }, { split: '2:12' }, { split: '2:09' }], ticks: ['stretch', 'core'] },
  '2026-12-26': { lifts: { 'Leg press': [{ kg: '120', reps: '10' }] }, ticks: ['mobility', 'core', 'stretch'] },
  '2026-12-27': { erg: [{ split: '2:25' }, { split: '2:25' }], ticks: ['stretch', 'core', 'pushups'] },
};
const keys = Array.from({ length: 7 }, (_, i) => P.addDays('2026-12-21', i));
const sum = P.weekSummary(keys, k => W2[k], '2026-12-27');
assert.equal(sum.raw, 16.75, 'base week is 16.75 points');
assert.equal(sum.tier, 'Tier 3');
assert.equal(sum.mult, 1.5);
assert.equal(sum.rest, 2, 'Christmas Day is the rest day');
assert.equal(Math.round((sum.raw * sum.mult + sum.rest) * 100) / 100, 27.13);
const noUT1 = P.weekSummary(keys, k => (k === '2026-12-24' ? {} : W2[k]), '2026-12-27');
assert.equal(noUT1.mult, 1, 'no UT1 means no multiplier');

// ---- Week 1 as it happened: 4.5 points ----
const W1 = { '2026-12-14': { extras: [{ type: 'weightsHeavy', count: 1 }, { type: 'stretch', count: 1 }] }, '2026-12-16': { lifts: { 'Overhead press': [{ kg: '53.3', reps: '8' }] }, erg: [{ split: '2:20.8' }, { split: '2:20.8' }], ticks: ['stretch'] } };
const k1 = Array.from({ length: 7 }, (_, i) => P.addDays('2026-12-14', i));
const s1 = P.weekSummary(k1, k => W1[k], '2026-12-20');
assert.equal(s1.raw, 4.5);
assert.equal(s1.mult, 1);
console.log('plan, food and points: all passed');

// ---- Swaps ----
const gymA = P.planOf('2026-12-28');
assert.ok(P.altsFor(gymA.lifts[1]).includes('DB bench press'));
assert.ok(!P.altsFor({ n: 'Bent-over row' }).some(n => /deadlift|hip thrust|back extension|leg curl/i.test(n)));
let res = P.resolveLifts(gymA, {}, { 'A:1': 'DB bench press' }, M => P.effort(M, gymA.wk));
assert.equal(res[1].n, 'DB bench press');
assert.equal(res[1].base, 'Bench press');
assert.equal(res[1].r, '6-8', 'keeps the slot rep range');
res = P.resolveLifts(gymA, { lifts: { 'Bench press': [{ kg: '50', reps: '8' }] } }, { 'A:1': 'DB bench press' }, null);
assert.equal(res[1].n, 'Bench press', 'a day keeps what was logged on it');
res = P.resolveLifts(gymA, { lifts: { 'Machine chest press': [{ kg: '40', reps: '8' }] } }, {}, null);
assert.equal(res[1].n, 'Machine chest press', 'a logged alternative shows on its day');
assert.equal(P.resolveLifts(P.planOf('2026-12-23'), {}, { 'B:3': 'Hack squat' }, M => P.effort(M, 1))[3].inc, 'easy', 'the light leg day stays light');

// ---- A friend's plan ----
const fs = await import('node:fs');
const sam = P.engineFor('sam', JSON.parse(fs.readFileSync(new URL('../public/plans/example.json', import.meta.url))));
assert.equal(sam.challenge, false);
assert.equal(sam.planOf('2026-12-27').title, 'Not started yet');
const push = sam.planOf('2026-12-28');
assert.equal(push.title, 'Push');
assert.equal(push.lifts[0].target, '3 x 5-8');
assert.equal(push.lifts[2].target, '2 x 12-15');
assert.match(push.lifts[0].eff.aim, /^1-2 reps in reserve/);
assert.match(push.lifts[2].eff.aim, /^0-1 reps in reserve/, 'isolation goes one closer');
assert.ok(push.items.some(i => i.name === 'Core'));
assert.match(sam.planOf('2026-12-30').lifts[0].eff.aim, /^2-3/, 'per-lift reps in reserve');
assert.equal(sam.planOf('2026-12-31').rest, true);
assert.equal(sam.foodTarget('2026-12-29', () => ({ food: { kcal: '1000' } })).target, 2900, 'no rollover unless asked');
const main = P.engineFor('main');
assert.equal(main.challenge, true);
assert.equal(main.planOf('2026-12-21').title, 'Gym A');
console.log('swaps and profiles: all passed');

// ---- Lily: cardio days and a calorie range ----
const lily = P.engineFor('lily', JSON.parse(fs.readFileSync(new URL('../public/plans/lily.json', import.meta.url))));
const tue = lily.planOf('2026-12-22');
assert.equal(tue.title, 'Pilates and erg');
assert.deepEqual(tue.erg[0].fields, ['minutes', 'rate']);
assert.deepEqual(tue.items.map(i => i.name), ['Core workout', 'Leg and general Pilates', 'Erg, easy (evening)']);
assert.equal(P.autoDone('cardio', { erg: [{ minutes: '25' }] }, tue), true);
assert.equal(lily.planOf('2026-12-26').title, 'Glutes');
assert.equal(lily.planOf('2026-12-26').lifts[1].n, 'Romanian deadlift');
assert.ok(P.altsFor({ n: 'Hip abduction machine' }).length > 1);
assert.ok(P.altsFor({ n: 'Romanian deadlift' }).includes('Deadlift'));
assert.ok(P.altsFor({ n: 'Hip thrust' }).includes('Glute bridge'));
assert.equal(lily.planOf('2026-12-27').rest, true);
const lf = lily.foodTarget('2026-12-22', () => null);
assert.deepEqual([lf.min, lf.max, lf.range], [1700, 2000, true]);
assert.deepEqual(lily.proteinRange, [65, 75]);
console.log('lily: all passed');

// ---- Points sheet of 24 Dec ----
assert.equal(P.linePts([['run5k', 1]]), 1.5);
assert.equal(P.linePts([['run1k', 5]]), 1);
assert.ok(Math.abs(P.linePts([['ski', 2]]) - 0.3) < 1e-9);
console.log('points sheet: all passed');

// ---- Home plan ----
const H = P.homePlanOf;
assert.equal(P.homeOn('2026-12-23'), false);
assert.equal(P.homeOn('2026-12-24'), true);
assert.equal(P.homeOn('2027-01-10', { back: '2027-01-10' }), false, 'gym plan returns on the day you are back');
assert.equal(P.homeOn('2027-01-09', { back: '2027-01-10' }), true);
assert.deepEqual(H('2026-12-25').items.map(i => i.id), ['mobility', 'core', 'stretch']);
const all = k => P.linePts(P.dayLines({ ticks: H(k).items.map(i => i.id) }, H(k)));
assert.equal(all('2026-12-24'), 1.25);
assert.equal(all('2026-12-25'), 1.75);
assert.equal(all('2026-12-26'), 2.75);
assert.equal(all('2026-12-27'), 2.25, 'circuit counts as 0.5');
assert.equal(all('2027-01-05'), 3.25, 'easy 5k is 1 point');
assert.equal(all('2027-01-08'), 0);
const hk = Array.from({ length: 7 }, (_, i) => P.addDays('2027-01-04', i));
const hs = P.weekSummary(hk, k => ({ ticks: H(k).items.map(i => i.id) }), '2027-01-10', H);
assert.equal(hs.raw + hs.rest, 18);
// Core as sets and reps, alternating by day
const cA = H('2026-12-26').lifts.filter(L => L.core).map(L => L.n), cB = H('2026-12-27').lifts.filter(L => L.core).map(L => L.n);
assert.equal(cA.length, 2); assert.equal(cB.length, 2); assert.notDeepEqual(cA, cB);
assert.deepEqual(H('2026-12-28').lifts.filter(L => L.core).map(L => L.n), cA);
const one = { lifts: { [cA[0]]: [{ reps: '10' }] } }, both = { lifts: { [cA[0]]: [{ reps: '10' }], [cA[1]]: [{ kg: '20', reps: '12' }] } };
assert.equal(P.linePts(P.dayLines(one, H('2026-12-26'))), 0, 'half the core session is not a tick');
assert.equal(P.linePts(P.dayLines(both, H('2026-12-26'))), 0.75, 'core sets score as core, not as weights');
assert.equal(P.withCore(P.planOf('2027-01-05')).lifts.length, 2, 'core sets also show on erg days');
assert.equal(P.withCore(P.planOf('2026-12-21')).lifts.length, 5, 'days before the change stay as they were');
console.log('home plan: all passed');

// ---- The version shown in the app matches the cache that serves it ----
const swV = fs.readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8').match(/training-(v\d+)/)[1];
const appV = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8').match(/VERSION = '(v\d+)'/)[1];
assert.equal(swV, appV);

assert.equal(P.homeOn('2026-12-27', { until: '2026-12-24' }), true, 'a date filled in by a stray tap no longer ends the home plan');

// ---- Back in Durham on the evening of 31 Dec ----
assert.equal(P.homeOn('2026-12-31'), true); assert.equal(P.homeOn('2027-01-01'), false);
assert.equal(P.homeOn('2027-01-01', { stay: true }), true, 'can stay on the home plan');
assert.deepEqual(H('2026-12-31').items.map(i => i.id), ['core', 'stretch']);
assert.equal(p('2027-01-01').rest, true);
assert.equal(p('2027-01-02').lifts[0].target, '2 x 8-10 heavy');
assert.match(p('2027-01-03').erg[0].target, /2:27-2:30/);
assert.match(p('2027-01-11').lifts[1].eff.aim, /^1-2/);
console.log('return to Durham: all passed');
