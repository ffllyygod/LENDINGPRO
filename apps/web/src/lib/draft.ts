import type { FieldError, ScenarioInputs } from '@api/contracts';

/** What the form holds: exactly what was typed, so nothing is lost or guessed. */
export type Draft = Record<keyof ScenarioInputs, string>;
export type FieldName = keyof Draft;

export const EMPTY_DRAFT: Draft = {
  applicantType: '',
  dependants: '',
  netMonthly: '',
  grossAnnual: '',
  rentMonthly: '',
  livingMonthly: '',
  repaymentsMonthly: '',
  loanBalances: '',
  cardLimits: '',
  termYears: '30',
};

export interface FieldInfo {
  name: Exclude<FieldName, 'applicantType'>;
  label: string;
  hint: string;
  unit: string;
  money: boolean;
}

const money = (name: FieldInfo['name'], label: string, unit: string, hint: string): FieldInfo => ({
  name,
  label,
  unit,
  hint,
  money: true,
});

export const FIELD_GROUPS: { title: string; note: string; fields: FieldInfo[] }[] = [
  {
    title: 'Household and income',
    note: 'Add up the amounts for everyone applying.',
    fields: [
      {
        name: 'dependants',
        label: 'Dependants',
        unit: 'people',
        hint: 'Children or others they support',
        money: false,
      },
      money('netMonthly', 'Net income', 'a month', 'Take-home pay after tax'),
      money('grossAnnual', 'Gross income', 'a year', 'Before tax'),
      money('rentMonthly', 'Rental income', 'a month', 'From investment properties'),
    ],
  },
  {
    title: 'Expenses and debts',
    note: 'Enter 0 for anything they don\u2019t have.',
    fields: [
      money('livingMonthly', 'Living expenses', 'a month', 'What the client declares'),
      money('repaymentsMonthly', 'Loan repayments', 'a month', 'Car, personal and other home loans'),
      money('loanBalances', 'Loan balances', 'in total', 'Still owed on those loans'),
      money('cardLimits', 'Credit card limits', 'in total', 'The limits, not what is owed'),
    ],
  },
  {
    title: 'New loan',
    note: 'Most home loans run for 30 years.',
    fields: [
      { name: 'termYears', label: 'Loan term', unit: 'years', hint: 'Time to repay in full', money: false },
    ],
  },
];

export const FIELD_LABELS = Object.fromEntries([
  ['applicantType', 'Applicants'],
  ...FIELD_GROUPS.flatMap((group) => group.fields.map((field) => [field.name, field.label])),
]) as Record<FieldName, string>;

/**
 * Removes the symbols people type in amounts. "4500,50" keeps its comma: it is
 * probably a decimal point, and dropping it would make the amount 100 times larger.
 */
export function clean(text: string): string {
  const plain = text.replace(/[$\s]/g, '');
  return /^\d{4,},\d{1,2}$/.test(plain) ? plain : plain.replaceAll(',', '');
}

/** 12800 becomes "12,800". Text that is not a plain amount is left as typed. */
export function groupThousands(text: string): string {
  const match = /^(\d+)(\.\d*)?$/.exec(clean(text));
  return match ? match[1]!.replace(/\B(?=(\d{3})+$)/g, ',') + (match[2] ?? '') : text;
}

export function toDraft(inputs: ScenarioInputs): Draft {
  const draft = { ...EMPTY_DRAFT };
  for (const name of Object.keys(EMPTY_DRAFT) as FieldName[]) draft[name] = String(inputs[name]);
  for (const { name, money: isMoney } of FIELD_GROUPS.flatMap((group) => group.fields)) {
    if (isMoney) draft[name] = groupThousands(draft[name]);
  }
  return draft;
}

/** Builds the request. Whole numbers are sent as numbers, money as text. */
export function toRequest(draft: Draft): Record<FieldName, string | number> {
  const request: Record<string, string | number> = { applicantType: draft.applicantType };
  for (const { name, money: isMoney } of FIELD_GROUPS.flatMap((group) => group.fields)) {
    const text = clean(draft[name]);
    request[name] = isMoney || text === '' ? text : Number(text);
  }
  return request as Record<FieldName, string | number>;
}

/** True when both drafts would send the same request, however they were typed. */
export const sameDraft = (a: Draft, b: Draft) =>
  JSON.stringify(toRequest(a)) === JSON.stringify(toRequest(b));

/**
 * Catches the two everyday slips at once, without waiting for the server.
 * The API checks everything again and has the final say.
 */
export function quickErrors(draft: Draft): FieldError[] {
  const errors: FieldError[] = [];
  if (draft.applicantType === '') errors.push({ path: 'applicantType', message: 'Choose single or couple' });
  for (const { name, label, money: isMoney } of FIELD_GROUPS.flatMap((group) => group.fields)) {
    const text = clean(draft[name]);
    if (text === '') {
      const orZero = name === 'termYears' ? '' : ', or 0 if there is none';
      errors.push({ path: name, message: `Enter ${label.toLowerCase()}${orZero}` });
    } else if (/^-/.test(text)) {
      errors.push({ path: name, message: `${label} cannot be negative` });
    } else if (!/^\d*\.?\d+$/.test(text)) {
      errors.push({
        path: name,
        message: isMoney ? 'Enter an amount, such as 4500 or 4500.50' : 'Enter a whole number',
      });
    }
  }
  return errors;
}

export const SAMPLES: { label: string; draft: Draft }[] = [
  {
    label: 'Couple with two children',
    draft: toDraft({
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
    }),
  },
  {
    label: 'Single, no children',
    draft: toDraft({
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
    }),
  },
  {
    label: 'Single parent on a tight budget',
    draft: toDraft({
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
    }),
  },
];
