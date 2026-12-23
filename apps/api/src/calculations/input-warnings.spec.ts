import { describe, expect, it } from 'vitest';
import { CASE_1, CASE_2, CASE_3 } from '../../test/fixtures.ts';
import { inputWarnings } from './input-warnings.ts';

describe('inputWarnings', () => {
  it('has nothing to say about the reference cases', () => {
    expect([CASE_1, CASE_2, CASE_3].flatMap(inputWarnings)).toEqual([]);
  });

  it('points out take-home pay above gross income', () => {
    expect(inputWarnings({ ...CASE_1, netMonthly: '50000', grossAnnual: '1000' })).toEqual([
      'Take-home pay adds up to $600,000 a year, which is more than the gross income of $1,000. Check both amounts.',
    ]);
  });

  it('accepts equal amounts, because some income is not taxed', () => {
    expect(inputWarnings({ ...CASE_1, netMonthly: '2500', grossAnnual: '30000' })).toEqual([]);
  });
});
