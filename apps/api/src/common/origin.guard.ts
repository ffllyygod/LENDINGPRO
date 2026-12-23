import { type CanActivate, type ExecutionContext, HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { APP_CONFIG, type AppConfig } from '../config.ts';
import { ApiException } from './api-exception.ts';

/** Lets only our own web app send requests that change data or cost money. */
@Injectable()
export class OriginGuard implements CanActivate {
  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    if (request.method === 'GET' || request.headers.origin === this.config.APP_ORIGIN) return true;
    throw new ApiException(HttpStatus.FORBIDDEN, {
      code: 'origin_not_allowed',
      message: 'This request must come from the LendingPro web app.',
    });
  }
}
