import { configured, linkedinOn, tx } from './_lib/db.js';
import { Bad, SESSION, cookie, guard, json, sameOrigin } from './_lib/http.js';
import { apply, snapshot, userId } from './_lib/account.js';

// GET: the signed-in account. POST: save one thing. DELETE: erase the account and everything linked to it.
export default {
  fetch: req => guard(async () => {
    if (!configured()) {
      if (req.method === 'GET') return json({ configured: false, user: null });
      throw new Bad('The test version is not set up yet', 503);
    }
    if (req.method === 'GET') return json({ configured: true, linkedin: linkedinOn(), user: await tx(async c => { const id = await userId(c, req); return id && snapshot(c, id); }) });
    if (req.method !== 'POST' && req.method !== 'DELETE') throw new Bad('Method not allowed', 405);
    sameOrigin(req);
    let body;
    if (req.method === 'POST') {
      const raw = await req.text();
      if (raw.length > 8000) throw new Bad('Too much data', 413);
      try { body = JSON.parse(raw); } catch { throw new Bad('Not valid JSON'); }
    }
    return tx(async c => {
      const id = await userId(c, req);
      if (!id) throw new Bad('Please sign in again', 401);
      if (req.method === 'POST') return json({ user: await apply(c, id, body) });
      await c.query('DELETE FROM users WHERE id = $1', [id]);
      return json({ user: null }, 200, { 'set-cookie': cookie(SESSION, '', '/', 0) });
    });
  })
};
