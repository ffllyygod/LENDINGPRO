import { Decimal } from 'decimal.js';
import { describe, expect, it } from 'vitest';
import { ALL_RULES, CASE_1, CASE_2, CASE_3 } from '../../test/fixtures.ts';
import { compareLenders } from '../calculations/calculate.ts';
import type { CalculationResponse, ScenarioInputs } from '../contracts.ts';
import { answerTarget, constraints, continued, explain, whatIf } from './answer.ts';
import { workBackwards } from '../calculations/work-backwards.ts';
import { clarify } from './replies.ts';
import { numberMentions } from './question.ts';
import { listChanges } from '../common/input-changes.ts';
import type { Topic } from './tools.ts';

const calculate = (inputs: ScenarioInputs): CalculationResponse => ({
  inputs,
  rulesVersion: 'test',
  ...compareLenders(inputs, ALL_RULES),
});
const test = (base: ScenarioInputs, patch: Partial<ScenarioInputs>) => {
  const next = { ...base, ...patch };
  return whatIf({
    before: calculate(base),
    after: calculate(next),
    changes: listChanges(base, next),
    notes: [],
  });
};
const changes = (answer: { lenders: { lenderKey: string; change: string }[] }) =>
  Object.fromEntries(answer.lenders.map(({ lenderKey, change }) => [lenderKey, Number(change)]));

it('points out a number that was not used, even when nothing changes', () => {
  const now = calculate(CASE_2);
  const notes = [{ type: 'number_unused' as const, amount: '900' }];
  const answer = continued(explain(now, ['B']), { before: now, after: now, changes: [], notes });
  expect(answer.notes).toContain('$900 in your question wasn’t used as a change.');
  expect(answer).toMatchObject({ kind: 'explain', variant: null });
});

describe('explain', () => {
  it('corrects a wrong premise about who leads', () => {
    const { answer } = explain(calculate(CASE_2), ['C']);
    expect(answer[0]).toBe('Lender A and Lender C offer the same highest amount, $935,000.');
    expect(answer.at(-1)).toContain('$5,781.30 a month with Lender C and $5,660.01 with Lender A');
  });

  it('shows why two lenders differ when both are limited by the monthly budget', () => {
    expect(explain(calculate(CASE_1), ['A', 'C']).answer).toEqual([
      'Lender C offers the most, $607,000. Lender A offers $579,000.',
      'Lender A is limited by the monthly budget: $4,700 is left each month, which can repay $579,455 at its 9.09% test rate over 30 years. DTI would allow $780,000.',
      'Lender C is limited by the monthly budget: $4,800 is left each month, which can repay $607,934 at its 8.79% test rate over 30 years. DTI would allow $780,000.',
      'Compared with Lender A, Lender C uses living expenses of $2,400 rather than $2,500 and tests repayments at 8.79% rather than 9.09%.',
    ]);
  });

  it('says how far short the budget is when nothing can be lent', () => {
    const { answer } = explain(calculate(CASE_3), undefined);
    expect(answer[1]).toBe(
      'Lender A can’t lend: expenses and debts are $150 a month more than the income it counts.',
    );
  });

  it.each<[Topic, string, RegExp]>([
    ['monthly_budget', 'A', /^Lender A has \$8,120 left each month/],
    ['debt_to_income', 'B', /^Lender B allows total debt of up to 7 times gross income/],
    ['interest_rate', 'A', /^Lender A charges 6\.09%/],
  ])('starts with the figure that was asked for: %s', (topic, key, expected) => {
    expect(explain(calculate(CASE_2), [key], topic).answer[0]).toMatch(expected);
  });

  it('names the lowest rate when no lender is named', () => {
    expect(explain(calculate(CASE_2), undefined, 'interest_rate').answer[0]).toBe(
      'Lender B charges the lowest interest rate, 5.89%.',
    );
  });

  it('says why lenders with different limits differ', () => {
    expect(explain(calculate(CASE_2), ['B', 'C']).answer.join(' ')).toContain(
      'Lender C is ahead because its lower limit is higher: $935,000 from debt-to-income (DTI), against $926,297 from the monthly budget at Lender B.',
    );
  });

  it('answers about one part of the result', () => {
    expect(explain(calculate(CASE_2), ['B'], 'living_expenses').answer[0]).toBe(
      'Lender B uses its own minimum of $6,000 a month, because the declared $4,500 is lower.',
    );
    expect(explain(calculate(CASE_2), ['A'], 'monthly_repayment').answer[0]).toBe(
      'Lender A: $5,660.01 a month to repay $935,000 over 30 years at its 6.09% rate.',
    );
  });
});

describe('amounts at the edges', () => {
  it('compares a goal with what the lenders offer', () => {
    const goal = (amount: string, keys?: string[]) =>
      explain(calculate(CASE_2), keys, 'result', new Decimal(amount)).answer[0];
    expect(goal('1000000')).toBe('$1,000,000 is $65,000 more than any lender would offer.');
    expect(goal('930000')).toBe('$930,000 is within the estimate from Lender A and Lender C.');
    expect(goal('930000', ['B'])).toBe('$930,000 is $4,000 more than Lender B would offer.');
  });

  it('compares a goal with the named lenders only', () => {
    const { answer } = explain(calculate(CASE_1), ['A', 'B'], 'result', new Decimal(600000));
    expect(answer[0]).toBe('$600,000 is $21,000 more than Lender A or Lender B would offer.');
    expect(answer[1]).toContain('Lender C offers the most, $607,000.');
  });

  it('does not blame loans when there is no gross income', () => {
    const { answer } = explain(calculate({ ...CASE_1, grossAnnual: '0' }), ['A']);
    expect(answer.join(' ')).toContain('gross income is $0, so its debt-to-income (DTI) limit is $0');
    expect(answer.join(' ')).not.toContain('already owed');
  });

  it('does not say equal repayments differ', () => {
    const [a] = ALL_RULES;
    const twins = compareLenders(CASE_1, [a!, { ...a!, key: 'D', name: 'Lender D' }]);
    const { answer } = explain({ inputs: CASE_1, rulesVersion: 'test', ...twins }, ['A', 'D']);
    expect(answer.join(' ')).not.toContain('differ');
  });
});

describe('whatIf', () => {
  it('separates one lender’s gain from the change in the highest amount', () => {
    const result = test(CASE_2, { cardLimits: '5000' });
    expect(changes(result)).toEqual({ A: 0, B: 47000, C: 0 });
    expect(result.highestChange).toBe('38000.00');
    expect(result.answer).toEqual([
      'Credit card limits go from $15,000 to $5,000.',
      'The highest amount rises by $38,000, from $935,000 to $973,000 with Lender B.',
      'Lender B gains $47,000, to $973,000.',
      'Lender A and Lender C stay at $935,000, because debt-to-income (DTI) sets the limit and this change doesn’t affect it.',
    ]);
  });

  it('explains why lower declared expenses may change nothing', () => {
    const result = test(CASE_1, { livingMonthly: '2000' });
    expect(changes(result)).toEqual({ A: 0, B: 0, C: 0 });
    expect(result.answer.at(-1)).toBe(
      'Lender A, Lender B and Lender C stay the same, because the lender’s own minimum living expenses are higher than the declared amount.',
    );
  });

  it('says when a different limit takes over', () => {
    expect(test(CASE_2, { grossAnnual: '176000' }).answer[2]).toContain(
      'Lender A gains $66,000, to $1,001,000, and the monthly budget now sets the limit.',
    );
  });

  it('describes a loss, and losing every offer', () => {
    expect(test(CASE_2, { grossAnnual: '100000' }).answer[1]).toMatch(/^The highest amount falls by \$/);
    expect(test(CASE_2, { netMonthly: '0' }).answer[1]).toBe(
      'No lender could offer a loan any more. The highest amount was $935,000.',
    );
  });
});

describe('answerTarget', () => {
  const need = (amount: number, field: 'income' | 'livingMonthly', rules = ALL_RULES) => {
    const target = new Decimal(amount);
    return answerTarget(
      rules.map((rule) => workBackwards(CASE_2, rule, target, field)),
      target,
    );
  };

  it('writes one sentence for one lender', () => {
    expect(need(1_000_000, 'income', [ALL_RULES[0]!]).answer).toEqual([
      'For $1,000,000 from Lender A, net income of $12,800 a month is already enough, and gross income must be at least $170,834 a year, $10,834 more than now.',
    ]);
  });

  it('introduces the list for several lenders', () => {
    expect(need(1_000_000, 'income').answer).toEqual([
      'No lender offers $1,000,000 now. Here is what each one would need.',
    ]);
    expect(need(930_000, 'income').answer[0]).toMatch(
      /^Lender A and Lender C already offer \$930,000 or more/,
    );
    expect(need(900_000, 'income').answer).toEqual([
      'Lender A, Lender B and Lender C already offer $900,000 or more.',
    ]);
  });

  it('says when one detail is not enough', () => {
    expect(need(1_000_000, 'livingMonthly', [ALL_RULES[0]!]).answer).toEqual([
      'Lender A can’t reach $1,000,000 by changing declared living expenses alone.',
    ]);
  });
});

describe('several lenders with the same limit', () => {
  it('share one sentence', () => {
    const text = explain(calculate(CASE_2), undefined).answer.join(' ');
    expect(text).toContain('Lender A and Lender C are limited by debt-to-income (DTI): 6 times');
    expect(text.match(/limited by debt-to-income/g)).toHaveLength(1);
  });
});

describe('constraints', () => {
  it('names each limit and tests disclosed changes instead of guessing', () => {
    const result = constraints(calculate(CASE_2), calculate);
    expect(result.answer[0]).toBe(
      'Lender A and Lender C are limited by debt-to-income (DTI) and Lender B is limited by the monthly budget.',
    );
    expect(result.answer[1]).toBe(
      'I tested 5 changes, one at a time. The biggest gain for Lender A ($66,000) and Lender C ($96,000) came from this: 10% more gross income. ' +
        'The biggest gain for Lender B ($160,000) came from this: 10% more net income.',
    );
    expect(Object.fromEntries(result.experiments.map((test) => [test.label, changes(test)]))).toEqual({
      'Close all credit cards': { A: 0, B: 71000, C: 0 },
      'Pay off existing loans': { A: 25000, B: 81000, C: 25000 },
      '10% more net income': { A: 0, B: 160000, C: 0 },
      '10% more gross income': { A: 66000, B: 0, C: 96000 },
      'Living expenses at each lender’s minimum': { A: 0, B: 0, C: 0 },
    });
  });

  it('skips tests that do not apply to this client', () => {
    const labels = constraints(calculate(CASE_1), calculate).experiments.map((test) => test.label);
    expect(labels).not.toContain('Pay off existing loans');
  });

  it('names every test that ties for the biggest gain', () => {
    const { answer } = constraints(
      calculate({ ...CASE_1, netMonthly: '7200', grossAnnual: '100000' }),
      calculate,
    );
    expect(answer[1]).toContain(
      'Lender C ($31,000) came from this: close all credit cards or 10% more net income.',
    );
  });

  it('counts its tests correctly when there is little to test', () => {
    const empty = { ...CASE_1, netMonthly: '0', grossAnnual: '0', livingMonthly: '0', cardLimits: '0' };
    expect(constraints(calculate(empty), calculate).answer[1]).toBe(
      'There are no amounts to test yet. Start with income.',
    );
    expect(constraints(calculate({ ...empty, grossAnnual: '50000' }), calculate).answer[1]).toBe(
      'I tested 1 change, and it raised no amount.',
    );
  });
});

describe('clarify', () => {
  it('offers questions that keep the amount from the original', () => {
    const ask = (question: string) => clarify('income_type_unclear', numberMentions(question)).suggestions;
    expect(ask('What if they earned $20,000 more?')).toEqual([
      'What if gross income rises by $20,000 a year?',
    ]);
    expect(ask('What if pay fell 5%?')).toEqual([
      'What if net income falls by 5%?',
      'What if gross income falls by 5%?',
      'What if net and gross income both fall by 5%?',
    ]);
  });

  it('never states a borrowing amount', () => {
    for (const reason of [
      'card_balance',
      'no_loans',
      'part_of_loan',
      'one_question',
      'unknown_lender',
    ] as const) {
      expect(clarify(reason, []).answer.join(' ')).not.toMatch(/\$\d/);
    }
  });
});

describe('a what-if about a figure other than the loan amount', () => {
  const ask = (patch: Partial<ScenarioInputs>, figure: 'repayment' | 'budget', keys: string[] = []) => {
    const next = { ...CASE_2, ...patch };
    const tested = {
      before: calculate(CASE_2),
      after: calculate(next),
      changes: listChanges(CASE_2, next),
      notes: [],
    };
    return whatIf(tested, null, keys, figure).answer;
  };

  it('gives the repayment first, then the loan amount', () => {
    expect(ask({ termYears: 25 }, 'repayment', ['B']).slice(1, 3)).toEqual([
      'Lender B: the repayment rises by $168.94, from $5,486.52 to $5,655.46 a month, on a loan of $887,000 instead of $926,000.',
      'Lender B loses $39,000, to $887,000.',
    ]);
  });

  it('says when a repayment stays the same or there is none', () => {
    expect(ask({ cardLimits: '5000' }, 'repayment', ['A'])[1]).toBe(
      'Lender A: the repayment stays at $5,660.01 a month, on the same loan of $935,000.',
    );
    expect(ask({ netMonthly: '0' }, 'repayment', ['A'])[1]).toBe(
      'Lender A: there is no repayment any more, because it can’t lend.',
    );
  });

  it('gives what is left each month', () => {
    expect(ask({ rentMonthly: '2900' }, 'budget', ['B'])[1]).toBe(
      'Lender B: $7,755 is left each month, $375 more than now.',
    );
    expect(ask({ netMonthly: '0' }, 'budget', ['B'])[1]).toMatch(
      /^Lender B: a shortfall of \$[\d,]+ each month, \$12,800 less than now\.$/,
    );
  });
});

it('names the lender with the lowest repayment', () => {
  const { answer } = explain(calculate(CASE_2), undefined, 'monthly_repayment');
  expect(answer[0]).toBe('Lender B has the lowest repayment, $5,486.52 a month.');
  expect(explain(calculate(CASE_2), ['A'], 'monthly_repayment').answer[0]).toContain('Lender A: $5,660.01');
});
