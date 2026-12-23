import { describe, expect, it } from 'vitest';
import { ALL_RULES, RULES } from '../../test/fixtures.ts';
import type { LenderNumber } from '../contracts.ts';
import { type FillFormArguments, draftLender } from './lender-draft.ts';

type Rule = FillFormArguments['rules'][number];
const rule = (field: LenderNumber, value: number, quote: string): Rule => ({ field, value, quote });
const draft = (text: string, args: Partial<FillFormArguments>, rules = ALL_RULES) => {
  const result = draftLender({ action: 'add', rules: [], ...args }, text, rules);
  if (typeof result === 'string') throw new Error(result);
  return result;
};

describe('a new lender', () => {
  it('fills in what the text says and leaves the rest blank', () => {
    const text = 'Add Harbour Bank at 5.79% with a 3% buffer. A couple needs at least $3,900 a month.';
    const { values, found, notes, basedOn } = draft(text, {
      name: 'Harbour Bank',
      rules: [
        rule('interestRate', 5.79, '5.79%'),
        rule('buffer', 3, 'a 3% buffer'),
        rule('minExpenseCouple', 3900, 'at least $3,900 a month'),
      ],
    });
    expect(values).toEqual({
      name: 'Harbour Bank',
      interestRate: '5.79',
      buffer: '3',
      rentShare: '',
      cardCommitment: '',
      minExpenseSingle: '',
      minExpenseCouple: '3900',
      minPerDependant: '',
      maxDtiMultiple: '',
    });
    expect(found).toEqual({
      interestRate: '5.79%',
      buffer: 'a 3% buffer',
      minExpenseCouple: 'at least $3,900 a month',
    });
    expect([notes, basedOn]).toEqual([[], null]);
  });

  it('copies the lender it is the same as', () => {
    const { values, found, basedOn } = draft('Same as Lender A but call it Coral and the rate is 5.49%', {
      existing_lender: 'Lender A',
      name: 'Coral',
      rules: [rule('interestRate', 5.49, 'the rate is 5.49%')],
    });
    expect(values).toMatchObject({ name: 'Coral', interestRate: '5.49', buffer: '3', maxDtiMultiple: '6' });
    expect(Object.keys(found)).toEqual(['interestRate']);
    expect(basedOn).toEqual({ key: 'A', name: 'Lender A' });
  });

  it('does not copy the name when the new one is missing', () => {
    const args = { existing_lender: 'Lender A', rules: [rule('interestRate', 5.49, '5.49%')] };
    expect(draft('Same as Lender A but 5.49%', args).values.name).toBe('');
  });

  it('does not read a number in a name as a rule', () => {
    const args = { name: 'Bank 24', rules: [rule('buffer', 24, 'Bank 24'), rule('interestRate', 6, '6%')] };
    const { values, notes } = draft('Add Bank 24 at 6%', args);
    expect(values).toMatchObject({ name: 'Bank 24', interestRate: '6', buffer: '' });
    expect(notes).toEqual(['Safety buffer: no clear value found, so please check it.']);
  });

  it('accepts no buffer as zero', () => {
    const args = { name: 'Reef', rules: [rule('buffer', 0, 'no buffer')] };
    expect(draft('Reef has no buffer', args).values.buffer).toBe('0');
  });
});

describe('values the text does not support', () => {
  it.each<[string, string, Rule]>([
    ['an invented number', 'Add Reef at 6%', rule('buffer', 3, '6%')],
    ['words that are not in the text', 'Add Reef at 6%', rule('interestRate', 6, 'rate of 6%')],
    ['a percentage used as a multiple', 'Add Reef, 6%', rule('maxDtiMultiple', 6, '6%')],
    ['dollars used as a percentage', 'Add Reef, $3 fee', rule('cardCommitment', 3, '$3')],
    ['a zero nobody mentioned', 'Add Reef at 6%', rule('buffer', 0, 'Reef')],
  ])('leaves the field blank for %s', (_name, text, proposed) => {
    const { values, found, notes } = draft(text, { name: 'Reef', rules: [proposed] });
    expect(values[proposed.field]).toBe('');
    expect(found).toEqual({});
    expect(notes[0]).toMatch(/no clear value found/);
  });

  it('notes a rule described without a number, and keeps the others', () => {
    const { values, notes } = draft('Add Reef at 6% with a low buffer', {
      name: 'Reef',
      rules: [rule('interestRate', 6, '6%'), { field: 'buffer', value: null, quote: 'a low buffer' }],
    });
    expect(values).toMatchObject({ interestRate: '6', buffer: '' });
    expect(notes).toEqual(['Safety buffer: no clear value found, so please check it.']);
  });

  it('never takes a name that is not in the text', () => {
    const args = { name: 'Best Bank', rules: [rule('interestRate', 6, '6%')] };
    expect(draft('a new lender at 6%', args).values.name).toBe('');
  });

  it('points out numbers it did not use', () => {
    const args = { name: 'Reef', rules: [rule('interestRate', 6, 'at 6%')] };
    expect(draft('Add Reef at 6% with a $395 fee', args).notes).toEqual(['Not used from your text: $395.']);
  });

  it.each([
    ['couples need $46,800 a year', 46800],
    ['couples need $900 a week', 900],
  ])('asks for a month when the text says otherwise: %s', (text, value) => {
    const { values, notes } = draft(`Reef: ${text}`, {
      name: 'Reef',
      rules: [rule('minExpenseCouple', value, text)],
    });
    expect(values.minExpenseCouple).toBe('');
    expect(notes).toEqual(['Minimum for a couple: enter the amount for one month.']);
  });

  it('does not choose between two values', () => {
    const args = { name: 'Reef', rules: [rule('buffer', 2, '2%'), rule('buffer', 3, '3%')] };
    const { values, notes } = draft('Reef: buffer of 2% or 3%', args);
    expect(values.buffer).toBe('');
    expect(notes[0]).toMatch(/more than one value/);
  });
});

describe('an existing lender', () => {
  const change = (text: string, rules: Rule[], name?: string) =>
    draft(text, { action: 'change', existing_lender: 'Lender B', rules, ...(name && { name }) });

  it('changes only the rules in the text', () => {
    const { values, found } = change('Update Lender B to 6.1%', [rule('interestRate', 6.1, 'to 6.1%')]);
    expect(values).toMatchObject({ name: 'Lender B', interestRate: '6.1', buffer: '3', maxDtiMultiple: '7' });
    expect(found).toEqual({ interestRate: 'to 6.1%' });
  });

  it('keeps the current value when the text gives only a difference', () => {
    const { values, notes } = change('Drop Lender B by 0.25%', [rule('interestRate', 0.25, 'by 0.25%')]);
    expect(values.interestRate).toBe('5.89');
    expect(notes).toEqual(['Interest rate: enter the new value, not the difference.']);
  });

  // Real models have sent all three of these for the same words.
  it.each([0.5, -0.5, null])('treats "drop by 0.5%%" sent as %s as a difference', (value) => {
    const { values, notes } = change('Change Lender B: rate 5.7%, and drop the buffer by 0.5%', [
      rule('interestRate', 5.7, 'rate 5.7%'),
      { field: 'buffer', value, quote: 'drop the buffer by 0.5%' },
    ]);
    expect(values).toMatchObject({ interestRate: '5.7', buffer: '3' });
    expect(notes[0]).toBe('Safety buffer: enter the new value, not the difference.');
  });

  it('can rename a lender', () => {
    expect(change('Rename Lender B to Boronia', [], 'Boronia').values).toMatchObject({
      name: 'Boronia',
      interestRate: '5.89',
    });
  });

  it.each([
    ['is not named', { action: 'change', existing_lender: 'Lender B', rules: [] }, 'Set the rate to 6%'],
    ['is left out', { action: 'change', rules: [] }, 'Update Lender B to 6%'],
  ] as [string, FillFormArguments, string][])('asks which lender when it %s', (_name, args, text) => {
    expect(draftLender(args, text, ALL_RULES)).toBe('lender_unclear');
  });

  it('says when nothing was found', () => {
    expect(draftLender({ action: 'add', rules: [] }, 'a really good bank', [RULES.A])).toBe('nothing_found');
  });
});
