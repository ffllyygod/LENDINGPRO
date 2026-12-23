import { Decimal } from 'decimal.js';
import type { PayPeriod } from '../contracts.ts';
import type { Topic } from './tools.ts';

/**
 * Reads the numbers in a question without any AI. The model says what a number
 * is for. This says what was written: the amount, its unit, and "to" or "by".
 */
export interface NumberMention {
  /** Where it is in the text, to match it with the words the model quoted. */
  start: number;
  end: number;
  value: Decimal;
  percent: boolean;
  /** Written as money or in thousands, so it is clearly an amount. */
  isAmount: boolean;
  /** "to 5,000" is a target. "by 5,000" or "5,000 more" is a difference. */
  meaning: 'target' | 'difference' | null;
  direction: 'up' | 'down' | null;
  /** "other" covers quarters, "twice a month" and anything else that cannot be converted safely. */
  period: PayPeriod | 'other' | null;
  /** A loan term given in months, such as "360 months". */
  inMonths: boolean;
  /** Written with a minus sign, or as "negative $500". */
  negative: boolean;
  /** An everyday word such as "one of them", which is probably not an amount. */
  isLoose: boolean;
}

const NUMBER =
  /(\$\s?)?(?<![\w.])(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)(?:\s?(k|thousand|grand|m|mil|million|bn|billion|tn|trillion)\b)?(\s?(?:%|per\s?cent\b))?/gi;
const UNITS =
  'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(
    ' ',
  );
const TENS = 'twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
const SCALES: Record<string, number> = { hundred: 100, thousand: 1_000, grand: 1_000, million: 1_000_000 };
const WORD = `(?:${[...UNITS.slice(1), ...TENS, ...Object.keys(SCALES)].join('|')})`;
/** "Fourteen thousand", "a hundred and seventy thousand" or "twenty-five". */
const NUMBER_WORD = new RegExp(
  `\\b(?:a\\s+(?=hundred|thousand|million)|(?!hundred|thousand|grand|million))(${WORD}(?:(?:\\s+and\\s+|[\\s-]+)${WORD})*)\\b(\\s?(?:%|per\\s?cent\\b))?`,
  'gi',
);

function wordsToNumber(words: string): number {
  let total = 0;
  let group = 0;
  for (const word of words.toLowerCase().split(/[\s-]+/)) {
    const scale = SCALES[word];
    if (word === 'hundred') group = (group || 1) * 100;
    else if (scale) {
      total += (group || 1) * scale;
      group = 0;
    } else if (word !== 'and')
      group += TENS.includes(word) ? (TENS.indexOf(word) + 2) * 10 : UNITS.indexOf(word);
  }
  return total + group;
}

/** Amounts said without a number. */
const IMPLIED = [
  {
    words:
      /\b(?:a|an|another|extra)\s+(?:new\s+|extra\s+|third\s+|second\s+)?(?:child|kid|baby|dependant|dependent)\b/i,
    value: 1,
    percent: false,
    direction: 'up',
  },
  { words: /\btwins\b/i, value: 2, percent: false, direction: 'up' },
  { words: /\b(?:halv(?:e|es|ed|ing)|(?:by|in) half)\b/i, value: 50, percent: true, direction: 'down' },
  { words: /\bdoubl(?:e|es|ed|ing)\b/i, value: 100, percent: true, direction: 'up' },
] as const;

const UP =
  /\b(?:increas\w*|ris(?:e|es|en|ing)|rose|rais\w*|grow\w*|grew|up|add\w*|more|extra|another|higher|(?<!no\s)longer|gains?|gained|doubl\w*)\b/i;
const DOWN =
  /\b(?:decreas\w*|reduc\w*|drop\w*|fall\w*|fell|cut\w*|lower\w*|less|fewer|shorter|down|los(?:e|es|t|ing)|halv\w*|shrink\w*)\b/i;

const TARGET_BEFORE =
  /\b(?:to|at|of|is|was|were|be|equals?|becomes?|became)\s+(?:only\s+|just\s+|about\s+|around\s+|exactly\s+)?$/i;
const DIFFERENCE_BEFORE =
  /\b(?:by|extra|another|additional|up|down|add(?:ed|s)?|rises?|rose|risen|increase[ds]?|raise[ds]?|drop(?:s|ped)?|falls?|fell|cut|reduced?|decrease[ds]?|lower(?:ed)?|los(?:e|es|t)|(?:rise|increase|raise|gain|jump|boost|cut|reduction|drop|decrease|fall|loss)\s+of)\s+(?:an?\s+)?(?:extra\s+|additional\s+)?(?:about\s+|around\s+)?$/i;
// "a $500 raise" is a difference. "Would $14,000 raise their maximum?" is not.
const DIFFERENCE_AFTER =
  /^\s*(?:(?:a|per|each|every)\s+(?:week|fortnight|month|year)\s+)?(?:(?:net|gross|after[\s-]tax|before[\s-]tax|years?|yrs?)\s+)?(?:(?:pay|income|salary|rent)\s+)?(?:(?:more|extra|less|fewer|higher|longer|shorter)\b|(?:lower|increase|rise|raise|cut|reduction|drop)\b(?!\s+(?:the|their|his|her|its|any|each|what|how|lender)\b))/i;
/** "Another card with a $10,000 limit" adds to what they have. "A new card limit" replaces it. */
const NEW_DEBT =
  /\b(?:another|new|extra|additional|second)\b[^.?!]{0,30}?\b(?:cards?|loans?)\b(?!\s+(?:limits?|balances?|repay\w*|payments?|terms?))/i;

const INCOME_KIND = String.raw`(?:net|gross|take[\s-]?home|after[\s-]tax|before[\s-]tax|pre-?tax)`;
const WORDS_WITHOUT_AND = String.raw`(?:(?!and\b)[a-z-]+\s)`;
/** "Net and gross rose 10%" and "rent and expenses both rose 10%" give one amount to two details. */
const SHARED_AND = [
  String.raw`(?<=\b${INCOME_KIND}(?:\s(?:income|pay|salary|earnings))?)\sand\s(?=(?:(?:the|their)\s)?${INCOME_KIND}\b)`,
  String.raw`\sand\s(?=${WORDS_WITHOUT_AND}{1,3}both\b)`,
  String.raw`(?<=\bboth\s${WORDS_WITHOUT_AND}{0,2}[a-z-]+)\sand\s`,
].join('|');
const CLAUSE_BREAK = new RegExp(
  String.raw`[,;:?!.]\s|(?!${SHARED_AND})\s(?:and|but|then|while|as well as)\s`,
  'gi',
);
/** How far to look for "a month" after a number: to the next number or the next thought. */
const PERIOD_WINDOW_END =
  /[,;:?!.](?:\s|$)|\s(?:and|but|then|while|how|what|would|could|will|can|does|do)\s|\$?\d+\b(?!\s+(?:days|weeks|months|years))/i;
const PERIOD =
  /(?:\b(?:an?|per|each|every)\s+|\/\s*)(day|week|wk|fortnight|month|mth|mo|quarter|qtr|year|yr|annum)\b|\bp\.?\/?([amwqf])\b|\b(daily|weekly|fortnightly|quarterly|yearly|annual(?:ly)?|monthly(?!\s+(?:repay\w*|payments?|budget|surplus)))\b/i;
const EVERY_FORTNIGHT = /\bevery\s+(?:(?:other|second)\s+week|(?:two|2)\s+weeks|(?:fourteen|14)\s+days)\b/i;
/** No safe conversion: "biweekly" means two different things, and "twice a month" is not a fortnight. */
const UNCLEAR_PERIOD =
  /\bevery\s+\w+\s+(?:days|weeks|months|years)\b|\bevery\s+(?:other|second)\s+\w+|\bbi-?\s?(?:weekly|monthly)\b|\bsemi-?\s?monthly\b|\b(?:twice|once every|\w+ times)\s+an?\b/i;

const factorOf = (scale: string | undefined) => {
  if (!scale) return 1;
  if (/^(?:k|thousand|grand)$/i.test(scale)) return 1e3;
  return /^m/i.test(scale) ? 1e6 : /^b/i.test(scale) ? 1e9 : 1e12;
};

/** The words around a position, up to the next break in the sentence. */
export const clauseAround = (text: string, index: number): string => {
  let start = 0;
  // A comma inside 5,000 is not a break, so a break needs a following space.
  for (const match of text.matchAll(CLAUSE_BREAK)) {
    const end = match.index + match[0].length;
    if (end > index) return text.slice(start, match.index);
    start = end;
  }
  return text.slice(start);
};

function periodOf(after: string, clause: string): NumberMention['period'] {
  const end = PERIOD_WINDOW_END.exec(after)?.index ?? after.length;
  const nearby = after.slice(0, end);
  if (EVERY_FORTNIGHT.test(nearby)) return 'fortnight';
  if (UNCLEAR_PERIOD.test(nearby)) return 'other';
  const found = PERIOD.exec(nearby) ?? PERIOD.exec(clause);
  const word = (found?.[1] ?? found?.[2] ?? found?.[3])?.toLowerCase();
  if (!word) return null;
  if (/^(?:m|mo|mth|month|monthly)$/.test(word)) return 'month';
  if (/^w/.test(word)) return 'week';
  if (/^f/.test(word)) return 'fortnight';
  return /^(?:a|y)/.test(word) ? 'year' : 'other';
}

const directionOf = (text: string): NumberMention['direction'] => {
  // "How much more could they borrow if…" asks about the result, not the change.
  const clause = text.replace(/\bhow (?:much|many) (?:more|less|higher|lower)\b/gi, '');
  const up = UP.test(clause);
  const down = DOWN.test(clause);
  if (up === down) return null;
  return up ? 'up' : 'down';
};

export function numberMentions(question: string): NumberMention[] {
  const mentions: NumberMention[] = [];
  const add = (
    index: number,
    length: number,
    value: Decimal,
    { percent, isAmount, isWord }: { percent: boolean; isAmount: boolean; isWord: boolean },
  ) => {
    const before = question.slice(0, index);
    const after = question.slice(index + length);
    if (/\bevery\s+$/i.test(before)) return; // "every 14 days" is a period, read below
    const clause = clauseAround(question, index);
    const countsPeople = /^\s*(?:kids?|child(?:ren)?|dependants?|dependents?)\b/i.test(after);
    const inMonths = /^[\s-]*(?:months?|mths?)\b/i.test(after);
    const countsYears = inMonths || /^[\s-]*(?:years?|yrs?)\b/i.test(after);
    const isNewDebt = NEW_DEBT.test(clause) && !countsYears && !/\bto\s+$/i.test(before);
    const isDifference = DIFFERENCE_AFTER.test(after) || DIFFERENCE_BEFORE.test(before) || isNewDebt;
    const isTarget = TARGET_BEFORE.test(before);
    mentions.push({
      start: index,
      end: index + length,
      value,
      percent,
      isAmount,
      meaning: isDifference ? 'difference' : isTarget ? 'target' : null,
      direction: directionOf(clause) ?? (isNewDebt ? 'up' : null),
      period: periodOf(after, clause),
      inMonths,
      negative: /(?:^|[\s($])[-−]\$?$|\b(?:negative|minus)\s+$/i.test(before),
      isLoose: isWord && !percent && !isAmount && !isDifference && !countsPeople && !countsYears,
    });
  };

  for (const match of question.matchAll(NUMBER)) {
    const [text, dollar, digits, scale, percent] = match;
    const value = new Decimal(digits!.replaceAll(',', '')).times(factorOf(scale));
    add(match.index, text.length, value, {
      percent: Boolean(percent),
      isAmount: !percent && Boolean(dollar ?? scale),
      isWord: false,
    });
  }
  for (const match of question.matchAll(NUMBER_WORD)) {
    const [text, words, percent] = match;
    const value = new Decimal(wordsToNumber(words!));
    add(match.index, text.length, value, {
      percent: Boolean(percent),
      isAmount: !percent && value.gte(100),
      isWord: true,
    });
  }

  for (const { words, value, percent, direction } of IMPLIED) {
    const match = words.exec(question);
    if (!match) continue;
    mentions.push({
      start: match.index,
      end: match.index + match[0].length,
      value: new Decimal(value),
      percent,
      isAmount: false,
      meaning: 'difference',
      direction,
      period: null,
      inMonths: false,
      negative: false,
      isLoose: false,
    });
  }
  return mentions;
}

/**
 * Replaces lender names with "the bank", so that the 24 in "Bank 24" is not read
 * as an amount. Longer names go first, because one name can contain another.
 */
export function hideLenderNames(question: string, names: readonly string[]): string {
  const patterns = names
    .filter((name) => name.length > 2) // a lender called "A" would match the word "a"
    .sort((a, b) => b.length - a.length)
    .map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (patterns.length === 0) return question;
  return question.replace(
    new RegExp(`(?<![\\p{L}\\p{N}])(?:${patterns.join('|')})(?![\\p{L}\\p{N}])`, 'giu'),
    'the bank',
  );
}

/** A second check for advice, in case the model misses it. */
const ADVICE =
  /\b(?:should|ought)\b(?!\s+lender)(?:(?!,\s*how\b).){0,60}\b(?:buy|purchase|invest|take|choose|pick|go|apply|sign|refinance|sell|borrow)\b|\b(?:recommend|advise|your advice|good (?:idea|choice|investment|time)|worth (?:it|buying)|best (?:lender|loan|option) for)\b/i;
const TERMS: readonly [RegExp, Topic][] = [
  [/\bDTI\b|\bdebt[\s-]to[\s-]income\b/i, 'debt_to_income'],
  [/\b(?:assessment|test) rate\b|\bbuffer\b/i, 'interest_rate'],
  [/\bservicing\b|\bmonthly budget\b/i, 'monthly_budget'],
];
/** The term a question names, so that "what does DTI mean?" is never answered about something else. */
export const termIn = (question: string): Topic | undefined =>
  TERMS.find(([words]) => words.test(question))?.[1];

/** "What should their income be to borrow $1 million?" asks for a figure, not for advice. */
const SHOULD_BE_TO_BORROW =
  /\bwhat\b[^,.?!]{0,40}\bshould\b(?![^,.?!]*\b(?:buy|purchase|invest|choose|pick)\b)[^,.?!]{0,40}\b(?:be|earn|have|make)\b[^,.?!]{0,20}\bto\s+(?:borrow|get|reach)\b/i;
/** So does "How much should they borrow at most?", but not "…to buy this house". */
const HOW_MUCH_SHOULD =
  /^\s*how (?:much|many)(?:\s+more)?\s+should\b(?![^,.?!]*\b(?:buy|purchase|invest)\b)[^,.?!]*/i;

export const asksForAdvice = (question: string) =>
  ADVICE.test(question.replace(HOW_MUCH_SHOULD, '').replace(SHOULD_BE_TO_BORROW, ''));

/** A result other than the loan amount. */
export type AskedFigure = 'repayment' | 'budget';
/** Stops at "if", so that "what if repayments rose?" is read as a change and not as the figure wanted. */
const ASKS_FOR = String.raw`\b(?:how|what|would|does|do|will|could)\b(?:(?!\bif\b)[^.?!,])*`;
const FIGURES: readonly [RegExp, AskedFigure][] = [
  [new RegExp(String.raw`${ASKS_FOR}\brepayments?\b`, 'i'), 'repayment'],
  [
    new RegExp(
      String.raw`${ASKS_FOR}\b(?:surplus|monthly budget|left (?:over )?(?:each|every|a|per) month)\b`,
      'i',
    ),
    'budget',
  ],
];
/** The figure a what-if wants to see, when it is not the loan amount. */
export const figureAskedFor = (question: string): AskedFigure | null =>
  FIGURES.find(([words]) => words.test(question))?.[1] ?? null;

export const asksAboutDeposit = (question: string) =>
  /\b(?:deposits?|down[\s-]?payments?|LVR|loan[\s-]to[\s-]value)\b/i.test(question);

/** A whole question, and not a reply such as "take-home" to one that still needed a detail. */
export const isCompleteQuestion = (question: string) =>
  /^\s*(?:why|what|which|how|who|when|can|could|would|will|is|are|do|does|show|explain|compare|tell)\b.*\s/i.test(
    question,
  );

/** Words that point to the question before: "and", "as well", "by $800 instead", "if it rose". */
const REFERS_BACK =
  /^\s*(?:and|but|so)\b|\b(?:also|too|as well|instead|then|another|on top|again|still|further|it|that|this|those|these)\b|\d\S*\s+more\b/i;

export const refersBack = (question: string) => REFERS_BACK.test(question);
