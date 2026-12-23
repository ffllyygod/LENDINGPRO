import { Module } from '@nestjs/common';
import { AiModule } from '../assistant/ai.module.ts';
import { LenderDraftService } from './lender-draft.service.ts';
import { LenderRepository } from './lender.repository.ts';
import { LenderService } from './lender.service.ts';
import { LendersController } from './lenders.controller.ts';

@Module({
  imports: [AiModule],
  controllers: [LendersController],
  providers: [LenderRepository, LenderService, LenderDraftService],
  exports: [LenderRepository],
})
export class LendersModule {}
