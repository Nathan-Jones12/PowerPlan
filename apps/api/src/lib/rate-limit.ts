import { rateLimit, ipKeyGenerator } from 'express-rate-limit';

export type RateLimits = { loginPer15Min: number; registerPerHour: number };
export const defaultRateLimits: RateLimits = { loginPer15Min: 10, registerPerHour: 20 };

const message = (text: string) => ({ error: text });

export function loginLimiter(limit: number) {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    // Per IP *and* email, so one shared network (a school, a gym) doesn't lock everyone out.
    keyGenerator: (req) =>
      `${ipKeyGenerator(req.ip ?? '')}|${String(req.body?.email ?? '')
        .trim()
        .toLowerCase()}`,
    message: message('Too many sign-in attempts. Please wait 15 minutes and try again.'),
  });
}

export function registerLimiter(limit: number) {
  return rateLimit({
    windowMs: 60 * 60 * 1000,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: message('Too many accounts created from this network. Please try again later.'),
  });
}
