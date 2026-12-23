---
name: release-check
description: Check the LendingPro take-home against the weighted rubric, deployed revision and submission requirements.
---

Read PRD.md and docs/delivery.md. Make a pass, fail or unverified list for F1 through D1. Use observed evidence.

- Rehearse clean setup, migrations, repeated seed, lint, typecheck, tests, production builds and container health. Never reset the owner's database.
- Run /verify-borrowing and /audit-assistant as appropriate. Check desktop and mobile, saved state after reload and separate browsers. Check deployed URL and CI revision when available.
- Compare README claims with results. Verify no private materials or keys are staged. Confirm recording length and access if available. Keep external sharing and submission under owner control.
- Separate release blockers from optional polish. Write a final /session-journal entry and report known omissions. Never convert an unverified check into a pass.
