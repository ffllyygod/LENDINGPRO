import { Decimal } from 'decimal.js';
import { z } from 'zod';
import type { EnteredAmount, FieldError, ScenarioInputs } from '../contracts.ts';
import { COUNTED_PER, PAY_PERIODS, PERIOD_FIELDS, convertPeriod } from './pay-period.ts';

const PLAIN_AMOUNT = /^\d+(\.\d+)?$/;
const MAX_AMOUNT = new Decimal('999999999.99');

/** Returns why the value is not an acceptable amount, or null if it is. */
function amountProblem(value: unknown, label: string): string | null {
  if (value === undefined || value === null || (typeof value === 'string' && value.trim() === '')) {
    return `Enter ${label.charAt(0).toLowerCase()}${label.slice(1)}, or 0 if there is none`;
  }
  if (typeof value === 'number') return `${label} must be sent as text, such as "4500.50"`;
  if (typeof value === 'string') {
    const text = value.trim();
    if (/^-\d/.test(text)) return `${label} cannot be negative`;
    if (PLAIN_AMOUNT.test(text)) {
      if ((text.split('.')[1] ?? '').length > 2) return `${label} can have at most 2 decimal places`;
      if (MAX_AMOUNT.lt(text)) return `${label} must be $999,999,999.99 or less`;
      return null;
    }
  }
  return `${label} must be a dollar amount, such as 4500 or 4500.50`;
}

export const amount = (label: string) =>
  z.unknown().transform((value, context) => {
    const problem = amountProblem(value, label);
    if (problem !== null) {
      context.addIssue({ code: 'custom', message: problem });
      return z.NEVER;
    }
    return new Decimal((value as string).trim()).toFixed();
  });

const enteredAmountSchema = z.strictObject({
  amount: z.string({ error: 'Must be sent as text, such as "4500.50"' }),
  per: z.enum(PAY_PERIODS, { error: 'Choose week, fortnight, month or year' }),
});

const enteredAmount = z.exactOptional(enteredAmountSchema);

/** The ten inputs from the brief. This is the only place their limits are defined. */
const countedInputs = z.strictObject({
  applicantType: z.enum(['single', 'couple'], { error: 'Choose single or couple' }),
  dependants: z
    .int({ error: 'Number of dependants must be a whole number' })
    .min(0, 'Number of dependants cannot be negative')
    .max(100, 'Number of dependants must be 100 or less'),
  netMonthly: amount('Net monthly income'),
  grossAnnual: amount('Gross annual income'),
  rentMonthly: amount('Rental income'),
  livingMonthly: amount('Declared living expenses'),
  repaymentsMonthly: amount('Existing loan repayments'),
  loanBalances: amount('Existing loan balances'),
  cardLimits: amount('Credit card limits'),
  termYears: z
    .int({ error: 'Loan term must be a whole number of years' })
    .min(1, 'Loan term must be at least 1 year')
    .max(100, 'Loan term must be 100 years or less')
    .default(30),
  enteredAs: z.exactOptional(
    z.strictObject({
      netMonthly: enteredAmount,
      grossAnnual: enteredAmount,
      rentMonthly: enteredAmount,
      livingMonthly: enteredAmount,
      repaymentsMonthly: enteredAmount,
    }),
  ),
}) satisfies z.ZodType<ScenarioInputs>;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isEntered = (value: unknown): value is EnteredAmount => enteredAmountSchema.safeParse(value).success;

/**
 * Works out each counted amount from the one that was typed. An amount that is
 * not acceptable is passed on as it is, so the rules above report it by field.
 */
function countEnteredAmounts(body: unknown): unknown {
  if (!isObject(body) || !isObject(body.enteredAs)) return body;
  const counted: Record<string, unknown> = { ...body };
  const enteredAs: Record<string, unknown> = { ...body.enteredAs };
  for (const field of PERIOD_FIELDS) {
    const entered = enteredAs[field];
    if (!isEntered(entered)) continue;
    const { amount: typed, per } = entered;
    if (amountProblem(typed, field) !== null) {
      counted[field] = typed;
      continue;
    }
    const amount = new Decimal(typed.trim()).toFixed();
    counted[field] = convertPeriod({ amount, per }, COUNTED_PER[field]);
    if (per === COUNTED_PER[field]) delete enteredAs[field];
    else enteredAs[field] = { amount, per };
  }
  if (Object.keys(enteredAs).length > 0) counted.enteredAs = enteredAs;
  else delete counted.enteredAs;
  return counted;
}

export const scenarioInputsSchema = z.preprocess(countEnteredAmounts, countedInputs);

/** Flattens a Zod error into one message per field, with stable paths. */
export function fieldErrors(error: z.ZodError): FieldError[] {
  const byPath = new Map<string, string>();
  const add = (path: PropertyKey[], message: string) => {
    const key = path.map(String).join('.');
    if (!byPath.has(key)) byPath.set(key, message);
  };
  for (const issue of error.issues) {
    if (issue.code === 'unrecognized_keys') {
      for (const key of issue.keys) add([...issue.path, key], 'Unknown field');
    } else {
      add(issue.path, issue.message);
    }
  }
  return [...byPath].map(([path, message]) => ({ path, message }));
}
