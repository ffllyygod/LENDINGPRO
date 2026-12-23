import { describe, expect, it } from 'vitest';
import {
  type Draft,
  EMPTY_DRAFT,
  FIELD_LABELS,
  SAMPLES,
  groupThousands,
  quickErrors,
  sameDraft,
  toDraft,
  toRequest,
} from './draft';
import { formatCents, formatList, formatMoney, formatPercent } from './format';

const couple = SAMPLES[0]!.draft;

describe('draft', () => {
  it('sends money as text and counts as numbers', () => {
    expect(toRequest({ ...couple, netMonthly: ' $12,800.50 ' })).toMatchObject({
      netMonthly: '12800.50',
      dependants: 2,
      termYears: 30,
      applicantType: 'couple',
    });
  });

  it('sends a fraction unchanged, so the API can reject it', () => {
    expect(toRequest({ ...couple, dependants: '1.5' }).dependants).toBe(1.5);
  });

  it.each([
    ['1234567.5', '1,234,567.5'],
    ['1,00,000', '100,000'],
    ['0', '0'],
    ['12a', '12a'],
    ['4500,50', '4500,50'],
    ['12,80', '1,280'],
    ['-5', '-5'],
    ['', ''],
  ])('groups %j as %j', (typed, shown) => {
    expect(groupThousands(typed)).toBe(shown);
  });

  it('ignores formatting when comparing drafts', () => {
    expect(sameDraft(couple, { ...couple, netMonthly: '12800' })).toBe(true);
    expect(sameDraft(couple, { ...couple, netMonthly: '12801' })).toBe(false);
  });

  describe('another pay period', () => {
    const weekly: Draft = {
      ...couple,
      livingMonthly: '1,000',
      per: { ...couple.per, livingMonthly: 'week' },
    };

    it('is sent as typed, and never converted here', () => {
      const request = toRequest(weekly);
      expect(request).toMatchObject({ enteredAs: { livingMonthly: { amount: '1000', per: 'week' } } });
      expect(request).not.toHaveProperty('livingMonthly');
      expect(toRequest(couple)).not.toHaveProperty('enteredAs');
    });

    it('counts as a change, even when the number stays the same', () => {
      expect(sameDraft(weekly, { ...weekly, per: couple.per })).toBe(false);
    });

    it('comes back from the API as it was typed', () => {
      const inputs = {
        applicantType: 'couple' as const,
        dependants: 2,
        netMonthly: '12800',
        grossAnnual: '160000',
        rentMonthly: '2400',
        livingMonthly: '4333.33',
        repaymentsMonthly: '650',
        loanBalances: '25000',
        cardLimits: '15000',
        termYears: 30,
        enteredAs: { livingMonthly: { amount: '1000', per: 'week' as const } },
      };
      expect(toDraft(inputs)).toEqual(weekly);
    });
  });

  it('points at every empty field except the default term', () => {
    expect(quickErrors(EMPTY_DRAFT).map((error) => error.path)).toEqual(
      Object.keys(FIELD_LABELS).filter((name) => name !== 'termYears'),
    );
  });

  it('questions a decimal comma instead of reading it as thousands', () => {
    expect(quickErrors({ ...couple, livingMonthly: '4500,50' }).map((error) => error.path)).toEqual([
      'livingMonthly',
    ]);
  });

  it('accepts every sample', () => {
    for (const { draft } of SAMPLES) expect(quickErrors(draft)).toEqual([]);
  });

  it.each([
    ['-1', 'Net income cannot be negative'],
    ['1e5', 'Enter an amount, such as 4500 or 4500.50'],
  ])('rejects %s', (netMonthly, message) => {
    expect(quickErrors({ ...couple, netMonthly })).toEqual([{ path: 'netMonthly', message }]);
  });
});

describe('formatting', () => {
  it('shows cents only when they matter', () => {
    expect([
      formatMoney('935000.00'),
      formatMoney('926297.26'),
      formatMoney('-150.00'),
      formatCents('0.00'),
    ]).toEqual(['$935,000', '$926,297.26', '\u2212$150', '$0.00']);
  });

  it('shows basis points as a percentage', () => {
    expect([589, 8000, 380, 300, 0].map(formatPercent)).toEqual(['5.89%', '80%', '3.8%', '3%', '0%']);
  });

  it('joins names', () => {
    expect(formatList(['Lender A', 'Lender C'])).toBe('Lender A and Lender C');
  });
});
