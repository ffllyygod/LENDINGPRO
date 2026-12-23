import { Body, Controller, HttpCode, HttpStatus, Inject, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { scenarioInputsSchema } from '../common/inputs.schema.ts';
import { ensureOwner } from '../common/session.ts';
import { ZodPipe } from '../common/zod.pipe.ts';
import { APP_CONFIG, type AppConfig } from '../config.ts';
import type { CalculationResponse, ScenarioInputs } from '../contracts.ts';
import { CalculationService } from './calculation.service.ts';

@Controller('calculations')
export class CalculationsController {
  constructor(
    private readonly calculations: CalculationService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  /**
   * Also starts the browser's session. Saving and asking both need results
   * first, so their first requests can never race to start two sessions.
   */
  @Post()
  @HttpCode(HttpStatus.OK)
  calculate(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
    @Body(new ZodPipe(scenarioInputsSchema)) inputs: ScenarioInputs,
  ): Promise<CalculationResponse> {
    ensureOwner(request, response, this.config.NODE_ENV === 'production');
    return this.calculations.calculate(inputs);
  }
}
