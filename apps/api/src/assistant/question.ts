import { Decimal } from 'decimal.js';

/**
 * Reads the numbers in a question without any AI. The model's proposed change
 * is only accepted if it agrees with what is found here.
 */
export interface NumberMention {
  value: Decimal;
  percent: boolean;
  /** Written as money or in thousands, so it is clearly an amount. */
  isAmount: boolean;
  /** "to 5,000" is a target. "by 5,000" or "5,000 more" is a difference. */
  meaning: 'target' | 'difference' | null;
  direction: 'up' | 'down' | null;
  period: 'week' | 'month' | 'year' | null;
}

const NUMBER =
  /(\$\s?)?(?<![\w.])(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)(?:\s?(k|thousand|grand|m|mil|million)\b)?(\s?(?:%|per\s?cent\b))?/gi;
const WORD_NUMBERS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const NUMBER_WORD = new RegExp(
  `\\b(${WORD_NUMBERS.join('|')})\\b(?:\\s(thousand|grand|million)\\b)?(\\s?(?:%|per\\s?cent\\b))?`,
  'gi',
);
const ANOTHER_CHILD =
  /\b(?:a|an|another|extra)\s+(?:new\s+|extra\s+|third\s+|second\s+)?(?:child|kid|baby|dependant|dependent)\b/i;

const UP =
  /\b(?:increas\w*|ris(?:e|es|en|ing)|rose|rais\w*|grow\w*|grew|up|add\w*|more|extra|another|higher|gains?|gained|doubl\w*)\b/i;
const DOWN =
  /\b(?:decreas\w*|reduc\w*|drop\w*|fall\w*|fell|cut\w*|lower\w*|less|fewer|down|los(?:e|es|t|ing)|halv\w*|shrink\w*)\b/i;

const TARGET_BEFORE =
  /\b(?:to|at|of|is|was|were|be|equals?|becomes?|became)\s+(?:only\s+|just\s+|about\s+|around\s+|exactly\s+)?$/i;
const DIFFERENCE_BEFORE =
  /\b(?:by|extra|another|additional|up|down|add(?:ed|s)?|rises?|rose|risen|increase[ds]?|raise[ds]?|drop(?:s|ped)?|falls?|fell|cut|reduced?|decrease[ds]?|lower(?:ed)?|los(?:e|es|t))\s+(?:an?\s+)?(?:extra\s+|additional\s+)?(?:about\s+|around\s+)?$/i;
const DIFFERENCE_AFTER =
  /^\s*(?:(?:a|per|each|every)\s+(?:week|fortnight|month|year)\s+)?(?:more|extra|less|fewer|higher|lower|increase|rise|raise|cut|reduction|drop)\b/i;

const PERIOD_AFTER =
  /^\s*(?:(?:a|an|per|each|every|\/)\s*(week|fortnight|month|year|annum)\b|(weekly|fortnightly|monthly|yearly|annually)\b|(p\.?a\b|p\.?m\b|p\.?w\b))/i;
const PERIOD_IN_CLAUSE: [RegExp, NonNullable<NumberMention['period']>][] = [
  [/\b(?:weekly|fortnightly)\b/i, 'week'],
  [/\b(?:yearly|annual(?:ly)?)\b/i, 'year'],
  [/\bmonthly\b/i, 'month'],
];

const factorOf = (scale: string | undefined) => {
  if (!scale) return 1;
  return /^m/i.test(scale) ? 1_000_000 : 1_000;
};

const clauseAround = (text: string, index: number): { text: string; start: number } => {
  let start = 0;
  // A comma inside 5,000 is not a break, so a break needs a following space.
  for (const match of text.matchAll(/[,;:?!.]\s|\s(?:and|but|then|while)\s/gi)) {
    const end = match.index + match[0].length;
    if (end > index) return { text: text.slice(start, match.index), start };
    start = end;
  }
  return { text: text.slice(start), start };
};

function periodOf(after: string, clause: string): NumberMention['period'] {
  const found = PERIOD_AFTER.exec(after);
  const word = (found?.[1] ?? found?.[2] ?? found?.[3])?.toLowerCase().replace('.', '');
  if (word) {
    if (/^(?:week|fortnight|pw)/.test(word)) return 'week';
    return /^(?:month|pm)/.test(word) ? 'month' : 'year';
  }
  return PERIOD_IN_CLAUSE.find(([pattern]) => pattern.test(clause))?.[1] ?? null;
}

const directionOf = (clause: string): NumberMention['direction'] => {
  const up = UP.test(clause);
  const down = DOWN.test(clause);
  if (up === down) return null;
  return up ? 'up' : 'down';
};

export function numberMentions(question: string): NumberMention[] {
  const mentions: NumberMention[] = [];
  const add = (index: number, length: number, value: Decimal, percent: boolean, isAmount: boolean) => {
    const before = question.slice(0, index);
    const after = question.slice(index + length);
    const clause = clauseAround(question, index).text;
    const isDifference = DIFFERENCE_AFTER.test(after) || DIFFERENCE_BEFORE.test(before);
    mentions.push({
      value,
      percent,
      isAmount,
      meaning: isDifference ? 'difference' : TARGET_BEFORE.test(before) ? 'target' : null,
      direction: directionOf(clause),
      period: periodOf(after, clause),
    });
  };

  for (const match of question.matchAll(NUMBER)) {
    const [text, dollar, digits, scale, percent] = match;
    const value = new Decimal(digits!.replaceAll(',', '')).times(factorOf(scale));
    add(match.index, text.length, value, Boolean(percent), !percent && Boolean(dollar ?? scale));
  }
  for (const match of question.matchAll(NUMBER_WORD)) {
    const [text, word, scale, percent] = match;
    const value = new Decimal(WORD_NUMBERS.indexOf(word!.toLowerCase()) + 1).times(factorOf(scale));
    add(match.index, text.length, value, Boolean(percent), !percent && Boolean(scale));
  }

  const implied = (value: number, percent: boolean, direction: 'up' | 'down') =>
    mentions.push({
      value: new Decimal(value),
      percent,
      isAmount: false,
      meaning: 'difference',
      direction,
      period: null,
    });
  if (ANOTHER_CHILD.test(question)) implied(1, false, 'up');
  if (/\b(?:halv(?:e|es|ed|ing)|(?:by|in) half)\b/i.test(question)) implied(50, true, 'down');
  if (/\bdoubl(?:e|es|ed|ing)\b/i.test(question)) implied(100, true, 'up');
  return mentions;
}

const LOAN = /\b(?:loans?|debts?|car|mortgage|hecs|help debt)\b/i;
const CLEARED =
  /\b(?:pa(?:y|ys|id|ying)\b.{0,40}?\b(?:off|out)|clear(?:s|ed|ing)?|settle[ds]?|eliminate[ds]?|get(?:ting)? rid of|got rid of|remove[ds]?|gone|finish(?:ed)?|without|no longer|no|zero|nothing)\b/i;
const CARD_PAID =
  /\b(?:pa(?:y|ys|id|ying)(?:\s+off)?|clear(?:s|ed|ing)?)\s+(?:off\s+)?(?:the\s+|their\s+|all\s+|his\s+|her\s+|any\s+)*(?:credit\s+)?cards?\b/i;

/** True when the question says a loan ends, rather than only mentioning one. */
export const saysLoansCleared = (question: string) =>
  LOAN.test(question) && (CLEARED.test(question) || /\$?\b0\b/.test(question));

/** Paying a card balance changes nothing: lenders count the limit. */
export const saysCardBalancePaid = (question: string) =>
  CARD_PAID.test(question) && !/\b(?:limits?|clos\w+|cancel\w*|cut\w* up)\b/i.test(question);

export const saysNone = (question: string) =>
  /\b(?:zero|no|none|nothing|without|clos\w+|cancel\w*|remov\w+|eliminat\w+|rid of|clear\w*|stop\w*|los(?:e|es|t|ing)|gone|pa(?:y|id|ying)\s+off)\b/i.test(
    question,
  );

const IDEA_OF_CHANGE =
  /\b(?:what if|if|suppose|say|chang\w*|increas\w*|decreas\w*|reduc\w*|drop\w*|rais\w*|ris(?:e|es)|lower\w*|cut\w*|add\w*)\b/i;
export const soundsLikeChange = (question: string) => IDEA_OF_CHANGE.test(question);

/** A second check for advice, in case the model misses it. */
const ADVICE =
  /\b(?:should|ought)\b.{0,60}\b(?:buy|purchase|invest|take|choose|pick|go|apply|sign|refinance|sell|borrow)\b|\b(?:recommend|advise|your advice|good (?:idea|choice|investment|time)|worth (?:it|buying)|best (?:lender|loan|option) for)\b/i;
export const asksForAdvice = (question: string) =>
  ADVICE.test(question) && !/^\s*how (?:much|many)\b/i.test(question);
