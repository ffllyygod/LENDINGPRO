import type { Request } from 'express';

/**
 * Vercel sets this header itself, so visitors cannot fake it there. On another
 * host they could, so limits based on it only slow casual abuse.
 */
export function clientAddress(request: Request): string {
  const forwarded = request.headers['x-forwarded-for'];
  const first = (Array.isArray(forwarded) ? forwarded[0] : forwarded)?.split(',')[0]?.trim();
  return (first || request.socket.remoteAddress || 'unknown').slice(0, 64);
}
