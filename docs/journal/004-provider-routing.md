# 004 · 2026-12-23 UTC · Free-tier AI availability

**Goal** — Preserve PDF A1 native calculator calls and A2 failure isolation. Add owner requirement A3 for two OpenRouter and two NVIDIA key slots, throttling and automatic fallback.

**Changes** — Added docs/providers.md. Linked it from PRD.md, CLAUDE.md, START-HERE.md, docs/assistant.md, docs/engineering.md, docs/delivery.md and the audit-assistant skill. One assistant module owns routing. No implementation or secrets added.

**Decision** — Keep one verified tool turn and local rendering. A revoked credential can switch to its spare. Shared quota exhaustion moves to another eligible provider. Extra OpenRouter keys do not multiply free capacity.

**Evidence** — Rechecked PDF p. 4 and official provider materials linked in the guide. No live credentials, models, rate limits or deployments tested. Proposed application limits are configurable defaults.

**Developer learning** — Distinguish an incoming session limit from upstream 429 and key-specific authentication failure. Explain why each produces a different trace.

**AI learning** — Keep the same validated baseline and native tool requirement across providers. Never log secrets or claim a model is tool-capable from its ID alone.

**Next** — During authorised implementation create placeholder-only configuration, then run the controlled A3 matrix and a separate synthetic tool smoke test per enabled route. Verify free entitlement and allowed use before live deployment.
