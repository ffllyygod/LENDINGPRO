# Implementation decisions for Claude Code

These are proposed defaults. Keep them proportionate to the timebox. Record departures in the journal. Prefer the simplest design the applicant can defend live.

## Boundaries

- One repository, simple npm workspaces for apps/web (Next.js, React, Tailwind) and apps/api (NestJS REST, Prisma, PostgreSQL). Keep framework-compatible versions pinned. No extra build orchestrator. Share transport types only when beneficial. Use a runtime validation mechanism on the server even if types are shared.
- Nest modules for lenders, calculations, scenarios, assistant. Lender repository loads a validated ordered rule set in one query. Calculation service accepts immutable inputs and rules and maps the pure function. Scenario service persists validated snapshots. Assistant service accepts only a bounded tool request and calls the same calculation service. The assistant module owns [rate limiting and automatic provider failover](providers.md). Keep these concerns out of the calculator. No domain decisions in controllers or React.
- One responsive page plus saved scenario drawer. Follow the [workspace states](workspace.md). Use one results component across editing and asking, keep focus predictable and preserve the selected evidence. Local component state is sufficient. Separate draft, current calculation and optional preview. Use request IDs or abort signals to discard stale results. Avoid calls on every keystroke.

## Minimum data model

**Lender** — stable unique key, display name, four integer basis-point fields and three minimum amounts from the [contract](calculation.md), decimal DTI multiple, updated timestamp. Require nonnegative amounts/rates, 0–10000 for shares, positive DTI and reasonable finite rate bounds. Use database checks where practical. Commit Prisma schema, generated SQL migrations and repeatable seed. Insert missing rows by unique key without overwriting later manual changes. No A/B/C switch. A fourth same-shape row must work. Invalid or absent configuration should yield a clear service error, never a partial ranking.

**Scenario** — opaque id, anonymous owner identifier, trimmed name (1–80), schema version, integer revision, created/updated timestamps, JSONB inputs, rule snapshot and calculated results. Index owner + updated time. Store decimal strings in JSON and validate snapshot shape on read. Snapshotting is a deliberate trade for reproducibility with tiny data. No chat transcript needed. One atomic write per save. Reopening reads stored data. Explicit recalculation uses current rules and labels any change. A changed rule set between calculation and save must cause refresh or reconfirmation, never a silent substituted result.

**Demo isolation** — Same-origin web and API via proxy if practical. Issue a random high-entropy opaque browser cookie (HttpOnly, Secure in production, SameSite, expiry). Store only its digest for ownership. Scope every read, list and update to that owner. Enforce trusted origin on mutations. Provide sample data without login. Explain to reviewers that saved scenarios are browser-specific and clearing cookies loses access. Use fictional data only. This is limited demo isolation. Production would require verified identities, access control and retention policy.

## REST sketch

All bodies are JSON. Use the exact ten keys in the dictionary. For a small stateless design let the server return a rulesVersion derived from the complete ordered rules and an engine version. A version token detects stale data, it conveys no authority. Never accept browser-calculated figures.

| Route | Request | Success |
|---|---|---|
| POST /api/calculations | inputs | 200 normalized inputs, rulesVersion, lender results, leader keys |
| POST /api/scenarios | name, inputs, rulesVersion | 201 stored snapshot after server recheck and calculation |
| GET /api/scenarios | current cookie | 200 scoped summaries newest first |
| GET /api/scenarios/:id | current cookie | 200 owned snapshot |
| PUT /api/scenarios/:id | name, inputs, rulesVersion, revision | 200 recomputed snapshot with revision incremented atomically |
| POST /api/assistant | question, inputs, rulesVersion, client request ID | 200 validated answer kind, evidence and optional preview |
| GET /api/health | no financial payload | readiness including DB, independent of LLM |

Each result has key, display name, maximum, monthlyRepayment, limit, tie and reason flags, actual and assessment rates, floor, declared and used expenses, counted rent, card cost, repayments, signed surplus, servicing limit, raw and usable DTI. Return server-computed deltas and leaders in previews. Share formatted units across UI and evidence. Keep full precision until decisions are complete.

400 for invalid fields with stable field paths, 404 for absent or unowned scenarios, 409 for changed revision or rules, 429 for throttling, 503 for unavailable dependencies, 504 for deadline exceeded. Keep errors safe and actionable. No stack traces. On a stale saved snapshot allow reading it, then require recalculation before current-policy chat. No silent writes or automatic retries of saves. Prevent duplicate submits. Never cache financial responses publicly.

## Integration checkpoints

1. From empty PostgreSQL apply committed migrations, seed twice, verify three rows. Add a synthetic fourth row in an isolated test DB, observe it through REST, UI and tool. Change a rule, prove the old snapshot remains readable and old-version save fails.
2. Make a save in browser A. Reload and reopen. Edit, recalculate, save, refresh. Browser B sees no A data, including a direct lookup or update. Two-tab stale save gets a conflict and keeps edits.
3. Send malformed input directly to each write path. Attempt to supply fake results or a different owner. Expect rejection. Exercise stale assistant responses and failure of each dependency separately.
4. Test the production container from a clean build with real migrations and a bounded readiness check. Never run destructive schema resets against hosted data. Check keys are absent from browser assets, captured responses and logs without printing any secret.
