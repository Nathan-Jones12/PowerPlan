/**
 * Progress for the dashboard. Only finished workouts count.
 *
 *   GET /api/progress/summary?tz=Area/City        streak, workouts this week, weekly sets
 *   GET /api/progress/exercises/:id?tz=Area/City  estimated 1RM per workout for one exercise
 *
 * `tz` is the browser's time zone, so "this week" and dates match the user's calendar.
 * Weeks start on Monday. Weights are kg; the web app converts to the user's units.
 */
import { Router } from 'express';
import { z } from 'zod';
import { query } from '../db.js';
import { HttpError } from '../lib/errors.js';
import { requireAuth } from '../lib/auth.js';
import { getLibrary } from '../lib/library.js';
import {
  EPLEY_MAX_REPS,
  exerciseHistory,
  isValidTimeZone,
  localDate,
  weekStart,
  weekStreak,
  weeklyVolume,
  type LoggedSet,
} from '../rules/progress.js';

const WEEKS = 8;

const TzQuery = z.object({
  tz: z
    .string()
    .max(64)
    .optional()
    .refine((tz) => !tz || isValidTimeZone(tz), 'Unknown time zone')
    .transform((tz) => tz || 'UTC'),
});

type SetRow = Omit<LoggedSet, 'primaryMuscle'>;

/** The user's sets from finished workouts, optionally for one exercise or since a date. */
async function loadSets(userId: string, opts: { exerciseId?: number; sinceDays?: number }) {
  const { rows } = await query<SetRow>(
    `SELECT s.id AS "sessionId", s.started_at AS "startedAt", l.exercise_id AS "exerciseId",
            l.reps, l.weight_kg AS "weightKg", l.duration_seconds AS "durationSeconds",
            l.pain_flag AS "painFlag"
     FROM set_logs l JOIN workout_sessions s ON s.id = l.session_id
     WHERE s.user_id = $1 AND s.ended_at IS NOT NULL
       AND ($2::int IS NULL OR l.exercise_id = $2)
       AND ($3::int IS NULL OR s.started_at > now() - make_interval(days => $3))
     ORDER BY s.started_at, l.set_number`,
    [userId, opts.exerciseId ?? null, opts.sinceDays ?? null],
  );
  const lib = await getLibrary();
  return rows.map((r) => ({
    ...r,
    primaryMuscle: lib.byId.get(r.exerciseId)?.primaryMuscle ?? 'other',
  }));
}

export const progressRouter = Router();
progressRouter.use(requireAuth);

progressRouter.get('/summary', async (req, res) => {
  const { tz } = TzQuery.parse(req.query);
  const userId = req.userId!;
  const today = localDate(new Date(), tz);

  const { rows: sessions } = await query<{ startedAt: Date }>(
    `SELECT started_at AS "startedAt" FROM workout_sessions
     WHERE user_id = $1 AND ended_at IS NOT NULL ORDER BY started_at`,
    [userId],
  );
  const dates = sessions.map((s) => localDate(s.startedAt, tz));
  const thisWeek = weekStart(today);

  // A day more than 8 weeks, so the oldest week is complete in any time zone.
  const sets = await loadSets(userId, { sinceDays: WEEKS * 7 + 1 });

  // Exercises with at least one set the 1RM chart can use, most-trained first.
  const { rows: exercises } = await query<{ id: number; workouts: number }>(
    `SELECT l.exercise_id AS id, count(DISTINCT s.id)::int AS workouts
     FROM set_logs l JOIN workout_sessions s ON s.id = l.session_id
     WHERE s.user_id = $1 AND s.ended_at IS NOT NULL AND NOT l.pain_flag
       AND l.weight_kg > 0 AND l.reps BETWEEN 1 AND $2
     GROUP BY l.exercise_id ORDER BY workouts DESC, l.exercise_id LIMIT 20`,
    [userId, EPLEY_MAX_REPS],
  );
  const lib = await getLibrary();

  // Everything lifted in finished workouts: reps × weight, skipping sets flagged as painful.
  const { rows: volume } = await query<{ kg: number }>(
    `SELECT COALESCE(sum(l.reps * l.weight_kg), 0)::numeric AS kg
     FROM set_logs l JOIN workout_sessions s ON s.id = l.session_id
     WHERE s.user_id = $1 AND s.ended_at IS NOT NULL AND NOT l.pain_flag
       AND l.reps > 0 AND l.weight_kg > 0`,
    [userId],
  );

  res.json({
    timeZone: tz,
    streakWeeks: weekStreak(dates, today),
    workoutsThisWeek: dates.filter((d) => weekStart(d) === thisWeek).length,
    totalWorkouts: dates.length,
    totalLiftedKg: Math.round(volume[0]?.kg ?? 0),
    lastWorkout: dates.at(-1) ?? null,
    weeklyVolume: weeklyVolume(sets, tz, today, WEEKS),
    strengthExercises: exercises
      .filter((e) => lib.byId.has(e.id))
      .map((e) => {
        const ex = lib.byId.get(e.id)!;
        return { id: e.id, slug: ex.slug, name: ex.name, workouts: e.workouts };
      }),
  });
});

progressRouter.get('/exercises/:id', async (req, res) => {
  const { tz } = TzQuery.parse(req.query);
  const id = Number(req.params.id);
  const lib = await getLibrary();
  const ex = Number.isInteger(id) ? lib.byId.get(id) : undefined;
  if (!ex) throw new HttpError(404, 'Exercise not found');
  const sets = await loadSets(req.userId!, { exerciseId: ex.id });
  res.json({
    exercise: { id: ex.id, slug: ex.slug, name: ex.name },
    points: exerciseHistory(sets, tz),
  });
});
