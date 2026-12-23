import { type Answer, EMPTY } from './answer.ts';
import type { NumberMention } from './question.ts';
import type { ClarifyReason } from './resolve-changes.ts';
import type { RespondReason } from './tools.ts';
import { money } from './wording.ts';

/** Replies that need no calculation: a question back to the user, or a polite no. */
export function clarify(
  reason: ClarifyReason | 'one_question' | 'unknown_lender' | 'repayment_amount',
  mentions: readonly NumberMention[],
  detail?: string,
): Answer {
  const reply = (answer: string, suggestions: string[] = []): Answer => ({
    ...EMPTY,
    kind: 'clarify',
    answer: [answer],
    suggestions,
  });
  switch (reason) {
    case 'income_type_unclear': {
      const change = mentions.find((mention) => mention.isAmount || mention.percent);
      const way = change?.direction === 'down' ? 'falls' : 'rises';
      const by = change && change.meaning !== 'target' ? change : null;
      const suggestions = by?.percent
        ? [
            `What if net income ${way} by ${by.value.toFixed()}%?`,
            `What if gross income ${way} by ${by.value.toFixed()}%?`,
            `What if net and gross income both ${way.slice(0, -1)} by ${by.value.toFixed()}%?`,
          ]
        : by && by.period !== 'other'
          ? by.period === 'month'
            ? [`What if net income ${way} by ${money(by.value)} a month?`]
            : [`What if gross income ${way} by ${money(by.value)} a year?`]
          : [];
      return reply(
        'Is that net income (take-home, a month), gross income (before tax, a year) or both? ' +
          'It matters: net income sets the monthly budget, and gross income sets the debt-to-income (DTI) limit.',
        suggestions,
      );
    }
    case 'period_unclear':
      return reply('Please give that as an amount a week, a fortnight, a month or a year.');
    case 'whole_years':
      return reply('The calculator uses whole years. What loan term should I test, in years?', [
        'What if the loan term was 25 years?',
      ]);
    case 'negative_amount':
      return reply(
        'Amounts can’t be negative. Give the new amount, or say how much it falls by, such as "expenses fall by $500 a month".',
      );
    case 'household_unclear':
      return reply(
        'That changes who is applying, and probably their income and expenses too. Say whether one or two people are applying, and give any new amounts.',
        ['What if only one of them applied?'],
      );
    case 'income_event':
      return reply(
        'That changes income, but I can’t guess the new amount. Tell me the new net income a month and gross income a year.',
      );
    case 'one_off_money':
      return reply(
        'This estimate counts regular income only, so a one-off amount or savings don’t change it. If the extra income is regular, tell me the new net income a month and gross income a year.',
      );
    case 'repayment_amount':
      return reply('I can show the repayment on each lender’s maximum, but not on another loan amount.', [
        'How is the monthly repayment worked out?',
      ]);
    case 'to_or_by':
      return reply(
        'Is that the new amount, or the size of the change? For example, "to $5,000" or "by $5,000".',
      );
    case 'card_balance':
      return reply(
        'Paying off a card doesn’t change these results. Lenders count the card’s limit, not what is owed on it. Closing the card or lowering its limit would.',
        ['What if they closed all their credit cards?'],
      );
    case 'part_of_cards':
      return reply(
        'Which card limits would be left? The calculator uses the total across all cards, so tell me the new total or how much it falls by.',
        ['What if card limits dropped by $5,000?'],
      );
    case 'part_of_loan':
      return reply(
        'Is every loan fully paid off, or only part of the debt? If something is still owed, tell me the new total balance and the new monthly repayments.',
      );
    case 'part_unmatched':
      return reply(
        `I couldn’t work out ${detail ? `“${detail}”` : 'part of that'}, so I haven’t calculated anything. Which detail does it change, and to what amount?`,
        ['What if card limits dropped to $5,000?', 'What if rental income rose by $500 a month?'],
      );
    case 'target_unclear':
      return reply('How much would they like to borrow? I can work out the income that needs.', [
        'What must they earn to borrow $1 million?',
      ]);
    case 'not_solvable':
      return reply(
        'I can work backwards to income, rent, living expenses or card limits. For anything else, test an amount and see what it does.',
        ['What must they earn to borrow $1 million?', 'What if the loan term was 25 years?'],
      );
    case 'percent_of_zero':
      return reply(
        'That amount is $0 now, so a percentage makes no difference. Give the new amount instead.',
      );
    case 'rent_paid':
      return reply(
        'Rental income here is rent the client receives from an investment property. Rent they pay is part of living expenses, so tell me the new monthly living expenses instead.',
      );
    case 'no_loans':
      return reply('There are no existing loans in the client details, so there is nothing to pay off.');
    case 'not_allowed':
      return reply(
        `I can’t test that change. ${detail ?? 'The new amount is outside what the calculator accepts'}.`,
      );
    case 'one_question':
      return reply('Please ask about one change or one question at a time.');
    case 'unknown_lender':
      return reply(`I only have ${detail ?? 'the lenders on screen'}. Which one do you mean?`);
    case 'change_unclear':
      return reply(
        'I couldn’t match that to a change I can test. Name the detail and the amount, as in these examples.',
        ['What if card limits dropped to $5,000?', 'What if rental income rose by $500 a month?'],
      );
  }
}

const FACTUAL_QUESTIONS = [
  'Why do the lenders offer different amounts?',
  'What is holding this client back most?',
];

export function decline(
  reason: Extract<RespondReason, 'personal_advice' | 'unrelated' | 'lender_rules'> | 'deposit',
): Answer {
  const text = {
    personal_advice:
      'I can’t advise on whether to buy, borrow or choose a lender. I can explain these estimates, compare the lenders or test a change to the client’s details.',
    unrelated:
      'I can only help with this borrowing estimate: why the amounts are what they are, how the lenders differ, and what a change would do.',
    lender_rules:
      'I can’t change interest rates or lender rules here. I can test a change to the client’s own details, such as income, expenses, loans, cards or the loan term.',
    deposit:
      'This works out the loan only, so it doesn’t use a deposit or a purchase price. Take the deposit off the price, then ask about the loan that is left, such as “Could they borrow $900,000?”',
  }[reason];
  return { ...EMPTY, kind: 'decline', answer: [text], suggestions: FACTUAL_QUESTIONS };
}
