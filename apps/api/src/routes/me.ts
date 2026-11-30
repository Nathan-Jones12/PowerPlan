import { Router } from 'express';
import { z } from 'zod';
import { query } from '../db.js';
import { HttpError } from '../lib/errors.js';
import { endSession, requireAuth, verifyPassword } from '../lib/auth.js';
import { USER_COLUMNS, type PublicUser } from './auth.js';

export const meRouter = Router();
meRouter.use(requireAuth);

/** Current user, plus their questionnaire answers once saved (null means onboarding is due). */
meRouter.get('/', async (req, res) => {
  const { rows } = await query<PublicUser>(`SELECT ${USER_COLUMNS} FROM users WHERE id = $1`, [
    req.userId,
  ]);
  const profile = await query(
    `SELECT goal, experience, location, days_per_week AS "daysPerWeek",
            session_minutes AS "sessionMinutes", units,
            readiness_flagged AS "readinessFlagged", readiness_answered_at AS "readinessAnsweredAt"
     FROM profiles WHERE user_id = $1`,
    [req.userId],
  );
  res.json({ user: rows[0], profile: profile.rows[0] ?? null });
});

const DeleteBody = z.object({ password: z.string().min(1, 'Enter your password to confirm') });

/** Deletes the account and, via ON DELETE CASCADE, every plan, log and measurement. */
meRouter.delete('/', async (req, res) => {
  const { password } = DeleteBody.parse(req.body ?? {});
  const { rows } = await query<{ passwordHash: string }>(
    'SELECT password_hash AS "passwordHash" FROM users WHERE id = $1',
    [req.userId],
  );
  if (!rows[0] || !(await verifyPassword(rows[0].passwordHash, password)))
    throw new HttpError(403, 'Password is incorrect');
  await query('DELETE FROM users WHERE id = $1', [req.userId]);
  endSession(res);
  res.status(204).end();
});
