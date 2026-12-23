import { describe, expect, it } from 'vitest';
import { CASE_2 } from '../../test/fixtures.ts';
import { fieldErrors, scenarioInputsSchema } from './inputs.schema.ts';

function errorsFor(changes: Record<string, unknown>): Record<string, string> {
  const result = scenarioInputsSchema.safeParse({ ...CASE_2, ...changes });
  if (result.success) return {};
  return Object.fromEntries(fieldErrors(result.error).map((error) => [error.path, error.message]));
}

describe('scenario inputs', () => {
  it('accepts the brief example unchanged', () => {
    expect(scenarioInputsSchema.parse(CASE_2)).toEqual(CASE_2);
  });

  it('defaults the loan term to 30 years', () => {
    expect(scenarioInputsSchema.parse({ ...CASE_2, termYears: undefined }).termYears).toBe(30);
  });

  it('accepts explicit zeros and normalises equivalent amounts', () => {
    const parsed = scenarioInputsSchema.parse({
      ...CASE_2,
      rentMonthly: '0',
      netMonthly: '012800.50',
      cardLimits: '15000.00',
    });
    expect(parsed).toMatchObject({ rentMonthly: '0', netMonthly: '12800.5', cardLimits: '15000' });
  });

  it('accepts the largest amount', () => {
    expect(errorsFor({ netMonthly: '999999999.99' })).toEqual({});
  });

  it.each([
    ['a negative amount', '-1', 'Net monthly income cannot be negative'],
    ['a blank', '', 'Enter net monthly income, or 0 if there is none'],
    ['spaces', '  ', 'Enter net monthly income, or 0 if there is none'],
    ['null', null, 'Enter net monthly income, or 0 if there is none'],
    ['a missing value', undefined, 'Enter net monthly income, or 0 if there is none'],
    ['three decimals', '1.005', 'Net monthly income can have at most 2 decimal places'],
    ['too large a value', '1000000000', 'Net monthly income must be $999,999,999.99 or less'],
    ['an exponent', '1e5', 'Net monthly income must be a dollar amount, such as 4500 or 4500.50'],
    ['text', 'abc', 'Net monthly income must be a dollar amount, such as 4500 or 4500.50'],
    ['Infinity', 'Infinity', 'Net monthly income must be a dollar amount, such as 4500 or 4500.50'],
    ['a boolean', true, 'Net monthly income must be a dollar amount, such as 4500 or 4500.50'],
    ['a JSON number', 12800, 'Net monthly income must be sent as text, such as "4500.50"'],
  ])('rejects %s', (_label, value, message) => {
    expect(errorsFor({ netMonthly: value })).toEqual({ netMonthly: message });
  });

  it.each([
    ['dependants', 1.5, 'Number of dependants must be a whole number'],
    ['dependants', -1, 'Number of dependants cannot be negative'],
    ['dependants', 101, 'Number of dependants must be 100 or less'],
    ['dependants', '2', 'Number of dependants must be a whole number'],
    ['dependants', null, 'Number of dependants must be a whole number'],
    ['termYears', 0, 'Loan term must be at least 1 year'],
    ['termYears', 101, 'Loan term must be 100 years or less'],
    ['termYears', 2.5, 'Loan term must be a whole number of years'],
    ['applicantType', 'family', 'Choose single or couple'],
  ])('rejects %s of %s', (field, value, message) => {
    expect(errorsFor({ [field]: value })).toEqual({ [field]: message });
  });

  it('reports every invalid field at once', () => {
    expect(Object.keys(errorsFor({ netMonthly: '-1', cardLimits: '', dependants: 0.5 })).sort()).toEqual([
      'cardLimits',
      'dependants',
      'netMonthly',
    ]);
  });

  it('rejects unknown fields, including results sent by a client', () => {
    expect(errorsFor({ maximum: '9999999' })).toEqual({ maximum: 'Unknown field' });
  });
});

describe('amounts typed in another pay period', () => {
  const parse = (enteredAs: unknown, changes = {}) =>
    scenarioInputsSchema.parse({ ...CASE_2, ...changes, enteredAs });

  it.each([
    ['1000', 'week', '4333.33', '52000'],
    ['1000', 'fortnight', '2166.67', '26000'],
    ['1000', 'month', '1000', '12000'],
    ['1000', 'year', '83.33', '1000'],
    ['0', 'week', '0', '0'],
  ])('counts $%s a %s as $%s a month or $%s a year', (amount, per, monthly, annual) => {
    const parsed = parse({ livingMonthly: { amount, per }, grossAnnual: { amount, per } });
    expect(parsed).toMatchObject({ livingMonthly: monthly, grossAnnual: annual });
  });

  it('works out the amount itself and never trusts one sent beside it', () => {
    const entered = { livingMonthly: { amount: '1000', per: 'week' } };
    expect(parse(entered, { livingMonthly: '1' }).livingMonthly).toBe('4333.33');
  });

  it('keeps what was typed, except where it is already the period we count in', () => {
    const typed = {
      netMonthly: { amount: '0900.50', per: 'week' },
      rentMonthly: { amount: '5', per: 'month' },
    };
    expect(parse(typed).enteredAs).toEqual({ netMonthly: { amount: '900.5', per: 'week' } });
    expect(parse({ rentMonthly: { amount: '5', per: 'month' } })).toEqual({ ...CASE_2, rentMonthly: '5' });
  });

  it.each([
    ['a negative amount', { amount: '-1', per: 'week' }, 'Net monthly income cannot be negative'],
    ['a blank', { amount: '', per: 'week' }, 'Enter net monthly income, or 0 if there is none'],
    [
      'three decimals',
      { amount: '1.005', per: 'week' },
      'Net monthly income can have at most 2 decimal places',
    ],
    [
      'an amount too large once converted',
      { amount: '999999999', per: 'week' },
      'Net monthly income must be $999,999,999.99 or less',
    ],
  ])('reports %s on its own field', (_label, netMonthly, message) => {
    expect(errorsFor({ enteredAs: { netMonthly } })).toEqual({ netMonthly: message });
  });

  it.each([
    [{ netMonthly: { amount: '1', per: 'day' } }, 'enteredAs.netMonthly.per'],
    [{ netMonthly: { amount: 1, per: 'week' } }, 'enteredAs.netMonthly.amount'],
    [{ cardLimits: { amount: '1', per: 'week' } }, 'enteredAs.cardLimits'],
    ['weekly', 'enteredAs'],
    [[], 'enteredAs'],
    [null, 'enteredAs'],
  ])('rejects %j', (enteredAs, path) => {
    expect(Object.keys(errorsFor({ enteredAs }))).toEqual([path]);
  });
});
