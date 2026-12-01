/**
 * Pure plan rules: split templates and the set/rep/rest defaults for a new plan exercise.
 * Numbers come from goal_templates (coach review pending, see 002_reference_data.sql).
 */
export const PLAN_TEMPLATES = {
  blank: [],
  full_body: ['Full body A', 'Full body B', 'Full body C'],
  upper_lower: ['Upper A', 'Lower A', 'Upper B', 'Lower B'],
  ppl: ['Push', 'Pull', 'Legs'],
} as const satisfies Record<string, readonly string[]>;
export type PlanTemplate = keyof typeof PLAN_TEMPLATES;
export const TEMPLATE_KEYS = Object.keys(PLAN_TEMPLATES) as [PlanTemplate, ...PlanTemplate[]];

export type GoalTemplate = {
  setsMin: number | null;
  repsMin: number | null;
  repsMax: number | null;
  holdMin: number | null;
  holdMax: number | null;
  restSeconds: number | null;
};

export type Prescription = {
  sets: number;
  repsMin: number | null;
  repsMax: number | null;
  durationSecondsMin: number | null;
  durationSecondsMax: number | null;
  restSeconds: number;
};

/** Used for a timed hold when the plan's goal has no hold times (e.g. a stretch in a muscle plan). */
const DEFAULT_HOLD = { min: 30, max: 60 };
/** Steady cardio is prescribed as one block of time, not sets of reps. */
const CARDIO = { sets: 1, minSeconds: 10 * 60, maxSeconds: 20 * 60, rest: 0 };

/**
 * Starting values for an exercise added to a plan. Stretches and mobility drills (and anything in
 * a mobility plan) get hold times; cardio gets a block of minutes; everything else gets the goal's
 * sets, reps and rest. `fallback` is the "general" template, used when the goal has no reps.
 */
export function prescribe(
  category: string,
  goal: GoalTemplate,
  fallback: GoalTemplate,
): Prescription {
  if (category === 'cardio')
    return {
      sets: CARDIO.sets,
      repsMin: null,
      repsMax: null,
      durationSecondsMin: CARDIO.minSeconds,
      durationSecondsMax: CARDIO.maxSeconds,
      restSeconds: CARDIO.rest,
    };

  if (category === 'stretch' || category === 'mobility')
    return {
      sets: goal.setsMin ?? 2,
      repsMin: null,
      repsMax: null,
      durationSecondsMin: goal.holdMin ?? DEFAULT_HOLD.min,
      durationSecondsMax: goal.holdMax ?? DEFAULT_HOLD.max,
      restSeconds: goal.holdMin !== null ? (goal.restSeconds ?? 15) : 15,
    };

  // A goal without reps (mobility) borrows reps and rest from "general" for strength moves.
  const reps = goal.repsMin !== null ? goal : fallback;
  return {
    sets: goal.setsMin ?? fallback.setsMin ?? 3,
    repsMin: reps.repsMin,
    repsMax: reps.repsMax,
    durationSecondsMin: null,
    durationSecondsMax: null,
    restSeconds: reps.restSeconds ?? 60,
  };
}

/** Moves the item at `from` to `to` (both 0-based, clamped) and returns the new order. */
export function moveItem<T>(items: readonly T[], from: number, to: number): T[] {
  const out = [...items];
  const [item] = out.splice(from, 1);
  out.splice(Math.max(0, Math.min(to, out.length)), 0, item);
  return out;
}
