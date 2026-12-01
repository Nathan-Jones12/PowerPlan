/**
 * Progress maths, kept free of database code so each piece is unit-tested.
 * Only finished workouts count; sets reported as painful don't count as work.
 */

/** Epley is only reasonable for low-to-moderate reps; above this we don't estimate. */
export const EPLEY_MAX_REPS = 12;

/** Estimated one-rep max (Epley): weight × (1 + reps / 30). Null when it can't be estimated. */
export function epley1RM(weightKg: number | null, reps: number | null) {
  if (!weightKg || weightKg <= 0 || !reps || reps < 1 || reps > EPLEY_MAX_REPS) return null;
  if (reps === 1) return weightKg;
  return Math.round(weightKg * (1 + reps / 30) * 10) / 10;
}

export type LoggedSet = {
  sessionId: string;
  /** When the workout started. */
  startedAt: Date;
  exerciseId: number;
  primaryMuscle: string;
  reps: number | null;
  weightKg: number | null;
  durationSeconds: number | null;
  painFlag: boolean;
};

/** A set that counts as work: not a pain report, with reps or a time. */
export const isWorkSet = (s: LoggedSet) =>
  !s.painFlag && ((s.reps ?? 0) > 0 || (s.durationSeconds ?? 0) > 0);

/** The calendar date (YYYY-MM-DD) of an instant in the user's time zone. */
export function localDate(at: Date, timeZone: string) {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(at);
}

/** The Monday (YYYY-MM-DD) of the week a local date falls in. */
export function weekStart(date: string) {
  const d = new Date(`${date}T00:00:00Z`);
  const daysSinceMonday = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - daysSinceMonday);
  return d.toISOString().slice(0, 10);
}

/** `date` moved by `weeks` weeks (negative = earlier). */
export function addWeeks(date: string, weeks: number) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + weeks * 7);
  return d.toISOString().slice(0, 10);
}

export function isValidTimeZone(tz: string) {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/**
 * Weekly streak: how many weeks in a row, up to this one, had at least one finished workout.
 * The current week doesn't break the streak until it's over (so Monday morning still shows it).
 */
export function weekStreak(workoutDates: string[], today: string) {
  const weeks = new Set(workoutDates.map(weekStart));
  let week = weekStart(today);
  if (!weeks.has(week)) week = addWeeks(week, -1);
  let streak = 0;
  while (weeks.has(week)) {
    streak++;
    week = addWeeks(week, -1);
  }
  return streak;
}

/**
 * Working sets per primary muscle for each of the last `weekCount` weeks (oldest first).
 * Sets are the usual measure of weekly training volume per muscle.
 */
export function weeklyVolume(sets: LoggedSet[], timeZone: string, today: string, weekCount = 8) {
  const thisWeek = weekStart(today);
  const weeks = Array.from({ length: weekCount }, (_, i) =>
    addWeeks(thisWeek, i - (weekCount - 1)),
  );
  const byWeek = new Map(weeks.map((w) => [w, new Map<string, number>()]));
  for (const s of sets) {
    if (!isWorkSet(s)) continue;
    const muscles = byWeek.get(weekStart(localDate(s.startedAt, timeZone)));
    if (muscles) muscles.set(s.primaryMuscle, (muscles.get(s.primaryMuscle) ?? 0) + 1);
  }
  return weeks.map((w) => {
    const muscles = Object.fromEntries(
      [...byWeek.get(w)!].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])),
    );
    const total = Object.values(muscles).reduce((a, b) => a + b, 0);
    return { weekStart: w, total, muscles };
  });
}

/** One point per workout for an exercise: best estimated 1RM, heaviest weight, total reps. */
export function exerciseHistory(sets: LoggedSet[], timeZone: string) {
  const bySession = new Map<string, LoggedSet[]>();
  for (const s of sets) {
    if (!isWorkSet(s)) continue;
    bySession.set(s.sessionId, [...(bySession.get(s.sessionId) ?? []), s]);
  }
  return [...bySession.values()]
    .map((list) => {
      const e1rms = list.map((s) => epley1RM(s.weightKg, s.reps)).filter((x) => x !== null);
      const weights = list.map((s) => s.weightKg ?? 0);
      return {
        sessionId: list[0].sessionId,
        date: localDate(list[0].startedAt, timeZone),
        startedAt: list[0].startedAt.toISOString(),
        bestE1rmKg: e1rms.length ? Math.max(...e1rms) : null,
        topWeightKg: Math.max(...weights) || null,
        totalReps: list.reduce((n, s) => n + (s.reps ?? 0), 0),
        sets: list.length,
      };
    })
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt));
}
