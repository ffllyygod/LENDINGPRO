import { HttpException, HttpStatus } from '@nestjs/common';
import type { ApiError, FieldError } from '../contracts.ts';

/** An error whose message is safe to show to the user. */
export class ApiException extends HttpException {
  constructor(
    status: HttpStatus,
    readonly body: ApiError,
    cause?: unknown,
  ) {
    super(body, status, { cause });
  }

  static invalid(fields: FieldError[]): ApiException {
    return new ApiException(HttpStatus.BAD_REQUEST, {
      code: 'invalid_input',
      message: 'Check the highlighted fields and try again.',
      fields,
    });
  }

  /** The screen shows results from older lender rules, so nothing may build on them. */
  static rulesChanged(next: 'save' | 'ask'): ApiException {
    return new ApiException(HttpStatus.CONFLICT, {
      code: 'rules_changed',
      message: `Lender rules have changed since you calculated. Calculate again, then ${next}.`,
    });
  }

  static unavailable(code: string, message: string, cause?: unknown): ApiException {
    return new ApiException(HttpStatus.SERVICE_UNAVAILABLE, { code, message }, cause);
  }

  static databaseUnavailable(cause?: unknown): ApiException {
    const message = 'The database is unavailable. Please try again shortly.';
    return ApiException.unavailable('database_unavailable', message, cause);
  }
}
