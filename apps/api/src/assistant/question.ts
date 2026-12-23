import { Decimal } from 'decimal.js';
import type { PayPeriod } from '../contracts.ts';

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
  /** "other" covers quarters, "twice a month" and anything else that cannot be converted safely. */
  period: PayPeriod | 'other' | null;
  /** A loan term given in months, such as "360 months". */
  inMonths: boolean;
  /** Written with a minus sign, or as "negative $500". */
  negative: boolean;
  /** "Could they borrow $1m?" names a goal, not a change. */
  isGoal: boolean;
  /** "Do not change it to $5,000." */
  negated: boolean;
  /** An everyday word such as "one of them", which is probably not an amount. */
  isLoose: boolean;
  /** The part of the question it belongs to. */
  clause: string;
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
const ANOTHER_CHILD =
  /\b(?:a|an|another|extra)\s+(?:new\s+|extra\s+|third\s+|second\s+)?(?:child|kid|baby|dependant|dependent)\b/i;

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
/** "Could they borrow $1m?" names a goal, not a change. */
const GOAL_BEFORE =
  /\b(?:gets?|reach(?:es)?|borrow(?:ing)?|afford|qualify|offers?|lends?)\b(?:\s+(?:up|to|for|over|above|at least))*\s+(?:an?\s+)?$/i;

const CLAUSE_BREAK = /[,;:?!.]\s|\s(?:and|but|then|while|as well as)\s/gi;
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

const NOT_CHANGED =
  /\b(?:do\s+not|don['\u2019]?t|never|without|instead\s+of)\s+(?:chang|touch|set|mov|alter|adjust|reduc|increas|rais|lower|cut|drop)\w*/i;

/** Splits a question into its separate thoughts. */
export const clausesOf = (question: string) => question.split(CLAUSE_BREAK);

const clauseAround = (text: string, index: number): string => {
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
    const isGoal = !percent && GOAL_BEFORE.test(before);
    const isTarget = TARGET_BEFORE.test(before) && !isGoal;
    mentions.push({
      value,
      percent,
      isAmount,
      meaning: isDifference ? 'difference' : isTarget ? 'target' : null,
      direction: directionOf(clause) ?? (isNewDebt ? 'up' : null),
      period: periodOf(after, clause),
      inMonths,
      negative: /(?:^|[\s($])[-−]\$?$|\b(?:negative|minus)\s+$/i.test(before),
      isGoal,
      negated: NOT_CHANGED.test(clause),
      isLoose: isWord && !percent && !isAmount && !isDifference && !countsPeople && !countsYears,
      clause,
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

  const implied = (value: number, percent: boolean, direction: 'up' | 'down') =>
    mentions.push({
      value: new Decimal(value),
      percent,
      isAmount: false,
      meaning: 'difference',
      direction,
      period: null,
      inMonths: false,
      negative: false,
      isGoal: false,
      negated: false,
      isLoose: false,
      clause: '',
    });
  if (ANOTHER_CHILD.test(question)) implied(1, false, 'up');
  if (/\btwins\b/i.test(question)) implied(2, false, 'up');
  if (/\b(?:halv(?:e|es|ed|ing)|(?:by|in) half)\b/i.test(question)) implied(50, true, 'down');
  if (/\bdoubl(?:e|es|ed|ing)\b/i.test(question)) implied(100, true, 'up');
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

const LOAN = /\b(?:loans?|debts?|car|mortgage|hecs|help debt)\b/i;
const CLEARED =
  /\b(?:pa(?:y|ys|id|ying)\b.{0,40}?\b(?:off|out)|clear(?:s|ed|ing)?|settle[ds]?|eliminate[ds]?|get(?:ting)? rid of|got rid of|remove[ds]?|gone|finish(?:ed)?|without|no longer|no|zero|nothing)\b/i;
const CARD_PAID =
  /\b(?:paid|paying|clear(?:s|ed|ing)?|settle[ds]?|pays?\s+(?:\$?[\d,.]+k?\s+)?(?:off|down|out))\b(?:(?!\b(?:kept|keep\w*|leav\w+)\b)[^.?!])*\bcards?\b|\bcards?\b[^.?!]*\b(?:paid|cleared|settled)\b/i;
const CARD_DEBT =
  /\bcards?\s+(?:balances?|debts?|bills?)\b|\b(?:owe[ds]?|owing|balances?)\s+on\s+(?:\w+\s+){0,3}cards?\b/i;
const CARD_CLOSED = /\b(?:clos\w+|cancel\w*|cut\w* up)\b/i;
const CARD_RESIZED = /\b(?:cut\w*|reduc\w*|lower\w*|drop\w*|halv\w*|rais\w*|increas\w*)\b/i;

/** True when the question says a loan ends, rather than only mentioning one. */
export const saysLoansCleared = (question: string) =>
  LOAN.test(question) && (CLEARED.test(question) || /\$?\b0\b/.test(question));

const PAID_OFF =
  /\bpa(?:y|ys|id|ying)\b.{0,40}?\b(?:off|out)\b|\b(?:clear(?:s|ed|ing)?|settle[ds]?|eliminate[ds]?|rid of|gone|finish(?:ed)?)\b/i;
/**
 * "Loan repayments fell to $0" is one part of a loan, as in a payment holiday.
 * Only "paid off" or "no car loan" ends the whole loan.
 */
export function namesOneLoanPart(question: string): 'repaymentsMonthly' | 'loanBalances' | null {
  if (PAID_OFF.test(question)) return null;
  const zeroPart = clausesOf(question).filter(
    (clause) => NONE.test(clause) || /(?<![\d.,])\$?0\b/.test(clause),
  );
  const repayments = zeroPart.some((clause) => /\b(?:repay\w*|payments?|instal\w*)\b/i.test(clause));
  const balances = zeroPart.some((clause) => /\bbalances?\b|\bow(?:e|es|ed|ing)\b/i.test(clause));
  if (repayments === balances) return null;
  return repayments ? 'repaymentsMonthly' : 'loanBalances';
}

/** Paying a card balance changes nothing: lenders count the limit. */
export const saysCardBalancePaid = (question: string) =>
  !/\blimits?\b/i.test(question) &&
  !CARD_CLOSED.test(question) &&
  (CARD_DEBT.test(question) || (CARD_PAID.test(question) && !CARD_RESIZED.test(question)));

/** "Closed one of their cards" or "cancelled a $5,000 card" leaves others open. */
export const saysSomeCards = (question: string) =>
  /(?<!\b(?:without|have|has|had)\s)\b(?:one|an?|some|two|half|either|\$?\d[\d,.]*k?)\s+(?:of\s+)?(?:(?:the|their|his|her)\s+)?(?:(?!and\b)\S+\s+){0,2}cards?\b/i.test(
    question,
  );

const LOAN_KEPT =
  /\b(?:kept?|keep\w*|except|excluding|not|leav\w+|left|still\s+(?:had|have|ow\w+))\b[^.?!]{0,30}\b(?:loans?|debts?|mortgage|hecs|balances?)\b|\b(?:loans?|debts?|balances?)\s+(?:\w+\s+)?(?:stay\w*|remain\w*|unchanged)\b|\b(?:also|another|other|second)\b[^.?!]{0,20}\b(?:loans?|debts?|mortgage)\b/i;
const LOAN_PART =
  /\b(?:half|part|some|most)\b.{0,12}\b(?:loans?|debts?|mortgage)\b|\bpart(?:ly|ially)\b|\b(?:one|two|either)\s+of\s+(?:\w+\s+){0,3}(?:loans|debts)\b/i;
/** Only some of the debt ends, so clearing every loan would be wrong. */
export const saysPartOfLoans = (question: string) => LOAN_KEPT.test(question) || LOAN_PART.test(question);

/** The question covers every loan, so nothing has to be assumed about others. */
export const saysEveryLoan = (question: string) =>
  /\b(?:loans|debts|debt[\s-]free|no\s+debt|only\s+(?:existing\s+|other\s+)?(?:loan|debt))\b/i.test(question);

export const mentionsLoan = (text: string) => LOAN.test(text);

/** Rent here is income. Rent the client pays is a living expense. */
export const saysRentPaid = (question: string) =>
  /\bpa(?:y|ys|id|ying)\b(?!\s+off)(?:(?!\band\b|,\s)[^.?!]){0,30}\brent\b/i.test(question) &&
  !/\btenants?\b/i.test(question);

/** "Could they borrow $1m?" Returns the amount, or null when it asks something else. */
export function borrowingGoal(question: string, mentions: readonly NumberMention[]): Decimal | null {
  const amounts = mentions.filter(
    (mention) =>
      (mention.isAmount || mention.value.gte(10_000)) && !mention.percent && mention.period === null,
  );
  const asks =
    /\b(?:can|could|would|will|which|do|does)\b.*\b(?:borrow(?:ing power)?|get|reach|afford|lend|offer|qualify)\b/i.test(
      question,
    );
  return asks && amounts.length === 1 && amounts[0]!.meaning !== 'difference' ? amounts[0]!.value : null;
}

const NONE =
  /\b(?:zero|no(?!\s+(?:chang|lender|bank))|none|nothing|without|clos(?:e|es|ed|ing)|cancel\w*|remov\w+|eliminat\w+|rid of|stop\w*|los(?:e|es|t|ing)|sell\w*|sold|gone)\b/i;
export const saysNone = (text: string) => NONE.test(text);

/** Parts of a client's details that a question can end without giving a number. */
const ENDED = {
  cardLimits:
    /\b(?:no|zero|without|clos(?:e|es|ed|ing)|cancel\w*|rid of)\s+(?:\S+\s+){0,3}?cards?\b(?!\s+(?:chang|balance))/i,
  rentMonthly:
    /\b(?:no|zero|without|los(?:e|es|t|ing)|stop\w*|sell\w*|sold)\s+(?:\S+\s+){0,3}?(?:rent\w*|tenants?|investment propert\w+)\b(?!\s+chang)/i,
  dependants: /\b(?:no|zero|without)\s+(?:\S+\s+){0,2}?(?:kids?|child(?:ren)?|dependants?|dependents?)\b/i,
  livingMonthly:
    /\b(?:no|without|stop\w*)\s+(?:\S+\s+){0,2}?(?:childcare|school)\b|\b(?:childcare|school)\b[^.?!]{0,20}\b(?:stop\w*|end\w*|finish\w*)\b/i,
} as const;
export const endedFields = (question: string) =>
  (Object.keys(ENDED) as (keyof typeof ENDED)[]).filter((field) => ENDED[field].test(question));
/** True when the question ends a loan in words, such as "pay off the car loan". */
export const endsLoan = (question: string) =>
  clausesOf(question).some((clause) => LOAN.test(clause) && PAID_OFF.test(clause));

/**
 * Things that happen to a household and change its figures without saying how.
 * They are asked about, because leaving them out would answer another question.
 */
const EVENTS = [
  [
    'who_applies',
    /\b(?:divorc\w*|separate[ds]?|separating|separation|split(?:ting)? up|broke up|marr(?:y|ied|ies|iage)|widow\w*)\b/i,
  ],
  [
    'income_event',
    /\b(?:retir(?:e|es|ed|ing|ement)|redundan\w*|unemploy\w*|laid off|(?:maternity|paternity|parental)(?:\s+leave)?|los(?:e|es|t|ing)\s+(?:\w+\s+){0,2}jobs?|(?:stop\w*|quits?|quitting)\s+(?:work\w*|\w+\s+jobs?))\b/i,
  ],
  [
    'one_off',
    /\b(?:one[\s-]?off|once[\s-]off|one[\s-]time|bonus(?:es)?|tax refund|inherit\w*|lump sum|windfall|lotter\w+|lotto|deposit|savings)\b/i,
  ],
] as const;
export type LifeEvent = (typeof EVENTS)[number][0];
export const lifeEvents = (question: string): LifeEvent[] =>
  EVENTS.filter(([, words]) => words.test(question)).map(([event]) => event);

const IDEA_OF_CHANGE =
  /\b(?:what if|if|suppose|say|chang\w*|increas\w*|decreas\w*|reduc\w*|drop\w*|rais\w*|ris(?:e|es)|lower\w*|cut\w*|add\w*)\b/i;
/** A what-if about the client, which must never be answered with unchanged figures. */
export const isHypothetical = (question: string) =>
  /\bwhat if\b|\bwhat happens (?:if|when)\b|\b(?:suppose|imagine|assuming)\b|\bif (?:they|he|she|we|the clients?|my clients?|their|his|her|one|both|rent\w*|net|gross|income|cards?|credit|the (?:car|loan|cards?|credit|rent|term))\b(?! (?:want|need)\w*)/i.test(
    question,
  );
export const soundsLikeChange = (question: string) => IDEA_OF_CHANGE.test(question);

/** A second check for advice, in case the model misses it. */
const ADVICE =
  /\b(?:should|ought)\b(?!\s+lender).{0,60}\b(?:buy|purchase|invest|take|choose|pick|go|apply|sign|refinance|sell|borrow)\b|\b(?:recommend|advise|your advice|good (?:idea|choice|investment|time)|worth (?:it|buying)|best (?:lender|loan|option) for)\b/i;
export const asksForAdvice = (question: string) =>
  // "How much should they borrow at most?" asks for a figure. "…to buy this house" asks for advice.
  ADVICE.test(
    question.replace(
      /^\s*how (?:much|many)(?:\s+more)?\s+should\b(?![^,.?!]*\b(?:buy|purchase|invest)\b)[^,.?!]*/i,
      '',
    ),
  );

/** "What does DTI mean?" */
export const asksForMeaning = (question: string) =>
  /\bwhat(?:['\u2019]?s|\s+(?:is|are|does|do))\b.*\b(?:mean|stand for)\b|^\s*what(?:['\u2019]?s|\s+(?:is|are))\s+(?:a\s+|an\s+|the\s+)?(?:dti|debt[\s-]to[\s-]income|servicing|(?:test|assessment)\s+rate|buffer)\b/i.test(
    question,
  );
