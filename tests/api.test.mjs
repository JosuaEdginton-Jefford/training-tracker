// Run with: node tests/api.test.mjs
// Tests the API against an in-memory stand-in for D1 and a locally signed Access token.
import assert from 'node:assert/strict';
import { onRequest } from '../functions/api/[[path]].js';

const TEAM = 'https://example-team.cloudflareaccess.com', AUD = 'aud-123';

// A tiny fake of the D1 calls the API uses
function fakeD1() {
  const rows = new Map();
  return {
    rows,
    prepare(sql) {
      return {
        bind(...a) {
          return {
            async run() {
              const [date, data, updated, ts] = a, cur = rows.get(date);
              if (!cur || updated > cur.updated_at) rows.set(date, { date, data, updated_at: updated, server_ts: ts });
              return { success: true };
            },
            async all() { return { results: [...rows.values()].filter(r => r.server_ts > a[0]).sort((x, y) => x.server_ts - y.server_ts) }; },
            async first() { return rows.get(a[0]) || null; },
          };
        },
      };
    },
  };
}

const b64u = buf => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const pair = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const jwk = { ...(await crypto.subtle.exportKey('jwk', pair.publicKey)), kid: 'k1', alg: 'RS256' };
async function token(claims, key = pair.privateKey, kid = 'k1') {
  const h = b64u(JSON.stringify({ alg: 'RS256', kid, typ: 'JWT' })), p = b64u(JSON.stringify(claims));
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(h + '.' + p));
  return h + '.' + p + '.' + b64u(sig);
}
globalThis.fetch = async url => {
  assert.equal(url, TEAM + '/cdn-cgi/access/certs');
  return new Response(JSON.stringify({ keys: [jwk] }), { headers: { 'content-type': 'application/json' } });
};

const DB = fakeD1();
const env = { DB, TEAM_DOMAIN: TEAM + '/', POLICY_AUD: AUD };
const good = await token({ aud: [AUD], iss: TEAM, email: 'me@example.com', exp: Date.now() / 1000 + 600 });
const req = (path, { method = 'GET', body, tok = good } = {}) => onRequest({
  request: new Request('https://training.pages.dev/api/' + path, { method, body, headers: tok ? { 'cf-access-jwt-assertion': tok } : {} }),
  env, params: { path: path.split('?')[0].split('/') },
});
const read = async r => ({ status: r.status, body: await r.json() });

// No token, a wrong audience, an expired token, a forged signature: all refused
assert.equal((await req('ping', { tok: null })).status, 401);
assert.equal((await req('ping', { tok: await token({ aud: ['other'], iss: TEAM, exp: Date.now() / 1000 + 600 }) })).status, 401);
assert.equal((await req('ping', { tok: await token({ aud: [AUD], iss: TEAM, exp: Date.now() / 1000 - 5 }) })).status, 401);
const other = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
assert.equal((await req('ping', { tok: await token({ aud: [AUD], iss: TEAM, exp: Date.now() / 1000 + 600 }, other.privateKey) })).status, 401);
// Missing setup is reported as setup, not as an open door
assert.equal((await onRequest({ request: new Request('https://x/api/ping'), env: {}, params: { path: ['ping'] } })).status, 503);

// Signed in
const ping = await read(await req('ping'));
assert.equal(ping.status, 200);
assert.equal(ping.body.user, 'me@example.com');

// Write, read back, last write wins by timestamp
let r = await read(await req('days/2026-12-21', { method: 'PUT', body: JSON.stringify({ data: { lifts: { 'Bench press': [{ kg: '50', reps: '8' }] } }, updatedAt: 1000 }) }));
assert.equal(r.status, 200);
assert.equal(r.body.data.lifts['Bench press'][0].kg, '50');
r = await read(await req('days/2026-12-21', { method: 'PUT', body: JSON.stringify({ data: { old: true }, updatedAt: 500 }) }));
assert.equal(r.body.data.old, undefined, 'an older write does not replace a newer one');
assert.equal(r.body.updatedAt, 1000);
r = await read(await req('days/2026-12-21', { method: 'PUT', body: JSON.stringify({ data: { food: { kcal: '3900' } }, updatedAt: 2000 }) }));
assert.equal(r.body.data.food.kcal, '3900');
const all = await read(await req('days?since=0'));
assert.equal(all.body.days.length, 1);
const none = await read(await req('days?since=' + (all.body.days[0].serverTs)));
assert.equal(none.body.days.length, 0, 'since filters to newer server writes');

// Bad input
assert.equal((await req('days/21-12-2026', { method: 'PUT', body: '{}' })).status, 404);
assert.equal((await req('days/2026-12-22', { method: 'PUT', body: 'not json' })).status, 400);
assert.equal((await req('days/2026-12-22', { method: 'PUT', body: JSON.stringify({ data: [], updatedAt: 1 }) })).status, 400);
assert.equal((await req('days/2026-12-22', { method: 'PUT', body: 'x'.repeat(70000) })).status, 413);

// Optional single-email lock
env.ALLOWED_EMAIL = 'someone@else.com';
assert.equal((await req('ping')).status, 401);
delete env.ALLOWED_EMAIL;

// Email lock with no audience tag
const env2 = { DB, TEAM_DOMAIN: TEAM, ALLOWED_EMAIL: 'Me@Example.com' };
const call2 = (tok, e = env2) => onRequest({ request: new Request('https://x/api/ping', { headers: { 'cf-access-jwt-assertion': tok } }), env: e, params: { path: ['ping'] } });
assert.equal((await call2(good)).status, 200, 'email lock alone works, case-insensitive');
assert.equal((await call2(await token({ aud: ['any'], iss: TEAM, email: 'stranger@example.com', exp: Date.now() / 1000 + 600 }))).status, 401);
assert.equal((await call2(good, { DB, TEAM_DOMAIN: TEAM })).status, 503, 'with neither lock set, the API stays shut');
console.log('api: all passed');
