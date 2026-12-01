import 'dotenv/config';
import { z } from 'zod';

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  // Extra allowed origins, comma-separated. Same-domain requests (Vercel production and previews)
  // are always allowed, so this is only needed for local dev or a separate frontend domain.
  CORS_ORIGIN: z.string().default('http://localhost:3000'),
  // Proxy hops in front of the API (Vercel's edge = 1). Used for req.ip in login rate limits.
  TRUST_PROXY: z.coerce.number().int().min(0).default(1),
  SESSION_DAYS: z.coerce.number().int().min(1).max(30).default(7),
});

export type Env = z.infer<typeof EnvSchema>;

function loadEnv(): Env {
  const parsed = EnvSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Invalid environment variables:\n${issues.join('\n')}`);
  }
  return parsed.data;
}

export const env = loadEnv();
export const corsOrigins = env.CORS_ORIGIN.split(',')
  .map((o) => o.trim())
  .filter(Boolean);
export const isProduction = env.NODE_ENV === 'production';
