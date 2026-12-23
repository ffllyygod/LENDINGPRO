# LendingPro

A borrowing power calculator for mortgage brokers. Enter a client's details once, compare three lenders side by side, see why the amounts differ, and ask questions in plain English.

**Live app:** https://lendingpro-snowy.vercel.app

The API runs on a free plan that sleeps after 15 idle minutes, so the first calculation can take about a minute. The page says so while you wait.

![Three lenders compared, with an answered question about a lower credit card limit](docs/images/comparison.png)

**Try this first**
1. Choose **Couple with two children**. This is reference case 2 from the brief.
2. Open **Show working** for Lender B.
3. Ask "How much would the limit change if the credit card limit dropped to $5,000?"
4. Save the scenario, reload the page and open it again from **Saved scenarios**.
5. Choose **Print or save PDF** for a client copy, one page for up to four lenders.
6. Change **Living expenses** to an amount **a week** and calculate again.
7. Open **Lender rules** at the top. Your work is still there when you come back.
8. With the admin password, describe a lender in your own words. AI fills in the form, and you check it and save.

The lenders and sample clients are made up. Please don't enter real client details.

## Run it locally

You need Node.js 24.11 or later (version 24 only), Docker, and free ports 3000, 3001 and 5440.

```bash
npm ci
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env
npm run db:up        # PostgreSQL in Docker, port 5440
npm run db:migrate
npm run db:seed      # the three lenders from the brief
npm run build
```

Then start each part in its own terminal and open http://localhost:3000.

```bash
npm run start -w @lendingpro/api
npm run start -w @lendingpro/web
```

To reload on changes while developing, use `dev` instead of `start`.

Two settings in `apps/api/.env` are optional:
- **AI keys.** Add an NVIDIA or OpenRouter key to use the assistant. Without one, the assistant says it is unavailable and everything else works.
- **`ADMIN_PASSWORD`.** Set it to edit lender rules at `/lenders`. Without it, the page is read-only.

### Tests

| Command | What it checks |
|---|---|
| `npm test` | Calculator, validation, assistant rules and failover. Needs no database |
| `npm run test:integration` | HTTP, PostgreSQL, ownership and conflicting edits. Uses its own test database |
| `npm run test:e2e` | The built app in Chromium, on desktop and phone sizes, with an automated accessibility scan. Run `npx playwright install chromium` once first |
| `npm run eval` | The 10 assistant questions, using real AI models. Needs a key |
| `npm run eval:lenders -w @lendingpro/api` | 14 lender descriptions, using real AI models. Needs a key |
| `npm run lint && npm run typecheck && npm run format:check` | Code style and types |

All automated tests use a scripted AI provider, except the two evaluations and one question to the live site after each release.

## How it works

```mermaid
flowchart LR
  Form[Form] --> API[NestJS API]
  Chat[Question] --> API
  API -->|question only, no client figures| Model[AI model]
  Model -->|proposed change| Check[Check against the question]
  Check --> Calc
  API --> Calc[Calculator]
  DB[(PostgreSQL lender rules)] --> Calc
  Calc --> Result[Results and answers]
```

There is one calculator: [`calculate.ts`](apps/api/src/calculations/calculate.ts). It is a pure function that takes a client and one lender's rules. The form, saved scenarios and the assistant all use it.

| Where | What |
|---|---|
| `apps/api/src/calculations` | The calculator and its endpoint |
| `apps/api/src/lenders` | Rules from the database, and the password-protected changes |
| `apps/api/src/scenarios` | Saving, listing, opening and editing |
| `apps/api/src/assistant` | Tools, checks, answers and provider failover |
| `apps/web/src` | The Next.js app |
| `e2e` | Browser tests |

## Decisions and trade-offs

| Decision | Why | What it costs |
|---|---|---|
| The AI picks a tool and never writes the answer | The API writes every sentence from calculator results, so the model cannot state a wrong amount | Answers follow templates and sound less free |
| Every number in a question must be used, already on screen or pointed out. Otherwise the assistant asks | Models confuse "to $5,000" with "by $5,000", and a wrong amount is worse than one more question | More follow-up questions |
| Decimal arithmetic at 100 digits, rounded only at the end. Money travels as text | Avoids floating-point errors at the $1,000 and one-cent boundaries, even at extreme interest rates | Slower than plain numbers, which does not matter at this size |
| A saved scenario keeps the rules and results it was saved with | A broker can reopen exactly what the client was shown | Rules are stored more than once |
| Every result carries a version of the rules. Saving or asking with old rules is refused | Nobody saves an amount that the current rules no longer give | The user has to calculate again |
| No accounts. A random cookie owns the saved scenarios | Accounts are outside the brief | Clearing cookies loses access to saved work |
| Free AI models from two providers, NVIDIA then OpenRouter | One slow or full service does not stop the assistant | More code than a single call. Free models can change without notice |
| Amounts typed by the week, fortnight, month or year are converted by the API, through a full year | One place for all sums, and four weeks are not a month. The typed amount is kept, so it reopens as typed | The converted amount appears only after calculating |
| AI can fill in the lender form but cannot save it. Each value must be in the text, in the right unit, and the form shows the words it came from | One misread rate would change every calculation, so a person checks it first | One more click than saving directly |
| One password for lender rules, and anyone can read them | Reviewers can see the rules but cannot change results for everyone | No record of who made a change |
| PDF export uses the browser's print window | No PDF library. Only a small print page to maintain | One extra step for the user |

### When the AI fails

A question has 15 seconds and at most four attempts. If a provider is slow, full or broken, the next one is tried, and the failed one rests for a while. If nobody else can answer, a provider that was only slow is tried once more. The second key of a provider is used only when the first is rejected, never to get around a rate limit. If nothing works, the chat says so and the calculator keeps working.

Each AI call writes one log line with the prompt version, tools called, response time, tokens and cost. Cost is zero on the free models. Questions, client figures and keys are never logged.

### Releases

GitHub Actions runs lint, types, all tests and the Docker build on every pull request. A merge to `main` then updates the database, releases the API to Render, waits until it reports the new commit, releases the web app to Vercel, and checks the live site in a browser.

## Assistant evaluation

Run on 23 December 2026 with real models. The score checks the values and the type of answer. The review set also checks text the reader must see.

| Questions | Result |
|---|---|
| 10 main questions | 10/10, on NVIDIA and on OpenRouter |
| 26 held-out questions, first run | 25/26 |
| Same 26, after changing the prompt and checks | 25/26 |
| Same 26, after retrying broken tool calls | 26/26 |
| Both sets again, after lenders went by name in the prompt | 10/10 and 26/26, on NVIDIA |
| Both sets again, after the fixes below (prompt ask-4) | 10/10 and 26/26, on NVIDIA |
| 24 questions taken from two reviews of the app | 24/24, on NVIDIA |
| 14 descriptions of a lender | 14/14, on NVIDIA. An earlier run got 13 and led to a fix |

The held-out questions were written before the prompt was tuned. Only the first 25/26 is a fair result for unseen questions, because later changes were informed by it. The review questions are ones the assistant once got wrong, so 24/24 shows that they are fixed, not how it does on new questions. One held-out question changed with the product: weekly amounts used to be refused and are now converted.

The free models sometimes stop answering. An earlier run of the main set scored 8/10 because NVIDIA was down for a few seconds and OpenRouter's daily allowance was used up. The latest runs are saved in [`docs`](docs) as `eval-results-*.json`.

## Assumptions where the brief was unclear

- **"Paid off the car loan"** clears both existing repayments and balances. The answer says it assumes this is the client's only loan.
- **Debts larger than the DTI limit** give a DTI limit of $0, not a negative amount.
- **Equal limits.** If both limits are exactly equal, the result shows servicing and mentions the tie.
- **Equal highest lenders** are all highlighted, as A and C are in case 2.
- **"Holding them back the most"** has no single answer, because each lender can have a different limit. The assistant names each limit, then tests up to five fixed changes and shows the effect of each.
- **Paying off a credit card** does not raise the amount, because the rules use the card's limit and not its balance.
- **Pay periods.** A year has 52 weeks, 26 fortnights or 12 months. Converted amounts are rounded to the cent.
- **Input ranges.** Up to 100 dependants, 1 to 100 years, and up to $999,999,999.99 for each amount.

## How AI tools were used

The full record is in the [development journal](docs/journal).

**What they wrote.** Codex drafted the plan: requirements, calculation notes and the first design. Claude Code wrote the application code, tests, pipeline and this README. Separate Claude agents reviewed the calculator, the assistant, the lender rules screen and the PDF.

**What I decided.** The hosting, the order of AI providers, the plain minimal design, answering the car loan question with a stated assumption, and adding the lender rules screen that the plan had left out.

**What was changed after review**
- Checks on the assistant first looked for known problem phrases. A review found that "$20,000 more a year" was added to monthly income. The rule was turned around, so anything the server cannot account for becomes a question. 48 new tests failed before that fix.
- All failover tests passed, but a real call with a wrong key did not fail over. NVIDIA answers with 403, which the scripted provider had not copied.
- Two admins changing different lenders at the same moment sometimes got a server error. The existing test changed the same lender twice, which never showed it.
- The PDF was unreadable with more than five lenders, although the rules screen allows 20.
- 78 passing unit tests missed eight figures in the breakdown. One full comparison now covers them.
- Two later reviews asked the assistant over 300 questions. No sum was wrong, but some answers were for a different question: "24 months" became 24 years, and half of a two-part question could be dropped. Every part and unit is now checked.
- Typing `$12,800.00` left the results marked as out of date for good, because the form compared text and not value.

**What was thrown away.** Codex's first design with a cream background and serif headline, a planned signing secret for a cookie that is already random, a shared types package, an animation that briefly showed bars at the wrong length, and a layout that made four lenders overlap.

## Known gaps

- Not tested with a screen reader, in Safari or Firefox, or on a real phone.
- The assistant is tested in English only. It asks about anything it cannot place, such as "twice a month" or "$200 each".
- The assistant has no memory. "And for Lender B?" needs to be asked in full.
- Opening **Lender rules** keeps the form and results, but clears the chat. Reloading the page clears all unsaved work.
- Rate limits are kept in the API's memory. They reset on restart and would need a shared store to run more than one copy. Limits by address can be avoided by calling the API directly, so a determined script could still fill the free database.
- Saved scenarios cannot be deleted, and the list shows the newest 100.
- There is no staging site or automatic rollback. A failed step stops the release.
- The release check expects the brief's amounts, so it fails if someone leaves changed lender rules on the live site. Each release also saves one made-up scenario there.
- `npm audit` reports four high-severity issues in Prisma's command-line tool, which runs only during releases. The API does not load it. The fix needs a major upgrade to Prisma 8.

**Next, with more time**
1. Accounts, so a broker's scenarios follow them between devices.
2. A history of rule changes, with who made each one and a way to undo it.
3. A staging site, so releases are checked before they are public.
4. Follow-up questions in the chat.
