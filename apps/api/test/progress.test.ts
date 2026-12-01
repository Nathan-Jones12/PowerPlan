import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { createApp } from '../src/app.js';
import { pool } from '../src/db.js';

const app = createApp({ rateLimits: { registerPerHour: 1000 } });
afterAll(() => pool.end());

let squatId: number;

async function newUser() {
  const agent = request.agent(app);
  await agent.post('/api/auth/register').send({
    email: `progress-${randomUUID()}@example.com`,
    password: 'correct-horse-battery',
    acceptedDisclaimer: true,
  });
  await agent
    .put('/api/profile')
    .send({
      goal: 'strength',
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

/** A finished workout `daysAgo` days ago with the given squat sets. */
async function workout(
  agent: request.Agent,
  daysAgo: number,
  sets: { reps?: number; weightKg?: number; painFlag?: boolean }[],
  finish = true,
) {
  const id = (await agent.post('/api/sessions').send({})).body.session.id as string;
  for (const [i, s] of sets.entries())
    await agent
      .post(`/api/sessions/${id}/sets`)
      .send({ exerciseId: squatId, setNumber: i + 1, ...s })
      .expect(201);
  if (finish) await agent.patch(`/api/sessions/${id}`).send({ finish: true }).expect(200);
  await pool.query(
    `UPDATE workout_sessions SET started_at = now() - make_interval(days => $2),
            ended_at = CASE WHEN ended_at IS NULL THEN NULL ELSE now() - make_interval(days => $2) END
     WHERE id = $1`,
    [id, daysAgo],
  );
  return id;
}

beforeAll(async () => {
  const agent = await newUser();
  squatId = (await agent.get('/api/exercises/dumbbell-squat')).body.exercise.id;
});

describe('progress', () => {
  it('needs a signed-in user', async () => {
    expect((await request(app).get('/api/progress/summary')).status).toBe(401);
  });

  it('is empty for a new user', async () => {
    const res = await (await newUser()).get('/api/progress/summary?tz=UTC');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      streakWeeks: 0,
      workoutsThisWeek: 0,
      totalWorkouts: 0,
      lastWorkout: null,
      strengthExercises: [],
    });
    expect(res.body.weeklyVolume).toHaveLength(8);
  });

  it('summarises finished workouts only', async () => {
    const agent = await newUser();
    await workout(agent, 0, [
      { reps: 10, weightKg: 20 },
      { reps: 8, weightKg: 22 },
    ]);
    await workout(agent, 7, [{ reps: 10, weightKg: 18 }, { painFlag: true }]);
    await workout(agent, 0, [{ reps: 5, weightKg: 50 }], false); // still open: ignored

    const res = await agent.get('/api/progress/summary?tz=UTC');
    expect(res.body).toMatchObject({ totalWorkouts: 2, workoutsThisWeek: 1, streakWeeks: 2 });
    const weeks = res.body.weeklyVolume as { total: number; muscles: Record<string, number> }[];
    expect(weeks.at(-1)).toMatchObject({ total: 2, muscles: { quadriceps: 2 } });
    expect(weeks.at(-2)).toMatchObject({ total: 1 }); // the pain report isn't counted
    expect(res.body.strengthExercises).toEqual([
      expect.objectContaining({ id: squatId, slug: 'dumbbell-squat', workouts: 2 }),
    ]);
  });

  it('gives an estimated 1RM per workout for an exercise', async () => {
    const agent = await newUser();
    await workout(agent, 14, [{ reps: 10, weightKg: 20 }]);
    await workout(agent, 0, [{ reps: 8, weightKg: 25 }]);
    const res = await agent.get(`/api/progress/exercises/${squatId}?tz=UTC`);
    expect(res.status).toBe(200);
    expect(res.body.exercise.slug).toBe('dumbbell-squat');
    expect(res.body.points.map((p: { bestE1rmKg: number }) => p.bestE1rmKg)).toEqual([26.7, 31.7]);
  });

  it('only shows your own workouts', async () => {
    const owner = await newUser();
    await workout(owner, 0, [{ reps: 10, weightKg: 20 }]);
    const other = await newUser();
    expect((await other.get('/api/progress/summary')).body.totalWorkouts).toBe(0);
    expect((await other.get(`/api/progress/exercises/${squatId}`)).body.points).toEqual([]);
  });

  it('rejects an unknown time zone or exercise', async () => {
    const agent = await newUser();
    expect((await agent.get('/api/progress/summary?tz=Mars/Olympus')).status).toBe(400);
    expect((await agent.get('/api/progress/exercises/999999')).status).toBe(404);
    expect((await agent.get('/api/progress/exercises/abc')).status).toBe(404);
  });
});
