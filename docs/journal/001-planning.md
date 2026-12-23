# 001 · 2026-12-23 UTC · Assessment and provisional design

**Goal** — Turn the seven-page assignment into a handoff for Claude Code. Documentation and test data only.

**Changes** — Root guide, PRD, project skills, research, calculation and engineering contracts, reference fixtures, assistant evaluation set and delivery plan. Restricted the scope to one broker workflow. Deferred optional admin and export work.

**Decision** — Propose a server-verified preview with unchanged rows visible. A single calculator makes both a numerical answer and its explanation independently checkable. Free-form model arithmetic would be difficult to audit.

**Evidence** — Read all seven pages with pdftotext. Checked nine lender results with independent decimal arithmetic and reviewed the card-limit and sole-loan variants. A second AI review confirmed numerical expectations and identified signed output ambiguity, since clarified. Read official Quickli guides. Wistia player, metadata and captions were unavailable. No application tests, live LLM evals, deployments or video review have run.

**What this taught** — A higher monthly surplus does not always raise borrowing capacity. Reducing card limits in case 2 moves B by $47,000 but the highest offer by only $38,000, because A and C stay at $935,000, their DTI limit, and B starts $9,000 below them.

**To try** — Change one lender rule, predict which limit moves, then check.

**AI learning** — Do not infer individual loan amounts from aggregate inputs. Check whether the user supplied revised totals. Use signed result fields even though inputs are nonnegative. Never attribute a design proposal to an unseen video.

**AI use** — Codex prepared the research summary, contracts, test data, workflows and delivery plan. The owner's personal review is pending. No human review or implementation is claimed.

**Next** — Obtain the requested recording as an MP4 or accessible copy, add timestamped observations to the research record and check the actual receipt deadline. When the owner authorises implementation, use the first prompt in START-HERE.md.
