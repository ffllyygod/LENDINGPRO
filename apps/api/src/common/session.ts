import { createHash, randomBytes } from 'node:crypto';
import type { Request, Response } from 'express';

const COOKIE = 'lp_session';
const TOKEN = /^[\w-]{43}$/; // 32 random bytes in base64url
const NINETY_DAYS = 90 * 24 * 60 * 60 * 1000;

const digestOf = (token: string) => createHash('sha256').update(token).digest('hex');

/**
 * Identifies a browser, not a person. The cookie is 256 random bits, so it
 * cannot be guessed. Only its digest is stored, so a database leak does not
 * reveal a usable cookie.
 */
export function currentOwner(request: Request): string | null {
  const token = (request.cookies as Record<string, unknown>)[COOKIE];
  return typeof token === 'string' && TOKEN.test(token) ? digestOf(token) : null;
}

/** Returns the current owner, starting a session if the browser has none. */
export function ensureOwner(request: Request, response: Response, secure: boolean): string {
  const existing = currentOwner(request);
  if (existing) return existing;
  const token = randomBytes(32).toString('base64url');
  response.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure, maxAge: NINETY_DAYS, path: '/' });
  return digestOf(token);
}
