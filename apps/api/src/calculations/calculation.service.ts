import { Injectable } from '@nestjs/common';
import type { CalculationResponse, ScenarioInputs } from '../contracts.ts';
import type { RuleSet } from '../lenders/lender-rules.ts';
import { LenderRepository } from '../lenders/lender.repository.ts';
import { compareLenders } from './calculate.ts';

@Injectable()
export class CalculationService {
  constructor(private readonly lenders: LenderRepository) {}

  async calculate(inputs: ScenarioInputs): Promise<CalculationResponse> {
    return this.calculateWith(inputs, await this.lenders.loadRuleSet());
  }

  /** For callers that must compare several calculations under identical rules. */
  calculateWith(inputs: ScenarioInputs, ruleSet: RuleSet): CalculationResponse {
    return { inputs, rulesVersion: ruleSet.version, ...compareLenders(inputs, ruleSet.rules) };
  }
}
