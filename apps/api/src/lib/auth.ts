import { hash, verify } from '@node-rs/argon2';
import { SignJWT, jwtVerify } from 'jose';
import type { CookieOptions, RequestHandler, Response } from 'express';
import { env, isProduction } from '../env.js';
import { query } from '../db.js';
import { HttpError } from './errors.js';

export const SESSION_COOKIE = 'pp_session';
const secret = new TextEncoder().encode(env.JWT_SECRET);
const sessionMs = env.SESSION_DAYS * 24 * 60 * 60 * 1000;

// argon2id with the library defaults (OWASP-recommended baseline).
export const hashPassword = (password: string) => hash(password);
export const verifyPassword = (passwordHash: string, password: string) =>
  verify(passwordHash, password).catch(() => false);

// Compared against when the email doesn't exist, so a login takes the same time either way.
let dummyHash: Promise<string> | undefined;
export const getDummyHash = () => (dummyHash ??= hashPassword('not-a-real-password-placeholder'));

export async function signSession(userId: string): Promise<string> {
  return new SignJWT({})
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime(new Date(Date.now() + sessionMs))
    .sign(secret);
}

export async function readSession(token: string | undefined): Promise<string | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret, { algorithms: ['HS256'] });
    return typeof payload.sub === 'string' ? payload.sub : null;
  } catch {
    return null;
  }
}

const cookieOptions: CookieOptions = {
  httpOnly: true,
  secure: isProduction,
  // The browser only ever talks to the web app's domain (it proxies /api), so Lax works and
  // blocks the cookie on cross-site form posts.
  sameSite: 'lax',
  path: '/',
};

export async function startSession(res: Response, userId: string) {
  res.cookie(SESSION_COOKIE, await signSession(userId), { ...cookieOptions, maxAge: sessionMs });
}

export function endSession(res: Response) {
  res.clearCookie(SESSION_COOKIE, cookieOptions);
}

/** 401 unless the request carries a valid session for a user that still exists. */
export const requireAuth: RequestHandler = async (req, res, next) => {
  const userId = await readSession(req.cookies?.[SESSION_COOKIE]);
  if (userId) {
    const { rowCount } = await query('SELECT 1 FROM users WHERE id = $1', [userId]);
    if (rowCount) {
      req.userId = userId;
      return next();
    }
  }
  if (req.cookies?.[SESSION_COOKIE]) endSession(res);
  next(new HttpError(401, 'Please sign in'));
};
