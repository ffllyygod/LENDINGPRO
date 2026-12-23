import type { FieldError, InputField, PayPeriod, PeriodField, ScenarioInputs } from '@api/contracts';
import { formatMoney } from './format';

/** What the form holds: exactly what was typed, so nothing is lost or guessed. */
export type FieldName = InputField;
export type Draft = Record<FieldName, string> & { per: Record<PeriodField, PayPeriod> };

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
  per: {
    netMonthly: 'month',
    grossAnnual: 'year',
    rentMonthly: 'month',
    livingMonthly: 'month',
    repaymentsMonthly: 'month',
  },
};

/** The period each amount is counted in, which is also where its dropdown starts. */
const COUNTED_PER = EMPTY_DRAFT.per;
export const hasPeriod = (name: string): name is PeriodField => Object.hasOwn(COUNTED_PER, name);

export const PERIODS: { value: PayPeriod; label: string }[] = [
  { value: 'week', label: 'a week' },
  { value: 'fortnight', label: 'a fortnight' },
  { value: 'month', label: 'a month' },
  { value: 'year', label: 'a year' },
];
export const periodLabel = (per: PayPeriod) => PERIODS.find(({ value }) => value === per)!.label;

const HOW_COUNTED: Record<PayPeriod, string> = {
  week: 'Counted as 52 weeks a year',
  fortnight: 'Counted as 26 fortnights a year',
  month: 'Counted as 12 months a year',
  year: 'Spread over 12 months',
};
/** How an amount in another period will be counted. Null when no conversion is needed. */
export const howCounted = (name: PeriodField, per: PayPeriod) =>
  per === COUNTED_PER[name] ? null : HOW_COUNTED[per];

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

const FIELDS = new Map(FIELD_GROUPS.flatMap((group) => group.fields).map((field) => [field.name, field]));
/** "$12,800 a month", "30 years" or "Couple", for one stored value. */
export function showDetail(name: FieldName, value: string): string {
  if (name === 'applicantType') return value === 'couple' ? 'Couple' : 'Single';
  const { money, unit } = FIELDS.get(name)!;
  if (!money) return name === 'dependants' ? value : `${value} ${unit}`;
  return unit === 'in total' ? formatMoney(value) : `${formatMoney(value)} ${unit}`;
}

/** Commas or spaces in the usual places: "1,250,000", or "12,50,000" as in India. */
const GROUPED = /^\d{1,3}(?:([, ])\d{3})(?:\1\d{3})*(?:\.\d*)?$|^\d{1,2}(?:,\d{2})+,\d{3}(?:\.\d*)?$/;

/**
 * Removes the symbols people type in amounts, but only where the meaning is
 * certain. "650,50" keeps its comma: it is probably a decimal point, and
 * dropping it would make the amount 100 times larger.
 */
export function clean(text: string): string {
  const plain = text.trim().replace(/^\$\s*/, '');
  return GROUPED.test(plain) ? plain.replace(/[, ]/g, '') : plain;
}

/** "0650.50" and "650.5" are the same amount, and the API answers with the second. */
function canonical(text: string): string {
  const match = /^(\d+)(?:\.(\d*))?$/.exec(text);
  if (!match) return text;
  const cents = (match[2] ?? '').replace(/0+$/, '');
  return match[1]!.replace(/^0+(?=\d)/, '') + (cents && `.${cents}`);
}

/** 12800 becomes "12,800". Text that is not a plain amount is left as typed. */
export function groupThousands(text: string): string {
  const match = /^(\d+)(\.\d*)?$/.exec(clean(text));
  return match ? match[1]!.replace(/\B(?=(\d{3})+$)/g, ',') + (match[2] ?? '') : text;
}

export function toDraft(inputs: ScenarioInputs): Draft {
  const draft: Draft = { ...EMPTY_DRAFT, applicantType: inputs.applicantType, per: { ...COUNTED_PER } };
  for (const { name, money: isMoney } of FIELD_GROUPS.flatMap((group) => group.fields)) {
    const entered = hasPeriod(name) ? inputs.enteredAs?.[name] : undefined;
    if (hasPeriod(name) && entered) draft.per[name] = entered.per;
    const text = entered?.amount ?? String(inputs[name]);
    draft[name] = isMoney ? groupThousands(text) : text;
  }
  return draft;
}

/**
 * Builds the request. Whole numbers are sent as numbers, money as text. An
 * amount in another pay period is sent as typed: only the API converts it.
 */
export function toRequest(draft: Draft): Record<string, unknown> {
  const request: Record<string, string | number> = { applicantType: draft.applicantType };
  const enteredAs: Partial<Record<PeriodField, { amount: string; per: PayPeriod }>> = {};
  for (const { name, money: isMoney } of FIELD_GROUPS.flatMap((group) => group.fields)) {
    const text = isMoney ? clean(draft[name]) : draft[name].trim();
    if (hasPeriod(name) && draft.per[name] !== COUNTED_PER[name]) {
      enteredAs[name] = { amount: text, per: draft.per[name] };
    } else {
      request[name] = isMoney || text === '' ? text : Number(text);
    }
  }
  return Object.keys(enteredAs).length > 0 ? { ...request, enteredAs } : request;
}

/** True when both drafts mean the same amounts, however they were typed. */
export function sameDraft(a: Draft, b: Draft): boolean {
  if (a.applicantType !== b.applicantType) return false;
  return FIELD_GROUPS.flatMap((group) => group.fields).every(({ name, money: isMoney }) => {
    const meaning = (draft: Draft) => canonical(isMoney ? clean(draft[name]) : draft[name].trim());
    return meaning(a) === meaning(b) && (!hasPeriod(name) || a.per[name] === b.per[name]);
  });
}

/**
 * Catches the two everyday slips at once, without waiting for the server.
 * The API checks everything again and has the final say.
 */
export function quickErrors(draft: Draft): FieldError[] {
  const errors: FieldError[] = [];
  if (draft.applicantType === '') errors.push({ path: 'applicantType', message: 'Choose single or couple' });
  for (const { name, label, money: isMoney } of FIELD_GROUPS.flatMap((group) => group.fields)) {
    const text = isMoney ? clean(draft[name]) : draft[name].trim();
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
