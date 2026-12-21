// Checks the Cloudflare Access token on a request and returns the signed-in email, or null.
const bytes = s => { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return Uint8Array.from(atob(s), c => c.charCodeAt(0)); };
const text = s => new TextDecoder().decode(bytes(s));

let certs = { at: 0, keys: [] };
async function signingKey(team, kid) {
  let jwk = certs.keys.find(k => k.kid === kid);
  if (!jwk && Date.now() - certs.at > 60000) {
    const r = await fetch(team + '/cdn-cgi/access/certs');
    if (!r.ok) return null;
    certs = { at: Date.now(), keys: (await r.json()).keys || [] };
    jwk = certs.keys.find(k => k.kid === kid);
  }
  return jwk ? crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']) : null;
}

// Returns the signed-in email, or null
export async function accessUser(request, env) {
  const team = String(env.TEAM_DOMAIN || '').replace(/\/+$/, '');
  const token = request.headers.get('cf-access-jwt-assertion');
  if (!team || !token || !(env.POLICY_AUD || env.ALLOWED_EMAIL)) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  let header, payload;
  try { header = JSON.parse(text(parts[0])); payload = JSON.parse(text(parts[1])); } catch { return null; }
  if (header.alg !== 'RS256') return null;
  const key = await signingKey(team, header.kid);
  if (!key) return null;
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, bytes(parts[2]), new TextEncoder().encode(parts[0] + '.' + parts[1]));
  const aud = [].concat(payload.aud || []);
  const now = Date.now() / 1000;
  if (!ok || payload.iss !== team || !(payload.exp > now)) return null;
  if (env.POLICY_AUD && !aud.includes(env.POLICY_AUD)) return null;
  if (env.ALLOWED_EMAIL && !allowed(env).includes(String(payload.email || '').toLowerCase())) return null;
  return String(payload.email || payload.sub || 'signed-in').toLowerCase();
}


// ALLOWED_EMAIL can hold several addresses, separated by commas. The first one is the owner.
export const allowed = env => String(env.ALLOWED_EMAIL || '').split(',').map(e => e.trim().toLowerCase()).filter(Boolean);
