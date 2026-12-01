#!/usr/bin/env node
/**
 * End-to-end smoke test of the demo flow against a running PowerPlan (production by default).
 * Creates a throwaway account, walks the whole flow through the API, and deletes the account
 * at the end, even if a step fails.
 *
 *   node scripts/smoke-test.mjs                          # https://powerplan-one.vercel.app
 *   node scripts/smoke-test.mjs http://localhost:3000    # local web app (proxies /api)
 *
 * Flow: health → sign up → questionnaire (knee pain + a condition needing a doctor's OK) →
 * filtered library → exercise + "this hurt" swaps → plan from a template → plan check → swap →
 * activate (health notice) → workout with a pain report → finish → progress → delete account.
 * Exits 1 if any step fails. Also handy to warm up the functions and Neon before a demo.
 */
import { randomUUID } from 'node:crypto';

const BASE = (process.argv[2] ?? 'https://powerplan-one.vercel.app').replace(/\/$/, '');
const PASSWORD = `smoke-${randomUUID()}`;
let cookie = '';
let failures = 0;
let signedUp = false;

async function call(method, path, body) {
  const headers = { Origin: BASE };
  if (cookie) headers.Cookie = cookie;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(BASE + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const set = res.headers.getSetCookie?.() ?? [];
  for (const c of set) if (c.startsWith('pp_session=')) cookie = c.split(';')[0];
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    // not JSON
  }
  return { status: res.status, body: json };
}

function expectStatus(res, status, what) {
  if (res.status !== status)
    throw new Error(`${what}: expected ${status}, got ${res.status} ${JSON.stringify(res.body)}`);
  return res.body;
}

async function step(name, fn) {
  const started = Date.now();
  try {
    const note = await fn();
    console.log(`  PASS  ${name} (${Date.now() - started} ms)${note ? `  ${note}` : ''}`);
  } catch (e) {
    failures++;
    console.log(`  FAIL  ${name} (${Date.now() - started} ms)\n        ${e.message}`);
    throw e;
  }
}

const ctx = {};
console.log(`Smoke test against ${BASE}\n`);

try {
  await step('API and database are up', async () => {
    const h = expectStatus(await call('GET', '/api/health'), 200, 'health');
    if (h.db !== 'up') throw new Error(`database is ${h.db}`);
  });

  await step('Sign up', async () => {
    expectStatus(
      await call('POST', '/api/auth/register', {
        email: `smoke-${randomUUID()}@example.com`,
        password: PASSWORD,
        acceptedDisclaimer: true,
      }),
      201,
      'register',
    );
    signedUp = true;
  });

  await step('Questionnaire with knee pain and a heart condition', async () => {
    const eq = expectStatus(await call('GET', '/api/equipment'), 200, 'equipment').equipment;
    const lim = expectStatus(await call('GET', '/api/limitations'), 200, 'limitations').limitations;
    const id = (list, key, field) => list.find((x) => x[field] === key)?.id;
    const profile = expectStatus(
      await call('PUT', '/api/profile', {
        goal: 'build_muscle',
        experience: 'beginner',
        location: 'home',
        daysPerWeek: 3,
        sessionMinutes: 45,
        units: 'kg',
        readinessAnswers: [false, false, false, false, false, false, false],
        equipmentIds: [id(eq, 'dumbbells', 'name'), id(eq, 'bench', 'name')],
        limitations: [{ id: id(lim, 'knee', 'key') }, { id: id(lim, 'heart', 'key') }],
      }),
      200,
      'profile',
    ).profile;
    if (!profile.clearancePending.length) throw new Error('expected a pending clearance');
    return `clearance pending: ${profile.clearancePending.join(', ')}`;
  });

  await step('Filtered library ("For me")', async () => {
    const list = expectStatus(
      await call('GET', '/api/exercises?forMe=true&limit=100'),
      200,
      'library',
    );
    if (list.total < 10) throw new Error(`only ${list.total} exercises for this user`);
    ctx.library = list.exercises;
    return `${list.total} shown, hidden ${JSON.stringify(list.hidden)}`;
  });

  await step('Exercise detail and "this hurt" swaps for the knee', async () => {
    const d = expectStatus(await call('GET', '/api/exercises/dumbbell-squat'), 200, 'detail');
    if (!d.exercise.instructions.length) throw new Error('no instructions');
    const alts = expectStatus(
      await call('GET', '/api/exercises/dumbbell-squat/alternatives?limitation=knee'),
      200,
      'alternatives',
    );
    if (!alts.alternatives.length) throw new Error('no swaps');
    return `first swap: ${alts.alternatives[0].name}`;
  });

  await step('Plan from the full-body template with 3 exercises', async () => {
    const plan = expectStatus(
      await call('POST', '/api/plans', { name: 'Smoke test', template: 'full_body' }),
      201,
      'create plan',
    ).plan;
    ctx.planId = plan.id;
    ctx.dayId = plan.days[0].id;
    const pick = (muscles) =>
      ctx.library.find((e) => e.category === 'strength' && muscles.includes(e.primaryMuscle));
    const chosen = [
      ctx.library.find((e) => e.slug === 'dumbbell-squat') ?? pick(['quadriceps']),
      pick(['chest']),
      pick(['lats', 'middle back']),
    ].filter(Boolean);
    for (const ex of chosen) {
      const r = expectStatus(
        await call('POST', `/api/plan-days/${ctx.dayId}/exercises`, { exerciseId: ex.id }),
        201,
        `add ${ex.slug}`,
      );
      ctx.plan = r.plan;
    }
    const first = ctx.plan.days[0].exercises[0];
    return `${chosen.map((e) => e.name).join(', ')}; first pre-filled ${first.sets}×${first.repsMin}-${first.repsMax}`;
  });

  await step('Plan check', async () => {
    const c = expectStatus(await call('GET', `/api/plans/${ctx.planId}/check`), 200, 'check');
    if (!c.needsRiskAcknowledgement) throw new Error('expected the health notice to be needed');
    return c.findings.map((f) => f.rule).join(', ');
  });

  await step('Swap an exercise from its ranked alternatives', async () => {
    const item = ctx.plan.days[0].exercises[0];
    const alts = expectStatus(
      await call('GET', `/api/exercises/${item.exercise.id}/alternatives?planDayId=${ctx.dayId}`),
      200,
      'alternatives',
    ).alternatives;
    if (!alts.length) throw new Error('no swaps');
    const r = expectStatus(
      await call('PATCH', `/api/plan-exercises/${item.id}`, { exerciseId: alts[0].id }),
      200,
      'swap',
    );
    ctx.plan = r.plan;
    return `${item.exercise.name} → ${alts[0].name}`;
  });

  await step('Activate: refused without the health notice, then accepted', async () => {
    expectStatus(await call('POST', `/api/plans/${ctx.planId}/activate`, {}), 409, 'no notice');
    const r = expectStatus(
      await call('POST', `/api/plans/${ctx.planId}/activate`, { acknowledgeRisk: true }),
      200,
      'activate',
    );
    if (!r.plan.isActive) throw new Error('plan not active');
  });

  await step('Workout: 2 weighted sets, a pain report, finish', async () => {
    const s = expectStatus(
      await call('POST', '/api/sessions', { planDayId: ctx.dayId }),
      201,
      'start',
    );
    const id = s.session.id;
    const ex = s.day.exercises[0].exercise;
    ctx.loggedExerciseId = ex.id;
    for (const [n, body] of [
      [1, { reps: 10, weightKg: 10 }],
      [2, { reps: 8, weightKg: 12 }],
      [3, { painFlag: true }],
    ])
      expectStatus(
        await call('POST', `/api/sessions/${id}/sets`, {
          exerciseId: ex.id,
          setNumber: n,
          ...body,
        }),
        201,
        `set ${n}`,
      );
    const done = expectStatus(
      await call('PATCH', `/api/sessions/${id}`, { finish: true, effortRating: 7, notes: 'Smoke' }),
      200,
      'finish',
    );
    if (!done.session.endedAt) throw new Error('not finished');
    return `${ex.name}, ${done.sets.length} sets`;
  });

  await step('Progress shows the workout', async () => {
    const p = expectStatus(
      await call('GET', '/api/progress/summary?tz=Europe/London'),
      200,
      'summary',
    );
    if (p.totalWorkouts !== 1 || p.workoutsThisWeek !== 1)
      throw new Error(`expected 1 workout, got ${JSON.stringify(p)}`);
    const e = expectStatus(
      await call('GET', `/api/progress/exercises/${ctx.loggedExerciseId}?tz=Europe/London`),
      200,
      'exercise progress',
    );
    if (e.points.length !== 1) throw new Error('expected one point');
    return `streak ${p.streakWeeks} week(s), est. 1RM ${e.points[0].bestE1rmKg} kg`;
  });
} catch {
  // reported by step(); fall through to clean-up
} finally {
  if (signedUp) {
    try {
      const r = await call('DELETE', '/api/me', { password: PASSWORD });
      console.log(
        r.status === 204
          ? '  PASS  Delete the test account'
          : `  FAIL  Delete the test account (${r.status})`,
      );
      if (r.status !== 204) failures++;
    } catch (e) {
      failures++;
      console.log(`  FAIL  Delete the test account\n        ${e.message}`);
    }
  }
}

// The web pages: signed out, the app pages should send you to /login, the public ones load.
for (const [path, expected] of [
  ['/', 200],
  ['/login', 200],
  ['/signup', 200],
  ['/dashboard', 307],
  ['/workout', 307],
]) {
  const res = await fetch(BASE + path, { redirect: 'manual' });
  const ok = res.status === expected;
  if (!ok) failures++;
  console.log(
    `  ${ok ? 'PASS' : 'FAIL'}  GET ${path} → ${res.status}${ok ? '' : ` (expected ${expected})`}`,
  );
}

console.log(failures ? `\n${failures} check(s) failed.` : '\nAll checks passed.');
process.exit(failures ? 1 : 0);
