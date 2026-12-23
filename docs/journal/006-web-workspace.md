# 006 · 2026-12-23 IST · Web workspace and saved scenarios

**Goal** — F1, U1 and S1. Milestone 3, built before hosting because the hosting accounts were not ready.

**Changes** — `apps/web` (one page: form, comparison, working, saved list), `apps/api/src/scenarios`, `e2e`, a browser-test job in CI.

**Decision** — The owner asked for a modern, minimal look that a client can follow. This replaces the ivory paper and serif headline in `docs/workspace.md`. The layout order from that brief stays: answer, comparison, reasons, then inputs. One visual idea carries the page: each lender works out two limits and uses the lower one, so the lower bar is solid.

**Simplified** — No component library and no state library. The scenario name and Save sit below the results, so the answer comes first on a phone.

**Proof** — 44 API integration tests, 16 web unit tests and 13 browser tests pass on production builds. Checked by eye at 360, 768, 1024 and 1280px, at 200% zoom and with a temporary fourth lender. The automated accessibility scan is clean in the states it covers. Not tested: a real screen reader, Safari, Firefox and real phones.

**What this taught** — Two tabs can hold the same scenario. Each save sends the `revision` it started from, and one SQL statement checks and increases it, so only one tab can win.

**To try** — Remove `revision` from the `where` in `ScenarioService.update` and predict which test fails.

**AI learning** — A browser test failed once and then passed. Repeating it 12 times gave 5 failures and exposed a race in the test: a button behind the dialog had the same name. Repeat a flaky test before trusting a pass. Hosted database settings had also been pasted into `apps/api/.env`, where they overrode the local database. They now live in the ignored `apps/api/.env.neon`.

**AI use** — Claude Code wrote the code and tests and reviewed its own screenshots. Discarded: a bar animation that could briefly show a wrong length, and a layout based on screen width that made four lenders overlap. The owner's review is pending.

**Next** — Hosting on Neon, Render and Vercel, then the assistant.
