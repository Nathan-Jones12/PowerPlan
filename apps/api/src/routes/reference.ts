import { Router } from 'express';
import { query } from '../db.js';
import { requireAuth } from '../lib/auth.js';

/** Display names for the goal enum, in the order the questionnaire shows them. */
export const GOAL_LABELS = {
  build_muscle: 'Build muscle',
  strength: 'Get stronger',
  lose_fat: 'Lose fat / get leaner',
  endurance: 'Improve endurance',
  general: 'General fitness',
  mobility: 'Mobility and flexibility',
} as const;
export type Goal = keyof typeof GOAL_LABELS;
export const GOALS = Object.keys(GOAL_LABELS) as [Goal, ...Goal[]];

const range = (min: number | null, max: number | null) =>
  min === null || max === null ? null : { min, max };

type GoalRow = {
  goal: Goal;
  setsMin: number | null;
  setsMax: number | null;
  repsMin: number | null;
  repsMax: number | null;
  holdMin: number | null;
  holdMax: number | null;
  restSeconds: number | null;
  cardioMinutesWeek: number | null;
};

export const referenceRouter = Router();

/** Goals with their suggested set / rep (or hold) / rest ranges. */
referenceRouter.get('/goals', requireAuth, async (_req, res) => {
  const { rows } = await query<GoalRow>(
    `SELECT goal, sets_min AS "setsMin", sets_max AS "setsMax", reps_min AS "repsMin",
            reps_max AS "repsMax", hold_seconds_min AS "holdMin", hold_seconds_max AS "holdMax",
            rest_seconds AS "restSeconds", cardio_minutes_week AS "cardioMinutesWeek"
     FROM goal_templates`,
  );
  const byGoal = new Map(rows.map((r) => [r.goal, r]));
  res.json({
    goals: GOALS.filter((g) => byGoal.has(g)).map((g) => {
      const r = byGoal.get(g)!;
      return {
        key: g,
        label: GOAL_LABELS[g],
        sets: range(r.setsMin, r.setsMax),
        reps: range(r.repsMin, r.repsMax),
        holdSeconds: range(r.holdMin, r.holdMax),
        restSeconds: r.restSeconds,
        cardioMinutesWeek: r.cardioMinutesWeek,
      };
    }),
  });
});

/** Equipment the user can pick (internal catch-alls such as "specialty" are hidden). */
referenceRouter.get('/equipment', requireAuth, async (_req, res) => {
  const { rows } = await query('SELECT id, name FROM equipment WHERE selectable ORDER BY id');
  res.json({ equipment: rows });
});

/** Limitations, flagging the ones that need a doctor's clearance before a plan is activated. */
referenceRouter.get('/limitations', requireAuth, async (_req, res) => {
  const { rows } = await query(
    `SELECT id, key, name, description, requires_clearance AS "requiresClearance"
     FROM limitations ORDER BY id`,
  );
  res.json({ limitations: rows });
});
