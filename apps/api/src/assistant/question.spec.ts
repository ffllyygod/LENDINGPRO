import { describe, expect, it } from 'vitest';
import {
  asksAboutDeposit,
  asksForAdvice,
  clauseAround,
  figureAskedFor,
  hideLenderNames,
  isCompleteQuestion,
  numberMentions,
  refersBack,
  termIn,
} from './question.ts';

const read = (question: string) =>
  numberMentions(question).map(({ value, percent, meaning, direction, period }) => [
    `${value.toFixed()}${percent ? '%' : ''}`,
    meaning,
    direction,
    period,
  ]);

describe('hideLenderNames', () => {
  const names = ['Lender B', 'Lender B Plus', 'Bank 24', 'Cards & Co.', 'A'];
  it.each([
    ['Why is Lender B Plus lower than lender b?', 'Why is the bank lower than the bank?'],
    ['What if limits dropped to $24 for Bank 24?', 'What if limits dropped to $24 for the bank?'],
    ['Is Bank 240 or Lender Bee here?', 'Is Bank 240 or Lender Bee here?'],
    ['Why does Cards & Co. offer less?', 'Why does the bank offer less?'],
    ['Explain Lender B\u2019s result with a $500 raise', 'Explain the bank\u2019s result with a $500 raise'],
  ])('reads %j as %j', (question, expected) => {
    expect(hideLenderNames(question, names)).toBe(expected);
  });
});

describe('numberMentions', () => {
  it.each([
    ['drop card limits to $5,000', [['5000', 'target', 'down', null]]],
    ['drop card limits by $5,000', [['5000', 'difference', 'down', null]]],
    ['cards at 5k', [['5000', 'target', null, null]]],
    ['a balance of $1.2m', [['1200000', 'target', null, null]]],
    ['$2 million gross', [['2000000', null, null, null]]],
    ['net income up 10%', [['10%', 'difference', 'up', null]]],
    ['rent rises 7.5 per cent', [['7.5%', 'difference', 'up', null]]],
    ['$300 more rent a month', [['300', 'difference', 'up', 'month']]],
    ['rent of $300 a week', [['300', 'target', null, 'week']]],
    ['gross income of $180,000 per year', [['180000', 'target', null, 'year']]],
    ['$500 a month less', [['500', 'difference', 'down', 'month']]],
    ['a loan over 25 years', [['25', null, null, null]]],
    ['cut by five grand', [['5000', 'difference', 'down', null]]],
    ['up by ten percent', [['10%', 'difference', 'up', null]]],
    ['two more kids', [['2', 'difference', 'up', null]]],
    ['they have another baby', [['1', 'difference', 'up', null]]],
    ['halve the card limits', [['50%', 'difference', 'down', null]]],
    ['nothing numeric here', []],
  ])('%s', (question, expected) => {
    expect(read(question)).toEqual(expected);
  });

  it('keeps the wording of each part of a longer question separate', () => {
    expect(read('Raise rent by $200 a month, and cut cards from $15,000 to $5,000?')).toEqual([
      ['200', 'difference', 'up', 'month'],
      ['15000', null, 'down', null],
      ['5000', 'target', 'down', null],
    ]);
  });
});

describe('asksForAdvice', () => {
  it.each([
    ['Should my client buy this property?', true],
    ['Which lender do you recommend?', true],
    ['Is it a good idea to go with B?', true],
    ['Why does Lender C offer more?', false],
    ['Which lender offers the most?', false],
    ['How much should the repayments be?', false],
    ['How much should they borrow at most?', false],
    ['Should they borrow the maximum?', true],
    ['How much should we borrow to buy this investment property?', true],
    ['How much more should the client be able to borrow if card limits go to $5,000?', false],
    ['How much can they borrow, and which lender should they choose?', true],
    ['Why should Lender B go lower than Lender A?', false],
    ['What should their income be to borrow $1 million?', false],
    ['What should card limits be to borrow $950,000?', false],
    ['What net income should the client have to borrow $1 million?', false],
    ['If they should lose the rent, how much could they borrow?', false],
    ['What should their income be to borrow $1 million, and should they buy now?', true],
    ['Should they spend $1,000,000 to buy it?', true],
    ['What should they do to choose a lender?', true],
  ])('advice: %s', (question, expected) => {
    expect(asksForAdvice(question)).toBe(expected);
  });
});

it.each([
  ['What does DTI mean?', 'debt_to_income'],
  ['Explain the assessment rate', 'interest_rate'],
  ['What is a card limit?', undefined],
])('finds the term in "%s"', (question, topic) => {
  expect(termIn(question)).toBe(topic);
});

describe('clauseAround', () => {
  const clauseOf = (question: string) => clauseAround(question, question.search(/\d+%/));
  it.each([
    ['What if net and gross income both rose 10%?', 'What if net and gross income both rose 10%?'],
    ['What if net income and gross income rose 10%?', 'What if net income and gross income rose 10%?'],
    ['If rent and living expenses both rose 10%', 'If rent and living expenses both rose 10%'],
    ['Say both rent and expenses rose 10%', 'Say both rent and expenses rose 10%'],
    ['Net income doubled and gross rose 10%', 'gross rose 10%'],
    ['Expenses fall and net and gross both rose 10%', 'net and gross both rose 10%'],
  ])('keeps details together when they share an amount: %s', (question, clause) => {
    expect(clauseOf(question)).toBe(clause);
  });
});

it.each([
  ['How much would the monthly repayment with Lender B change if the loan term was 25 years?', 'repayment'],
  ['If the term was 25 years, what would the repayment be?', 'repayment'],
  ['Would repayments go up if the loan term was 25 years?', 'repayment'],
  ['What would be left each month if rent rose by $500?', 'budget'],
  ['How would their monthly surplus change if they closed their cards?', 'budget'],
  ['How much would the limit change if loan repayments rose by $200?', null],
  ['What if they had no car repayments?', null],
  ['What if card limits dropped to $5,000?', null],
])('finds the figure that "%s" asks for', (question, figure) => {
  expect(figureAskedFor(question)).toBe(figure);
});

it.each([
  ['They have a $200,000 deposit. Can they buy a $1.1 million house?', true],
  ['Can they buy a $1.1m house with 20% down payment?', true],
  ['What if card limits dropped to $5,000?', false],
])('notices a deposit in "%s"', (question, expected) => {
  expect(asksAboutDeposit(question)).toBe(expected);
});

it.each([
  ['Which matters more here, the rent haircut or the living expense floor?', true],
  ['Why is Lender B lower?', true],
  ['Take-home', false],
  ['Yes, net income', false],
  ['And for Lender B?', false],
])('knows whether "%s" is complete by itself', (question, expected) => {
  expect(isCompleteQuestion(question)).toBe(expected);
});

it.each([
  ['How much would the limit change if the credit card limit dropped to $5,000?', false],
  ['What if rent rose by $500 and card limits dropped to $5,000?', false],
  ['How much more could they borrow if they closed their cards?', false],
  ['And if rent rose by $500 a month?', true],
  ['What if rent rose by $500 a month as well?', true],
  ['What if it rose by $800?', true],
  ['What if rent rose by $800 instead?', true],
  ['What if they earned $500 more?', true],
])('knows whether a question points to the one before it: %s', (question, expected) => {
  expect(refersBack(question)).toBe(expected);
});
