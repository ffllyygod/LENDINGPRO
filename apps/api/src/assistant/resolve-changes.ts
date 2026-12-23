import { Decimal } from 'decimal.js';
import { fieldErrors, scenarioInputsSchema } from '../common/inputs.schema.ts';
import type { InputChange, InputField, ScenarioInputs } from '../contracts.ts';
import {
  type NumberMention,
  isHypothetical,
  mentionsLoan,
  numberMentions,
  saysCardBalancePaid,
  saysEveryLoan,
  saysLoansCleared,
  saysNone,
  saysPartOfLoans,
  saysRentPaid,
  saysSomeCards,
  soundsLikeChange,
} from './question.ts';
import { type CalculateArguments, NUMERIC_FIELDS, type NumericField, type Operation } from './tools.ts';

export type ClarifyReason =
  | 'income_type_unclear'
  | 'change_unclear'
  | 'period_unclear'
  | 'to_or_by'
  | 'card_balance'
  | 'part_of_cards'
  | 'part_of_loan'
  | 'part_unmatched'
  | 'percent_of_zero'
  | 'rent_paid'
  | 'no_loans'
  | 'not_allowed';

export type Resolution =
  | { ok: true; inputs: ScenarioInputs; changes: InputChange[]; notes: ChangeNote[] }
  | { ok: false; reason: ClarifyReason; detail?: string };

export type ChangeNote =
  | { type: 'only_loan' }
  | { type: 'repayments_unchanged' }
  | { type: 'balances_unchanged' }
  | { type: 'income_unchanged' }
  | { type: 'number_unused'; amount: string };

type ProposedChange = NonNullable<CalculateArguments['changes']>[number];

/** Words that must appear in the question before each input may change. */
const FIELD_WORDS: Record<NumericField, RegExp> = {
  dependants: /\b(?:child(?:ren)?|kids?|bab(?:y|ies)|dependants?|dependents?|son|daughter)\b/i,
  netMonthly: /\b(?:net|take[\s-]?home|after[\s-]tax)\b/i,
  grossAnnual: /\b(?:gross|before[\s-]tax|pre-?tax)\b/i,
  rentMonthly: /\b(?:rent\w*|tenants?)\b/i,
  livingMonthly: /\b(?:living|expenses?|spend\w*|costs?|budget|household|outgoings)\b/i,
  repaymentsMonthly: /\b(?:repay\w*|payments?|instal\w*|loans?|debts?)\b/i,
  loanBalances: /\b(?:balances?|ow(?:e|es|ed|ing)|loans?|debts?|car)\b/i,
  cardLimits: /\b(?:cards?|credit limits?)\b/i,
  termYears: /\b(?:terms?|years?|yrs?)\b/i,
};
const INCOME_FIELDS: readonly NumericField[] = ['netMonthly', 'grossAnnual'];
const MONTHLY_FIELDS: readonly NumericField[] = [
  'netMonthly',
  'rentMonthly',
  'livingMonthly',
  'repaymentsMonthly',
];
const COUPLE = /\b(?:couple|partner|joint|jointly|together|spouse|husband|wife|both|two applicants)\b/i;
const SINGLE =
  /\b(?:single|alone|sole|solo|one applicant|(?:only|just) one|on (?:their|his|her) own|without (?:his|her|their|the) (?:wife|husband|partner|spouse)|by (?:themsel\w+|himself|herself))\b/i;

const isPercent = (operation: Operation) => operation.endsWith('_percent');
const isIncrease = (operation: Operation) => operation.startsWith('increase');
const clarify = (reason: ClarifyReason, detail?: string): Resolution => ({
  ok: false,
  reason,
  ...(detail !== undefined && { detail }),
});

/**
 * Turns the model's proposal into new inputs, or into a question for the user.
 * The model only names a field, an operation and a number from the question.
 * Anything the question does not support is refused here, and so is a proposal
 * that leaves part of the question out. Every sum is done here too.
 */
export function resolveChanges(
  proposal: CalculateArguments,
  question: string,
  baseline: ScenarioInputs,
): Resolution {
  const mentions = numberMentions(question);
  const used = new Set<NumberMention>();
  const next: ScenarioInputs = { ...baseline };
  const notes: ChangeNote[] = [];
  let proposed = proposal.changes ?? [];
  let loansCleared = false;

  if (saysCardBalancePaid(question)) return clarify('card_balance');
  if (new Set(proposed.map((change) => change.field)).size !== proposed.length) {
    return clarify('change_unclear');
  }

  const isLoanField = ({ field }: ProposedChange) =>
    field === 'repaymentsMonthly' || field === 'loanBalances';
  const loanChanges = proposed.filter(isLoanField);
  const loanAmountGiven = loanChanges.some((change) => change.value > 0);
  const setsLoanToZero = loanChanges.some((change) => change.operation === 'set' && change.value === 0);
  if (proposal.pay_off_existing_loans || (setsLoanToZero && !loanAmountGiven && saysLoansCleared(question))) {
    if (!saysLoansCleared(question)) return clarify('change_unclear');
    if (loanAmountGiven || saysPartOfLoans(question)) return clarify('part_of_loan');
    if (new Decimal(baseline.loanBalances).isZero() && new Decimal(baseline.repaymentsMonthly).isZero()) {
      return clarify('no_loans');
    }
    loansCleared = true;
    next.repaymentsMonthly = '0';
    next.loanBalances = '0';
    proposed = proposed.filter((change) => !isLoanField(change));
    mentions.filter((mention) => mention.value.isZero()).forEach((mention) => used.add(mention));
    if (!saysEveryLoan(question)) notes.push({ type: 'only_loan' });
  }

  for (const change of proposed) {
    const problem = checkAgainstQuestion(change, question, mentions, used);
    if (problem) return clarify(problem);
    const current = new Decimal(baseline[change.field]);
    if (isPercent(change.operation) && current.isZero()) return clarify('percent_of_zero');
    const target = apply(change, current);
    if (change.field === 'dependants' || change.field === 'termYears') next[change.field] = target.toNumber();
    else next[change.field] = target.toFixed();
  }

  if (proposal.applicant_type && proposal.applicant_type !== baseline.applicantType) {
    const evidence = proposal.applicant_type === 'couple' ? COUPLE : SINGLE;
    if (!evidence.test(question)) return clarify('change_unclear');
    next.applicantType = proposal.applicant_type;
    notes.push({ type: 'income_unchanged' });
  }

  // A changed amount is no longer the one that was typed, so forget its pay period.
  if (baseline.enteredAs) {
    const kept = Object.entries(baseline.enteredAs).filter(
      ([field]) => next[field as InputField] === baseline[field as InputField],
    );
    next.enteredAs = Object.fromEntries(kept);
  }
  const valid = scenarioInputsSchema.safeParse(next);
  if (!valid.success) return clarify('not_allowed', fieldErrors(valid.error)[0]?.message);

  const changes = listChanges(baseline, valid.data);
  const askedForChange = proposed.length > 0 || loansCleared || next.applicantType !== baseline.applicantType;
  if (!askedForChange) {
    const hasNumber = mentions.some((mention) => mention.isAmount || mention.percent);
    // A what-if must never be answered with the unchanged figures.
    if (
      proposal.question_type === 'test_change' ||
      isHypothetical(question) ||
      (hasNumber && soundsLikeChange(question))
    ) {
      return clarify('change_unclear');
    }
    return { ok: true, inputs: valid.data, changes: [], notes: [] };
  }

  const changed = new Set(changes.map((change) => change.field));
  if (changed.has('loanBalances') && !changed.has('repaymentsMonthly')) {
    notes.push({ type: 'repayments_unchanged' });
  }
  if (changed.has('repaymentsMonthly') && !changed.has('loanBalances')) {
    if (!new Decimal(baseline.loanBalances).isZero()) notes.push({ type: 'balances_unchanged' });
  }
  // Every number must be accounted for: used, already on screen, or pointed out.
  const onScreen = new Set(NUMERIC_FIELDS.map((field) => new Decimal(baseline[field]).toFixed()));
  for (const mention of mentions) {
    if (used.has(mention) || mention.isLoose) continue;
    const isCurrent = !mention.percent && onScreen.has(mention.value.toFixed());
    if (isCurrent && mention.meaning !== 'difference') continue;
    if (loansCleared && mentionsLoan(mention.clause)) return clarify('part_of_loan');
    // A lone amount may be a goal, such as "could they borrow $1m if…".
    if (!mention.isAmount || mention.meaning !== null) return clarify('part_unmatched');
    notes.push({ type: 'number_unused', amount: mention.value.toFixed() });
  }
  return { ok: true, inputs: valid.data, changes, notes };
}

/** Returns why the question does not support this change, or null if it does. */
function checkAgainstQuestion(
  { field, operation, value }: ProposedChange,
  question: string,
  mentions: NumberMention[],
  used: Set<NumberMention>,
): ClarifyReason | null {
  if (!FIELD_WORDS[field].test(question)) {
    return INCOME_FIELDS.includes(field) ? 'income_type_unclear' : 'change_unclear';
  }
  if (field === 'rentMonthly' && saysRentPaid(question)) return 'rent_paid';
  if (field === 'cardLimits' && operation === 'set' && value === 0 && saysSomeCards(question)) {
    return 'part_of_cards';
  }
  const matches = mentions.filter(
    (mention) => mention.value.eq(value) && mention.percent === isPercent(operation),
  );
  if (matches.length === 0) {
    return operation === 'set' && value === 0 && saysNone(question) ? null : 'change_unclear';
  }
  const agrees = matches.find((mention) => {
    if (operation === 'set') return mention.meaning !== 'difference';
    if (mention.meaning === 'target') return false;
    return mention.direction === null || mention.direction === (isIncrease(operation) ? 'up' : 'down');
  });
  if (!agrees) return 'to_or_by';
  used.add(agrees);

  if (!agrees.percent && agrees.period !== null) {
    const expected = MONTHLY_FIELDS.includes(field) ? 'month' : field === 'grossAnnual' ? 'year' : null;
    if (expected !== null && agrees.period !== expected) return 'period_unclear';
  }
  return null;
}

function apply({ operation, value }: ProposedChange, current: Decimal): Decimal {
  switch (operation) {
    case 'set':
      return new Decimal(value);
    case 'increase_by':
      return current.plus(value);
    case 'decrease_by':
      return current.minus(value);
    case 'increase_by_percent':
      return current.times(new Decimal(100).plus(value)).div(100).toDecimalPlaces(2);
    case 'decrease_by_percent':
      return current.times(new Decimal(100).minus(value)).div(100).toDecimalPlaces(2);
  }
}

export function listChanges(from: ScenarioInputs, to: ScenarioInputs): InputChange[] {
  return (Object.keys(from) as (keyof ScenarioInputs)[])
    .filter((field) => field !== 'enteredAs')
    .filter((field) => String(from[field]) !== String(to[field]))
    .map((field) => ({ field, from: String(from[field]), to: String(to[field]) }));
}
