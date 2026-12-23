# 018 · 24 December 2026, IST · A new question starts fresh

**Goal** — Release the fixes from entry 017 and check the live site. The owner approved the merge.

**Result** — The release passed. Live, all nine reference results match, the lender rules are unchanged, and no field is cut off from 360px to 1536px. The four sample questions from the brief were each answered within five seconds, but the third answer was not what a broker would expect.

**What happened** — "What if they paid off the car loan?" was followed by "How much would the limit change if the credit card limit dropped to $5,000?". The answer kept the paid-off loan, so it said +$120,000 instead of +$38,000. It did name both changes, but the second question had not asked for the first one.

**Cause** — The prompt says that a complete question is not a follow-up. The model marked this one as a follow-up anyway, and the server believed it.

**Fix** — The server now checks. A complete question that brings its own change or target loan starts from the details on screen, and the answer says so. It still continues when its words point back: "and", "as well", "instead", "it", "$500 more".

**Trade-off** — Someone who wants to add two changes together has to say so. Starting fresh is the safer mistake, because the screen shows the details it starts from.

**Proof** — A new integration test failed before the fix and passes now. All 436 API unit tests and all 39 assistant integration tests pass. With the real model, the four sample questions asked in a row now give the right third answer. The case is question B29 in the broker set.

**Not checked** — The full question sets with the real model.

## What this taught

Every earlier check asked the four sample questions one at a time, or did not read what the third answer had started from. A reviewer will ask them in a row. Test the order in which people use something, not only each part.

**Question** — Why not only improve the prompt? It already had the rule. A prompt is a request, and a check in code is a guarantee.

**To try** — Ask "What if rent rose by $500 a month?" and then "What if card limits dropped to $5,000?". Then ask the second one again with "as well" at the end. Compare the notes under the answers.

**For the next AI** — `refersBack` in `question.ts` is a short word list. Before adding to it, check that the model really marks the question as a follow-up. The list only decides when it does.

**AI use** — Claude Code found the fault, wrote the fix, tests and this entry. The owner answered five review questions about the code and proposed a change with a test, "Use a 30-year term", which is not merged. The owner's review of this fix is pending.

**Next** — Review and merge, then ask the four questions in a row on the live site.
