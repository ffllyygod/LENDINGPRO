import { Global, Module } from '@nestjs/common';
import { CalculationsModule } from './calculations/calculations.module.ts';
import { APP_CONFIG, loadConfig } from './config.ts';
import { HealthController } from './health/health.controller.ts';
import { PrismaService } from './prisma/prisma.service.ts';

@Global()
@Module({
  providers: [{ provide: APP_CONFIG, useFactory: () => loadConfig() }, PrismaService],
  exports: [APP_CONFIG, PrismaService],
})
export class CoreModule {}

@Module({ imports: [CoreModule, CalculationsModule], controllers: [HealthController] })
export class AppModule {}
