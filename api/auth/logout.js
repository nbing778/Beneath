import { configured, tx } from '../_lib/db.js';
import { Bad, SESSION, cookie, guard, json, readCookie, sameOrigin, sha } from '../_lib/http.js';

export default {
  fetch: req => guard(async () => {
    if (req.method !== 'POST') throw new Bad('Method not allowed', 405);
    sameOrigin(req);
    const t = readCookie(req, SESSION);
    if (t && configured()) await tx(c => c.query('DELETE FROM sessions WHERE token_hash = $1', [sha(t)]));
    return json({ user: null }, 200, { 'set-cookie': cookie(SESSION, '', '/', 0) });
  })
};
