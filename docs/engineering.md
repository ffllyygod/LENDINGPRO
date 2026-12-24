# API, data and releases

This describes the code as built. The first plan is in this file's Git history.

## Boundaries

- `apps/api` is NestJS with Prisma and PostgreSQL. `apps/web` is Next.js. The web app imports only types from the API's `contracts.ts`, so the two cannot drift apart and no server code reaches the browser.
- `calculate.ts` is a pure function with no framework code. Controllers and React contain no lending rules.
- The browser talks to one origin. Next.js passes `/api` on to the API.

## Data

| Table | What it holds |
|---|---|
| `lender` | One row per lender. Rates and shares are basis points. Adding a row adds a lender everywhere, with no code change |
| `lender_change` | One row per rule change, with the whole rule before and after. Rows are only added. An undo is a new row |
| `scenario` | Inputs, rules and results as they were saved, with a revision number and a digest of the owner's cookie |

- **Rules version.** A hash of all lender rules travels with each result. Saving, asking, editing and undoing send it back. If the rules have changed since, the API answers 409 and the user calculates again.
- **Two people at once.** The version check, the change and its history row run in one serializable transaction, so one of them wins and the other gets a clear conflict. Saving a scenario uses its revision number in the same way.
- **Undo.** Allowed only while the lender still has the rules that the change left behind. Otherwise it could overwrite newer work. A new lender takes a key that no lender has had, while any are left, so a removal can still be undone.
- **Ownership.** The cookie is 256 random bits, and only its digest is stored. Another browser gets 404 for a scenario it does not own.

## Routes

| Route | What it does |
|---|---|
| `POST /api/calculations` | Calculates for every lender |
| `GET /api/scenarios` | Lists this browser's scenarios, newest first |
| `GET /api/scenarios/:id` | Opens one as it was saved |
| `POST /api/scenarios`, `PUT /api/scenarios/:id` | Saves. The API calculates again and ignores results sent by the browser |
| `GET /api/scenarios/compare?first=&second=` | Compares two saved scenarios. The API works out the differences |
| `POST /api/assistant/questions` | Answers one [question](assistant.md) |
| `GET /api/lenders`, `GET /api/lenders/history` | Rules and recent changes, open to all |
| `POST`, `PUT`, `DELETE /api/lenders` | Add, edit and remove. Need the admin password |
| `POST /api/lenders/draft` | Turns a description into a filled-in form. Saves nothing. Needs the password |
| `POST /api/lenders/history/:id/undo` | Undoes one change. Needs the password |
| `GET /api/health` | Checks the database and reports the running commit |
| `GET /api/health/live` | Only says that the server runs. Docker's health check uses it, so that it does not keep the database awake |

Errors have a code, a plain message and, for bad input, the path of each field. 400 is bad input, 401 a wrong password, 404 not found or not yours, 409 a conflict, 429 too many requests, 503 or 504 an unavailable service.

## Releases

GitHub Actions runs formatting, lint, types, unit, integration and browser tests, and the Docker image on each pull request. A merge to `main` then:

1. applies migrations and adds any missing seed lender, without overwriting changes
2. releases the API to its own Vercel project and checks that it reports the new commit
3. releases the web app to Vercel, pointed at that API
4. checks the live site in a browser, and asks the live assistant one question

A failed step stops the release. Migrations must work with the previous version of the API, because it keeps running until the new one is ready.

The API has two ways in, and both run the same compiled app. `src/main.ts` listens on a port, for Docker and local use. `api/index.js` hands the app to Vercel and closes idle database connections before Vercel pauses it.
