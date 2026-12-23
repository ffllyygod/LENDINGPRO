# 013 · 23 December 2026, IST · Pay periods, lender link and new colours

**Goal** — The owner asked for amounts by the week or other periods, a way to reach the lender rules from the calculator, and better colours.

**Result**

| Asked for | Built |
|---|---|
| Expenses per week or another period | A dropdown on net income, gross income, rent, living expenses and loan repayments: week, fortnight, month or year |
| A way to the lender rules | A bar on every page with Calculator and Lender rules. The password box moved to the top of the rules page |
| Better colour and layout | Deep green with gold. Gold marks only the highest offer, and the shorter bar in the logo |

**Decisions**
- The API converts, not the browser. The browser sends "$1,000 a week" and the API returns $4,333.33 a month. The form shows that figure after calculating.
- Conversion goes through a full year: 52 weeks or 26 fortnights, divided by 12. Multiplying a week by four would undercount expenses by about 8%.
- The typed amount is saved too, so a scenario reopens as "$1,000 a week". Older saved scenarios still open, because the new part is optional.
- Going to the rules page and back keeps the form and results in memory. They are never written to browser storage, because they are client details. If the rules changed meanwhile, the page asks for a new calculation.

**Bug avoided** — A weekly amount decides the monthly one. So after "what if rent rose by $500 a month?", the old weekly rent would have overwritten the answer. The server now forgets the weekly amount once a change replaces it. A test covers this, and the real assistant was asked the same question.

**Bug found by looking** — The wider fields pushed the phone page 35px too wide. The form grid now shrinks to fit.

**Proof** — 272 API unit, 103 integration, 30 web unit and 36 browser tests pass, including the accessibility scans on the new colours. Case 2 typed in weeks and years gives the reference results.

**Not checked** — Safari, Firefox, a real phone and a screen reader. The model evaluations were not run again, because the prompt and tools did not change.

## For you to learn

Validation and conversion are separate steps. The converter runs first and leaves a bad amount alone, so the existing rules report it on the right field in the same words. Without that, "-5 a week" would need its own set of error messages.

**Quick question to rehearse** — "Why not convert in the browser?" There would be two places that do sums, and they could disagree. The tests of the API would no longer cover what the user sees.

**Left for the owner** — Say why you wanted pay periods and the new colours, in your own words. Practise the video again, because the screens look different now.

**For the next AI** — `enteredAs` always wins over the matching amount. Code that changes one of those five amounts must also remove its `enteredAs` entry, as `resolve-changes.ts` does.
