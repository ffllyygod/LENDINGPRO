import type { CalculationResponse } from '@api/contracts';
import { describe, expect, it } from 'vitest';
import { sameResults, starterQuestions } from './ask';

const calculation = (inputs: object = {}, other: object = {}) =>
  ({
    inputs: {
      applicantType: 'couple',
      dependants: 2,
      netMonthly: '12800',
      grossAnnual: '160000',
      rentMonthly: '2400',
      livingMonthly: '4500',
      repaymentsMonthly: '650',
      loanBalances: '25000',
      cardLimits: '15000',
      termYears: 30,
      ...inputs,
    },
    rulesVersion: 'r1',
    leaderKeys: ['A', 'C'],
    results: [],
    ...other,
  }) as unknown as CalculationResponse;

describe('starterQuestions', () => {
  it('leaves out questions that do not apply to the client', () => {
    expect(starterQuestions(calculation())).toHaveLength(4);
    const simple = calculation({ repaymentsMonthly: '0', loanBalances: '0', cardLimits: '5000' });
    expect(starterQuestions(simple)).toEqual([
      'Why do the lenders offer different amounts?',
      'Which input is holding this client back most?',
    ]);
  });
});

describe('sameResults', () => {
  it('compares what was calculated, not the object', () => {
    expect(sameResults(calculation(), calculation())).toBe(true);
    expect(sameResults(calculation(), calculation({ cardLimits: '5000' }))).toBe(false);
    expect(sameResults(calculation(), calculation({}, { rulesVersion: 'r2' }))).toBe(false);
  });
});
