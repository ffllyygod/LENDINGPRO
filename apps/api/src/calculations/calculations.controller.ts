import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { scenarioInputsSchema } from '../common/inputs.schema.ts';
import { ZodPipe } from '../common/zod.pipe.ts';
import type { CalculationResponse, ScenarioInputs } from '../contracts.ts';
import { CalculationService } from './calculation.service.ts';

@Controller('calculations')
export class CalculationsController {
  constructor(private readonly calculations: CalculationService) {}

  @Post()
  @HttpCode(HttpStatus.OK)
  calculate(@Body(new ZodPipe(scenarioInputsSchema)) inputs: ScenarioInputs): Promise<CalculationResponse> {
    return this.calculations.calculate(inputs);
  }
}
