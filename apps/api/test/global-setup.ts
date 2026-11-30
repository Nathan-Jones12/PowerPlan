import 'dotenv/config';
import { migrate } from '../../../db/scripts/migrate.ts';

/** Rebuilds the test database from migrations once per test run. */
export default async function setup() {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error('TEST_DATABASE_URL is not set (see apps/api/.env.example).');
  await migrate(url, { reset: true });
}
