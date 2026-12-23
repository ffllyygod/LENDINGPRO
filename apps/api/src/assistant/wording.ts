import { Decimal } from 'decimal.js';
import type {
  InputChange,
  InputField,
  LenderResult,
  LimitType,
  PayPeriod,
  ScenarioInputs,
} from '../contracts.ts';

/** "$5,660.01", or "$935,000" when there are no cents. The sign is left to the sentence. */
export function money(amount: string | Decimal): string {
  const value = new Decimal(amount).abs();
  const [whole, cents] = value.toFixed(value.isInteger() ? 0 : 2).split('.');
  return `$${whole!.replace(/\B(?=(\d{3})+$)/g, ',')}${cents ? `.${cents}` : ''}`;
}

/** Limits are shown without cents, rounded down so they never look higher than they are. */
export const wholeMoney = (amount: string) => money(new Decimal(amount).floor());

export const percent = (basisPoints: number) => `${new Decimal(basisPoints).div(100).toFixed()}%`;

/** "Lender A or Lender B" */
export const either = (items: readonly string[]) =>
  new Intl.ListFormat('en-AU', { type: 'disjunction' }).format(items);

const PER: Record<PayPeriod, string> = {
  week: 'a week',
  fortnight: 'a fortnight',
  month: 'a month',
  year: 'a year',
};
export const perPeriod = (amount: string, per: PayPeriod) => `${money(amount)} ${PER[per]}`;

export const list = (items: readonly string[]) =>
  new Intl.ListFormat('en-AU', { type: 'conjunction' }).format(items);

export const years = (count: number) => `${count} ${count === 1 ? 'year' : 'years'}`;

export const limitWords = (limit: LimitType) =>
  limit === 'dti' ? 'debt-to-income (DTI)' : 'the monthly budget';

const FIELD_TEXT: Record<InputField, { label: string; verb: 'goes' | 'go'; unit: string }> = {
  applicantType: { label: 'The application', verb: 'goes', unit: '' },
  dependants: { label: 'Dependants', verb: 'go', unit: '' },
  netMonthly: { label: 'Net income', verb: 'goes', unit: ' a month' },
  grossAnnual: { label: 'Gross income', verb: 'goes', unit: ' a year' },
  rentMonthly: { label: 'Rental income', verb: 'goes', unit: ' a month' },
  livingMonthly: { label: 'Declared living expenses', verb: 'go', unit: ' a month' },
  repaymentsMonthly: { label: 'Existing loan repayments', verb: 'go', unit: ' a month' },
  loanBalances: { label: 'Existing loan balances', verb: 'go', unit: '' },
  cardLimits: { label: 'Credit card limits', verb: 'go', unit: '' },
  termYears: { label: 'The loan term', verb: 'goes', unit: ' years' },
};

/** "Credit card limits go from $15,000 to $5,000." */
export function changeSentence({ field, from, to }: InputChange): string {
  const { label, verb, unit } = FIELD_TEXT[field];
  return `${label} ${verb} from ${show(field, from)} to ${show(field, to)}${unit}.`;
}

function show(field: InputField, value: string): string {
  if (field === 'applicantType') return value === 'couple' ? 'a couple' : 'a single applicant';
  return field === 'dependants' || field === 'termYears' ? value : money(value);
}
/** "$13,388 a month" */
export const amountOf = (field: InputField, value: string) => show(field, value) + FIELD_TEXT[field].unit;
/** "net income", for the middle of a sentence. */
export const fieldName = (field: InputField) => FIELD_TEXT[field].label.toLowerCase();

/** Why this lender's maximum is what it is, with the figures behind it. */
export function limitSentence(result: LenderResult, inputs: ScenarioInputs): string {
  const name = result.lenderName;
  if (result.zeroReasons.length > 0) {
    const reasons: string[] = [];
    if (result.zeroReasons.includes('no_surplus')) {
      const surplus = new Decimal(result.surplus);
      reasons.push(
        surplus.isZero()
          ? 'nothing is left each month after expenses and debts'
          : `expenses and debts are ${money(surplus)} a month more than the income it counts`,
      );
    }
    if (result.zeroReasons.includes('dti_exhausted')) {
      reasons.push(
        new Decimal(inputs.grossAnnual).isZero()
          ? 'gross income is $0, so its debt-to-income (DTI) limit is $0'
          : `the ${money(inputs.loanBalances)} already owed uses up its debt-to-income (DTI) limit`,
      );
    }
    if (result.zeroReasons.includes('under_1000'))
      reasons.push('its limit is under $1,000, which rounds down to $0');
    return `${name} can’t lend: ${list(reasons)}.`;
  }
  const owed = new Decimal(inputs.loanBalances).isZero()
    ? ''
    : `, less ${money(inputs.loanBalances)} already owed`;
  const dti = `${new Decimal(result.maxDtiMultiple).toFixed()} times the ${money(inputs.grossAnnual)} gross income${owed}`;
  if (result.limitsTied) {
    return `${name} reaches both limits at the same amount, ${wholeMoney(result.dtiLimit)}.`;
  }
  if (result.limit === 'dti') {
    return (
      `${name} is limited by debt-to-income (DTI): ${dti}, is ${wholeMoney(result.dtiLimit)}. ` +
      `The monthly budget alone would support ${wholeMoney(result.servicingLimit)}.`
    );
  }
  return (
    `${name} is limited by the monthly budget: ${money(result.surplus)} is left each month, which can repay ` +
    `${wholeMoney(result.servicingLimit)} at its ${percent(result.assessmentRateBp)} test rate over ${years(inputs.termYears)}. ` +
    `DTI would allow ${wholeMoney(result.dtiLimit)}.`
  );
}

/** "Lender A and Lender C are limited by debt-to-income (DTI): 6 times…" */
export function sharedDtiSentence(results: readonly LenderResult[], inputs: ScenarioInputs): string {
  const { maxDtiMultiple, dtiLimit } = results[0]!;
  const owed = Number(inputs.loanBalances) === 0 ? '' : `, less ${money(inputs.loanBalances)} already owed`;
  return (
    `${list(results.map((result) => result.lenderName))} are limited by debt-to-income (DTI): ` +
    `${new Decimal(maxDtiMultiple).toFixed()} times the ${money(inputs.grossAnnual)} gross income${owed}, is ` +
    `${wholeMoney(dtiLimit)}. Their monthly budgets alone would support more.`
  );
}

/** What a lender's monthly budget allows, whether or not it is the limit that applies. */
export function budgetSentence(result: LenderResult, inputs: ScenarioInputs): string {
  const surplus = new Decimal(result.surplus);
  if (surplus.lte(0)) {
    const short = surplus.isZero() ? 'nothing left each month' : `a shortfall of ${money(surplus)} a month`;
    return `${result.lenderName} has ${short} after expenses and debts, so its budget supports no loan.`;
  }
  return (
    `${result.lenderName} has ${money(surplus)} left each month, which can repay ${wholeMoney(result.servicingLimit)} ` +
    `at its ${percent(result.assessmentRateBp)} test rate over ${years(inputs.termYears)}.`
  );
}

/** What a lender's debt-to-income limit allows, whether or not it is the one that applies. */
export function dtiSentence(result: LenderResult, inputs: ScenarioInputs): string {
  const owed = new Decimal(inputs.loanBalances).isZero()
    ? ''
    : ` and ${money(inputs.loanBalances)} already owed`;
  return (
    `${result.lenderName} allows total debt of up to ${new Decimal(result.maxDtiMultiple).toFixed()} times gross income. ` +
    `With ${money(inputs.grossAnnual)} a year${owed}, that leaves ${wholeMoney(result.dtiLimit)}.`
  );
}

/** What makes one lender's monthly budget limit differ from another's. */
export function budgetDifferences(result: LenderResult, other: LenderResult): string | null {
  const parts: string[] = [];
  const compare = (mine: string, theirs: string, text: string) => {
    if (!new Decimal(mine).eq(theirs)) parts.push(`${text} ${money(mine)} rather than ${money(theirs)}`);
  };
  compare(result.expensesUsed, other.expensesUsed, 'uses living expenses of');
  compare(result.countedRent, other.countedRent, 'counts rent of');
  compare(result.cardCommitment, other.cardCommitment, 'sets aside for cards');
  if (result.assessmentRateBp !== other.assessmentRateBp) {
    parts.push(
      `tests repayments at ${percent(result.assessmentRateBp)} rather than ${percent(other.assessmentRateBp)}`,
    );
  }
  if (parts.length === 0) return null;
  return `Compared with ${other.lenderName}, ${result.lenderName} ${list(parts)}.`;
}
