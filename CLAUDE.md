# LendingPro · Claude Code operating guide

This repository begins as a planning handoff. Only start implementation when the owner requests it. The assessment is a 4–6 hour engineering exercise. Aim for one small, explainable, deployed product. The applicant must be able to extend every line live.

## Start every session

1. Read [PRD.md](PRD.md) and the newest entry in [docs/journal](docs/journal). Check current files, git status and the remaining time. Preserve existing work. No build commands exist at handoff. Discover real commands from manifests once present.
2. Use the [workspace brief](docs/workspace.md) and [research](docs/research.md). The owner requires an original design. Use Quickli only for workflow inspiration. Follow the result-first design and review tasks in docs/workspace.md. Video access is optional for this handoff. The assignment controls all calculations. Keep research, assumptions and verified behaviour distinct.
3. Pick the next incomplete acceptance check. Read only the relevant guide below. State the outcome and how you'll prove it. Update a test before changing a rule or fixing a bug.
4. Work in small vertical slices. Use TypeScript throughout, one package manager and a lockfile. Prefer framework primitives. Explain significant dependencies. Never run a generator over this root that might replace the handoff.

| Work | Guide | Checkpoint |
|---|---|---|
| Rules, validation, rounding | [Calculation contract](docs/calculation.md) and [test vectors](docs/reference.csv) | /verify-borrowing |
| Persistence, HTTP, deployment | [Engineering](docs/engineering.md) | Fresh DB and API smoke test |
| UX | [Product](PRD.md) and [desktop and phone checks](docs/workspace.md) | Keyboard, phone and desktop |
| Tool use and evaluation | [Assistant](docs/assistant.md), [provider configuration and failover](docs/providers.md) and [eval cases](docs/evals.json) | /audit-assistant |
| Review and handover | [Delivery](docs/delivery.md) | /release-check |

## Invariants

- Only NestJS calculates. All paths use one pure function with DB-sourced rules. Never put a second formula in the web client, model, seed script or a test helper that generates its own expected results.
- Never trust client-sent results, tool arguments, model text or identifiers as proof of ownership. No real client data in demos. No secrets, request bodies, prompts or personal data in logs, screenshots, history or journals.
- A3 requires free-only OpenRouter and NVIDIA, two key slots each, app and provider rate limits, and automatic bounded failover. Every numerical response requires a native calculate_borrowing_power call on this turn. Never switch keys to evade a shared limit.
- Keep calculation, saving and reopening available when AI is offline. A model may propose an experiment. Only the user can persist it.
- Ship the smallest complete path before optional features. Avoid authentication projects, generic rules engines, extra infrastructure and speculative features. No public repository, pushes, paid resources or external actions without owner authority.
- Keep meaningful unsquashed commits with an intent line, rationale and relevant Lore trailers such as Tested and Not-tested. Never fabricate history or verification. Keep private assignment material out of public assets.

## Mandatory closeout

After each meaningful session, milestone, architectural decision, significant debugging discovery, failed attempt worth remembering, or before handing off/compacting, **run /session-journal**. If skills are unavailable, follow [.claude/skills/session-journal/SKILL.md](.claude/skills/session-journal/SKILL.md) manually. Do this even when blocked. Include a developer lesson and a separate instruction for the next AI. Check that the entry exists before claiming completion. A chat summary alone is insufficient. Report files changed, simplifications, evidence, outstanding risks and next action. Never claim the owner reviewed code they have not reviewed.
