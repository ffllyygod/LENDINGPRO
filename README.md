# LendingPro

A borrowing power calculator for mortgage brokers. Enter a client's details once, compare three lenders side by side, see why the amounts differ, and ask questions in plain English.

**Live app:** https://lendingpro-snowy.vercel.app

![Three lenders compared, with an answered question about a lower credit card limit](docs/images/comparison.png)

It runs on free hosting, so the first calculation after a quiet spell can take a few seconds. The assistant uses free AI services. If it is busy, try again shortly.

## Try it in two minutes

1. Choose **Couple with two children**, which is case 2 from the brief. Open **Show working** for Lender B.
2. Ask "How much would the limit change if the credit card limit dropped to $5,000?"
3. Ask "What must they earn to borrow $1 million?"
4. Save the scenario, reload the page and reopen it. Then choose **Print or save PDF**.
5. Open **Lender rules**. The admin password comes with the submission. Describe a lender in plain English, save it, then undo it.

The lenders and sample clients are made up. Please don't enter real client details.

## What is built

| From the brief | Where to look |
|---|---|
| Calculator that matches all nine reference results | [`calculate.ts`](apps/api/src/calculations/calculate.ts) |
| Lender rules in PostgreSQL. A new lender needs no code change | [`schema.prisma`](apps/api/prisma/schema.prisma) |
| Comparison, working, and saved scenarios, on phone and desktop | [`apps/web`](apps/web/src/components) |
| AI assistant with tool calling | [`assistant`](apps/api/src/assistant) |
| Docker, and GitHub Actions that test and deploy | [`ci.yml`](.github/workflows/ci.yml) |
| All four stretch goals: AI evaluation, AI call logs, lender admin, client PDF | [assistant guide](docs/assistant.md) |

**Beyond the brief:** working backwards from a loan amount, comparing two saved scenarios, adding a lender from a description, rule history with undo, and a second AI provider as a backup.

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

There is one calculator. The form, saved scenarios and the assistant all use it. The AI only picks a tool and proposes a change. The API checks that change against the user's own words, runs the calculator and writes the answer. **The AI never writes a number.**

## Run it locally

You need Node.js 24.11 or later (version 24 only), Docker, and free ports 3000, 3001 and 5440.

```bash
npm ci
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env
npm run db:up && npm run db:migrate && npm run db:seed
npm run build
npm run start -w @lendingpro/api   # in one terminal
npm run start -w @lendingpro/web   # in another, then open http://localhost:3000
```

In `apps/api/.env`, add an NVIDIA or OpenRouter key for the assistant and an `ADMIN_PASSWORD` for the rules page. Everything else works without them.

| Command | What it runs |
|---|---|
| `npm test` | Unit tests |
| `npm run test:integration` | API and PostgreSQL tests |
| `npm run test:e2e` | Browser tests, after `npx playwright install chromium` |
| `npm run eval` | 10 assistant questions with a real AI model |

## Main decisions and trade-offs

| Decision | Why | What it costs |
|---|---|---|
| The AI never writes the answer | It cannot state a wrong amount | Answers sound less free |
| When unsure, the assistant asks | A wrong amount is worse than one more question | Some clear questions get one back |
| Exact decimal arithmetic, rounded only at the end | Correct at the $1,000 and one-cent edges | Slower than plain numbers, which does not matter here |
| A saved scenario keeps its rules and results | It reopens exactly as the client saw it | Rules are stored more than once |
| No accounts. A random cookie owns saved scenarios | Accounts are outside the brief | Clearing cookies loses them |

**Why the API moved from Render to Vercel:** Render's free server sleeps after 15 minutes. I added a cron job to keep it awake, but Cloudflare, which protects Render, blocked the pings. It also blocked visitors while the server slept, so the calculator went down twice. On Vercel the API starts when a request arrives, so it needs no pings. It runs in Singapore, next to the Neon database. The Docker image is still built and tested on every pull request, so the API can move again.

If no AI provider answers within 15 seconds, the chat says so and everything else keeps working. Each AI call logs its prompt version, tools, time, tokens and cost, never the question or keys.

## Assistant evaluation

Real model, 24 December 2026.

| Questions | Result |
|---|---|
| 10 main | 10/10 |
| 26 held-out, written before the prompt was tuned | 26/26. The first run scored 25/26, which is the fairer number |
| 24 that it once got wrong | 24/24 |
| 30 from a broker's point of view | 26/30. The free service refused four, which passed when asked again |

One small fix to follow-up questions came after this run. Results by question are in [`docs`](docs).

## Assumptions

- **"Paid off the car loan"** clears all existing repayments and balances. The answer says so.
- **"Holding them back the most"** can differ by lender, so the assistant tests up to five changes and shows each effect.
- **Debts above the DTI limit** give a limit of $0. Equal highest lenders are all highlighted.
- **Net and gross income** are not linked, because the brief gives no tax rules.

## How I used AI tools

- **What they wrote:** Codex drafted the plan. Claude Code wrote the code, tests, pipeline and this README. Separate Claude agents reviewed and tested it.
- **How I guided them:** [`CLAUDE.md`](CLAUDE.md) sets the rules, such as "only the API calculates". Four [project skills](.claude/skills) are reusable checklists: check the calculator, audit the assistant, check a release and write the journal. Claude ran the release check before submission, and the journal follows its own skill. A general front-end design skill helped with the interface.
- **What I decided:** the hosting, the AI providers, the design direction, how the car loan question is answered, and what to add beyond the brief.
- **What changed after review:** "$20,000 more a year" was once added to monthly income, so now every number must be accounted for. A real rejected key did not switch to the backup, although the tests passed.
- **What was thrown away:** a cream and serif design, a signing secret for a cookie that was already random, and a shared types package.

The [development journal](docs/journal) has the full story, including mistakes.

## Known gaps and what is next

- Not tested in Safari or Firefox, with a screen reader, or on a real phone.
- If the model leaves out part of a question that has no number, the server cannot notice.
- Saved scenarios cannot be deleted. Rate limits are kept in memory, so they reset when the API restarts, and each copy of the API counts separately.
- There is no staging site or automatic rollback.
- `npm audit` reports high-severity issues in Prisma's command-line tool, which runs only during releases. The fix needs Prisma 8.

**Next:** user accounts, so that scenarios follow a broker between devices and the rule history shows who made a change. Then a staging site.
