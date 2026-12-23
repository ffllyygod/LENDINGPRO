# LendingPro

A borrowing power calculator for mortgage brokers. Enter a client's details once, compare three lenders side by side, see why the amounts differ, and ask questions in plain English.

**Live app:** https://lendingpro-snowy.vercel.app

The API runs on a free plan that sleeps after 15 idle minutes, so the first calculation can take about a minute. The page says so and keeps trying. The assistant uses free AI services, which are sometimes busy, so an answer can take up to 15 seconds or ask you to try again.

![Three lenders compared, with an answered question about a lower credit card limit](docs/images/comparison.png)

**Try this first**
1. Choose **Couple with two children**, which is reference case 2 from the brief. Open **Show working** for Lender B.
2. Ask "How much would the limit change if the credit card limit dropped to $5,000?", then "And if rent rose by $500 a month as well?"
3. Work backwards. Ask "What must they earn to borrow $1 million?", "How much rent would get them $1 million with Lender B?" or "How low must card limits be to borrow $950,000?"
4. Save the scenario, change something, save it as new, then open **Saved scenarios** and choose **Compare two**.
5. Open **Lender rules**. With the admin password, which is not in this repository but comes with the submission, you can describe a lender in your own words, save it, and undo it.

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
npm run start -w @lendingpro/api   # in one terminal
npm run start -w @lendingpro/web   # in another, then open http://localhost:3000
```

Two settings in `apps/api/.env` are optional. Add an NVIDIA or OpenRouter key to use the assistant, and set `ADMIN_PASSWORD` to edit lender rules. Everything else works without them.

| Command | What it checks |
|---|---|
| `npm test` | Calculator, validation, assistant rules and failover. Needs no database |
| `npm run test:integration` | HTTP, PostgreSQL, ownership and conflicting edits, in its own test database |
| `npm run test:e2e` | The built app in Chromium, on desktop and phone sizes, with an accessibility scan. Run `npx playwright install chromium` once first |
| `npm run eval` | The 10 assistant questions with real AI models. Needs a key |
| `npm run lint && npm run typecheck && npm run format:check` | Code style and types |

## How it works

```mermaid
flowchart LR
  Form[Form] --> API[NestJS API]
  Chat[Question] --> API
  API -->|question only, no client figures| Model[AI model]
  Model -->|proposed change and the words it came from| Check[Check against the question]
  Check --> Calc
  API --> Calc[Calculator]
  DB[(PostgreSQL lender rules)] --> Calc
  Calc --> Result[Results and answers]
```

There is one calculator, [`calculate.ts`](apps/api/src/calculations/calculate.ts): a pure function of a client and one lender's rules. The form, saved scenarios and the assistant all use it. Working backwards has no second formula. It tries amounts in the same calculator until it finds the lowest one that is enough.

The AI only picks a tool and fills in its arguments. The API checks each change against the words it came from, runs the calculator and writes the answer. A person confirms anything that is saved.

More detail: [assistant](docs/assistant.md), [AI providers and failover](docs/providers.md), [API, data and releases](docs/engineering.md).

## Decisions and trade-offs

| Decision | Why | What it costs |
|---|---|---|
| The AI never writes the answer | The model cannot state a wrong amount | Answers follow templates and sound less free |
| A number the assistant cannot place becomes a question | A wrong amount is worse than one more question | Some clear questions get a needless one back |
| A follow-up continues from the last answer only | Short to check, and the client's figures stay out of the prompt | "Go back to the first idea" does not work |
| Decimal arithmetic, rounded only at the end. Money travels as text | Exact at the $1,000 and one-cent boundaries | Slower than plain numbers, which does not matter here |
| A saved scenario keeps its rules and results, and old rules cannot be saved | A broker can reopen exactly what the client was shown | Rules are stored more than once |
| No accounts. A random cookie owns the saved scenarios | Accounts are outside the brief | Clearing cookies loses access to saved work |
| One password for lender rules, and anyone can read them | Reviewers can see the rules but not change them for everyone | The history shows what changed and when, but not who |
| Two free AI providers, NVIDIA then OpenRouter | One slow or full service does not stop the assistant | More code than a single call. Free models can change without notice |

A busy AI provider is asked again after a few seconds. If none answers within 15 seconds, the chat says so and everything else keeps working. Each call logs its prompt version, tools, time, tokens and cost, never the question, client figures or keys.

GitHub Actions runs every check on each pull request. A merge to `main` updates the database, releases the API to Render and the web app to Vercel, then checks the live site in a browser.

## Assistant evaluation

Real models, 23 December 2026, prompt `ask-6`, on NVIDIA. The score checks the values and the type of answer.

| Questions | Result |
|---|---|
| 10 main questions | 10/10 |
| 26 held-out questions, written before the prompt was tuned | 26/26. The first run scored 25/26 |
| 24 questions the assistant once got wrong | 23/24 |
| 28 broker questions: follow-ups, working backwards and everyday wording | 18 of the first 21. Seven were added later and are not scored yet |
| 14 descriptions of a lender | 14/14 |

Only the first 25/26 is a fair result for unseen questions, because later changes were informed by these sets. The misses:

- **Two broker questions** got no answer, because the free AI services were refusing requests. Both passed in another run.
- **"Do not change my card limit to $5,000. Why is Lender B lower?"** gets a needless question back instead of an answer.
- **"What does DTI mean?"** was answered about interest rates. The code now prevents this, with a unit test. The set has not been run in full since, because the day's free allowance ran out.

Totals and failures are in [`docs`](docs) as `eval-results-*.json`. The broker and review files there are from an earlier run with prompt `ask-5`, so their scores differ from this table. The later runs were not saved.

## Assumptions where the brief was unclear

- **"Paid off the car loan"** clears both existing repayments and balances. The answer says it assumes this is the client's only loan.
- **"Holding them back the most"** has no single answer, because each lender can have a different limit. The assistant names each limit, then tests up to five fixed changes and shows the effect of each.
- **"What must they earn?"** gives net and gross income separately, because net income sets the monthly budget and gross income sets the DTI limit.
- **Debts larger than the DTI limit** give a DTI limit of $0. If both limits are exactly equal, the result shows servicing and mentions the tie. Equal highest lenders are all highlighted.
- **Paying off a credit card** does not raise the amount, because the rules use the card's limit and not its balance.
- **Weekly and yearly amounts** are converted through a full year of 52 weeks, 26 fortnights or 12 months.
- **Take-home pay above gross pay** shows a warning but is still calculated.

## How AI tools were used

Codex drafted the plan: requirements, calculation notes and the first design. Claude Code wrote the application code, tests, pipeline and this README. Separate Claude agents reviewed the calculator, the assistant, the lender rules and the PDF.

I decided the hosting, the order of AI providers, the plain minimal design, answering the car loan question with a stated assumption, and which features to add beyond the brief.

What reviews changed:
- "$20,000 more a year" was added to monthly income. The check was turned around, so anything the API cannot account for becomes a question. 48 new tests failed before that fix.
- All failover tests passed, but a real call with a wrong key did not fail over. NVIDIA answers with 403, which the scripted provider had not copied.
- The checks on wording then grew too large and refused natural questions. Now the model quotes the words behind each change, and the API checks those words.
- A test of the live site found the assistant offline after one question. The free service was busy for about ten seconds, but our own rule then stopped asking it for a minute. It now waits a few seconds and asks again.

Thrown away: a cream and serif design, a signing secret for a cookie that is already random, a shared types package, and an animation that briefly showed wrong bar lengths. The full record is in the [development journal](docs/journal).

## Known gaps

- Not tested with a screen reader, in Safari or Firefox, or on a real phone. The assistant is tested in English only.
- Reloading the page clears unsaved work, and opening **Lender rules** clears the chat.
- Rate limits are kept in the API's memory, so they reset on restart and cover one copy of the API.
- Saved scenarios cannot be deleted, and the list shows the newest 100.
- There is no staging site or automatic rollback. The release check expects the brief's amounts, so it fails if someone leaves changed lender rules on the live site.
- `npm audit` reports four high-severity issues in Prisma's command-line tool, which runs only during releases. The fix needs Prisma 8.

**Next, with more time:** accounts, so that scenarios follow a broker between devices and the history shows who changed a rule. Then a staging site.
