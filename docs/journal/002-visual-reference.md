# 002 · 2026-12-23 UTC · Screenshot-informed handoff

**Goal** — Refine U1 and A1 using the owner's Quickli desktop screenshot.

**Changes** — Added docs/workspace.md and a local-only reference under docs/reference with a specific ignore rule. Updated START-HERE.md, CLAUDE.md, PRD.md and the research, engineering and delivery guides. The original journal entry remains a historical record.

**Decision** — Keep the form beside the lender table after calculation. Condense it only when opening chat on desktop. This preserves a clear view of all results without fitting three panels into the same width. Adopt one row per lender. Omit unrelated product tabs and applicant-level fields.

**Evidence** — Inspected the supplied 880 × 466 still. The Wistia recording remains unviewed. No implementation, rendered UI or visual similarity score exists. The current design can be used without waiting for a video.

**Developer learning** — Repayment and surplus are separate measures. Walk through which one belongs in the comparison and explain why positive surplus may leave DTI-bound capacity unchanged.

**AI learning** — Match the workflow with original styling. Never use screenshot names, brands, sample amounts or additional data requirements in the product. The still cannot establish refresh timing, mobile behaviour or chat interaction.

**AI use** — Codex revised the earlier default of auto-collapsing inputs based on the screenshot supplied by the owner. The owner has yet to review the revised specification.

**Next** — When implementation is requested, follow START-HERE.md. During UI work check editing, asking and mobile states against docs/workspace.md.
