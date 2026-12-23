import { Decimal } from 'decimal.js';
import { listChanges } from '../common/input-changes.ts';
import { fieldErrors, scenarioInputsSchema } from '../common/inputs.schema.ts';
import { COUNTED_PER, convertPeriod } from '../common/pay-period.ts';
import type { EnteredAmount, InputField, PeriodField, ScenarioInputs } from '../contracts.ts';
import { type NumberMention, clauseAround, numberMentions } from './question.ts';
import {
  type CalculateArguments,
  NUMERIC_FIELDS,
  type NumericField,
  type Operation,
  type RespondReason,
} from './tools.ts';

export type ClarifyReason =
  | Exclude<RespondReason, 'personal_advice' | 'unrelated' | 'lender_rules'>
  | 'part_unmatched'
  | 'target_unclear'
  | 'period_unclear'
  | 'to_or_by'
  | 'whole_years'
  | 'negative_amount'
  | 'percent_of_zero'
  | 'no_loans'
  | 'not_solvable'
  | 'not_allowed';

export type ChangeNote =
  | { type: 'only_loan' | 'repayments_unchanged' | 'balances_unchanged' }
  | { type: 'income_unchanged' | 'net_unchanged' | 'gross_unchanged' }
  | { type: 'converted'; field: PeriodField; entered: EnteredAmount; counted: string }
  | { type: 'number_unused'; amount: string }
  | { type: 'part_unused'; text: string }
  | { type: 'replaced'; fields: InputField[] };

export type Resolution =
  | {
      ok: true;
      inputs: ScenarioInputs;
      /** True when the question itself changes something. */
      hasChanges: boolean;
      /** True when a change from an earlier question is still in the details. */
      keepsChange: boolean;
      notes: ChangeNote[];
      /** The loan the client hopes for, when the question names one. */
      target: Decimal | null;
    }
  | { ok: false; reason: ClarifyReason; detail?: string };

/** What the user has written, and the client details it applies to. */
export interface Conversation {
  question: string;
  /** The last question, when this one continues from it. */
  previous?: { question: string; answered: boolean; earlier?: string } | undefined;
  /** The details to continue from, which may hold changes from earlier questions. */
  start: ScenarioInputs;
  /** The details on screen, when they differ from the start. */
  screen?: ScenarioInputs;
  /** Loan amounts already on screen, which a question may repeat. */
  shown?: readonly string[];
}

type ProposedChange = NonNullable<CalculateArguments['changes']>[number];

/** Words that name a detail. They catch an amount given to the wrong one, and help compare options. */
const FIELD_WORDS: Record<NumericField, RegExp> = {
  dependants: /\b(?:child(?:ren)?|kids?|bab(?:y|ies)|dependants?|dependents?|twins)\b/i,
  netMonthly: /\b(?:net|take[\s-]?home|after[\s-]tax)\b/i,
  grossAnnual: /\b(?:gross|before[\s-]tax|pre-?tax)\b/i,
  rentMonthly: /\b(?:rent\w*|tenants?)\b/i,
  livingMonthly: /\b(?:living|expenses?|spend\w*)\b/i,
  repaymentsMonthly: /\b(?:repay\w*|instal\w*|(?:loan|debt) payments?|loans?|debts?)\b/i,
  loanBalances: /\b(?:balances?|ow(?:e|es|ed|ing)|(?:loans?|debts?)(?! (?:re)?pay))\b/i,
  cardLimits: /\bcards?\b/i,
  termYears: /\b(?:terms?|years?|yrs?)\b/i,
};
/** Only some of the cards or loans, so the total that is left is not known. */
const PART_OF = /\b(?:one|two|some|part|half|most) of\b|\bhalf\b|\bpart(?:ly|ially)\b/i;
const CARD_BALANCE = /\b(?:pa(?:y|ys|id|ying)|balances?|debt|ow(?:e|es|ed|ing))\b/i;
/** Rent the client pays for their own home. The calculator only knows rent they receive. */
const RENT_PAID =
  /\bpa(?:y|ys|id|ying)\b[^.?!]*\brent\b|\brent\b[^.?!]*\b(?:they|he|she|we|i) pa(?:y|ys|id)\b|\brent\b[^.?!]*\bwhere (?:they|he|she|we|i) lives?\b/i;
const RENT_RECEIVED = /\b(?:tenants?|rental income|receiv\w*|investment)\b/i;
/** "Lower their card limits" gives no amount, so it cannot mean zero. */
const NO_AMOUNT_GIVEN =
  /^(?!.*\b(?:zero|none|nothing|no)\b).*\b(?:reduc\w*|lower\w*|cut\w*|drop\w*|decreas\w*|less|fewer|chang\w*)\b/i;
export const fieldsNamed = (text: string): NumericField[] =>
  NUMERIC_FIELDS.filter((field) => FIELD_WORDS[field].test(text));

/** "And if it rose by $800?" gives another amount to try. These words ask for it on top. */
const ON_TOP = /\b(?:another|further|again|extra|additional|also|too)\b|\bon top\b|\bas well\b/i;
const INSTEAD = /\b(?:instead|rather)\b/i;
const EVERY_LOAN = /\b(?:all|every\w*|both|whole|full\w*|entire\w*)\b/i;
const SUPPOSES_MORE = /^\s*(?:(?:and|or|but)\s+)?(?:without|with (?:no|only)|if)\b/i;
const SUPPOSES = /\b(?:what if|if (?:they|we|i|he|she|my|their|the client) (?!wants?\b|needs?\b))/i;

class NeedsAnswer extends Error {
  constructor(
    readonly reason: ClarifyReason,
    readonly detail?: string,
  ) {
    super(reason);
  }
}

/**
 * Turns the model's proposal into new client details, or into a question for the
 * user. The model says which detail changes and quotes the words that say so.
 * The server reads the number, its unit, and "to" or "by" from those words, and
 * does every sum. A number that nothing used is never dropped quietly.
 */
export function resolveChanges(proposal: CalculateArguments, conversation: Conversation): Resolution {
  try {
    return resolve(proposal, conversation);
  } catch (error) {
    if (!(error instanceof NeedsAnswer)) throw error;
    const { reason, detail } = error;
    return { ok: false, reason, ...(detail !== undefined && { detail }) };
  }
}

function resolve(
  proposal: CalculateArguments,
  { question, previous, start: latest, screen = latest, shown = [] }: Conversation,
): Resolution {
  const now = new Source(question);
  // A question that still needed a detail is asked again together with the reply to it.
  const pending = previous && !previous.answered ? new Source(previous.question) : null;
  const sources = pending ? [now, pending] : [now];
  // Answered questions explain this one, but their changes were already made.
  const past = [previous?.answered ? previous.question : null, previous?.earlier]
    .filter((text) => text != null)
    .map((text) => new Source(text));
  if (now.mentions.some((mention) => mention.negative)) throw new NeedsAnswer('negative_amount');
  if (proposal.left_out && sources.some((source) => source.quotes(proposal.left_out!))) {
    throw new NeedsAnswer('part_unmatched', proposal.left_out);
  }

  const notes: ChangeNote[] = [];
  // A loan with nothing owed has no repayments either, unless the question gives the new balance.
  const isCleared = ({ field, operation, value, quote }: ProposedChange) =>
    field === 'loanBalances' &&
    operation === 'set' &&
    value === 0 &&
    !sources.some((source) => source.inside(quote)?.some((mention) => !mention.isLoose));
  const clearsLoans = proposal.pay_off_existing_loans || proposal.changes?.some(isCleared);
  // Models may repeat a change from the last question. It is already in the starting details.
  const isAlreadyMade = ({ quote }: ProposedChange) =>
    !sources.some((source) => source.quotes(quote)) && past.some((source) => source.quotes(quote));
  const repeated = (proposal.changes ?? []).filter(isAlreadyMade);
  const changes = (proposal.changes ?? []).filter(
    (change) =>
      !repeated.includes(change) && !(clearsLoans && change.value === 0 && isLoanField(change.field)),
  );
  const changed = new Set<InputField>(changes.map(({ field }) => field));
  if (changed.size !== changes.length) throw new NeedsAnswer('change_unclear');

  const isPaidOff = past.length > 0 && !hasLoans(latest) && hasLoans(screen);
  const start = withoutReplaced(
    sources.map(({ text }) => text).join(' '),
    [
      ...changed,
      ...(clearsLoans && !isPaidOff ? (['repaymentsMonthly', 'loanBalances'] as const) : []),
      ...(proposal.applicant_type ? (['applicantType'] as const) : []),
    ],
    latest,
    screen,
    notes,
  );
  const next: ScenarioInputs = { ...start };
  const enteredAs = { ...start.enteredAs };
  // "Both" answers "net or gross?", but only when the model then changes both.
  const coversBothIncomes =
    pending !== null && /\bboth\b/i.test(question) && changed.has('netMonthly') && changed.has('grossAnnual');
  for (const change of changes) {
    const { field, operation } = change;
    const { mention, value, entered, isSettled } = findAmount(change, now, pending, coversBothIncomes);
    const current = new Decimal(start[field]);
    if (isPercent(operation) && current.isZero()) throw new NeedsAnswer('percent_of_zero');
    let amount = value;
    if (entered && isPeriodField(field)) {
      const counted = convertPeriod(entered, COUNTED_PER[field]);
      notes.push({ type: 'converted', field, entered, counted });
      amount = new Decimal(counted);
      if (operation === 'set') enteredAs[field] = entered;
    }
    const result = apply(operation, amount, current);
    // "Increase it to $5,000" when it is already $15,000 is a slip or a misreading.
    if (operation === 'set' && mention?.meaning === 'target' && mention.direction && !isSettled) {
      const wrongWay = mention.direction === 'up' ? result.lt(current) : result.gt(current);
      if (wrongWay) throw new NeedsAnswer('to_or_by');
    }
    if (field === 'dependants' || field === 'termYears') next[field] = result.toNumber();
    else next[field] = result.toFixed();
  }

  if (clearsLoans) {
    const partOf = sources.some(({ text }) => PART_OF.test(text));
    const isPart = PART_OF.test(question) || (partOf && !EVERY_LOAN.test(question));
    if (isPart || changes.some(({ field }) => isLoanField(field))) throw new NeedsAnswer('part_of_loan');
    if (!hasLoans(start) && !isPaidOff) throw new NeedsAnswer('no_loans');
    next.repaymentsMonthly = '0';
    next.loanBalances = '0';
    now.mentions.filter(({ value }) => value.isZero()).forEach((mention) => now.used.add(mention));
    const coversAll =
      [...sources, ...past].some(({ text }) => /\b(?:loans|debts)\b/i.test(text)) ||
      (proposal.changes?.filter(({ field }) => isLoanField(field)).length ?? 0) > 1;
    if (!coversAll) notes.push({ type: 'only_loan' });
  } else if (changed.has('loanBalances') !== changed.has('repaymentsMonthly')) {
    if (changed.has('loanBalances')) notes.push({ type: 'repayments_unchanged' });
    else if (Number(start.loanBalances) > 0) notes.push({ type: 'balances_unchanged' });
  }

  const applicants = proposal.applicant_type ?? start.applicantType;
  if (applicants !== start.applicantType) {
    next.applicantType = applicants;
    const [net, gross] = [changed.has('netMonthly'), changed.has('grossAnnual')];
    if (!net || !gross) {
      notes.push({ type: net ? 'gross_unchanged' : gross ? 'net_unchanged' : 'income_unchanged' });
    }
  }

  const target = findTarget(proposal, sources, past);
  const hasChanges = changes.length > 0 || Boolean(clearsLoans) || Boolean(proposal.applicant_type);
  // A what-if must never be answered with the unchanged figures.
  // "And for Lender B?" changes nothing new, but "and without the cards?" does.
  const isNew = fieldsNamed(question).some((field) => !repeated.some((change) => change.field === field));
  const asksChange =
    (proposal.question_type === 'test_change' && (past.length === 0 || isNew)) ||
    (proposal.question_type !== 'work_backwards' &&
      (SUPPOSES.test(question) || (past.length > 0 && isNew && SUPPOSES_MORE.test(question))));
  if (!hasChanges && asksChange) {
    throw new NeedsAnswer('change_unclear');
  }
  // "Why is it $926,000?" repeats a figure. It does not ask to change one.
  const asksWhy = !hasChanges && /^\s*(?:why|how come)\b/i.test(question);
  const unused = asksWhy ? [] : now.unusedNumbers(start, shown);
  if (clearsLoans && unused.length > 0) throw new NeedsAnswer('part_of_loan');
  for (const mention of unused) {
    // A spare amount may be background. A spare "by $500" or "3 kids" is part of the question.
    if (!mention.isAmount || mention.meaning !== null) {
      throw new NeedsAnswer('part_unmatched', question.slice(mention.start, mention.end).trim());
    }
    notes.push({ type: 'number_unused', amount: mention.value.toFixed() });
  }
  // The question that needed a detail may hold more than the reply was about.
  const replyHasNumbers = now.mentions.some((mention) => !mention.isLoose);
  for (const mention of pending?.unusedNumbers(start, shown) ?? []) {
    if (now.mentions.some(({ value }) => value.eq(mention.value))) continue;
    const text = pending!.text.slice(mention.start, mention.end).trim();
    if (!replyHasNumbers) throw new NeedsAnswer('part_unmatched', text);
    notes.push({ type: 'part_unused', text });
  }
  if (Object.keys(enteredAs).length > 0) {
    // A changed amount is no longer the one that was typed, so forget its pay period.
    const kept = Object.entries(enteredAs).filter(([key, entered]) => {
      const field = key as PeriodField;
      return entered !== start.enteredAs?.[field] || next[field] === start[field];
    });
    next.enteredAs = Object.fromEntries(kept);
  }
  const valid = scenarioInputsSchema.safeParse(next);
  if (!valid.success) throw new NeedsAnswer('not_allowed', fieldErrors(valid.error)[0]?.message);
  const keepsChange = listChanges(screen, start).length > 0;
  return { ok: true, inputs: valid.data, hasChanges, keepsChange, notes, target };
}

/**
 * Another amount for a detail that an earlier question changed replaces that
 * change, unless the words ask for it on top. "Instead" replaces them all.
 */
function withoutReplaced(
  text: string,
  fields: readonly InputField[],
  latest: ScenarioInputs,
  screen: ScenarioInputs,
  notes: ChangeNote[],
): ScenarioInputs {
  const made = listChanges(screen, latest).map(({ field }) => field);
  const again = made.filter((field) => fields.includes(field));
  const isInstead = INSTEAD.test(text);
  const replaced =
    again.length > 0
      ? isInstead || !ON_TOP.test(text)
        ? again
        : []
      : isInstead && fields.length > 0
        ? made
        : [];
  if (replaced.length === 0) return latest;
  notes.push({ type: 'replaced', fields: replaced });
  const start: ScenarioInputs = { ...latest };
  const enteredAs = { ...latest.enteredAs };
  for (const field of replaced) {
    Object.assign(start, { [field]: screen[field] });
    if (!Object.hasOwn(COUNTED_PER, field)) continue;
    const typed = screen.enteredAs?.[field as PeriodField];
    if (typed) enteredAs[field as PeriodField] = typed;
    else delete enteredAs[field as PeriodField];
  }
  if (latest.enteredAs || Object.keys(enteredAs).length > 0) start.enteredAs = enteredAs;
  return start;
}

const hasLoans = ({ loanBalances, repaymentsMonthly }: ScenarioInputs) =>
  Number(loanBalances) > 0 || Number(repaymentsMonthly) > 0;

/** One question, its numbers, and which of them have been used. */
class Source {
  readonly mentions: NumberMention[];
  readonly used = new Set<NumberMention>();

  constructor(readonly text: string) {
    this.mentions = numberMentions(text);
  }

  /** Every number must be used, already on screen, or pointed out. */
  unusedNumbers(start: ScenarioInputs, shown: readonly string[]): NumberMention[] {
    const onScreen = [...NUMERIC_FIELDS.map((field) => start[field]), ...shown];
    return this.mentions.filter((mention) => {
      if (this.used.has(mention) || mention.isLoose) return false;
      const isRepeated = !mention.percent && onScreen.some((amount) => mention.value.eq(amount));
      return !isRepeated || mention.meaning === 'difference';
    });
  }

  quotes(quote: string): boolean {
    return this.positions(quote).length > 0;
  }

  /** The numbers inside the quoted words, or null when those words are not in the text. */
  inside(quote: string): NumberMention[] | null {
    const spans = this.positions(quote);
    if (spans.length === 0) return null;
    return this.mentions.filter(({ start, end }) => spans.some(([from, to]) => start < to && end > from));
  }

  private positions(quote: string): [from: number, to: number][] {
    const words = quote
      .toLowerCase()
      .replaceAll('\u2019', "'")
      .match(/[^\s"\u201c\u201d]+/g);
    if (!words) return [];
    const pattern = words.map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+');
    const text = this.text.toLowerCase().replaceAll('\u2019', "'");
    return [...text.matchAll(new RegExp(pattern, 'g'))].map((match) => [
      match.index,
      match.index + match[0].length,
    ]);
  }
}

interface Amount {
  value: Decimal;
  /** Set when the amount is for another period than the calculator counts in. */
  entered: EnteredAmount | null;
  mention: NumberMention | null;
  /** The user was asked "to or by?" and has said which. */
  isSettled: boolean;
}

/** The answer to "is that the new amount, or the size of the change?" */
function meaningIn(reply: string): 'target' | 'difference' | null {
  const isTarget = /\b(?:to|new|total)\b/i.test(reply);
  const isDifference = /\b(?:by|size|difference)\b/i.test(reply);
  return isTarget === isDifference ? null : isTarget ? 'target' : 'difference';
}

/** Reads the amount for one change from the words the model quoted for it. */
function findAmount(
  { field, operation, value, quote }: ProposedChange,
  now: Source,
  pending: Source | null,
  coversBothIncomes: boolean,
): Amount {
  const sources = pending ? [now, pending] : [now];
  const source = sources.find((one) => one.quotes(quote));
  if (!source) throw new NeedsAnswer('change_unclear');
  const named = fieldsNamed(quote);
  if (named.length > 0 && !named.includes(field)) throw new NeedsAnswer('part_unmatched', quote);
  // Net income sets one limit and gross income the other, so a guess could be badly wrong.
  if (
    (field === 'netMonthly' || field === 'grossAnnual') &&
    !sources.some(({ text }) => FIELD_WORDS[field].test(text)) &&
    !coversBothIncomes
  ) {
    throw new NeedsAnswer('income_type_unclear');
  }

  if (field === 'rentMonthly' && RENT_PAID.test(source.text) && !RENT_RECEIVED.test(source.text)) {
    throw new NeedsAnswer('rent_paid');
  }
  // Lenders count a card's limit. Paying off what is owed on it changes nothing.
  if (field === 'cardLimits' && CARD_BALANCE.test(quote) && !/\b(?:clos|cancel|limit)/i.test(quote)) {
    throw new NeedsAnswer('card_balance');
  }
  const inQuote = source.inside(quote)!.filter((mention) => !mention.isLoose);
  if (inQuote.length === 0) {
    if (field === 'cardLimits' && PART_OF.test(quote)) throw new NeedsAnswer('part_of_cards');
    // "The tenants moved out" gives no number, and can only mean none are left.
    const isNone = operation === 'set' && value === 0 && !NO_AMOUNT_GIVEN.test(quote);
    if (!isNone) throw new NeedsAnswer('change_unclear');
    return { value: new Decimal(0), entered: null, mention: null, isSettled: false };
  }
  // The calculator counts whole years, so "24 months" may arrive as 24 or as 2.
  const inYears = (mention: NumberMention) => field === 'termYears' && mention.inMonths;
  const matches = inQuote.filter(
    (mention) =>
      mention.percent === isPercent(operation) &&
      (mention.value.eq(value) || (inYears(mention) && mention.value.div(12).eq(value))),
  );
  if (matches.length === 0) throw new NeedsAnswer('change_unclear');
  // A long quote can hold two amounts, so the words beside the number decide which detail it is for.
  const beside = matches.filter(({ start }) => {
    const names = fieldsNamed(clauseAround(source.text, start));
    return names.length === 0 || names.includes(field);
  });
  if (beside.length === 0) throw new NeedsAnswer('part_unmatched', quote);
  const settled = source === pending ? meaningIn(now.text) : null;
  const isSettled = settled !== null;
  const mention = beside.find((one) => {
    const meaning = settled ?? one.meaning;
    if (operation === 'set') return meaning !== 'difference';
    if (meaning === 'target') return false;
    return one.direction === null || one.direction === (operation.startsWith('increase') ? 'up' : 'down');
  });
  if (!mention) throw new NeedsAnswer('to_or_by');
  if (mention.negative) throw new NeedsAnswer('negative_amount');
  // One amount for net and gross. A percentage suits both, but "$1,000" is monthly for one and yearly for the other.
  const isShared = (field === 'netMonthly' || field === 'grossAnnual') && source.used.has(mention);
  if (isShared && !mention.percent && !mention.period) throw new NeedsAnswer('period_unclear');
  source.used.add(mention);

  if (inYears(mention)) {
    const years = mention.value.div(12);
    if (!years.isInteger()) throw new NeedsAnswer('whole_years');
    return { value: years, entered: null, mention, isSettled };
  }
  if (isPeriodField(field) && !mention.percent && mention.period && mention.period !== COUNTED_PER[field]) {
    if (mention.period === 'other') throw new NeedsAnswer('period_unclear');
    const entered = { amount: mention.value.toFixed(), per: mention.period };
    return { value: mention.value, entered, mention, isSettled };
  }
  return { value: mention.value, entered: null, mention, isSettled };
}

/** The hoped-for loan has to be a number the user wrote. */
function findTarget(proposal: CalculateArguments, sources: Source[], past: Source[]): Decimal | null {
  const { target_loan: proposed, question_type: type } = proposal;
  // "And $900,000?" names a new loan, so an earlier one must not stand in for it.
  const hasOwnAmount = sources.some(({ mentions, used }) =>
    mentions.some((one) => one.isAmount && !one.percent && !used.has(one)),
  );
  const places = hasOwnAmount ? sources : [...sources, ...past];
  for (const source of proposed === undefined ? [] : places) {
    const mention = source.mentions.find(
      (one) => !one.percent && !source.used.has(one) && one.value.eq(proposed!),
    );
    if (!mention) continue;
    source.used.add(mention);
    return mention.value;
  }
  if (type === 'work_backwards') throw new NeedsAnswer('target_unclear');
  return null;
}

const isPercent = (operation: Operation) => operation.endsWith('_percent');
const isLoanField = (field: NumericField) => field === 'loanBalances' || field === 'repaymentsMonthly';
const isPeriodField = (field: NumericField): field is NumericField & PeriodField =>
  Object.hasOwn(COUNTED_PER, field);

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
