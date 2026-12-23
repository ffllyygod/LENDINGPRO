# Ask about this scenario

**Invariant** — Every numerical answer is supported by a successful `calculate_borrowing_power` call on that turn. All amounts, comparisons and differences come from NestJS. The model can propose a change. It can never save or edit a scenario.

This describes the code as built. The first plan is in this file's Git history.

## One question, step by step

1. **Ask.** The model gets the question, the lender names and the names of the inputs. It never gets the client's figures or database keys. It must call one of two tools.
2. **Propose.** `calculate_borrowing_power` takes a question type, a topic, lender names and changes. Each change has a field, an operation, a number, and the exact words it came from. `respond_without_numbers` takes only a reason, and the API owns the wording.
3. **Check.** `resolve-changes.ts` finds the quoted words in the question and reads the number, its unit, and "to" or "by" from them. A proposal that does not match becomes a question to the user.
4. **Account for every number.** A number in the question must be used, already be on screen, or be pointed out. Otherwise the assistant asks.
5. **Calculate and answer.** The same calculator runs with the same rules, before and after. `answer.ts` writes the sentences from its results.

## What it can do

| Question | Behaviour |
|---|---|
| "What if card limits dropped to $5,000?" | Recalculates and shows each lender's change. The scenario changes only if the user presses **Use these details** |
| "And for Lender B?" | Continues from the last question. The API returns what the next question may continue from, and the page sends it back. No chat is stored |
| "What if cards dropped to $5,000?", asked after another what-if | Starts again from the details on screen and says so. A complete question continues from the last one only if its words point back, such as "and", "as well" or "it" |
| "And if it rose by $800 instead?" | A new amount for the same detail replaces the earlier one. It is added only if the words say so, such as "another" or "on top". The answer says what was kept or replaced |
| "Take-home" or "both", after being asked net or gross | Uses the amounts from the question that was waiting. Anything else in that question is used, asked about or pointed out |
| "What must they earn to borrow $1 million?", "How low must card limits be to borrow $950,000?" | `work-backwards.ts` tries whole-dollar amounts in the real calculator, halving the range each time. It can solve for net and gross income, rent, living expenses and card limits |
| "How would the repayment change over 25 years?" | Gives the repayment first, then the loan amounts. The same goes for what is left each month |
| "Can they buy a $1.1 million house with a $200,000 deposit?" | Says that a deposit is not part of this, and to ask about the loan that is left |
| "What is holding them back most?" | Names each lender's limit, then tests up to five fixed changes |
| "They paid off the car loan" | Clears repayments and balances, and states the assumption that it is the only loan |
| "They paid off the credit card" | Explains that lenders count the limit, not the balance |
| "What if school fees end?" | Asks for the new living expenses. One cost that ends does not make them zero |
| "They stopped paying rent" | Asks for the new living expenses, because the calculator only knows rent they receive |
| "They got divorced" | Asks what changed, because the effect on income is unknown |
| "Which lender should they choose?" | Declined by the model, and again by a fixed check if the model misses it |

Weekly, fortnightly and yearly amounts are converted as in the form, and the answer shows the conversion.

## Limits and failure

10 questions a minute per browser, 20 per address and 15 requests a minute per provider. A question has 15 seconds, and each attempt 7. A reply without a valid tool call is asked for once more, then sent to the [next provider](providers.md). If nothing works, the chat says so and keeps the question. The calculator and saved scenarios do not depend on it.

## Evaluation

`npm run eval` asks the ten questions in [evals.json](evals.json). Add `-- held-out`, `-- review` or `-- broker` for the other sets. Set `EVAL_GAP_SECONDS=20` if the free service refuses.

| Set | Contents |
|---|---|
| [evals-held-out.json](evals-held-out.json) | 26 questions written before the prompt was tuned |
| [evals-review.json](evals-review.json) | 24 questions that two reviews found answered badly |
| [evals-broker.json](evals-broker.json) | 30 follow-ups, target loans and everyday wordings |

Expected amounts come from [reference.csv](reference.csv) and a separate Python calculator. The score checks the type of answer, the changes and every amount, not the wording. An unavailable provider counts as a failure. After any change to the prompt or tools, raise `PROMPT_VERSION` and run every set again.

One expectation was relaxed after a run. "What if they got divorced and the card limit fell to $5,000?" may now be calculated for one applicant or asked about, because both are safe.

CI uses a scripted provider. That tests our handling of replies, not how well a model understands questions.
