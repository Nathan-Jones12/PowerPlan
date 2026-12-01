import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { createApp } from '../src/app.js';
import { pool } from '../src/db.js';
import { MAX_DAYS } from '../src/routes/plans.js';

const app = createApp({ rateLimits: { registerPerHour: 1000 } });
afterAll(() => pool.end());

type PlanExercise = {
  id: string;
  position: number;
  sets: number;
  repsMin: number | null;
  repsMax: number | null;
  durationSecondsMin: number | null;
  durationSecondsMax: number | null;
  restSeconds: number;
  notes: string | null;
  exercise: { id: number; slug: string; warnings: { limitation: string }[] };
  fit: { visible: boolean; reason?: string } | null;
};
type Day = { id: string; dayIndex: number; name: string; exercises: PlanExercise[] };
type Plan = { id: string; name: string; goal: string; isActive: boolean; days: Day[] };

let limitations: Record<string, number>;
let equipment: Record<string, number>;
const exerciseIds: Record<string, number> = {};

async function newUser(options: { profile?: boolean; goal?: string; limitations?: string[] } = {}) {
  const agent = request.agent(app);
  await agent.post('/api/auth/register').send({
    email: `plans-${randomUUID()}@example.com`,
    password: 'correct-horse-battery',
    acceptedDisclaimer: true,
  });
  if (options.profile !== false) {
    const res = await agent.put('/api/profile').send({
      goal: options.goal ?? 'build_muscle',
      experience: 'beginner',
      location: 'home',
      daysPerWeek: 3,
      sessionMinutes: 45,
      units: 'kg',
      readinessAnswers: [false, false, false, false, false, false, false],
      equipmentIds: [equipment.dumbbells],
      limitations: (options.limitations ?? []).map((k) => ({ id: limitations[k] })),
    });
    expect(res.status).toBe(200);
  }
  return agent;
}

async function createPlan(agent: request.Agent, body: object = {}) {
  const res = await agent.post('/api/plans').send({ name: 'My plan', ...body });
  expect(res.status).toBe(201);
  return res.body.plan as Plan;
}

async function addExercise(agent: request.Agent, dayId: string, slug: string, extra = {}) {
  const res = await agent
    .post(`/api/plan-days/${dayId}/exercises`)
    .send({ exerciseId: exerciseIds[slug], ...extra });
  expect(res.status).toBe(201);
  const plan = res.body.plan as Plan;
  const item = plan.days.flatMap((d) => d.exercises).find((e) => e.id === res.body.planExerciseId);
  return { plan, item: item! };
}

beforeAll(async () => {
  const agent = request.agent(app);
  await agent.post('/api/auth/register').send({
    email: `plans-setup-${randomUUID()}@example.com`,
    password: 'correct-horse-battery',
    acceptedDisclaimer: true,
  });
  const lim = await agent.get('/api/limitations');
  limitations = Object.fromEntries(
    lim.body.limitations.map((l: { key: string; id: number }) => [l.key, l.id]),
  );
  const eq = await agent.get('/api/equipment');
  equipment = Object.fromEntries(
    eq.body.equipment.map((e: { name: string; id: number }) => [e.name, e.id]),
  );
  for (const slug of [
    'dumbbell-squat',
    'bodyweight-squat',
    'hamstring-stretch',
    'walking-treadmill',
  ]) {
    const res = await agent.get(`/api/exercises/${slug}`);
    expect(res.status).toBe(200);
    exerciseIds[slug] = res.body.exercise.id;
  }
});

describe('plans', () => {
  it('need a signed-in user', async () => {
    expect((await request(app).get('/api/plans')).status).toBe(401);
    expect((await request(app).post('/api/plans').send({ name: 'x' })).status).toBe(401);
  });

  it('need a profile first', async () => {
    const agent = await newUser({ profile: false });
    const res = await agent.post('/api/plans').send({ name: 'x' });
    expect(res.status).toBe(409);
  });

  it('start blank, with the goal from the profile', async () => {
    const plan = await createPlan(await newUser({ goal: 'strength' }));
    expect(plan).toMatchObject({ name: 'My plan', goal: 'strength', isActive: false, days: [] });
  });

  it('create empty named days from a split template', async () => {
    const agent = await newUser();
    const ppl = await createPlan(agent, { template: 'ppl', goal: 'general' });
    expect(ppl.goal).toBe('general');
    expect(ppl.days.map((d) => [d.dayIndex, d.name, d.exercises.length])).toEqual([
      [0, 'Push', 0],
      [1, 'Pull', 0],
      [2, 'Legs', 0],
    ]);
    const ul = await createPlan(agent, { template: 'upper_lower' });
    expect(ul.days).toHaveLength(4);
    expect((await createPlan(agent, { template: 'full_body' })).days).toHaveLength(3);
  });

  it('reject an unknown template or a missing name', async () => {
    const agent = await newUser();
    expect((await agent.post('/api/plans').send({ name: 'x', template: 'bro' })).status).toBe(400);
    expect((await agent.post('/api/plans').send({ name: '  ' })).status).toBe(400);
  });

  it('list only your own plans, with counts', async () => {
    const agent = await newUser();
    const plan = await createPlan(agent, { template: 'ppl' });
    await addExercise(agent, plan.days[0].id, 'dumbbell-squat');
    await createPlan(await newUser()); // someone else's
    const res = await agent.get('/api/plans');
    expect(res.status).toBe(200);
    expect(res.body.plans).toEqual([
      expect.objectContaining({
        id: plan.id,
        dayCount: 3,
        exerciseCount: 1,
        goalLabel: 'Build muscle',
      }),
    ]);
  });

  it('can be read, renamed, given a new goal and deleted', async () => {
    const agent = await newUser();
    const plan = await createPlan(agent);
    expect((await agent.get(`/api/plans/${plan.id}`)).body.plan.id).toBe(plan.id);

    const put = await agent.put(`/api/plans/${plan.id}`).send({ name: 'Summer', goal: 'lose_fat' });
    expect(put.status).toBe(200);
    expect(put.body.plan).toMatchObject({ name: 'Summer', goal: 'lose_fat' });
    expect((await agent.put(`/api/plans/${plan.id}`).send({})).status).toBe(400);

    expect((await agent.delete(`/api/plans/${plan.id}`)).status).toBe(204);
    expect((await agent.get(`/api/plans/${plan.id}`)).status).toBe(404);
  });

  it('404 for a malformed or unknown id', async () => {
    const agent = await newUser();
    expect((await agent.get('/api/plans/not-a-uuid')).status).toBe(404);
    expect((await agent.get(`/api/plans/${randomUUID()}`)).status).toBe(404);
    expect((await agent.patch(`/api/plan-days/${randomUUID()}`).send({ name: 'x' })).status).toBe(
      404,
    );
    expect((await agent.delete(`/api/plan-exercises/${randomUUID()}`)).status).toBe(404);
  });
});

describe('days', () => {
  it('are added at the end with a default name, up to the limit', async () => {
    const agent = await newUser();
    const plan = await createPlan(agent);
    const first = await agent.post(`/api/plans/${plan.id}/days`).send({});
    expect(first.status).toBe(201);
    expect(first.body.plan.days).toEqual([
      expect.objectContaining({ id: first.body.dayId, dayIndex: 0, name: 'Day 1' }),
    ]);
    const named = await agent.post(`/api/plans/${plan.id}/days`).send({ name: 'Legs' });
    expect(named.body.plan.days[1]).toMatchObject({ dayIndex: 1, name: 'Legs' });

    for (let i = 2; i < MAX_DAYS; i++)
      expect((await agent.post(`/api/plans/${plan.id}/days`).send({})).status).toBe(201);
    expect((await agent.post(`/api/plans/${plan.id}/days`).send({})).status).toBe(409);
  });

  it('can be renamed and moved', async () => {
    const agent = await newUser();
    const plan = await createPlan(agent, { template: 'ppl' });
    const legs = plan.days[2];
    const res = await agent
      .patch(`/api/plan-days/${legs.id}`)
      .send({ name: 'Leg day', dayIndex: 0 });
    expect(res.status).toBe(200);
    expect(res.body.plan.days.map((d: Day) => [d.dayIndex, d.name])).toEqual([
      [0, 'Leg day'],
      [1, 'Push'],
      [2, 'Pull'],
    ]);
  });

  it('close the gap when one is deleted', async () => {
    const agent = await newUser();
    const plan = await createPlan(agent, { template: 'upper_lower' });
    await addExercise(agent, plan.days[1].id, 'dumbbell-squat');
    const res = await agent.delete(`/api/plan-days/${plan.days[1].id}`);
    expect(res.status).toBe(200);
    expect(res.body.plan.days.map((d: Day) => [d.dayIndex, d.name])).toEqual([
      [0, 'Upper A'],
      [1, 'Upper B'],
      [2, 'Lower B'],
    ]);
  });
});

describe('plan exercises', () => {
  it("are pre-filled from the plan's goal", async () => {
    const agent = await newUser({ goal: 'build_muscle' });
    const plan = await createPlan(agent, { template: 'full_body' });
    const day = plan.days[0].id;
    const { item: squat } = await addExercise(agent, day, 'dumbbell-squat');
    expect(squat).toMatchObject({
      position: 0,
      sets: 3,
      repsMin: 8,
      repsMax: 12,
      durationSecondsMin: null,
      restSeconds: 75,
      notes: null,
      exercise: { slug: 'dumbbell-squat' },
      fit: { visible: true },
    });
    const { item: stretch } = await addExercise(agent, day, 'hamstring-stretch');
    expect(stretch).toMatchObject({
      position: 1,
      repsMin: null,
      durationSecondsMin: 30,
      durationSecondsMax: 60,
    });
    const { item: walk } = await addExercise(agent, day, 'walking-treadmill');
    expect(walk).toMatchObject({ sets: 1, durationSecondsMin: 600, durationSecondsMax: 1200 });
  });

  it('use the plan goal, not the profile goal', async () => {
    const agent = await newUser({ goal: 'build_muscle' });
    const plan = await createPlan(agent, { template: 'full_body', goal: 'strength' });
    const { item } = await addExercise(agent, plan.days[0].id, 'dumbbell-squat');
    expect(item).toMatchObject({ repsMin: 3, repsMax: 6, restSeconds: 150 });
  });

  it("show the user's warnings and whether it fits", async () => {
    const agent = await newUser({ limitations: ['knee'] });
    const plan = await createPlan(agent, { template: 'full_body' });
    const { item } = await addExercise(agent, plan.days[0].id, 'dumbbell-squat');
    expect(item.exercise.warnings.map((w) => w.limitation)).toContain('knee');
    // Treadmill: this user has no cardio machine.
    const { item: walk } = await addExercise(agent, plan.days[0].id, 'walking-treadmill');
    expect(walk.fit).toEqual({ visible: false, reason: 'equipment' });
  });

  it('accept overrides and reject nonsense numbers', async () => {
    const agent = await newUser();
    const plan = await createPlan(agent, { template: 'full_body' });
    const day = plan.days[0].id;
    const { item } = await addExercise(agent, day, 'dumbbell-squat', {
      sets: 5,
      notes: 'Slow down',
    });
    expect(item).toMatchObject({ sets: 5, notes: 'Slow down', repsMin: 8 });
    // A hold time instead of reps switches it over.
    const { item: held } = await addExercise(agent, day, 'bodyweight-squat', {
      durationSecondsMin: 20,
      durationSecondsMax: 40,
    });
    expect(held).toMatchObject({ repsMin: null, repsMax: null, durationSecondsMin: 20 });

    const post = (body: object) =>
      agent
        .post(`/api/plan-days/${day}/exercises`)
        .send({ exerciseId: exerciseIds['dumbbell-squat'], ...body });
    expect((await post({ sets: 0 })).status).toBe(400);
    expect((await post({ repsMin: 12, repsMax: 8 })).status).toBe(400);
    expect((await post({ repsMin: 8, repsMax: null })).status).toBe(400);
    expect((await post({ exerciseId: 999999 })).status).toBe(400);
  });

  it('can be edited, moved, swapped and deleted', async () => {
    const agent = await newUser();
    const plan = await createPlan(agent, { template: 'full_body' });
    const day = plan.days[0].id;
    const { item: a } = await addExercise(agent, day, 'dumbbell-squat');
    const { item: b } = await addExercise(agent, day, 'bodyweight-squat');
    const { item: c } = await addExercise(agent, day, 'hamstring-stretch');

    let res = await agent
      .patch(`/api/plan-exercises/${a.id}`)
      .send({ repsMin: 10, repsMax: 15, restSeconds: 90 });
    expect(res.status).toBe(200);
    const edited = (res.body.plan as Plan).days[0].exercises[0];
    expect(edited).toMatchObject({ id: a.id, repsMin: 10, repsMax: 15, restSeconds: 90, sets: 3 });

    res = await agent.patch(`/api/plan-exercises/${c.id}`).send({ position: 0 });
    expect((res.body.plan as Plan).days[0].exercises.map((e) => [e.position, e.id])).toEqual([
      [0, c.id],
      [1, a.id],
      [2, b.id],
    ]);

    // Same kind of exercise: numbers stay. Strength → stretch: re-filled with a hold time.
    res = await agent
      .patch(`/api/plan-exercises/${a.id}`)
      .send({ exerciseId: exerciseIds['bodyweight-squat'] });
    expect((res.body.plan as Plan).days[0].exercises[1]).toMatchObject({
      exercise: { slug: 'bodyweight-squat' },
      repsMin: 10,
    });
    res = await agent
      .patch(`/api/plan-exercises/${b.id}`)
      .send({ exerciseId: exerciseIds['hamstring-stretch'] });
    expect((res.body.plan as Plan).days[0].exercises[2]).toMatchObject({
      repsMin: null,
      durationSecondsMin: 30,
    });

    res = await agent.delete(`/api/plan-exercises/${c.id}`);
    expect(res.status).toBe(200);
    expect((res.body.plan as Plan).days[0].exercises.map((e) => [e.position, e.id])).toEqual([
      [0, a.id],
      [1, b.id],
    ]);
  });
});

describe('ownership', () => {
  let ownerPlan: Plan;
  let ownerExercise: PlanExercise;
  let other: request.Agent;

  beforeAll(async () => {
    const owner = await newUser();
    ownerPlan = await createPlan(owner, { template: 'ppl' });
    ownerExercise = (await addExercise(owner, ownerPlan.days[0].id, 'dumbbell-squat')).item;
    other = await newUser();
  });

  it("403 on someone else's plan", async () => {
    const url = `/api/plans/${ownerPlan.id}`;
    expect((await other.get(url)).status).toBe(403);
    expect((await other.put(url).send({ name: 'Mine now' })).status).toBe(403);
    expect((await other.post(`${url}/days`).send({})).status).toBe(403);
    expect((await other.delete(url)).status).toBe(403);
  });

  it("403 on someone else's day", async () => {
    const url = `/api/plan-days/${ownerPlan.days[0].id}`;
    expect((await other.patch(url).send({ name: 'Mine now' })).status).toBe(403);
    expect(
      (await other.post(`${url}/exercises`).send({ exerciseId: exerciseIds['dumbbell-squat'] }))
        .status,
    ).toBe(403);
    expect((await other.delete(url)).status).toBe(403);
  });

  it("403 on someone else's plan exercise", async () => {
    const url = `/api/plan-exercises/${ownerExercise.id}`;
    expect((await other.patch(url).send({ sets: 1 })).status).toBe(403);
    expect((await other.delete(url)).status).toBe(403);
  });

  it('leave the owner’s plan untouched', async () => {
    const { rows } = await pool.query(
      `SELECT p.name, count(DISTINCT d.id)::int AS days, count(pe.id)::int AS exercises
       FROM plans p JOIN plan_days d ON d.plan_id = p.id
       LEFT JOIN plan_exercises pe ON pe.plan_day_id = d.id WHERE p.id = $1 GROUP BY p.name`,
      [ownerPlan.id],
    );
    expect(rows[0]).toEqual({ name: 'My plan', days: 3, exercises: 1 });
  });
});

describe('check and activation', () => {
  type Check = {
    findings: { rule: string; severity: string; message: string; planExerciseId?: string }[];
    days: { dayId: string; minutes: number }[];
    needsRiskAcknowledgement: boolean;
  };

  it("checks a plan against the user's limitations and session length", async () => {
    const agent = await newUser({ limitations: ['knee'] });
    const plan = await createPlan(agent, { template: 'full_body' });
    const { item } = await addExercise(agent, plan.days[0].id, 'dumbbell-squat');
    const res = await agent.get(`/api/plans/${plan.id}/check`);
    expect(res.status).toBe(200);
    const check = res.body as Check;
    expect(check.needsRiskAcknowledgement).toBe(false);
    // 3 × (40 s + 75 s) ≈ 6 minutes; the other two days are empty.
    expect(check.days.map((d) => d.minutes)).toEqual([6, 0, 0]);
    expect(check.findings).toContainEqual(
      expect.objectContaining({ rule: 'limitation', planExerciseId: item.id }),
    );
    expect(check.findings).toContainEqual(expect.objectContaining({ rule: 'muscle_not_trained' }));
    // Full body B and C are still empty.
    expect(check.findings.filter((f) => f.rule === 'empty_day')).toHaveLength(2);
  });

  it('refuses to activate an empty plan', async () => {
    const agent = await newUser();
    const plan = await createPlan(agent, { template: 'ppl' });
    const res = await agent.post(`/api/plans/${plan.id}/activate`);
    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/add some exercises/i);
  });

  it("needs the health notice accepted while a doctor's OK is pending, and records it", async () => {
    const agent = await newUser({ limitations: ['pregnancy'] });
    const plan = await createPlan(agent, { template: 'full_body' });
    await addExercise(agent, plan.days[0].id, 'bodyweight-squat');

    const check = (await agent.get(`/api/plans/${plan.id}/check`)).body as Check;
    expect(check.needsRiskAcknowledgement).toBe(true);
    expect(check.findings[0]).toMatchObject({ rule: 'clearance', severity: 'doctor' });
    const refused = await agent.post(`/api/plans/${plan.id}/activate`).send({});
    expect(refused.status).toBe(409);
    expect(refused.body.error).toContain('health notice');

    const ok = await agent.post(`/api/plans/${plan.id}/activate`).send({ acknowledgeRisk: true });
    expect(ok.status).toBe(200);
    expect(ok.body.plan.isActive).toBe(true);
    const { rows } = await pool.query('SELECT risk_acknowledged_at FROM plans WHERE id = $1', [
      plan.id,
    ]);
    expect(rows[0].risk_acknowledged_at).toBeInstanceOf(Date);
  });

  it('needs no notice once the clearance is confirmed', async () => {
    const agent = await newUser({ limitations: ['pregnancy'] });
    await agent
      .put('/api/profile/limitations')
      .send({ limitations: [{ id: limitations.pregnancy, clearanceConfirmed: true }] })
      .expect(200);
    const plan = await createPlan(agent, { template: 'full_body' });
    await addExercise(agent, plan.days[0].id, 'bodyweight-squat');
    const check = (await agent.get(`/api/plans/${plan.id}/check`)).body as Check;
    expect(check.needsRiskAcknowledgement).toBe(false);
    expect((await agent.post(`/api/plans/${plan.id}/activate`)).status).toBe(200);
  });

  it('keeps one active plan at a time, and can deactivate', async () => {
    const agent = await newUser();
    const first = await createPlan(agent, { template: 'full_body' });
    const second = await createPlan(agent, { template: 'full_body' });
    await addExercise(agent, first.days[0].id, 'bodyweight-squat');
    await addExercise(agent, second.days[0].id, 'bodyweight-squat');

    await agent.post(`/api/plans/${first.id}/activate`).expect(200);
    await agent.post(`/api/plans/${second.id}/activate`).expect(200);
    const list = (await agent.get('/api/plans')).body.plans as { id: string; isActive: boolean }[];
    expect(list.filter((p) => p.isActive).map((p) => p.id)).toEqual([second.id]);

    const off = await agent.post(`/api/plans/${second.id}/deactivate`);
    expect(off.body.plan.isActive).toBe(false);
  });

  it("403 on someone else's check, activate and deactivate", async () => {
    const owner = await newUser();
    const plan = await createPlan(owner, { template: 'full_body' });
    await addExercise(owner, plan.days[0].id, 'bodyweight-squat');
    const other = await newUser();
    expect((await other.get(`/api/plans/${plan.id}/check`)).status).toBe(403);
    expect((await other.post(`/api/plans/${plan.id}/activate`)).status).toBe(403);
    expect((await other.post(`/api/plans/${plan.id}/deactivate`)).status).toBe(403);
  });
});
