import { readFileSync } from 'node:fs';
import type { LenderRule, ScenarioInputs } from '../src/contracts.ts';

/** The brief's lender table, typed out separately from the production seed. */
export const RULES: Record<'A' | 'B' | 'C', LenderRule> = {
  A: {
    key: 'A',
    name: 'Lender A',
    interestRateBp: 609,
    bufferBp: 300,
    rentShareBp: 8000,
    cardCommitmentBp: 300,
    minExpenseSingle: '2500',
    minExpenseCouple: '3700',
    minPerDependant: '900',
    maxDtiMultiple: '6',
  },
  B: {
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
  },
  C: {
    key: 'C',
    name: 'Lender C',
    interestRateBp: 629,
    bufferBp: 250,
    rentShareBp: 8500,
    cardCommitmentBp: 300,
    minExpenseSingle: '2400',
    minExpenseCouple: '3500',
    minPerDependant: '800',
    maxDtiMultiple: '6',
  },
};
export const ALL_RULES = Object.values(RULES);

export const CASE_1: ScenarioInputs = {
  applicantType: 'single',
  dependants: 0,
  netMonthly: '7500',
  grossAnnual: '130000',
  rentMonthly: '0',
  livingMonthly: '2200',
  repaymentsMonthly: '0',
  loanBalances: '0',
  cardLimits: '10000',
  termYears: 30,
};
export const CASE_2: ScenarioInputs = {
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
};
export const CASE_3: ScenarioInputs = {
  applicantType: 'single',
  dependants: 1,
  netMonthly: '4000',
  grossAnnual: '65000',
  rentMonthly: '0',
  livingMonthly: '3000',
  repaymentsMonthly: '600',
  loanBalances: '20000',
  cardLimits: '5000',
  termYears: 30,
};

export interface ReferenceRow {
  caseId: string;
  lender: 'A' | 'B' | 'C';
  inputs: ScenarioInputs;
  expected: Record<
    'expensesUsed' | 'surplus' | 'servicingLimit' | 'dtiLimit' | 'maximum' | 'limit' | 'monthlyRepayment',
    string
  >;
}

/** Reads docs/reference.csv, whose last three columns come from the brief. */
export function referenceRows(): ReferenceRow[] {
  const text = readFileSync(new URL('../../../docs/reference.csv', import.meta.url), 'utf8');
  const [header, ...lines] = text
    .trim()
    .split('\n')
    .map((line) => line.trim().split(','));
  return lines.map((cells) => {
    const col = (name: string): string => {
      const value = cells[header!.indexOf(name)];
      if (value === undefined) throw new Error(`reference.csv has no value for ${name}`);
      return value;
    };
    return {
      caseId: col('caseId'),
      lender: col('lender') as ReferenceRow['lender'],
      inputs: {
        applicantType: col('applicantType') as ScenarioInputs['applicantType'],
        dependants: Number(col('dependants')),
        netMonthly: col('netMonthly'),
        grossAnnual: col('grossAnnual'),
        rentMonthly: col('rentMonthly'),
        livingMonthly: col('livingMonthly'),
        repaymentsMonthly: col('repaymentsMonthly'),
        loanBalances: col('loanBalances'),
        cardLimits: col('cardLimits'),
        termYears: Number(col('termYears')),
      },
      expected: {
        expensesUsed: col('expensesUsed'),
        surplus: col('surplus'),
        servicingLimit: col('servicingLimit'),
        dtiLimit: col('dtiLimit'),
        maximum: col('maximum'),
        limit: col('limit'),
        monthlyRepayment: col('monthlyRepayment'),
      },
    };
  });
}
