import { afterAll, expect, it } from 'vitest';
import request from 'supertest';
import app from '../src/index.js';
import { pool } from '../src/db.js';

afterAll(() => pool.end());

it('the Vercel entry point default-exports a working Express app', async () => {
  const res = await request(app).get('/api/health');
  expect(res.status).toBe(200);
  expect(res.body.status).toBe('ok');
});
