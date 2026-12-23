# 020 · Keeping the free server awake

**Goal** — Reviewers should not wait a minute for the first calculation.

**Changes** — `scripts/keep-awake.sh` pings the API every 10 minutes, or once with `--once`. `.github/workflows/keep-awake.yml` runs it on a schedule. `GET /api/health/live` answers without the database.

**Decision** — The plan said to explain the sleeping server and not to hide it with pings. The owner changed that for the review period. The page still explains a slow start, because pings can be late.

**Added later** — GitHub had not started a scheduled run in the first half hour, so the owner added cron-job.org, which pings the same address every 10 minutes. GitHub's schedule stays as the backup.

**What nearly went wrong** — The obvious address to ping was `/api/health`, but it queries the database. Neon's free plan gives 100 compute hours a month, and the smallest size uses about 186 if it never sleeps. The database would have stopped before the end of the month. Render's own health check used the same address, so it has to move to `/api/health/live` too.

**Evidence** — An integration test proves that a ping runs no query. The script was run against a fake server that failed twice and then answered, and once against the live site.

**Not tested** — How late GitHub starts the scheduled runs, and a full month of Render's 750 free hours. One service that never sleeps uses up to 744.

**For the developer** — A health check answers one of two questions: "is the process running?" or "can it do its work?". Pings need the first. A release needs the second.

**For the next AI** — Keep `/api/health` in the release step. It proves that the database answers and which commit is running.
