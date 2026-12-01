import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { createApp } from '../src/app.js';
import { pool } from '../src/db.js';

const app = createApp({ rateLimits: { registerPerHour: 1000 } });
afterAll(() => pool.end());

const ids: Record<string, number> = {};

async function newUser() {
  const agent = request.agent(app);
  await agent.post('/api/auth/register').send({
    email: `sessions-${randomUUID()}@example.com`,
    password: 'correct-horse-battery',
    acceptedDisclaimer: true,
  });
  await agent
    .put('/api/profile')
    .send({
      goal: 'build_muscle',
      experience: 'beginner',
      location: 'home',
      daysPerWeek: 3,
      sessionMinutes: 45,
      units: 'kg',
      readinessAnswers: [false, false, false, false, false, false, false],
    })
    .expect(200);
  return agent;
}

/** A user with a full-body plan whose first day has a bodyweight squat. */
async function userWithPlan() {
  const agent = await newUser();
  const plan = (await agent.post('/api/plans').send({ name: 'P', template: 'full_body' })).body
    .plan;
  const dayId = plan.days[0].id as string;
  await agent
    .post(`/api/plan-days/${dayId}/exercises`)
    .send({ exerciseId: ids['bodyweight-squat'] })
    .expect(201);
  return { agent, planId: plan.id as string, dayId };
}

async function start(agent: request.Agent, dayId?: string) {
  const res = await agent.post('/api/sessions').send(dayId ? { planDayId: dayId } : {});
  expect(res.status).toBe(201);
  return res.body.session.id as string;
}

const squatSet = (setNumber: number, extra: object = {}) => ({
  exerciseId: ids['bodyweight-squat'],
  setNumber,
  ...extra,
});

beforeAll(async () => {
  const agent = await newUser();
  ids['bodyweight-squat'] = (await agent.get('/api/exercises/bodyweight-squat')).body.exercise.id;
});

describe('sessions', () => {
  it('need a signed-in user', async () => {
    expect((await request(app).get('/api/sessions')).status).toBe(401);
    expect((await request(app).post('/api/sessions').send({})).status).toBe(401);
  });

  it('start for a plan day and come back with its exercises', async () => {
    const { agent, dayId } = await userWithPlan();
    const res = await agent.post('/api/sessions').send({ planDayId: dayId });
    expect(res.status).toBe(201);
    expect(res.body.session).toMatchObject({ planDayId: dayId, endedAt: null, effortRating: null });
    expect(res.body.session).not.toHaveProperty('userId');
    expect(res.body.day).toMatchObject({ id: dayId, name: 'Full body A', planName: 'P' });
    expect(res.body.day.exercises[0].exercise.slug).toBe('bodyweight-squat');
    expect(res.body.sets).toEqual([]);
  });

  it('can start without a plan', async () => {
    const res = await (await newUser()).post('/api/sessions').send({});
    expect(res.status).toBe(201);
    expect(res.body.day).toBeNull();
  });

  it('log sets, including a pain report, and delete one', async () => {
    const { agent, dayId } = await userWithPlan();
    const id = await start(agent, dayId);
    const log = (body: object) => agent.post(`/api/sessions/${id}/sets`).send(body);

    const first = await log(squatSet(1, { reps: 12 }));
    expect(first.status).toBe(201);
    await log(squatSet(2, { reps: 10, weightKg: 4.535923 })).expect(201); // 10 lb
    const hurt = await log(squatSet(3, { painFlag: true }));
    expect(hurt.status).toBe(201);
    expect(hurt.body.sets).toHaveLength(3);
    expect(hurt.body.sets[1]).toMatchObject({ reps: 10, weightKg: 4.54, painFlag: false });
    expect(hurt.body.sets[2]).toMatchObject({ reps: null, painFlag: true });

    const del = await agent.delete(`/api/sessions/${id}/sets/${first.body.setId}`);
    expect(del.status).toBe(200);
    expect(del.body.sets).toHaveLength(2);
  });

  it('reject sets without reps or time, and unknown exercises', async () => {
    const { agent, dayId } = await userWithPlan();
    const id = await start(agent, dayId);
    const log = (body: object) => agent.post(`/api/sessions/${id}/sets`).send(body);
    expect((await log(squatSet(1))).status).toBe(400);
    expect((await log({ exerciseId: 999999, setNumber: 1, reps: 5 })).status).toBe(400);
    expect((await log(squatSet(0, { reps: 5 }))).status).toBe(400);
  });

  it('finish with an effort rating and notes, then refuse new sets', async () => {
    const { agent, dayId } = await userWithPlan();
    const id = await start(agent, dayId);
    const res = await agent
      .patch(`/api/sessions/${id}`)
      .send({ finish: true, effortRating: 7, notes: 'Felt good' });
    expect(res.status).toBe(200);
    expect(res.body.session).toMatchObject({ effortRating: 7, notes: 'Felt good' });
    expect(res.body.session.endedAt).not.toBeNull();
    expect((await agent.patch(`/api/sessions/${id}`).send({ effortRating: 11 })).status).toBe(400);
    const late = await agent.post(`/api/sessions/${id}/sets`).send(squatSet(1, { reps: 5 }));
    expect(late.status).toBe(409);
  });

  it('list recent workouts with set and pain counts', async () => {
    const { agent, dayId } = await userWithPlan();
    const id = await start(agent, dayId);
    await agent
      .post(`/api/sessions/${id}/sets`)
      .send(squatSet(1, { reps: 10 }))
      .expect(201);
    await agent
      .post(`/api/sessions/${id}/sets`)
      .send(squatSet(2, { painFlag: true }))
      .expect(201);
    const res = await agent.get('/api/sessions');
    expect(res.body.sessions).toEqual([
      expect.objectContaining({ id, dayName: 'Full body A', setCount: 2, painCount: 1 }),
    ]);
  });

  it('feed pain reports into the plan check', async () => {
    const { agent, planId, dayId } = await userWithPlan();
    for (let i = 0; i < 2; i++) {
      const id = await start(agent, dayId);
      await agent
        .post(`/api/sessions/${id}/sets`)
        .send(squatSet(1, { painFlag: true }))
        .expect(201);
    }
    const check = await agent.get(`/api/plans/${planId}/check`);
    expect(check.body.findings).toContainEqual(expect.objectContaining({ rule: 'pain' }));
  });
});

describe('session ownership', () => {
  it('403 on another user’s day, session and sets; 404 for unknown ids', async () => {
    const { agent, dayId } = await userWithPlan();
    const id = await start(agent, dayId);
    const setId = (await agent.post(`/api/sessions/${id}/sets`).send(squatSet(1, { reps: 5 }))).body
      .setId;
    const other = await newUser();

    expect((await other.post('/api/sessions').send({ planDayId: dayId })).status).toBe(403);
    expect((await other.get(`/api/sessions/${id}`)).status).toBe(403);
    expect(
      (await other.post(`/api/sessions/${id}/sets`).send(squatSet(2, { reps: 5 }))).status,
    ).toBe(403);
    expect((await other.delete(`/api/sessions/${id}/sets/${setId}`)).status).toBe(403);
    expect((await other.patch(`/api/sessions/${id}`).send({ finish: true })).status).toBe(403);
    expect((await other.get('/api/sessions')).body.sessions).toEqual([]);

    expect((await agent.get(`/api/sessions/${randomUUID()}`)).status).toBe(404);
    expect((await agent.get('/api/sessions/nope')).status).toBe(404);
  });
});
