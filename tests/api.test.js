// Runs the real handlers against a real Postgres: TEST_DATABASE_URL=postgres://... npm test
import test, { after } from 'node:test';
import assert from 'node:assert/strict';

const url = process.env.TEST_DATABASE_URL;
const opt = { skip: !url && 'set TEST_DATABASE_URL to an empty database' };
Object.assign(process.env, { GOOGLE_CLIENT_ID: 'cid', GOOGLE_CLIENT_SECRET: 'sec' });
const { default: me } = await import('../api/me.js');
const { default: google } = await import('../api/auth/google.js');
const { default: callback } = await import('../api/auth/callback.js');
const { default: logout } = await import('../api/auth/logout.js');
const { tx, closePool } = await import('../api/_lib/db.js');
after(() => closePool());

const O = 'https://beneath.test';
const req = (path, method = 'GET', { cookie = '', body, origin = O } = {}) => new Request(O + path, { method, headers: { host: 'beneath.test', 'x-forwarded-host': 'beneath.test', cookie, origin }, body: body && JSON.stringify(body) });
const cookies = res => res.headers.getSetCookie().map(c => c.split(';')[0]);
const session = res => cookies(res).find(c => c.startsWith('b_session='));
const post = async (cookie, body) => { const r = await me.fetch(req('/api/me', 'POST', { cookie, body })); return { status: r.status, ...(await r.json()) }; };
const get = async cookie => (await (await me.fetch(req('/api/me', 'GET', { cookie }))).json()).user;

// Google's token endpoint is the only thing replaced here.
const codes = new Map();
globalThis.fetch = async (u, o) => {
  assert.equal(u, 'https://oauth2.googleapis.com/token');
  assert.equal(o.body.get('redirect_uri'), O + '/api/auth/callback');
  return Response.json({ id_token: `x.${Buffer.from(JSON.stringify(codes.get(o.body.get('code')))).toString('base64url')}.x` });
};
function begin() {
  const go = google.fetch(req('/api/auth/google'));
  return { cookie: cookies(go)[0], q: new URL(go.headers.get('location')).searchParams };
}
async function signIn(sub, tamper = {}) {
  const { cookie, q } = begin(), state = q.get('state');
  codes.set(state, { iss: 'https://accounts.google.com', aud: 'cid', sub, nonce: q.get('nonce'), exp: Date.now() / 1000 + 60, ...tamper });
  return callback.fetch(req(`/api/auth/callback?code=${state}&state=${state}`, 'GET', { cookie }));
}

test('without a database the page is told to stay in demo mode', async () => {
  delete process.env.DATABASE_URL;
  assert.deepEqual(await (await me.fetch(req('/api/me'))).json(), { configured: false, user: null });
  if (url) process.env.DATABASE_URL = url;
});

test('sign-in, saving, scoring, isolation, sign-out and deletion', opt, async () => {
  assert.equal(begin().q.get('scope'), 'openid');
  // two first sign-ins at once must create the tables safely
  const [a, b] = (await Promise.all([signIn('111'), signIn('222')])).map(session);
  assert.ok(a && b);

  const answers = [1, 2, 0, 2, 2, 2, 1, 2, 2, 0, [0, 1], 1, 0];
  const s1 = await post(a, { type: 'survey', answers });
  assert.equal(s1.user.score.live, 65);
  assert.equal(s1.user.onboarded, true);
  assert.equal((await post(a, { type: 'action', action: 'data', score: 100 })).user.score.live, 69);
  assert.equal((await post(a, { type: 'action', action: 'visit' })).user.score.live, 78);
  await post(a, { type: 'action', action: 'visit' }); // repeated step: no second score run
  await post(a, { type: 'profile', name: "Tea's Co.", founder: 'Test Người', tagline: 'Sample', need: 900 });

  const again = session(await signIn('111')); // same person, another device
  const got = await get(again);
  assert.equal(got.profile.founder, 'Test Người');
  assert.deepEqual(got.answers, answers);
  assert.deepEqual(got.done.sort(), ['data', 'visit']);
  const other = await get(b);
  assert.deepEqual([other.profile, other.done, other.answers], [null, [], null]);
  assert.equal((await tx(c => c.query('SELECT count(*)::int n FROM score_runs'))).rows[0].n, 3);

  for (const bad of [
    { type: 'survey', answers: [9] }, { type: 'survey', answers: answers.with(10, [0, 0]) }, { type: 'action', action: 'x' },
    { type: 'constructor' }, { type: 'role', role: 'admin' }, { type: 'prefs', min: 10, ticket: 1, sectors: ['farm'] },
    { type: 'profile', name: '<img src=x>', founder: 'a', tagline: 'b', need: 900 }
  ]) assert.equal((await post(a, bad)).status, 400, JSON.stringify(bad));
  assert.equal((await post('', { type: 'role', role: 'inv' })).status, 401);
  assert.equal((await me.fetch(req('/api/me', 'POST', { cookie: a, body: { type: 'role', role: 'inv' }, origin: 'https://evil.test' }))).status, 403);

  // likes, messages, deal stages and lessons
  await post(a, { type: 'choice', partner: 'tam', liked: true });
  await post(a, { type: 'choice', partner: 'tam', liked: false }); // a later pass does not undo a like
  assert.equal((await post(a, { type: 'message', partner: 'khoa', body: 'Hi' })).status, 400); // no match yet
  assert.equal((await post(a, { type: 'message', partner: 'tam', body: 'Hi' })).status, 400); // liked, but not mutual
  await post(a, { type: 'choice', partner: 'khoa', liked: true });
  assert.equal((await post(a, { type: 'message', partner: 'khoa', body: ' <b>"Hi"</b> ' })).status, 200);
  const twice = await Promise.all([1, 2].map(() => post(a, { type: 'stage', partner: 'khoa', from: 2 }))); // double click
  assert.deepEqual(twice.map(r => r.status).sort(), [200, 400]);
  for (let i = 0; i < 9; i++) await post(a, { type: 'lesson', course: 'k4' });
  await post(a, { type: 'lesson', course: 'k2' }); // already finished
  const kept = await get(a);
  assert.deepEqual(kept.choices, [{ partner: 'tam', liked: true }, { partner: 'khoa', liked: true }]);
  assert.deepEqual(kept.deals, [{ partner: 'khoa', body: '<b>"Hi"</b>' }, { partner: 'khoa', body: null }]);
  assert.deepEqual(kept.lessons, { k4: 5 });
  const clean = await get(b);
  assert.deepEqual([clean.choices, clean.deals, clean.lessons], [[], [], {}]);
  for (const bad of [
    { type: 'choice', partner: 'toString', liked: true }, { type: 'choice', partner: 'ha', liked: 1 }, { type: 'message', partner: 'ha', body: 'x'.repeat(501) },
    { type: 'message', partner: 'ha', body: ' ' }, { type: 'stage', partner: 'ha', from: 6 }, { type: 'lesson', course: 'k99' }, { type: 'message', partner: ['ha'], body: 'x' }
  ]) assert.equal((await post(a, bad)).status, 400, JSON.stringify(bad));

  assert.equal((await logout.fetch(req('/api/auth/logout', 'POST', { cookie: again }))).status, 200);
  assert.equal(await get(again), null);

  assert.equal((await me.fetch(req('/api/me', 'DELETE', { cookie: a }))).status, 200);
  const left = await tx(c => c.query('SELECT (SELECT count(*) FROM users)::int u, (SELECT count(*) FROM score_runs)::int s, (SELECT count(*) FROM survey_responses)::int q, (SELECT count(*) FROM sessions)::int k, (SELECT count(*) FROM partner_choices)::int c, (SELECT count(*) FROM deal_log)::int d, (SELECT count(*) FROM course_progress)::int l'));
  assert.deepEqual(left.rows[0], { u: 1, s: 0, q: 0, k: 1, c: 0, d: 0, l: 0 });
});

test('a sign-in that Google did not issue for us is refused', opt, async () => {
  for (const t of [{ aud: 'other' }, { nonce: 'other' }, { exp: 1 }]) {
    const r = await signIn('333', t);
    assert.equal(r.headers.get('location'), '/?signin=failed');
    assert.ok(!session(r));
  }
  const r = await callback.fetch(req('/api/auth/callback?code=c&state=forged', 'GET', { cookie: 'b_oauth=a.b.c' }));
  assert.equal(r.headers.get('location'), '/?signin=cancelled');
});
