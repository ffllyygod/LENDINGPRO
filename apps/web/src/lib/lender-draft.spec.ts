import { describe, expect, it } from 'vitest';
import type { LenderChange, LenderDraft as DescribedLender } from '@api/contracts';
import {
  afterConflict,
  changeTitle,
  changedRules,
  fromDescription,
  sourceOf,
  toLenderDraft,
  toLenderRequest,
} from './lender-draft';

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

describe('a form filled in from a description', () => {
  const described = (changes: Partial<DescribedLender> = {}): DescribedLender => ({
    action: 'add',
    basedOn: null,
    values: { ...toLenderDraft(RULE), name: 'Reef', minExpenseCouple: '3900', rentShare: '' },
    found: { minExpenseCouple: 'couples need $3,900' },
    notes: [],
    rules: { rules: [RULE], rulesVersion: 'v1', canEdit: true },
    trace: { tool: 't', provider: 'p', model: 'm', promptVersion: 'v', attempts: 1, durationMs: 1 },
    ...changes,
  });

  it('opens as a new lender, with amounts grouped and nothing hidden', () => {
    const editing = fromDescription(described());
    expect(editing.original).toBeNull();
    expect(editing.draft).toMatchObject({ name: 'Reef', minExpenseCouple: '3,900' });
    expect(sourceOf(editing, 'minExpenseCouple')).toBe('From your words: \u201ccouples need $3,900\u201d');
    expect(sourceOf(editing, 'rentShare')).toBe('Not in your text. Please fill this in');
  });

  it('opens as an edit and shows the value it replaces', () => {
    const editing = fromDescription(described({ action: 'change', basedOn: { key: 'B', name: 'Lender B' } }));
    expect(editing.original).toEqual(RULE);
    expect(sourceOf(editing, 'minExpenseCouple')).toContain('It was $4,000');
    expect(sourceOf(editing, 'buffer')).toBeNull();
  });

  it('says what was copied, until someone changes it', () => {
    const editing = fromDescription(described({ basedOn: { key: 'B', name: 'Lender B' } }));
    expect(sourceOf(editing, 'buffer')).toBe('Copied from Lender B');
    const edited = { ...editing, draft: { ...editing.draft, buffer: '2' } };
    expect(sourceOf(edited, 'buffer')).toBeNull();
  });
});

describe('the history of a lender', () => {
  const change = (action: string, before: object | null, after: object | null) =>
    ({ id: 1, at: '', canUndo: true, action, before, after }) as unknown as LenderChange;
  const rule = RULE;

  it('names each change', () => {
    expect(changeTitle(change('add', null, rule))).toBe('Lender B added');
    expect(changeTitle(change('remove', rule, null))).toBe('Lender B removed');
    expect(changeTitle(change('edit', rule, { ...rule, bufferBp: 200 }))).toBe('Lender B changed');
    expect(changeTitle(change('undo', null, rule))).toBe('Undo: Lender B put back');
  });

  it('lists only the rules that differ', () => {
    const after = { ...rule, name: 'Bank B', interestRateBp: 500, minExpenseCouple: '4100' };
    expect(changedRules(change('edit', rule, after))).toEqual([
      { label: 'Name', from: 'Lender B', to: 'Bank B' },
      { label: 'Interest rate', from: '5.89%', to: '5%' },
      { label: 'Minimum for a couple', from: '$4,000', to: '$4,100' },
    ]);
    expect(changedRules(change('add', null, rule))).toEqual([]);
  });
});
