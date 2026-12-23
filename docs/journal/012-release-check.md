# 012 · 23 December 2026, IST · Release check

**Goal** — Check the finished release against the brief and the PRD, on the live site.

**Release** — Commit `aee7523` (PR #9) is live. Every pipeline step passed, including the browser checks and one real AI question. The previous release, PR #8, had failed because the API never started. The only setting that release added was the admin password. The API started once the minimum was lowered to 8 characters and spaces were allowed, so the password value was very likely the cause. The hosting logs were not checked.

| Requirement | Result | Evidence |
|---|---|---|
| F1 Inputs and errors | Pass | 20 unusual requests to the local API: 200 for valid extremes, a clear 400 for the rest |
| C1 Reference cases | Pass | All nine rows, in unit tests and over HTTP with seeded rules |
| C2 New lender without code | Pass | Integration tests, and by hand on the local app |
| U1 Comparison, desktop and phone | Pass | Live at 1440px and 360px. The accessibility scan is clean locally |
| S1 Save, reopen, edit | Pass | Live browser check in the pipeline. A second browser saw nothing |
| A1 Every figure from the calculator | Pass | The brief's four sample questions, asked on the live site |
| A2 Scope and failure | Pass | Advice and an unrelated question declined live. Outages tested with a scripted provider |
| A3 Two free providers | Pass | Scripted failover tests. Real failover seen during an evaluation |
| D1 Repository, Docker, CI/CD | Pass | Fresh clone test in entry 010, before the review fixes. Setup steps have not changed since |
| Optional goals | Pass | Evaluation set, AI call logs, lender rules screen and PDF |

**Security** — No keys or private files in Git history or in the live web code. The repository is private. On the live site, changing a rule without the password returned 401.

**Unverified** — Editing a lender on the live site with the real password. Safari, Firefox, a real phone and a screen reader. Setup on Windows or macOS.

**Known issue** — `npm audit` reports four high-severity issues, all in Prisma's command-line tool. The API does not load it.

## For you to learn

A setting can break a release as easily as code can. The API checks its settings when it starts and refuses to run with a bad one. Render then keeps the old version online, so visitors saw no outage. The cost was a release that waited 15 minutes and did not say why.

**Quick question to rehearse** — "How would you make that failure clearer?" One answer: check the settings before the release starts, or start with editing switched off and log a warning.

**AI use** — Claude Code ran these checks and wrote this entry. The owner's review of the code is pending.

**Left for the owner** — Confirm the deadline (48 or 72 hours), invite the named reviewers, record the video and submit the form.
