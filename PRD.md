# LendingPro · Product requirements

**Decision the screen supports** — For the same household, how much can each fictional lender offer under the supplied rules, what constrains it, and what changes under one explicit hypothetical?

**User** — A broker in a conversation with a property investor. They need a checkable explanation in seconds. Use Australian English and AUD. These estimates are illustrative. No approvals, recommendations, eligibility claims, real lender policy or credit decisions.

**Source** — Outsourced Pro Global, Full-Stack AI Engineer, dated 14 Dec 2026, pp. 1–7. The following IDs map the brief to observable outcomes. Proposed design choices can change with evidence.

## Required release

| ID / pages | Reviewer action | Acceptance |
|---|---|---|
| F1 · 2 | Enter one household, omit a required input or enter a negative | Ten validated fields with explicit units, default 30 years. Both UI and API identify offending fields. Preserve valid edits. |
| C1 · 3–6 | Run the three fixtures | All nine full triples match exactly. Breakdown includes signed surplus, expenses used, servicing and DTI. [Contract](docs/calculation.md) |
| C2 · 3 | Insert another valid lender using the same parameters | Next calculation, display and assistant include it without code changes. Seed twice without duplicates. |
| U1 · 4 | Compare case 2 on desktop and phone | Show every maximum, monthly repayment and binding limit together. A and C share highest. Expand details without losing the comparison. |
| S1 · 4 | Save a named result, reload, open, edit and recalculate | Inputs and results persist in PostgreSQL. Old result stays intact until explicit save. User can distinguish saved and draft states. |
| A1 · 4–5 | Ask why, change an input, ask about constraints | A real native calculate_borrowing_power tool call on every numerical turn, including explanations. NestJS executes all arithmetic and deltas. Visible, verifiable evidence. No silent edits. [AI tests](docs/assistant.md) |
| A2 · 4–5 | Ask for advice or unrelated content, simulate outage | Polite boundary, safe timeout/retry, no invented numbers. Other actions still work. No key exposure. |
| A3 · Owner requirement | Test free OpenRouter and NVIDIA routes with two keys each, rate limiting and automatic failover | Spare key for credential failure, next eligible provider for shared quota or outage. No paid routes. All fallback answers satisfy A1. [Environment and tests](docs/providers.md) |
| D1 · 1–2, 5–7 | Clone privately and use live link | Documented setup, migrations and seed, Jest or Vitest, backend Docker image, working GitHub Actions test/build/deploy and live app. [Submission](docs/delivery.md) |

## Interaction design

Follow the [original workspace brief](docs/workspace.md) for layout, responsive behaviour and visual checks. Open directly on a working calculator. Short heading, scenario name/status, Saved scenarios and a clearly labelled sample picker. Default to an empty household with term prefilled. Offer the three synthetic cases by descriptive names. A sample must never overwrite saved data. Confirm before replacing dirty work.

1. **Enter** — Group household and income, commitments, then loan term. Keep monthly and annual units visible after entry. Label credit limits distinctly from balances. Use keyboard-friendly numeric fields and visible focus. Inline error plus summary linked to first invalid field. One Calculate action. Keep the form available for changes.
2. **Compare** — After calculation lead with the highest estimate and all tied leaders above the editable inputs. On wide screens use a stable column per lender with aligned rows for maximum, actual monthly repayment and constraint. Give each lender a labelled breakdown toggle. Put assessment rate beside actual rate in details. Explain DTI on first use. Mark all positive leaders with text. If all zero, say no capacity and explain each cause.
3. **Inspect** — Show declared versus policy minimum and which won, rent counted, card commitment, repayments, surplus and both limits. Use a phrase like “DTI sets the cap even though the monthly surplus supports more.” Derive from server reason codes. Do not imply the highest capacity is the best deal.
4. **Explore** — Opening “Ask about this scenario” condenses inputs into an editable summary and places chat beside the still-visible comparison on desktop. Example prompts use current data. Return an inline preview with changed fields, before/after, signed change including unchanged rows and limit labels. Discard without mutation. Optional “Use as draft” copies only validated inputs then recalculates. Save is separate.
5. **Return** — Saved list shows name and updated time, with an empty state. Open the exact snapshot. Edit visibly marks results stale and disables chat/save until recalculated. Ignore late responses for older revisions. Preserve draft on network errors, allow retry without duplicate writes.

At 360px keep all three maxima visible together in a compact summary (one row per lender with short labels). Stack details and chat below. Long currency strings may wrap or use a labelled scroll region for detail only. No page overflow. Check 200% zoom, keyboard order, contrast, screen-reader table headers, polite status updates, reduced motion and focus return on closing panels. Never encode status only by colour.

## Priorities

Correct amounts first, then a clear reason for each amount, then extras. The app should hold up when someone changes a value and questions the explanation.

- **First** — Case 2 card-limit experiment. A and C gain monthly surplus but zero additional capacity. B gains $47,000 and becomes the leader. Show the before/after constraints and why unchanged results matter. This reuses required data.
- **Second** — An evidence link from each assistant response opens the same breakdown used in the comparison. Preserve original rule values on reopen. A stale answer must never attach to new inputs.
- **Optional goals in the brief** — Runnable evaluation, per-call metrics, PDF and lender administration. All four are built.
- **Added beyond the brief** — Pay periods, a lender described in plain English, working backwards from a target loan, follow-up questions, undo for lender rules, and comparing two saved scenarios.
- **Exclude** — Loan application workflow, bank integrations, tax estimates, document ingestion, vector search, autonomous recommendations and real client onboarding. No proprietary branding or recreated Quickli screens.

A release is ready only after the [delivery checklist](docs/delivery.md) is run. Report omissions honestly.
