import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';
import type { ApiError } from '../contracts.ts';
import { Prisma } from '../generated/prisma/client.ts';
import { ApiException } from './api-exception.ts';

const FRAMEWORK_ERRORS: Partial<Record<number, ApiError>> = {
  [HttpStatus.NOT_FOUND]: { code: 'not_found', message: 'Not found.' },
  [HttpStatus.PAYLOAD_TOO_LARGE]: { code: 'request_too_large', message: 'The request is too large.' },
};

/** Gives every failure the same JSON shape and never returns internal details. */
@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiExceptionFilter.name);

  catch(error: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const { status, body } = this.describe(error);
    if (status >= 500) this.logError(body.code, error);
    if (!response.headersSent) response.status(status).json(body);
  }

  private describe(error: unknown): { status: number; body: ApiError } {
    if (error instanceof ApiException) return { status: error.getStatus(), body: error.body };
    if (isDatabaseError(error)) {
      const { body } = ApiException.databaseUnavailable();
      return { status: HttpStatus.SERVICE_UNAVAILABLE, body };
    }
    if (error instanceof HttpException) {
      const known = FRAMEWORK_ERRORS[error.getStatus()];
      if (known) return { status: error.getStatus(), body: known };
      if (error.getStatus() < 500) {
        return {
          status: error.getStatus(),
          body: { code: 'invalid_request', message: 'The request could not be read.' },
        };
      }
    }
    return {
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      body: { code: 'internal_error', message: 'Something went wrong on our side. Please try again.' },
    };
  }

  /** Logs the error type only. Messages from the database can contain client data. */
  private logError(code: string, error: unknown): void {
    const source = error instanceof ApiException && error.cause ? error.cause : error;
    const name = source instanceof Error ? source.constructor.name : typeof source;
    this.logger.error(`${code} (${name})`);
  }
}

function isDatabaseError(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError ||
    error instanceof Prisma.PrismaClientUnknownRequestError ||
    error instanceof Prisma.PrismaClientInitializationError
  );
}
