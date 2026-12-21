// API for the tracker: one JSON document per person per day (plus one for settings), stored in Cloudflare D1.
// Every request must carry a valid Cloudflare Access token, so the data is never public, and each
// person only ever reads and writes their own rows.
// Needs: a D1 binding called DB, the variable TEAM_DOMAIN, and ALLOWED_EMAIL and/or POLICY_AUD (see README).
// Optional: PROFILES, e.g. "sam@example.com=sam, alex@example.com=alex", picks each friend's plan in /plans.
import { accessUser, allowed } from '../../lib/access.js';

const KEY = /^(\d{4}-\d{2}-\d{2}|prefs)$/;
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const row = r => ({ date: r.key, data: JSON.parse(r.data), updatedAt: r.updated_at, serverTs: r.server_ts });

function profileOf(email, env) {
  for (const pair of String(env.PROFILES || '').split(',')) {
    const [e, id] = pair.split('=').map(s => (s || '').trim().toLowerCase());
    if (e === email && /^[a-z0-9-]{1,40}$/.test(id)) return id;
  }
  const owner = allowed(env)[0];
  return !owner || owner === email ? 'main' : 'default';
}

// Creates the table on first use, and moves the owner's rows over from the old single-person table
let ready = false;
async function prepare(env, who) {
  if (ready) return;
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS entries (user TEXT NOT NULL, key TEXT NOT NULL, data TEXT NOT NULL, updated_at INTEGER NOT NULL, server_ts INTEGER NOT NULL, PRIMARY KEY (user, key))').run();
  await env.DB.prepare('CREATE INDEX IF NOT EXISTS entries_user_ts ON entries (user, server_ts)').run();
  const owner = allowed(env)[0] || who;
  try {
    await env.DB.prepare('INSERT OR IGNORE INTO entries (user, key, data, updated_at, server_ts) SELECT ?1, date, data, updated_at, server_ts FROM days').bind(owner).run();
  } catch (e) { /* no old table: nothing to move */ }
  ready = true;
}

export async function onRequest({ request, env, params }) {
  if (!env.TEAM_DOMAIN || !(env.ALLOWED_EMAIL || env.POLICY_AUD) || !env.DB) {
    return json({ error: 'setup', missing: [['TEAM_DOMAIN', env.TEAM_DOMAIN], ['ALLOWED_EMAIL or POLICY_AUD', env.ALLOWED_EMAIL || env.POLICY_AUD], ['DB', env.DB]].filter(([, v]) => !v).map(([k]) => k) }, 503);
  }
  const who = await accessUser(request, env);
  if (!who) return json({ error: 'signin' }, 401);
  const path = [].concat(params.path || []);

  if ((path[0] === 'me' || path[0] === 'ping') && request.method === 'GET') return json({ ok: true, email: who, user: who, profile: profileOf(who, env) });

  await prepare(env, who);

  if (path[0] === 'days' && path.length === 1 && request.method === 'GET') {
    const since = Math.max(0, Number(new URL(request.url).searchParams.get('since')) || 0);
    const { results } = await env.DB.prepare('SELECT key, data, updated_at, server_ts FROM entries WHERE user = ?1 AND server_ts > ?2 ORDER BY server_ts').bind(who, since).all();
    return json({ days: results.map(row) });
  }

  if (path[0] === 'days' && path.length === 2 && KEY.test(path[1]) && request.method === 'PUT') {
    const body = await request.text();
    if (body.length > 65536) return json({ error: 'too large' }, 413);
    let doc;
    try { doc = JSON.parse(body); } catch { return json({ error: 'bad json' }, 400); }
    const updatedAt = Number(doc && doc.updatedAt);
    if (!doc || !doc.data || typeof doc.data !== 'object' || Array.isArray(doc.data) || !Number.isFinite(updatedAt)) return json({ error: 'bad body' }, 400);
    // Last write wins by the device's own timestamp; the server time drives what other devices pull
    await env.DB.prepare(
      'INSERT INTO entries (user, key, data, updated_at, server_ts) VALUES (?1, ?2, ?3, ?4, ?5) ' +
      'ON CONFLICT(user, key) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at, server_ts = excluded.server_ts ' +
      'WHERE excluded.updated_at > entries.updated_at'
    ).bind(who, path[1], JSON.stringify(doc.data), updatedAt, Date.now()).run();
    const r = await env.DB.prepare('SELECT key, data, updated_at, server_ts FROM entries WHERE user = ?1 AND key = ?2').bind(who, path[1]).first();
    return json(row(r));
  }

  return json({ error: 'not found' }, 404);
}
