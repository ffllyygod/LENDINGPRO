import type { LenderRule, SaveLenderRequest } from '@api/contracts';
import { type FieldInfo, groupThousands } from './draft';
import { formatMoney, formatPercent } from './format';

/** What the lender form holds: exactly what was typed. */
export type LenderDraft = Omit<SaveLenderRequest, 'rulesVersion'>;
type NumberName = Exclude<keyof LenderDraft, 'name'>;

export const EMPTY_LENDER: LenderDraft = {
  name: '',
  interestRate: '',
  buffer: '',
  rentShare: '',
  cardCommitment: '',
  minExpenseSingle: '',
  minExpenseCouple: '',
  minPerDependant: '',
  maxDtiMultiple: '',
};

type Field = Omit<FieldInfo, 'name'> & { name: NumberName; show: (rule: LenderRule) => string };
const field = (name: NumberName, label: string, unit: string, hint: string, show: Field['show']): Field => ({
  name,
  label,
  unit,
  hint,
  show,
  money: unit === 'a month',
});

/** One list for the table and the form, so they always show the same rules in the same order. */
export const LENDER_FIELDS: Field[] = [
  field('interestRate', 'Interest rate', '%', 'What the client pays', (rule) =>
    formatPercent(rule.interestRateBp),
  ),
  field('buffer', 'Safety buffer', '%', 'Added to the rate when testing the budget', (rule) =>
    formatPercent(rule.bufferBp),
  ),
  field('rentShare', 'Share of rent counted', '%', 'How much rental income counts', (rule) =>
    formatPercent(rule.rentShareBp),
  ),
  field('cardCommitment', 'Card commitment', '%', 'Of the total limit, each month', (rule) =>
    formatPercent(rule.cardCommitmentBp),
  ),
  field('minExpenseSingle', 'Minimum for a single applicant', 'a month', 'Lowest living expenses', (rule) =>
    formatMoney(rule.minExpenseSingle),
  ),
  field('minExpenseCouple', 'Minimum for a couple', 'a month', 'Lowest living expenses', (rule) =>
    formatMoney(rule.minExpenseCouple),
  ),
  field('minPerDependant', 'Extra for each dependant', 'a month', 'Added to the minimum', (rule) =>
    formatMoney(rule.minPerDependant),
  ),
  field(
    'maxDtiMultiple',
    'Maximum DTI',
    'times',
    'Total debt compared with gross income',
    (rule) => `${rule.maxDtiMultiple}×`,
  ),
];

export const toLenderDraft = (rule: LenderRule): LenderDraft => ({
  name: rule.name,
  interestRate: String(rule.interestRateBp / 100),
  buffer: String(rule.bufferBp / 100),
  rentShare: String(rule.rentShareBp / 100),
  cardCommitment: String(rule.cardCommitmentBp / 100),
  minExpenseSingle: groupThousands(rule.minExpenseSingle),
  minExpenseCouple: groupThousands(rule.minExpenseCouple),
  minPerDependant: groupThousands(rule.minPerDependant),
  maxDtiMultiple: rule.maxDtiMultiple,
});

/** Removes the symbols people type. The API checks the rest. */
export function toLenderRequest(draft: LenderDraft, rulesVersion: string): SaveLenderRequest {
  const clean = (text: string) => text.replace(/[$,%×\s]/g, '');
  const numbers = LENDER_FIELDS.map(({ name }) => [name, clean(draft[name])] as const);
  return { ...draft, ...Object.fromEntries(numbers), rulesVersion };
}
