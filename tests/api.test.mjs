// Run with: node tests/api.test.mjs
// Tests the API against a real SQLite database standing in for D1, with locally signed Access tokens.
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { onRequest } from '../functions/api/[[path]].js';

const TEAM = 'https://example-team.cloudflareaccess.com';

// D1's prepare/bind/run/all/first, on top of node:sqlite
function d1() {
  const db = new DatabaseSync(':memory:');
  return {
    db,
    prepare(sql) {
      const conv = sql.replace(/\?(\d+)/g, '?');            // node:sqlite takes plain ? in order
      const order = [...sql.matchAll(/\?(\d+)/g)].map(m => +m[1] - 1);
      const st = () => db.prepare(conv);
      const args = a => (order.length ? order.map(i => a[i]) : a);
      const api = a => ({ async run() { st().run(...args(a)); return { success: true }; }, async all() { return { results: st().all(...args(a)) }; }, async first() { return st().get(...args(a)) || null; } });
      return { bind: (...a) => api(a), ...api([]) };
    },
  };
}

const b64u = buf => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const gen = () => crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const pair = await gen();
const jwk = { ...(await crypto.subtle.exportKey('jwk', pair.publicKey)), kid: 'k1', alg: 'RS256' };
async function token(claims, key = pair.privateKey) {
  const h = b64u(JSON.stringify({ alg: 'RS256', kid: 'k1', typ: 'JWT' })), p = b64u(JSON.stringify(claims));
  return h + '.' + p + '.' + b64u(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(h + '.' + p)));
}
const as = email => token({ aud: ['aud-1'], iss: TEAM, email, exp: Date.now() / 1000 + 600 });
globalThis.fetch = async () => new Response(JSON.stringify({ keys: [jwk] }));

const DB = d1();
// The old single-person table, with one day in it, to check it moves to the owner
DB.db.exec("CREATE TABLE days (date TEXT PRIMARY KEY, data TEXT NOT NULL, updated_at INTEGER NOT NULL, server_ts INTEGER NOT NULL)");
DB.db.exec(`INSERT INTO days VALUES ('2026-12-16', '{"lifts":{"Overhead press":[{"kg":"53.3","reps":"8"}]}}', 5, 5)`);

const env = { DB, TEAM_DOMAIN: TEAM, ALLOWED_EMAIL: 'Me@Example.com, sam@example.com,alex@example.com', PROFILES: 'sam@example.com=sam' };
const call = async (path, tok, { method = 'GET', body } = {}) => {
  const r = await onRequest({ request: new Request('https://t.pages.dev/api/' + path, { method, body, headers: tok ? { 'cf-access-jwt-assertion': tok } : {} }), env, params: { path: path.split('?')[0].split('/') } });
  return { status: r.status, body: await r.json() };
};
const ME = await as('me@example.com'), SAM = await as('sam@example.com'), ALEX = await as('alex@example.com');

// Locks
assert.equal((await call('me', null)).status, 401);
assert.equal((await call('me', await as('stranger@example.com'))).status, 401, 'not on the list');
assert.equal((await call('me', await token({ aud: ['aud-1'], iss: TEAM, email: 'me@example.com', exp: Date.now() / 1000 - 1 }))).status, 401, 'expired');
assert.equal((await call('me', await token({ aud: ['aud-1'], iss: TEAM, email: 'me@example.com', exp: Date.now() / 1000 + 600 }, (await gen()).privateKey))).status, 401, 'forged');
assert.equal((await onRequest({ request: new Request('https://x/api/me'), env: { DB }, params: { path: ['me'] } })).status, 503, 'not set up stays shut');

// Profiles: owner gets the challenge plan, mapped friends get theirs, others the starter
assert.equal((await call('me', ME)).body.profile, 'main');
assert.equal((await call('me', SAM)).body.profile, 'sam');
assert.equal((await call('me', ALEX)).body.profile, 'default');

// The owner's old data moved across; friends see none of it
let mine = await call('days?since=0', ME);
assert.equal(mine.body.days.length, 1);
assert.equal(mine.body.days[0].data.lifts['Overhead press'][0].kg, '53.3');
assert.equal((await call('days?since=0', SAM)).body.days.length, 0);

// Writes are per person, even for the same date
await call('days/2026-12-21', ME, { method: 'PUT', body: JSON.stringify({ data: { food: { kcal: '3800' } }, updatedAt: 100 }) });
await call('days/2026-12-21', SAM, { method: 'PUT', body: JSON.stringify({ data: { food: { kcal: '2500' } }, updatedAt: 100 }) });
assert.equal((await call('days?since=0', ME)).body.days.find(d => d.date === '2026-12-21').data.food.kcal, '3800');
assert.equal((await call('days?since=0', SAM)).body.days.find(d => d.date === '2026-12-21').data.food.kcal, '2500');

// Last write wins; settings live under 'prefs'
let r = await call('days/2026-12-21', ME, { method: 'PUT', body: JSON.stringify({ data: { old: 1 }, updatedAt: 50 }) });
assert.equal(r.body.data.food.kcal, '3800', 'older write ignored');
r = await call('days/prefs', ME, { method: 'PUT', body: JSON.stringify({ data: { swaps: { 'A:1': 'DB bench press' } }, updatedAt: 1 }) });
assert.equal(r.status, 200);
assert.equal(r.body.data.swaps['A:1'], 'DB bench press');
const since = Math.max(...(await call('days?since=0', ME)).body.days.map(d => d.serverTs));
assert.equal((await call('days?since=' + since, ME)).body.days.length, 0);

// Bad input
assert.equal((await call('days/settings', ME, { method: 'PUT', body: '{}' })).status, 404);
assert.equal((await call('days/2026-12-22', ME, { method: 'PUT', body: 'nope' })).status, 400);
assert.equal((await call('days/2026-12-22', ME, { method: 'PUT', body: 'x'.repeat(70000) })).status, 413);
console.log('api: all passed');
