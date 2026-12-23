import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { ApiExceptionFilter } from './common/api-exception.filter.ts';

/** HTTP setup shared by the real server and the integration tests. */
export function configureApp(app: NestExpressApplication): void {
  app.setGlobalPrefix('api');
  app.use(helmet());
  app.use(cookieParser());
  app.use((_request: Request, response: Response, next: NextFunction) => {
    response.setHeader('Cache-Control', 'no-store'); // financial figures
    next();
  });
  // JSON only: HTML forms on other sites cannot post to this API.
  app.useBodyParser('json', { limit: '20kb' });
  app.useGlobalFilters(new ApiExceptionFilter());
  app.enableShutdownHooks();
}
