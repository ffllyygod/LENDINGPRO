import { Module } from '@nestjs/common';
import { ProviderRouter } from './provider-router.ts';

/** One router for the whole app, so every AI feature shares the same limits and failover. */
@Module({ providers: [ProviderRouter], exports: [ProviderRouter] })
export class AiModule {}
