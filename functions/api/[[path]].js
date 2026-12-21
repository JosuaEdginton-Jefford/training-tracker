// API for the tracker: one JSON document per day, stored in Cloudflare D1.
// Every request must carry a valid Cloudflare Access token for this app, so the data is never public.
// Needs: a D1 binding called DB, the variable TEAM_DOMAIN, and ALLOWED_EMAIL and/or POLICY_AUD (see README).

import { accessUser } from '../../lib/access.js';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const row = r => ({ date: r.date, data: JSON.parse(r.data), updatedAt: r.updated_at, serverTs: r.server_ts });

export async function onRequest({ request, env, params }) {
  if (!env.TEAM_DOMAIN || !(env.ALLOWED_EMAIL || env.POLICY_AUD) || !env.DB) return json({ error: 'setup', missing: [['TEAM_DOMAIN', env.TEAM_DOMAIN], ['ALLOWED_EMAIL or POLICY_AUD', env.ALLOWED_EMAIL || env.POLICY_AUD], ['DB', env.DB]].filter(([, v]) => !v).map(([k]) => k) }, 503);
  const who = await accessUser(request, env);
  if (!who) return json({ error: 'signin' }, 401);
  const path = [].concat(params.path || []);

  if (path[0] === 'ping' && request.method === 'GET') return json({ ok: true, user: who });

  if (path[0] === 'days' && path.length === 1 && request.method === 'GET') {
    const since = Math.max(0, Number(new URL(request.url).searchParams.get('since')) || 0);
    const { results } = await env.DB.prepare('SELECT date, data, updated_at, server_ts FROM days WHERE server_ts > ?1 ORDER BY server_ts').bind(since).all();
    return json({ days: results.map(row) });
  }

  if (path[0] === 'days' && path.length === 2 && DATE.test(path[1]) && request.method === 'PUT') {
    const body = await request.text();
    if (body.length > 65536) return json({ error: 'too large' }, 413);
    let doc;
    try { doc = JSON.parse(body); } catch { return json({ error: 'bad json' }, 400); }
    const updatedAt = Number(doc && doc.updatedAt);
    if (!doc || !doc.data || typeof doc.data !== 'object' || Array.isArray(doc.data) || !Number.isFinite(updatedAt)) return json({ error: 'bad body' }, 400);
    // Last write wins by the phone's own timestamp; the server time drives what other devices pull
    await env.DB.prepare(
      'INSERT INTO days (date, data, updated_at, server_ts) VALUES (?1, ?2, ?3, ?4) ' +
      'ON CONFLICT(date) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at, server_ts = excluded.server_ts ' +
      'WHERE excluded.updated_at > days.updated_at'
    ).bind(path[1], JSON.stringify(doc.data), updatedAt, Date.now()).run();
    const r = await env.DB.prepare('SELECT date, data, updated_at, server_ts FROM days WHERE date = ?1').bind(path[1]).first();
    return json(row(r));
  }

  return json({ error: 'not found' }, 404);
}
