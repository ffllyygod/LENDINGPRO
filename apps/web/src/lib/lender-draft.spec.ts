import { describe, expect, it } from 'vitest';
import { afterConflict, toLenderDraft, toLenderRequest } from './lender-draft';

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

  it('never turns a decimal comma into an amount 100 times larger', () => {
    const draft = { ...toLenderDraft(RULE), minPerDependant: '900,50' };
    expect(toLenderRequest(draft, 'v1')).toMatchObject({ minPerDependant: '900,50' });
  });

  it('never drops a comma from a percentage or a multiple, because it could be a decimal point', () => {
    const draft = { ...toLenderDraft(RULE), interestRate: '6,1', maxDtiMultiple: '6,5' };
    expect(toLenderRequest(draft, 'v1')).toMatchObject({ interestRate: '6,1', maxDtiMultiple: '6,5' });
  });
});

describe('when someone else changed the rules first', () => {
  const editing = { original: RULE, draft: { ...toLenderDraft(RULE), buffer: '2.5' } };

  it('shows their version of the same lender', () => {
    const theirs = { ...RULE, interestRateBp: 777 };
    const next = afterConflict(editing, [theirs]);
    expect(next.editing).toEqual({ original: theirs, draft: toLenderDraft(theirs) });
    expect(next.message).toContain('Someone else changed Lender B');
  });

  it('closes the form when the lender is gone', () => {
    expect(afterConflict(editing, [])).toEqual({ editing: null, message: 'Someone else removed Lender B.' });
  });

  it('keeps what was typed when only another lender changed', () => {
    expect(afterConflict(editing, [RULE, { ...RULE, key: 'C' }])).toEqual({ editing, message: null });
    const adding = { original: null, draft: editing.draft };
    expect(afterConflict(adding, [])).toEqual({ editing: adding, message: null });
  });
});
