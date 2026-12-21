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
assert.match(p('2026-12-28').lifts[0].eff.aim, /^2-3 reps in reserve/, 'week 3 builds');
assert.equal(p('2026-12-28').lifts[1].target, '3 x 6-8');
assert.equal(p('2026-12-24').code, 'UT1');
assert.match(p('2026-12-24').erg[0].target, /2:15, rate 22/);
assert.match(p('2026-12-31').erg[2].target, /2:08, rate 26/);
assert.equal(p('2026-12-25').rest, true);
assert.equal(p('2026-12-16').gym, 'B', 'week 1 Wednesday was Gym B plus UT2');
assert.deepEqual(p('2026-12-27').items.map(i => i.id), ['ut2', 'stretch', 'core', 'pushups']);
assert.equal(P.mondayOf('2026-12-27'), '2026-12-21');
assert.equal(P.todayKey(new Date(2026, 11, 21, 0, 5).getTime()), '2026-12-21', 'the day changes at midnight');
assert.equal(P.todayKey(new Date(2026, 11, 20, 23, 55).getTime()), '2026-12-20');
assert.equal(P.todayKey(new Date(2026, 11, 21, 6, 0).getTime()), '2026-12-21');

// ---- Suggestions ----
const bench = p('2026-12-21').lifts[1];
assert.equal(P.suggest(bench, 1, []).aim, 'First time: find a weight that leaves 3-4 reps in reserve');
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
