import type { AskResponse, CalculationResponse } from '@api/contracts';
import { describe, expect, it } from 'vitest';
import { previousQuestion, sameResults, starterQuestions } from './ask';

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
    highestMaximum: '935000.00',
    ...other,
  }) as unknown as CalculationResponse;

describe('starterQuestions', () => {
  it('leaves out questions that do not apply to the client', () => {
    expect(starterQuestions(calculation())).toHaveLength(5);
    const simple = calculation({ repaymentsMonthly: '0', loanBalances: '0', cardLimits: '5000' });
    expect(starterQuestions(simple)).toEqual([
      'Why do the lenders offer different amounts?',
      'Which input is holding this client back most?',
      'What must they earn to borrow $1,000,000?',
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

describe('previousQuestion', () => {
  const screen = calculation();
  const changed = calculation({ cardLimits: '5000' });
  const entry = (question: string, answer: object | null, basis = screen) => ({
    question,
    basis,
    answer: answer as AskResponse | null,
  });
  const whatIf = { kind: 'what_if', continuesFrom: changed.inputs, variant: changed };

  it('continues from the last answer', () => {
    expect(previousQuestion([entry('Cards at $5,000?', whatIf)], screen)).toEqual({
      question: 'Cards at $5,000?',
      answered: true,
      inputs: changed.inputs,
    });
  });

  it('knows when the last question still needs a detail', () => {
    const clarify = { kind: 'clarify', continuesFrom: screen.inputs, variant: null };
    expect(previousQuestion([entry('They earn $500 more?', clarify)], screen)).toMatchObject({
      answered: false,
    });
  });

  it('skips failed and declined questions', () => {
    const entries = [
      entry('Cards at $5,000?', whatIf),
      entry('Should they buy?', { kind: 'decline', continuesFrom: changed.inputs, variant: null }),
      entry('Lost connection', null),
    ];
    expect(previousQuestion(entries, screen)).toMatchObject({ question: 'Cards at $5,000?' });
  });

  it('forgets results that are no longer on screen, unless the answer put new ones there', () => {
    const entries = [entry('Cards at $5,000?', whatIf)];
    expect(previousQuestion(entries, changed)).not.toBeNull();
    expect(previousQuestion(entries, calculation({ rentMonthly: '0' }))).toBeNull();
    expect(previousQuestion([], screen)).toBeNull();
  });
});
