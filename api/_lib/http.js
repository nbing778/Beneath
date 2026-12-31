import { createHash, randomBytes } from 'node:crypto';

export const SESSION = 'b_session', OAUTH = 'b_oauth', OAUTH_LI = 'b_oauth_li', DAYS = 14;
export const sha = s => createHash('sha256').update(s).digest('hex');
export const token = () => randomBytes(32).toString('base64url');
export const cookie = (name, value, path, maxAge) => `${name}=${value}; Path=${path}; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;
export const readCookie = (req, name) => (req.headers.get('cookie') || '').split(/;\s*/).find(c => c.startsWith(name + '='))?.slice(name.length + 1);
export const json = (body, status = 200, headers = {}) => Response.json(body, { status, headers: { 'cache-control': 'no-store', ...headers } });
export const redirect = (location, cookies = []) => {
  const h = new Headers({ location, 'cache-control': 'no-store' });
  cookies.forEach(c => h.append('set-cookie', c));
  return new Response(null, { status: 302, headers: h });
};
export class Bad extends Error { constructor(message, status = 400) { super(message); this.status = status; } }

export function origin(req) {
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host') || new URL(req.url).host;
  return `${/^(localhost|127\.0\.0\.1)(:|$)/.test(host) ? 'http' : 'https'}://${host}`;
}
// Writes must come from our own page.
export function sameOrigin(req) { if (req.headers.get('origin') !== origin(req)) throw new Bad('Wrong origin', 403); }

export async function guard(fn) {
  try { return await fn(); } catch (e) {
    if (e instanceof Bad) return json({ error: e.message }, e.status);
    console.error(e);
    return json({ error: 'Server error. Please try again.' }, 500);
  }
}
