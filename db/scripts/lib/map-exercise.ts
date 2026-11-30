/**
 * Maps a Free Exercise DB record to a PowerPlan exercise row.
 * Pure functions only (no DB), so every rule here is unit-tested in db/test/map-exercise.test.ts.
 *
 * The movement pattern and equipment rules are heuristics. Hand-tagged exercises
 * (db/tags/*.csv) can override them, and should be checked by the reviewer.
 */

export type SourceExercise = {
  id: string;
  name: string;
  force: 'push' | 'pull' | 'static' | null;
  level: 'beginner' | 'intermediate' | 'expert';
  mechanic: 'compound' | 'isolation' | null;
  equipment: string | null;
  primaryMuscles: string[];
  secondaryMuscles: string[];
  instructions: string[];
  category: string;
  images: string[];
};

export type MovementPattern = 'squat' | 'hinge' | 'push' | 'pull' | 'lunge' | 'carry' | 'core';
export type Category = 'strength' | 'cardio' | 'mobility' | 'stretch';

export type ExerciseRow = {
  slug: string;
  name: string;
  primary_muscle: string;
  secondary_muscles: string[];
  category: Category;
  mechanic: 'compound' | 'isolation' | null;
  movement_pattern: MovementPattern | null;
  difficulty: 1 | 2 | 3;
  instructions: string[];
  media_url: string | null;
  image_urls: string[];
  source: string;
  license: string;
  equipment: string[]; // equipment.name values; empty never happens (bodyweight at minimum)
};

export const DATASET_COMMIT = 'f00c92c7dcf1216a928a52c3706c7ce8e2f71ed5';
export const SOURCE = `Free Exercise DB (github.com/yuhonas/free-exercise-db@${DATASET_COMMIT.slice(0, 7)})`;
export const LICENSE = 'Unlicense';
const IMAGE_BASE = `https://raw.githubusercontent.com/yuhonas/free-exercise-db/${DATASET_COMMIT}/exercises/`;

/** Strongman moves need gear nobody owns; Farmer's Walk is kept as our one loaded carry. */
export function shouldImport(src: SourceExercise): boolean {
  return src.category !== 'strongman' || src.name === "Farmer's Walk";
}

export function slugify(id: string): string {
  return id
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function mapCategory(src: SourceExercise): Category {
  if (src.category === 'stretching') return 'stretch';
  if (src.category === 'cardio') return 'cardio';
  // strength, powerlifting, olympic weightlifting, plyometrics, (farmer's walk)
  return 'strength';
}

export function mapDifficulty(src: SourceExercise): 1 | 2 | 3 {
  if (src.level === 'expert') return 3;
  // Olympic lifts are technical even when the dataset calls them beginner.
  if (src.level === 'intermediate' || src.category === 'olympic weightlifting') return 2;
  return 1;
}

const UPPER_PUSH = new Set(['chest', 'shoulders', 'triceps']);
const UPPER_PULL = new Set(['lats', 'middle back', 'biceps', 'traps', 'forearms']);

export function mapMovementPattern(src: SourceExercise): MovementPattern | null {
  if (src.category === 'stretching' || src.category === 'cardio') return null;
  const n = src.name.toLowerCase();
  const primary = src.primaryMuscles[0];

  if (/mountain climber/.test(n)) return 'core';
  if (src.category === 'plyometrics' && /jump|bound|hop|leap/.test(n)) return 'squat';
  if (/lunge|split squat|step-?up|step up/.test(n)) return 'lunge';
  if (/carry|farmer|suitcase/.test(n)) return 'carry';
  if (/squat|leg press|hack|pistol|wall sit/.test(n)) return 'squat';
  if (
    /deadlift|good morning|hip thrust|glute bridge|bridge|swing|romanian|\brdl\b|hyperextension|back extension|pull[- ]through|clean|snatch/.test(
      n,
    )
  )
    return 'hinge';
  if (primary === 'abdominals' || /plank|crunch|sit-?up|twist|rollout|ab roller/.test(n))
    return 'core';
  // Rear-delt work (face pulls, reverse flyes) is a pull even though the target is "shoulders".
  if (primary === 'shoulders' && src.force === 'pull') return 'pull';
  if (primary === 'chest') return 'push';
  if (UPPER_PUSH.has(primary) && src.force !== 'pull') return 'push';
  if (UPPER_PULL.has(primary) && src.force !== 'push') return 'pull';
  if (primary === 'quadriceps') return 'squat';
  if (primary === 'hamstrings' || primary === 'glutes' || primary === 'lower back') return 'hinge';
  return null; // calves, neck, adductors, abductors, odd cases
}

const BASE_EQUIPMENT: Record<string, string> = {
  'body only': 'bodyweight',
  dumbbell: 'dumbbells',
  kettlebells: 'kettlebell',
  barbell: 'barbell',
  'e-z curl bar': 'barbell',
  cable: 'cable station',
  machine: 'machines',
  bands: 'resistance bands',
  'medicine ball': 'medicine ball',
  'exercise ball': 'stability ball',
  'foam roll': 'foam roller',
};

/** Exact-name overrides for the dataset's catch-all "other" equipment. */
const OTHER_OVERRIDES: Record<string, string[]> = {
  "Farmer's Walk": ['dumbbells'],
  'Trap Bar Deadlift': ['barbell'],
  'Hyperextensions (Back Extensions)': ['machines'],
  'Donkey Calf Raises': ['machines'],
  'Weighted Bench Dip': ['bench'],
  'Parallel Bar Dip': ['dip bars'],
  'Dips - Chest Version': ['dip bars'],
  'Knee/Hip Raise On Parallel Bars': ['dip bars'],
  'Bench Sprint': ['bench'],
  'Band Assisted Pull-Up': ['pull-up bar', 'resistance bands'],
  'Weighted Sit-Ups - With Bands': ['resistance bands'],
  'Seated Band Hamstring Curl': ['resistance bands'],
  'Trail Running/Walking': ['bodyweight'],
  'Anterior Tibialis-SMR': ['foam roller'],
  'Foot-SMR': ['foam roller'],
  'Neck-SMR': ['foam roller'],
};

const PULL_UP_BAR = /pull-?ups?\b|chin-?ups?\b|\bchins?\b|muscle up|hanging|one handed hang/i;
const NEEDS_BENCH = /\bbench\b|incline|decline|preacher/i;
const SEATED = /\bseated\b/i;
const DIPS = /\bdips?\b/i;
const NEEDS_BENCH_BY_NAME = new Set([
  'Dumbbell Flyes',
  'Lying Triceps Press',
  'EZ-Bar Skullcrusher',
  'Barbell Hip Thrust',
  'Barbell Step Ups', // step onto a box or bench
  'Dumbbell Step Ups',
  'Step-up with Knee Raise',
]);
const PLATE = /\bplate\b|svend press/i;
const BODYWEIGHT_PLYO = /hop|leap|sprint drill|stride jump|push-off|hurdle/i;

export function mapEquipment(src: SourceExercise): string[] {
  const name = src.name;
  const set = new Set<string>();

  if (src.equipment === 'other') {
    const override = OTHER_OVERRIDES[name];
    if (override) override.forEach((e) => set.add(e));
    else if (PULL_UP_BAR.test(name) && !/ring|rope|suspend/i.test(name)) set.add('pull-up bar');
    else if (PLATE.test(name))
      set.add('barbell'); // weight plates come with a barbell set
    else if (src.category === 'stretching') set.add('bodyweight');
    else if (src.category === 'plyometrics' && BODYWEIGHT_PLYO.test(name)) set.add('bodyweight');
    else set.add('specialty');
  } else if (src.equipment === null) {
    set.add('bodyweight');
  } else {
    const mapped = BASE_EQUIPMENT[src.equipment];
    set.add(mapped ?? 'specialty');
  }

  // Treadmills, bikes, rowers, steppers: the dataset calls these "machine".
  if (src.category === 'cardio' && set.delete('machines')) set.add('cardio machine');

  // Pull-up bar moves the dataset marks as bodyweight ("Pullups", "Hanging Leg Raise").
  if (set.has('bodyweight') && PULL_UP_BAR.test(name) && src.category !== 'stretching') {
    set.delete('bodyweight');
    set.add('pull-up bar');
  }

  // Bar dips the dataset marks as bodyweight ("Dips - Triceps Version"); bench dips stay on a bench.
  if (set.has('bodyweight') && DIPS.test(name) && !/bench/i.test(name)) {
    set.delete('bodyweight');
    set.add('dip bars');
  }

  // Free-weight / cable moves done on a bench ("Incline Dumbbell Press", "Seated Barbell Press").
  // "Seated" only implies a bench for free weights; cable and machine stations have a seat.
  const freeWeight = set.has('dumbbells') || set.has('barbell') || set.has('kettlebell');
  if (
    (NEEDS_BENCH.test(name) || (SEATED.test(name) && freeWeight)) &&
    !set.has('machines') &&
    !set.has('specialty') &&
    src.category !== 'stretching' &&
    !/machine|smith|\bpush-?ups?\b|sit-?ups?|crunch/i.test(name)
  ) {
    set.add('bench');
  }

  // Bench moves whose names don't say "bench".
  if (NEEDS_BENCH_BY_NAME.has(name)) set.add('bench');

  // Bodyweight is implied once real equipment is present.
  if (set.size > 1) set.delete('bodyweight');
  return [...set].sort();
}

export function mapExercise(src: SourceExercise): ExerciseRow {
  const primary = src.primaryMuscles[0] ?? 'full body';
  const image_urls = (src.images ?? []).map((p) => IMAGE_BASE + p);
  return {
    slug: slugify(src.id),
    name: src.name.trim(),
    primary_muscle: primary,
    secondary_muscles: [...src.primaryMuscles.slice(1), ...src.secondaryMuscles].filter(
      (m, i, a) => m !== primary && a.indexOf(m) === i,
    ),
    category: mapCategory(src),
    mechanic: src.mechanic,
    movement_pattern: mapMovementPattern(src),
    difficulty: mapDifficulty(src),
    instructions: src.instructions.map((s) => s.trim()).filter(Boolean),
    media_url: image_urls[0] ?? null,
    image_urls,
    source: SOURCE,
    license: LICENSE,
    equipment: mapEquipment(src),
  };
}
