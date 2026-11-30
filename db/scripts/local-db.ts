/**
 * Runs a real PostgreSQL server locally without Docker (via embedded-postgres).
 * Creates the `powerplan` and `powerplan_test` databases on first run, applies migrations,
 * then keeps running until Ctrl+C. Data lives in db/.pgdata (git-ignored).
 */
import EmbeddedPostgres from 'embedded-postgres';
import { join, dirname } from 'node:path';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { migrate } from './migrate.ts';
import { seed } from './seed.ts';

const PORT = Number(process.env.PGPORT ?? 5432);
const dataDir = join(dirname(fileURLToPath(import.meta.url)), '..', '.pgdata');
const firstRun = !existsSync(dataDir);

const pgServer = new EmbeddedPostgres({
  databaseDir: dataDir,
  user: 'postgres',
  password: 'postgres',
  port: PORT,
  persistent: true,
});

async function main() {
  if (firstRun) await pgServer.initialise();
  await pgServer.start();

  for (const name of ['powerplan', 'powerplan_test']) {
    try {
      await pgServer.createDatabase(name);
      console.log(`Created database ${name}`);
    } catch {
      /* already exists */
    }
  }

  const base = `postgres://postgres:postgres@localhost:${PORT}`;
  const applied = await migrate(`${base}/powerplan`);
  console.log(applied.length ? `Applied: ${applied.join(', ')}` : 'powerplan is up to date.');

  // First run (or after db:reset): load the exercise library.
  const client = pgServer.getPgClient('powerplan');
  await client.connect();
  const { rows } = await client.query<{ n: number }>('SELECT count(*)::int AS n FROM exercises');
  await client.end();
  if (rows[0].n === 0) {
    await seed(`${base}/powerplan`);
  }

  console.log(`\nPostgres running on port ${PORT}`);
  console.log(`  DATABASE_URL=${base}/powerplan`);
  console.log(`  TEST_DATABASE_URL=${base}/powerplan_test`);
  console.log('Press Ctrl+C to stop.');
}

async function shutdown() {
  console.log('\nStopping Postgres...');
  await pgServer.stop();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

main().catch(async (err) => {
  console.error(err);
  await pgServer.stop().catch(() => {});
  process.exit(1);
});
