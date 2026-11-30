/**
 * Imports the vendored Free Exercise DB into `exercises` + `exercise_equipment`.
 * Safe to re-run: rows are upserted by slug, and each imported exercise's equipment is replaced.
 * Exercise ids stay stable across runs, so hand-made tags (which reference slugs) survive.
 *
 *   npm run seed            -> uses DATABASE_URL
 */
import { readFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import 'dotenv/config';
import { mapExercise, shouldImport, type SourceExercise } from './lib/map-exercise.ts';

const dataFile = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  'data',
  'free-exercise-db',
  'exercises.json',
);

export async function seedExercises(databaseUrl: string) {
  const source = JSON.parse(await readFile(dataFile, 'utf8')) as SourceExercise[];
  const rows = source.filter(shouldImport).map(mapExercise);

  const slugs = new Set<string>();
  for (const r of rows) {
    if (slugs.has(r.slug)) throw new Error(`Duplicate slug: ${r.slug}`);
    slugs.add(r.slug);
  }

  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    await client.query('BEGIN');

    const known = new Set(
      (await client.query<{ name: string }>('SELECT name FROM equipment')).rows.map((r) => r.name),
    );
    const missing = [...new Set(rows.flatMap((r) => r.equipment))].filter((e) => !known.has(e));
    if (missing.length)
      throw new Error(`Equipment not in DB (run migrations?): ${missing.join(', ')}`);

    // One round trip: Postgres expands the JSON array into rows (JSON arrays -> TEXT[]).
    const exercisesJson = JSON.stringify(rows.map(({ equipment: _e, ...r }) => r));
    const upserted = await client.query(
      `INSERT INTO exercises (slug, name, primary_muscle, secondary_muscles, category, mechanic,
                              movement_pattern, difficulty, instructions, media_url, image_urls,
                              source, license)
       SELECT slug, name, primary_muscle, secondary_muscles, category, mechanic,
              movement_pattern, difficulty, instructions, media_url, image_urls, source, license
       FROM jsonb_to_recordset($1::jsonb) AS x(
         slug text, name text, primary_muscle text, secondary_muscles text[], category text,
         mechanic text, movement_pattern text, difficulty smallint, instructions text[],
         media_url text, image_urls text[], source text, license text)
       ON CONFLICT (slug) DO UPDATE SET
         name = EXCLUDED.name, primary_muscle = EXCLUDED.primary_muscle,
         secondary_muscles = EXCLUDED.secondary_muscles, category = EXCLUDED.category,
         mechanic = EXCLUDED.mechanic, movement_pattern = EXCLUDED.movement_pattern,
         difficulty = EXCLUDED.difficulty, instructions = EXCLUDED.instructions,
         media_url = EXCLUDED.media_url, image_urls = EXCLUDED.image_urls,
         source = EXCLUDED.source, license = EXCLUDED.license
       RETURNING (xmax = 0) AS inserted`,
      [exercisesJson],
    );
    const inserted = upserted.rows.filter((r) => r.inserted).length;

    const links = rows.flatMap((r) =>
      r.equipment.map((equipment) => ({ slug: r.slug, equipment })),
    );
    await client.query(
      `DELETE FROM exercise_equipment
       WHERE exercise_id IN (SELECT id FROM exercises WHERE slug = ANY($1::text[]))`,
      [[...slugs]],
    );
    await client.query(
      `INSERT INTO exercise_equipment (exercise_id, equipment_id)
       SELECT ex.id, eq.id
       FROM jsonb_to_recordset($1::jsonb) AS x(slug text, equipment text)
       JOIN exercises ex ON ex.slug = x.slug
       JOIN equipment eq ON eq.name = x.equipment`,
      [JSON.stringify(links)],
    );

    await client.query('COMMIT');
    return {
      total: rows.length,
      inserted,
      updated: rows.length - inserted,
      skipped: source.length - rows.length,
      equipmentLinks: links.length,
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    await client.end();
  }
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error('DATABASE_URL is not set (see db/.env.example).');
    process.exit(1);
  }
  seedExercises(url)
    .then((r) =>
      console.log(
        `Exercises: ${r.total} (${r.inserted} new, ${r.updated} updated, ${r.skipped} skipped); ` +
          `${r.equipmentLinks} equipment links.`,
      ),
    )
    .catch((err) => {
      console.error(err.message);
      process.exit(1);
    });
}
