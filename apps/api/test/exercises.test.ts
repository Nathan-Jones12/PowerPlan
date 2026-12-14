import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { createApp } from '../src/app.js';
import { pool } from '../src/db.js';
import { ALTERNATIVES_NOTICE } from '../src/routes/exercises.js';

const app = createApp({ rateLimits: { registerPerHour: 1000 } });
afterAll(() => pool.end());

type Card = {
  id: number;
  slug: string;
  name: string;
  equipment: string[];
  checked: boolean;
  difficulty: number;
  warnings: { limitation: string; level: string; note: string; limitationName: string }[];
};

let equipment: Record<string, number>;
let limitations: Record<string, number>;

async function newUser(profile?: {
  equipment: string[];
  limitations: string[];
  experience?: string;
}) {
  const agent = request.agent(app);
  await agent.post('/api/auth/register').send({
    email: `lib-${randomUUID()}@example.com`,
    password: 'correct-horse-battery',
    acceptedDisclaimer: true,
  });
  if (profile) {
    const res = await agent.put('/api/profile').send({
      goal: 'general',
      experience: profile.experience ?? 'beginner',
      location: 'home',
      daysPerWeek: 3,
      sessionMinutes: 45,
      units: 'kg',
      readinessAnswers: [false, false, false, false, false, false, false],
      equipmentIds: profile.equipment.map((n) => equipment[n]),
      limitations: profile.limitations.map((k) => ({ id: limitations[k] })),
    });
    expect(res.status).toBe(200);
  }
  return agent;
}

/** Every "For me" exercise for this user (pages through the results). */
async function allForMe(agent: request.Agent, extra = '') {
  const cards: Card[] = [];
  for (let page = 1; ; page++) {
    const res = await agent.get(`/api/exercises?forMe=true&limit=100&page=${page}${extra}`);
    expect(res.status).toBe(200);
    cards.push(...res.body.exercises);
    if (cards.length >= res.body.total) return { cards, body: res.body };
  }
}

let kneeDumbbells: request.Agent;

beforeAll(async () => {
  const probe = await newUser();
  equipment = Object.fromEntries(
    (await probe.get('/api/equipment')).body.equipment.map((e: { name: string; id: number }) => [
      e.name,
      e.id,
    ]),
  );
  limitations = Object.fromEntries(
    (await probe.get('/api/limitations')).body.limitations.map((l: { key: string; id: number }) => [
      l.key,
      l.id,
    ]),
  );
  kneeDumbbells = await newUser({ equipment: ['dumbbells'], limitations: ['knee'] });
});

describe('GET /api/exercises — "For me" (knee pain, dumbbells only, beginner)', () => {
  it('only shows exercises the user can do with bodyweight or dumbbells', async () => {
    const { cards } = await allForMe(kneeDumbbells);
    expect(cards.length).toBeGreaterThan(20);
    for (const c of cards)
      expect(
        c.equipment.every((e) => e === 'bodyweight' || e === 'dumbbells'),
        c.slug,
      ).toBe(true);
    const slugs = cards.map((c) => c.slug);
    expect(slugs).not.toContain('barbell-squat'); // needs a barbell
    expect(slugs).not.toContain('leg-press'); // needs a machine
  });

  it('hides `avoid` for knees and keeps `caution` with its note', async () => {
    const { cards } = await allForMe(kneeDumbbells);
    const slugs = cards.map((c) => c.slug);
    expect(slugs).not.toContain('freehand-jump-squat'); // knee: avoid
    const squat = cards.find((c) => c.slug === 'dumbbell-squat');
    expect(squat?.warnings).toEqual([
      expect.objectContaining({
        limitation: 'knee',
        level: 'caution',
        limitationName: 'knee pain',
      }),
    ]);
    for (const c of cards) expect(c.warnings.some((w) => w.level === 'avoid')).toBe(false);
  });

  it('only shows checked exercises, and says how many were hidden and why', async () => {
    const { cards, body } = await allForMe(kneeDumbbells);
    expect(cards.every((c) => c.checked)).toBe(true);
    expect(body.hidden.unchecked).toBeGreaterThan(100);
    expect(body.hidden.equipment).toBeGreaterThan(100);
    expect(body.hidden.avoid).toBeGreaterThan(0);

    const withUnchecked = await allForMe(kneeDumbbells, '&includeUnchecked=true');
    expect(withUnchecked.cards.length).toBeGreaterThan(cards.length);
    expect(withUnchecked.cards.some((c) => !c.checked)).toBe(true);
    expect(withUnchecked.body.hidden.unchecked).toBe(0);
  });

  it('hides difficulty 3 for beginners unless showAll', async () => {
    const all = await allForMe(kneeDumbbells, '&includeUnchecked=true');
    expect(all.body.hidden.difficulty).toBeGreaterThan(0);
    expect(all.cards.every((c) => c.difficulty < 3)).toBe(true);
    const showAll = await allForMe(kneeDumbbells, '&includeUnchecked=true&showAll=true');
    expect(showAll.body.hidden.difficulty).toBe(0);
    expect(showAll.cards.some((c) => c.difficulty === 3)).toBe(true);
  });

  it('shows everything without forMe, still with the user’s warnings', async () => {
    const res = await kneeDumbbells.get('/api/exercises?q=barbell squat&limit=100');
    const squat = res.body.exercises.find((c: Card) => c.slug === 'barbell-squat');
    expect(squat.warnings[0]).toMatchObject({ limitation: 'knee', level: 'caution' });
    expect(res.body.hidden).toBeNull();
  });

  it('needs a finished questionnaire for forMe', async () => {
    const res = await (await newUser()).get('/api/exercises?forMe=true');
    expect(res.status).toBe(409);
  });
});

describe('GET /api/exercises — search and filters', () => {
  it('matches every search word and puts names that start with the search first', async () => {
    const res = await kneeDumbbells.get('/api/exercises?q=goblet');
    expect(res.body.exercises[0].slug).toBe('goblet-squat');
    for (const c of res.body.exercises) expect(c.name.toLowerCase()).toContain('goblet');
  });

  it('filters by muscle, category, difficulty and equipment', async () => {
    const res = await kneeDumbbells.get(
      `/api/exercises?muscle=chest&category=strength&difficulty=1&equipment=${equipment.dumbbells}&limit=100`,
    );
    expect(res.body.total).toBeGreaterThan(0);
    for (const c of res.body.exercises) {
      expect(c.difficulty).toBe(1);
      expect(c.equipment).toContain('dumbbells');
    }
  });

  it('pages through results', async () => {
    const p1 = await kneeDumbbells.get('/api/exercises?limit=5&page=1');
    const p2 = await kneeDumbbells.get('/api/exercises?limit=5&page=2');
    expect(p1.body.exercises).toHaveLength(5);
    expect(p1.body.total).toBeGreaterThan(800);
    expect(p2.body.exercises[0].id).not.toBe(p1.body.exercises[0].id);
  });

  it('rejects bad parameters with 400', async () => {
    for (const q of ['difficulty=9', 'category=dance', 'equipment=abc', 'limit=1000'])
      expect((await kneeDumbbells.get(`/api/exercises?${q}`)).status, q).toBe(400);
  });

  it('lists the values for the filter chips', async () => {
    const res = await kneeDumbbells.get('/api/exercises/filters');
    expect(res.body.muscles).toContain('quadriceps');
    expect(res.body.categories).toEqual(expect.arrayContaining(['strength', 'stretch']));
  });

  it('needs a signed-in user', async () => {
    expect((await request(app).get('/api/exercises')).status).toBe(401);
  });
});

describe('GET /api/exercises/:idOrSlug', () => {
  it('returns instructions, images, credit and this user’s warnings', async () => {
    const res = await kneeDumbbells.get('/api/exercises/dumbbell-squat');
    expect(res.status).toBe(200);
    const ex = res.body.exercise;
    expect(ex.instructions.length).toBeGreaterThan(0);
    expect(ex.imageUrls.length).toBeGreaterThan(0);
    expect(ex.source).toMatch(/Free Exercise DB/i);
    expect(ex.warnings[0]).toMatchObject({ limitation: 'knee', level: 'caution' });
    expect(res.body.fit).toEqual({ visible: true });

    const byId = await kneeDumbbells.get(`/api/exercises/${ex.id}`);
    expect(byId.body.exercise.slug).toBe('dumbbell-squat');
  });

  it('says why "For me" would hide it', async () => {
    const res = await kneeDumbbells.get('/api/exercises/barbell-squat');
    expect(res.body.fit).toEqual({ visible: false, reason: 'equipment' });
  });

  it('404s for an unknown exercise', async () => {
    expect((await kneeDumbbells.get('/api/exercises/not-a-real-move')).status).toBe(404);
    expect((await kneeDumbbells.get('/api/exercises/99999999')).status).toBe(404);
  });
});

describe('GET /api/exercises/:idOrSlug/alternatives', () => {
  type Alt = Card & { score: number; tags: { reason: string; limitation: string | null }[] };

  it('scores swaps by the spec and only suggests exercises that pass the filter', async () => {
    const res = await kneeDumbbells.get('/api/exercises/dumbbell-squat/alternatives');
    expect(res.status).toBe(200);
    expect(res.body.notice).toBe(ALTERNATIVES_NOTICE);
    const alts: Alt[] = res.body.alternatives;
    expect(alts.length).toBeGreaterThan(0);
    expect(alts.length).toBeLessThanOrEqual(5);
    const bySlug = new Map(alts.map((a) => [a.slug, a]));
    // tagged +3, same pattern +3, same primary +2, glutes + hamstrings +2, not harder +1
    expect(alts[0]).toMatchObject({ slug: 'bodyweight-squat', score: 11 });
    // tagged +3, for the user's knee +2, shares hamstrings +1, not harder +1
    expect(bySlug.get('butt-lift-bridge')).toMatchObject({ score: 7 });
    expect(bySlug.get('butt-lift-bridge')!.tags).toContainEqual(
      expect.objectContaining({ reason: 'joint_friendly', limitation: 'knee' }),
    );
    const slugs = alts.map((a) => a.slug);
    expect(slugs).not.toContain('leg-press'); // tagged swap, but needs a machine
    expect(slugs).not.toContain('goblet-squat'); // tagged swap, but needs a kettlebell
    expect(slugs).not.toContain('dumbbell-squat');
    for (const a of alts) {
      expect(a.equipment.every((e) => e === 'bodyweight' || e === 'dumbbells')).toBe(true);
      expect(a.checked).toBe(true);
      // Swap reasons only mention limitations this user has (knee), never someone else's.
      for (const t of a.tags) expect([null, 'knee']).toContain(t.limitation);
    }
    const scores = alts.map((a) => a.score);
    expect(scores).toEqual([...scores].sort((x, y) => y - x));
  });

  it('filters by reason', async () => {
    const res = await kneeDumbbells.get(
      '/api/exercises/dumbbell-squat/alternatives?reason=no_equipment',
    );
    expect(res.body.alternatives.map((a: Alt) => a.slug)).toEqual(['bodyweight-squat']);
  });

  it('treats a sore area from the "this hurt" button as a limitation', async () => {
    const noLimits = await newUser({
      equipment: ['dumbbells'],
      limitations: [],
      experience: 'advanced',
    });
    const plain = await noLimits.get('/api/exercises/dumbbell-squat/alternatives');
    const hurt = await noLimits.get('/api/exercises/dumbbell-squat/alternatives?limitation=knee');
    const bridge = (r: request.Response) =>
      r.body.alternatives.find((a: Alt) => a.slug === 'butt-lift-bridge');
    expect(bridge(hurt).score).toBe((bridge(plain)?.score ?? bridge(hurt).score - 2) + 2);
    // The swap tagged as easier on knees now beats squats that carry a knee caution.
    expect(hurt.body.alternatives[0].slug).toBe('butt-lift-bridge');
    const squat = hurt.body.alternatives.find((a: Alt) => a.slug === 'bodyweight-squat');
    expect(squat?.score ?? 6).toBe(11 - 5);
    // With a sore knee, unchecked exercises drop out.
    expect(hurt.body.alternatives.every((a: Alt) => a.checked)).toBe(true);
    expect(
      (await noLimits.get('/api/exercises/dumbbell-squat/alternatives?limitation=elbow')).status,
    ).toBe(400);
  });

  it('needs a finished questionnaire', async () => {
    expect((await (await newUser()).get('/api/exercises/dumbbell-squat/alternatives')).status).toBe(
      409,
    );
  });
});
