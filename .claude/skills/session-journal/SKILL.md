---
name: session-journal
description: Record a meaningful LendingPro session, milestone, decision, debugging lesson or blocked handoff before ending work or compacting context.
---

Read the latest entry in docs/journal. Inspect the actual diff and checks. If Git is unavailable, use changed paths and recorded outputs. Create a new sequentially numbered Markdown entry in docs/journal using the structure below. Never erase earlier history. For a continuation of the same checkpoint, append a dated correction. Keep it short enough to read on resume.

# NNN · Date, time zone and outcome
- Goal and requirement IDs.
- Changes and paths. Explain what was simplified.
- Decision, rejected alternative and trade-off.
- Proof. Commands or manual steps, actual result and untested areas.
- What this taught. Explain one mechanism in plain English. Add a question worth asking with its answer, and one small thing to try.
- This is a log for tracking work and learning from it. Leave out advice on presenting the project.
- For the next AI. Name a concrete instruction, failed assumption or invariant for the next agent.
- AI use. Which tool proposed what, what was kept, revised or discarded, and what the human verified. Distinguish pending review.
- Risks and next smallest action, including a reproduction step for blockers.

Use only fictional examples. Exclude personal data, raw logs, secrets and private reasoning. Reopen the file, check the evidence, and report its path. Preserve useful AI disclosures for the README. If no meaningful work occurred, avoid empty entries.
