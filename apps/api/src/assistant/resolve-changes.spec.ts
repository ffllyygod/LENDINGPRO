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

  it('changes an amount that was typed by the week, and keeps the others as typed', () => {
    const livingMonthly = { amount: '1000', per: 'week' } as const;
    const weekly: ScenarioInputs = {
      ...CASE_2,
      rentMonthly: '2600',
      livingMonthly: '4333.33',
      enteredAs: { rentMonthly: { amount: '600', per: 'week' }, livingMonthly },
    };
    const raised = test(
      'Raise rent by $500',
      { changes: [change('rentMonthly', 'increase_by', 500)] },
      weekly,
    );
    expect(patchOf(raised)).toEqual({ rentMonthly: '3100' });
    expect(raised).toMatchObject({ inputs: { rentMonthly: '3100', enteredAs: { livingMonthly } } });
    expect(raised.ok && raised.inputs.enteredAs).toEqual({ livingMonthly });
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
    const invented = { applicant_type: 'single' as const, changes: [change('cardLimits', 'set', 5000)] };
    expect(patchOf(test('Cards at $5,000?', invented))).toBe('change_unclear');
    expect(patchOf(test('He applied without his wife and card limits were $5,000', invented))).toEqual({
      applicantType: 'single',
      cardLimits: '5000',
    });
  });
});

// Found by an independent review. Each used to change the wrong amount, or drop part of the question.
describe('phrases that once gave a wrong answer', () => {
  it.each<[string, Change]>([
    ['What if net income was $20,000 more a year?', change('netMonthly', 'increase_by', 20000)],
    ['What if they earned $120k net a year?', change('netMonthly', 'set', 120000)],
    ['What if they earned $120,000 after tax per year?', change('netMonthly', 'set', 120000)],
    ['What if rent was $50 more a week?', change('rentMonthly', 'increase_by', 50)],
    ['What if rent was $600/wk?', change('rentMonthly', 'set', 600)],
    ['What if rent was $600 p/w?', change('rentMonthly', 'set', 600)],
    ['What if net income was 150k a yr?', change('netMonthly', 'set', 150000)],
    ['What if rent was $12,000 a quarter?', change('rentMonthly', 'set', 12000)],
    ['What if they earned $1,000 more a month before tax?', change('grossAnnual', 'increase_by', 1000)],
  ])('asks about the period: %s', (question, proposed) => {
    expect(patchOf(test(question, { changes: [proposed] }))).toBe('period_unclear');
  });

  it.each<[string, Change[]]>([
    ['What if the credit cards were paid off?', [change('cardLimits', 'set', 0)]],
    ['What if they paid off both credit cards?', [change('cardLimits', 'set', 0)]],
    ['What if they paid off their Visa card?', [change('cardLimits', 'set', 0)]],
    ['What if the credit card balance was zero?', [change('cardLimits', 'set', 0)]],
    ['What if they paid $5,000 off their credit card?', [change('cardLimits', 'decrease_by', 5000)]],
    ['What if they reduced their credit card debt by $5,000?', [change('cardLimits', 'decrease_by', 5000)]],
  ])('does not treat a card balance as a limit: %s', (question, changes) => {
    expect(patchOf(test(question, { changes }))).toBe('card_balance');
  });

  it('does not treat a paid card as closed when a loan is paid too', () => {
    const question = 'What if they paid off the car loan and credit cards?';
    const changes = [change('cardLimits', 'set', 0)];
    expect(patchOf(test(question, { pay_off_existing_loans: true, changes }))).toBe('card_balance');
  });

  it.each(['What if they closed one of their credit cards?', 'What if they cancelled a $5,000 credit card?'])(
    'does not close every card: %s',
    (question) => {
      expect(patchOf(test(question, { changes: [change('cardLimits', 'set', 0)] }))).toBe('part_of_cards');
    },
  );

  it.each([
    'What if they paid off only the car loan?',
    'If they paid off the car loan, would any lender offer more?',
    'What if there was no car loan?',
  ])('says it assumes one loan: %s', (question) => {
    expect(test(question, { pay_off_existing_loans: true })).toMatchObject({
      ok: true,
      notes: [{ type: 'only_loan' }],
    });
  });

  it.each(['What if they paid off all their loans?', 'What if they had no debts?'])(
    'needs no assumption: %s',
    (question) => {
      expect(test(question, { pay_off_existing_loans: true })).toMatchObject({ ok: true, notes: [] });
    },
  );

  it.each([
    'What if they paid off the car loan but kept the HECS debt?',
    'What if they paid off one of their loans?',
    'What if they paid off half the car loan?',
    'What if they paid off 10,000 from the car loan?',
    'What if they paid $10,000 off their debts?',
    'What if they cleared $10,000 of the car loan?',
    'What if they paid off 50% of the car loan?',
  ])('does not clear every loan: %s', (question) => {
    expect(patchOf(test(question, { pay_off_existing_loans: true }))).toBe('part_of_loan');
  });

  it('keeps an amount the question gives for one part of a loan', () => {
    const changes = [change('repaymentsMonthly', 'set', 0), change('loanBalances', 'set', 20000)];
    expect(
      patchOf(test('What if loan repayments were $0 and loan balances were $20,000?', { changes })),
    ).toEqual({ repaymentsMonthly: '0', loanBalances: '20000' });
  });

  it.each<[string, Change]>([
    [
      'What if net income rose 10% and gross income rose 8%?',
      change('netMonthly', 'increase_by_percent', 10),
    ],
    ['What if they had 3 kids and rent rose by $500?', change('rentMonthly', 'increase_by', 500)],
    ['What if rent was 3000 and card limits 5000?', change('rentMonthly', 'set', 3000)],
    ['What if they had another baby and rent rose by $500?', change('rentMonthly', 'increase_by', 500)],
  ])('does not answer half of a question: %s', (question, proposed) => {
    expect(patchOf(test(question, { changes: [proposed] }))).toBe('part_unmatched');
  });

  it.each([
    'What if net income was 14,000?',
    'What if they had 3 kids?',
    'What if they closed their credit cards?',
    'If they closed their cards, who offers the most?',
  ])('does not answer a what-if with unchanged figures: %s', (question) => {
    expect(patchOf(test(question, { question_type: 'explain_result' }))).toBe('change_unclear');
    expect(patchOf(test(question, { question_type: 'find_biggest_constraint' }))).toBe('change_unclear');
  });

  it.each<[string, Change, Change, Record<string, string>]>([
    [
      'What if they got another credit card with a $10,000 limit?',
      change('cardLimits', 'set', 10000),
      change('cardLimits', 'increase_by', 10000),
      { cardLimits: '25000' },
    ],
    [
      'What if they took out a new $30,000 car loan?',
      change('loanBalances', 'set', 30000),
      change('loanBalances', 'increase_by', 30000),
      { loanBalances: '55000' },
    ],
    [
      'What if they got a net pay rise of $500 a month?',
      change('netMonthly', 'set', 500),
      change('netMonthly', 'increase_by', 500),
      { netMonthly: '13300' },
    ],
    [
      'What if the loan term was 5 years shorter?',
      change('termYears', 'set', 5),
      change('termYears', 'decrease_by', 5),
      { termYears: '25' },
    ],
  ])('knows a difference from a new total: %s', (question, wrong, right, expected) => {
    expect(patchOf(test(question, { changes: [wrong] }))).toBe('to_or_by');
    expect(patchOf(test(question, { changes: [right] }))).toEqual(expected);
  });

  it.each<[string, Change, Record<string, string>]>([
    [
      'Would net income of $14,000 raise their maximum?',
      change('netMonthly', 'set', 14000),
      { netMonthly: '14000' },
    ],
    ['What if the new loan ran over 25 years?', change('termYears', 'set', 25), { termYears: '25' }],
    ['What if the new card limit was $8,000?', change('cardLimits', 'set', 8000), { cardLimits: '8000' }],
    [
      'With gross income of $180,000 what is the monthly repayment?',
      change('grossAnnual', 'set', 180000),
      { grossAnnual: '180000' },
    ],
    [
      'Could B get to $1m if card limits were $5,000?',
      change('cardLimits', 'set', 5000),
      { cardLimits: '5000' },
    ],
    [
      'What if tenants were paying $500 more rent?',
      change('rentMonthly', 'increase_by', 500),
      { rentMonthly: '2900' },
    ],
  ])('still answers: %s', (question, proposed, expected) => {
    expect(patchOf(test(question, { changes: [proposed] }))).toEqual(expected);
  });

  it('does not mistake rent the client pays for rental income', () => {
    const changes = [change('rentMonthly', 'decrease_by', 2000)];
    expect(patchOf(test('What if they stopped paying $2,000 a month in rent?', { changes }))).toBe(
      'rent_paid',
    );
  });

  it('asks for an amount when a percentage would do nothing', () => {
    const changes = [change('rentMonthly', 'increase_by_percent', 10)];
    expect(patchOf(test('What if rent rose 10%?', { changes }, CASE_1))).toBe('percent_of_zero');
  });
});
