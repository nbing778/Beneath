import pg from 'pg';
import { attachDatabasePool } from '@vercel/functions';

let pool, ready;
const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  google_key text NOT NULL UNIQUE,
  role text CHECK (role IN ('biz', 'inv')),
  onboarded boolean NOT NULL DEFAULT false,
  prefs jsonb,
  profile jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions (user_id);
CREATE TABLE IF NOT EXISTS survey_responses (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  version text NOT NULL,
  answers jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS survey_user ON survey_responses (user_id, id DESC);
CREATE TABLE IF NOT EXISTS user_actions (
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  action_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, action_id)
);
CREATE TABLE IF NOT EXISTS score_runs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  version text NOT NULL,
  raw int NOT NULL,
  live int NOT NULL,
  cap text,
  criteria jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS score_user ON score_runs (user_id, id DESC);
CREATE TABLE IF NOT EXISTS partner_choices (
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  partner text NOT NULL,
  liked boolean NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, partner)
);
CREATE TABLE IF NOT EXISTS deal_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  partner text NOT NULL,
  body text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS deal_user ON deal_log (user_id, id);
CREATE TABLE IF NOT EXISTS course_progress (
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  course text NOT NULL,
  lessons int NOT NULL,
  PRIMARY KEY (user_id, course)
);
CREATE TABLE IF NOT EXISTS evidence_reviews (
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  action_id text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  note text,
  sent_at timestamptz NOT NULL DEFAULT now(),
  decided_at timestamptz,
  decided_by uuid REFERENCES users ON DELETE SET NULL,
  PRIMARY KEY (user_id, action_id)
);`;

export const configured = () => !!(process.env.DATABASE_URL && process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
// LinkedIn is an extra way in: off until both of its keys exist.
export const linkedinOn = () => !!(configured() && process.env.LINKEDIN_CLIENT_ID && process.env.LINKEDIN_CLIENT_SECRET);

async function connect() {
  if (!pool) {
    pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 5, connectionTimeoutMillis: 10000 });
    pool.on('error', e => console.error('idle database client', e.message));
    attachDatabasePool(pool);
  }
  const c = await pool.connect();
  try {
    // Tables are created on the first request, so nobody has to run a migration by hand.
    // The lock stops two cold starts from creating them at once.
    ready ??= c.query(`BEGIN; SELECT pg_advisory_xact_lock(7215); ${SCHEMA} COMMIT;`);
    await ready;
  } catch (e) { ready = undefined; c.release(e); throw e; }
  return c;
}

export async function tx(fn) {
  const c = await connect();
  try {
    await c.query('BEGIN');
    const out = await fn(c);
    await c.query('COMMIT');
    c.release();
    return out;
  } catch (e) {
    await c.query('ROLLBACK').then(() => c.release(), x => c.release(x));
    throw e;
  }
}
export const closePool = () => pool?.end();
