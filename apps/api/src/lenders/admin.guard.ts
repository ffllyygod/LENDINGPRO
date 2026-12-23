import { createHash, timingSafeEqual } from 'node:crypto';
import { type CanActivate, type ExecutionContext, HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { ApiException } from '../common/api-exception.ts';
import { clientAddress } from '../common/client-address.ts';
import { RateLimit } from '../common/rate-limit.ts';
import { APP_CONFIG, type AppConfig } from '../config.ts';

export const WRONG_PASSWORDS_PER_MINUTE = 10;
export const WRONG_PASSWORDS_OVERALL = 30;
const digest = (text: string) => createHash('sha256').update(text).digest();

/**
 * Checks the shared admin password on every change. The address can be faked, so
 * wrong guesses are also counted overall. The cost: while someone is guessing, a
 * real admin can be locked out too, for up to a minute.
 */
@Injectable()
export class AdminGuard implements CanActivate {
  private readonly wrong = new RateLimit(WRONG_PASSWORDS_PER_MINUTE);
  private readonly wrongOverall = new RateLimit(WRONG_PASSWORDS_OVERALL);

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
    if (this.wrong.wait(address) > 0 || this.wrongOverall.wait('all') > 0) {
      throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, {
        code: 'too_many_attempts',
        message: 'Too many wrong passwords. Wait a minute, then try again.',
      });
    }
    const given = request.header('x-admin-password') ?? '';
    // Equal-length digests, compared in constant time, so timing reveals nothing.
    if (timingSafeEqual(digest(given), digest(expected))) return true;
    this.wrong.take(address);
    this.wrongOverall.take('all');
    throw new ApiException(HttpStatus.UNAUTHORIZED, {
      code: 'wrong_password',
      message: 'That password is not right.',
    });
  }
}
