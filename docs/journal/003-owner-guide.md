# 003 · 2026-12-23 UTC · Study notes and original design

**Goal** — Write private study notes on the architecture and create an independent UI direction for U1 and A1.

**Changes** — Added study notes, which stay out of the repository. Updated CLAUDE.md, PRD.md, docs/research.md and docs/workspace.md.

**Decision** — Supersede entry 002's split-pane layout. Start with the household form, then show a financial report above the inputs. Group the original, preview and signed changes by lender. The additional headline duplicates one value to answer the broker's first question immediately.

**Proof and limitations** — Checked the study figures against the reference CSV and evaluation cases. No application, rendered UI or comparative usability study exists. Verify the proposed improvements using the tasks in docs/workspace.md.

**What this taught** — A tool can run correctly with the wrong change. “To $5,000” and “by $5,000” give different answers, and a change for one lender is not the change in the highest amount.

**AI learning** — Future visual work should start with the original workspace brief. Retain only the comparison workflow from Quickli. Use the latest owner instruction over earlier journal entries.

**AI use** — Codex drafted the study notes and the revised design. The owner's review is pending.

**Next** — Work through case 2 by hand and draw the system from memory. Link the notes to real code and tests as each milestone lands.
