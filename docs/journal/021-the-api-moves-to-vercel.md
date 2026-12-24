# 021 · The API moves to Vercel

**Goal** — The live site must work whenever a reviewer opens it.

**What happened** — On 24 December the calculator was down twice. Render's free server had fallen asleep. Requests from the web app then got "429 Too Many Requests" from the Cloudflare protection in front of Render, so visitors could not wake it. A ping from GitHub's network could, and the site then worked at once. GitHub had started one scheduled ping in eight hours, and the owner found that Cloudflare had blocked the cron-job.org pings too.

**Decision** — Move the API to its own Vercel project instead of adding more pings. A ping that fails once would leave the site broken again. The owner approved the move. The keep-awake script and schedule from entry 020 are removed.

**Changes** — `apps/api/api/index.js` is Vercel's way in. It runs the same compiled app as `main.ts`. The release job deploys the API first, checks its commit, and then builds the web app pointed at it. The Docker image is still built and tested.

**Failed attempt** — Vercel's own NestJS support compiled the TypeScript a second time with different settings and stopped at the `helmet` import. The small JavaScript entry avoids a second compile.

**Found on the way** — Vercel pauses an idle function, which can leave dead database connections in the pool. `attachDatabasePool` closes them first. Visitors could fake their address on Render to get around the rate limits. Vercel sets the address itself, and a trial confirmed it.

**Cost** — Rate limits are kept in memory. Vercel can run several copies of the API, and each counts alone. A shared store such as Redis would fix that.

**For the developer** — Look at who sent an error before changing code. The `server: cloudflare` and `cf-mitigated` headers showed that our API never saw those requests.

**For the next AI** — The web app gets the API address from the release job, not from the setting in Vercel. To go back to Render, change `API_URL` and restore the Render steps from Git.
