import { configured, tx } from './_lib/db.js';
import { Bad, guard, json, sameOrigin } from './_lib/http.js';
import { decide, isStaff, reviewList, reviewOn, userId } from './_lib/account.js';

// GET: the review list for staff.html. POST: approve or reject one evidence step. Reviewers only.
export default {
  fetch: req => guard(async () => {
    if (!configured()) throw new Bad('The test version is not set up yet', 503);
    if (req.method !== 'GET' && req.method !== 'POST') throw new Bad('Method not allowed', 405);
    let body;
    if (req.method === 'POST') {
      sameOrigin(req);
      const raw = await req.text();
      if (raw.length > 2000) throw new Bad('Too much data', 413);
      try { body = JSON.parse(raw); } catch { throw new Bad('Not valid JSON'); }
    }
    return tx(async c => {
      const id = await userId(c, req);
      if (!id) throw new Bad('Please sign in first', 401);
      if (!isStaff(id)) {
        if (req.method === 'POST') throw new Bad('Reviewers only', 403);
        return json({ staff: false, reviewOn: reviewOn(), code: id });
      }
      if (req.method === 'POST') await decide(c, id, body);
      return json({ staff: true, code: id, items: await reviewList(c) });
    });
  })
};
