# 016 · 23 December 2026, IST · Tools for brokers, and a simpler assistant

**Goal** — The owner asked for three features, and for the weak points of an honest review of the project to be fixed.

**Result**

| Asked for | Built |
|---|---|
| "What must they earn to borrow $1 million?" | Works for net and gross income, rent, living expenses and card limits. The chat suggests three of these questions |
| Rule history with undo | Every change to a lender is listed. An admin can undo one |
| Compare two saved scenarios | Amounts, differences and the details that differ, side by side |
| The chat had no memory | A follow-up continues from the last question |
| Wording checks had grown too large | The number reader went from 373 to 239 lines, and accepts more natural questions |
| No warning for unlikely income | Take-home pay above gross pay is pointed out, but still calculated |
| Long files and documents | The README is about a third shorter, two large components were split, and old plans were replaced by documents that describe the code |
| Journals read like interview coaching | They are now a work and learning log |

**Decisions**
- **No second formula for working backwards.** It tries whole-dollar amounts in the real calculator and halves the range each time, about 30 tries. A reversed formula would be faster, but it could disagree with the screen after someone changes a rule.
- **Net and gross income are solved separately.** Net income sets the monthly budget, and gross income sets the DTI limit. The calculator has no tax rules to link them, so the answer says so.
- **A short memory.** The API returns what the next question may continue from, and the page sends it back. Nothing is stored. Older questions give meaning, such as the target loan, but never a new amount.
- **The model quotes its source.** It sends the words behind each change. The server finds those words and reads the number from them. Most of the old word lists are gone.
- **Undo is a new entry.** History is never rewritten. An old change can be undone only while the lender still has the rules it left behind.

**Found on the way**
- Some prompt edits for new questions broke four old ones. All were fixed by clearer rules and examples with different wording. The test questions were not copied into the prompt.
- The live release check looked for "Lender B" anywhere on the page. The first entry in the new history would have matched too and failed a release. It now looks at the lender's own card.
- On a 360px phone, "$1,095,000" broke across two lines in the comparison. All tests passed. It was found by looking at the screen.

**Bugs a second look found**

A separate review of the finished code, the tests on GitHub and a new run of the real AI found these. All are fixed, with tests.

| What the user would see | Cause |
|---|---|
| "Rent rose by $500", then "by $800 instead", gave $1,300 | Every follow-up added to the one before |
| "Pay rose by $1,000 and cards dropped to $5,000", then "take-home", ignored the cards | Only the reply was checked for unused numbers, not the question it answered |
| The third question in a row forgot the $1 million | Only one question was sent back |
| "Which one, to or by?" was asked again after a clear answer | The answer was never read |
| "Database unavailable" when two admins saved together | The new second read of the rules hid the real cause. It showed up in one test run on GitHub, and not in the local runs |
| A removed lender could not come back after another was added | The new lender took its key |
| "They stopped paying $2,000 rent" lowered rental income | The model chose the wrong detail, and nothing checked who pays the rent |
| "What does DTI mean?" was answered about interest rates | The model chose the wrong topic. The server now reads the term from the question |
| A keyboard user could not scroll the longer list of suggestions while the results were out of date | All its buttons are disabled then, so nothing in it could take focus. The accessibility test found it |

**Changed expectation** — One review question, a divorce together with a new card limit, may now be calculated or asked about. Before, only calculating was accepted. Both are safe, but this makes that set slightly easier.

**Proof** — 383 API unit, 129 integration, 57 web unit and 45 browser tests. Last complete runs with a real model on NVIDIA, prompt `ask-6`: 10/10 main, 26/26 held-out, 23/24 review, 18/21 broker and 14/14 lender descriptions. Two broker misses were refusals by the free services. One asks a needless question. The review miss, about DTI, is now fixed in code. Some browser tests timed out while the computer was out of memory. With two browsers at a time 43 passed in one run, and the other two passed three repeats. Working backwards agrees with a separate Python calculator for case 2.

**Not checked** — The broker and review sets in full after the last small changes. Two new questions have no score, though one of them, about rent, was answered in the app. Safari, Firefox, a real phone, a screen reader, and the new prompt on OpenRouter.

**A limit reached by testing** — Many runs in one day used up the free allowance. OpenRouter refused for the rest of the day and NVIDIA for about a minute at a time. The assistant said it was unavailable, as designed. Slower runs after a rest were refused too, after three and seven correct answers, so testing stopped there.

## What this taught

Checks that list known phrases never end. Each new wording needs another rule, and the rules start to refuse good questions. It is better to ask the model for its evidence, then check the evidence. The server still does not trust the model, but it no longer has to understand English by itself.

**Question** — Why not let the model work out the required income? It would be a guess that looks exact. The calculator can prove its answer: one dollar less is not enough.

**To try** — Add the loan term to what can be worked backwards. Start at `SOLVABLE` in `work-backwards.ts`. Think first about whether a longer term always helps.

**Question** — Why did 364 tests miss these? Each test asked one question, or one follow-up with the right answer. Nobody had tested a third question, a change of mind, or half an answer.

**For the next AI** — After any prompt change, run all four question sets, not only the one being fixed. Look at new screens at 360px before calling them done. Do not repeat full runs without a reason, because the free allowance may be shared with the live site. Entries 001 to 015 were reworded on this date to remove coaching. The facts and AI-use lines in them are unchanged.

**AI use** — Claude Code wrote the code, tests, documents and this entry. The owner chose the features. The owner's review of the code is pending.

**Next** — Merge this pull request, then check the live site.
