import { configured, tx } from '../_lib/db.js';
import { DAYS, OAUTH, SESSION, cookie, origin, readCookie, redirect, sha, token } from '../_lib/http.js';

const clear = cookie(OAUTH, '', '/api/auth', 0);

// Step 2: Google sends the person back with a one-time code, which we exchange for their account id.
export default {
  async fetch(req) {
    try {
      if (!configured()) return redirect('/?signin=unavailable', [clear]);
      const q = new URL(req.url).searchParams, [state, nonce, verifier] = (readCookie(req, OAUTH) || '').split('.');
      if (!state || q.get('state') !== state || !q.get('code')) return redirect('/?signin=cancelled', [clear]);
      const r = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST', signal: AbortSignal.timeout(10000),
        body: new URLSearchParams({ code: q.get('code'), client_id: process.env.GOOGLE_CLIENT_ID, client_secret: process.env.GOOGLE_CLIENT_SECRET, redirect_uri: origin(req) + '/api/auth/callback', grant_type: 'authorization_code', code_verifier: verifier })
      });
      if (!r.ok) throw new Error(`Google token endpoint answered ${r.status}`);
      // The id_token comes straight from Google over TLS, so its claims are checked here without a second signature check.
      const id = JSON.parse(Buffer.from((await r.json()).id_token.split('.')[1], 'base64url').toString());
      if (!['https://accounts.google.com', 'accounts.google.com'].includes(id.iss) || id.aud !== process.env.GOOGLE_CLIENT_ID || id.nonce !== nonce || id.exp * 1000 < Date.now() || !id.sub) throw new Error('Google id_token did not match this sign-in');
      const session = token();
      await tx(async c => {
        const { rows } = await c.query('INSERT INTO users (google_key) VALUES ($1) ON CONFLICT (google_key) DO UPDATE SET google_key = excluded.google_key RETURNING id', [sha('google:' + id.sub)]);
        await c.query('DELETE FROM sessions WHERE expires_at < now()');
        await c.query('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + make_interval(days => $3))', [sha(session), rows[0].id, DAYS]);
      });
      return redirect('/', [clear, cookie(SESSION, session, '/', DAYS * 86400)]);
    } catch (e) { console.error(e); return redirect('/?signin=failed', [clear]); }
  }
};
