import 'dotenv/config';
import { migrate } from '../../../db/scripts/migrate.ts';
import { seed } from '../../../db/scripts/seed.ts';

/**
 * Rebuilds the test database once per test run: migrations, the exercise library and our
 * limitation tags. Seeding here also means CI fails if anyone breaks a tag CSV.
 */
export default async function setup() {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error('TEST_DATABASE_URL is not set (see apps/api/.env.example).');
  await migrate(url, { reset: true });
  const log = console.log;
  console.log = () => {}; // keep test output quiet
  try {
    await seed(url);
  } finally {
    console.log = log;
  }
}
