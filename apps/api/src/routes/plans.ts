/**
 * Plan builder API. Three routers share this file:
 *   /api/plans            list, create (blank or from a split template), read, rename, delete, add days
 *   /api/plan-days        rename, reorder, delete, add exercises
 *   /api/plan-exercises   edit sets/reps/rest/notes, reorder, swap, delete
 *
 * Every route checks ownership: 404 if the id doesn't exist, 403 if it belongs to someone else.
 * Every change locks the plan row, so two quick edits can't scramble the order of days or
 * exercises. Changes answer with the whole plan, so the builder can redraw from one response.
 */
import { Router, type Request } from 'express';
import { z } from 'zod';
import { query, withTransaction, type Queryable } from '../db.js';
import { HttpError } from '../lib/errors.js';
import { requireAuth } from '../lib/auth.js';
import { getLibrary, loadUserContext, toCard, type Library } from '../lib/library.js';
import { filterForUser, warningsFor } from '../rules/library.js';
import {
  PLAN_TEMPLATES,
  TEMPLATE_KEYS,
  moveItem,
  prescribe,
  type GoalTemplate,
  type Prescription,
} from '../rules/plans.js';
import { checkPlan, PAIN_WINDOW_DAYS } from '../rules/checker.js';
import { GOALS, GOAL_LABELS, type Goal } from './reference.js';
import { loadProfile } from './profile.js';

export const MAX_PLANS = 20;
export const MAX_DAYS = 7;
export const MAX_EXERCISES_PER_DAY = 20;

const Name = z.string().trim().min(1, 'Name is required').max(80);
const Index = z.number().int().min(0).max(100);

const CreatePlan = z.object({
  name: Name,
  template: z.enum(TEMPLATE_KEYS).default('blank'),
  // Defaults to the goal from the questionnaire.
  goal: z.enum(GOALS).optional(),
});
const UpdatePlan = z
  .object({ name: Name.optional(), goal: z.enum(GOALS).optional() })
  .refine((b) => b.name !== undefined || b.goal !== undefined, 'Nothing to change');

const CreateDay = z.object({ name: Name.optional() });
const UpdateDay = z
  .object({ name: Name.optional(), dayIndex: Index.optional() })
  .refine((b) => b.name !== undefined || b.dayIndex !== undefined, 'Nothing to change');

const nullableCount = (min: number, max: number) => z.number().int().min(min).max(max).nullable();
const PrescriptionFields = z.object({
  sets: z.number().int().min(1).max(10),
  repsMin: nullableCount(1, 100),
  repsMax: nullableCount(1, 100),
  durationSecondsMin: nullableCount(5, 3600),
  durationSecondsMax: nullableCount(5, 3600),
  restSeconds: z.number().int().min(0).max(600),
  notes: z.string().trim().max(500).nullable(),
});
const AddExercise = PrescriptionFields.partial().extend({
  exerciseId: z.number().int().positive(),
});
const UpdateExercise = PrescriptionFields.partial()
  .extend({
    // A different exercise in the same slot: the swap button.
    exerciseId: z.number().int().positive().optional(),
    position: Index.optional(),
  })
  .refine((b) => Object.keys(b).length > 0, 'Nothing to change');

type Stored = Prescription & { notes: string | null };

/** Reps or a hold time, never both, never neither, and each min no bigger than its max. */
function checkPrescription(p: Stored) {
  const reps = p.repsMin !== null || p.repsMax !== null;
  const timed = p.durationSecondsMin !== null || p.durationSecondsMax !== null;
  if (reps === timed) throw new HttpError(400, 'Give either reps or a duration');
  if (reps && (p.repsMin === null || p.repsMax === null))
    throw new HttpError(400, 'Give both a minimum and a maximum number of reps');
  if (timed && (p.durationSecondsMin === null || p.durationSecondsMax === null))
    throw new HttpError(400, 'Give both a minimum and a maximum duration');
  if (reps && p.repsMin! > p.repsMax!)
    throw new HttpError(400, 'Minimum reps must not be more than maximum reps');
  if (timed && p.durationSecondsMin! > p.durationSecondsMax!)
    throw new HttpError(400, 'Minimum duration must not be more than maximum duration');
}

/**
 * Applies the numbers sent by the client, then checks the result. Sending reps for a timed
 * exercise (or a hold time for a reps one) switches it over: the other pair is cleared unless
 * the client set it too.
 */
function applyOverrides(base: Stored, o: Partial<Stored>): Stored {
  const p = { ...base, ...o };
  if (o.repsMin != null || o.repsMax != null) {
    if (o.durationSecondsMin === undefined) p.durationSecondsMin = null;
    if (o.durationSecondsMax === undefined) p.durationSecondsMax = null;
  } else if (o.durationSecondsMin != null || o.durationSecondsMax != null) {
    if (o.repsMin === undefined) p.repsMin = null;
    if (o.repsMax === undefined) p.repsMax = null;
  }
  checkPrescription(p);
  return p;
}

/** Ids in the URL: anything that isn't a UUID can't exist, so it's a 404 (not a database error). */
function idParam(req: Request) {
  const parsed = z.uuid().safeParse(req.params.id);
  if (!parsed.success) throw new HttpError(404, 'Not found');
  return parsed.data;
}

type Owned = { planId: string; userId: string; goal: Goal };

function assertOwner(row: Owned | undefined, userId: string, what: string): Owned {
  if (!row) throw new HttpError(404, `${what} not found`);
  if (row.userId !== userId) throw new HttpError(403, `This ${what.toLowerCase()} isn't yours`);
  return row;
}

// Each lookup locks the plan row (FOR UPDATE OF p) for the rest of the transaction.
async function lockPlan(db: Queryable, planId: string, userId: string) {
  const { rows } = await db.query<Owned>(
    `SELECT p.id AS "planId", p.user_id AS "userId", p.goal FROM plans p WHERE p.id = $1 FOR UPDATE`,
    [planId],
  );
  return assertOwner(rows[0], userId, 'Plan');
}

async function lockDay(db: Queryable, dayId: string, userId: string) {
  const { rows } = await db.query<Owned>(
    `SELECT p.id AS "planId", p.user_id AS "userId", p.goal
     FROM plan_days d JOIN plans p ON p.id = d.plan_id WHERE d.id = $1 FOR UPDATE OF p`,
    [dayId],
  );
  return assertOwner(rows[0], userId, 'Day');
}

async function lockPlanExercise(db: Queryable, id: string, userId: string) {
  const { rows } = await db.query<Owned & { dayId: string; exerciseId: number } & Stored>(
    `SELECT p.id AS "planId", p.user_id AS "userId", p.goal, d.id AS "dayId",
            pe.exercise_id AS "exerciseId", pe.sets, pe.reps_min AS "repsMin",
            pe.reps_max AS "repsMax", pe.duration_seconds_min AS "durationSecondsMin",
            pe.duration_seconds_max AS "durationSecondsMax", pe.rest_seconds AS "restSeconds",
            pe.notes
     FROM plan_exercises pe JOIN plan_days d ON d.id = pe.plan_day_id
     JOIN plans p ON p.id = d.plan_id WHERE pe.id = $1 FOR UPDATE OF p`,
    [id],
  );
  assertOwner(rows[0], userId, 'Exercise');
  return rows[0];
}

/** Rewrites day_index (or position) as 0, 1, 2… in the given order. */
async function writeDayOrder(db: Queryable, ids: string[]) {
  await db.query(
    `UPDATE plan_days d SET day_index = x.n - 1
     FROM unnest($1::uuid[]) WITH ORDINALITY AS x(id, n) WHERE d.id = x.id`,
    [ids],
  );
}
async function writeExerciseOrder(db: Queryable, ids: string[]) {
  await db.query(
    `UPDATE plan_exercises pe SET position = x.n - 1
     FROM unnest($1::uuid[]) WITH ORDINALITY AS x(id, n) WHERE pe.id = x.id`,
    [ids],
  );
}
async function dayIds(db: Queryable, planId: string) {
  const { rows } = await db.query<{ id: string }>(
    'SELECT id FROM plan_days WHERE plan_id = $1 ORDER BY day_index, id',
    [planId],
  );
  return rows.map((r) => r.id);
}
async function exerciseIds(db: Queryable, dayId: string) {
  const { rows } = await db.query<{ id: string }>(
    'SELECT id FROM plan_exercises WHERE plan_day_id = $1 ORDER BY position, id',
    [dayId],
  );
  return rows.map((r) => r.id);
}

async function goalTemplates(db: Queryable, goal: Goal) {
  const { rows } = await db.query<GoalTemplate & { goal: Goal }>(
    `SELECT goal, sets_min AS "setsMin", reps_min AS "repsMin", reps_max AS "repsMax",
            hold_seconds_min AS "holdMin", hold_seconds_max AS "holdMax",
            rest_seconds AS "restSeconds"
     FROM goal_templates WHERE goal IN ($1, 'general')`,
    [goal],
  );
  const general = rows.find((r) => r.goal === 'general');
  if (!general) throw new Error('Reference data is missing the "general" goal template');
  return { goal: rows.find((r) => r.goal === goal) ?? general, general };
}

function findExercise(lib: Library, id: number) {
  const ex = lib.byId.get(id);
  if (!ex) throw new HttpError(400, 'Unknown exercise');
  return ex;
}

/** The whole plan: days in order, each with its exercises as library cards plus this user's fit. */
export async function loadPlan(db: Queryable, planId: string, userId: string) {
  const { rows: plans } = await db.query<{
    id: string;
    name: string;
    goal: Goal;
    isActive: boolean;
    createdAt: string;
  }>(
    `SELECT id, name, goal, is_active AS "isActive", created_at AS "createdAt"
     FROM plans WHERE id = $1`,
    [planId],
  );
  const { rows: days } = await db.query<{ id: string; dayIndex: number; name: string }>(
    `SELECT id, day_index AS "dayIndex", name FROM plan_days WHERE plan_id = $1
     ORDER BY day_index, id`,
    [planId],
  );
  const { rows: items } = await db.query<
    Stored & {
      id: string;
      dayId: string;
      exerciseId: number;
      position: number;
    }
  >(
    `SELECT pe.id, pe.plan_day_id AS "dayId", pe.exercise_id AS "exerciseId", pe.position,
            pe.sets, pe.reps_min AS "repsMin", pe.reps_max AS "repsMax",
            pe.duration_seconds_min AS "durationSecondsMin",
            pe.duration_seconds_max AS "durationSecondsMax", pe.rest_seconds AS "restSeconds",
            pe.notes
     FROM plan_exercises pe JOIN plan_days d ON d.id = pe.plan_day_id
     WHERE d.plan_id = $1 ORDER BY pe.position, pe.id`,
    [planId],
  );

  const lib = await getLibrary();
  const ctx = await loadUserContext(userId, lib.bodyweightId);
  return {
    ...plans[0],
    goalLabel: GOAL_LABELS[plans[0].goal],
    days: days.map((d) => ({
      ...d,
      exercises: items
        .filter((i) => i.dayId === d.id)
        .map(({ dayId: _dayId, exerciseId, ...item }) => {
          const ex = lib.byId.get(exerciseId)!;
          const fit = ctx ? filterForUser(ex, ctx) : null;
          return {
            ...item,
            exercise: toCard(ex, lib, fit?.warnings ?? warningsFor(ex, new Set())),
            // Whether "For me" would show it; the checker (Day 9) builds on this.
            fit: fit && (fit.visible ? { visible: true } : { visible: false, reason: fit.reason }),
          };
        }),
    })),
  };
}

// ---------------------------------------------------------------------------------- /api/plans

export const plansRouter = Router();
plansRouter.use(requireAuth);

plansRouter.get('/', async (req, res) => {
  const { rows } = await query(
    `SELECT p.id, p.name, p.goal, p.is_active AS "isActive", p.created_at AS "createdAt",
            (SELECT count(*)::int FROM plan_days d WHERE d.plan_id = p.id) AS "dayCount",
            (SELECT count(*)::int FROM plan_exercises pe JOIN plan_days d ON d.id = pe.plan_day_id
             WHERE d.plan_id = p.id) AS "exerciseCount"
     FROM plans p WHERE p.user_id = $1 ORDER BY p.is_active DESC, p.created_at DESC`,
    [req.userId],
  );
  res.json({ plans: rows.map((p) => ({ ...p, goalLabel: GOAL_LABELS[p.goal as Goal] })) });
});

/** `{ name, template?: blank | full_body | upper_lower | ppl, goal? }` → empty named days. */
plansRouter.post('/', async (req, res) => {
  const body = CreatePlan.parse(req.body);
  const userId = req.userId!;
  const plan = await withTransaction(async (db) => {
    // Lock the user's row so two quick creates can't both slip under the limit.
    await db.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [userId]);
    const { rows: profile } = await db.query<{ goal: Goal }>(
      'SELECT goal FROM profiles WHERE user_id = $1',
      [userId],
    );
    if (!profile[0]) throw new HttpError(409, 'Finish the profile questionnaire first');
    const { rows: count } = await db.query<{ n: number }>(
      'SELECT count(*)::int AS n FROM plans WHERE user_id = $1',
      [userId],
    );
    if (count[0].n >= MAX_PLANS)
      throw new HttpError(409, `You can have up to ${MAX_PLANS} plans. Delete one first.`);

    const { rows } = await db.query<{ id: string }>(
      'INSERT INTO plans (user_id, name, goal) VALUES ($1, $2, $3) RETURNING id',
      [userId, body.name, body.goal ?? profile[0].goal],
    );
    const names = PLAN_TEMPLATES[body.template];
    if (names.length)
      await db.query(
        `INSERT INTO plan_days (plan_id, day_index, name)
         SELECT $1, n - 1, name FROM unnest($2::text[]) WITH ORDINALITY AS x(name, n)`,
        [rows[0].id, names],
      );
    return loadPlan(db, rows[0].id, userId);
  });
  res.status(201).json({ plan });
});

plansRouter.get('/:id', async (req, res) => {
  const planId = idParam(req);
  const { rows } = await query<Owned>(
    'SELECT id AS "planId", user_id AS "userId", goal FROM plans WHERE id = $1',
    [planId],
  );
  assertOwner(rows[0], req.userId!, 'Plan');
  res.json({ plan: await loadPlan({ query }, planId, req.userId!) });
});

/** Rename and/or change the goal. Existing exercises keep their numbers. */
plansRouter.put('/:id', async (req, res) => {
  const planId = idParam(req);
  const body = UpdatePlan.parse(req.body);
  const plan = await withTransaction(async (db) => {
    await lockPlan(db, planId, req.userId!);
    await db.query(
      'UPDATE plans SET name = COALESCE($2, name), goal = COALESCE($3::goal_type, goal) WHERE id = $1',
      [planId, body.name ?? null, body.goal ?? null],
    );
    return loadPlan(db, planId, req.userId!);
  });
  res.json({ plan });
});

plansRouter.delete('/:id', async (req, res) => {
  const planId = idParam(req);
  await withTransaction(async (db) => {
    await lockPlan(db, planId, req.userId!);
    await db.query('DELETE FROM plans WHERE id = $1', [planId]);
  });
  res.status(204).end();
});

/** Runs the plan checker (rules/checker.ts) against the plan and the user's profile. */
async function runCheck(db: Queryable, planId: string, userId: string) {
  const plan = await loadPlan(db, planId, userId);
  const profile = await loadProfile(userId, db);
  const { rows } = await db.query<{ min: number | null; max: number | null }>(
    'SELECT reps_min AS min, reps_max AS max FROM goal_templates WHERE goal = $1',
    [plan.goal],
  );
  const reps = rows[0];
  const pain = await db.query<{ exerciseId: number; reports: number }>(
    `SELECT l.exercise_id AS "exerciseId", count(*)::int AS reports
     FROM set_logs l JOIN workout_sessions s ON s.id = l.session_id
     WHERE s.user_id = $1 AND l.pain_flag AND s.started_at > now() - make_interval(days => $2)
     GROUP BY l.exercise_id`,
    [userId, PAIN_WINDOW_DAYS],
  );
  const result = checkPlan(
    {
      days: plan.days.map((d) => ({
        id: d.id,
        name: d.name,
        exercises: d.exercises.map((e) => ({
          id: e.id,
          exerciseId: e.exercise.id,
          name: e.exercise.name,
          category: e.exercise.category,
          primaryMuscle: e.exercise.primaryMuscle,
          secondaryMuscles: e.exercise.secondaryMuscles,
          sets: e.sets,
          repsMin: e.repsMin,
          repsMax: e.repsMax,
          durationSecondsMax: e.durationSecondsMax,
          restSeconds: e.restSeconds,
          warnings: e.exercise.warnings,
        })),
      })),
      // A profile always exists here: plans can't be created without one.
      sessionMinutes: profile?.sessionMinutes ?? 60,
      goalReps: reps?.min != null && reps.max != null ? { min: reps.min, max: reps.max } : null,
      goalLabel: plan.goalLabel,
      clearancePending: profile?.clearancePending ?? [],
      readinessFlagged: profile?.readinessFlagged ?? false,
      painReports: new Map(pain.rows.map((r) => [r.exerciseId, r.reports])),
    },
    plan.goal,
  );
  const exerciseCount = plan.days.reduce((n, d) => n + d.exercises.length, 0);
  return { ...result, exerciseCount };
}

/**
 * Warnings for the builder's panel:
 * `{ findings, days: [{ dayId, minutes }], needsRiskAcknowledgement }`.
 */
plansRouter.get('/:id/check', async (req, res) => {
  const planId = idParam(req);
  const { rows } = await query<Owned>(
    'SELECT id AS "planId", user_id AS "userId", goal FROM plans WHERE id = $1',
    [planId],
  );
  assertOwner(rows[0], req.userId!, 'Plan');
  const { exerciseCount: _n, ...check } = await runCheck({ query }, planId, req.userId!);
  res.json(check);
});

const ActivateBody = z.object({ acknowledgeRisk: z.boolean().optional() });

/**
 * Makes this the user's one active plan (the one workout mode uses). Refused for an empty plan.
 * If the checker says to see a doctor (clearance pending, or a readiness "yes"), the user must
 * have accepted the risk notice: `{ acknowledgeRisk: true }`. When they do, the time is stored.
 */
plansRouter.post('/:id/activate', async (req, res) => {
  const planId = idParam(req);
  const { acknowledgeRisk } = ActivateBody.parse(req.body ?? {});
  const plan = await withTransaction(async (db) => {
    await lockPlan(db, planId, req.userId!);
    const check = await runCheck(db, planId, req.userId!);
    if (!check.exerciseCount) throw new HttpError(409, 'Add some exercises before activating');
    if (check.needsRiskAcknowledgement && !acknowledgeRisk)
      throw new HttpError(409, 'Please read and accept the health notice before activating');
    await db.query('UPDATE plans SET is_active = (id = $1) WHERE user_id = $2', [
      planId,
      req.userId,
    ]);
    if (check.needsRiskAcknowledgement)
      await db.query('UPDATE plans SET risk_acknowledged_at = now() WHERE id = $1', [planId]);
    return loadPlan(db, planId, req.userId!);
  });
  res.json({ plan });
});

plansRouter.post('/:id/deactivate', async (req, res) => {
  const planId = idParam(req);
  const plan = await withTransaction(async (db) => {
    await lockPlan(db, planId, req.userId!);
    await db.query('UPDATE plans SET is_active = false WHERE id = $1', [planId]);
    return loadPlan(db, planId, req.userId!);
  });
  res.json({ plan });
});

/** Adds a day at the end: `{ name? }` (defaults to "Day N"). */
plansRouter.post('/:id/days', async (req, res) => {
  const planId = idParam(req);
  const body = CreateDay.parse(req.body);
  const result = await withTransaction(async (db) => {
    await lockPlan(db, planId, req.userId!);
    const ids = await dayIds(db, planId);
    if (ids.length >= MAX_DAYS) throw new HttpError(409, `A plan can have up to ${MAX_DAYS} days`);
    const { rows } = await db.query<{ id: string }>(
      'INSERT INTO plan_days (plan_id, day_index, name) VALUES ($1, $2, $3) RETURNING id',
      [planId, ids.length, body.name ?? `Day ${ids.length + 1}`],
    );
    return { dayId: rows[0].id, plan: await loadPlan(db, planId, req.userId!) };
  });
  res.status(201).json(result);
});

// ------------------------------------------------------------------------------ /api/plan-days

export const planDaysRouter = Router();
planDaysRouter.use(requireAuth);

/** `{ name?, dayIndex? }`: rename and/or move the day (0 = first). */
planDaysRouter.patch('/:id', async (req, res) => {
  const dayId = idParam(req);
  const body = UpdateDay.parse(req.body);
  const plan = await withTransaction(async (db) => {
    const { planId } = await lockDay(db, dayId, req.userId!);
    if (body.name !== undefined)
      await db.query('UPDATE plan_days SET name = $2 WHERE id = $1', [dayId, body.name]);
    if (body.dayIndex !== undefined) {
      const ids = await dayIds(db, planId);
      await writeDayOrder(db, moveItem(ids, ids.indexOf(dayId), body.dayIndex));
    }
    return loadPlan(db, planId, req.userId!);
  });
  res.json({ plan });
});

planDaysRouter.delete('/:id', async (req, res) => {
  const dayId = idParam(req);
  const plan = await withTransaction(async (db) => {
    const { planId } = await lockDay(db, dayId, req.userId!);
    await db.query('DELETE FROM plan_days WHERE id = $1', [dayId]);
    await writeDayOrder(db, await dayIds(db, planId));
    return loadPlan(db, planId, req.userId!);
  });
  res.json({ plan });
});

/**
 * Adds an exercise at the end of the day. Sets, reps (or hold time) and rest are pre-filled from
 * the plan's goal (goal_templates); anything sent in the body overrides them.
 */
planDaysRouter.post('/:id/exercises', async (req, res) => {
  const dayId = idParam(req);
  const body = AddExercise.parse(req.body);
  const lib = await getLibrary();
  const ex = findExercise(lib, body.exerciseId);
  const result = await withTransaction(async (db) => {
    const { planId, goal } = await lockDay(db, dayId, req.userId!);
    const ids = await exerciseIds(db, dayId);
    if (ids.length >= MAX_EXERCISES_PER_DAY)
      throw new HttpError(409, `A day can have up to ${MAX_EXERCISES_PER_DAY} exercises`);

    const templates = await goalTemplates(db, goal);
    const { exerciseId: _id, ...overrides } = body;
    const p = applyOverrides(
      { ...prescribe(ex.category, templates.goal, templates.general), notes: null },
      overrides,
    );

    const { rows } = await db.query<{ id: string }>(
      `INSERT INTO plan_exercises (plan_day_id, exercise_id, position, sets, reps_min, reps_max,
                                   duration_seconds_min, duration_seconds_max, rest_seconds, notes)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id`,
      [
        dayId,
        ex.id,
        ids.length,
        p.sets,
        p.repsMin,
        p.repsMax,
        p.durationSecondsMin,
        p.durationSecondsMax,
        p.restSeconds,
        p.notes,
      ],
    );
    return { planExerciseId: rows[0].id, plan: await loadPlan(db, planId, req.userId!) };
  });
  res.status(201).json(result);
});

// ------------------------------------------------------------------------- /api/plan-exercises

export const planExercisesRouter = Router();
planExercisesRouter.use(requireAuth);

/**
 * Edit numbers or notes, move it (`position`, 0 = first in the day), or swap the exercise
 * (`exerciseId`). A swap to a different kind of exercise (e.g. a squat for a stretch) re-fills
 * the numbers from the goal, unless the body sends its own.
 */
planExercisesRouter.patch('/:id', async (req, res) => {
  const id = idParam(req);
  const body = UpdateExercise.parse(req.body);
  const lib = await getLibrary();
  const plan = await withTransaction(async (db) => {
    const current = await lockPlanExercise(db, id, req.userId!);
    const { exerciseId, position, ...overrides } = body;

    let p: Stored = {
      sets: current.sets,
      repsMin: current.repsMin,
      repsMax: current.repsMax,
      durationSecondsMin: current.durationSecondsMin,
      durationSecondsMax: current.durationSecondsMax,
      restSeconds: current.restSeconds,
      notes: current.notes,
    };
    if (exerciseId !== undefined && exerciseId !== current.exerciseId) {
      const next = findExercise(lib, exerciseId);
      const before = lib.byId.get(current.exerciseId)!;
      if (next.category !== before.category) {
        const templates = await goalTemplates(db, current.goal);
        p = { ...prescribe(next.category, templates.goal, templates.general), notes: p.notes };
      }
    }
    p = applyOverrides(p, overrides);

    await db.query(
      `UPDATE plan_exercises SET exercise_id = $2, sets = $3, reps_min = $4, reps_max = $5,
              duration_seconds_min = $6, duration_seconds_max = $7, rest_seconds = $8, notes = $9
       WHERE id = $1`,
      [
        id,
        exerciseId ?? current.exerciseId,
        p.sets,
        p.repsMin,
        p.repsMax,
        p.durationSecondsMin,
        p.durationSecondsMax,
        p.restSeconds,
        p.notes,
      ],
    );
    if (position !== undefined) {
      const ids = await exerciseIds(db, current.dayId);
      await writeExerciseOrder(db, moveItem(ids, ids.indexOf(id), position));
    }
    return loadPlan(db, current.planId, req.userId!);
  });
  res.json({ plan });
});

planExercisesRouter.delete('/:id', async (req, res) => {
  const id = idParam(req);
  const plan = await withTransaction(async (db) => {
    const { planId, dayId } = await lockPlanExercise(db, id, req.userId!);
    await db.query('DELETE FROM plan_exercises WHERE id = $1', [id]);
    await writeExerciseOrder(db, await exerciseIds(db, dayId));
    return loadPlan(db, planId, req.userId!);
  });
  res.json({ plan });
});
