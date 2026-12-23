import { Module } from '@nestjs/common';
import { CalculationsModule } from '../calculations/calculations.module.ts';
import { LendersModule } from '../lenders/lenders.module.ts';
import { AiModule } from './ai.module.ts';
import { AssistantController } from './assistant.controller.ts';
import { AssistantService } from './assistant.service.ts';

@Module({
  imports: [AiModule, CalculationsModule, LendersModule],
  controllers: [AssistantController],
  providers: [AssistantService],
  exports: [AssistantService],
})
export class AssistantModule {}
