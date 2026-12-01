/**
 * Library rules from the spec ("Recommendation and alternative logic"), kept free of database
 * code so they are easy to unit-test and to explain in the demo.
 */

export type Level = 'avoid' | 'caution';
export type SwapReason = 'easier' | 'joint_friendly' | 'no_equipment' | 'seated';
export type Experience = 'beginner' | 'intermediate' | 'advanced';

export type Contraindication = { limitation: string; level: Level; note: string };

/** What the rules need to know about an exercise. */
export type ExerciseFacts = {
  id: number;
  category: string;
  movementPattern: string | null;
  primaryMuscle: string;
  secondaryMuscles: string[];
  difficulty: number;
  equipmentIds: number[];
  contraindications: Contraindication[];
  /** null = nobody has checked this exercise against the limitations yet. */
  tagStatus: 'draft' | 'reviewed' | null;
};

/** The signed-in user's answers plus the library toggles. */
export type UserContext = {
  equipmentIds: ReadonlySet<number>;
  bodyweightId: number;
  /** Limitation keys, e.g. "knee". */
  limitations: ReadonlySet<string>;
  experience: Experience;
  /** Beginners: also show difficulty-3 moves. */
  showAll?: boolean;
  /** Users with limitations: also show exercises nobody has checked yet. */
  includeUnchecked?: boolean;
};

export type HiddenReason = 'equipment' | 'avoid' | 'difficulty' | 'unchecked';

export type FilterResult =
  | { visible: true; warnings: Contraindication[] }
  | { visible: false; reason: HiddenReason; warnings: Contraindication[] };

/** The user's own warnings for an exercise (both levels), most serious first. */
export function warningsFor(ex: ExerciseFacts, limitations: ReadonlySet<string>) {
  return ex.contraindications
    .filter((c) => limitations.has(c.limitation))
    .sort((a, b) => (a.level === b.level ? 0 : a.level === 'avoid' ? -1 : 1));
}

/**
 * The "For me" filter:
 * 1. every piece of required equipment is one the user has (bodyweight always counts);
 * 2. no `avoid` tag for any of the user's limitations (`caution` stays, with its warning);
 * 3. beginners don't see difficulty 3 unless they turn on "show all";
 * 4. users with any limitation only see exercises we have checked, unless they ask for the rest
 *    (an untagged exercise has no warnings simply because nobody has looked yet).
 */
export function filterForUser(ex: ExerciseFacts, user: UserContext): FilterResult {
  const warnings = warningsFor(ex, user.limitations);
  const has = (id: number) => id === user.bodyweightId || user.equipmentIds.has(id);

  if (!ex.equipmentIds.every(has)) return { visible: false, reason: 'equipment', warnings };
  if (warnings.some((w) => w.level === 'avoid'))
    return { visible: false, reason: 'avoid', warnings };
  if (user.experience === 'beginner' && ex.difficulty >= 3 && !user.showAll)
    return { visible: false, reason: 'difficulty', warnings };
  if (user.limitations.size > 0 && ex.tagStatus === null && !user.includeUnchecked)
    return { visible: false, reason: 'unchecked', warnings };
  return { visible: true, warnings };
}

/** A hand-tagged swap from exercise_alternatives. */
export type TaggedSwap = { alternativeId: number; reason: SwapReason; limitation: string | null };

export type RankOptions = {
  /** Hand-tagged swaps for the source exercise. */
  tagged: TaggedSwap[];
  /** Exercise ids already in the same plan day (−2 each). */
  sameDay?: ReadonlySet<number>;
  /** Only consider swaps hand-tagged with this reason. */
  reason?: SwapReason;
  /**
   * The "this hurt" flow: the area that just hurt (a limitation key). Only this area earns the
   * +2 bonus, and swaps with a caution for it lose 5 points (our addition to the spec), so a
   * swap tagged as easier on that area (at least +5) ranks above one that may aggravate it.
   * Without it, the bonus applies to all of the user's limitations and there is no penalty.
   */
  soreArea?: string;
  limit?: number;
};

/** Penalty in the "this hurt" flow for a swap with a caution for the sore area. */
export const SORE_AREA_CAUTION_PENALTY = 5;

export type RankedAlternative = {
  id: number;
  score: number;
  /** The hand-tagged reasons, so the UI can say "may be easier on your knees". */
  tags: { reason: SwapReason; limitation: string | null }[];
  warnings: Contraindication[];
};

/**
 * Ranks swap candidates. Every candidate must pass filterForUser. Scoring:
 * +3 hand-tagged for this exercise (+2 more if tagged for one of the focus limitations),
 * +3 same movement pattern, +2 same primary muscle, +1 per shared secondary muscle,
 * +1 if difficulty is equal or lower, −2 if already in the same day. Top five.
 * In the "this hurt" flow, −5 if it has a caution for the sore area (see RankOptions.soreArea).
 *
 * To keep suggestions sensible, an untagged candidate must share the category and either the
 * movement pattern or the primary muscle (otherwise "+1 for easier" alone would let any
 * exercise in).
 */
export function rankAlternatives(
  source: ExerciseFacts,
  candidates: ExerciseFacts[],
  user: UserContext,
  options: RankOptions,
): RankedAlternative[] {
  const focus = options.soreArea ? new Set([options.soreArea]) : user.limitations;
  const tagsById = new Map<number, TaggedSwap[]>();
  for (const t of options.tagged) {
    if (options.reason && t.reason !== options.reason) continue;
    tagsById.set(t.alternativeId, [...(tagsById.get(t.alternativeId) ?? []), t]);
  }

  const ranked: RankedAlternative[] = [];
  for (const c of candidates) {
    if (c.id === source.id) continue;
    const tags = tagsById.get(c.id) ?? [];
    if (options.reason && !tags.length) continue;

    const samePattern = !!source.movementPattern && c.movementPattern === source.movementPattern;
    const samePrimary = c.primaryMuscle === source.primaryMuscle;
    if (!tags.length && (c.category !== source.category || !(samePattern || samePrimary))) continue;

    const fit = filterForUser(c, user);
    if (!fit.visible) continue;

    let score = 0;
    if (tags.length) {
      score += 3;
      if (tags.some((t) => t.limitation && focus.has(t.limitation))) score += 2;
    }
    if (samePattern) score += 3;
    if (samePrimary) score += 2;
    const sourceSecondary = new Set(source.secondaryMuscles);
    score += c.secondaryMuscles.filter((m) => sourceSecondary.has(m)).length;
    if (c.difficulty <= source.difficulty) score += 1;
    if (options.sameDay?.has(c.id)) score -= 2;
    if (options.soreArea && c.contraindications.some((w) => w.limitation === options.soreArea))
      score -= SORE_AREA_CAUTION_PENALTY;

    ranked.push({
      id: c.id,
      score,
      tags: tags.map((t) => ({ reason: t.reason, limitation: t.limitation })),
      warnings: fit.warnings,
    });
  }

  const difficulty = new Map(candidates.map((c) => [c.id, c.difficulty]));
  return ranked
    .sort(
      (a, b) =>
        b.score - a.score ||
        b.tags.length - a.tags.length ||
        difficulty.get(a.id)! - difficulty.get(b.id)! ||
        a.id - b.id,
    )
    .slice(0, options.limit ?? 5);
}
