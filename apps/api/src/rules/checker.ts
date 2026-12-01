/**
 * The plan checker: one pure function per rule, in the roadmap's priority order. Each returns
 * findings; `checkPlan` runs them all. No database code, so each rule is unit-tested on its own.
 *
 * Severity: `doctor` means check with a doctor first (activating then needs the user to accept a
 * risk notice), `warning` is worth fixing, `info` is a nudge. Nothing blocks activation outright.
 */
import type { Contraindication } from './library.js';

export type Severity = 'doctor' | 'warning' | 'info';
export type Rule =
  | 'session_time'
  | 'consecutive_days'
  | 'muscle_not_trained'
  | 'limitation'
  | 'clearance'
  | 'readiness'
  | 'rep_range'
  | 'pain'
  | 'empty_day';

export type Finding = {
  rule: Rule;
  severity: Severity;
  message: string;
  dayId?: string;
  planExerciseId?: string;
};

export type CheckExercise = {
  id: string;
  /** The library exercise (pain reports are per exercise, not per plan slot). */
  exerciseId: number;
  name: string;
  category: string;
  primaryMuscle: string;
  secondaryMuscles: string[];
  sets: number;
  repsMin: number | null;
  repsMax: number | null;
  durationSecondsMax: number | null;
  restSeconds: number;
  /** This user's warnings for the exercise, with the limitation's display name. */
  warnings: (Contraindication & { limitationName: string })[];
};
export type CheckDay = { id: string; name: string; exercises: CheckExercise[] };

export type CheckInput = {
  days: CheckDay[];
  sessionMinutes: number;
  /** The goal's rep range; null for goals without reps (mobility). */
  goalReps: { min: number; max: number } | null;
  goalLabel: string;
  /** Names of the user's limitations still waiting for a doctor's OK. */
  clearancePending: string[];
  /** Answered yes to a readiness (PAR-Q style) question. */
  readinessFlagged: boolean;
  /** "This hurt" reports in the last PAIN_WINDOW_DAYS days, by library exercise id. */
  painReports: ReadonlyMap<number, number>;
};

/** Spec: each set takes about 40 seconds of work, plus its rest. */
export const SECONDS_PER_SET = 40;

/**
 * Estimated minutes for one day: sets × (40 s + rest). Timed sets (holds, cardio) count their
 * longest time instead of 40 s, so 15 minutes on a bike isn't estimated as 40 seconds.
 */
export function dayMinutes(day: CheckDay) {
  const seconds = day.exercises.reduce((sum, e) => {
    const work =
      e.repsMin === null && e.durationSecondsMax !== null ? e.durationSecondsMax : SECONDS_PER_SET;
    return sum + e.sets * (work + e.restSeconds);
  }, 0);
  return Math.round(seconds / 60);
}

/** Rule 1: a day that takes longer than the session length from the questionnaire. */
export function checkSessionTime(input: CheckInput): Finding[] {
  return input.days.flatMap((day) => {
    const minutes = dayMinutes(day);
    if (minutes <= input.sessionMinutes) return [];
    return [
      {
        rule: 'session_time' as const,
        severity: 'warning' as const,
        dayId: day.id,
        message: `${day.name} takes about ${minutes} minutes, longer than your ${input.sessionMinutes}-minute sessions. Remove an exercise, or cut sets or rest.`,
      },
    ];
  });
}

/**
 * Which day of the week (0–6) each plan day falls on, assuming the days are spread as evenly as
 * possible and the plan repeats every week: 3 days → Mon, Wed, Sat; 7 days → every day.
 */
export function weekdays(dayCount: number) {
  return Array.from({ length: dayCount }, (_, i) => Math.round((i * 7) / dayCount));
}

/** A muscle is "trained hard" on a day when it's the main muscle of a strength exercise. */
const hardMuscles = (day: CheckDay) =>
  new Set(day.exercises.filter((e) => e.category === 'strength').map((e) => e.primaryMuscle));

/**
 * Rule 2: the same muscle trained hard on more than 2 days in a row (calendar days, using
 * `weekdays`, including Sunday → Monday when the week repeats). Muscles need time to recover.
 */
export function checkConsecutiveDays(input: CheckInput): Finding[] {
  const n = input.days.length;
  if (n < 3) return [];
  const byWeekday = new Map<number, Set<string>>();
  weekdays(n).forEach((w, i) => byWeekday.set(w, hardMuscles(input.days[i])));

  const trains = (weekday: number, muscle: string) =>
    byWeekday.get(((weekday % 7) + 7) % 7)?.has(muscle) ?? false;
  const muscles = new Set([...byWeekday.values()].flatMap((s) => [...s]));

  const findings: Finding[] = [];
  for (const muscle of muscles) {
    let longest = 0;
    if ([0, 1, 2, 3, 4, 5, 6].every((w) => trains(w, muscle))) longest = 7;
    else
      for (let start = 0; start < 7; start++) {
        if (!trains(start, muscle) || trains(start - 1, muscle)) continue; // not a streak start
        let run = 0;
        while (trains(start + run, muscle)) run++;
        longest = Math.max(longest, run);
      }
    if (longest > 2)
      findings.push({
        rule: 'consecutive_days',
        severity: 'warning',
        message:
          longest === 7
            ? `You train your ${muscle} hard every day. Muscles need rest days to recover and grow.`
            : `You train your ${muscle} hard ${longest} days in a row (with your ${n} days spread across the week). Give them a day off in between.`,
      });
  }
  return findings;
}

/** Big muscle groups a balanced plan should train at least once a week. */
export const MAJOR_GROUPS: { name: string; muscles: string[] }[] = [
  { name: 'chest', muscles: ['chest'] },
  { name: 'back', muscles: ['lats', 'middle back'] },
  { name: 'shoulders', muscles: ['shoulders'] },
  { name: 'legs', muscles: ['quadriceps', 'hamstrings', 'glutes'] },
  { name: 'core', muscles: ['abdominals'] },
];

/**
 * Rule 3: a major muscle group no strength exercise works (as main or supporting muscle).
 * Skipped for an empty plan (nothing to check yet) and for mobility plans.
 */
export function checkMusclesTrained(input: CheckInput, goal: string): Finding[] {
  const strength = input.days.flatMap((d) => d.exercises).filter((e) => e.category === 'strength');
  if (strength.length === 0 || goal === 'mobility') return [];
  const worked = new Set(strength.flatMap((e) => [e.primaryMuscle, ...e.secondaryMuscles]));
  const missing = MAJOR_GROUPS.filter((g) => !g.muscles.some((m) => worked.has(m)));
  if (!missing.length) return [];
  const names = missing.map((g) => g.name);
  const list =
    names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
  return [
    {
      rule: 'muscle_not_trained',
      severity: 'info',
      message: `Nothing in this plan works your ${list}. A balanced week trains every major muscle group.`,
    },
  ];
}

/** Rule 4: an exercise with a caution (or avoid) for one of the user's limitations. */
export function checkLimitations(input: CheckInput): Finding[] {
  return input.days.flatMap((day) =>
    day.exercises.flatMap((e) =>
      e.warnings.map((w) => ({
        rule: 'limitation' as const,
        severity: 'warning' as const,
        dayId: day.id,
        planExerciseId: e.id,
        message:
          w.level === 'avoid'
            ? `${e.name} (${day.name}) is usually avoided with ${w.limitationName.toLowerCase()}: ${w.note} Try a swap.`
            : `${e.name} (${day.name}), ${w.limitationName.toLowerCase()}: ${w.note}`,
      })),
    ),
  );
}

/**
 * Rule 5: a limitation that needs a doctor's OK that hasn't been confirmed, or a "yes" on the
 * readiness questions. Neither blocks the plan: activating it asks the user to accept a risk
 * notice first (see needsRiskAcknowledgement).
 */
export function checkClearance(input: CheckInput): Finding[] {
  const findings: Finding[] = [];
  if (input.clearancePending.length)
    findings.push({
      rule: 'clearance',
      severity: 'doctor',
      message: `Please check with a doctor before starting (${input.clearancePending.join(', ')}). Once they say it is OK, confirm it in your profile.`,
    });
  if (input.readinessFlagged)
    findings.push({
      rule: 'readiness',
      severity: 'doctor',
      message:
        'You answered yes to at least one readiness question. Please check with a doctor before you start training.',
    });
  return findings;
}

/**
 * Rule 6: reps far from the goal's range: the top of the set's range under half the goal's
 * minimum, or its bottom more than 50% above the goal's maximum. Strength exercises only.
 */
export function checkRepRanges(input: CheckInput): Finding[] {
  const goal = input.goalReps;
  if (!goal) return [];
  return input.days.flatMap((day) =>
    day.exercises.flatMap((e) => {
      if (e.category !== 'strength' || e.repsMin === null || e.repsMax === null) return [];
      const tooFew = e.repsMax < goal.min / 2;
      const tooMany = e.repsMin > goal.max * 1.5;
      if (!tooFew && !tooMany) return [];
      return [
        {
          rule: 'rep_range' as const,
          severity: 'info' as const,
          dayId: day.id,
          planExerciseId: e.id,
          message: `${e.name} (${day.name}): ${e.repsMin}–${e.repsMax} reps is far from the ${goal.min}–${goal.max} usually used to ${input.goalLabel.toLowerCase()}.`,
        },
      ];
    }),
  );
}

/**
 * Rule 8: a day with no exercises can't be started in workout mode. Skipped for a plan with no
 * exercises at all (nothing has been built yet).
 */
export function checkEmptyDays(input: CheckInput): Finding[] {
  if (!input.days.some((d) => d.exercises.length)) return [];
  return input.days
    .filter((d) => d.exercises.length === 0)
    .map((d) => ({
      rule: 'empty_day' as const,
      severity: 'warning' as const,
      dayId: d.id,
      message: `${d.name} has no exercises yet, so you can't start it as a workout. Add some or delete the day.`,
    }));
}

/** Rule 7 looks back this many days. */
export const PAIN_WINDOW_DAYS = 14;
/** Reports of pain on one exercise in that window before suggesting a swap. */
export const PAIN_REPORTS_FOR_SWAP = 2;

/**
 * Rule 7: the user pressed "this hurt" on an exercise at least twice in the last two weeks.
 * One finding per plan slot, with a swap suggested.
 */
export function checkPainReports(input: CheckInput): Finding[] {
  return input.days.flatMap((day) =>
    day.exercises.flatMap((e) => {
      const reports = input.painReports.get(e.exerciseId) ?? 0;
      if (reports < PAIN_REPORTS_FOR_SWAP) return [];
      return [
        {
          rule: 'pain' as const,
          severity: 'warning' as const,
          dayId: day.id,
          planExerciseId: e.id,
          message: `${e.name} (${day.name}) hurt ${reports} times in the last ${PAIN_WINDOW_DAYS} days. Try a swap, and stop any exercise that causes pain.`,
        },
      ];
    }),
  );
}

const ORDER: Severity[] = ['doctor', 'warning', 'info'];

/** All rules, most serious first (rule order is kept within a severity). */
export function checkPlan(input: CheckInput, goal: string) {
  const findings = [
    ...checkSessionTime(input),
    ...checkConsecutiveDays(input),
    ...checkMusclesTrained(input, goal),
    ...checkLimitations(input),
    ...checkClearance(input),
    ...checkRepRanges(input),
    ...checkPainReports(input),
    ...checkEmptyDays(input),
  ].sort((a, b) => ORDER.indexOf(a.severity) - ORDER.indexOf(b.severity));
  return {
    findings,
    days: input.days.map((d) => ({ dayId: d.id, minutes: dayMinutes(d) })),
    /** Activating needs the user to accept a risk notice that urges them to see a doctor. */
    needsRiskAcknowledgement: findings.some((f) => f.severity === 'doctor'),
  };
}
