import { Inject, Injectable, type OnModuleDestroy } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import { APP_CONFIG, type AppConfig } from '../config.ts';
import { PrismaClient } from '../generated/prisma/client.ts';

/** Connects on first use, so the API can start and report a database outage. */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  /** Shared with the Vercel entry point, which closes idle connections in time. */
  readonly pool: Pool;

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    const pool = new Pool({
      connectionString: config.DATABASE_URL,
      connectionTimeoutMillis: 5_000,
      // Without this, a stuck database would hold every request open.
      query_timeout: 5_000,
    });
    super({ adapter: new PrismaPg(pool, { disposeExternalPool: true }) });
    this.pool = pool;
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
