import { actions, courses, partners, questions, VERSION } from './rules.js';
import { computeScore } from './score.js';
import { Bad, SESSION, readCookie, sha } from './http.js';

const SECTORS = ['farm', 'ocop', 'craft', 'tourism', 'agritech'];
// The deal room of the sample account: these two matches exist before the person does anything, at these stages.
const START = { ha: 3, 'muong-lo': 4 };
const LAST_STAGE = 7, MAX_LOG = 300;
// Reviewers are the account codes listed in STAFF_ACCOUNTS. While it is empty, evidence steps count at once, as before.
const staffList = () => (process.env.STAFF_ACCOUNTS ?? '').toLowerCase().split(/[\s,;]+/).filter(Boolean);
export const reviewOn = () => staffList().length > 0;
export const isStaff = id => staffList().includes(id);
const int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;

export async function userId(c, req) {
  const t = readCookie(req, SESSION);
  if (!t) return null;
  const { rows } = await c.query('SELECT user_id FROM sessions WHERE token_hash = $1 AND expires_at > now()', [sha(t)]);
  return rows[0]?.user_id ?? null;
}

export async function snapshot(c, id) {
  const u = (await c.query('SELECT role, onboarded, prefs, profile FROM users WHERE id = $1', [id])).rows[0];
  const done = (await c.query('SELECT action_id FROM user_actions WHERE user_id = $1', [id])).rows.map(r => r.action_id);
  const answers = (await c.query('SELECT answers FROM survey_responses WHERE user_id = $1 ORDER BY id DESC LIMIT 1', [id])).rows[0]?.answers ?? null;
  const choices = (await c.query('SELECT partner, liked FROM partner_choices WHERE user_id = $1 ORDER BY created_at, partner', [id])).rows;
  // body null means the deal moved one stage forward
  const deals = (await c.query('SELECT partner, body FROM deal_log WHERE user_id = $1 ORDER BY id', [id])).rows;
  const lessons = Object.fromEntries((await c.query('SELECT course, lessons FROM course_progress WHERE user_id = $1', [id])).rows.map(r => [r.course, r.lessons]));
  const reviews = Object.fromEntries(!reviewOn() ? [] : (await c.query('SELECT action_id, status, note FROM evidence_reviews WHERE user_id = $1', [id])).rows.map(r => [r.action_id, { status: r.status, note: r.note }]));
  return { ...u, done, answers, score: computeScore(done), choices, deals, lessons, reviews, staff: isStaff(id) };
}

async function recordScore(c, id) {
  const done = (await c.query('SELECT action_id FROM user_actions WHERE user_id = $1', [id])).rows.map(r => r.action_id);
  const s = computeScore(done);
  await c.query('INSERT INTO score_runs (user_id, version, raw, live, cap, criteria) VALUES ($1, $2, $3, $4, $5, $6)', [id, s.version, s.raw, s.live, s.cap, JSON.stringify(s.cs)]);
}

// A deal room opens only after a mutual match. Returns how many entries it has moved forward.
async function dealStage(c, id, partner) {
  const known = typeof partner === 'string' && Object.hasOwn(partners, partner);
  const liked = known && partners[partner] && (await c.query('SELECT 1 FROM partner_choices WHERE user_id = $1 AND partner = $2 AND liked', [id, partner])).rowCount;
  if (!known || !(partner in START || liked)) throw new Bad('Messages open after a mutual match');
  const n = (await c.query('SELECT count(*)::int AS n, (count(*) FILTER (WHERE partner = $2 AND body IS NULL))::int AS moved FROM deal_log WHERE user_id = $1', [id, partner])).rows[0];
  if (n.n >= MAX_LOG) throw new Bad('The test version keeps up to 300 messages per account');
  return (START[partner] ?? 2) + n.moved;
}

async function addAction(c, id, action) {
  const { rowCount } = await c.query('INSERT INTO user_actions (user_id, action_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [id, action]);
  if (rowCount) await recordScore(c, id);
}

export async function reviewList(c) {
  const { rows } = await c.query(`SELECT r.user_id AS "user", r.action_id AS action, r.status, r.note, r.sent_at, r.decided_at, u.profile->>'name' AS name,
      (SELECT live FROM score_runs s WHERE s.user_id = r.user_id ORDER BY s.id DESC LIMIT 1) AS score
    FROM evidence_reviews r JOIN users u ON u.id = r.user_id
    ORDER BY (r.status = 'pending') DESC, CASE WHEN r.status = 'pending' THEN r.sent_at END, r.decided_at DESC LIMIT 100`);
  return rows.map(r => ({ ...r, title: actions.find(a => a.id === r.action)?.title ?? r.action }));
}

// "from" is the status the reviewer saw, so two reviewers cannot overwrite each other by accident.
export async function decide(c, staff, body) {
  const { user, action, from, approve } = body ?? {};
  if (typeof user !== 'string' || !/^[0-9a-f-]{36}$/.test(user) || typeof action !== 'string' || typeof approve !== 'boolean') throw new Bad('Unknown request');
  const note = approve ? null : text(body.note, 'Reason', 200);
  await c.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [user]);
  const { rowCount } = await c.query("UPDATE evidence_reviews SET status = $4, note = $5, decided_at = now(), decided_by = $6 WHERE user_id = $1 AND action_id = $2 AND status = $3 AND status <> $4 AND status <> 'rejected'", [user, action, from, approve ? 'approved' : 'rejected', note, staff]);
  if (!rowCount) throw new Bad('This request has already changed. Reload the page', 409);
  if (approve) await addAction(c, user, action);
  else if ((await c.query('DELETE FROM user_actions WHERE user_id = $1 AND action_id = $2', [user, action])).rowCount) await recordScore(c, user);
}

function text(v, name, max) {
  const s = typeof v === 'string' ? v.trim() : '';
  if (!s || s.length > max || /[<>&"`\\\p{Cc}]/u.test(s)) throw new Bad(`${name}: use 1 to ${max} characters, without < > & " or \``);
  return s;
}

const save = {
  // The browser sends answers, never points: the score is always computed here.
  async survey(c, id, { answers }) {
    const ok = Array.isArray(answers) && answers.length === questions.length && questions.every((q, i) => q.multi
      ? Array.isArray(answers[i]) && new Set(answers[i]).size === answers[i].length && answers[i].every(a => int(a, 0, q.o.length - 1))
      : int(answers[i], 0, q.o.length - 1));
    if (!ok) throw new Bad('Survey answers are not valid');
    await c.query('INSERT INTO survey_responses (user_id, version, answers) VALUES ($1, $2, $3)', [id, VERSION, JSON.stringify(answers)]);
    await c.query("UPDATE users SET role = 'biz', onboarded = true WHERE id = $1", [id]);
    await recordScore(c, id);
  },
  async prefs(c, id, { min, ticket, sectors }) {
    if (!int(min, 50, 90) || !int(ticket, 0, 2) || !Array.isArray(sectors) || !sectors.length || new Set(sectors).size !== sectors.length || !sectors.every(s => SECTORS.includes(s))) throw new Bad('Pick a ticket size, at least one sector and a minimum score from 50 to 90');
    await c.query("UPDATE users SET role = 'inv', onboarded = true, prefs = $2 WHERE id = $1", [id, JSON.stringify({ min, ticket, sectors })]);
  },
  async profile(c, id, b) {
    if (!int(b.need, 50, 50000)) throw new Bad('Capital needed must be 50 to 50,000 (VND million)');
    const p = { name: text(b.name, 'Business name', 60), founder: text(b.founder, 'Founder', 60), tagline: text(b.tagline, 'Short description', 160), need: b.need };
    await c.query('UPDATE users SET profile = $2 WHERE id = $1', [id, JSON.stringify(p)]);
  },
  // Evidence steps are simulated in the pilot. With reviewers set, a step only asks for a review and adds no points.
  async action(c, id, { action }) {
    if (!actions.some(a => a.id === action)) throw new Bad('Unknown step');
    if (reviewOn()) {
      if ((await c.query('SELECT 1 FROM user_actions WHERE user_id = $1 AND action_id = $2', [id, action])).rowCount) return;
      if (action !== 'course') {
        await c.query("INSERT INTO evidence_reviews (user_id, action_id) VALUES ($1, $2) ON CONFLICT (user_id, action_id) DO UPDATE SET status = 'pending', note = NULL, sent_at = now(), decided_at = NULL, decided_by = NULL WHERE evidence_reviews.status <> 'pending'", [id, action]);
        return;
      }
      // The course record is our own, so it needs no reviewer: every lesson must be saved.
      if (!(await c.query("SELECT 1 FROM course_progress WHERE user_id = $1 AND course = 'k1' AND lessons >= $2", [id, courses.k1[0]])).rowCount) throw new Bad('Finish every lesson of the course first');
    } else await c.query('DELETE FROM evidence_reviews WHERE user_id = $1 AND action_id = $2', [id, action]);
    await addAction(c, id, action);
  },
  // Interest and messages go to sample partners only: nothing reaches another person.
  async choice(c, id, { partner, liked }) {
    if (typeof partner !== 'string' || !Object.hasOwn(partners, partner) || typeof liked !== 'boolean') throw new Bad('Unknown match');
    await c.query('INSERT INTO partner_choices (user_id, partner, liked) VALUES ($1, $2, $3) ON CONFLICT (user_id, partner) DO UPDATE SET liked = partner_choices.liked OR EXCLUDED.liked', [id, partner, liked]);
  },
  async message(c, id, { partner, body }) {
    const s = typeof body === 'string' ? body.trim() : '';
    if (!s || s.length > 500 || /\p{Cc}/u.test(s)) throw new Bad('Messages can have 1 to 500 characters');
    await dealStage(c, id, partner);
    await c.query('INSERT INTO deal_log (user_id, partner, body) VALUES ($1, $2, $3)', [id, partner, s]);
  },
  // "from" is the stage the page showed, so a double click or a second tab cannot skip a stage.
  async stage(c, id, { partner, from }) {
    const st = await dealStage(c, id, partner);
    if (from !== st || st >= LAST_STAGE) throw new Bad('This deal has already moved. Reload the page');
    await c.query('INSERT INTO deal_log (user_id, partner) VALUES ($1, $2)', [id, partner]);
  },
  async lesson(c, id, { course }) {
    if (typeof course !== 'string' || !Object.hasOwn(courses, course)) throw new Bad('Unknown course');
    const [total, start] = courses[course];
    if (start < total) await c.query('INSERT INTO course_progress (user_id, course, lessons) VALUES ($1, $2, $3) ON CONFLICT (user_id, course) DO UPDATE SET lessons = least(course_progress.lessons + 1, $4)', [id, course, start + 1, total]);
  },
  async role(c, id, { role }) {
    if (role !== 'biz' && role !== 'inv') throw new Bad('Unknown role');
    await c.query('UPDATE users SET role = $2 WHERE id = $1', [id, role]);
  }
};

export async function apply(c, id, body) {
  if (!body || typeof body !== 'object' || !Object.hasOwn(save, body.type)) throw new Bad('Unknown request');
  await c.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [id]);
  await save[body.type](c, id, body);
  return snapshot(c, id);
}
