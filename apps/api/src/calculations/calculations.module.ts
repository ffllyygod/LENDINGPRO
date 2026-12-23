import { Module } from '@nestjs/common';
import { LendersModule } from '../lenders/lenders.module.ts';
import { CalculationService } from './calculation.service.ts';
import { CalculationsController } from './calculations.controller.ts';

@Module({
  imports: [LendersModule],
  controllers: [CalculationsController],
  providers: [CalculationService],
  exports: [CalculationService],
})
export class CalculationsModule {}
