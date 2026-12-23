import { Decimal } from 'decimal.js';
import { z } from 'zod';
import { type NumberMention, clauseAround, hideLenderNames, numberMentions } from '../assistant/question.ts';
import type { LenderDraft, LenderNumber, LenderRule } from '../contracts.ts';

/** Increase when the prompt or the tool changes. It is logged with every call. */
export const LENDER_PROMPT_VERSION = 'lender-1';
export const FILL_FORM = 'fill_lender_form';
export const NOT_A_LENDER = 'not_a_lender';

type Unit = 'percent' | 'money' | 'times';
const NUMBERS: Record<LenderNumber, { label: string; unit: Unit }> = {
  interestRate: { label: 'Interest rate', unit: 'percent' },
  buffer: { label: 'Safety buffer', unit: 'percent' },
  rentShare: { label: 'Share of rent counted', unit: 'percent' },
  cardCommitment: { label: 'Card commitment', unit: 'percent' },
  minExpenseSingle: { label: 'Minimum for a single applicant', unit: 'money' },
  minExpenseCouple: { label: 'Minimum for a couple', unit: 'money' },
  minPerDependant: { label: 'Extra for each dependant', unit: 'money' },
  maxDtiMultiple: { label: 'Maximum DTI', unit: 'times' },
};
const NUMBER_NAMES = Object.keys(NUMBERS) as [LenderNumber, ...LenderNumber[]];

export const fillFormArguments = (lenderNames: readonly string[]) =>
  z.strictObject({
    action: z.enum(['add', 'change']).describe('add: a new lender. change: edit a lender in the list'),
    existing_lender: z
      .enum(lenderNames)
      .nullish()
      .describe('change: the lender to edit. add: the lender it is the same as, if the text says so'),
    name: z.string().max(80).nullish().describe('The new lender name, or the new name when renaming'),
    rules: z
      .array(
        z.strictObject({
          field: z.enum(NUMBER_NAMES),
          // Null and negative values become notes, so one unclear rule cannot lose the rest.
          value: z.number().nullable(),
          quote: z
            .string()
            .max(200)
            .describe('The few words of the text that give this value, copied exactly'),
        }),
      )
      .max(NUMBER_NAMES.length)
      .describe('Only rules the text gives a value for'),
  });
export type FillFormArguments = z.infer<ReturnType<typeof fillFormArguments>>;

const inputSchema = (schema: z.ZodType) => {
  const json = z.toJSONSchema(schema, { io: 'input' });
  delete json.$schema; // some providers reject it
  return json;
};

export const lenderTools = (lenderNames: readonly string[]) => [
  {
    type: 'function',
    function: {
      name: FILL_FORM,
      description: 'Fills in the form for one lender. A person checks it before anything is saved.',
      parameters: inputSchema(fillFormArguments(lenderNames)),
    },
  },
  {
    type: 'function',
    function: {
      name: NOT_A_LENDER,
      description:
        'Use when the text does not describe one lender, asks to remove one, or asks something else.',
      parameters: inputSchema(z.strictObject({})),
    },
  },
];

export const lenderPrompt = (
  lenderNames: readonly string[],
) => `You read a description of a mortgage lender's rules and call exactly one tool.
You never answer in text, never do arithmetic and never guess a missing value.

Existing lenders: ${lenderNames.join(', ')}

The rules:
- interestRate: the interest rate the client pays, in percent
- buffer: the safety, stress or assessment buffer added to the rate, in percentage points
- rentShare: the share of rental income that counts, in percent
- cardCommitment: the share of credit card limits counted as a monthly cost, in percent
- minExpenseSingle: minimum monthly living expenses for a single applicant
- minExpenseCouple: minimum monthly living expenses for a couple
- minPerDependant: extra monthly minimum for each child or dependant
- maxDtiMultiple: maximum debt-to-income, as a multiple of gross income

How to fill the form:
- Copy each number as written: "5.79%" is 5.79 and "$2,600" is 2600.
- quote is the few words around that number, copied exactly from the text.
- Leave out every rule the text gives no number for.
- "Same as ${lenderNames[0]} but ..." is add, with existing_lender "${lenderNames[0]}" and only the rules that differ.
- "Change", "update", "set" or "make" an existing lender's rule is change, with that lender in existing_lender.

Examples:
"New lender Reef Bank, 6.2% with a 2.5% buffer, DTI capped at 7 times" -> ${FILL_FORM} {"action":"add","name":"Reef Bank","rules":[{"field":"interestRate","value":6.2,"quote":"6.2%"},{"field":"buffer","value":2.5,"quote":"a 2.5% buffer"},{"field":"maxDtiMultiple","value":7,"quote":"DTI capped at 7 times"}]}
"Set ${lenderNames[0]}'s couple minimum to $3,900" -> ${FILL_FORM} {"action":"change","existing_lender":"${lenderNames[0]}","rules":[{"field":"minExpenseCouple","value":3900,"quote":"couple minimum to $3,900"}]}`;

export type DraftProblem = 'lender_unclear' | 'nothing_found';
type Draft = Omit<LenderDraft, 'rules' | 'trace'>;

/** "by 0.25%" or "0.25% lower" is a difference. The form needs the new value. */
const RELATIVE =
  /\bby\s+(?:an?\s+)?(?:extra\s+)?\$?\d|(?<!\b(?:no|not|never)\s)\b(?:higher|lower|cheaper|more|less|fewer)\b/i;
const NONE = /\b(?:zero|no|none|nothing|without)\b/i;
const DIFFERENCE = 'enter the new value, not the difference.';
const NOT_CLEAR = 'no clear value found, so please check it.';
const plain = (text: string) => text.toLowerCase().replaceAll('’', "'").replace(/\s+/g, ' ').trim();

/**
 * Turns the model's reading into a form. Each value must be in the text, in the
 * right unit and in the words the model quoted. Anything else is left blank or
 * unchanged, with a note. Nothing is saved here.
 */
export function draftLender(
  proposal: FillFormArguments,
  description: string,
  rules: readonly LenderRule[],
): Draft | DraftProblem {
  const said = plain(description);
  const isNamed = (name: string) => said.includes(plain(name));
  const existing = rules.find((rule) => rule.name === proposal.existing_lender && isNamed(rule.name));
  if (proposal.action === 'change' && !existing) return 'lender_unclear';

  const notes: string[] = [];
  const found: Draft['found'] = {};
  const values = existing ? valuesOf(existing) : emptyValues();
  const name = proposal.name?.trim();
  const newName = name && name !== existing?.name && isNamed(name) ? name : null;
  if (newName) values.name = newName;
  else if (proposal.action === 'add') values.name = '';

  // The 24 in "Bank 24" is part of a name.
  const names = [...rules.map((rule) => rule.name), ...(newName ? [newName] : [])];
  const text = hideLenderNames(description, names);
  const mentions = numberMentions(text);
  const used = new Set<NumberMention>();
  for (const field of NUMBER_NAMES) {
    const proposed = proposal.rules.filter((rule) => rule.field === field);
    const [first] = proposed;
    if (!first) continue;
    const { label, unit } = NUMBERS[field];
    const { value } = first;
    if (value === null) {
      const isDifference = RELATIVE.test(first.quote);
      notes.push(`${label}: ${isDifference ? DIFFERENCE : NOT_CLEAR}`);
      continue;
    }
    if (proposed.some((other) => other.value !== value)) {
      notes.push(`${label}: the text gives more than one value, so please enter it.`);
      continue;
    }
    const matches = mentions.filter((mention) => mention.value.eq(Math.abs(value)));
    const quoted = said.includes(plain(first.quote)) && plain(first.quote) !== '';
    const isNone = value === 0 && NONE.test(first.quote);
    const inUnit = matches.filter((mention) => fits(mention, unit));
    if (!quoted || (inUnit.length === 0 && !isNone)) {
      notes.push(`${label}: ${NOT_CLEAR}`);
      continue;
    }
    matches.forEach((mention) => used.add(mention));
    if (
      value < 0 ||
      (inUnit.length > 0 && inUnit.every(({ start }) => existing && RELATIVE.test(clauseAround(text, start))))
    ) {
      notes.push(`${label}: ${DIFFERENCE}`);
      continue;
    }
    if (unit === 'money' && inUnit.some(({ period }) => period !== null && period !== 'month')) {
      notes.push(`${label}: enter the amount for one month.`);
      continue;
    }
    values[field] = new Decimal(value).toFixed();
    found[field] = first.quote.trim();
  }
  if (Object.keys(found).length === 0 && !newName && notes.length === 0) return 'nothing_found';

  const unused = mentions.filter((mention) => !used.has(mention) && !mention.isLoose);
  if (unused.length > 0) {
    const list = [...new Set(unused.map(show))].join(', ');
    notes.push(`Not used from your text: ${list}.`);
  }
  return {
    action: proposal.action,
    basedOn: existing ? { key: existing.key, name: existing.name } : null,
    values,
    found,
    notes,
  };
}

function fits({ percent, isAmount }: NumberMention, unit: Unit): boolean {
  if (unit === 'percent') return !isAmount;
  return !percent && (unit === 'money' || !isAmount);
}

const show = ({ value, percent, isAmount }: NumberMention) =>
  `${isAmount ? '$' : ''}${value.toFixed().replace(/\B(?=(\d{3})+$)/g, ',')}${percent ? '%' : ''}`;

const emptyValues = (): Draft['values'] => ({
  name: '',
  interestRate: '',
  buffer: '',
  rentShare: '',
  cardCommitment: '',
  minExpenseSingle: '',
  minExpenseCouple: '',
  minPerDependant: '',
  maxDtiMultiple: '',
});

const percentText = (basisPoints: number) => new Decimal(basisPoints).div(100).toFixed();
const valuesOf = (rule: LenderRule): Draft['values'] => ({
  name: rule.name,
  interestRate: percentText(rule.interestRateBp),
  buffer: percentText(rule.bufferBp),
  rentShare: percentText(rule.rentShareBp),
  cardCommitment: percentText(rule.cardCommitmentBp),
  minExpenseSingle: rule.minExpenseSingle,
  minExpenseCouple: rule.minExpenseCouple,
  minPerDependant: rule.minPerDependant,
  maxDtiMultiple: rule.maxDtiMultiple,
});
