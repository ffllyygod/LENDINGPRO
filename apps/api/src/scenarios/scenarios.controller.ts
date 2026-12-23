import {
  Body,
  Controller,
  Get,
  HttpStatus,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { ApiException } from '../common/api-exception.ts';
import { clientAddress } from '../common/client-address.ts';
import { OriginGuard } from '../common/origin.guard.ts';
import { RateLimit } from '../common/rate-limit.ts';
import { currentOwner, ensureOwner } from '../common/session.ts';
import { ZodPipe } from '../common/zod.pipe.ts';
import { APP_CONFIG, type AppConfig } from '../config.ts';
import type {
  SavedScenario,
  SaveScenarioRequest,
  ScenarioComparison,
  ScenarioSummary,
  UpdateScenarioRequest,
} from '../contracts.ts';
import { saveScenarioSchema, updateScenarioSchema } from './scenario.schema.ts';
import { scenarioNotFound } from './scenario-not-found.ts';
import { ScenarioService } from './scenario.service.ts';

/** Slows a script that would fill the free database. */
export const SAVES_PER_MINUTE = 30;

const uuid = new ParseUUIDPipe({ exceptionFactory: scenarioNotFound });
const ScenarioId = () => Param('id', uuid);

@Controller('scenarios')
@UseGuards(OriginGuard)
export class ScenariosController {
  private readonly saves = new RateLimit(SAVES_PER_MINUTE);

  constructor(
    private readonly scenarios: ScenarioService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Get()
  async list(@Req() request: Request): Promise<ScenarioSummary[]> {
    const owner = currentOwner(request);
    return owner ? this.scenarios.list(owner) : [];
  }

  // Before ":id", which would match it too.
  @Get('compare')
  compare(
    @Req() request: Request,
    @Query('first', uuid) first: string,
    @Query('second', uuid) second: string,
  ): Promise<ScenarioComparison> {
    return this.scenarios.compare(this.requireOwner(request), first, second);
  }

  @Get(':id')
  open(@Req() request: Request, @ScenarioId() id: string): Promise<SavedScenario> {
    return this.scenarios.open(this.requireOwner(request), id);
  }

  @Post()
  create(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
    @Body(new ZodPipe(saveScenarioSchema)) body: SaveScenarioRequest,
  ): Promise<SavedScenario> {
    if (this.saves.take(clientAddress(request)) > 0) {
      throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, {
        code: 'too_many_saves',
        message: 'That\u2019s a lot of saves at once. Wait a minute, then try again.',
      });
    }
    return this.scenarios.create(ensureOwner(request, response, this.config.NODE_ENV === 'production'), body);
  }

  @Put(':id')
  update(
    @Req() request: Request,
    @ScenarioId() id: string,
    @Body(new ZodPipe(updateScenarioSchema)) body: UpdateScenarioRequest,
  ): Promise<SavedScenario> {
    return this.scenarios.update(this.requireOwner(request), id, body);
  }

  private requireOwner(request: Request): string {
    const owner = currentOwner(request);
    if (!owner) throw scenarioNotFound();
    return owner;
  }
}
