import { Controller, Get, Inject } from '@nestjs/common';
import { ApiException } from '../common/api-exception.ts';
import { APP_CONFIG, type AppConfig } from '../config.ts';
import { PrismaService } from '../prisma/prisma.service.ts';

/** Ready means the database answers. The AI providers are deliberately not checked. */
@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Get()
  async check(): Promise<{ status: 'ok'; commit: string }> {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch (error) {
      throw ApiException.unavailable(
        'database_unavailable',
        'The database is unavailable. Please try again shortly.',
        error,
      );
    }
    return { status: 'ok', commit: this.config.RENDER_GIT_COMMIT };
  }
}
