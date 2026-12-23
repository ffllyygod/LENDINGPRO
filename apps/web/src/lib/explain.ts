import type { CalculationResponse, LenderResult, ScenarioInputs } from '@api/contracts';
import { formatList } from './format';

/** The brief's terms, with the plain-English name first. */
export const limitName = (result: Pick<LenderResult, 'limit' | 'limitsTied'>) => {
  if (result.limitsTied) return 'Servicing and DTI (equal)';
  return result.limit === 'dti' ? 'Debt-to-income (DTI)' : 'Monthly budget (servicing)';
};

/** Why this lender's amount is what it is, using the API's reason codes. */
export function explainResult(result: LenderResult, inputs: ScenarioInputs): string {
  if (result.zeroReasons.includes('dti_exhausted') && Number(inputs.grossAnnual) === 0) {
    return 'There is no gross income, so the debt-to-income limit is $0.';
  }
  if (result.zeroReasons.includes('no_surplus') && result.zeroReasons.includes('dti_exhausted')) {
    return 'No money is left each month, and existing debts already use up the debt-to-income limit.';
  }
  if (result.zeroReasons.includes('no_surplus'))
    return 'No money is left each month after expenses and debts.';
  if (result.zeroReasons.includes('dti_exhausted')) {
    return 'Existing debts already use up this lender\u2019s debt-to-income limit.';
  }
  if (result.zeroReasons.includes('under_1000')) return 'The limit is under $1,000, so it rounds down to $0.';
  if (result.limitsTied) return 'Both limits allow the same amount.';
  return result.limit === 'dti'
    ? 'The monthly budget supports more, but the debt-to-income limit is lower, so it applies.'
    : 'Debt-to-income allows more, but the monthly budget is lower, so it applies.';
}

export function explainLeaders({ results, leaderKeys }: CalculationResponse): string {
  const leaders = results.filter((result) => leaderKeys.includes(result.lenderKey));
  if (leaders.length === 0) return 'No lender can offer a loan with these details. The reasons are below.';
  const names = formatList(leaders.map((leader) => leader.lenderName));
  if (leaders.length === 1) return `${names} offers the most.`;
  return `${names} offer the same highest amount.`;
}
