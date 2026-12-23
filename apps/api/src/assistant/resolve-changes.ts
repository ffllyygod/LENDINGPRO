import { Decimal } from 'decimal.js';
import { fieldErrors, scenarioInputsSchema } from '../common/inputs.schema.ts';
import { COUNTED_PER, convertPeriod } from '../common/pay-period.ts';
import type { EnteredAmount, InputChange, InputField, PeriodField, ScenarioInputs } from '../contracts.ts';
import {
  type LifeEvent,
  type NumberMention,
  clausesOf,
  endedFields,
  endsLoan,
  isHypothetical,
  lifeEvents,
  mentionsLoan,
  namesOneLoanPart,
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
  | LifeEvent
  | 'income_type_unclear'
  | 'change_unclear'
  | 'period_unclear'
  | 'to_or_by'
  | 'whole_years'
  | 'negative_amount'
  | 'card_balance'
  | 'part_of_cards'
  | 'part_of_loan'
  | 'part_unmatched'
  | 'percent_of_zero'
  | 'rent_paid'
  | 'no_loans'
  | 'not_allowed';

export type Resolution =
  | {
      ok: true;
      inputs: ScenarioInputs;
      changes: InputChange[];
      notes: ChangeNote[];
      /** An amount the user hopes to borrow, when the question names one next to a change. */
      goal: Decimal | null;
    }
  | { ok: false; reason: ClarifyReason; detail?: string };

export type ChangeNote =
  | { type: 'only_loan' }
  | { type: 'repayments_unchanged' }
  | { type: 'balances_unchanged' }
  | { type: 'income_unchanged' }
  | { type: 'net_unchanged' }
  | { type: 'gross_unchanged' }
  | { type: 'converted'; field: PeriodField; entered: EnteredAmount; counted: string }
  | { type: 'number_unused'; amount: string };

type ProposedChange = NonNullable<CalculateArguments['changes']>[number];

/** Words that must appear in the question before each input may change. */
const FIELD_WORDS: Record<NumericField, RegExp> = {
  dependants: /\b(?:child(?:ren)?|kids?|bab(?:y|ies)|dependants?|dependents?|son|daughter|twins)\b/i,
  netMonthly: /\b(?:net|take[\s-]?home|after[\s-]tax)\b/i,
  grossAnnual: /\b(?:gross|before[\s-]tax|pre-?tax)\b/i,
  rentMonthly: /\b(?:rent\w*|tenants?|investment propert\w+)\b/i,
  livingMonthly: /\b(?:living|expenses?|spend\w*|costs?|budget|household|outgoings)\b/i,
  repaymentsMonthly: /\b(?:repay\w*|payments?|instal\w*|loans?|debts?)\b/i,
  loanBalances: /\b(?:balances?|ow(?:e|es|ed|ing)|loans?|debts?|car)\b/i,
  cardLimits: /\b(?:cards?|credit limits?)\b/i,
  termYears: /\b(?:terms?|years?|yrs?)\b/i,
};
/** The client details that a question mentions by name. */
export const fieldsNamed = (question: string): NumericField[] =>
  NUMERIC_FIELDS.filter((field) => FIELD_WORDS[field].test(question));
const INCOME_FIELDS: readonly NumericField[] = ['netMonthly', 'grossAnnual'];
const COUPLE =
  /\b(?:couple|marr(?:y|ied|ies)|partner|joint|jointly|together|spouse|husband|wife|both|two applicants)\b/i;
const SINGLE =
  /\b(?:single|alone|sole|solo|divorc\w*|separate[ds]?|separation|split up|one applicant|(?:only|just) one|on (?:their|his|her) own|without (?:his|her|their|the) (?:wife|husband|partner|spouse)|by (?:themsel\w+|himself|herself))\b/i;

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
  const enteredAs = { ...baseline.enteredAs };
  const notes: ChangeNote[] = [];
  let proposed = proposal.changes ?? [];
  let loansCleared = false;
  let goal: Decimal | null = null;

  if (mentions.some((mention) => mention.negative)) return clarify('negative_amount');
  if (saysCardBalancePaid(question)) return clarify('card_balance');
  if (new Set(proposed.map((change) => change.field)).size !== proposed.length) {
    return clarify('change_unclear');
  }

  const isLoanField = ({ field }: ProposedChange) =>
    field === 'repaymentsMonthly' || field === 'loanBalances';
  // "No loan repayments" is a payment holiday. The balance is still owed.
  const onePart = namesOneLoanPart(question);
  let paysOff = proposal.pay_off_existing_loans === true;
  if (paysOff && onePart && !proposed.some(isLoanField)) {
    paysOff = false;
    proposed = [...proposed, { field: onePart, operation: 'set', value: 0 }];
  }
  const loanChanges = proposed.filter(isLoanField);
  const loanAmountGiven = loanChanges.some((change) => change.value > 0);
  const setsLoanToZero = loanChanges.some((change) => change.operation === 'set' && change.value === 0);
  const endsWholeLoan = loanChanges.length === 2 || (!onePart && endsLoanItself(question));
  const namesWholeLoan = setsLoanToZero && !loanAmountGiven && saysLoansCleared(question);
  if (paysOff || (namesWholeLoan && endsWholeLoan)) {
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
    const checked = checkAgainstQuestion(change, question, mentions, used);
    if (typeof checked === 'string') return clarify(checked);
    const { field, operation } = change;
    const current = new Decimal(baseline[field]);
    if (isPercent(operation) && current.isZero()) return clarify('percent_of_zero');
    let { value } = checked;
    if (checked.entered && isPeriodField(field)) {
      const counted = convertPeriod(checked.entered, COUNTED_PER[field]);
      notes.push({ type: 'converted', field, entered: checked.entered, counted });
      value = new Decimal(counted);
      if (operation === 'set') enteredAs[field] = checked.entered;
    }
    const target = apply(operation, value, current);
    // "Increase it to $5,000" when it is already $15,000 is a slip or a misreading.
    const wentUp = checked.mention?.direction === 'up';
    if (checked.mention?.isNewTotal && (wentUp ? target.lt(current) : target.gt(current))) {
      return clarify('to_or_by');
    }
    if (field === 'dependants' || field === 'termYears') next[field] = target.toNumber();
    else next[field] = target.toFixed();
  }

  if (proposal.applicant_type && proposal.applicant_type !== baseline.applicantType) {
    const evidence = proposal.applicant_type === 'couple' ? COUPLE : SINGLE;
    if (!evidence.test(question)) return clarify('change_unclear');
    next.applicantType = proposal.applicant_type;
  }

  // A changed amount is no longer the one that was typed, so forget its pay period.
  if (Object.keys(enteredAs).length > 0) {
    const kept = Object.entries(enteredAs).filter(
      ([field, entered]) =>
        entered !== baseline.enteredAs?.[field as PeriodField] ||
        next[field as InputField] === baseline[field as InputField],
    );
    next.enteredAs = Object.fromEntries(kept);
  }
  const valid = scenarioInputsSchema.safeParse(next);
  if (!valid.success) return clarify('not_allowed', fieldErrors(valid.error)[0]?.message);

  const changes = listChanges(baseline, valid.data);
  const incomeChanged = proposed.some(({ field }) => INCOME_FIELDS.includes(field));
  const who = next.applicantType !== baseline.applicantType;
  const [event] = lifeEvents(question).filter((one) => {
    if (one === 'who_applies') return !who && baseline.applicantType !== proposal.applicant_type;
    return one === 'one_off' || !incomeChanged;
  });
  const askedForChange = proposed.length > 0 || loansCleared || next.applicantType !== baseline.applicantType;
  if (event && (askedForChange || proposal.question_type === 'test_change' || isHypothetical(question))) {
    return clarify(event);
  }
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
    return { ok: true, inputs: valid.data, changes: [], notes: [], goal: null };
  }

  // A part that the question ends in words, such as "and no cards", must not be left out.
  const covered = new Set<InputField>(proposed.map(({ field }) => field));
  const missed = endedFields(question).some(
    (field) => !covered.has(field) && !new Decimal(baseline[field]).isZero(),
  );
  const missedLoan = endsLoan(question) && !loansCleared && loanChanges.length === 0;
  if (missed || missedLoan) return clarify('part_unmatched');

  const changed = new Set(changes.map((change) => change.field));
  if (who) {
    if (!changed.has('netMonthly') && !changed.has('grossAnnual')) notes.push({ type: 'income_unchanged' });
    else if (!changed.has('grossAnnual')) notes.push({ type: 'gross_unchanged' });
    else if (!changed.has('netMonthly')) notes.push({ type: 'net_unchanged' });
  }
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
    if (mention.isGoal && !goal) {
      goal = mention.value;
      continue;
    }
    const isCurrent = !mention.percent && onScreen.has(mention.value.toFixed());
    if (isCurrent && mention.meaning !== 'difference') continue;
    if (loansCleared && mentionsLoan(mention.clause)) return clarify('part_of_loan');
    // A lone amount may be a goal, such as "could they borrow $1m if…".
    if (!mention.isAmount || mention.meaning !== null) return clarify('part_unmatched');
    notes.push({ type: 'number_unused', amount: mention.value.toFixed() });
  }
  return { ok: true, inputs: valid.data, changes, notes, goal };
}

const isPeriodField = (field: NumericField): field is NumericField & PeriodField =>
  Object.hasOwn(COUNTED_PER, field);

/** The words that end a loan and the loan itself are in the same part of the question. */
const endsLoanItself = (question: string) =>
  clausesOf(question).some((clause) => mentionsLoan(clause) && saysLoansCleared(clause));

interface Checked {
  value: Decimal;
  /** Set when the amount is for another period than the calculator counts in. */
  entered: EnteredAmount | null;
  mention: (NumberMention & { isNewTotal: boolean }) | null;
}

/** Finds the words that support this change, or returns why the question does not support it. */
function checkAgainstQuestion(
  { field, operation, value }: ProposedChange,
  question: string,
  mentions: NumberMention[],
  used: Set<NumberMention>,
): Checked | ClarifyReason {
  if (!FIELD_WORDS[field].test(question)) {
    return INCOME_FIELDS.includes(field) ? 'income_type_unclear' : 'change_unclear';
  }
  if (field === 'rentMonthly' && saysRentPaid(question)) return 'rent_paid';
  if (field === 'cardLimits' && operation === 'set' && value === 0 && saysSomeCards(question)) {
    return 'part_of_cards';
  }
  // The calculator counts whole years, so 24 months is accepted as 24 or as 2.
  const yearsIn = (mention: NumberMention) => mention.value.div(12);
  const isTermInMonths = (mention: NumberMention) => field === 'termYears' && mention.inMonths;
  const matches = mentions.filter(
    (mention) =>
      mention.percent === isPercent(operation) &&
      (mention.value.eq(value) || (isTermInMonths(mention) && yearsIn(mention).eq(value))),
  );
  if (matches.length === 0) {
    const endsIt = clausesOf(question).some((clause) => FIELD_WORDS[field].test(clause) && saysNone(clause));
    return operation === 'set' && value === 0 && endsIt
      ? { value: new Decimal(0), entered: null, mention: null }
      : 'change_unclear';
  }
  // Two amounts in one question must not be swapped, so each belongs to the detail named beside it.
  const beside = matches.filter((mention) => belongsTo(mention, field));
  if (beside.length === 0) return 'part_unmatched';
  const agreeing = beside.filter((mention) => {
    if (operation === 'set') return mention.meaning !== 'difference';
    if (mention.meaning === 'target') return false;
    return mention.direction === null || mention.direction === (isIncrease(operation) ? 'up' : 'down');
  });
  const mention = agreeing.find((one) => !used.has(one)) ?? agreeing[0];
  if (!mention) return 'to_or_by';
  if (mention.negated) return 'change_unclear';
  used.add(mention);

  const isNewTotal = operation === 'set' && mention.meaning === 'target' && mention.direction !== null;
  const found = { value: mention.value, entered: null, mention: { ...mention, isNewTotal } };
  if (isTermInMonths(mention)) {
    const inYears = yearsIn(mention);
    return inYears.isInteger() ? { ...found, value: inYears } : 'whole_years';
  }
  if (isPeriodField(field) && !mention.percent && mention.period && mention.period !== COUNTED_PER[field]) {
    if (mention.period === 'other') return 'period_unclear';
    return { ...found, entered: { amount: mention.value.toFixed(), per: mention.period } };
  }
  return found;
}

/** False when the words around a number name another detail and not this one. */
function belongsTo({ clause }: NumberMention, field: NumericField): boolean {
  return FIELD_WORDS[field].test(clause) || !NUMERIC_FIELDS.some((other) => FIELD_WORDS[other].test(clause));
}

function apply(operation: Operation, value: Decimal, current: Decimal): Decimal {
  switch (operation) {
    case 'set':
      return value;
    case 'increase_by':
      return current.plus(value);
    case 'decrease_by':
      return current.minus(value);
    case 'increase_by_percent':
      return current.times(value.plus(100)).div(100).toDecimalPlaces(2);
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
