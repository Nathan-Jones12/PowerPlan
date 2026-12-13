/**
 * Body weight log.
 *
 *   GET    /api/metrics          weigh-ins, oldest first (last 2 years)
 *   POST   /api/metrics          { date: 'YYYY-MM-DD', weightKg } — one per day; the same day updates
 *   DELETE /api/metrics/:id      removes one weigh-in
 *
 * `date` is the user's local calendar date (the browser sends it). Weights are always kg.
 */
import { Router } from 'express';
import { z } from 'zod';
import { pool, query, type Queryable } from '../db.js';
import { HttpError } from '../lib/errors.js';
import { requireAuth } from '../lib/auth.js';

export const MIN_WEIGHT_KG = 20;
export const MAX_WEIGHT_KG = 400;

const IsoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a YYYY-MM-DD date')
  // Round-trip so 2026-02-31 is rejected (JavaScript would roll it over to March 3).
  .refine((d) => {
    const t = Date.parse(`${d}T00:00:00Z`);
    return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === d;
  }, 'Not a real date')
  .refine((d) => d >= '1900-01-01', 'That date is too far in the past')
  // A day of slack for time zones ahead of the server.
  .refine(
    (d) => Date.parse(`${d}T00:00:00Z`) <= Date.now() + 36 * 3600 * 1000,
    'The date cannot be in the future',
  );

export const WeightKg = z.number().min(MIN_WEIGHT_KG).max(MAX_WEIGHT_KG);

const WeighIn = z.object({ date: IsoDate, weightKg: WeightKg });

export type WeightEntry = { id: string; date: string; weightKg: number };

/** Adds or replaces the weigh-in for that day. */
export async function saveWeighIn(
  userId: string,
  date: string,
  weightKg: number,
  db: Queryable = pool,
) {
  const { rows } = await db.query<WeightEntry>(
    `INSERT INTO body_metrics (user_id, measured_on, weight_kg) VALUES ($1, $2, round($3::numeric, 2))
     ON CONFLICT (user_id, measured_on) DO UPDATE SET weight_kg = EXCLUDED.weight_kg
     RETURNING id, to_char(measured_on, 'YYYY-MM-DD') AS date, weight_kg AS "weightKg"`,
    [userId, date, weightKg],
  );
  return rows[0];
}

/** The most recent weigh-in, or null if the user has never logged one. */
export async function latestWeighIn(userId: string, db: Queryable = pool) {
  const { rows } = await db.query<WeightEntry>(
    `SELECT id, to_char(measured_on, 'YYYY-MM-DD') AS date, weight_kg AS "weightKg"
     FROM body_metrics WHERE user_id = $1 AND weight_kg IS NOT NULL
     ORDER BY measured_on DESC LIMIT 1`,
    [userId],
  );
  return rows[0] ?? null;
}

export const metricsRouter = Router();
metricsRouter.use(requireAuth);

metricsRouter.get('/', async (req, res) => {
  const { rows } = await query<WeightEntry>(
    `SELECT id, to_char(measured_on, 'YYYY-MM-DD') AS date, weight_kg AS "weightKg"
     FROM body_metrics
     WHERE user_id = $1 AND weight_kg IS NOT NULL AND measured_on > CURRENT_DATE - 731
     ORDER BY measured_on`,
    [req.userId],
  );
  res.json({ entries: rows });
});

metricsRouter.post('/', async (req, res) => {
  const { date, weightKg } = WeighIn.parse(req.body);
  res.status(201).json({ entry: await saveWeighIn(req.userId!, date, weightKg) });
});

metricsRouter.delete('/:id', async (req, res) => {
  const id = z.string().uuid().safeParse(req.params.id);
  if (!id.success) throw new HttpError(404, 'Weigh-in not found');
  const { rowCount } = await query('DELETE FROM body_metrics WHERE id = $1 AND user_id = $2', [
    id.data,
    req.userId,
  ]);
  if (!rowCount) throw new HttpError(404, 'Weigh-in not found');
  res.status(204).end();
});
