import { createHash } from 'node:crypto';
import { z } from 'zod';
import { ENGINE_VERSION } from '../calculations/calculate.ts';
import type { LenderRule } from '../contracts.ts';

const basisPoints = z.int().min(0).max(10_000);
const amount = z.string().regex(/^\d{1,9}(\.\d{1,2})?$/);

/** Database rows are checked too: a bad rule must fail loudly, not rank lenders wrongly. */
export const lenderRuleSchema = z.object({
  key: z.string().min(1),
  name: z.string().min(1),
  interestRateBp: basisPoints,
  bufferBp: basisPoints,
  rentShareBp: basisPoints,
  cardCommitmentBp: basisPoints,
  minExpenseSingle: amount,
  minExpenseCouple: amount,
  minPerDependant: amount,
  maxDtiMultiple: amount.refine((value) => Number(value) > 0),
}) satisfies z.ZodType<LenderRule>;

export interface RuleSet {
  rules: readonly LenderRule[];
  /** Fingerprint of the rules and the formula, used to detect outdated results. */
  version: string;
}

export function toRuleSet(rules: LenderRule[], engineVersion = ENGINE_VERSION): RuleSet {
  // The schema fixes the key order, so equal rules always give an equal hash.
  const parsed = rules.map((rule) => lenderRuleSchema.parse(rule));
  const version = createHash('sha256')
    .update(JSON.stringify([engineVersion, parsed]))
    .digest('hex')
    .slice(0, 16);
  return { rules: parsed, version };
}
