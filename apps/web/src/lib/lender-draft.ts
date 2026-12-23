import type {
  LenderChange,
  LenderDraft as DescribedLender,
  LenderNumber,
  LenderRule,
  SaveLenderRequest,
} from '@api/contracts';
import { type FieldInfo, clean, groupThousands } from './draft';
import { formatMoney, formatPercent } from './format';

/** What the lender form holds: exactly what was typed. */
export type LenderDraft = Omit<SaveLenderRequest, 'rulesVersion'>;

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

type Field = Omit<FieldInfo, 'name'> & { name: LenderNumber; show: (rule: LenderRule) => string };
const field = (
  name: LenderNumber,
  label: string,
  unit: string,
  hint: string,
  show: Field['show'],
): Field => ({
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

/** Removes the symbols people type. The API checks the rest, including a comma in a percentage. */
export function toLenderRequest(draft: LenderDraft, rulesVersion: string): SaveLenderRequest {
  const numbers = LENDER_FIELDS.map(({ name, money }) => {
    const text = money ? clean(draft[name]) : draft[name].replace(/[%×\s]/g, '');
    return [name, text] as const;
  });
  return { ...draft, ...Object.fromEntries(numbers), rulesVersion };
}

/** The form is open for an existing lender, or for a new one when `original` is null. */
export interface Editing {
  original: LenderRule | null;
  draft: LenderDraft;
  /** Set when AI filled in the form from a description. */
  described?: DescribedLender;
}

/** Opens the form with what the AI read, for a person to check and save. */
export function fromDescription(described: DescribedLender): Editing {
  const { action, basedOn, values, rules } = described;
  const original = action === 'change' ? rules.rules.find((rule) => rule.key === basedOn?.key) : undefined;
  const money = LENDER_FIELDS.filter((one) => one.money).map(({ name }) => [
    name,
    groupThousands(values[name]),
  ]);
  return { original: original ?? null, draft: { ...values, ...Object.fromEntries(money) }, described };
}

/** Where a value came from, so that nothing the AI filled in goes unchecked. */
export function sourceOf({ original, draft, described }: Editing, name: LenderNumber): string | null {
  if (!described) return null;
  const quote = described.found[name];
  // Once someone edits a value, it is theirs.
  if (clean(draft[name]) !== described.values[name]) return null;
  if (quote !== undefined) {
    const was = original && LENDER_FIELDS.find((one) => one.name === name)?.show(original);
    return `From your words: \u201c${quote}\u201d${was ? `. It was ${was}` : ''}`;
  }
  if (draft[name] === '') return 'Not in your text. Please fill this in';
  return original ? null : `Copied from ${described.basedOn?.name}`;
}

/** Decides what the form shows after someone else's change, so theirs is never overwritten unseen. */
export function afterConflict(
  editing: Editing,
  latest: readonly LenderRule[],
): { editing: Editing | null; message: string | null } {
  const { original } = editing;
  if (!original) return { editing, message: null };
  const theirs = latest.find((rule) => rule.key === original.key);
  if (!theirs) return { editing: null, message: `Someone else removed ${original.name}.` };
  if (JSON.stringify(theirs) === JSON.stringify(original)) return { editing, message: null };
  return {
    editing: { original: theirs, draft: toLenderDraft(theirs) },
    message: `Someone else changed ${original.name}, so your change was not saved. The form now shows their version.`,
  };
}

/** "Lender B changed", or "Undo: Lender B changed back". */
export function changeTitle({ action, before, after }: LenderChange): string {
  const { name } = (after ?? before)!;
  if (action === 'undo') {
    if (!before) return `Undo: ${name} put back`;
    return after ? `Undo: ${name} changed back` : `Undo: ${name} taken out again`;
  }
  return `${name} ${before ? (after ? 'changed' : 'removed') : 'added'}`;
}

/** The rules that differ. Empty when a lender was added or removed. */
export function changedRules({ before, after }: LenderChange): { label: string; from: string; to: string }[] {
  if (!before || !after) return [];
  return [{ label: 'Name', show: (rule: LenderRule) => rule.name }, ...LENDER_FIELDS]
    .map(({ label, show }) => ({ label, from: show(before), to: show(after) }))
    .filter(({ from, to }) => from !== to);
}
