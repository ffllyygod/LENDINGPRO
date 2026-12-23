# 005 · 2026-12-23 IST · Calculator core works over HTTP

**Goal** — C1, C2 and the API half of F1. Milestone 1 of the approved build plan.

**Changes** — `apps/api` (calculator, input schema, lender table, health check, Dockerfile), `docker-compose.yml`, CI, pull request template. Planning proposals simplified: no signed session secret, no shared package (the web app will import types only).

**Decision** — One pure function takes inputs and one rule. It keeps full precision and rounds only its outputs. Prisma stays on 7.10.1 because `prisma` and `@prisma/client` have different latest major versions.

**Proof** — 78 unit tests and 9 integration tests pass. All nine reference rows match, both directly and through HTTP with seeded rules. Five deliberate faults in the calculator were each caught. The container ran case 2, returned 503 while its database was stopped, then recovered. Not tested: hosting, web UI, AI.

**What this taught** — A database CHECK and the Zod schema both guard lender rules. Zod gives a clear error in our code. CHECK protects the table from any other tool.

**To try** — Insert lender D with SQL, predict case 2 for it, then call `POST /api/calculations`.

**AI learning** — `prisma migrate reset` refuses to run under an AI agent without the owner's explicit consent. Do not work around it. Tests use `migrate deploy` on a database whose name must end in `_test`, then clean their own rows. Ports 5432–5434 belong to other projects.

**AI use** — Claude Code wrote all code in this milestone from the owner's specification. The owner's review is pending.

**Blocker met** — The disk was full. With the owner's approval, only the npm download cache was deleted (25 GB).

**Next** — Owner reviews the pull request. Then hosting: Neon, Render, Vercel.

**Correction, same day** — An independent AI review of the pull request found no wrong amount but seven defects. All are fixed: 92 unit and 24 integration tests now pass. The main lesson: 78 green tests did not check eight of the breakdown figures, because the assertions used `toMatchObject` on chosen fields. One full `toEqual` now covers them. The first fix for displayed limits (always round down) contradicted `docs/reference.csv`, so the fix changed, not the expected values.
