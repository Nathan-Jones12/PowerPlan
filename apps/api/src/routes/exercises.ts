import { Router } from 'express';
import { z } from 'zod';
import { query } from '../db.js';
import { HttpError } from '../lib/errors.js';
import { requireAuth } from '../lib/auth.js';
import {
  getLibrary,
  loadUserContext,
  toCard,
  type Library,
  type LibraryExercise,
} from '../lib/library.js';
import {
  filterForUser,
  rankAlternatives,
  warningsFor,
  type HiddenReason,
  type UserContext,
} from '../rules/library.js';

/** Shown with every list of swaps (spec: "not medical advice" on every alternative). */
export const ALTERNATIVES_NOTICE =
  'These swaps may be easier on the areas shown. They are general fitness guidance, not medical advice. Stop any exercise that causes pain.';

const flag = z
  .enum(['true', 'false', '1', '0'])
  .optional()
  .transform((v) => v === 'true' || v === '1');

const ListQuery = z.object({
  q: z.string().trim().max(100).optional(),
  muscle: z.string().trim().toLowerCase().max(40).optional(),
  // Comma-separated equipment ids: exercises that use any of them.
  equipment: z
    .string()
    .regex(/^\d+(,\d+)*$/, 'equipment must be comma-separated ids')
    .optional()
    .transform((v) => (v ? v.split(',').map(Number) : undefined)),
  difficulty: z.coerce.number().int().min(1).max(3).optional(),
  category: z.enum(['strength', 'cardio', 'mobility', 'stretch']).optional(),
  forMe: flag,
  showAll: flag,
  includeUnchecked: flag,
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(24),
});

const AlternativesQuery = z.object({
  reason: z.enum(['easier', 'joint_friendly', 'no_equipment', 'seated']).optional(),
  // A limitation key, e.g. from the "this hurt" button. Counts even if not in the profile.
  limitation: z.string().trim().max(40).optional(),
  planDayId: z.uuid().optional(),
  includeUnchecked: flag,
});

function findExercise(lib: Library, idOrSlug: string): LibraryExercise {
  const ex = /^\d+$/.test(idOrSlug) ? lib.byId.get(Number(idOrSlug)) : lib.bySlug.get(idOrSlug);
  if (!ex) throw new HttpError(404, 'Exercise not found');
  return ex;
}

async function requireContext(userId: string, lib: Library): Promise<UserContext> {
  const ctx = await loadUserContext(userId, lib.bodyweightId);
  if (!ctx) throw new HttpError(409, 'Finish the profile questionnaire first');
  return ctx;
}

/** Words in the search must all appear in the name; names that start with the search come first. */
function matchesSearch(name: string, words: string[]) {
  const n = name.toLowerCase();
  return words.every((w) => n.includes(w));
}

export const exercisesRouter = Router();
exercisesRouter.use(requireAuth);

/** Values for the library's filter chips. */
exercisesRouter.get('/filters', async (_req, res) => {
  const lib = await getLibrary();
  const muscles = [...new Set(lib.exercises.map((e) => e.primaryMuscle))].sort();
  const categories = [...new Set(lib.exercises.map((e) => e.category))].sort();
  res.json({ muscles, categories });
});

/** Search the library. `forMe=true` applies the user's equipment, limitations and level. */
exercisesRouter.get('/', async (req, res) => {
  const params = ListQuery.parse(req.query);
  const lib = await getLibrary();
  const ctx = await loadUserContext(req.userId!, lib.bodyweightId);
  if (params.forMe && !ctx) throw new HttpError(409, 'Finish the profile questionnaire first');
  const user = ctx && {
    ...ctx,
    showAll: params.showAll,
    includeUnchecked: params.includeUnchecked,
  };

  const words = params.q?.toLowerCase().split(/\s+/).filter(Boolean) ?? [];
  const hidden: Record<HiddenReason, number> = {
    equipment: 0,
    avoid: 0,
    difficulty: 0,
    unchecked: 0,
  };

  const results: { ex: LibraryExercise; warnings: ReturnType<typeof warningsFor> }[] = [];
  for (const ex of lib.exercises) {
    if (words.length && !matchesSearch(ex.name, words)) continue;
    if (
      params.muscle &&
      ex.primaryMuscle !== params.muscle &&
      !ex.secondaryMuscles.includes(params.muscle)
    )
      continue;
    if (params.equipment && !ex.equipmentIds.some((id) => params.equipment!.includes(id))) continue;
    if (params.difficulty && ex.difficulty !== params.difficulty) continue;
    if (params.category && ex.category !== params.category) continue;

    if (params.forMe && user) {
      const fit = filterForUser(ex, user);
      if (!fit.visible) {
        hidden[fit.reason]++;
        continue;
      }
      results.push({ ex, warnings: fit.warnings });
    } else {
      results.push({ ex, warnings: user ? warningsFor(ex, user.limitations) : [] });
    }
  }

  if (words.length) {
    const first = words.join(' ');
    results.sort(
      (a, b) =>
        Number(b.ex.name.toLowerCase().startsWith(first)) -
        Number(a.ex.name.toLowerCase().startsWith(first)),
    ); // stable: keeps alphabetical order within each group
  }

  const start = (params.page - 1) * params.limit;
  res.json({
    exercises: results.slice(start, start + params.limit).map((r) => toCard(r.ex, lib, r.warnings)),
    total: results.length,
    page: params.page,
    pageSize: params.limit,
    // How many matches "For me" hid and why, so the UI can offer "show all" / "show unchecked".
    hidden: params.forMe ? hidden : null,
  });
});

/** One exercise with instructions, all images, credit, and what it means for this user. */
exercisesRouter.get('/:idOrSlug', async (req, res) => {
  const lib = await getLibrary();
  const ex = findExercise(lib, req.params.idOrSlug);
  const ctx = await loadUserContext(req.userId!, lib.bodyweightId);
  const { rows } = await query<{
    instructions: string[];
    source: string | null;
    license: string | null;
  }>('SELECT instructions, source, license FROM exercises WHERE id = $1', [ex.id]);
  const fit = ctx ? filterForUser(ex, ctx) : null;
  res.json({
    exercise: {
      ...toCard(ex, lib, fit?.warnings ?? []),
      imageUrls: ex.imageUrls,
      instructions: rows[0]?.instructions ?? [],
      source: rows[0]?.source ?? null,
      license: rows[0]?.license ?? null,
    },
    // Whether "For me" would show it, and if not why (e.g. "equipment").
    fit: fit && (fit.visible ? { visible: true } : { visible: false, reason: fit.reason }),
  });
});

/** Ranked swaps that pass the user's filter. */
exercisesRouter.get('/:idOrSlug/alternatives', async (req, res) => {
  const params = AlternativesQuery.parse(req.query);
  const lib = await getLibrary();
  const source = findExercise(lib, req.params.idOrSlug);
  const ctx = await requireContext(req.userId!, lib);

  if (params.limitation && !lib.limitationNames.has(params.limitation))
    throw new HttpError(400, 'Unknown limitation');
  // A sore area reported now counts as a limitation for filtering, and gets the ranking bonus.
  const limitations = new Set(ctx.limitations);
  if (params.limitation) limitations.add(params.limitation);
  const user: UserContext = { ...ctx, limitations, includeUnchecked: params.includeUnchecked };

  let sameDay = new Set<number>();
  if (params.planDayId) {
    // Joined through plans so another user's day id never leaks anything.
    const { rows } = await query<{ id: number }>(
      `SELECT pe.exercise_id AS id FROM plan_exercises pe
       JOIN plan_days d ON d.id = pe.plan_day_id JOIN plans p ON p.id = d.plan_id
       WHERE d.id = $1 AND p.user_id = $2`,
      [params.planDayId, req.userId],
    );
    sameDay = new Set(rows.map((r) => r.id));
  }

  const ranked = rankAlternatives(source, lib.exercises, user, {
    tagged: lib.swaps.get(source.id) ?? [],
    sameDay,
    reason: params.reason,
    soreArea: params.limitation,
  });

  res.json({
    alternatives: ranked.map((r) => ({
      ...toCard(lib.byId.get(r.id)!, lib, r.warnings),
      score: r.score,
      // Only explain a swap with a limitation the user actually has (or one with no limitation).
      tags: r.tags
        .filter((t) => !t.limitation || limitations.has(t.limitation))
        .map((t) => ({
          reason: t.reason,
          limitation: t.limitation,
          limitationName: t.limitation ? (lib.limitationNames.get(t.limitation) ?? null) : null,
        })),
    })),
    notice: ALTERNATIVES_NOTICE,
  });
});
