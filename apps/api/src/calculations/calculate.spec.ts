import { describe, expect, it } from 'vitest';
import { ALL_RULES, CASE_1, CASE_2, CASE_3, RULES, referenceRows } from '../../test/fixtures.ts';
import type { LenderRule, ScenarioInputs } from '../contracts.ts';
import { calculateLender, compareLenders } from './calculate.ts';

const run = (rule: LenderRule, base: ScenarioInputs, changes: Partial<ScenarioInputs> = {}) =>
  calculateLender({ ...base, ...changes }, rule);
const money = (value: string) => Number(value).toFixed(2);

describe('reference cases from the brief', () => {
  const rows = referenceRows();

  it('covers three cases for three lenders', () => {
    expect(rows).toHaveLength(9);
  });

  it.each(rows)('case $caseId, lender $lender', ({ lender, inputs, expected }) => {
    expect(calculateLender(inputs, RULES[lender])).toMatchObject({
      maximum: money(expected.maximum),
      limit: expected.limit,
      monthlyRepayment: money(expected.monthlyRepayment),
      expensesUsed: money(expected.expensesUsed),
      surplus: money(expected.surplus),
      servicingLimit: money(expected.servicingLimit),
      dtiLimit: money(expected.dtiLimit),
    });
  });
});

describe('breakdown evidence', () => {
  it('reports every figure behind case 2, lender B', () => {
    expect(run(RULES.B, CASE_2)).toEqual({
      lenderKey: 'B',
      lenderName: 'Lender B',
      maximum: '926000.00',
      monthlyRepayment: '5486.52',
      limit: 'servicing',
      limitsTied: false,
      zeroReasons: [],
      interestRateBp: 589,
      assessmentRateBp: 889,
      rentShareBp: 7500,
      cardCommitmentBp: 380,
      minimumExpenses: '6000.00',
      declaredExpenses: '4500.00',
      expensesUsed: '6000.00',
      expensesSource: 'minimum',
      netIncome: '12800.00',
      countedRent: '1800.00',
      existingRepayments: '650.00',
      cardCommitment: '570.00',
      surplus: '7380.00',
      servicingLimit: '926297.26',
      maxDtiMultiple: '7',
      dtiLimitRaw: '1095000.00',
      dtiLimit: '1095000.00',
    });
  });

  it('keeps fractions of a cent until the end', () => {
    // 0.01 x 85% + 0.99 net = 0.9985. Rounding the rent first would give 1.00 exactly.
    const rule = { ...RULES.C, minExpenseSingle: '0', interestRateBp: 0, bufferBp: 0 };
    const inputs = {
      netMonthly: '0.99',
      rentMonthly: '0.01',
      livingMonthly: '0',
      cardLimits: '0',
      termYears: 100,
    };
    expect(run(rule, CASE_1, inputs)).toMatchObject({
      countedRent: '0.01',
      surplus: '1.00',
      servicingLimit: '1198.20',
    });
  });

  it('never shows a limit above the thousand it was rounded down from', () => {
    // The exact servicing limit is just under $103,000.
    const result = run(RULES.A, CASE_1, { netMonthly: '3635.44', grossAnnual: '52000' });
    expect(result).toMatchObject({ servicingLimit: '102999.99', maximum: '102000.00' });
  });

  it('rounds half a cent up', () => {
    const rule = { ...RULES.A, rentShareBp: 5000 };
    expect(run(rule, CASE_1, { rentMonthly: '0.05' }).countedRent).toBe('0.03');
  });
});

describe('living expenses', () => {
  it('uses the lender minimum when it is above the declared amount', () => {
    expect(run(RULES.B, CASE_2)).toMatchObject({
      minimumExpenses: '6000.00',
      declaredExpenses: '4500.00',
      expensesUsed: '6000.00',
      expensesSource: 'minimum',
    });
  });

  it('uses the declared amount when it is higher', () => {
    expect(run(RULES.B, CASE_2, { livingMonthly: '6000.01' })).toMatchObject({
      expensesUsed: '6000.01',
      expensesSource: 'declared',
    });
  });

  it('does not move the result while the minimum still applies', () => {
    expect(run(RULES.A, CASE_1, { livingMonthly: '2500' }).maximum).toBe(run(RULES.A, CASE_1).maximum);
  });
});

describe('zero and near-zero capacity', () => {
  it('gives $0 for a surplus of exactly zero', () => {
    expect(run(RULES.A, CASE_1, { netMonthly: '2800' })).toMatchObject({
      surplus: '0.00',
      servicingLimit: '0.00',
      maximum: '0.00',
      monthlyRepayment: '0.00',
      limit: 'servicing',
      zeroReasons: ['no_surplus'],
    });
  });

  it('separates a small positive surplus from no surplus', () => {
    expect(run(RULES.A, CASE_1, { netMonthly: '2801' })).toMatchObject({
      surplus: '1.00',
      maximum: '0.00',
      zeroReasons: ['under_1000'],
    });
  });

  it('keeps the sign of a negative surplus', () => {
    expect(run(RULES.A, CASE_3)).toMatchObject({
      surplus: '-150.00',
      maximum: '0.00',
      zeroReasons: ['no_surplus'],
    });
  });

  it('floors a negative DTI limit at zero but reports the raw value', () => {
    expect(run(RULES.A, CASE_1, { grossAnnual: '100000', loanBalances: '600000.01' })).toMatchObject({
      dtiLimitRaw: '-0.01',
      dtiLimit: '0.00',
      maximum: '0.00',
      limit: 'dti',
      zeroReasons: ['dti_exhausted'],
    });
  });

  it('treats a DTI limit of exactly zero as exhausted', () => {
    expect(run(RULES.A, CASE_1, { grossAnnual: '100000', loanBalances: '600000' })).toMatchObject({
      dtiLimitRaw: '0.00',
      zeroReasons: ['dti_exhausted'],
    });
  });

  it('reports both causes when neither limit allows a loan', () => {
    expect(run(RULES.A, CASE_3, { grossAnnual: '0' })).toMatchObject({
      limit: 'servicing',
      limitsTied: true,
      zeroReasons: ['no_surplus', 'dti_exhausted'],
    });
  });
});

describe('rounding', () => {
  it('rounds the maximum down, never up', () => {
    const changes = { grossAnnual: '100000', loanBalances: '100000.01' };
    expect(run(RULES.A, CASE_1, changes)).toMatchObject({
      dtiLimit: '499999.99',
      maximum: '499000.00',
      limit: 'dti',
    });
  });

  it('never shows a DTI limit that contradicts the maximum', () => {
    // 15,639.81 x 6.33 = 98,999.9973, so the maximum is $98,000 and not $99,000.
    const rule = { ...RULES.A, maxDtiMultiple: '6.33' };
    expect(run(rule, CASE_1, { grossAnnual: '15639.81' })).toMatchObject({
      maximum: '98000.00',
      dtiLimit: '98999.99',
      dtiLimitRaw: '98999.99',
    });
  });

  it('keeps an exact thousand', () => {
    const changes = { grossAnnual: '100000', loanBalances: '100000' };
    expect(run(RULES.A, CASE_1, changes)).toMatchObject({ maximum: '500000.00', limit: 'dti' });
  });
});

describe('interest rate edge cases', () => {
  const zeroRate: LenderRule = {
    ...RULES.A,
    interestRateBp: 0,
    bufferBp: 0,
    minExpenseSingle: '0',
    cardCommitmentBp: 0,
    maxDtiMultiple: '1',
  };
  const inputs = {
    netMonthly: '1000',
    livingMonthly: '0',
    grossAnnual: '12000',
    cardLimits: '0',
    termYears: 1,
  };

  it('handles a zero rate and flags equal limits', () => {
    expect(run(zeroRate, CASE_1, inputs)).toMatchObject({
      servicingLimit: '12000.00',
      dtiLimit: '12000.00',
      limitsTied: true,
      limit: 'servicing',
      maximum: '12000.00',
      monthlyRepayment: '1000.00',
    });
  });

  it('does not call limits tied when they differ by a cent', () => {
    const result = run(zeroRate, CASE_1, { ...inputs, loanBalances: '0.01' });
    expect(result).toMatchObject({ limitsTied: false, limit: 'dti' });
  });

  it('assesses with the buffer but charges the actual rate', () => {
    const result = run({ ...zeroRate, bufferBp: 300 }, CASE_1, inputs);
    expect(Number(result.servicingLimit)).toBeLessThan(12000);
    expect(result).toMatchObject({ assessmentRateBp: 300, maximum: '11000.00', monthlyRepayment: '916.67' });
  });
});

describe('capacity moves in the right direction', () => {
  const maximum = (rule: LenderRule, changes: Partial<ScenarioInputs>) =>
    Number(run(rule, CASE_2, changes).maximum);

  describe.each(ALL_RULES)('$name', (rule) => {
    it.each(['livingMonthly', 'repaymentsMonthly', 'loanBalances', 'cardLimits'] as const)(
      'never rises as %s grows',
      (field) => {
        const maxima = ['0', '999.99', '5000', '7250.5', '40000', '250000'].map((v) =>
          maximum(rule, { [field]: v }),
        );
        expect(maxima).toEqual([...maxima].sort((a, b) => b - a));
      },
    );

    it.each(['netMonthly', 'grossAnnual', 'rentMonthly'] as const)('never falls as %s grows', (field) => {
      const maxima = ['0', '999.99', '5000', '7250.5', '40000', '250000'].map((v) =>
        maximum(rule, { [field]: v }),
      );
      expect(maxima).toEqual([...maxima].sort((a, b) => a - b));
    });

    it('never rises with a larger buffer', () => {
      const maxima = [0, 100, 300, 900].map((bufferBp) => Number(run({ ...rule, bufferBp }, CASE_2).maximum));
      expect(maxima).toEqual([...maxima].sort((a, b) => b - a));
    });
  });

  // 12,000 × (1 − (12/13)^1200) is just under 12,000. Rounding that discount away gave $12,000.
  it('does not round up at the highest rate and longest term', () => {
    const extreme: LenderRule = { ...RULES.A, interestRateBp: 10_000, bufferBp: 0, cardCommitmentBp: 0 };
    const inputs: ScenarioInputs = { ...CASE_1, netMonthly: '3500', livingMonthly: '2500', termYears: 100 };
    expect(calculateLender(inputs, extreme)).toMatchObject({
      maximum: '11000.00',
      monthlyRepayment: '916.67',
    });
    const withBuffer = { ...extreme, bufferBp: 10_000 };
    const doubled = { ...inputs, netMonthly: '4500' };
    expect(calculateLender(doubled, withBuffer).maximum).toBe('11000.00');
  });

  it('stays finite at the largest accepted inputs', () => {
    const result = run(RULES.B, CASE_2, {
      netMonthly: '999999999.99',
      grossAnnual: '999999999.99',
      rentMonthly: '999999999.99',
      termYears: 100,
    });
    expect(result.maximum).toMatch(/^\d+000\.00$/);
    expect(result.monthlyRepayment).toMatch(/^\d+\.\d{2}$/);
  });
});

describe('comparing lenders', () => {
  it('reports every lender that shares the highest maximum', () => {
    expect(compareLenders(CASE_2, ALL_RULES)).toMatchObject({
      highestMaximum: '935000.00',
      leaderKeys: ['A', 'C'],
    });
  });

  it('reports a single leader', () => {
    expect(compareLenders(CASE_1, ALL_RULES)).toMatchObject({
      highestMaximum: '607000.00',
      leaderKeys: ['C'],
    });
  });

  it('names no leader when every maximum is $0', () => {
    expect(compareLenders({ ...CASE_3, netMonthly: '0' }, ALL_RULES)).toMatchObject({
      highestMaximum: '0.00',
      leaderKeys: [],
    });
  });

  it('keeps lender order and accepts a fourth lender', () => {
    const fourth = { ...RULES.B, key: 'D', name: 'Lender D', maxDtiMultiple: '9', interestRateBp: 500 };
    const { results, leaderKeys } = compareLenders(CASE_2, [...ALL_RULES, fourth]);
    expect(results.map((r) => r.lenderKey)).toEqual(['A', 'B', 'C', 'D']);
    expect(leaderKeys).toEqual(['D']);
  });

  it('moves only lender B when the card limit drops to $5,000', () => {
    const after = compareLenders({ ...CASE_2, cardLimits: '5000' }, ALL_RULES);
    expect(after.results.map((r) => [r.maximum, r.surplus])).toEqual([
      ['935000.00', '8420.00'],
      ['973000.00', '7760.00'],
      ['935000.00', '8940.00'],
    ]);
    expect(after.leaderKeys).toEqual(['B']);
  });
});
