import { Body, Controller, HttpCode, HttpStatus, Post, Req, Res, UseGuards } from '@nestjs/common';
import type { Request, Response } from 'express';
import { clientAddress } from '../common/client-address.ts';
import { OriginGuard } from '../common/origin.guard.ts';
import { currentOwner } from '../common/session.ts';
import { ZodPipe } from '../common/zod.pipe.ts';
import type { AskRequest, AskResponse } from '../contracts.ts';
import { askSchema } from './assistant.schema.ts';
import { AssistantService, TooManyQuestions } from './assistant.service.ts';

@Controller('assistant')
@UseGuards(OriginGuard)
export class AssistantController {
  constructor(private readonly assistant: AssistantService) {}

  @Post('questions')
  @HttpCode(HttpStatus.OK)
  async ask(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
    @Body(new ZodPipe(askSchema)) body: AskRequest,
  ): Promise<AskResponse> {
    const address = clientAddress(request);
    // Never starts a session: a late answer could replace the one a save just used.
    const session = currentOwner(request) ?? address;
    const gone = new AbortController();
    response.on('close', () => gone.abort());
    try {
      return await this.assistant.ask(body, {
        session,
        address,
        signal: gone.signal,
      });
    } catch (error) {
      if (error instanceof TooManyQuestions) response.setHeader('Retry-After', error.retryAfterSeconds);
      throw error;
    }
  }
}
