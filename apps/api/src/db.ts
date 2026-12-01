import pg from 'pg';
import { attachDatabasePool } from '@vercel/functions';
import { env } from './env.js';

// Return NUMERIC columns (e.g. weight_kg) as JS numbers instead of strings.
pg.types.setTypeParser(pg.types.builtins.NUMERIC, (v) => (v === null ? null : Number(v)));

const onVercel = Boolean(process.env.VERCEL);

export const pool = new pg.Pool({
  connectionString: env.DATABASE_URL,
  // Each Vercel function instance gets its own pool, so keep it small and let idle
  // connections go quickly (use Neon's *pooled* connection string in production).
  max: onVercel ? 5 : 10,
  idleTimeoutMillis: onVercel ? 5_000 : 10_000,
});

// Keeps a Vercel function alive just long enough to close idle connections cleanly.
// Does nothing outside Vercel.
attachDatabasePool(pool);

/** Run a parameterised query. Always pass user input as params, never by string building. */
export function query<T extends pg.QueryResultRow = pg.QueryResultRow>(
  text: string,
  params?: unknown[],
) {
  return pool.query<T>(text, params);
}
