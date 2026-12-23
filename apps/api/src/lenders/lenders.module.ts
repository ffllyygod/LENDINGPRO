import { Module } from '@nestjs/common';
import { LenderRepository } from './lender.repository.ts';

@Module({ providers: [LenderRepository], exports: [LenderRepository] })
export class LendersModule {}
