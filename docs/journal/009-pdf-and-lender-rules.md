# 009 · 23 December 2026, IST · Client PDF and lender rules screen

**Goal** — The last two optional goals in the brief: export a comparison as a PDF, and an admin screen to add or edit lender rules. The plan had left the admin screen out, because a public one needs access control. The owner asked for it, so it has a password.

**The assistant is live** — The release of PR #6 passed every step. The pipeline asked the live assistant one real question and got the right answer. I then asked three questions from the brief on the live site, and all three were answered correctly.

## Client PDF

"Print or save PDF" opens the browser's print window. A print-only page replaces the app and shows every lender's result, the working and the details used.

**Rejected** — A PDF library. It would mean a second layout to maintain for the same page. **Trade-off** — The user takes one extra step in the print window.

## Lender rules

| Decision | Why |
|---|---|
| Rules are public, changes need a password | A reviewer can see the rules but cannot break the reference results for everyone |
| The server checks the password on every change | Hiding a button is not protection. Anyone can call an API directly |
| The password stays in memory, never in a cookie or storage | Nothing is left behind in the browser, and another site cannot make the browser send it |
| At least 16 characters, checked at startup | This is the real protection against guessing. The limit of 10 wrong tries a minute relies on an address that can be faked |
| Editing is off when no password is set | Forgetting a setting must not open the door |
| Each save names the rules version it was based on | If two admins save together, one succeeds and the other is told |
| Lender names allow only simple characters | Names go into the AI's instructions, so they could carry an instruction of their own |

**Found while building** — The seed used to add any missing lender on every release, so a removed lender would have returned. It now fills only an empty table. The assistant also matched "Lender D" by its internal key, which can differ from its name after a removal. It now matches the name.

**Proof** — 248 API unit, 91 integration, 20 web unit and 28 browser tests pass. By hand, on my machine: added a fourth lender, saw an open calculator refuse to save old results, recalculated with four columns, asked the AI about the new lender, then removed it.

**Not tested** — Saving a real edit on the live site. PDF output in Safari and Firefox.

**Simplified** — One shared password, no user accounts, and no screen for past changes. Each change is written to the server log with the action and the lender, but not who made it.

## For you to learn

Two people editing the same record is a race. Reading the version and then writing is not enough, because both can read before either writes. The check and the write run in one serializable transaction, so PostgreSQL makes one of them fail. See `change()` in `lender.service.ts`.

**Live exercise** — Add a rule such as a maximum loan amount for each lender. You will touch the Prisma schema and a migration, `lender-rules.ts`, `calculate.ts`, `lender-input.schema.ts` and `lender-draft.ts`. Write the failing calculator test first.

**For the next AI** — Browser tests share one database, so they must not change lender rules. They use scripted replies. The integration tests cover the real changes.

**AI use** — Claude Code wrote the code, tests and this entry. The owner chose to include the admin screen. The owner's review is pending.

**Next** — Set `ADMIN_PASSWORD` in Render, release, then write the README and test it from a fresh clone.
