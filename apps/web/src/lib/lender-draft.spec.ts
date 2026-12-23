import { describe, expect, it } from 'vitest';
import { toLenderDraft, toLenderRequest } from './lender-draft';

const RULE = {
  key: 'B',
  name: 'Lender B',
  interestRateBp: 589,
  bufferBp: 300,
  rentShareBp: 7500,
  cardCommitmentBp: 380,
  minExpenseSingle: '2700',
  minExpenseCouple: '4000',
  minPerDependant: '1000',
  maxDtiMultiple: '7',
};

describe('lender form', () => {
  it('shows basis points as percentages', () => {
    expect(toLenderDraft(RULE)).toMatchObject({
      interestRate: '5.89',
      buffer: '3',
      rentShare: '75',
      cardCommitment: '3.8',
      minExpenseCouple: '4,000',
    });
  });

  it('sends plain numbers, however they were typed', () => {
    const draft = {
      ...toLenderDraft(RULE),
      interestRate: ' 5.89 % ',
      minExpenseCouple: '$4,000',
      maxDtiMultiple: '7×',
    };
    expect(toLenderRequest(draft, 'v1')).toEqual({
      rulesVersion: 'v1',
      name: 'Lender B',
      interestRate: '5.89',
      buffer: '3',
      rentShare: '75',
      cardCommitment: '3.8',
      minExpenseSingle: '2700',
      minExpenseCouple: '4000',
      minPerDependant: '1000',
      maxDtiMultiple: '7',
    });
  });
});
