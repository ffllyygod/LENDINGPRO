---
name: verify-borrowing
description: Verify calculator, lender policy, precision and regression changes against the LendingPro reference cases.
---

Read docs/calculation.md and docs/reference.csv. Locate real project commands. Before implementation add a failing test for the affected behaviour. Keep expected values independent of production code.

1. Run all nine reference rows. Compare maximum, binding limit and repayment in cents. Inspect signed surplus and both caps when a row differs.
2. Check rate units, household floor, surplus, assessed annuity, DTI, flooring and actual repayment in that order. Never tune expected values to fix a failure.
3. Run boundary tests including zero interest, negative DTI, sub-thousand capacity, a tied lead, exact thousand and just below. Test the fourth lender through the data path if persistence exists.
4. Run relevant typecheck, lint, tests and build. Report exact failures or missing infrastructure. Record evidence via /session-journal.
