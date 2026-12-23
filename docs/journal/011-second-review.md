# 011 · 23 December 2026, IST · Second independent review and fixes

**Goal** — Have the lender rules screen, the PDF, security and the README reviewed by an agent that did not write them. Fix every real defect before submission.

**Result** — 12 defects, all fixed. None was a serious security hole.

| Found | Fixed by |
|---|---|
| After a conflict, saving again silently undid the other admin's change | The form now loads their version and says so |
| The page was stuck if the lender being edited had been removed | The form closes and says who is gone |
| Two admins changing different lenders sometimes got a 500 error | The lost race is now recognised in both forms Prisma reports |
| The PDF overlapped with six or more lenders | Four lenders to a table, then a new table |
| The assistant could explain the wrong lender when a key differed from a name | The model sees names only |
| The DTI limit could show $99,000.00 beside a maximum of $98,000 | Same rounding rule as the other limits |
| "Bank 24" was read as the amount 24 | Lender names are hidden before numbers are read |
| "6,1" was saved as 61% | A comma in a percentage is refused. "4500,50" is questioned in the client form too |
| Ctrl+P printed old results with no warning | The page is marked "Out of date" |
| The PDF said "1 people" and "1 years" | Fixed wording |
| A curly quote in the password looked like a lost connection, and a hidden character in a name looked like a database fault | Both get the right message |
| Saving had no limit | 30 saves a minute for each address |

**Proof** — 254 API unit, 101 integration, 27 web unit and 32 browser tests pass. The 11 new API tests failed before the fixes. The prompt changed, so both evaluations ran again with real models: 10/10 and 26/26 with prompt ask-3.

**Side effect** — The rounding fix changes the calculator version. Scenarios saved earlier will ask to be calculated again. Their saved amounts are unchanged.

## Admin password, changed by the owner

The first release of the admin screen did not start. The likely cause is that the saved password was shorter than the 16 characters the API asked for. That is not confirmed, because the hosting logs were not checked. The website kept running on the previous version.

The owner chose a shorter password, so the minimum is now 8. Entry 009 says length is the real protection. With 8 characters that is weaker, so wrong guesses are now also limited to 30 a minute across all visitors. **Trade-off** — someone guessing can lock the real admin out for up to a minute at a time.

## For you to learn

**The concurrency bug had a passing test.** That test made two admins edit the same lender. PostgreSQL then stops the second update while it runs, and Prisma reports that with its own code. With different lenders, both updates succeed and the clash appears only at commit, where Prisma passes on the raw PostgreSQL code 40001. A test for a race has to cover the different ways of losing it.

**Quick question to rehearse** — "Why is there one version number for all rules, not one for each lender?" Answer: a comparison uses every lender, so any change makes a result out of date. The cost is that two admins editing different lenders also conflict.

**Live exercise** — Allow edits to different lenders at the same time. Decide what the version should cover, then change the test `gives a clear conflict when two different lenders change at once`.

**For the next AI** — Do not put database keys in the prompt. Bump `PROMPT_VERSION` and rerun both evaluations after any prompt change.

**AI use** — A separate Claude agent did the review. Claude Code fixed the findings and wrote this entry. The owner asked for the fixes. The owner's review of the code is pending.

**Next** — Release, then the final check and the video script.
