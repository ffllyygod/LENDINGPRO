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
