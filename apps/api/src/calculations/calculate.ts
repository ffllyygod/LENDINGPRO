import { Decimal } from 'decimal.js';
import type { LenderResult, LenderRule, ScenarioInputs, ZeroReason } from '../contracts.ts';

/** Change this whenever a formula or rounding rule changes. It is part of `rulesVersion`. */
export const ENGINE_VERSION = 'calc-2';

// 100 significant digits. At the highest rate and longest term the forms accept,
// the discount differs from 1 only after about 80 digits, and losing it would
// round a limit up to the next $1,000. A private constructor keeps this setting
// away from other code.
const D = Decimal.clone({ precision: 100, rounding: Decimal.ROUND_HALF_UP });

const BP_PER_UNIT = 10_000; // 10,000 basis points = 100%
const MONTHS_PER_YEAR = 12;
const ROUNDING_STEP = 1_000;

/**
 * What $1 of monthly repayment can borrow: (1 − (1 + r)^−n) / r.
 * The brief's two formulas are this factor used in opposite directions.
 */
function annuityFactor(annualRateBp: number, months: number): Decimal {
  if (annualRateBp === 0) return new D(months);
  const monthlyRate = new D(annualRateBp).div(BP_PER_UNIT).div(MONTHS_PER_YEAR);
  return new D(1).minus(monthlyRate.plus(1).pow(-months)).div(monthlyRate);
}

function money(value: Decimal): string {
  const rounded = value.toDecimalPlaces(2);
  return rounded.isZero() ? '0.00' : rounded.toFixed(2); // never "-0.00"
}

const roundDownToStep = (value: Decimal) => value.div(ROUNDING_STEP).floor().times(ROUNDING_STEP);

/**
 * A limit of $102,999.998 allows $102,000. Showing it as $103,000.00 would
 * contradict that, so rounding to cents may not reach the next step.
 */
function limitMoney(limit: Decimal): string {
  const crossesStep = roundDownToStep(limit.toDecimalPlaces(2)).gt(limit);
  return money(crossesStep ? limit.toDecimalPlaces(2, Decimal.ROUND_DOWN) : limit);
}

/** Applies one lender's rules to one household. Numbered as in the brief. */
export function calculateLender(inputs: ScenarioInputs, rule: LenderRule): LenderResult {
  const months = inputs.termYears * MONTHS_PER_YEAR;
  const assessmentRateBp = rule.interestRateBp + rule.bufferBp;

  // 1. Living expenses: the higher of declared and the lender's minimum.
  const baseMinimum = inputs.applicantType === 'single' ? rule.minExpenseSingle : rule.minExpenseCouple;
  const minimumExpenses = new D(rule.minPerDependant).times(inputs.dependants).plus(baseMinimum);
  const declaredExpenses = new D(inputs.livingMonthly);
  const expensesUsed = D.max(declaredExpenses, minimumExpenses);

  // 2. Monthly surplus. It can be negative.
  const countedRent = new D(inputs.rentMonthly).times(rule.rentShareBp).div(BP_PER_UNIT);
  const cardCommitment = new D(inputs.cardLimits).times(rule.cardCommitmentBp).div(BP_PER_UNIT);
  const surplus = new D(inputs.netMonthly)
    .plus(countedRent)
    .minus(expensesUsed)
    .minus(inputs.repaymentsMonthly)
    .minus(cardCommitment);

  // 3. Servicing limit, assessed at the actual rate plus the buffer.
  const servicingLimit = D.max(surplus, 0).times(annuityFactor(assessmentRateBp, months));

  // 4. DTI limit. Existing debts can exceed it, so it is floored at zero.
  const dtiLimitRaw = new D(inputs.grossAnnual).times(rule.maxDtiMultiple).minus(inputs.loanBalances);
  const dtiLimit = D.max(dtiLimitRaw, 0);

  // 5. The lower limit applies, rounded down once.
  const lowerLimit = D.min(servicingLimit, dtiLimit);
  const maximum = roundDownToStep(lowerLimit);

  // 6. The repayment uses the actual rate, without the buffer.
  const monthlyRepayment = maximum.div(annuityFactor(rule.interestRateBp, months));

  const zeroReasons: ZeroReason[] = [];
  if (surplus.lte(0)) zeroReasons.push('no_surplus');
  if (dtiLimitRaw.lte(0)) zeroReasons.push('dti_exhausted');
  if (maximum.isZero() && zeroReasons.length === 0) zeroReasons.push('under_1000');

  return {
    lenderKey: rule.key,
    lenderName: rule.name,
    maximum: money(maximum),
    monthlyRepayment: money(monthlyRepayment),
    limit: servicingLimit.lte(dtiLimit) ? 'servicing' : 'dti',
    limitsTied: servicingLimit.eq(dtiLimit),
    zeroReasons,
    interestRateBp: rule.interestRateBp,
    assessmentRateBp,
    rentShareBp: rule.rentShareBp,
    cardCommitmentBp: rule.cardCommitmentBp,
    minimumExpenses: money(minimumExpenses),
    declaredExpenses: money(declaredExpenses),
    expensesUsed: money(expensesUsed),
    expensesSource: declaredExpenses.gte(minimumExpenses) ? 'declared' : 'minimum',
    netIncome: money(new D(inputs.netMonthly)),
    countedRent: money(countedRent),
    existingRepayments: money(new D(inputs.repaymentsMonthly)),
    cardCommitment: money(cardCommitment),
    surplus: money(surplus),
    servicingLimit: limitMoney(servicingLimit),
    maxDtiMultiple: rule.maxDtiMultiple,
    dtiLimitRaw: dtiLimitRaw.gt(0) ? limitMoney(dtiLimitRaw) : money(dtiLimitRaw),
    dtiLimit: limitMoney(dtiLimit),
  };
}

export interface LenderComparison {
  results: LenderResult[];
  highestMaximum: string;
  leaderKeys: string[];
}

/** Applies every rule in order and finds all lenders sharing the highest offer. */
export function compareLenders(inputs: ScenarioInputs, rules: readonly LenderRule[]): LenderComparison {
  const results = rules.map((rule) => calculateLender(inputs, rule));
  const highest = D.max(0, ...results.map((result) => result.maximum));
  const leaderKeys = highest.isZero()
    ? []
    : results.filter((result) => highest.eq(result.maximum)).map((result) => result.lenderKey);
  return { results, highestMaximum: money(highest), leaderKeys };
}
