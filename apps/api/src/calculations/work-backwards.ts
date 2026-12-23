import { Decimal } from 'decimal.js';
import type {
  InputField,
  LenderResult,
  LenderRule,
  LenderTarget,
  ScenarioInputs,
  TargetNeed,
} from '../contracts.ts';
import { calculateLender } from './calculate.ts';

/** What can be worked out. "income" means net and gross together, because each one feeds its own limit. */
export const SOLVABLE = [
  'income',
  'netMonthly',
  'grossAnnual',
  'rentMonthly',
  'livingMonthly',
  'cardLimits',
] as const;
export type Solvable = (typeof SOLVABLE)[number];
type SolvedField = Exclude<Solvable, 'income'>;

const HIGHEST_AMOUNT = 999_999_999;
const STEP = 1_000;
/** Raising these helps the client. Raising the others hurts. */
const HELPS_WHEN_HIGHER: readonly SolvedField[] = ['netMonthly', 'grossAnnual', 'rentMonthly'];

/**
 * Finds what one lender would need to offer the target loan. There is no second
 * formula here: it tries whole-dollar amounts in the real calculator, halving
 * the range each time, so it always agrees with the results on screen.
 */
export function workBackwards(
  inputs: ScenarioInputs,
  rule: LenderRule,
  target: Decimal,
  solveFor: Solvable,
): LenderTarget {
  // Offers are whole thousands, so $950,500 needs an offer of $951,000.
  const offer = target.div(STEP).ceil().times(STEP);
  const reaches = (amount: string) => offer.lte(amount);
  const now = calculateLender(inputs, rule);

  const solve = (field: SolvedField, enough: (result: LenderResult) => boolean): TargetNeed => {
    const current = new Decimal(inputs[field]);
    const needed = search(field, (amount) =>
      enough(calculateLender({ ...inputs, [field]: String(amount) }, rule)),
    );
    const isEnough = enough(now);
    return {
      field: field satisfies InputField,
      current: current.toFixed(),
      isEnough,
      needed: needed === null ? null : String(needed),
      change: needed === null || isEnough ? null : new Decimal(needed).minus(current).toFixed(),
    };
  };

  const needs =
    solveFor === 'income'
      ? [
          solve('netMonthly', (result) => reaches(result.servicingLimit)),
          solve('grossAnnual', (result) => reaches(result.dtiLimit)),
        ]
      : [solve(solveFor, (result) => reaches(result.maximum))];
  return { lenderKey: rule.key, lenderName: rule.name, reachesNow: reaches(now.maximum), needs };
}

/** The lowest amount that is enough, or the highest one for costs. Null when no amount is. */
function search(field: SolvedField, isEnough: (amount: number) => boolean): number | null {
  const higherHelps = HELPS_WHEN_HIGHER.includes(field);
  let good = higherHelps ? HIGHEST_AMOUNT : 0;
  if (!isEnough(good)) return null;
  let bad = higherHelps ? -1 : HIGHEST_AMOUNT + 1;
  while (Math.abs(good - bad) > 1) {
    const middle = Math.floor((good + bad) / 2);
    if (isEnough(middle)) good = middle;
    else bad = middle;
  }
  return good;
}
