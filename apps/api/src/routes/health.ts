import { Router } from 'express';
import { pool } from '../db.js';

export const healthRouter = Router();

/** Used by the host's health check. 503 if the database is unreachable. */
healthRouter.get('/', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', db: 'up' });
  } catch {
    res.status(503).json({ status: 'degraded', db: 'down' });
  }
});
