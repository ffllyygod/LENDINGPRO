import { Decimal } from 'decimal.js';
import type {
  AskResponse,
  CalculationResponse,
  Experiment,
  InputChange,
  InputField,
  LenderEvidence,
  LenderResult,
  LenderTarget,
  ScenarioInputs,
  TargetNeed,
} from '../contracts.ts';
import { COUNTED_PER } from '../common/pay-period.ts';
import { scenarioInputsSchema } from '../common/inputs.schema.ts';
import { listChanges } from '../common/input-changes.ts';
import type { ChangeNote } from './resolve-changes.ts';
import type { AskedFigure } from './question.ts';
import type { Topic } from './tools.ts';
import {
  budgetDifferences,
  budgetSentence,
  amountOf,
  changeSentence,
  dtiSentence,
  either,
  fieldName,
  limitSentence,
  limitWords,
  list,
  money,
  percent,
  perPeriod,
  sharedDtiSentence,
  wholeMoney,
  years,
} from './wording.ts';

/** Everything about an answer except how it was produced. */
export type Answer = Omit<AskResponse, 'trace' | 'next'>;

/** The results on screen, the results with the user's changes, and what those changes are. */
export interface Tested {
  before: CalculationResponse;
  after: CalculationResponse;
  changes: InputChange[];
  notes: ChangeNote[];
}

/** For the parts an answer does not have. */
export const EMPTY = {
  notes: [],
  changes: [],
  lenders: [],
  variant: null,
  highestChange: null,
  experiments: [],
  targets: [],
  suggestions: [],
} satisfies Omit<Answer, 'kind' | 'answer'>;

const names = (results: readonly LenderResult[]) => list(results.map((result) => result.lenderName));
const withKeys = (calculation: CalculationResponse, keys: readonly string[] | undefined) =>
  keys && keys.length > 0
    ? calculation.results.filter((result) => keys.includes(result.lenderKey))
    : calculation.results;

function evidence(after: CalculationResponse, before: CalculationResponse): LenderEvidence[] {
  return after.results.map((result, index) => ({
    lenderKey: result.lenderKey,
    lenderName: result.lenderName,
    maximum: result.maximum,
    limit: result.limit,
    limitsTied: result.limitsTied,
    change: new Decimal(result.maximum).minus(before.results[index]!.maximum).toFixed(2),
  }));
}

// ---- Why the amounts are what they are

export function explain(
  calculation: CalculationResponse,
  lenderKeys: readonly string[] | undefined,
  topic: Topic = 'result',
  goal: Decimal | null = null,
  asksMeaning = false,
): Answer {
  const focus = withKeys(calculation, lenderKeys);
  const answer = goal ? [goalSentence(calculation, focus, goal)] : [];
  if (topic === 'result') {
    answer.push(standing(calculation, focus));
    // One named lender is only meaningful next to another, so bring in the one it is measured against.
    const others = focus.length === 1 ? comparator(calculation, focus[0]!) : [];
    const shown = [...focus, ...others];
    answer.push(...limitSentences(shown, calculation.inputs));
    if (shown.length === 2) answer.push(...differences(shown[0]!, shown[1]!));
    const tied = calculation.results.find(
      (result) => !shown.includes(result) && calculation.leaderKeys.includes(result.lenderKey),
    );
    if (focus.length === 1 && tied && calculation.leaderKeys.includes(focus[0]!.lenderKey)) {
      answer.push(...differences(focus[0]!, tied));
    }
  } else {
    // The figure that was asked for comes first. Who leads is only context.
    if (asksMeaning && MEANING[topic]) answer.push(MEANING[topic]);
    if (topic === 'interest_rate' && focus.length > 1) answer.push(lowestRate(focus));
    if (topic === 'monthly_repayment' && focus.length > 1) answer.push(...lowestRepayment(focus));
    answer.push(...focus.map((result) => topicSentence(result, calculation.inputs, topic)));
    answer.push(standing(calculation, focus));
  }
  return { ...EMPTY, kind: 'explain', answer, lenders: evidence(calculation, calculation) };
}

/** Lenders held to the same debt-to-income figure share one sentence. */
function limitSentences(results: readonly LenderResult[], inputs: ScenarioInputs): string[] {
  const groups = Map.groupBy(results, (result) =>
    result.limit === 'dti' && result.zeroReasons.length === 0
      ? `${result.maxDtiMultiple} ${result.dtiLimit}`
      : result.lenderKey,
  );
  return [...groups.values()].map((group) =>
    group.length === 1 ? limitSentence(group[0]!, inputs) : sharedDtiSentence(group, inputs),
  );
}

/** Answers "could they borrow $1m?" by comparing it with the amounts already calculated. */
function goalSentence(
  { results }: CalculationResponse,
  focus: readonly LenderResult[],
  goal: Decimal,
): string {
  const enough = focus.filter((result) => goal.lte(result.maximum));
  if (enough.length > 0) return `${money(goal)} is within the estimate from ${names(enough)}.`;
  const highest = Decimal.max(...focus.map((result) => result.maximum));
  const named = either(focus.map((result) => result.lenderName));
  const who = focus.length === results.length ? 'any lender' : named;
  return `${money(goal)} is ${money(goal.minus(highest))} more than ${who} would offer.`;
}

const MEANING: Partial<Record<Topic, string>> = {
  debt_to_income:
    'Debt-to-income (DTI) compares total debt with gross yearly income. Each lender allows debt up to a set multiple of that income, and takes off what is already owed.',
  monthly_budget:
    'The monthly budget is what is left each month after living expenses, existing repayments and card commitments. The lender tests how large a loan that could repay.',
  interest_rate:
    'Each lender has an actual rate, used for the repayment, and a higher test rate, used to check that the client could still pay if rates rose.',
  credit_cards: 'Lenders set aside a share of the card limits each month, as if the cards were fully used.',
};

function lowestRate(results: readonly LenderResult[]): string {
  const lowest = Math.min(...results.map((result) => result.interestRateBp));
  const who = results.filter((result) => result.interestRateBp === lowest);
  return `${names(who)} ${who.length === 1 ? 'charges' : 'charge'} the lowest interest rate, ${percent(lowest)}.`;
}

function lowestRepayment(results: readonly LenderResult[]): string[] {
  const lending = results.filter((result) => !new Decimal(result.maximum).isZero());
  if (lending.length < 2) return [];
  const lowest = Decimal.min(...lending.map((result) => result.monthlyRepayment));
  const who = lending.filter((result) => lowest.eq(result.monthlyRepayment));
  return [
    `${names(who)} ${who.length === 1 ? 'has' : 'have'} the lowest repayment, ${money(lowest)} a month.`,
  ];
}

/** Always states who really leads, so a wrong premise in the question is corrected. */
function standing(calculation: CalculationResponse, focus: readonly LenderResult[]): string {
  const leaders = calculation.results.filter((result) => calculation.leaderKeys.includes(result.lenderKey));
  if (leaders.length === 0) return 'No lender can offer a loan with these details.';
  const highest = money(calculation.highestMaximum);
  const top =
    leaders.length === 1
      ? `${names(leaders)} offers the most, ${highest}.`
      : `${names(leaders)} offer the same highest amount, ${highest}.`;
  const behind = focus.filter((result) => !calculation.leaderKeys.includes(result.lenderKey));
  if (focus.length === calculation.results.length || behind.length === 0) return top;
  return `${top} ${list(behind.map((result) => `${result.lenderName} offers ${money(result.maximum)}`))}.`;
}

/** The leader for a lender that trails, or the closest different amount for one that leads. */
function comparator({ results, leaderKeys }: CalculationResponse, focus: LenderResult): LenderResult[] {
  const others = results.filter((result) => result.lenderKey !== focus.lenderKey);
  const leader = others.find((result) => leaderKeys.includes(result.lenderKey));
  if (!leaderKeys.includes(focus.lenderKey) && leader) return [leader];
  const next = others
    .filter((result) => result.maximum !== focus.maximum)
    .sort((a, b) => new Decimal(b.maximum).cmp(a.maximum))[0];
  return next ? [next] : [];
}

function differences(first: LenderResult, second: LenderResult): string[] {
  if (first.maximum === second.maximum) {
    if (new Decimal(first.maximum).isZero() || first.monthlyRepayment === second.monthlyRepayment) return [];
    return [
      `Repayments still differ, because each lender has its own rate: ${money(first.monthlyRepayment)} a month with ` +
        `${first.lenderName} and ${money(second.monthlyRepayment)} with ${second.lenderName}.`,
    ];
  }
  const [higher, lower] = new Decimal(first.maximum).gt(second.maximum) ? [first, second] : [second, first];
  if (first.limit !== second.limit) {
    const limitOf = (result: LenderResult) =>
      `${wholeMoney(result.limit === 'dti' ? result.dtiLimit : result.servicingLimit)} from ${limitWords(result.limit)}`;
    return [
      `${higher.lenderName} is ahead because its lower limit is higher: ${limitOf(higher)}, against ` +
        `${limitOf(lower)} at ${lower.lenderName}.`,
    ];
  }
  if (first.limit === 'dti') {
    if (first.maxDtiMultiple === second.maxDtiMultiple) return [];
    return [
      `${higher.lenderName} is ahead because it allows debt of ${new Decimal(higher.maxDtiMultiple).toFixed()} times ` +
        `gross income, and ${lower.lenderName} allows ${new Decimal(lower.maxDtiMultiple).toFixed()} times.`,
    ];
  }
  return [budgetDifferences(higher, lower) ?? []].flat();
}

function topicSentence(
  result: LenderResult,
  inputs: ScenarioInputs,
  topic: Exclude<Topic, 'result'>,
): string {
  const name = result.lenderName;
  switch (topic) {
    case 'monthly_repayment':
      if (new Decimal(result.maximum).isZero()) return `${name} has no repayment, because it can’t lend.`;
      return (
        `${name}: ${money(result.monthlyRepayment)} a month to repay ${money(result.maximum)} over ` +
        `${years(inputs.termYears)} at its ${percent(result.interestRateBp)} rate.`
      );
    case 'living_expenses':
      return result.expensesSource === 'minimum'
        ? `${name} uses its own minimum of ${money(result.expensesUsed)} a month, because the declared ${money(result.declaredExpenses)} is lower.`
        : `${name} uses the declared ${money(result.expensesUsed)} a month, which is at or above its minimum of ${money(result.minimumExpenses)}.`;
    case 'rental_income':
      return `${name} counts ${percent(result.rentShareBp)} of the ${money(inputs.rentMonthly)} monthly rent, which is ${money(result.countedRent)}.`;
    case 'credit_cards':
      return `${name} sets aside ${percent(result.cardCommitmentBp)} of the ${money(inputs.cardLimits)} card limits each month, which is ${money(result.cardCommitment)}. The amount owed on the cards doesn’t matter.`;
    case 'interest_rate':
      return `${name} charges ${percent(result.interestRateBp)} but tests repayments at ${percent(result.assessmentRateBp)}, which includes a safety buffer.`;
    case 'monthly_budget':
      return budgetSentence(result, inputs);
    case 'debt_to_income':
      return dtiSentence(result, inputs);
  }
}

// ---- What a change does

export function whatIf(
  { before, after, changes, notes }: Tested,
  goal: Decimal | null = null,
  lenderKeys: readonly string[] = [],
  figure: AskedFigure | null = null,
): Answer {
  const highestChange = new Decimal(after.highestMaximum).minus(before.highestMaximum);
  const highest = highestSentence(before, after, highestChange);
  const moves = effects(before, after, lenderKeys);
  const answer =
    changes.length === 0
      ? ['The client details already match that, so nothing changes.']
      : [
          changes.map(changeSentence).join(' '),
          ...(goal ? [goalSentence(after, withKeys(after, lenderKeys), goal)] : []),
          ...(figure ? figureMoves(before, after, lenderKeys, figure) : []),
          // A lender that was asked about comes before the overall picture.
          ...(lenderKeys.length > 0 ? [...moves, highest] : [highest, ...moves]),
        ];
  return {
    ...EMPTY,
    kind: 'what_if',
    answer,
    notes: notes.map((note) => noteText(note, before.inputs)),
    changes,
    lenders: evidence(after, before),
    variant: after,
    highestChange: highestChange.toFixed(2),
  };
}

/** For "how would the repayment change?", where the loan amount alone is no answer. */
function figureMoves(
  before: CalculationResponse,
  after: CalculationResponse,
  lenderKeys: readonly string[],
  figure: AskedFigure,
): string[] {
  return withKeys(after, lenderKeys).map((now) => {
    const was = before.results.find((result) => result.lenderKey === now.lenderKey)!;
    return `${now.lenderName}: ${figure === 'repayment' ? repaymentMove(was, now) : budgetMove(was, now)}.`;
  });
}

function repaymentMove(was: LenderResult, now: LenderResult): string {
  const [couldLend, canLend] = [was, now].map((result) => !new Decimal(result.maximum).isZero());
  if (!canLend) return `there is no repayment${couldLend ? ' any more' : ''}, because it can’t lend`;
  const change = new Decimal(now.monthlyRepayment).minus(was.monthlyRepayment);
  const loan =
    was.maximum === now.maximum
      ? `on the same loan of ${money(now.maximum)}`
      : `on a loan of ${money(now.maximum)} instead of ${money(was.maximum)}`;
  if (change.isZero()) return `the repayment stays at ${money(now.monthlyRepayment)} a month, ${loan}`;
  return (
    `the repayment ${change.isPositive() ? 'rises' : 'falls'} by ${money(change)}, ` +
    `from ${money(was.monthlyRepayment)} to ${money(now.monthlyRepayment)} a month, ${loan}`
  );
}

function budgetMove(was: LenderResult, now: LenderResult): string {
  const surplus = new Decimal(now.surplus);
  const change = surplus.minus(was.surplus);
  const left = surplus.isNegative()
    ? `a shortfall of ${money(surplus)} each month`
    : `${money(surplus)} is left each month`;
  if (change.isZero()) return `${left}, the same as now`;
  return `${left}, ${money(change)} ${change.isPositive() ? 'more' : 'less'} than now`;
}

/** Any other answer about changed details says what changed, and can be put on screen too. */
export function continued(answer: Answer, { before, after, changes, notes }: Tested): Answer {
  const allNotes = [...notes.map((note) => noteText(note, before.inputs)), ...answer.notes];
  if (changes.length === 0) return { ...answer, notes: allNotes };
  return {
    ...answer,
    answer: [changes.map(changeSentence).join(' '), ...answer.answer],
    notes: allNotes,
    changes,
    lenders: evidence(after, before),
    variant: after,
  };
}

// ---- What a target loan would take

export function answerTarget(targets: LenderTarget[], target: Decimal): Answer {
  const isIncome = targets[0]!.needs.length > 1;
  const reached = targets.filter((one) => one.reachesNow).map((one) => one.lenderName);
  // One lender gets a sentence. Several are easier to compare in the list beside the answer.
  const overall =
    reached.length > 0
      ? `${list(reached)} already ${reached.length === 1 ? 'offers' : 'offer'} ${money(target)} or more.`
      : `No lender offers ${money(target)} now.`;
  return {
    ...EMPTY,
    kind: 'target',
    answer:
      targets.length === 1
        ? [targetSentence(targets[0]!, target)]
        : [reached.length === targets.length ? overall : `${overall} Here is what each one would need.`],
    notes: isIncome
      ? [
          'Net and gross income are worked out separately, because each sets its own limit. In real life they rise together, so use the higher of the two pay rises.',
        ]
      : ['Every other detail stays the same.'],
    targets,
  };
}

function targetSentence({ lenderName, reachesNow, needs }: LenderTarget, target: Decimal): string {
  if (reachesNow) return `${lenderName} already offers ${money(target)} or more.`;
  const impossible = needs.find((need) => need.needed === null);
  if (impossible) {
    return `${lenderName} can’t reach ${money(target)} by changing ${fieldName(impossible.field)} alone.`;
  }
  const parts = needs.map((need) => (need.isEnough ? enoughWords(need) : neededWords(need)));
  return `For ${money(target)} from ${lenderName}, ${parts.join(', and ')}.`;
}

function neededWords({ field, needed, change }: TargetNeed): string {
  const isLess = change!.startsWith('-');
  return `${fieldName(field)} must be ${isLess ? 'at most' : 'at least'} ${amountOf(field, needed!)}, ${money(change!)} ${isLess ? 'less' : 'more'} than now`;
}
const enoughWords = ({ field, current }: TargetNeed) =>
  `${fieldName(field)} of ${amountOf(field, current)} is already enough`;

function highestSentence(before: CalculationResponse, after: CalculationResponse, change: Decimal): string {
  const leaders = names(after.results.filter((result) => after.leaderKeys.includes(result.lenderKey)));
  if (after.leaderKeys.length === 0) {
    return change.isZero()
      ? 'No lender can offer a loan, before or after this change.'
      : `No lender could offer a loan any more. The highest amount was ${money(before.highestMaximum)}.`;
  }
  if (change.isZero()) return `The highest amount stays at ${money(after.highestMaximum)}, from ${leaders}.`;
  return (
    `The highest amount ${change.isPositive() ? 'rises' : 'falls'} by ${money(change)}, ` +
    `from ${money(before.highestMaximum)} to ${money(after.highestMaximum)} with ${leaders}.`
  );
}

/** One sentence per lender that moves, then one per reason for those that don't. */
function effects(
  before: CalculationResponse,
  after: CalculationResponse,
  lenderKeys: readonly string[],
): string[] {
  const moved: string[] = [];
  const unmoved = new Map<string, LenderResult[]>();
  after.results.forEach((now, index) => {
    if (lenderKeys.length > 0 && !lenderKeys.includes(now.lenderKey)) return;
    const was = before.results[index]!;
    const change = new Decimal(now.maximum).minus(was.maximum);
    if (change.isZero()) {
      const reason = whyUnmoved(was, now);
      unmoved.set(reason, [...(unmoved.get(reason) ?? []), now]);
      return;
    }
    const switched = was.limit !== now.limit ? `, and ${limitWords(now.limit)} now sets the limit` : '';
    moved.push(
      `${now.lenderName} ${change.isPositive() ? 'gains' : 'loses'} ${money(change)}, to ${money(now.maximum)}${switched}.`,
    );
  });
  const still = [...unmoved].map(([reason, results]) => {
    const amounts = [...new Set(results.map((result) => result.maximum))];
    const at = amounts.length === 1 ? ` at ${money(amounts[0]!)}` : ' the same';
    return `${names(results)} ${results.length === 1 ? 'stays' : 'stay'}${at}, because ${reason}.`;
  });
  return [...(moved.length > 0 ? [moved.join(' ')] : []), ...still];
}

function whyUnmoved(was: LenderResult, now: LenderResult): string {
  if (now.zeroReasons.includes('no_surplus')) return 'nothing is left each month for repayments';
  if (now.zeroReasons.includes('dti_exhausted')) return 'the debt-to-income (DTI) limit is still $0';
  if (now.limit === 'dti' && was.dtiLimit === now.dtiLimit) {
    return 'debt-to-income (DTI) sets the limit and this change doesn’t affect it';
  }
  if (now.limit === 'servicing' && was.servicingLimit === now.servicingLimit) {
    return was.declaredExpenses !== now.declaredExpenses && now.expensesSource === 'minimum'
      ? 'the lender’s own minimum living expenses are higher than the declared amount'
      : 'the monthly budget sets the limit and this change doesn’t affect it';
  }
  return 'the difference is too small to move the amount by a full $1,000';
}

function noteText(note: ChangeNote, inputs: ScenarioInputs): string {
  switch (note.type) {
    case 'only_loan':
      return 'This assumes it is the only existing loan, so both repayments and balances go to $0.';
    case 'repayments_unchanged':
      return `Existing loan repayments stay at ${money(inputs.repaymentsMonthly)} a month. If they change too, include the new amount.`;
    case 'balances_unchanged':
      return `Existing loan balances stay at ${money(inputs.loanBalances)}. If they change too, include the new amount.`;
    case 'income_unchanged':
      return 'Income and all other details stay as entered.';
    case 'gross_unchanged':
      return `Gross income stays at ${money(inputs.grossAnnual)} a year. If it changes too, include the new amount.`;
    case 'net_unchanged':
      return `Net income stays at ${money(inputs.netMonthly)} a month. If it changes too, include the new amount.`;
    case 'converted': {
      const { entered, counted, field } = note;
      const basis = {
        week: '52 weeks',
        fortnight: '26 fortnights',
        month: '12 months',
        year: '12 months',
      }[entered.per];
      return `${perPeriod(entered.amount, entered.per)} is counted as ${perPeriod(counted, COUNTED_PER[field])}, using ${basis} a year.`;
    }
    case 'number_unused':
      return `${money(note.amount)} in your question wasn’t used as a change.`;
    case 'part_unused':
      return `“${note.text}” in your earlier question wasn’t used.`;
    case 'replaced':
      return `This replaces the earlier change to ${new Intl.ListFormat('en-AU').format(note.fields.map(fieldName))}.`;
  }
}

// ---- What holds the client back

/** Raising a very large income by 10% can pass what the calculator accepts. */
const withinLimits = (inputs: ScenarioInputs) => {
  const counted = { ...inputs };
  delete counted.enteredAs; // it would replace the tested amount with the typed one
  return scenarioInputsSchema.safeParse(counted).success;
};

/** Fixed, disclosed tests. Skips any that would change nothing the client has. */
function experimentInputs(inputs: ScenarioInputs): [label: string, inputs: ScenarioInputs][] {
  const plusTenPercent = (amount: string) =>
    new Decimal(amount).times(110).div(100).toDecimalPlaces(2).toFixed();
  const has = (amount: string) => !new Decimal(amount).isZero();
  const tests: [boolean, string, Partial<ScenarioInputs>][] = [
    [has(inputs.cardLimits), 'Close all credit cards', { cardLimits: '0' }],
    [
      has(inputs.loanBalances) || has(inputs.repaymentsMonthly),
      'Pay off existing loans',
      { repaymentsMonthly: '0', loanBalances: '0' },
    ],
    [has(inputs.netMonthly), '10% more net income', { netMonthly: plusTenPercent(inputs.netMonthly) }],
    [has(inputs.grossAnnual), '10% more gross income', { grossAnnual: plusTenPercent(inputs.grossAnnual) }],
    [has(inputs.livingMonthly), 'Living expenses at each lender’s minimum', { livingMonthly: '0' }],
  ];
  return tests
    .filter(([applies]) => applies)
    .map(([, label, patch]): [string, ScenarioInputs] => [label, { ...inputs, ...patch }])
    .filter(([, next]) => withinLimits(next));
}

export function constraints(
  calculation: CalculationResponse,
  calculate: (inputs: ScenarioInputs) => CalculationResponse,
  /** The options a question compares, such as cards against loans. Everything when it names fewer than two. */
  only: readonly InputField[] = [],
): Answer {
  const tests = experimentInputs(calculation.inputs);
  const named = tests.filter(([, inputs]) =>
    only.some((field) => inputs[field] !== calculation.inputs[field]),
  );
  const experiments: Experiment[] = (named.length > 1 ? named : tests).map(([label, inputs]) => ({
    label,
    changes: listChanges(calculation.inputs, inputs),
    lenders: evidence(calculate(inputs), calculation),
  }));

  const byLimit = Map.groupBy(calculation.results, (result) =>
    result.limitsTied ? 'both limits equally' : limitWords(result.limit),
  );
  const answer = [
    `${list([...byLimit].map(([limit, results]) => `${names(results)} ${results.length === 1 ? 'is' : 'are'} limited by ${limit}`))}.`,
  ];

  // Groups lenders by the tests that helped them most. Equal best tests are all named.
  const best = new Map<string, string[]>();
  calculation.results.forEach((result, index) => {
    const gains = experiments.map(({ label, lenders }) => ({
      label,
      gain: new Decimal(lenders[index]!.change),
    }));
    const top = Decimal.max(0, ...gains.map(({ gain }) => gain));
    if (top.isZero()) return;
    const labels = gains.filter(({ gain }) => gain.eq(top)).map(({ label }) => lowerFirst(label));
    const key = new Intl.ListFormat('en-AU', { type: 'disjunction' }).format(labels);
    best.set(key, [...(best.get(key) ?? []), `${result.lenderName} (${money(top)})`]);
  });
  if (experiments.length === 0) {
    answer.push('There are no amounts to test yet. Start with income.');
  } else {
    const count = experiments.length;
    const tested = count === 1 ? 'I tested 1 change' : `I tested ${count} changes, one at a time`;
    answer.push(
      best.size === 0
        ? `${tested}, and ${count === 1 ? 'it raised no amount' : 'none of them raised any amount'}.`
        : `${tested}. ${[...best].map(([labels, lenders]) => `The biggest gain for ${list(lenders)} came from this: ${labels}.`).join(' ')}`,
    );
  }
  return {
    ...EMPTY,
    kind: 'constraints',
    answer,
    notes: [
      'These tests differ in size, so they show what matters for each lender rather than an exact ranking.',
    ],
    lenders: evidence(calculation, calculation),
    experiments,
  };
}

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);
