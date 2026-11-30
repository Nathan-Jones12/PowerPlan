/** Full library seed: exercises from Free Exercise DB, then our limitation tags. Safe to re-run. */
import { fileURLToPath } from 'node:url';
import 'dotenv/config';
import { seedExercises } from './seed-exercises.ts';
import { seedTags } from './seed-tags.ts';

export async function seed(databaseUrl: string) {
  const ex = await seedExercises(databaseUrl);
  console.log(
    `Exercises: ${ex.total} (${ex.inserted} new, ${ex.updated} updated, ${ex.skipped} skipped); ` +
      `${ex.equipmentLinks} equipment links.`,
  );
  const t = await seedTags(databaseUrl);
  console.log(
    `Tags: ${t.draft} draft, ${t.reviewed} reviewed, ${t.todo} to do; ` +
      `${t.contraindications} contraindications, ${t.alternatives} alternatives.`,
  );
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error('DATABASE_URL is not set (see db/.env.example).');
    process.exit(1);
  }
  seed(url).catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
