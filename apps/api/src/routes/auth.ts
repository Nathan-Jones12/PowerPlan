import { Router } from 'express';
import { z } from 'zod';
import { query } from '../db.js';
import { HttpError } from '../lib/errors.js';
import {
  endSession,
  getDummyHash,
  hashPassword,
  startSession,
  verifyPassword,
} from '../lib/auth.js';
import { loginLimiter, registerLimiter, type RateLimits } from '../lib/rate-limit.js';

const email = z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address').max(254));

const RegisterBody = z
  .object({
    email,
    password: z
      .string()
      .min(8, 'Password must be at least 8 characters')
      .max(128, 'Password must be at most 128 characters'),
    displayName: z.string().trim().max(60).optional(),
    acceptedDisclaimer: z.literal(true, {
      error: 'Please confirm you understand PowerPlan is not medical advice',
    }),
  })
  .refine((b) => b.password.toLowerCase() !== b.email, {
    path: ['password'],
    message: 'Password must not be your email address',
  });

const LoginBody = z.object({ email, password: z.string().min(1).max(128) });

export type PublicUser = {
  id: string;
  email: string;
  displayName: string | null;
  createdAt: string;
};
export const USER_COLUMNS = `id, email, display_name AS "displayName", created_at AS "createdAt"`;

const INVALID_LOGIN = 'Email or password is incorrect';

export function authRouter(limits: RateLimits) {
  const router = Router();

  router.post('/register', registerLimiter(limits.registerPerHour), async (req, res) => {
    const body = RegisterBody.parse(req.body);
    const passwordHash = await hashPassword(body.password);
    try {
      const { rows } = await query<PublicUser>(
        `INSERT INTO users (email, password_hash, display_name, disclaimer_accepted_at)
         VALUES ($1, $2, $3, now()) RETURNING ${USER_COLUMNS}`,
        [body.email, passwordHash, body.displayName || null],
      );
      await startSession(res, rows[0].id);
      res.status(201).json({ user: rows[0] });
    } catch (e) {
      if ((e as { code?: string }).code === '23505')
        throw new HttpError(409, 'An account with this email already exists');
      throw e;
    }
  });

  router.post('/login', loginLimiter(limits.loginPer15Min), async (req, res) => {
    const body = LoginBody.parse(req.body);
    const { rows } = await query<PublicUser & { passwordHash: string }>(
      `SELECT ${USER_COLUMNS}, password_hash AS "passwordHash" FROM users WHERE email = $1`,
      [body.email],
    );
    const user = rows[0];
    const ok = await verifyPassword(user?.passwordHash ?? (await getDummyHash()), body.password);
    if (!user || !ok) throw new HttpError(401, INVALID_LOGIN);
    await startSession(res, user.id);
    const { passwordHash: _ph, ...publicUser } = user;
    res.json({ user: publicUser });
  });

  router.post('/logout', (_req, res) => {
    endSession(res);
    res.status(204).end();
  });

  return router;
}
