/**
 * Loads the hand-made limitation tags from db/tags/*.csv. The CSVs are the source of truth:
 * every run replaces all contraindications, alternatives and tag statuses in one transaction.
 *
 *   tag-list.csv          slug, batch, status (todo|draft|reviewed), pattern_override, notes
 *   contraindications.csv slug, limitation (key), level (avoid|caution), note
 *   alternatives.csv      slug, alternative_slug, reason, limitation (key, optional)
 *
 * Validation problems are collected and reported together, with file and line numbers.
 */
import { readFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import 'dotenv/config';
import { parseCsv, type CsvRow } from './lib/csv.ts';

const tagsDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'tags');

const STATUSES = new Set(['todo', 'draft', 'reviewed']);
const LEVELS = new Set(['avoid', 'caution']);
const REASONS = new Set(['easier', 'joint_friendly', 'no_equipment', 'seated']);
const PATTERNS = new Set(['squat', 'hinge', 'push', 'pull', 'lunge', 'carry', 'core']);

async function load(file: string, required: string[]) {
  const { headers, rows } = parseCsv(await readFile(join(tagsDir, file), 'utf8'));
  const missing = required.filter((h) => !headers.includes(h));
  if (missing.length) throw new Error(`${file}: missing column(s) ${missing.join(', ')}`);
  return rows;
}

export async function seedTags(databaseUrl: string) {
  const list = await load('tag-list.csv', ['slug', 'batch', 'status', 'pattern_override']);
  const contra = await load('contraindications.csv', ['slug', 'limitation', 'level', 'note']);
  const alts = await load('alternatives.csv', ['slug', 'alternative_slug', 'reason', 'limitation']);

  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    const exerciseIds = new Map(
      (await client.query<{ id: number; slug: string }>('SELECT id, slug FROM exercises')).rows.map(
        (r) => [r.slug, r.id],
      ),
    );
    const limitationIds = new Map(
      (await client.query<{ id: number; key: string }>('SELECT id, key FROM limitations')).rows.map(
        (r) => [r.key, r.id],
      ),
    );
    if (exerciseIds.size === 0)
      throw new Error('No exercises in the database. Run the exercise seed first.');

    const errors: string[] = [];
    const err = (file: string, row: CsvRow, msg: string) =>
      errors.push(`${file}:${row.line}  ${msg}`);
    const exercise = (file: string, row: CsvRow, col: string) => {
      const id = exerciseIds.get(row.values[col]);
      if (!id) err(file, row, `unknown exercise "${row.values[col]}"`);
      return id;
    };
    const limitation = (file: string, row: CsvRow, optional: boolean) => {
      const key = row.values.limitation;
      if (!key && optional) return null;
      const id = limitationIds.get(key);
      if (!id)
        err(
          file,
          row,
          `unknown limitation "${key}" (use: ${[...limitationIds.keys()].join(', ')})`,
        );
      return id ?? null;
    };

    // tag-list.csv
    const status = new Map<string, string>();
    const patternOverrides: { id: number; pattern: string }[] = [];
    for (const row of list) {
      const { slug, status: s, pattern_override: p } = row.values;
      const id = exercise('tag-list.csv', row, 'slug');
      if (status.has(slug)) err('tag-list.csv', row, `duplicate exercise "${slug}"`);
      if (!STATUSES.has(s))
        err('tag-list.csv', row, `status must be todo, draft or reviewed (got "${s}")`);
      if (p && !PATTERNS.has(p)) err('tag-list.csv', row, `unknown pattern_override "${p}"`);
      status.set(slug, s);
      if (id && p) patternOverrides.push({ id, pattern: p });
    }
    const tagged = (slug: string) => ['draft', 'reviewed'].includes(status.get(slug) ?? '');

    // contraindications.csv
    const contraRows: {
      exercise_id: number;
      limitation_id: number;
      level: string;
      note: string;
    }[] = [];
    const contraSeen = new Set<string>();
    for (const row of contra) {
      const { slug, level, note } = row.values;
      const exId = exercise('contraindications.csv', row, 'slug');
      const limId = limitation('contraindications.csv', row, false);
      if (!LEVELS.has(level))
        err('contraindications.csv', row, `level must be avoid or caution (got "${level}")`);
      if (!note) err('contraindications.csv', row, 'note is required (it is shown to the user)');
      if (/\bsafe\b|\btreats?\b|\bcures?\b/i.test(note))
        err('contraindications.csv', row, 'note must not say "safe", "treats" or "cures"');
      if (exId && !tagged(slug))
        err('contraindications.csv', row, `"${slug}" is not marked draft/reviewed in tag-list.csv`);
      const k = `${slug}|${row.values.limitation}`;
      if (contraSeen.has(k)) err('contraindications.csv', row, `duplicate tag for ${k}`);
      contraSeen.add(k);
      if (exId && limId) contraRows.push({ exercise_id: exId, limitation_id: limId, level, note });
    }

    // alternatives.csv
    const altRows: {
      exercise_id: number;
      alternative_id: number;
      reason: string;
      limitation_id: number | null;
    }[] = [];
    const altSeen = new Set<string>();
    for (const row of alts) {
      const { slug, alternative_slug, reason } = row.values;
      const exId = exercise('alternatives.csv', row, 'slug');
      const altId = exercise('alternatives.csv', row, 'alternative_slug');
      const limId = limitation('alternatives.csv', row, true);
      if (!REASONS.has(reason))
        err('alternatives.csv', row, `reason must be one of ${[...REASONS].join(', ')}`);
      if (slug === alternative_slug)
        err('alternatives.csv', row, 'an exercise cannot be its own alternative');
      // Users with a limitation only see checked exercises, so an untagged swap would never show.
      if (altId && !tagged(alternative_slug))
        err(
          'alternatives.csv',
          row,
          `"${alternative_slug}" must be draft/reviewed in tag-list.csv (untagged swaps are hidden from users with limitations)`,
        );
      const k = `${slug}|${alternative_slug}|${reason}`;
      if (altSeen.has(k))
        err('alternatives.csv', row, `duplicate alternative ${k} (one row per reason)`);
      altSeen.add(k);
      if (exId && altId && REASONS.has(reason))
        altRows.push({ exercise_id: exId, alternative_id: altId, reason, limitation_id: limId });
    }

    if (errors.length)
      throw new Error(`Tag files have ${errors.length} problem(s):\n  ${errors.join('\n  ')}`);

    await client.query('BEGIN');
    await client.query('DELETE FROM exercise_contraindications');
    await client.query('DELETE FROM exercise_alternatives');
    await client.query('UPDATE exercises SET tag_status = NULL WHERE tag_status IS NOT NULL');
    await client.query(
      `UPDATE exercises e SET tag_status = x.status
       FROM jsonb_to_recordset($1::jsonb) AS x(slug text, status text) WHERE e.slug = x.slug`,
      [
        JSON.stringify(
          [...status].filter(([, s]) => s !== 'todo').map(([slug, s]) => ({ slug, status: s })),
        ),
      ],
    );
    await client.query(
      `UPDATE exercises e SET movement_pattern = x.pattern
       FROM jsonb_to_recordset($1::jsonb) AS x(id int, pattern text) WHERE e.id = x.id`,
      [JSON.stringify(patternOverrides)],
    );
    await client.query(
      `INSERT INTO exercise_contraindications (exercise_id, limitation_id, level, note)
       SELECT exercise_id, limitation_id, level::contra_level, note
       FROM jsonb_to_recordset($1::jsonb) AS x(exercise_id int, limitation_id int, level text, note text)`,
      [JSON.stringify(contraRows)],
    );
    await client.query(
      `INSERT INTO exercise_alternatives (exercise_id, alternative_id, reason, limitation_id)
       SELECT exercise_id, alternative_id, reason, limitation_id
       FROM jsonb_to_recordset($1::jsonb) AS x(exercise_id int, alternative_id int, reason text, limitation_id int)`,
      [JSON.stringify(altRows)],
    );
    await client.query('COMMIT');

    const counts = { todo: 0, draft: 0, reviewed: 0 };
    for (const s of status.values()) counts[s as keyof typeof counts]++;
    return { ...counts, contraindications: contraRows.length, alternatives: altRows.length };
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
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
  seedTags(url)
    .then((r) =>
      console.log(
        `Tags: ${r.draft} draft, ${r.reviewed} reviewed, ${r.todo} to do; ` +
          `${r.contraindications} contraindications, ${r.alternatives} alternatives.`,
      ),
    )
    .catch((e) => {
      console.error(e.message);
      process.exit(1);
    });
}
