import { Router } from 'express';
import { z } from 'zod';
import { pool, query, withTransaction, type Queryable } from '../db.js';
import { HttpError } from '../lib/errors.js';
import { requireAuth } from '../lib/auth.js';
import { GOALS, type Goal } from './reference.js';
import { latestWeighIn } from './metrics.js';

/** The readiness screen has this many yes/no questions (wording lives in the web app). */
export const READINESS_QUESTION_COUNT = 7;

const id = z.number().int().positive();
const uniqueIds = (ids: number[]) => new Set(ids).size === ids.length;

const EquipmentIds = z
  .array(id)
  .max(50)
  .refine(uniqueIds, 'Each piece of equipment can only be listed once');

const LimitationInput = z.object({
  id,
  severity: z.union([z.literal(1), z.literal(2), z.literal(3)]).nullish(),
  // Only meaningful for limitations that require clearance; ignored for the rest.
  clearanceConfirmed: z.boolean().optional(),
});
const Limitations = z
  .array(LimitationInput)
  .max(20)
  .refine((l) => uniqueIds(l.map((x) => x.id)), 'Each limitation can only be listed once');

const ProfileBody = z.object({
  goal: z.enum(GOALS),
  experience: z.enum(['beginner', 'intermediate', 'advanced']),
  location: z.enum(['home', 'gym', 'outdoors', 'travel']),
  daysPerWeek: z.number().int().min(1).max(7),
  sessionMinutes: z.number().int().min(10).max(240),
  units: z.enum(['lb', 'kg']),
  // Optional (for BMI). Omitted keeps the saved height; null clears it.
  heightCm: z.number().min(90).max(250).nullable().optional(),
  // Only whether any answer was "yes" is stored, not the individual answers.
  readinessAnswers: z.array(z.boolean()).length(READINESS_QUESTION_COUNT).optional(),
  // Optional so the questionnaire can save everything in one transaction.
  equipmentIds: EquipmentIds.optional(),
  limitations: Limitations.optional(),
});

export type UserLimitation = {
  id: number;
  key: string;
  name: string;
  severity: number | null;
  requiresClearance: boolean;
  clearanceConfirmedAt: string | null;
};

/** The user's questionnaire answers, equipment and limitations; null before onboarding. */
export async function loadProfile(userId: string, db: Queryable = pool) {
  const { rows } = await db.query<{
    goal: Goal;
    experience: string;
    location: string;
    daysPerWeek: number;
    sessionMinutes: number;
    units: string;
    heightCm: number | null;
    readinessFlagged: boolean;
    readinessAnsweredAt: string | null;
  }>(
    `SELECT goal, experience, location, days_per_week AS "daysPerWeek",
            session_minutes AS "sessionMinutes", units, height_cm AS "heightCm",
            readiness_flagged AS "readinessFlagged", readiness_answered_at AS "readinessAnsweredAt"
     FROM profiles WHERE user_id = $1`,
    [userId],
  );
  if (!rows[0]) return null;
  const equipment = await db.query<{ id: number }>(
    'SELECT equipment_id AS id FROM user_equipment WHERE user_id = $1 ORDER BY equipment_id',
    [userId],
  );
  const limitations = await db.query<UserLimitation>(
    `SELECT l.id, l.key, l.name, ul.severity, l.requires_clearance AS "requiresClearance",
            ul.clearance_confirmed_at AS "clearanceConfirmedAt"
     FROM user_limitations ul JOIN limitations l ON l.id = ul.limitation_id
     WHERE ul.user_id = $1 ORDER BY l.id`,
    [userId],
  );
  const pendingClearance = limitations.rows.filter(
    (l) => l.requiresClearance && !l.clearanceConfirmedAt,
  );
  return {
    ...rows[0],
    equipmentIds: equipment.rows.map((r) => r.id),
    limitations: limitations.rows,
    latestWeight: await latestWeighIn(userId, db),
    // While this isn't empty, activating a plan shows a health notice the user must accept.
    clearancePending: pendingClearance.map((l) => l.name),
  };
}

/** Replaces the user's equipment. Bodyweight is always included: everyone has it. */
async function replaceEquipment(db: Queryable, userId: string, ids: number[]) {
  const { rows } = await db.query<{ id: number; name: string }>(
    `SELECT id, name FROM equipment WHERE selectable AND (id = ANY($1::int[]) OR name = 'bodyweight')`,
    [ids],
  );
  const known = new Set(rows.map((r) => r.id));
  if (ids.some((i) => !known.has(i))) throw new HttpError(400, 'Unknown equipment selected');
  await db.query('DELETE FROM user_equipment WHERE user_id = $1', [userId]);
  await db.query(
    `INSERT INTO user_equipment (user_id, equipment_id) SELECT $1, unnest($2::int[])`,
    [userId, [...known]],
  );
}

/**
 * Replaces the user's limitations. A clearance confirmation keeps its original date when it is
 * re-saved, and is only stored for limitations that actually require clearance.
 */
async function replaceLimitations(
  db: Queryable,
  userId: string,
  items: z.infer<typeof Limitations>,
) {
  const ids = items.map((l) => l.id);
  const { rows: known } = await db.query<{ id: number; requiresClearance: boolean }>(
    'SELECT id, requires_clearance AS "requiresClearance" FROM limitations WHERE id = ANY($1::int[])',
    [ids],
  );
  if (known.length !== ids.length) throw new HttpError(400, 'Unknown limitation selected');
  const needsClearance = new Map(known.map((l) => [l.id, l.requiresClearance]));

  const { rows: previous } = await db.query<{ id: number; confirmedAt: Date | null }>(
    `SELECT limitation_id AS id, clearance_confirmed_at AS "confirmedAt"
     FROM user_limitations WHERE user_id = $1`,
    [userId],
  );
  const confirmedBefore = new Map(previous.map((p) => [p.id, p.confirmedAt]));

  await db.query('DELETE FROM user_limitations WHERE user_id = $1', [userId]);
  if (!items.length) return;
  const now = new Date();
  await db.query(
    `INSERT INTO user_limitations (user_id, limitation_id, severity, clearance_confirmed_at)
     SELECT $1, * FROM unnest($2::int[], $3::smallint[], $4::timestamptz[])`,
    [
      userId,
      ids,
      items.map((l) => l.severity ?? null),
      items.map((l) =>
        needsClearance.get(l.id) && l.clearanceConfirmed
          ? (confirmedBefore.get(l.id) ?? now)
          : null,
      ),
    ],
  );
}

export const profileRouter = Router();
profileRouter.use(requireAuth);

/** Saves the questionnaire. The first save must include the readiness answers. */
profileRouter.put('/', async (req, res) => {
  const body = ProfileBody.parse(req.body);
  const userId = req.userId!;
  const profile = await withTransaction(async (db) => {
    const readinessFlagged = body.readinessAnswers?.some(Boolean) ?? null;
    const { rowCount } = await db.query(
      `UPDATE profiles SET goal = $2, experience = $3, location = $4, days_per_week = $5,
              session_minutes = $6, units = $7,
              height_cm = CASE WHEN $9::boolean THEN $10::numeric ELSE height_cm END,
              readiness_flagged = COALESCE($8::boolean, readiness_flagged),
              readiness_answered_at = CASE WHEN $8::boolean IS NULL THEN readiness_answered_at ELSE now() END
       WHERE user_id = $1`,
      [
        userId,
        body.goal,
        body.experience,
        body.location,
        body.daysPerWeek,
        body.sessionMinutes,
        body.units,
        readinessFlagged,
        body.heightCm !== undefined,
        body.heightCm ?? null,
      ],
    );
    if (!rowCount) {
      if (readinessFlagged === null)
        throw new HttpError(400, 'Please answer the readiness questions');
      await db.query(
        `INSERT INTO profiles (user_id, goal, experience, location, days_per_week,
                               session_minutes, units, readiness_flagged, readiness_answered_at,
                               height_cm)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, now(), $9)`,
        [
          userId,
          body.goal,
          body.experience,
          body.location,
          body.daysPerWeek,
          body.sessionMinutes,
          body.units,
          readinessFlagged,
          body.heightCm ?? null,
        ],
      );
      // A new profile always gets equipment, even if the client sent none (bodyweight).
      if (!body.equipmentIds) await replaceEquipment(db, userId, []);
    }
    if (body.equipmentIds) await replaceEquipment(db, userId, body.equipmentIds);
    if (body.limitations) await replaceLimitations(db, userId, body.limitations);
    return loadProfile(userId, db);
  });
  res.json({ profile });
});

async function requireProfile(userId: string) {
  const { rowCount } = await query('SELECT 1 FROM profiles WHERE user_id = $1', [userId]);
  if (!rowCount) throw new HttpError(409, 'Finish the profile questionnaire first');
}

/** Replaces the equipment list: `{ equipmentIds: number[] }`. */
profileRouter.put('/equipment', async (req, res) => {
  const { equipmentIds } = z.object({ equipmentIds: EquipmentIds }).parse(req.body);
  await requireProfile(req.userId!);
  const profile = await withTransaction(async (db) => {
    await replaceEquipment(db, req.userId!, equipmentIds);
    return loadProfile(req.userId!, db);
  });
  res.json({ profile });
});

/** Replaces the limitations: `{ limitations: [{ id, severity?, clearanceConfirmed? }] }`. */
profileRouter.put('/limitations', async (req, res) => {
  const { limitations } = z.object({ limitations: Limitations }).parse(req.body);
  await requireProfile(req.userId!);
  const profile = await withTransaction(async (db) => {
    await replaceLimitations(db, req.userId!, limitations);
    return loadProfile(req.userId!, db);
  });
  res.json({ profile });
});
