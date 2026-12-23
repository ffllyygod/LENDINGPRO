import type { AskResponse, CalculationResponse, PreviousQuestion } from '@api/contracts';
import { sameDraft, toDraft } from './draft';
import { formatMoney } from './format';

/** Saving or recalculating returns a new object, which may still hold the same results. */
export const sameResults = (a: CalculationResponse, b: CalculationResponse) =>
  a === b || (a.rulesVersion === b.rulesVersion && sameDraft(toDraft(a.inputs), toDraft(b.inputs)));

interface Asked {
  question: string;
  basis: CalculationResponse;
  answer: AskResponse | null;
}

/**
 * The question that a follow-up such as "and for Lender B?" continues from. It
 * must be about the results on screen, or have put them there.
 */
export function previousQuestion(
  entries: readonly Asked[],
  calculation: CalculationResponse,
): PreviousQuestion | null {
  const last = entries.findLast(({ answer }) => answer !== null && answer.kind !== 'decline');
  if (!last?.answer) return null;
  const { kind, continuesFrom, variant } = last.answer;
  const isOnScreen = [last.basis, variant].some((shown) => shown && sameResults(shown, calculation));
  return isOnScreen ? { question: last.question, answered: kind !== 'clarify', inputs: continuesFrom } : null;
}

/** A round amount above what any lender offers now. */
const nextGoal = (highest: string) => String((Math.floor(Number(highest) / 100_000) + 1) * 100_000);

/** Example questions that make sense for the client on screen. */
export function starterQuestions({
  inputs,
  results,
  leaderKeys,
  highestMaximum,
}: CalculationResponse): string[] {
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
    `What must they earn to borrow ${formatMoney(nextGoal(highestMaximum))}?`,
  ];
}
