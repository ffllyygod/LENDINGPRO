import { Module } from '@nestjs/common';
import { CalculationsModule } from '../calculations/calculations.module.ts';
import { LendersModule } from '../lenders/lenders.module.ts';
import { AssistantController } from './assistant.controller.ts';
import { AssistantService } from './assistant.service.ts';
import { ProviderRouter } from './provider-router.ts';

@Module({
  imports: [CalculationsModule, LendersModule],
  controllers: [AssistantController],
  providers: [AssistantService, ProviderRouter],
  exports: [AssistantService],
})
export class AssistantModule {}
