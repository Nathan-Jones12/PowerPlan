import type { RequestHandler } from 'express';
import { HttpError } from './errors.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * CSRF defence in depth (on top of SameSite=Lax cookies): browsers always send Origin on
 * state-changing requests, so reject any that come from a site we don't serve.
 * Requests without Origin (curl, server-to-server, tests) are allowed.
 */
export function originCheck(allowed: string[]): RequestHandler {
  const set = new Set(allowed);
  return (req, _res, next) => {
    const origin = req.headers.origin;
    if (SAFE_METHODS.has(req.method) || !origin || set.has(origin)) return next();
    next(new HttpError(403, 'Request blocked: unexpected origin'));
  };
}
