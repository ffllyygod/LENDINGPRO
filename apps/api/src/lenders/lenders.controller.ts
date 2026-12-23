import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import type { z } from 'zod';
import { OriginGuard } from '../common/origin.guard.ts';
import { ZodPipe } from '../common/zod.pipe.ts';
import type { LenderChange, LenderDraft, LenderRules } from '../contracts.ts';
import { AdminGuard } from './admin.guard.ts';
import { LenderDraftService } from './lender-draft.service.ts';
import { describeLenderSchema, rulesVersionOnlySchema, saveLenderSchema } from './lender-input.schema.ts';
import { LenderService } from './lender.service.ts';

type SaveLender = z.output<typeof saveLenderSchema>;

@Controller('lenders')
@UseGuards(OriginGuard)
export class LendersController {
  constructor(
    private readonly lenders: LenderService,
    private readonly drafts: LenderDraftService,
  ) {}

  @Get()
  list(): Promise<LenderRules> {
    return this.lenders.list();
  }

  @Get('history')
  history(): Promise<LenderChange[]> {
    return this.lenders.history();
  }

  @Post('history/:id/undo')
  @HttpCode(HttpStatus.OK)
  @UseGuards(AdminGuard)
  undo(
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodPipe(rulesVersionOnlySchema)) { rulesVersion }: { rulesVersion: string },
  ): Promise<LenderRules> {
    return this.lenders.undo(id, rulesVersion);
  }

  /** Lets the page check a password before showing the form. Every change checks it again. */
  @Post('unlock')
  @HttpCode(HttpStatus.OK)
  @UseGuards(AdminGuard)
  unlock(): Promise<LenderRules> {
    return this.lenders.list();
  }

  /** Reads a description with AI and returns a filled-in form. Saving it is a separate request. */
  @Post('draft')
  @HttpCode(HttpStatus.OK)
  @UseGuards(AdminGuard)
  draft(
    @Res({ passthrough: true }) response: Response,
    @Body(new ZodPipe(describeLenderSchema)) { description }: { description: string },
  ): Promise<LenderDraft> {
    const gone = new AbortController();
    response.on('close', () => gone.abort());
    return this.drafts.draft(description, gone.signal);
  }

  @Post()
  @UseGuards(AdminGuard)
  add(@Body(new ZodPipe(saveLenderSchema)) { rule, rulesVersion }: SaveLender): Promise<LenderRules> {
    return this.lenders.add(rule, rulesVersion);
  }

  @Put(':key')
  @UseGuards(AdminGuard)
  update(
    @Param('key') key: string,
    @Body(new ZodPipe(saveLenderSchema)) { rule, rulesVersion }: SaveLender,
  ): Promise<LenderRules> {
    return this.lenders.update(key, rule, rulesVersion);
  }

  @Delete(':key')
  @UseGuards(AdminGuard)
  remove(
    @Param('key') key: string,
    @Body(new ZodPipe(rulesVersionOnlySchema)) { rulesVersion }: { rulesVersion: string },
  ): Promise<LenderRules> {
    return this.lenders.remove(key, rulesVersion);
  }
}
