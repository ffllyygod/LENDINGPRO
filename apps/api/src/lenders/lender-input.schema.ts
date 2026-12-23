import { Decimal } from 'decimal.js';
import { z } from 'zod';
import { amount } from '../common/inputs.schema.ts';
import type { LenderRule } from '../contracts.ts';

export type NewLenderRule = Omit<LenderRule, 'key'>;

/** Checks a plain decimal such as "6.09" and says what is wrong with it. */
const decimal = (label: string, problem: (value: Decimal) => string | null, example: string) =>
  z.unknown().transform((value, context) => {
    const text = typeof value === 'string' ? value.trim() : '';
    const fail = (message: string) => {
      context.addIssue({ code: 'custom', message });
      return z.NEVER;
    };
    if (value === undefined || value === null || value === '' || (typeof value === 'string' && !text)) {
      return fail(`Enter ${label.charAt(0).toLowerCase()}${label.slice(1)}`);
    }
    if (/^-\d/.test(text)) return fail(`${label} cannot be negative`);
    if (!/^\d{1,9}(\.\d+)?$/.test(text)) return fail(`${label} must be ${example}`);
    if ((text.split('.')[1] ?? '').length > 2) return fail(`${label} can have at most 2 decimal places`);
    const found = problem(new Decimal(text));
    return found ? fail(`${label} ${found}`) : new Decimal(text);
  });

const percentage = (label: string) =>
  decimal(
    label,
    (value) => (value.gt(100) ? 'must be 100% or less' : null),
    'a percentage, such as 6.09',
  ).transform((value) => value.times(100).toNumber()); // two decimals, so always whole basis points

const multiple = decimal(
  'Maximum DTI',
  (value) => {
    if (value.isZero()) return 'must be more than 0';
    return value.gt(99) ? 'must be 99 or less' : null;
  },
  'a number, such as 6',
).transform((value) => value.toFixed());

export const rulesVersionSchema = z.string().regex(/^[0-9a-f]{16}$/, 'Reload the page and try again');

/** Lender names also go into the assistant's instructions, so odd characters are refused. */
const name = z
  .string({ error: 'Enter a name' })
  .trim()
  .min(1, 'Enter a name')
  .max(80, 'Use 80 characters or fewer')
  .regex(/^[\p{L}\p{N} &'’.-]*$/u, 'Use only letters, numbers, spaces and & ’ . - in the name');

export const saveLenderSchema = z
  .strictObject({
    rulesVersion: rulesVersionSchema,
    name,
    interestRate: percentage('Interest rate'),
    buffer: percentage('Safety buffer'),
    rentShare: percentage('Share of rent counted'),
    cardCommitment: percentage('Card commitment'),
    minExpenseSingle: amount('Minimum for a single applicant'),
    minExpenseCouple: amount('Minimum for a couple'),
    minPerDependant: amount('Extra for each dependant'),
    maxDtiMultiple: multiple,
  })
  .transform(({ rulesVersion, interestRate, buffer, rentShare, cardCommitment, ...rest }) => ({
    rulesVersion,
    rule: {
      ...rest,
      interestRateBp: interestRate,
      bufferBp: buffer,
      rentShareBp: rentShare,
      cardCommitmentBp: cardCommitment,
    } satisfies NewLenderRule,
  }));

export const rulesVersionOnlySchema = z.strictObject({ rulesVersion: rulesVersionSchema });

export const describeLenderSchema = z.strictObject({
  description: z
    .string({ error: 'Describe the lender' })
    .trim()
    .min(1, 'Describe the lender')
    .max(1_500, 'Keep the description under 1,500 characters'),
});
