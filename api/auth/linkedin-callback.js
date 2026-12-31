import { linkedinOn } from '../_lib/db.js';
import { OAUTH_LI, cookie, origin, readCookie, redirect } from '../_lib/http.js';
import { openSession } from '../_lib/session.js';

const clear = cookie(OAUTH_LI, '', '/api/auth', 0);

// Step 2: LinkedIn sends the person back with a one-time code, which we exchange for their account id.
export default {
  async fetch(req) {
    try {
      if (!linkedinOn()) return redirect('/?signin=li_unavailable', [clear]);
      const q = new URL(req.url).searchParams, state = readCookie(req, OAUTH_LI);
      if (!state || q.get('state') !== state) return redirect('/?signin=li_failed', [clear]);
      if (['user_cancelled_login', 'user_cancelled_authorize'].includes(q.get('error'))) return redirect('/?signin=li_cancelled', [clear]);
      if (!q.get('code')) throw new Error(`LinkedIn sent no code (${(q.get('error') || 'no reason').slice(0, 60)})`);
      const r = await fetch('https://www.linkedin.com/oauth/v2/accessToken', {
        method: 'POST', signal: AbortSignal.timeout(10000),
        body: new URLSearchParams({ grant_type: 'authorization_code', code: q.get('code'), client_id: process.env.LINKEDIN_CLIENT_ID, client_secret: process.env.LINKEDIN_CLIENT_SECRET, redirect_uri: origin(req) + '/api/auth/linkedin-callback' })
      });
      if (!r.ok) throw new Error(`LinkedIn token endpoint answered ${r.status}`);
      // The id_token comes straight from LinkedIn over TLS, so its claims are checked here without a second signature check.
      const id = JSON.parse(Buffer.from((await r.json()).id_token.split('.')[1], 'base64url').toString());
      if (!['https://www.linkedin.com', 'https://www.linkedin.com/oauth'].includes(id.iss) || id.aud !== process.env.LINKEDIN_CLIENT_ID || !(id.exp * 1000 > Date.now()) || !id.sub) throw new Error('LinkedIn id_token did not match this sign-in');
      return redirect('/', [clear, await openSession('linkedin:' + id.sub)]);
    } catch (e) { console.error(e); return redirect('/?signin=li_failed', [clear]); }
  }
};
