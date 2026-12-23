import { describe, expect, it } from 'vitest';
import { CASE_1, CASE_2 } from '../../test/fixtures.ts';
import type { ScenarioInputs } from '../contracts.ts';
import { resolveChanges } from './resolve-changes.ts';
import type { CalculateArguments } from './tools.ts';

type Change = NonNullable<CalculateArguments['changes']>[number];
const change = (field: Change['field'], operation: Change['operation'], value: number): Change => ({
  field,
  operation,
  value,
});
const test = (question: string, args: Partial<CalculateArguments>, baseline: ScenarioInputs = CASE_2) =>
  resolveChanges({ question_type: 'test_change', ...args } as CalculateArguments, question, baseline);

const patchOf = (result: ReturnType<typeof test>) =>
  result.ok ? Object.fromEntries(result.changes.map(({ field, to }) => [field, to])) : result.reason;

describe('changes the question supports', () => {
  it.each<[string, Change[], Record<string, string>]>([
    ['Reduce total card limits to $5,000', [change('cardLimits', 'set', 5000)], { cardLimits: '5000' }],
    ['Reduce card limits by $5,000', [change('cardLimits', 'decrease_by', 5000)], { cardLimits: '10000' }],
    [
      'What if net income rose 10%?',
      [change('netMonthly', 'increase_by_percent', 10)],
      { netMonthly: '14080' },
    ],
    ['Halve their card limits', [change('cardLimits', 'decrease_by_percent', 50)], { cardLimits: '7500' }],
    ['What if they have another child?', [change('dependants', 'increase_by', 1)], { dependants: '3' }],
    ['Over 25 years instead?', [change('termYears', 'set', 25)], { termYears: '25' }],
    ['What if they closed their cards?', [change('cardLimits', 'set', 0)], { cardLimits: '0' }],
    [
      'Raise rent by $200 a month and cut card limits from $15,000 to $5k',
      [change('rentMonthly', 'increase_by', 200), change('cardLimits', 'set', 5000)],
      { rentMonthly: '2600', cardLimits: '5000' },
    ],
  ])('%s', (question, changes, expected) => {
    expect(patchOf(test(question, { changes }))).toEqual(expected);
  });

  it('never changes the baseline object', () => {
    const before = structuredClone(CASE_2);
    test('Reduce card limits to $5,000', { changes: [change('cardLimits', 'set', 5000)] });
    expect(CASE_2).toEqual(before);
  });
});

describe('changes the question does not support', () => {
  it.each<[string, string, Change[]]>([
    ['an invented number', 'Reduce card limits', [change('cardLimits', 'set', 5000)]],
    [
      'arithmetic by the model',
      'Cut card limits from $15,000 to $5,000',
      [change('cardLimits', 'decrease_by', 10000)],
    ],
    ['an invented field', 'Reduce card limits to $5,000', [change('rentMonthly', 'set', 5000)]],
    [
      'the same field twice',
      'Cards at $5,000 or $2,000?',
      [change('cardLimits', 'set', 5000), change('cardLimits', 'set', 2000)],
    ],
    ['no change at all', 'What if things were different?', []],
  ])('asks again for %s', (_name, question, changes) => {
    expect(patchOf(test(question, { changes }))).toBe('change_unclear');
  });

  it('tells "to" from "by"', () => {
    expect(patchOf(test('Cut card limits by $5,000', { changes: [change('cardLimits', 'set', 5000)] }))).toBe(
      'to_or_by',
    );
    expect(
      patchOf(test('Cut card limits to $5,000', { changes: [change('cardLimits', 'decrease_by', 5000)] })),
    ).toBe('to_or_by');
    expect(
      patchOf(test('Cut card limits by $5,000', { changes: [change('cardLimits', 'increase_by', 5000)] })),
    ).toBe('to_or_by');
  });

  it('asks which income is meant', () => {
    for (const field of ['netMonthly', 'grossAnnual'] as const) {
      expect(
        patchOf(
          test('What if they earned $20,000 more?', { changes: [change(field, 'increase_by', 20000)] }),
        ),
      ).toBe('income_type_unclear');
    }
  });

  it('asks about weekly, or yearly amounts for a monthly input', () => {
    expect(
      patchOf(test('Rent goes up $50 a week', { changes: [change('rentMonthly', 'increase_by', 50)] })),
    ).toBe('period_unclear');
    expect(
      patchOf(test('Net income of $180,000 a year', { changes: [change('netMonthly', 'set', 180000)] })),
    ).toBe('period_unclear');
    expect(
      patchOf(test('Gross income of $15,000 a month', { changes: [change('grossAnnual', 'set', 15000)] })),
    ).toBe('period_unclear');
  });

  it('refuses a result the form would refuse', () => {
    const result = test('Cut card limits by $50,000', {
      changes: [change('cardLimits', 'decrease_by', 50000)],
    });
    expect(result).toEqual({
      ok: false,
      reason: 'not_allowed',
      detail: 'Credit card limits cannot be negative',
    });
  });

  it('does not answer a what-if with unchanged figures', () => {
    expect(patchOf(test('What if rates went up 1%?', { question_type: 'explain_result' }))).toBe(
      'change_unclear',
    );
    expect(patchOf(test('Why is Lender B only $926,000?', { question_type: 'explain_result' }))).toEqual({});
  });
});

describe('existing loans', () => {
  const cleared = { repaymentsMonthly: '0', loanBalances: '0' };

  it('clears repayments and balances together, and says what it assumed', () => {
    const result = test('What if they paid off the car loan?', { pay_off_existing_loans: true });
    expect(patchOf(result)).toEqual(cleared);
    expect(result).toMatchObject({ notes: [{ type: 'only_loan' }] });
  });

  it('also does so when the model names only one of the two', () => {
    const result = test('What if they paid off the car loan?', {
      changes: [change('loanBalances', 'set', 0)],
    });
    expect(patchOf(result)).toEqual(cleared);
  });

  it('needs no assumption when the question covers every loan', () => {
    const question =
      'The car loan is the only debt apart from cards. Set loan payments and balances both to zero.';
    const changes = [change('repaymentsMonthly', 'set', 0), change('loanBalances', 'set', 0)];
    expect(test(question, { changes })).toMatchObject({ ok: true, notes: [] });
  });

  it('does not treat a part payment as paying it off', () => {
    const question = 'What if they paid $10,000 off the car loan?';
    expect(patchOf(test(question, { pay_off_existing_loans: true }))).toBe('part_of_loan');
    const result = test(question, { changes: [change('loanBalances', 'decrease_by', 10000)] });
    expect(patchOf(result)).toEqual({ loanBalances: '15000' });
    expect(result).toMatchObject({ notes: [{ type: 'repayments_unchanged' }] });
  });

  it('says when there is no loan to pay off', () => {
    expect(
      patchOf(test('What if they paid off the car loan?', { pay_off_existing_loans: true }, CASE_1)),
    ).toBe('no_loans');
  });

  it('explains that paying a card balance is not the same as cutting its limit', () => {
    expect(
      patchOf(
        test('What if they paid off their credit cards?', { changes: [change('cardLimits', 'set', 0)] }),
      ),
    ).toBe('card_balance');
  });
});

describe('notes', () => {
  it('points out an amount that was not used', () => {
    const result = test('Could they borrow $1m if card limits were $5,000?', {
      changes: [change('cardLimits', 'set', 5000)],
    });
    expect(result).toMatchObject({ ok: true, notes: [{ type: 'number_unused', amount: '1000000' }] });
  });

  it('changes the applicant type only when the question mentions it', () => {
    expect(patchOf(test('What if only one of them applied?', { applicant_type: 'single' }))).toEqual({
      applicantType: 'single',
    });
    expect(patchOf(test('What if they applied alone?', { applicant_type: 'single' }))).toEqual({
      applicantType: 'single',
    });
    expect(
      patchOf(
        test('Cards at $5,000?', { applicant_type: 'single', changes: [change('cardLimits', 'set', 5000)] }),
      ),
    ).toEqual({ cardLimits: '5000' });
  });
});
