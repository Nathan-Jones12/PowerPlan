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

/** Anything that can run a parameterised query: the pool or a transaction's client. */
export type Queryable = {
  query<T extends pg.QueryResultRow = pg.QueryResultRow>(
    text: string,
    params?: unknown[],
  ): Promise<pg.QueryResult<T>>;
};

/** Runs `fn` in a transaction: commits if it resolves, rolls back if it throws. */
export async function withTransaction<T>(fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

/** Run a parameterised query. Always pass user input as params, never by string building. */
export function query<T extends pg.QueryResultRow = pg.QueryResultRow>(
  text: string,
  params?: unknown[],
) {
  return pool.query<T>(text, params);
}
