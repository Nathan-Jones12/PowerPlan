import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { corsOrigins, env } from './env.js';
import { errorHandler, notFound } from './lib/errors.js';
import { originCheck } from './lib/origin-check.js';
import { defaultRateLimits, type RateLimits } from './lib/rate-limit.js';
import { healthRouter } from './routes/health.js';
import { authRouter } from './routes/auth.js';
import { meRouter } from './routes/me.js';
import { profileRouter } from './routes/profile.js';
import { exercisesRouter } from './routes/exercises.js';
import { referenceRouter } from './routes/reference.js';
import { sessionsRouter } from './routes/sessions.js';
import { progressRouter } from './routes/progress.js';
import { metricsRouter } from './routes/metrics.js';
import { planDaysRouter, planExercisesRouter, plansRouter } from './routes/plans.js';

export type AppOptions = { rateLimits?: Partial<RateLimits> };

export function createApp(options: AppOptions = {}) {
  const app = express();
  const rateLimits = { ...defaultRateLimits, ...options.rateLimits };

  app.set('trust proxy', env.TRUST_PROXY);
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(cors({ origin: corsOrigins, credentials: true }));
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());
  app.use(originCheck(corsOrigins));

  app.use('/api/health', healthRouter);
  app.use('/api/auth', authRouter(rateLimits));
  app.use('/api/me', meRouter);
  app.use('/api/profile', profileRouter);
  app.use('/api/exercises', exercisesRouter);
  app.use('/api/plans', plansRouter);
  app.use('/api/plan-days', planDaysRouter);
  app.use('/api/plan-exercises', planExercisesRouter);
  app.use('/api/sessions', sessionsRouter);
  app.use('/api/progress', progressRouter);
  app.use('/api/metrics', metricsRouter);
  app.use('/api', referenceRouter); // /api/goals, /api/equipment, /api/limitations

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
