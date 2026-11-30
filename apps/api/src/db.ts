import pg from 'pg';
import { env } from './env.js';

// Return NUMERIC columns (e.g. weight_kg) as JS numbers instead of strings.
pg.types.setTypeParser(pg.types.builtins.NUMERIC, (v) => (v === null ? null : Number(v)));

export const pool = new pg.Pool({
  connectionString: env.DATABASE_URL,
  max: 10,
});

/** Run a parameterised query. Always pass user input as params, never by string building. */
export function query<T extends pg.QueryResultRow = pg.QueryResultRow>(
  text: string,
  params?: unknown[],
) {
  return pool.query<T>(text, params);
}
