import { Decimal } from 'decimal.js';
import type {
  AskResponse,
  CalculationResponse,
  Experiment,
  InputChange,
  LenderEvidence,
  LenderResult,
  ScenarioInputs,
} from '../contracts.ts';
import type { NumberMention } from './question.ts';
import { type ChangeNote, type ClarifyReason, listChanges } from './resolve-changes.ts';
import type { RespondReason, Topic } from './tools.ts';
import {
  budgetDifferences,
  changeSentence,
  limitSentence,
  limitWords,
  list,
  money,
  percent,
  years,
} from './wording.ts';

/** Everything about an answer except how it was produced. */
export type Answer = Omit<AskResponse, 'trace'>;

const EMPTY = {
  notes: [],
  changes: [],
  lenders: [],
  variant: null,
  highestChange: null,
  experiments: [],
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
): Answer {
  const focus = withKeys(calculation, lenderKeys);
  const answer = [standing(calculation, focus)];
  if (topic === 'result') {
    // One named lender is only meaningful next to another, so bring in the one it is measured against.
    const others = focus.length === 1 ? comparator(calculation, focus[0]!) : [];
    const shown = [...focus, ...others];
    answer.push(...shown.map((result) => limitSentence(result, calculation.inputs)));
    if (shown.length === 2) answer.push(...differences(shown[0]!, shown[1]!));
    const tied = calculation.results.find(
      (result) => !shown.includes(result) && calculation.leaderKeys.includes(result.lenderKey),
    );
    if (focus.length === 1 && tied && calculation.leaderKeys.includes(focus[0]!.lenderKey)) {
      answer.push(...differences(focus[0]!, tied));
    }
  } else {
    answer.push(...focus.map((result) => topicSentence(result, calculation.inputs, topic)));
  }
  return { ...EMPTY, kind: 'explain', answer, lenders: evidence(calculation, calculation) };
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
    if (new Decimal(first.maximum).isZero()) return [];
    return [
      `Repayments still differ, because each lender has its own rate: ${money(first.monthlyRepayment)} a month with ` +
        `${first.lenderName} and ${money(second.monthlyRepayment)} with ${second.lenderName}.`,
    ];
  }
  if (first.limit !== 'servicing' || second.limit !== 'servicing') return [];
  const [higher, lower] = new Decimal(first.maximum).gt(second.maximum) ? [first, second] : [second, first];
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
      if (new Decimal(result.maximum).isZero()) return `${name} has no repayment, because it can't lend.`;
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
      return `${name} sets aside ${percent(result.cardCommitmentBp)} of the ${money(inputs.cardLimits)} card limits each month, which is ${money(result.cardCommitment)}. The amount owed on the cards doesn't matter.`;
    case 'interest_rate':
      return `${name} charges ${percent(result.interestRateBp)} but tests repayments at ${percent(result.assessmentRateBp)}, which includes a safety buffer.`;
    case 'monthly_budget':
    case 'debt_to_income':
      return limitSentence(result, inputs);
  }
}

// ---- What a change does

export function whatIf(
  before: CalculationResponse,
  after: CalculationResponse,
  changes: InputChange[],
  notes: ChangeNote[],
): Answer {
  const lenders = evidence(after, before);
  const highestChange = new Decimal(after.highestMaximum).minus(before.highestMaximum);
  const answer =
    changes.length === 0
      ? ['The client details already match that, so nothing changes.']
      : [
          changes.map(changeSentence).join(' '),
          highestSentence(before, after, highestChange),
          ...effects(before, after),
        ];
  return {
    ...EMPTY,
    kind: 'what_if',
    answer,
    notes: notes.map((note) => noteText(note, before.inputs)),
    changes,
    lenders,
    variant: after,
    highestChange: highestChange.toFixed(2),
  };
}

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
function effects(before: CalculationResponse, after: CalculationResponse): string[] {
  const moved: string[] = [];
  const unmoved = new Map<string, LenderResult[]>();
  after.results.forEach((now, index) => {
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
  if (now.zeroReasons.includes('dti_exhausted'))
    return 'existing loans still use up the debt-to-income (DTI) limit';
  if (now.limit === 'dti' && was.dtiLimit === now.dtiLimit) {
    return "debt-to-income (DTI) sets the limit and this change doesn't affect it";
  }
  if (now.limit === 'servicing' && was.servicingLimit === now.servicingLimit) {
    return was.declaredExpenses !== now.declaredExpenses && now.expensesSource === 'minimum'
      ? "the lender's own minimum living expenses are higher than the declared amount"
      : "the monthly budget sets the limit and this change doesn't affect it";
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
    case 'number_unused':
      return `${money(note.amount)} in your question wasn't used as a change.`;
  }
}

// ---- What holds the client back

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
    [has(inputs.livingMonthly), 'Living expenses at each lender\u2019s minimum', { livingMonthly: '0' }],
  ];
  return tests.filter(([applies]) => applies).map(([, label, patch]) => [label, { ...inputs, ...patch }]);
}

export function constraints(
  calculation: CalculationResponse,
  calculate: (inputs: ScenarioInputs) => CalculationResponse,
): Answer {
  const experiments: Experiment[] = experimentInputs(calculation.inputs).map(([label, inputs]) => ({
    label,
    changes: listChanges(calculation.inputs, inputs),
    lenders: evidence(calculate(inputs), calculation),
  }));

  const byLimit = Map.groupBy(calculation.results, (result) =>
    result.limitsTied ? 'both limits equally' : limitWords(result.limit),
  );
  const answer = [
    `${list([...byLimit].map(([limit, results]) => `${names(results)} ${results.length === 1 ? 'is' : 'are'} limited by ${limit}`))}.` +
      (byLimit.size > 1 ? ' So no single input holds back every lender.' : ''),
  ];

  const best = calculation.results.map((result, index) => {
    const ranked = experiments
      .map(({ label, lenders }) => ({ label, change: new Decimal(lenders[index]!.change) }))
      .sort((a, b) => b.change.cmp(a.change));
    return { result, top: ranked[0] };
  });
  const helped = best.filter(({ top }) => top?.change.isPositive() && !top.change.isZero());
  if (helped.length > 0) {
    answer.push(
      `I tested ${experiments.length} changes, one at a time. The biggest gains were:`,
      ...helped.map(
        ({ result, top }) =>
          `${result.lenderName}: ${money(top!.change)} more, from \u201c${lowerFirst(top!.label)}\u201d.`,
      ),
    );
  } else {
    answer.push(`I tested ${experiments.length} changes, one at a time, and none of them raised any amount.`);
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

// ---- When no calculation is made

export function clarify(
  reason: ClarifyReason | 'one_question' | 'unknown_lender',
  mentions: readonly NumberMention[],
  detail?: string,
): Answer {
  const reply = (answer: string, suggestions: string[] = []): Answer => ({
    ...EMPTY,
    kind: 'clarify',
    answer: [answer],
    suggestions,
  });
  switch (reason) {
    case 'income_type_unclear': {
      const change = mentions.find((mention) => mention.isAmount || mention.percent);
      const way = change?.direction === 'down' ? 'falls' : 'rises';
      const by = change && change.meaning !== 'target' ? change : null;
      const suggestions = by?.percent
        ? [
            `What if net income ${way} by ${by.value.toFixed()}%?`,
            `What if gross income ${way} by ${by.value.toFixed()}%?`,
          ]
        : by && by.period !== 'week'
          ? by.period === 'month'
            ? [`What if net income ${way} by ${money(by.value)} a month?`]
            : [`What if gross income ${way} by ${money(by.value)} a year?`]
          : [];
      return reply(
        'Is that net income (take-home, a month) or gross income (before tax, a year)? ' +
          'It matters: net income sets the monthly budget, and gross income sets the debt-to-income (DTI) limit.',
        suggestions,
      );
    }
    case 'period_unclear':
      return reply(
        'Please give income after tax, rent, expenses and repayments as an amount a month, and gross income as an amount a year.',
      );
    case 'to_or_by':
      return reply(
        'Is that the new amount, or the size of the change? For example, "to $5,000" or "by $5,000".',
      );
    case 'card_balance':
      return reply(
        'Paying off a card doesn\u2019t change these results. Lenders count the card\u2019s limit, not what is owed on it. Closing the card or lowering its limit would.',
        ['What if they closed all their credit cards?'],
      );
    case 'part_of_loan':
      return reply(
        'Is the loan fully paid off, or only partly? For a part payment, tell me how much the balance falls by, and the new monthly repayment if it changes.',
      );
    case 'no_loans':
      return reply('There are no existing loans in the client details, so there is nothing to pay off.');
    case 'not_allowed':
      return reply(
        `I can\u2019t test that change. ${detail ?? 'The new amount is outside what the calculator accepts'}.`,
      );
    case 'one_question':
      return reply('Please ask about one change or one question at a time.');
    case 'unknown_lender':
      return reply(`I only have ${detail ?? 'the lenders on screen'}. Which one do you mean?`);
    case 'change_unclear':
      return reply(
        'I couldn\u2019t match that to a change I can test. Name the detail and the amount, as in these examples.',
        ['What if card limits dropped to $5,000?', 'What if rental income rose by $500 a month?'],
      );
  }
}

const FACTUAL_QUESTIONS = [
  'Why do the lenders offer different amounts?',
  'What is holding this client back most?',
];

export function decline(
  reason: Extract<RespondReason, 'personal_advice' | 'unrelated' | 'lender_rules'>,
): Answer {
  const text = {
    personal_advice:
      'I can\u2019t advise on whether to buy, borrow or choose a lender. I can explain these estimates, compare the lenders or test a change to the client\u2019s details.',
    unrelated:
      'I can only help with this borrowing estimate: why the amounts are what they are, how the lenders differ, and what a change would do.',
    lender_rules:
      'I can\u2019t change interest rates or lender rules, or work backwards from a target loan. I can test a change to the client\u2019s own details, such as income, expenses, loans, cards or the loan term.',
  }[reason];
  return { ...EMPTY, kind: 'decline', answer: [text], suggestions: FACTUAL_QUESTIONS };
}
