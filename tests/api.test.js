// Runs the real handlers against a real Postgres: TEST_DATABASE_URL=postgres://... npm test
import test, { after } from 'node:test';
import assert from 'node:assert/strict';

const url = process.env.TEST_DATABASE_URL;
const opt = { skip: !url && 'set TEST_DATABASE_URL to an empty database' };
Object.assign(process.env, { GOOGLE_CLIENT_ID: 'cid', GOOGLE_CLIENT_SECRET: 'sec' });
const { default: me } = await import('../api/me.js');
const { default: google } = await import('../api/auth/google.js');
const { default: callback } = await import('../api/auth/callback.js');
const { default: linkedin } = await import('../api/auth/linkedin.js');
const { default: linkedinBack } = await import('../api/auth/linkedin-callback.js');
const { default: logout } = await import('../api/auth/logout.js');
const { default: staff } = await import('../api/staff.js');
const { tx, closePool } = await import('../api/_lib/db.js');
after(() => closePool());

const O = 'https://beneath.test';
const req = (path, method = 'GET', { cookie = '', body, origin = O } = {}) => new Request(O + path, { method, headers: { host: 'beneath.test', 'x-forwarded-host': 'beneath.test', cookie, origin }, body: body && JSON.stringify(body) });
const cookies = res => res.headers.getSetCookie().map(c => c.split(';')[0]);
const session = res => cookies(res).find(c => c.startsWith('b_session='));
const post = async (cookie, body) => { const r = await me.fetch(req('/api/me', 'POST', { cookie, body })); return { status: r.status, ...(await r.json()) }; };
const get = async cookie => (await (await me.fetch(req('/api/me', 'GET', { cookie }))).json()).user;

// The Google and LinkedIn token endpoints are the only things replaced here.
const codes = new Map();
globalThis.fetch = async (u, o) => {
  const li = u === 'https://www.linkedin.com/oauth/v2/accessToken';
  if (!li) assert.equal(u, 'https://oauth2.googleapis.com/token');
  assert.equal(o.body.get('client_secret'), li ? 'lisec' : 'sec');
  assert.equal(o.body.get('redirect_uri'), O + (li ? '/api/auth/linkedin-callback' : '/api/auth/callback'));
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

test('with reviewers set, only they can turn evidence into points', opt, async () => {
  const [boss, biz] = [session(await signIn('501')), session(await signIn('502'))];
  const ask = async (cookie, body, origin) => { const r = await staff.fetch(req('/api/staff', body ? 'POST' : 'GET', { cookie, body, origin })); return { status: r.status, ...(await r.json()) }; };
  const code = (await ask(boss)).code;
  assert.deepEqual(await ask(boss), { status: 200, staff: false, reviewOn: false, code });
  process.env.STAFF_ACCOUNTS = ` ${code.toUpperCase()}, other `;
  try {
    await post(biz, { type: 'survey', answers: [1, 2, 0, 2, 2, 2, 1, 2, 2, 0, [0, 1], 1, 0] });
    const sent = (await post(biz, { type: 'action', action: 'data' })).user;
    assert.deepEqual([sent.score.live, sent.done, sent.reviews, sent.staff], [65, [], { data: { status: 'pending', note: null } }, false]);
    assert.equal((await post(biz, { type: 'action', action: 'course' })).status, 400); // lessons are not finished
    for (let i = 0; i < 4; i++) await post(biz, { type: 'lesson', course: 'k1' });
    assert.deepEqual((await post(biz, { type: 'action', action: 'course' })).user.done, ['course']);

    const list = await ask(boss), it = { user: list.items[0].user, action: 'data', from: 'pending', approve: true };
    assert.equal(list.items.length, 1);
    assert.deepEqual([(await ask(biz)).staff, (await ask(biz)).items], [false, undefined]);
    assert.equal((await ask(biz, it)).status, 403);
    assert.equal((await ask('', it)).status, 401);
    assert.equal((await ask('')).status, 401);
    assert.equal((await ask(boss, it, 'https://evil.test')).status, 403);
    assert.equal((await ask(boss, { ...it, approve: false })).status, 400); // a rejection needs a reason
    assert.equal((await ask(boss, { ...it, user: 'x' })).status, 400);
    const both = await Promise.all([ask(boss, it), ask(boss, it)]);
    assert.deepEqual(both.map(r => r.status).sort(), [200, 409]);
    assert.deepEqual([(await get(biz)).done.sort(), (await get(biz)).score.live], [['course', 'data'], 69]);

    await ask(boss, { ...it, from: 'approved', approve: false, note: 'Sent by mistake' }); // undo
    const undone = await get(biz);
    assert.deepEqual([undone.done, undone.reviews.data], [['course'], { status: 'rejected', note: 'Sent by mistake' }]);
    assert.equal((await post(biz, { type: 'action', action: 'data' })).user.reviews.data.status, 'pending');
    assert.equal((await me.fetch(req('/api/me', 'DELETE', { cookie: biz }))).status, 200);
    assert.deepEqual((await ask(boss)).items, []);
  } finally { delete process.env.STAFF_ACCOUNTS; }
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

test('LinkedIn stays off without its keys, then signs in to its own account', opt, async () => {
  const at = r => r.headers.get('location');
  const me0 = async () => (await (await me.fetch(req('/api/me'))).json()).linkedin;
  assert.equal(await me0(), false);
  assert.equal(at(linkedin.fetch(req('/api/auth/linkedin'))), '/?signin=li_unavailable');
  assert.equal(at(await linkedinBack.fetch(req('/api/auth/linkedin-callback?code=x&state=x', 'GET', { cookie: 'b_oauth_li=x' }))), '/?signin=li_unavailable');

  Object.assign(process.env, { LINKEDIN_CLIENT_ID: 'lid', LINKEDIN_CLIENT_SECRET: 'lisec' });
  try {
    assert.equal(await me0(), true);
    const back = async (tamper = {}, query) => {
      const go = linkedin.fetch(req('/api/auth/linkedin')), q = new URL(at(go)).searchParams, state = q.get('state');
      assert.equal(q.get('scope'), 'openid');
      codes.set(state, { iss: 'https://www.linkedin.com', aud: 'lid', sub: '111', exp: Date.now() / 1000 + 60, ...tamper });
      return linkedinBack.fetch(req('/api/auth/linkedin-callback?' + (query ? query(state) : `code=${state}&state=${state}`), 'GET', { cookie: cookies(go)[0] }));
    };
    const first = session(await back()), again = session(await back()), google = session(await signIn('111'));
    await post(first, { type: 'profile', name: 'LinkedIn Co.', founder: 'Test', tagline: 'Sample', need: 900 });
    assert.equal((await get(again)).profile.name, 'LinkedIn Co.'); // same person, same account
    assert.notEqual((await get(google)).profile?.name, 'LinkedIn Co.'); // same id at Google is someone else

    for (const bad of [{ iss: 'https://evil.test' }, { aud: 'other' }, { exp: 1 }, { exp: undefined }, { sub: '' }]) {
      const r = await back(bad);
      assert.equal(at(r), '/?signin=li_failed');
      assert.equal(session(r), undefined);
    }
    assert.equal(at(await back({}, () => 'code=x&state=forged')), '/?signin=li_failed');
    assert.equal(at(await back({}, s => `error=user_cancelled_login&state=${s}`)), '/?signin=li_cancelled');
    assert.equal(at(await back({}, s => `error=unauthorized_scope_error&state=${s}`)), '/?signin=li_failed');
  } finally { delete process.env.LINKEDIN_CLIENT_ID; delete process.env.LINKEDIN_CLIENT_SECRET; }
});
