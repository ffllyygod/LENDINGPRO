import { createHash, timingSafeEqual } from 'node:crypto';
import { type CanActivate, type ExecutionContext, HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { ApiException } from '../common/api-exception.ts';
import { clientAddress } from '../common/client-address.ts';
import { RateLimit } from '../common/rate-limit.ts';
import { APP_CONFIG, type AppConfig } from '../config.ts';

export const WRONG_PASSWORDS_PER_MINUTE = 10;
const digest = (text: string) => createHash('sha256').update(text).digest();

/**
 * Checks the shared admin password on every change. The address can be faked,
 * so the real protection against guessing is the minimum length in the config.
 */
@Injectable()
export class AdminGuard implements CanActivate {
  private readonly wrong = new RateLimit(WRONG_PASSWORDS_PER_MINUTE);

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    const expected = this.config.ADMIN_PASSWORD;
    if (!expected) {
      throw new ApiException(HttpStatus.FORBIDDEN, {
        code: 'editing_off',
        message: 'Editing lender rules is switched off on this server.',
      });
    }
    const address = clientAddress(request);
    if (this.wrong.wait(address) > 0) {
      throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, {
        code: 'too_many_attempts',
        message: 'Too many wrong passwords. Wait a minute, then try again.',
      });
    }
    const given = request.header('x-admin-password') ?? '';
    // Equal-length digests, compared in constant time, so timing reveals nothing.
    if (timingSafeEqual(digest(given), digest(expected))) return true;
    this.wrong.take(address);
    throw new ApiException(HttpStatus.UNAUTHORIZED, {
      code: 'wrong_password',
      message: 'That password is not right.',
    });
  }
}
