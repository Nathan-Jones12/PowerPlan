/**
 * Workout mode: a session is one workout, usually of one plan day. Sets are logged as they are
 * done (weight is always stored in kg; the web app converts from the user's units).
 *
 *   POST  /api/sessions                    start (optionally for a plan day)
 *   GET   /api/sessions                    recent workouts, newest first
 *   GET   /api/sessions/:id                one workout with its sets and the plan day's exercises
 *   POST  /api/sessions/:id/sets           log a set (painFlag = the "this hurt" button)
 *   DELETE /api/sessions/:id/sets/:setId   remove a set logged by mistake
 *   PATCH /api/sessions/:id                finish, effort rating 1–10, notes
 *
 * Ownership works like plans: 404 if the id doesn't exist, 403 if it's someone else's.
 */
import { Router, type Request } from 'express';
import { z } from 'zod';
import { query, withTransaction, type Queryable } from '../db.js';
import { HttpError } from '../lib/errors.js';
import { requireAuth } from '../lib/auth.js';
import { getLibrary } from '../lib/library.js';
import { loadPlan } from './plans.js';

const MAX_SETS_PER_SESSION = 200;

const StartBody = z.object({ planDayId: z.uuid().optional() });

const SetBody = z
  .object({
    exerciseId: z.number().int().positive(),
    setNumber: z.number().int().min(1).max(50),
    reps: z.number().int().min(0).max(1000).nullish(),
    // Stored as NUMERIC(6,2); rounded here because lb → kg conversions have long decimals.
    weightKg: z
      .number()
      .min(0)
      .max(1000)
      .nullish()
      .transform((w) => (w == null ? w : Math.round(w * 100) / 100)),
    durationSeconds: z.number().int().min(1).max(36_000).nullish(),
    painFlag: z.boolean().default(false),
  })
  // A pain report can be logged on its own; any other set needs reps or a time.
  .refine(
    (s) => s.painFlag || s.reps != null || s.durationSeconds != null,
    'Log the reps or the time for this set',
  );

const UpdateBody = z
  .object({
    finish: z.literal(true).optional(),
    effortRating: z.number().int().min(1).max(10).nullable().optional(),
    notes: z.string().trim().max(1000).nullable().optional(),
  })
  .refine((b) => Object.keys(b).length > 0, 'Nothing to change');

function uuidParam(req: Request, name: string) {
  const parsed = z.uuid().safeParse(req.params[name]);
  if (!parsed.success) throw new HttpError(404, 'Not found');
  return parsed.data;
}

type SessionRow = {
  id: string;
  userId: string;
  planDayId: string | null;
  startedAt: string;
  endedAt: string | null;
  effortRating: number | null;
  notes: string | null;
};

async function ownedSession(db: Queryable, id: string, userId: string, lock = false) {
  const { rows } = await db.query<SessionRow>(
    `SELECT id, user_id AS "userId", plan_day_id AS "planDayId", started_at AS "startedAt",
            ended_at AS "endedAt", effort_rating AS "effortRating", notes
     FROM workout_sessions WHERE id = $1 ${lock ? 'FOR UPDATE' : ''}`,
    [id],
  );
  const s = rows[0];
  if (!s) throw new HttpError(404, 'Workout not found');
  if (s.userId !== userId) throw new HttpError(403, "This workout isn't yours");
  return s;
}

const publicSession = ({ userId: _u, ...s }: SessionRow) => s;

async function loadSets(db: Queryable, sessionId: string) {
  const { rows } = await db.query(
    `SELECT id, exercise_id AS "exerciseId", set_number AS "setNumber", reps,
            weight_kg AS "weightKg", duration_seconds AS "durationSeconds", pain_flag AS "painFlag"
     FROM set_logs WHERE session_id = $1 ORDER BY exercise_id, set_number, id`,
    [sessionId],
  );
  return rows;
}

/** The session plus everything workout mode needs to run it. */
async function loadSession(db: Queryable, session: SessionRow, userId: string) {
  let day = null;
  if (session.planDayId) {
    const { rows } = await db.query<{ planId: string }>(
      'SELECT plan_id AS "planId" FROM plan_days WHERE id = $1',
      [session.planDayId],
    );
    if (rows[0]) {
      const plan = await loadPlan(db, rows[0].planId, userId);
      const d = plan.days.find((x) => x.id === session.planDayId);
      if (d) day = { ...d, planId: plan.id, planName: plan.name };
    }
  }
  return { session: publicSession(session), sets: await loadSets(db, session.id), day };
}

export const sessionsRouter = Router();
sessionsRouter.use(requireAuth);

/** `{ planDayId? }`: the day must belong to one of the user's plans. */
sessionsRouter.post('/', async (req, res) => {
  const { planDayId } = StartBody.parse(req.body ?? {});
  const userId = req.userId!;
  if (planDayId) {
    const { rows } = await query<{ userId: string }>(
      `SELECT p.user_id AS "userId" FROM plan_days d JOIN plans p ON p.id = d.plan_id WHERE d.id = $1`,
      [planDayId],
    );
    if (!rows[0]) throw new HttpError(404, 'Day not found');
    if (rows[0].userId !== userId) throw new HttpError(403, "This day isn't yours");
  }
  const { rows } = await query<SessionRow>(
    `INSERT INTO workout_sessions (user_id, plan_day_id) VALUES ($1, $2)
     RETURNING id, user_id AS "userId", plan_day_id AS "planDayId", started_at AS "startedAt",
               ended_at AS "endedAt", effort_rating AS "effortRating", notes`,
    [userId, planDayId ?? null],
  );
  res.status(201).json(await loadSession({ query }, rows[0], userId));
});

/** The 50 most recent workouts with what was done in them. */
sessionsRouter.get('/', async (req, res) => {
  const { rows } = await query(
    `SELECT s.id, s.plan_day_id AS "planDayId", d.name AS "dayName", p.name AS "planName",
            s.started_at AS "startedAt", s.ended_at AS "endedAt",
            s.effort_rating AS "effortRating",
            count(l.id)::int AS "setCount",
            count(l.id) FILTER (WHERE l.pain_flag)::int AS "painCount"
     FROM workout_sessions s
     LEFT JOIN plan_days d ON d.id = s.plan_day_id
     LEFT JOIN plans p ON p.id = d.plan_id
     LEFT JOIN set_logs l ON l.session_id = s.id
     WHERE s.user_id = $1
     GROUP BY s.id, d.name, p.name
     ORDER BY s.started_at DESC LIMIT 50`,
    [req.userId],
  );
  res.json({ sessions: rows });
});

sessionsRouter.get('/:id', async (req, res) => {
  const session = await ownedSession({ query }, uuidParam(req, 'id'), req.userId!);
  res.json(await loadSession({ query }, session, req.userId!));
});

/** Logs one set. Only while the workout is still open. Answers with all of the session's sets. */
sessionsRouter.post('/:id/sets', async (req, res) => {
  const id = uuidParam(req, 'id');
  const body = SetBody.parse(req.body);
  const lib = await getLibrary();
  if (!lib.byId.has(body.exerciseId)) throw new HttpError(400, 'Unknown exercise');
  const result = await withTransaction(async (db) => {
    const session = await ownedSession(db, id, req.userId!, true);
    if (session.endedAt) throw new HttpError(409, 'This workout is already finished');
    const { rows } = await db.query<{ n: number }>(
      'SELECT count(*)::int AS n FROM set_logs WHERE session_id = $1',
      [id],
    );
    if (rows[0].n >= MAX_SETS_PER_SESSION)
      throw new HttpError(409, `A workout can have up to ${MAX_SETS_PER_SESSION} sets`);
    const inserted = await db.query<{ id: string }>(
      `INSERT INTO set_logs (session_id, exercise_id, set_number, reps, weight_kg, duration_seconds, pain_flag)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
      [
        id,
        body.exerciseId,
        body.setNumber,
        body.reps ?? null,
        body.weightKg ?? null,
        body.durationSeconds ?? null,
        body.painFlag,
      ],
    );
    return { setId: inserted.rows[0].id, sets: await loadSets(db, id) };
  });
  res.status(201).json(result);
});

sessionsRouter.delete('/:id/sets/:setId', async (req, res) => {
  const id = uuidParam(req, 'id');
  const setId = uuidParam(req, 'setId');
  const sets = await withTransaction(async (db) => {
    const session = await ownedSession(db, id, req.userId!, true);
    if (session.endedAt) throw new HttpError(409, 'This workout is already finished');
    const { rowCount } = await db.query('DELETE FROM set_logs WHERE id = $1 AND session_id = $2', [
      setId,
      id,
    ]);
    if (!rowCount) throw new HttpError(404, 'Set not found');
    return loadSets(db, id);
  });
  res.json({ sets });
});

/** `{ finish?: true, effortRating?, notes? }`. Rating and notes can still be edited afterwards. */
sessionsRouter.patch('/:id', async (req, res) => {
  const id = uuidParam(req, 'id');
  const body = UpdateBody.parse(req.body);
  const result = await withTransaction(async (db) => {
    await ownedSession(db, id, req.userId!, true);
    await db.query(
      `UPDATE workout_sessions SET
         ended_at = CASE WHEN $2 AND ended_at IS NULL THEN now() ELSE ended_at END,
         effort_rating = CASE WHEN $3 THEN $4::smallint ELSE effort_rating END,
         notes = CASE WHEN $5 THEN $6 ELSE notes END
       WHERE id = $1`,
      [
        id,
        body.finish === true,
        body.effortRating !== undefined,
        body.effortRating ?? null,
        body.notes !== undefined,
        body.notes || null,
      ],
    );
    return loadSession(db, await ownedSession(db, id, req.userId!), req.userId!);
  });
  res.json(result);
});
