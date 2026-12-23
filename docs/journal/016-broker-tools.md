# 016 · 23 December 2026, IST · Tools for brokers, and a simpler assistant

**Goal** — The owner asked for three features, and for the weak points of an honest review of the project to be fixed.

**Result**

| Asked for | Built |
|---|---|
| "What must they earn to borrow $1 million?" | Works for net and gross income, rent, living expenses and card limits |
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
- **One question of memory, not the whole chat.** The page sends the last question and the details it ended with. Nothing is stored.
- **The model quotes its source.** It sends the words behind each change. The server finds those words and reads the number from them. Most of the old word lists are gone.
- **Undo is a new entry.** History is never rewritten. An old change can be undone only while the lender still has the rules it left behind.

**Found on the way**
- Some prompt edits for new questions broke four old ones. All were fixed by clearer rules and examples with different wording. The test questions were not copied into the prompt.
- The live release check looked for "Lender B" anywhere on the page. The first entry in the new history would have matched too and failed a release. It now looks at the lender's own card.
- On a 360px phone, "$1,095,000" broke across two lines in the comparison. All tests passed. It was found by looking at the screen.

**Changed expectation** — One review question, a divorce together with a new card limit, may now be calculated or asked about. Before, only calculating was accepted. Both are safe, but this makes that set slightly easier.

**Proof** — 364 API unit, 124 integration, 58 web unit and 45 browser tests. Real model on NVIDIA: 10/10 main, 26/26 held-out, 24/24 review, 17/18 broker and 14/14 lender descriptions. The miss asks a needless question and shows no wrong amount. Some browser tests timed out while the computer was out of memory. With two browsers at a time 43 passed in one run, and the other two passed three repeats. Working backwards agrees with a separate Python calculator for case 2.

**Not checked** — Safari, Firefox, a real phone, a screen reader, and the new prompt on OpenRouter.

## What this taught

Checks that list known phrases never end. Each new wording needs another rule, and the rules start to refuse good questions. It is better to ask the model for its evidence, then check the evidence. The server still does not trust the model, but it no longer has to understand English by itself.

**Question** — Why not let the model work out the required income? It would be a guess that looks exact. The calculator can prove its answer: one dollar less is not enough.

**To try** — Add the loan term to what can be worked backwards. Start at `SOLVABLE` in `work-backwards.ts`. Think first about whether a longer term always helps.

**For the next AI** — After any prompt change, run all four question sets, not only the one being fixed. Look at new screens at 360px before calling them done. Entries 001 to 015 were reworded on this date to remove coaching. The facts and AI-use lines in them are unchanged.

**AI use** — Claude Code wrote the code, tests, documents and this entry. The owner chose the features. The owner's review of the code is pending.

**Next** — Merge the pull request for describing a lender, then this one, then check the live site.
