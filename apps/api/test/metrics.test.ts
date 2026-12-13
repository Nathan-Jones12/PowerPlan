import { afterAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { createApp } from '../src/app.js';
import { pool } from '../src/db.js';

const app = createApp({ rateLimits: { registerPerHour: 1000 } });
afterAll(() => pool.end());

async function newUser() {
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/register').send({
    email: `metrics-${randomUUID()}@example.com`,
    password: 'correct-horse-battery',
    acceptedDisclaimer: true,
  });
  expect(res.status).toBe(201);
  return agent;
}

const profile = {
  goal: 'general',
  experience: 'beginner',
  location: 'home',
  daysPerWeek: 3,
  sessionMinutes: 45,
  units: 'kg',
  readinessAnswers: [false, false, false, false, false, false, false],
};

describe('weight log', () => {
  it('needs a signed-in user', async () => {
    expect((await request(app).get('/api/metrics')).status).toBe(401);
    expect((await request(app).post('/api/metrics').send({})).status).toBe(401);
  });

  it('logs weigh-ins oldest first, one per day', async () => {
    const agent = await newUser();
    expect(
      (await agent.post('/api/metrics').send({ date: '2026-11-02', weightKg: 81.4 })).status,
    ).toBe(201);
    await agent.post('/api/metrics').send({ date: '2026-11-01', weightKg: 82 });
    // Same day again replaces the earlier entry.
    const again = await agent.post('/api/metrics').send({ date: '2026-11-02', weightKg: 81.15 });
    expect(again.body.entry).toMatchObject({ date: '2026-11-02', weightKg: 81.15 });

    const res = await agent.get('/api/metrics');
    expect(
      res.body.entries.map((e: { date: string; weightKg: number }) => [e.date, e.weightKg]),
    ).toEqual([
      ['2026-11-01', 82],
      ['2026-11-02', 81.15],
    ]);
  });

  it('rejects impossible weights and dates', async () => {
    const agent = await newUser();
    for (const body of [
      { date: '2026-11-01', weightKg: 5 },
      { date: '2026-11-01', weightKg: 900 },
      { date: '2026-11-01' },
      { date: '01/11/2026', weightKg: 80 },
      { date: '2026-02-31', weightKg: 80 },
      { date: '2999-01-01', weightKg: 80 },
    ])
      expect((await agent.post('/api/metrics').send(body)).status).toBe(400);
  });

  it('deletes only your own weigh-ins', async () => {
    const owner = await newUser();
    const other = await newUser();
    const { body } = await owner.post('/api/metrics').send({ date: '2026-11-03', weightKg: 70 });
    expect((await other.delete(`/api/metrics/${body.entry.id}`)).status).toBe(404);
    expect((await owner.delete('/api/metrics/not-a-uuid')).status).toBe(404);
    expect((await owner.delete(`/api/metrics/${body.entry.id}`)).status).toBe(204);
    expect((await owner.get('/api/metrics')).body.entries).toEqual([]);
  });
});

describe('height and latest weight on the profile', () => {
  it('saves height, keeps it when omitted, clears it with null', async () => {
    const agent = await newUser();
    let res = await agent.put('/api/profile').send({ ...profile, heightCm: 178.5 });
    expect(res.status).toBe(200);
    expect(res.body.profile.heightCm).toBe(178.5);
    expect(res.body.profile.latestWeight).toBeNull();

    res = await agent.put('/api/profile').send({ ...profile, readinessAnswers: undefined });
    expect(res.body.profile.heightCm).toBe(178.5);

    res = await agent.put('/api/profile').send({ ...profile, heightCm: null });
    expect(res.body.profile.heightCm).toBeNull();

    expect((await agent.put('/api/profile').send({ ...profile, heightCm: 20 })).status).toBe(400);
  });

  it('includes the most recent weigh-in', async () => {
    const agent = await newUser();
    await agent.put('/api/profile').send(profile);
    await agent.post('/api/metrics').send({ date: '2026-10-01', weightKg: 90 });
    await agent.post('/api/metrics').send({ date: '2026-11-01', weightKg: 88.5 });
    const res = await agent.get('/api/me');
    expect(res.body.profile.latestWeight).toMatchObject({ date: '2026-11-01', weightKg: 88.5 });
  });
});
