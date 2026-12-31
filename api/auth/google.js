import { createHash } from 'node:crypto';
import { configured } from '../_lib/db.js';
import { OAUTH, cookie, origin, redirect, token } from '../_lib/http.js';

// Step 1: send the person to Google. Scope is "openid" only, so we never receive a name or an email.
export default {
  fetch(req) {
    if (!configured()) return redirect('/?signin=unavailable');
    const state = token(), nonce = token(), verifier = token();
    const q = new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID, redirect_uri: origin(req) + '/api/auth/callback', response_type: 'code', scope: 'openid',
      state, nonce, code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256', prompt: 'select_account'
    });
    return redirect('https://accounts.google.com/o/oauth2/v2/auth?' + q, [cookie(OAUTH, `${state}.${nonce}.${verifier}`, '/api/auth', 600)]);
  }
};
