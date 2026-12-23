# 007 · 2026-12-23 IST · Deploy pipeline

**Goal** — Milestone 2. Every merge to `main` that passes its checks goes live on Neon, Render and Vercel.

**Changes** — A `deploy` job in `.github/workflows/ci.yml`, `@smoke` tags on three browser tests, and `.vercel` excluded from lint.

**Decision** — The order is database, API, web, then a browser check on the public site. The API step waits for `/api/health` to report the exact commit, because the old version keeps answering while the new one builds. The deploy hook and tokens exist only as GitHub secrets.

**Simplified** — No staging site and no automatic rollback. A failed step stops the release. Migrations therefore have to work with the previous API version.

**Proof** — The workflow passes actionlint. The Vercel production build ran locally with the live API address. The full browser suite passes locally. Not tested when this was written: the deploy job itself, which runs only on `main`.

**What this taught** — `next build` writes rewrite addresses into its output, so `API_INTERNAL_URL` matters at build time, not at start.

**To try** — Find what the smoke test catches that the health check cannot. Start at `APP_ORIGIN`.

**AI learning** — Vercel's CLI stores new variables as sensitive, and `vercel pull` then returns `[SENSITIVE]`, which broke the build. The API address is public, so it was added with `--no-sensitive`. Running `vercel build` locally also replaces `apps/web/.next` with one that points at the live API. Rebuild before running local tests. `lendingpro.vercel.app` is not this project; ours is `lendingpro-snowy.vercel.app`.

**Known limits** — Each release saves one made-up scenario in the live database. Render's free service sleeps after 15 idle minutes.

**AI use** — Claude Code wrote the job and rehearsed its parts. The owner's review is pending.

**Next** — Merge, watch the first release, then build the assistant.

**Afterwards** — The first release updated the database, then stopped because the Render deploy hook secret was not a valid URL. Nothing half-released: the website had not been published yet and the API kept running. The owner replaced the secret, and the rerun passed every step. The API reported the new commit after five checks, and three browser tests passed on the live site.
