import { Body, Controller, HttpCode, HttpStatus, Inject, Post, Req, Res, UseGuards } from '@nestjs/common';
import type { Request, Response } from 'express';
import { OriginGuard } from '../common/origin.guard.ts';
import { ensureOwner } from '../common/session.ts';
import { ZodPipe } from '../common/zod.pipe.ts';
import { APP_CONFIG, type AppConfig } from '../config.ts';
import type { AskRequest, AskResponse } from '../contracts.ts';
import { askSchema } from './assistant.schema.ts';
import { AssistantService, TooManyQuestions } from './assistant.service.ts';

@Controller('assistant')
@UseGuards(OriginGuard)
export class AssistantController {
  constructor(
    private readonly assistant: AssistantService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Post('questions')
  @HttpCode(HttpStatus.OK)
  async ask(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
    @Body(new ZodPipe(askSchema)) body: AskRequest,
  ): Promise<AskResponse> {
    const session = ensureOwner(request, response, this.config.NODE_ENV === 'production');
    const gone = new AbortController();
    response.on('close', () => gone.abort());
    try {
      return await this.assistant.ask(body, { session, address: addressOf(request), signal: gone.signal });
    } catch (error) {
      if (error instanceof TooManyQuestions) response.setHeader('Retry-After', error.retryAfterSeconds);
      throw error;
    }
  }
}

/**
 * Vercel puts the visitor's address first. Someone calling the API directly can
 * fake it, so this only slows casual abuse. The cap on requests to each
 * provider is what protects the free allowance.
 */
function addressOf(request: Request): string {
  const forwarded = request.headers['x-forwarded-for'];
  const first = (Array.isArray(forwarded) ? forwarded[0] : forwarded)?.split(',')[0]?.trim();
  return (first || request.socket.remoteAddress || 'unknown').slice(0, 64);
}
