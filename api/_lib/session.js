import { tx } from './db.js';
import { DAYS, SESSION, cookie, sha, token } from './http.js';

// Opens (or creates) the account behind a provider's id and returns the session cookie.
// google_key is the hashed "provider:id"; the column kept its first name when LinkedIn was added.
export async function openSession(who) {
  const session = token();
  await tx(async c => {
    const { rows } = await c.query('INSERT INTO users (google_key) VALUES ($1) ON CONFLICT (google_key) DO UPDATE SET google_key = excluded.google_key RETURNING id', [sha(who)]);
    await c.query('DELETE FROM sessions WHERE expires_at < now()');
    await c.query('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + make_interval(days => $3))', [sha(session), rows[0].id, DAYS]);
  });
  return cookie(SESSION, session, '/', DAYS * 86400);
}
