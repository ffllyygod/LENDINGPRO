import { Decimal } from 'decimal.js';
import { describe, expect, it } from 'vitest';
import { CASE_1, CASE_2 } from '../../test/fixtures.ts';
import type { ScenarioInputs } from '../contracts.ts';
import { listChanges } from '../common/input-changes.ts';
import { resolveChanges } from './resolve-changes.ts';
import type { CalculateArguments } from './tools.ts';

type Change = NonNullable<CalculateArguments['changes']>[number];
/** Without a quote, the model is taken to have quoted the whole question. */
const change = (
  field: Change['field'],
  operation: Change['operation'],
  value: number,
  quote = '',
): Change => ({ field, operation, value, quote });
const test = (question: string, args: Partial<CalculateArguments>, start: ScenarioInputs = CASE_2) => {
  const changes = args.changes?.map((one) => ({ ...one, quote: one.quote || question }));
  const proposal = { question_type: 'test_change', ...args, changes } as CalculateArguments;
  const result = resolveChanges(proposal, { question, start });
  return { ...result, start };
};

const patchOf = (result: ReturnType<typeof test>) =>
  result.ok
    ? Object.fromEntries(listChanges(result.start, result.inputs).map(({ field, to }) => [field, to]))
    : result.reason;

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

    [
      'the same field twice',
      'Cards at $5,000 or $2,000?',
      [change('cardLimits', 'set', 5000), change('cardLimits', 'set', 2000)],
    ],
    ['no change at all', 'What if things were different?', []],
  ])('asks again for %s', (_name, question, changes) => {
    expect(patchOf(test(question, { changes }))).toBe('change_unclear');
  });

  it('checks that the quoted words are about the detail that changes', () => {
    const changes = [change('rentMonthly', 'set', 5000)];
    expect(patchOf(test('Reduce card limits to $5,000', { changes }))).toBe('part_unmatched');
  });

  it('refuses words that are not in the question', () => {
    const changes = [change('cardLimits', 'set', 5000, 'card limits fall to $5,000')];
    expect(patchOf(test('Reduce card limits to $5,000', { changes }))).toBe('change_unclear');
  });

  it('asks about a part that the model could not express', () => {
    const question = 'What if childcare costs stop and rent rises by $500?';
    const changes = [change('rentMonthly', 'increase_by', 500, 'rent rises by $500')];
    expect(test(question, { changes, left_out: 'childcare costs stop' })).toMatchObject({
      reason: 'part_unmatched',
      detail: 'childcare costs stop',
    });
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

  it('refuses a result the form would refuse', () => {
    const result = test('Cut card limits by $50,000', {
      changes: [change('cardLimits', 'decrease_by', 50000)],
    });
    expect(result).toMatchObject({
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
    const spare = test('They want a $700,000 house. What if card limits were $5,000?', {
      changes: [change('cardLimits', 'set', 5000)],
    });
    expect(spare).toMatchObject({ ok: true, notes: [{ type: 'number_unused', amount: '700000' }] });
    const result = test('Could they borrow $1m if card limits were $5,000?', {
      target_loan: 1_000_000,
      changes: [change('cardLimits', 'set', 5000)],
    });
    expect(result).toMatchObject({ ok: true, target: new Decimal(1000000) });
  });

  it('changes the applicant type', () => {
    expect(patchOf(test('What if only one of them applied?', { applicant_type: 'single' }))).toEqual({
      applicantType: 'single',
    });
    expect(patchOf(test('What if they applied alone?', { applicant_type: 'single' }))).toEqual({
      applicantType: 'single',
    });
    const both = { applicant_type: 'single' as const, changes: [change('cardLimits', 'set', 5000)] };
    expect(patchOf(test('He applied without his wife and card limits were $5,000', both))).toEqual({
      applicantType: 'single',
      cardLimits: '5000',
    });
  });
});

// Found by an independent review. Each used to change the wrong amount, or drop part of the question.
describe('phrases that once gave a wrong answer', () => {
  // Expected amounts worked out by hand with 52 weeks, 26 fortnights and 12 months a year.
  it.each<[string, Change, Record<string, string>]>([
    [
      'What if net income was $24,000 more a year?',
      change('netMonthly', 'increase_by', 24000),
      { netMonthly: '14800' },
    ],
    ['What if they earned $120k net a year?', change('netMonthly', 'set', 120000), { netMonthly: '10000' }],
    [
      'What if they earned $120,000 after tax per year?',
      change('netMonthly', 'set', 120000),
      { netMonthly: '10000' },
    ],
    ['What if rent was $60 more a week?', change('rentMonthly', 'increase_by', 60), { rentMonthly: '2660' }],
    ['What if rent was $600/wk?', change('rentMonthly', 'set', 600), { rentMonthly: '2600' }],
    ['What if rent was $600 p/w?', change('rentMonthly', 'set', 600), { rentMonthly: '2600' }],
    ['Set rent to $600 p.f.', change('rentMonthly', 'set', 600), { rentMonthly: '1300' }],
    ['Rent is $600 every other week', change('rentMonthly', 'set', 600), { rentMonthly: '1300' }],
    [
      'What if I receive $600 rent every 14 days?',
      change('rentMonthly', 'set', 600),
      { rentMonthly: '1300' },
    ],
    [
      'What if living expenses fell to $1,200 a fortnight?',
      change('livingMonthly', 'set', 1200),
      { livingMonthly: '2600' },
    ],
    [
      'What if they earned $1,000 more a month before tax?',
      change('grossAnnual', 'increase_by', 1000),
      { grossAnnual: '172000' },
    ],
  ])('converts the period: %s', (question, proposed, expected) => {
    const result = test(question, { changes: [proposed] });
    expect(patchOf(result)).toEqual(expected);
    expect(result).toMatchObject({ notes: [{ type: 'converted' }] });
  });

  it('keeps a new weekly amount as it was asked, so the form can show it', () => {
    const result = test('Make rent $600 a week', { changes: [change('rentMonthly', 'set', 600)] });
    expect(result).toMatchObject({ inputs: { enteredAs: { rentMonthly: { amount: '600', per: 'week' } } } });
  });

  it.each<[string, Change]>([
    ['What if rent was $12,000 a quarter?', change('rentMonthly', 'set', 12000)],
    ['What if net income was $3,500 biweekly?', change('netMonthly', 'set', 3500)],
    ['What if they get $6,500 net twice a month?', change('netMonthly', 'set', 6500)],
    ['What if my rental income drops by $200 every two years?', change('rentMonthly', 'decrease_by', 200)],
    ['What if net income was $3,500 every three weeks?', change('netMonthly', 'set', 3500)],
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
      expect(patchOf(test(question, { changes: [change('cardLimits', 'set', 0)] }))).toMatch(
        /part_of_cards|change_unclear/,
      );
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
      'What if tenants were paying $500 more rent?',
      change('rentMonthly', 'increase_by', 500),
      { rentMonthly: '2900' },
    ],
  ])('still answers: %s', (question, proposed, expected) => {
    expect(patchOf(test(question, { changes: [proposed] }))).toEqual(expected);
  });

  it('asks for an amount when a percentage would do nothing', () => {
    const changes = [change('rentMonthly', 'increase_by_percent', 10)];
    expect(patchOf(test('What if rent rose 10%?', { changes }, CASE_1))).toBe('percent_of_zero');
  });
});

// Found by two later reviews. The model's choices below are the ones that got through.
describe('choices that do not match the question', () => {
  const paidOff = { repaymentsMonthly: '0', loanBalances: '0' };

  it.each<[string, Partial<CalculateArguments>, Record<string, string>]>([
    [
      'Set my existing loan repayments to $0 for a payment holiday. Leave the balance unchanged.',
      { changes: [change('repaymentsMonthly', 'set', 0)] },
      { repaymentsMonthly: '0' },
    ],
    [
      'Reduce my existing loan balance to $0, keeping my current monthly repayments.',
      { changes: [change('loanBalances', 'set', 0)] },
      { loanBalances: '0' },
    ],
    [
      'What if loan payments fell to $0 and the loan balance stayed at $25,000?',
      { changes: [change('repaymentsMonthly', 'set', 0)] },
      { repaymentsMonthly: '0' },
    ],
    [
      'What if they pay off the car loan and keep their credit cards?',
      { pay_off_existing_loans: true },
      paidOff,
    ],
  ])('changes one part of a loan only: %s', (question, args, expected) => {
    expect(patchOf(test(question, args))).toEqual(expected);
  });

  it.each(['What if I paid off one of my two existing loans?'])(
    'asks when other debt remains: %s',
    (question) => {
      const both = [change('repaymentsMonthly', 'set', 0), change('loanBalances', 'set', 0)];
      expect(patchOf(test(question, { changes: both }))).toBe('part_of_loan');
    },
  );

  it.each<[string, Change, Record<string, string> | string]>([
    ['What if my loan term was 24 months?', change('termYears', 'set', 24), { termYears: '2' }],
    ['What if my loan term was 24 months?', change('termYears', 'set', 2), { termYears: '2' }],
    ['What if the new loan has a 240-month term?', change('termYears', 'set', 240), { termYears: '20' }],
    ['Cut the loan term by 24 months', change('termYears', 'decrease_by', 24), { termYears: '28' }],
    ['What if I reduced the loan term by 6 months?', change('termYears', 'decrease_by', 6), 'whole_years'],
    ['What if the term was 18 months?', change('termYears', 'set', 18), 'whole_years'],
  ])('never reads months as years: %s', (question, proposed, expected) => {
    expect(patchOf(test(question, { changes: [proposed] }))).toEqual(expected);
  });

  it.each<[string, Change]>([
    ['What if net monthly income is -$1,500?', change('netMonthly', 'set', 1500)],
    ['What if living expenses were -500?', change('livingMonthly', 'set', -500)],
    ['What if total credit card limits are negative $5,000?', change('cardLimits', 'set', 5000)],
  ])('refuses a negative amount: %s', (question, proposed) => {
    expect(patchOf(test(question, { changes: [proposed] }))).toBe('negative_amount');
  });

  it('explains that an amount is too large, instead of failing', () => {
    const result = test('What if net income was $99 trillion?', {
      changes: [change('netMonthly', 'set', 99e12)],
    });
    expect(result).toMatchObject({ ok: false, reason: 'not_allowed' });
  });

  it('never swaps two amounts', () => {
    const question = 'Set my monthly rental income to $5,000 and card limits to $1,000.';
    const right = [change('rentMonthly', 'set', 5000), change('cardLimits', 'set', 1000)];
    const swapped = [change('rentMonthly', 'set', 1000), change('cardLimits', 'set', 5000)];
    expect(patchOf(test(question, { changes: right }))).toEqual({ rentMonthly: '5000', cardLimits: '1000' });
    expect(patchOf(test(question, { changes: swapped }))).toBe('part_unmatched');
  });

  it('uses the same number twice when the question does', () => {
    expect(
      patchOf(
        test('Set my monthly rental income to $5,000 and my monthly living expenses to $5,000.', {
          changes: [change('rentMonthly', 'set', 5000), change('livingMonthly', 'set', 5000)],
        }),
      ),
    ).toEqual({ rentMonthly: '5000', livingMonthly: '5000' });
    expect(
      patchOf(
        test('If my rent went up by 10% and my gross income also went up by 10%, who wins?', {
          changes: [
            change('rentMonthly', 'increase_by_percent', 10),
            change('grossAnnual', 'increase_by_percent', 10),
          ],
        }),
      ),
    ).toEqual({ rentMonthly: '2640', grossAnnual: '176000' });
  });

  it('does not read "how much more" as an increase', () => {
    const question = 'How much more can the client borrow if card limits go to $5,000?';
    expect(patchOf(test(question, { changes: [change('cardLimits', 'set', 5000)] }))).toEqual({
      cardLimits: '5000',
    });
  });

  it('questions an increase to a lower amount', () => {
    const question = 'What happens if I increase my credit card limit to $5,000?';
    expect(patchOf(test(question, { changes: [change('cardLimits', 'set', 5000)] }))).toBe('to_or_by');
  });

  it('answers an event that the question gives figures for', () => {
    expect(
      patchOf(
        test('What if they got divorced and the card limit fell to $5,000?', {
          applicant_type: 'single',
          changes: [change('cardLimits', 'set', 5000)],
        }),
      ),
    ).toEqual({ applicantType: 'single', cardLimits: '5000' });
    expect(
      patchOf(
        test('What if they retire and net income falls to $4,000?', {
          changes: [change('netMonthly', 'set', 4000)],
        }),
      ),
    ).toEqual({ netMonthly: '4000' });
  });

  it('says which income it left alone when who applies changes', () => {
    const notesOf = (question: string, changes: Change[]) => {
      const result = test(question, { applicant_type: 'single', changes });
      return result.ok && result.notes.map((note) => note.type);
    };
    expect(notesOf('What if they applied alone?', [])).toEqual(['income_unchanged']);
    expect(
      notesOf('What if I applied alone and received $8,000 net a month?', [
        change('netMonthly', 'set', 8000),
      ]),
    ).toEqual(['gross_unchanged']);
    expect(
      notesOf('What if they apply without the wife, net pay $7,000, gross $90,000?', [
        change('netMonthly', 'set', 7000),
        change('grossAnnual', 'set', 90000),
      ]),
    ).toEqual([]);
  });

  it.each<[string, Change, Record<string, string>]>([
    [
      'Take-home pay up to fourteen thousand a month?',
      change('netMonthly', 'set', 14000),
      { netMonthly: '14000' },
    ],
    [
      'What if card limits were eleven thousand?',
      change('cardLimits', 'set', 11000),
      { cardLimits: '11000' },
    ],
    [
      'What if they earned a hundred and seventy thousand gross?',
      change('grossAnnual', 'set', 170000),
      { grossAnnual: '170000' },
    ],
    [
      'What if net income was five thousand five hundred a month?',
      change('netMonthly', 'set', 5500),
      { netMonthly: '5500' },
    ],
  ])('reads amounts in words: %s', (question, proposed, expected) => {
    expect(patchOf(test(question, { changes: [proposed] }))).toEqual(expected);
  });

  it('tests a change and a goal together', () => {
    expect(
      test('Could I borrow $950k if I paid off my car loan?', {
        pay_off_existing_loans: true,
        target_loan: 950_000,
      }),
    ).toMatchObject({ ok: true, target: new Decimal(950000), inputs: paidOff });
  });

  it('accepts the sale of the investment property as no rent', () => {
    expect(
      patchOf(
        test('What if they sell the investment property and net income goes to $14,000?', {
          changes: [
            change('rentMonthly', 'set', 0, 'sell the investment property'),
            change('netMonthly', 'set', 14000),
          ],
        }),
      ),
    ).toEqual({ rentMonthly: '0', netMonthly: '14000' });
  });
});

// Everyday wording that the old word lists refused.
describe('wording without a list of known phrases', () => {
  it.each<[string, Change, Record<string, string>]>([
    [
      'What if the tenants moved out?',
      change('rentMonthly', 'set', 0, 'the tenants moved out'),
      { rentMonthly: '0' },
    ],
    [
      'What if they got rid of the Visa?',
      change('cardLimits', 'set', 0, 'got rid of the Visa'),
      { cardLimits: '0' },
    ],
    [
      'What if they trimmed groceries to $4,000 a month?',
      change('livingMonthly', 'set', 4000, 'trimmed groceries to $4,000 a month'),
      { livingMonthly: '4000' },
    ],
  ])('%s', (question, proposed, expected) => {
    expect(patchOf(test(question, { changes: [proposed] }))).toEqual(expected);
  });

  it('reads "drop to zero"', () => {
    const changes = [change('dependants', 'set', 0, 'dependants drop to zero')];
    expect(patchOf(test('suppose dependants drop to zero', { changes }))).toEqual({ dependants: '0' });
  });

  it('never reads a change without an amount as zero', () => {
    const changes = [change('cardLimits', 'set', 0, 'lower their card limits')];
    expect(patchOf(test('What if they lower their card limits?', { changes }))).toBe('change_unclear');
  });
});

describe('rent', () => {
  const rent = (question: string, operation: Change['operation'], value: number) =>
    patchOf(test(question, { changes: [change('rentMonthly', operation, value)] }));

  it.each([
    'What if they stopped paying $2,000 a month in rent where they live?',
    'What if they paid $2,000 less rent?',
    'What if the rent they pay fell by $2,000?',
  ])('that the client pays is not income: %s', (question) => {
    expect(rent(question, 'decrease_by', 2000)).toBe('rent_paid');
  });

  it('that a tenant pays is income', () => {
    expect(rent('What if the tenant paid $200 more rent?', 'increase_by', 200)).toEqual({
      rentMonthly: '2600',
    });
  });
});

describe('follow-up questions', () => {
  const RENT_UP = { question: 'What if rent rose by $500?', answered: true };
  const WITH_RENT: ScenarioInputs = { ...CASE_2, rentMonthly: '2900' };
  const follow = (
    question: string,
    previous: { question: string; answered: boolean; earlier?: string },
    args: Partial<CalculateArguments>,
    start: ScenarioInputs = previous.answered ? WITH_RENT : CASE_2,
  ) => {
    const proposal = { question_type: 'test_change', follows_on: true, ...args } as CalculateArguments;
    const result = resolveChanges(proposal, { question, previous, start, screen: CASE_2 });
    return { ...result, start: CASE_2 };
  };

  it('adds a change to another detail to the one before', () => {
    const changes = [change('cardLimits', 'set', 5000, 'card limits fell to $5,000')];
    const result = follow('And if card limits fell to $5,000?', RENT_UP, { changes });
    expect(patchOf(result)).toEqual({ rentMonthly: '2900', cardLimits: '5000' });
    expect(result).toMatchObject({ keepsChange: true });
  });

  it.each<[string, string]>([
    ['And if it rose by $800 instead?', '3200'],
    ['What about $800?', '3200'],
    ['And if rent rose by another $800?', '3700'],
    ['And if rent rose by $800 on top?', '3700'],
  ])('replaces the earlier amount unless asked to add: %s', (question, rent) => {
    const changes = [change('rentMonthly', 'increase_by', 800, question)];
    const result = follow(question, RENT_UP, { changes });
    expect(patchOf(result)).toEqual({ rentMonthly: rent });
    const replaced = { type: 'replaced', fields: ['rentMonthly'] };
    expect(result.ok && result.notes).toEqual(rent === '3200' ? [replaced] : []);
  });

  it('drops the earlier change for "instead", and returns to the amount as it was typed', () => {
    const typed = { rentMonthly: { amount: '600', per: 'week' } } as const;
    const screen: ScenarioInputs = { ...CASE_2, rentMonthly: '2600', enteredAs: typed };
    const proposal = {
      question_type: 'test_change',
      changes: [change('cardLimits', 'set', 0, 'closed the cards')],
    } as CalculateArguments;
    const start = { ...screen, rentMonthly: '3100', enteredAs: {} };
    const question = 'What if they closed the cards instead?';
    expect(resolveChanges(proposal, { question, previous: RENT_UP, start, screen })).toMatchObject({
      inputs: { rentMonthly: '2600', cardLimits: '0', enteredAs: typed },
      keepsChange: false,
      notes: [{ type: 'replaced', fields: ['rentMonthly'] }],
    });
  });

  it('never applies an answered change twice', () => {
    const changes = [change('rentMonthly', 'increase_by', 500, 'rent rose by $500')];
    expect(patchOf(follow('And for Lender B?', RENT_UP, { changes }))).toEqual({ rentMonthly: '2900' });
    const chained = { question: 'And for Lender A?', answered: true, earlier: RENT_UP.question };
    expect(patchOf(follow('And for Lender B?', chained, { changes }))).toEqual({ rentMonthly: '2900' });
  });

  it('knows that a loan was already paid off', () => {
    const paid = { ...CASE_2, loanBalances: '0', repaymentsMonthly: '0' };
    const previous = { question: 'What if they paid off the car loan?', answered: true };
    const result = follow('And for Lender B?', previous, { pay_off_existing_loans: true }, paid);
    expect(patchOf(result)).toEqual({ loanBalances: '0', repaymentsMonthly: '0' });
  });

  it('asks when the model leaves out the new change', () => {
    expect(patchOf(follow('And without the credit cards?', RENT_UP, {}))).toBe('change_unclear');
    const explain = { question_type: 'explain_result' as const };
    expect(patchOf(follow('And without the credit cards?', RENT_UP, explain))).toBe('change_unclear');
  });

  it('allows a follow-up that changes nothing', () => {
    expect(follow('And for Lender B?', RENT_UP, {}, CASE_2)).toMatchObject({
      hasChanges: false,
      keepsChange: false,
    });
  });
});

describe('a reply to a question from the assistant', () => {
  const reply = (
    question: string,
    asked: string,
    changes: Change[],
    more: Partial<CalculateArguments> = {},
  ) => {
    const proposal = {
      question_type: 'test_change',
      follows_on: true,
      changes,
      ...more,
    } as CalculateArguments;
    const previous = { question: asked, answered: false };
    return { ...resolveChanges(proposal, { question, previous, start: CASE_2 }), start: CASE_2 };
  };
  const PAY = 'What if their pay rose by $1,000 and card limits dropped to $5,000?';
  const pay = change('netMonthly', 'increase_by', 1000, 'pay rose by $1,000');

  it('uses the amounts that were waiting', () => {
    const cards = change('cardLimits', 'set', 5000, 'card limits dropped to $5,000');
    expect(patchOf(reply('Take-home', PAY, [pay, cards]))).toEqual({
      netMonthly: '13800',
      cardLimits: '5000',
    });
  });

  it('never drops the rest of the first question quietly', () => {
    expect(reply('Take-home', PAY, [pay])).toMatchObject({ reason: 'part_unmatched', detail: '$5,000' });
    const own = change('netMonthly', 'increase_by', 900, 'take-home, by $900');
    expect(reply('take-home, by $900', PAY, [own])).toMatchObject({
      inputs: { netMonthly: '13700' },
      notes: [
        { type: 'part_unused', text: '$1,000' },
        { type: 'part_unused', text: '$5,000' },
      ],
    });
    const all = { pay_off_existing_loans: true };
    expect(patchOf(reply('Yes', 'What if they paid off one of the loans?', [], all))).toBe('part_of_loan');
    expect(patchOf(reply('All of them', 'What if they paid off some of the loans?', [], all))).toEqual({
      loanBalances: '0',
      repaymentsMonthly: '0',
    });
  });

  it('settles "to" or "by"', () => {
    const asked = 'Increase card limits to $5,000';
    const to = change('cardLimits', 'set', 5000, asked);
    const by = change('cardLimits', 'increase_by', 5000, asked);
    expect(patchOf(reply('Yes', asked, [to]))).toBe('to_or_by');
    expect(patchOf(reply('The new amount', asked, [to]))).toEqual({ cardLimits: '5000' });
    expect(patchOf(reply('The size of the change', asked, [by]))).toEqual({ cardLimits: '20000' });
    expect(patchOf(reply('The size of the change', asked, [to]))).toBe('to_or_by');
  });
});

describe('a target loan', () => {
  const question = 'What must they earn to borrow $1 million?';
  const backwards = { question_type: 'work_backwards' as const, solve_for: 'income' as const };

  it('comes from the question', () => {
    expect(test(question, { ...backwards, target_loan: 1_000_000 })).toMatchObject({
      hasChanges: false,
      target: new Decimal(1_000_000),
    });
  });

  it('is asked for when it is missing or invented', () => {
    expect(patchOf(test('What must they earn to borrow more?', backwards))).toBe('target_unclear');
    expect(patchOf(test(question, { ...backwards, target_loan: 900_000 }))).toBe('target_unclear');
  });

  it('is kept for a follow-up, unless that one names another loan', () => {
    const previous = { question: 'And for Lender B?', answered: true, earlier: question };
    const next = (text: string, target_loan: number) =>
      resolveChanges({ ...backwards, target_loan } as CalculateArguments, {
        question: text,
        previous,
        start: CASE_2,
      });
    expect(next('And for Lender C?', 1_000_000)).toMatchObject({ target: new Decimal(1_000_000) });
    expect(next('And $900,000?', 900_000)).toMatchObject({ target: new Decimal(900_000) });
    expect(next('And $900,000?', 1_000_000)).toMatchObject({ reason: 'target_unclear' });
  });

  it('can start from a change', () => {
    const result = test('If they closed their cards, what income gets them $1 million?', {
      ...backwards,
      target_loan: 1_000_000,
      changes: [change('cardLimits', 'set', 0, 'closed their cards')],
    });
    expect(result).toMatchObject({ ok: true, hasChanges: true, inputs: { cardLimits: '0' } });
  });
});

describe('one amount for net and gross income', () => {
  const both = (operation: Change['operation'], value: number, quote = '') => [
    change('netMonthly', operation, value, quote),
    change('grossAnnual', operation, value, quote),
  ];
  it.each([
    'What if net and gross income both rose 10%?',
    'What if both net and gross income rose by 10%?',
    'What if net income and gross income went up 10%?',
  ])('changes both for "%s"', (question) => {
    const changes = both('increase_by_percent', 10);
    expect(patchOf(test(question, { changes }))).toEqual({ netMonthly: '14080', grossAnnual: '176000' });
  });

  // The real model quotes the words for one of them like this.
  it.each([
    [
      'What if net and gross income both rose 10%?',
      'net ... income ... rose 10%',
      'gross income ... rose 10%',
    ],
    ['What if net and gross income both rose 10%?', 'net\u2026rose 10%', '\u2026gross income both rose 10%'],
  ])('accepts words that are quoted with a gap: %s', (question, net, gross) => {
    const changes = [
      change('netMonthly', 'increase_by_percent', 10, net),
      change('grossAnnual', 'increase_by_percent', 10, gross),
    ];
    expect(patchOf(test(question, { changes }))).toEqual({ netMonthly: '14080', grossAnnual: '176000' });
  });

  it('does not let a gap move an amount to another detail', () => {
    const question = 'Card limits dropped to $5,000 and rent was $600 a month. Expenses were $4,000.';
    const using = (quote: string, value: number) =>
      patchOf(test(question, { changes: [change('cardLimits', 'set', value, quote)] }));
    expect(using('Card limits ... $600', 600)).toBe('part_unmatched');
    expect(using('Card limits ... $4,000', 4000)).toBe('change_unclear'); // another sentence
    expect(using('$5,000 ... Card limits', 5000)).toBe('change_unclear'); // another order
    expect(using('...', 5000)).toBe('change_unclear');
  });

  it('asks for the period of an amount in dollars, because one is monthly and the other yearly', () => {
    const changes = both('increase_by', 1000);
    expect(patchOf(test('What if net and gross income both rose by $1,000?', { changes }))).toBe(
      'period_unclear',
    );
    const monthly = 'What if net and gross income both rose by $1,000 a month?';
    expect(patchOf(test(monthly, { changes }))).toEqual({ netMonthly: '13800', grossAnnual: '172000' });
  });

  it('accepts "both" as the answer to "net or gross?"', () => {
    const previous = { question: 'What if their pay rises by 10%?', answered: false };
    const answerBoth = (changes: Change[]) =>
      resolveChanges({ question_type: 'test_change', changes } as CalculateArguments, {
        question: 'Both',
        previous,
        start: CASE_2,
      });
    const changes = both('increase_by_percent', 10, 'pay rises by 10%');
    expect(answerBoth(changes)).toMatchObject({
      ok: true,
      inputs: { netMonthly: '14080', grossAnnual: '176000' },
    });
    // The model may still propose only one of them, which would leave the other out quietly.
    expect(answerBoth(changes.slice(0, 1))).toMatchObject({ ok: false, reason: 'income_type_unclear' });
  });
});

describe('parts of a question that must not become a wrong change', () => {
  // The real model proposed all of these.
  it.each([
    ['What if childcare costs stop?', 'childcare costs stop'],
    ['What if school fees end?', 'school fees end'],
    ['What if childcare expenses stop?', 'childcare expenses stop'],
  ])('does not clear every living expense when one cost ends: %s', (question, quote) => {
    const changes = [change('livingMonthly', 'set', 0, quote)];
    expect(test(question, { changes })).toMatchObject({ reason: 'part_unmatched', detail: quote });
  });

  it('still accepts no living expenses at all', () => {
    const changes = [change('livingMonthly', 'set', 0, 'no living expenses')];
    expect(patchOf(test('What if they had no living expenses?', { changes }))).toEqual({
      livingMonthly: '0',
    });
  });

  it('asks for the new income when part of the question is about retiring', () => {
    const changes = [change('rentMonthly', 'increase_by', 500, 'rent rises by $500 a month')];
    const question = 'What if they retire and rent rises by $500 a month?';
    expect(patchOf(test(question, { changes, left_out: 'they retire' }))).toBe('income_event');
  });

  it('leaves alone what the user says not to change', () => {
    const why = 'Do not change my card limit to $5,000. Why is Lender B lower?';
    expect(patchOf(test(why, { question_type: 'explain_result' }))).toEqual({});
    const cards = change('cardLimits', 'set', 5000, 'change my card limit to $5,000');
    expect(patchOf(test(why, { changes: [cards] }))).toBe('change_unclear');

    const rent = change('rentMonthly', 'increase_by', 500, 'rent rose by $500');
    const both = 'Don\u2019t reduce cards to $5,000, but what if rent rose by $500?';
    expect(patchOf(test(both, { changes: [rent] }))).toEqual({ rentMonthly: '2900' });
    expect(
      patchOf(
        test('Why not cut cards to $5,000?', {
          changes: [change('cardLimits', 'set', 5000, 'cut cards to $5,000')],
        }),
      ),
    ).toEqual({ cardLimits: '5000' });
  });
});
