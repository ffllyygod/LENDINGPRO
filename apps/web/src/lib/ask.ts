import type { CalculationResponse } from '@api/contracts';
import { sameDraft, toDraft } from './draft';

/** Saving or recalculating returns a new object, which may still hold the same results. */
export const sameResults = (a: CalculationResponse, b: CalculationResponse) =>
  a === b || (a.rulesVersion === b.rulesVersion && sameDraft(toDraft(a.inputs), toDraft(b.inputs)));

/** Example questions that make sense for the client on screen. */
export function starterQuestions({ inputs, results, leaderKeys }: CalculationResponse): string[] {
  const [onlyLeader] = leaderKeys.length === 1 ? results.filter((r) => r.lenderKey === leaderKeys[0]) : [];
  const has = (amount: string) => Number(amount) > 0;
  return [
    onlyLeader
      ? `Why can this client borrow more from ${onlyLeader.lenderName}?`
      : 'Why do the lenders offer different amounts?',
    ...(has(inputs.loanBalances) || has(inputs.repaymentsMonthly)
      ? ['What if they paid off their existing loans?']
      : []),
    ...(Number(inputs.cardLimits) > 5000 ? ['What if the credit card limit dropped to $5,000?'] : []),
    'Which input is holding this client back most?',
  ];
}
