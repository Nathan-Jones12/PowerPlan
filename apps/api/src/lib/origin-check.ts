import type { RequestHandler } from 'express';
import { HttpError } from './errors.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * CSRF defence in depth (on top of SameSite=Lax cookies): browsers always send Origin on
 * state-changing requests, so reject any that come from a site we don't serve.
 *
 * Allowed: same-origin requests (the web app and API share one domain on Vercel, including
 * every preview deployment), origins listed in CORS_ORIGIN, and requests without an Origin
 * header (curl, server-to-server, tests).
 */
export function originCheck(allowed: string[]): RequestHandler {
  const set = new Set(allowed);
  return (req, _res, next) => {
    const origin = req.headers.origin;
    if (SAFE_METHODS.has(req.method) || !origin || set.has(origin)) return next();
    let originHost: string | null = null;
    try {
      originHost = new URL(origin).host;
    } catch {
      /* malformed Origin: fall through and block */
    }
    // req.host honours X-Forwarded-Host when 'trust proxy' is set (Express 5).
    if (originHost && originHost === req.host) return next();
    next(new HttpError(403, 'Request blocked: unexpected origin'));
  };
}
