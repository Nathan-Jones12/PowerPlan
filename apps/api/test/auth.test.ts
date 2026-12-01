import { afterAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { createApp } from '../src/app.js';
import { pool } from '../src/db.js';
import { SESSION_COOKIE, signSession } from '../src/lib/auth.js';

// Generous register limit so the suite can create many users; login limit tested explicitly.
const app = createApp({ rateLimits: { registerPerHour: 1000, loginPer15Min: 5 } });
afterAll(() => pool.end());

const newEmail = () => `user-${randomUUID()}@example.com`;
const PASSWORD = 'correct-horse-battery';

async function register(email = newEmail(), extra: Record<string, unknown> = {}) {
  const agent = request.agent(app);
  const res = await agent
    .post('/api/auth/register')
    .send({ email, password: PASSWORD, acceptedDisclaimer: true, ...extra });
  return { agent, res, email };
}

const sessionCookie = (res: request.Response) =>
  ([] as string[])
    .concat(res.headers['set-cookie'] ?? [])
    .find((c) => c.startsWith(`${SESSION_COOKIE}=`));

describe('POST /api/auth/register', () => {
  it('creates the account, records the disclaimer and starts a session', async () => {
    const { res, email } = await register(undefined, { displayName: 'Sam' });
    expect(res.status).toBe(201);
    expect(res.body.user).toMatchObject({ email, displayName: 'Sam' });
    expect(res.body.user).not.toHaveProperty('passwordHash');

    const cookie = sessionCookie(res);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);

    const { rows } = await pool.query(
      'SELECT password_hash, disclaimer_accepted_at FROM users WHERE email = $1',
      [email],
    );
    expect(rows[0].password_hash).toMatch(/^\$argon2id\$/);
    expect(rows[0].password_hash).not.toContain(PASSWORD);
    expect(rows[0].disclaimer_accepted_at).not.toBeNull();
  });

  it('normalises the email to lower case', async () => {
    const email = newEmail();
    const { res } = await register(`  ${email.toUpperCase()} `);
    expect(res.body.user.email).toBe(email);
  });

  it('rejects a duplicate email with 409', async () => {
    const { email } = await register();
    const { res } = await register(email.toUpperCase());
    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/already exists/);
  });

  it.each([
    [{ email: 'not-an-email' }, /valid email/],
    [{ password: 'short' }, /at least 8/],
    [{ acceptedDisclaimer: false }, /not medical advice/],
    [{ acceptedDisclaimer: undefined }, /not medical advice/],
  ])('rejects bad input %o', async (override, message) => {
    const { res } = await register(newEmail(), override);
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(message);
  });

  it('rejects a password equal to the email', async () => {
    const email = newEmail();
    const { res } = await register(email, { password: email });
    expect(res.status).toBe(400);
  });
});

describe('POST /api/auth/login', () => {
  it('signs in with the right password (any email case)', async () => {
    const { email } = await register();
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: email.toUpperCase(), password: PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe(email);
    expect(sessionCookie(res)).toBeDefined();
  });

  it('gives the same error for a wrong password and an unknown email', async () => {
    const { email } = await register();
    const wrong = await request(app).post('/api/auth/login').send({ email, password: 'nope-nope' });
    const unknown = await request(app)
      .post('/api/auth/login')
      .send({ email: newEmail(), password: PASSWORD });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body).toEqual(unknown.body);
    expect(sessionCookie(wrong)).toBeUndefined();
  });

  it('rate-limits repeated attempts for the same email', async () => {
    const { email } = await register();
    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) {
      const res = await request(app)
        .post('/api/auth/login')
        .send({ email, password: 'wrong-pass' });
      statuses.push(res.status);
    }
    expect(statuses.slice(0, 5)).toEqual([401, 401, 401, 401, 401]);
    expect(statuses[5]).toBe(429);

    // A different email from the same network is not locked out.
    const other = await register();
    const ok = await request(app)
      .post('/api/auth/login')
      .send({ email: other.email, password: PASSWORD });
    expect(ok.status).toBe(200);
  });
});

describe('sessions and /api/me', () => {
  it('returns 401 without a session', async () => {
    const res = await request(app).get('/api/me');
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: 'Please sign in' });
  });

  it('returns the user and a null profile before onboarding', async () => {
    const { agent, email } = await register();
    const res = await agent.get('/api/me');
    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe(email);
    expect(res.body.profile).toBeNull();
  });

  it('rejects a tampered or foreign-signed token', async () => {
    const { res: reg } = await register();
    const token = sessionCookie(reg)!.split(';')[0].split('=')[1];
    const tampered = token.slice(0, -2) + (token.endsWith('aa') ? 'bb' : 'aa');
    const res = await request(app).get('/api/me').set('Cookie', `${SESSION_COOKIE}=${tampered}`);
    expect(res.status).toBe(401);
  });

  it('rejects a valid token for a user that no longer exists', async () => {
    const token = await signSession(randomUUID());
    const res = await request(app).get('/api/me').set('Cookie', `${SESSION_COOKIE}=${token}`);
    expect(res.status).toBe(401);
  });

  it('logout clears the session', async () => {
    const { agent } = await register();
    const out = await agent.post('/api/auth/logout');
    expect(out.status).toBe(204);
    expect(sessionCookie(out)).toMatch(/Expires=Thu, 01 Jan 1970/);
    expect((await agent.get('/api/me')).status).toBe(401);
  });
});

describe('DELETE /api/me', () => {
  it('requires the password', async () => {
    const { agent } = await register();
    expect((await agent.delete('/api/me').send({})).status).toBe(400);
    expect((await agent.delete('/api/me').send({ password: 'wrong-pass' })).status).toBe(403);
    expect((await agent.get('/api/me')).status).toBe(200);
  });

  it('deletes the account and everything that belongs to it', async () => {
    const { agent, res: reg } = await register();
    const userId = reg.body.user.id;
    await pool.query('INSERT INTO profiles (user_id) VALUES ($1)', [userId]);
    await pool.query(`INSERT INTO plans (user_id, name, goal) VALUES ($1, 'Test', 'general')`, [
      userId,
    ]);

    const res = await agent.delete('/api/me').send({ password: PASSWORD });
    expect(res.status).toBe(204);
    expect((await agent.get('/api/me')).status).toBe(401);

    const { rows } = await pool.query(
      `SELECT (SELECT count(*)::int FROM users WHERE id = $1) AS users,
              (SELECT count(*)::int FROM profiles WHERE user_id = $1) AS profiles,
              (SELECT count(*)::int FROM plans WHERE user_id = $1) AS plans`,
      [userId],
    );
    expect(rows[0]).toEqual({ users: 0, profiles: 0, plans: 0 });
  });
});

describe('origin check', () => {
  it('blocks state-changing requests from other sites', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .set('Origin', 'https://evil.example')
      .send({ email: newEmail(), password: PASSWORD });
    expect(res.status).toBe(403);
  });

  it('allows the web app origin', async () => {
    const { email } = await register();
    const res = await request(app)
      .post('/api/auth/login')
      .set('Origin', 'http://localhost:3000')
      .send({ email, password: PASSWORD });
    expect(res.status).toBe(200);
  });
});

describe('origin check on a shared domain (Vercel, previews)', () => {
  it('allows same-origin requests even when the origin is not in CORS_ORIGIN', async () => {
    const { email } = await register();
    const res = await request(app)
      .post('/api/auth/login')
      .set('Host', 'powerplan-git-feature-x.vercel.app')
      .set('Origin', 'https://powerplan-git-feature-x.vercel.app')
      .send({ email, password: PASSWORD });
    expect(res.status).toBe(200);
  });

  it('still blocks a different host', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .set('Host', 'powerplan.vercel.app')
      .set('Origin', 'https://powerplan.vercel.app.evil.example')
      .send({ email: newEmail(), password: PASSWORD });
    expect(res.status).toBe(403);
  });
});
