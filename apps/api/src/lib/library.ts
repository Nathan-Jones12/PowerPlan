import { query } from '../db.js';
import type {
  Contraindication,
  ExerciseFacts,
  Experience,
  SwapReason,
  TaggedSwap,
  UserContext,
} from '../rules/library.js';

/** Everything the list and the rules need about one exercise (no instructions: detail only). */
export type LibraryExercise = ExerciseFacts & {
  name: string;
  slug: string;
  mechanic: string | null;
  imageUrls: string[];
};

export type Library = {
  exercises: LibraryExercise[];
  byId: Map<number, LibraryExercise>;
  bySlug: Map<string, LibraryExercise>;
  /** Hand-tagged swaps, keyed by the source exercise id. */
  swaps: Map<number, TaggedSwap[]>;
  equipmentNames: Map<number, string>;
  limitationNames: Map<string, string>;
  bodyweightId: number;
};

// The library only changes when the seed runs, so each server instance keeps it in memory
// instead of pulling ~850 rows from the database on every request.
const TTL_MS = 10 * 60 * 1000;
let cached: { at: number; library: Promise<Library> } | null = null;

export function getLibrary(): Promise<Library> {
  if (!cached || Date.now() - cached.at > TTL_MS) {
    const library = loadLibrary();
    cached = { at: Date.now(), library };
    library.catch(() => {
      if (cached?.library === library) cached = null; // don't cache a failure
    });
  }
  return cached.library;
}

/** Tests call this after changing tags. */
export function clearLibraryCache() {
  cached = null;
}

async function loadLibrary(): Promise<Library> {
  const [exercises, swaps, equipment, limitations] = await Promise.all([
    query<LibraryExercise>(
      `SELECT e.id, e.name, e.slug, e.category, e.mechanic, e.difficulty,
              e.movement_pattern AS "movementPattern", e.primary_muscle AS "primaryMuscle",
              e.secondary_muscles AS "secondaryMuscles", e.image_urls AS "imageUrls",
              e.tag_status AS "tagStatus",
              COALESCE((SELECT array_agg(ee.equipment_id ORDER BY ee.equipment_id)
                        FROM exercise_equipment ee WHERE ee.exercise_id = e.id), '{}') AS "equipmentIds",
              COALESCE((SELECT json_agg(json_build_object(
                                 'limitation', l.key, 'level', c.level, 'note', c.note)
                               ORDER BY l.id)
                        FROM exercise_contraindications c
                        JOIN limitations l ON l.id = c.limitation_id
                        WHERE c.exercise_id = e.id), '[]') AS contraindications
       FROM exercises e ORDER BY e.name`,
    ),
    query<{
      exerciseId: number;
      alternativeId: number;
      reason: SwapReason;
      limitation: string | null;
    }>(
      `SELECT a.exercise_id AS "exerciseId", a.alternative_id AS "alternativeId", a.reason,
              l.key AS limitation
       FROM exercise_alternatives a LEFT JOIN limitations l ON l.id = a.limitation_id`,
    ),
    query<{ id: number; name: string }>('SELECT id, name FROM equipment'),
    query<{ key: string; name: string }>('SELECT key, name FROM limitations'),
  ]);

  const bodyweight = equipment.rows.find((e) => e.name === 'bodyweight');
  if (!bodyweight) throw new Error('Reference data is missing "bodyweight" equipment');

  const swapMap = new Map<number, TaggedSwap[]>();
  for (const s of swaps.rows) {
    const list = swapMap.get(s.exerciseId) ?? [];
    list.push({ alternativeId: s.alternativeId, reason: s.reason, limitation: s.limitation });
    swapMap.set(s.exerciseId, list);
  }

  return {
    exercises: exercises.rows,
    byId: new Map(exercises.rows.map((e) => [e.id, e])),
    bySlug: new Map(exercises.rows.map((e) => [e.slug, e])),
    swaps: swapMap,
    equipmentNames: new Map(equipment.rows.map((e) => [e.id, e.name])),
    limitationNames: new Map(limitations.rows.map((l) => [l.key, l.name])),
    bodyweightId: bodyweight.id,
  };
}

/** The rules' view of the signed-in user, or null before the questionnaire is done. */
export async function loadUserContext(
  userId: string,
  bodyweightId: number,
): Promise<UserContext | null> {
  const { rows } = await query<{
    experience: Experience;
    equipmentIds: number[];
    limitations: string[];
  }>(
    `SELECT p.experience,
            COALESCE((SELECT array_agg(equipment_id) FROM user_equipment WHERE user_id = p.user_id),
                     '{}') AS "equipmentIds",
            COALESCE((SELECT array_agg(l.key) FROM user_limitations ul
                      JOIN limitations l ON l.id = ul.limitation_id WHERE ul.user_id = p.user_id),
                     '{}') AS limitations
     FROM profiles p WHERE p.user_id = $1`,
    [userId],
  );
  if (!rows[0]) return null;
  return {
    experience: rows[0].experience,
    equipmentIds: new Set(rows[0].equipmentIds),
    limitations: new Set(rows[0].limitations),
    bodyweightId,
  };
}

/** A warning with the limitation's display name, for the UI. */
export const describeWarnings = (warnings: Contraindication[], lib: Library) =>
  warnings.map((w) => ({
    ...w,
    limitationName: lib.limitationNames.get(w.limitation) ?? w.limitation,
  }));

/** The list-card shape shared by search results and alternatives. */
export function toCard(ex: LibraryExercise, lib: Library, warnings: Contraindication[]) {
  return {
    id: ex.id,
    slug: ex.slug,
    name: ex.name,
    category: ex.category,
    mechanic: ex.mechanic,
    movementPattern: ex.movementPattern,
    primaryMuscle: ex.primaryMuscle,
    secondaryMuscles: ex.secondaryMuscles,
    difficulty: ex.difficulty,
    imageUrl: ex.imageUrls[0] ?? null,
    equipment: ex.equipmentIds.map((id) => lib.equipmentNames.get(id) ?? 'unknown'),
    /** false = nobody has checked this exercise against limitations yet. */
    checked: ex.tagStatus !== null,
    warnings: describeWarnings(warnings, lib),
  };
}
