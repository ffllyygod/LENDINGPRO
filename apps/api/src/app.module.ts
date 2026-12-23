import { Global, Module } from '@nestjs/common';
import { AssistantModule } from './assistant/assistant.module.ts';
import { CalculationsModule } from './calculations/calculations.module.ts';
import { APP_CONFIG, loadConfig } from './config.ts';
import { HealthController } from './health/health.controller.ts';
import { PrismaService } from './prisma/prisma.service.ts';
import { ScenariosModule } from './scenarios/scenarios.module.ts';

@Global()
@Module({
  providers: [{ provide: APP_CONFIG, useFactory: () => loadConfig() }, PrismaService],
  exports: [APP_CONFIG, PrismaService],
})
export class CoreModule {}

@Module({
  imports: [CoreModule, CalculationsModule, ScenariosModule, AssistantModule],
  controllers: [HealthController],
})
export class AppModule {}
