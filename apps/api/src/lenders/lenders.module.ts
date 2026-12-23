import { Module } from '@nestjs/common';
import { LenderRepository } from './lender.repository.ts';
import { LenderService } from './lender.service.ts';
import { LendersController } from './lenders.controller.ts';

@Module({
  controllers: [LendersController],
  providers: [LenderRepository, LenderService],
  exports: [LenderRepository],
})
export class LendersModule {}
