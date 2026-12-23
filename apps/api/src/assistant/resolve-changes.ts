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
/** Childcare or school fees are only a part of living expenses, so their end does not make them zero. */
const NO_EXPENSES = /\b(?:no|zero|without(?: any)?)\s+(?:(?:declared|monthly)\s+)?(?:living|expenses?)\b/i;
const INCOME_EVENT =
  /\bretir\w*|\bredundan\w*|\b(?:los\w*|quit\w*|leav\w*) (?:(?:their|his|her|a|the) )?jobs?\b|\b(?:parental|maternity|paternity) leave\b/i;
/** "Do not change the card limit to $5,000", up to the next comma, "but" or sentence. */
const LEFT_ALONE =
  /(?<!\bwhy )\b(?:do not|don['\u2019]t|not|without)\s+(?:chang|touch|adjust|alter|mov|reduc|lower|rais|increas|cut|drop|set)\w*\b(?:(?![.?!;]|,\s|\bbut\b).|\.(?=\d))*/gi;
const APPLICANTS =
  /\b(?:single|alone|solo|couple|partner|spouse|husband|wife|joint\w*|together|(?:one|both|two) (?:of them|applicants?))\b/i;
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

function resolve(proposal: CalculateArguments, conversation: Conversation): Resolution {
  const { start: latest, screen = latest, shown = [] } = conversation;
  const texts = readTexts(conversation);
  refuseUnusable(proposal, texts);
  const asked = changesAsked(proposal, texts);

  const notes: ChangeNote[] = [];
  const isPaidOff = texts.past.length > 0 && !hasLoans(latest) && hasLoans(screen);
  const start = withoutReplaced(texts, fieldsReplaced(proposal, asked, isPaidOff), latest, screen, notes);
  const edit: Edit = { start, next: { ...start, enteredAs: { ...start.enteredAs } }, notes };

  for (const change of asked.changes) applyChange(change, asked, texts, edit);
  if (asked.clearsLoans) clearLoans(proposal, asked, texts, isPaidOff, edit);
  else noteOtherLoanField(asked, edit);
  changeApplicants(proposal, asked, edit);

  const target = findTarget(proposal, texts);
  const hasChanges = asked.changes.length > 0 || asked.clearsLoans || Boolean(proposal.applicant_type);
  if (!hasChanges && asksForChange(proposal, asked, texts)) throw new NeedsAnswer('change_unclear');
  accountForNumbers(asked, texts, hasChanges, shown, edit);

  return {
    ok: true,
    inputs: checked(edit),
    hasChanges,
    keepsChange: listChanges(screen, start).length > 0,
    notes,
    target,
  };
}

/**
 * The proposal without what it repeats from an answered question. Models sometimes
 * send an earlier change again. Words from neither question stay in, so that
 * they are refused later.
 */
export function withoutRepeats(
  proposal: CalculateArguments,
  question: string,
  previous: { question: string; earlier?: string | undefined; inputs: ScenarioInputs },
  screen: ScenarioInputs,
): CalculateArguments {
  const now = new Source(question);
  const past = new Source([previous.earlier, previous.question].filter(Boolean).join('\n'));
  const namesLoans = fieldsNamed(question).some(isLoanField);
  const repeatsPayoff = hasLoans(screen) && !hasLoans(previous.inputs) && !namesLoans;
  const repeatsApplicants =
    screen.applicantType !== previous.inputs.applicantType && !APPLICANTS.test(question);
  return {
    ...proposal,
    changes: proposal.changes?.filter(({ quote }) => now.quotes(quote) || !past.quotes(quote)),
    pay_off_existing_loans: repeatsPayoff ? undefined : proposal.pay_off_existing_loans,
    applicant_type: repeatsApplicants ? undefined : proposal.applicant_type,
  };
}

// ---- The steps, in the order they run

/** Everything the user wrote that bears on this question. */
interface Texts {
  now: Source;
  /** A question that still needed a detail. It is asked again together with the reply to it. */
  pending: Source | null;
  /** Both of those, newest first. */
  sources: Source[];
  /** Answered questions. They explain this one, but their changes were already made. */
  past: Source[];
}

function readTexts({ question, previous }: Conversation): Texts {
  const now = new Source(question);
  const pending = previous && !previous.answered ? new Source(previous.question) : null;
  const past = [previous?.answered ? previous.question : null, previous?.earlier]
    .filter((text) => text != null)
    .map((text) => new Source(text));
  return { now, pending, sources: pending ? [now, pending] : [now], past };
}

function refuseUnusable({ left_out }: CalculateArguments, { now, sources }: Texts): void {
  if (now.mentions.some((mention) => mention.negative)) throw new NeedsAnswer('negative_amount');
  if (left_out && sources.some((source) => source.quotes(left_out))) {
    throw INCOME_EVENT.test(left_out)
      ? new NeedsAnswer('income_event')
      : new NeedsAnswer('part_unmatched', left_out);
  }
}

/** What the model proposed, without what is already done or covered by paying off the loans. */
interface Asked {
  changes: ProposedChange[];
  fields: Set<InputField>;
  /** Changes from an earlier question that the model sent again. */
  repeated: ProposedChange[];
  clearsLoans: boolean;
}

function changesAsked(proposal: CalculateArguments, { sources, past }: Texts): Asked {
  const proposed = proposal.changes ?? [];
  // A loan with nothing owed has no repayments either, unless the question gives the new balance.
  const isCleared = ({ field, operation, value, quote }: ProposedChange) =>
    field === 'loanBalances' &&
    operation === 'set' &&
    value === 0 &&
    !sources.some((source) => source.inside(quote)?.some((mention) => !mention.isLoose));
  const clearsLoans = Boolean(proposal.pay_off_existing_loans) || proposed.some(isCleared);
  const repeated = proposed.filter(
    ({ quote }) =>
      !sources.some((source) => source.quotes(quote)) && past.some((source) => source.quotes(quote)),
  );
  const changes = proposed.filter(
    (change) =>
      !repeated.includes(change) && !(clearsLoans && change.value === 0 && isLoanField(change.field)),
  );
  const fields = new Set<InputField>(changes.map(({ field }) => field));
  if (fields.size !== changes.length) throw new NeedsAnswer('change_unclear');
  return { changes, fields, repeated, clearsLoans };
}

const fieldsReplaced = (
  { applicant_type }: CalculateArguments,
  { fields, clearsLoans }: Asked,
  isPaidOff: boolean,
): InputField[] => [
  ...fields,
  ...(clearsLoans && !isPaidOff ? (['repaymentsMonthly', 'loanBalances'] as const) : []),
  ...(applicant_type ? (['applicantType'] as const) : []),
];

/** The new details while they are being worked out. */
interface Edit {
  readonly start: ScenarioInputs;
  readonly next: ScenarioInputs & { enteredAs: NonNullable<ScenarioInputs['enteredAs']> };
  readonly notes: ChangeNote[];
}

function applyChange(
  change: ProposedChange,
  { fields }: Asked,
  { now, pending }: Texts,
  { start, next, notes }: Edit,
): void {
  const { field, operation } = change;
  // "Both" answers "net or gross?", but only when the model then changes both.
  const coversBothIncomes =
    pending !== null && /\bboth\b/i.test(now.text) && fields.has('netMonthly') && fields.has('grossAnnual');
  const { mention, value, entered, isSettled } = findAmount(change, now, pending, coversBothIncomes);
  const current = new Decimal(start[field]);
  if (isPercent(operation) && current.isZero()) throw new NeedsAnswer('percent_of_zero');
  let amount = value;
  if (entered && isPeriodField(field)) {
    const counted = convertPeriod(entered, COUNTED_PER[field]);
    notes.push({ type: 'converted', field, entered, counted });
    amount = new Decimal(counted);
    if (operation === 'set') next.enteredAs[field] = entered;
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

/** Paying off a loan ends both its repayments and its balance. */
function clearLoans(
  proposal: CalculateArguments,
  { fields }: Asked,
  { now, sources, past }: Texts,
  isPaidOff: boolean,
  { start, next, notes }: Edit,
): void {
  const partOf = sources.some(({ text }) => PART_OF.test(text));
  const isPart = PART_OF.test(now.text) || (partOf && !EVERY_LOAN.test(now.text));
  if (isPart || fields.has('repaymentsMonthly') || fields.has('loanBalances')) {
    throw new NeedsAnswer('part_of_loan');
  }
  if (!hasLoans(start) && !isPaidOff) throw new NeedsAnswer('no_loans');
  next.repaymentsMonthly = '0';
  next.loanBalances = '0';
  now.mentions.filter(({ value }) => value.isZero()).forEach((mention) => now.used.add(mention));
  const coversAll =
    [...sources, ...past].some(({ text }) => /\b(?:loans|debts)\b/i.test(text)) ||
    (proposal.changes?.filter(({ field }) => isLoanField(field)).length ?? 0) > 1;
  if (!coversAll) notes.push({ type: 'only_loan' });
}

/** A new balance says nothing about the repayments, or the other way round. */
function noteOtherLoanField({ fields }: Asked, { start, notes }: Edit): void {
  if (fields.has('loanBalances') === fields.has('repaymentsMonthly')) return;
  if (fields.has('loanBalances')) notes.push({ type: 'repayments_unchanged' });
  else if (Number(start.loanBalances) > 0) notes.push({ type: 'balances_unchanged' });
}

function changeApplicants(
  { applicant_type: applicants }: CalculateArguments,
  { fields }: Asked,
  { start, next, notes }: Edit,
): void {
  if (!applicants || applicants === start.applicantType) return;
  next.applicantType = applicants;
  const [net, gross] = [fields.has('netMonthly'), fields.has('grossAnnual')];
  if (net && gross) return;
  notes.push({ type: net ? 'gross_unchanged' : gross ? 'net_unchanged' : 'income_unchanged' });
}

/**
 * A what-if must never be answered with the unchanged figures. "And for Lender B?"
 * changes nothing new, but "and without the cards?" does.
 */
function asksForChange(
  { question_type: type }: CalculateArguments,
  { repeated }: Asked,
  { now: { text }, past }: Texts,
): boolean {
  const follows = past.length > 0;
  const isNew = fieldsNamed(text).some((field) => !repeated.some((change) => change.field === field));
  if (type === 'test_change' && (!follows || isNew)) return true;
  if (type === 'work_backwards') return false;
  return SUPPOSES.test(text) || (follows && isNew && SUPPOSES_MORE.test(text));
}

/** A number that nothing used is pointed out, or asked about when it looks like part of the question. */
function accountForNumbers(
  { clearsLoans }: Asked,
  { now, pending }: Texts,
  hasChanges: boolean,
  shown: readonly string[],
  { start, notes }: Edit,
): void {
  // "Why is it $926,000?" repeats a figure. It does not ask to change one.
  const asksWhy = !hasChanges && /^\s*(?:why|how come)\b/i.test(now.text);
  const unused = asksWhy ? [] : now.unusedNumbers(start, shown);
  if (clearsLoans && unused.length > 0) throw new NeedsAnswer('part_of_loan');
  for (const mention of unused) {
    // A spare amount may be background. A spare "by $500" or "3 kids" is part of the question.
    if (!mention.isAmount || mention.meaning !== null) {
      throw new NeedsAnswer('part_unmatched', now.wordsOf(mention));
    }
    notes.push({ type: 'number_unused', amount: mention.value.toFixed() });
  }
  if (!pending) return;
  // The question that needed a detail may hold more than the reply was about.
  const replyHasNumbers = now.mentions.some((mention) => !mention.isLoose);
  for (const mention of pending.unusedNumbers(start, shown)) {
    if (now.mentions.some(({ value }) => value.eq(mention.value))) continue;
    if (!replyHasNumbers) throw new NeedsAnswer('part_unmatched', pending.wordsOf(mention));
    notes.push({ type: 'part_unused', text: pending.wordsOf(mention) });
  }
}

/** The same check as the form, so a question cannot reach details the form would refuse. */
function checked({ start, next: { enteredAs, ...next } }: Edit): ScenarioInputs {
  // A changed amount is no longer the one that was typed, so forget its pay period.
  const kept = Object.entries(enteredAs).filter(([key, entered]) => {
    const field = key as PeriodField;
    return entered !== start.enteredAs?.[field] || next[field] === start[field];
  });
  const details = Object.keys(enteredAs).length > 0 ? { ...next, enteredAs: Object.fromEntries(kept) } : next;
  const valid = scenarioInputsSchema.safeParse(details);
  if (!valid.success) throw new NeedsAnswer('not_allowed', fieldErrors(valid.error)[0]?.message);
  return valid.data;
}

/**
 * Another amount for a detail that an earlier question changed replaces that
 * change, unless the words ask for it on top. "Instead" replaces them all.
 */
function withoutReplaced(
  { sources }: Texts,
  fields: readonly InputField[],
  latest: ScenarioInputs,
  screen: ScenarioInputs,
  notes: ChangeNote[],
): ScenarioInputs {
  const text = sources.map((source) => source.text).join(' ');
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
  /** Where the user says what must not change. */
  private readonly leftAlone: [from: number, to: number][];

  constructor(readonly text: string) {
    this.mentions = numberMentions(text);
    this.leftAlone = [...text.matchAll(LEFT_ALONE)].map(({ index, 0: words }) => [
      index,
      index + words.length,
    ]);
    for (const mention of this.mentions) {
      if (this.leftAlone.some(([from, to]) => mention.start >= from && mention.end <= to))
        this.used.add(mention);
    }
  }

  leavesAlone(quote: string): boolean {
    const spans = this.positions(quote);
    return (
      spans.length > 0 &&
      spans.every(([start]) => this.leftAlone.some(([from, to]) => start >= from && start < to))
    );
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

  wordsOf({ start, end }: NumberMention): string {
    return this.text.slice(start, end).trim();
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

  /** Models may write "net ... rose 10%" for words that are apart. They must keep their order, in one sentence. */
  private positions(quote: string): [from: number, to: number][] {
    const plain = (text: string) => text.toLowerCase().replaceAll('\u2019', "'");
    const parts = plain(quote)
      .split(/\.{2,}|\u2026/)
      .map((part) => part.match(/[^\s"\u201c\u201d]+/g) ?? [])
      .filter((words) => words.length > 0)
      .map((words) => words.map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+'));
    if (parts.length === 0) return [];
    const pattern = new RegExp(parts.join('[^.?!]{1,60}?'), 'g');
    return [...plain(this.text).matchAll(pattern)].map((match) => [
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
  if (source.leavesAlone(quote)) throw new NeedsAnswer('change_unclear');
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
    if (field === 'livingMonthly' && !NO_EXPENSES.test(quote)) throw new NeedsAnswer('part_unmatched', quote);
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
function findTarget(proposal: CalculateArguments, { sources, past }: Texts): Decimal | null {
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
