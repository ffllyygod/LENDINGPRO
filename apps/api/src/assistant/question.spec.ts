import { describe, expect, it } from 'vitest';
import {
  asksForAdvice,
  hideLenderNames,
  numberMentions,
  saysCardBalancePaid,
  saysLoansCleared,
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

describe('phrases that change the meaning', () => {
  it.each([
    ['What if they paid off the car loan?', true],
    ['What if they paid the car loan off?', true],
    ['What if they had no debts?', true],
    ['What if the car loan was gone?', true],
    ['Does the car loan matter?', false],
    ['What if they closed their cards?', false],
  ])('loans cleared: %s', (question, expected) => {
    expect(saysLoansCleared(question)).toBe(expected);
  });

  it.each([
    ['What if they paid off their credit cards?', true],
    ['What if they paid off and closed their credit cards?', false],
    ['What if they paid off the car loan?', false],
    ['Reduce card limits to $5,000', false],
  ])('card balance paid: %s', (question, expected) => {
    expect(saysCardBalancePaid(question)).toBe(expected);
  });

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
  ])('advice: %s', (question, expected) => {
    expect(asksForAdvice(question)).toBe(expected);
  });
});
