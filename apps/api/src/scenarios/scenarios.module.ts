import { Module } from '@nestjs/common';
import { CalculationsModule } from '../calculations/calculations.module.ts';
import { LendersModule } from '../lenders/lenders.module.ts';
import { ScenarioService } from './scenario.service.ts';
import { ScenariosController } from './scenarios.controller.ts';

@Module({
  imports: [CalculationsModule, LendersModule],
  controllers: [ScenariosController],
  providers: [ScenarioService],
})
export class ScenariosModule {}
