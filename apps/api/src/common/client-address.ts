import type { Request } from 'express';

/**
 * Vercel puts the visitor's address first. Someone calling the API directly can
 * fake it, so limits based on this only slow casual abuse.
 */
export function clientAddress(request: Request): string {
  const forwarded = request.headers['x-forwarded-for'];
  const first = (Array.isArray(forwarded) ? forwarded[0] : forwarded)?.split(',')[0]?.trim();
  return (first || request.socket.remoteAddress || 'unknown').slice(0, 64);
}
