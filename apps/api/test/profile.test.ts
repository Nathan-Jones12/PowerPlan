import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { createApp } from '../src/app.js';
import { pool } from '../src/db.js';

const app = createApp({ rateLimits: { registerPerHour: 1000 } });
afterAll(() => pool.end());

async function newUser() {
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/register').send({
    email: `profile-${randomUUID()}@example.com`,
    password: 'correct-horse-battery',
    acceptedDisclaimer: true,
  });
  expect(res.status).toBe(201);
  return agent;
}

const NO = [false, false, false, false, false, false, false];
const answers = {
  goal: 'build_muscle',
  experience: 'beginner',
  location: 'home',
  daysPerWeek: 3,
  sessionMinutes: 45,
  units: 'kg',
  readinessAnswers: NO,
};

let equipment: Record<string, number>;
let limitations: Record<string, { id: number; requiresClearance: boolean }>;

beforeAll(async () => {
  const agent = await newUser();
  const eq = await agent.get('/api/equipment');
  equipment = Object.fromEntries(
    eq.body.equipment.map((e: { id: number; name: string }) => [e.name, e.id]),
  );
  const lim = await agent.get('/api/limitations');
  limitations = Object.fromEntries(
    lim.body.limitations.map((l: { key: string; id: number; requiresClearance: boolean }) => [
      l.key,
      l,
    ]),
  );
});

describe('reference lists', () => {
  it('need a signed-in user', async () => {
    for (const path of ['/api/goals', '/api/equipment', '/api/limitations'])
      expect((await request(app).get(path)).status).toBe(401);
  });

  it('lists goals in questionnaire order with suggested ranges', async () => {
    const res = await (await newUser()).get('/api/goals');
    expect(res.body.goals.map((g: { key: string }) => g.key)).toEqual([
      'build_muscle',
      'strength',
      'lose_fat',
      'endurance',
      'general',
      'mobility',
    ]);
    const muscle = res.body.goals[0];
    expect(muscle).toMatchObject({
      label: 'Build muscle',
      sets: { min: 3, max: 4 },
      reps: { min: 8, max: 12 },
    });
    const mobility = res.body.goals.find((g: { key: string }) => g.key === 'mobility');
    expect(mobility).toMatchObject({ reps: null, holdSeconds: { min: 30, max: 60 } });
  });

  it('hides non-selectable equipment and flags clearance limitations', () => {
    expect(equipment).toHaveProperty('dumbbells');
    expect(equipment).not.toHaveProperty('specialty');
    expect(Object.keys(limitations)).toHaveLength(8);
    const needClearance = Object.values(limitations).filter((l) => l.requiresClearance);
    expect(needClearance).toHaveLength(3);
  });

  it('still answers 404 for unknown API paths', async () => {
    expect((await request(app).get('/api/nope')).status).toBe(404);
  });
});

describe('PUT /api/profile', () => {
  it('saves the whole questionnaire in one request', async () => {
    const agent = await newUser();
    expect((await agent.get('/api/me')).body.profile).toBeNull();

    const res = await agent.put('/api/profile').send({
      ...answers,
      equipmentIds: [equipment.dumbbells, equipment['resistance bands']],
      limitations: [{ id: limitations.knee.id, severity: 2 }],
    });
    expect(res.status).toBe(200);
    expect(res.body.profile).toMatchObject({
      goal: 'build_muscle',
      units: 'kg',
      readinessFlagged: false,
      clearancePending: [],
      limitations: [{ key: 'knee', severity: 2, clearanceConfirmedAt: null }],
    });
    // Bodyweight is always included.
    expect(res.body.profile.equipmentIds.sort()).toEqual(
      [equipment.bodyweight, equipment.dumbbells, equipment['resistance bands']].sort(),
    );
    expect(res.body.profile.readinessAnsweredAt).not.toBeNull();

    const me = await agent.get('/api/me');
    expect(me.body.profile).toEqual(res.body.profile);
  });

  it('requires the readiness answers on the first save, but not on later edits', async () => {
    const agent = await newUser();
    const { readinessAnswers: _omit, ...withoutReadiness } = answers;
    const first = await agent.put('/api/profile').send(withoutReadiness);
    expect(first.status).toBe(400);
    expect(first.body.error).toMatch(/readiness/);

    await agent.put('/api/profile').send(answers);
    const edit = await agent.put('/api/profile').send({ ...withoutReadiness, daysPerWeek: 5 });
    expect(edit.status).toBe(200);
    expect(edit.body.profile).toMatchObject({ daysPerWeek: 5, readinessFlagged: false });
  });

  it('flags readiness when any answer is yes, and stores only the flag', async () => {
    const agent = await newUser();
    const res = await agent
      .put('/api/profile')
      .send({ ...answers, readinessAnswers: [false, false, true, false, false, false, false] });
    expect(res.body.profile.readinessFlagged).toBe(true);
  });

  it('rejects invalid answers with a readable message', async () => {
    const agent = await newUser();
    const cases = [
      { ...answers, goal: 'fly' },
      { ...answers, daysPerWeek: 8 },
      { ...answers, sessionMinutes: 5 },
      { ...answers, units: 'stone' },
      { ...answers, readinessAnswers: [false] },
      { ...answers, equipmentIds: [999999] },
      { ...answers, limitations: [{ id: 999999 }] },
      { ...answers, equipmentIds: [1, 1] },
    ];
    for (const body of cases) {
      const res = await agent.put('/api/profile').send(body);
      expect(res.status, JSON.stringify(body)).toBe(400);
      expect(res.body.error).toEqual(expect.any(String));
    }
    // Nothing was half-saved by the failed attempts.
    expect((await agent.get('/api/me')).body.profile).toBeNull();
  });

  it('needs a signed-in user', async () => {
    expect((await request(app).put('/api/profile').send(answers)).status).toBe(401);
  });
});

describe('clearance confirmation', () => {
  it('lists clearance limitations as pending until confirmed, and keeps the first confirmation date', async () => {
    const agent = await newUser();
    const pregnancy = limitations.pregnancy.id;
    const pending = await agent
      .put('/api/profile')
      .send({ ...answers, limitations: [{ id: pregnancy }] });
    expect(pending.body.profile.clearancePending).toEqual(['pregnancy']);

    const confirmed = await agent
      .put('/api/profile/limitations')
      .send({ limitations: [{ id: pregnancy, clearanceConfirmed: true }] });
    expect(confirmed.status).toBe(200);
    expect(confirmed.body.profile.clearancePending).toEqual([]);
    const firstDate = confirmed.body.profile.limitations[0].clearanceConfirmedAt;
    expect(firstDate).not.toBeNull();

    // Re-saving (e.g. adding another limitation) keeps the original confirmation date.
    const again = await agent.put('/api/profile/limitations').send({
      limitations: [{ id: pregnancy, clearanceConfirmed: true }, { id: limitations.wrist.id }],
    });
    const preg = again.body.profile.limitations.find((l: { key: string }) => l.key === 'pregnancy');
    expect(preg.clearanceConfirmedAt).toBe(firstDate);

    // Un-confirming clears it.
    const undone = await agent
      .put('/api/profile/limitations')
      .send({ limitations: [{ id: pregnancy, clearanceConfirmed: false }] });
    expect(undone.body.profile.clearancePending).toEqual(['pregnancy']);
  });

  it('ignores a clearance confirmation on limitations that do not need one', async () => {
    const agent = await newUser();
    const res = await agent
      .put('/api/profile')
      .send({ ...answers, limitations: [{ id: limitations.knee.id, clearanceConfirmed: true }] });
    expect(res.body.profile.limitations[0].clearanceConfirmedAt).toBeNull();
  });
});

describe('PUT /api/profile/equipment and /limitations', () => {
  it('need a finished questionnaire first', async () => {
    const agent = await newUser();
    expect((await agent.put('/api/profile/equipment').send({ equipmentIds: [] })).status).toBe(409);
    expect((await agent.put('/api/profile/limitations').send({ limitations: [] })).status).toBe(
      409,
    );
  });

  it('replace the lists and only touch the signed-in user', async () => {
    const alice = await newUser();
    const bob = await newUser();
    await alice.put('/api/profile').send({ ...answers, equipmentIds: [equipment.barbell] });
    await bob.put('/api/profile').send({ ...answers, equipmentIds: [equipment.kettlebell] });

    const res = await alice.put('/api/profile/equipment').send({ equipmentIds: [] });
    expect(res.body.profile.equipmentIds).toEqual([equipment.bodyweight]);

    const bobs = (await bob.get('/api/me')).body.profile.equipmentIds;
    expect(bobs.sort()).toEqual([equipment.bodyweight, equipment.kettlebell].sort());
  });
});
