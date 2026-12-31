import { linkedinOn } from '../_lib/db.js';
import { OAUTH_LI, cookie, origin, redirect, token } from '../_lib/http.js';

// Step 1: send the person to LinkedIn. Scope is "openid" only, so we never ask for a name or an email.
// LinkedIn's guide documents neither nonce nor PKCE for this flow, so the state cookie ties the answer to this browser.
export default {
  fetch(req) {
    if (!linkedinOn()) return redirect('/?signin=li_unavailable');
    const state = token();
    const q = new URLSearchParams({ response_type: 'code', client_id: process.env.LINKEDIN_CLIENT_ID, redirect_uri: origin(req) + '/api/auth/linkedin-callback', state, scope: 'openid' });
    return redirect('https://www.linkedin.com/oauth/v2/authorization?' + q, [cookie(OAUTH_LI, state, '/api/auth', 600)]);
  }
};
