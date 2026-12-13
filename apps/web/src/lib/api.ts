/**
 * Client for the PowerPlan API. Requests go to this site's own /api path (forwarded to the
 * Express server by next.config.ts), so the HTTP-only session cookie is sent automatically.
 * `{ error }` responses become an ApiError with the server's message.
 */
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');

  let res: Response;
  try {
    res = await fetch(path, { ...init, headers, credentials: 'same-origin' });
  } catch {
    throw new ApiError(0, 'Cannot reach PowerPlan. Check your connection and try again.');
  }

  const body = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) {
    const fallback =
      res.status >= 500
        ? 'PowerPlan is having trouble right now. Please try again.'
        : `Request failed (${res.status})`;
    throw new ApiError(res.status, body?.error ?? fallback);
  }
  return body as T;
}

export const post = <T>(path: string, data?: unknown) =>
  api<T>(path, { method: 'POST', body: data === undefined ? undefined : JSON.stringify(data) });

export const put = <T>(path: string, data: unknown) =>
  api<T>(path, { method: 'PUT', body: JSON.stringify(data) });

export type Health = { status: 'ok' | 'degraded'; db: 'up' | 'down' };
export type User = { id: string; email: string; displayName: string | null; createdAt: string };

export type GoalKey =
  'build_muscle' | 'strength' | 'lose_fat' | 'endurance' | 'general' | 'mobility';
export type Experience = 'beginner' | 'intermediate' | 'advanced';
export type Location = 'home' | 'gym' | 'outdoors' | 'travel';
export type Units = 'lb' | 'kg';
type Range = { min: number; max: number } | null;

export type Goal = {
  key: GoalKey;
  label: string;
  sets: Range;
  reps: Range;
  holdSeconds: Range;
  restSeconds: number | null;
  cardioMinutesWeek: number | null;
};
export type Equipment = { id: number; name: string };
export type Limitation = {
  id: number;
  key: string;
  name: string;
  description: string | null;
  requiresClearance: boolean;
};
export type UserLimitation = {
  id: number;
  key: string;
  name: string;
  severity: 1 | 2 | 3 | null;
  requiresClearance: boolean;
  clearanceConfirmedAt: string | null;
};
export type Profile = {
  goal: GoalKey;
  experience: Experience;
  location: Location;
  daysPerWeek: number;
  sessionMinutes: number;
  units: Units;
  /** Optional; with the latest weigh-in it gives BMI. */
  heightCm: number | null;
  latestWeight: WeightEntry | null;
  readinessFlagged: boolean;
  readinessAnsweredAt: string | null;
  equipmentIds: number[];
  limitations: UserLimitation[];
  /** Names of limitations still waiting for a doctor's clearance. */
  clearancePending: string[];
};
export type Me = { user: User; profile: Profile | null };

/** One weigh-in. `date` is the user's local calendar date; weight is always kg. */
export type WeightEntry = { id: string; date: string; weightKg: number };

export type Warning = {
  limitation: string;
  limitationName: string;
  level: 'avoid' | 'caution';
  note: string;
};
export type ExerciseCard = {
  id: number;
  slug: string;
  name: string;
  category: string;
  mechanic: string | null;
  movementPattern: string | null;
  primaryMuscle: string;
  secondaryMuscles: string[];
  difficulty: 1 | 2 | 3;
  imageUrl: string | null;
  equipment: string[];
  /** false = not yet checked against limitations. */
  checked: boolean;
  warnings: Warning[];
};
export type HiddenCounts = {
  equipment: number;
  avoid: number;
  difficulty: number;
  unchecked: number;
};
export type ExerciseList = {
  exercises: ExerciseCard[];
  total: number;
  page: number;
  pageSize: number;
  hidden: HiddenCounts | null;
};
export type ExerciseDetail = ExerciseCard & {
  imageUrls: string[];
  instructions: string[];
  source: string | null;
  license: string | null;
};
export type Fit = { visible: true } | { visible: false; reason: keyof HiddenCounts };
export type SwapReason = 'easier' | 'joint_friendly' | 'no_equipment' | 'seated';
export type Alternative = ExerciseCard & {
  score: number;
  tags: { reason: SwapReason; limitation: string | null; limitationName: string | null }[];
};

export const patch = <T>(path: string, data: unknown) =>
  api<T>(path, { method: 'PATCH', body: JSON.stringify(data) });

export const del = <T>(path: string) => api<T>(path, { method: 'DELETE' });

export type PlanTemplate = 'blank' | 'full_body' | 'upper_lower' | 'ppl';
export type PlanSummary = {
  id: string;
  name: string;
  goal: GoalKey;
  goalLabel: string;
  isActive: boolean;
  createdAt: string;
  dayCount: number;
  exerciseCount: number;
};
export type Prescription = {
  sets: number;
  repsMin: number | null;
  repsMax: number | null;
  durationSecondsMin: number | null;
  durationSecondsMax: number | null;
  restSeconds: number;
  notes: string | null;
};
export type PlanExercise = Prescription & {
  id: string;
  position: number;
  exercise: ExerciseCard;
  /** Whether "For me" would show it; null before the questionnaire. */
  fit: Fit | null;
};
export type PlanDay = { id: string; dayIndex: number; name: string; exercises: PlanExercise[] };
export type Plan = {
  id: string;
  name: string;
  goal: GoalKey;
  goalLabel: string;
  isActive: boolean;
  createdAt: string;
  days: PlanDay[];
};

export type CheckSeverity = 'doctor' | 'warning' | 'info';
export type CheckFinding = {
  rule:
    | 'session_time'
    | 'consecutive_days'
    | 'muscle_not_trained'
    | 'limitation'
    | 'clearance'
    | 'readiness'
    | 'rep_range'
    | 'pain'
    | 'empty_day';
  severity: CheckSeverity;
  message: string;
  dayId?: string;
  planExerciseId?: string;
};
export type PlanCheck = {
  findings: CheckFinding[];
  days: { dayId: string; minutes: number }[];
  /** Activating first shows the health notice (doctor's OK pending or a readiness "yes"). */
  needsRiskAcknowledgement: boolean;
};

export type WorkoutSession = {
  id: string;
  planDayId: string | null;
  startedAt: string;
  endedAt: string | null;
  effortRating: number | null;
  notes: string | null;
};
export type SetLog = {
  id: string;
  exerciseId: number;
  setNumber: number;
  reps: number | null;
  /** Always kg on the wire; shown in the user's units. */
  weightKg: number | null;
  durationSeconds: number | null;
  painFlag: boolean;
};
export type SessionDetail = {
  session: WorkoutSession;
  sets: SetLog[];
  day: (PlanDay & { planId: string; planName: string }) | null;
};
export type SessionSummary = {
  id: string;
  planDayId: string | null;
  dayName: string | null;
  planName: string | null;
  startedAt: string;
  endedAt: string | null;
  effortRating: number | null;
  setCount: number;
  painCount: number;
};

export type WeekVolume = { weekStart: string; total: number; muscles: Record<string, number> };
export type ProgressSummary = {
  timeZone: string;
  streakWeeks: number;
  workoutsThisWeek: number;
  totalWorkouts: number;
  /** Reps × weight across all finished workouts, in kg. */
  totalLiftedKg: number;
  lastWorkout: string | null;
  weeklyVolume: WeekVolume[];
  strengthExercises: { id: number; slug: string; name: string; workouts: number }[];
};
export type ExerciseProgressPoint = {
  sessionId: string;
  date: string;
  startedAt: string;
  bestE1rmKg: number | null;
  topWeightKg: number | null;
  totalReps: number;
  sets: number;
};
export type ExerciseProgress = {
  exercise: { id: number; slug: string; name: string };
  points: ExerciseProgressPoint[];
};
