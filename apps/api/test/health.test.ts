import { afterAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { pool } from '../src/db.js';

const app = createApp();
afterAll(() => pool.end());

describe('GET /api/health', () => {
  it('reports the API and database as up', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok', db: 'up' });
  });
});

describe('errors', () => {
  it('returns 404 with { error } for unknown routes', async () => {
    const res = await request(app).get('/api/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'Not found' });
  });

  it('returns 400 for malformed JSON', async () => {
    const res = await request(app)
      .post('/api/health')
      .set('Content-Type', 'application/json')
      .send('{bad json');
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/JSON/);
  });
});

describe('reference data', () => {
  it('is seeded by migrations', async () => {
    const { rows } = await pool.query(`SELECT
      (SELECT count(*)::int FROM equipment) AS equipment,
      (SELECT count(*)::int FROM limitations) AS limitations,
      (SELECT count(*)::int FROM limitations WHERE requires_clearance) AS clearance,
      (SELECT count(*)::int FROM goal_templates) AS goals`);
    expect(rows[0]).toEqual({ equipment: 10, limitations: 8, clearance: 3, goals: 6 });
  });
});
