---
name: audit-assistant
description: Check LendingPro tool calling, numerical evidence, scenario isolation, refusals and failure handling before release or after AI changes.
---

Use docs/assistant.md, docs/providers.md and docs/evals.json. Run the A3 routing matrix with fake responses and time. Verify shared cooldowns, credential replacement, both app and outbound limits, the overall deadline and free-only routing. A numerical answer on any route requires an actual calculate_borrowing_power invocation. Inspect the full path from prompt to rendered answer. Verify a successful native tool invocation for every numerical answer and exact agreement with Nest evidence. Check that no unsupported numbers or advice can surface.

Run controlled contract tests first. Sample the car payoff with its stated assumption, a part payment, a card balance payoff, unclear income, false premise, card-limit experiment, advice and unrelated prompt. Exercise missing credentials, timeout, invalid patch, stale reply and no-tool answer. Confirm the calculator and saved scenarios still work. Review redacted output only.

If configured and authorised, run the live eval suite separately. Report actual counts by mode, model and version. Distinguish semantic review from mechanical checks. Do not infer live quality from mocks. Record risks and outcomes via /session-journal.
