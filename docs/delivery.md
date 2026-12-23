# Delivery plan and reviewer walkthrough

The PDF says **48 hours from receipt on p. 1** and **72 hours on p. 6**. Use the earlier deadline unless the issuer explicitly confirms otherwise. Record the actual receipt time, time zone and submission link privately. Do not infer receipt from the PDF date. Keep time for deployment and recording. The stated work expectation is roughly 4–6 hours, with honest gaps allowed.

## Suggested six-hour maximum path

| Elapsed | Deliverable | Proof before moving on |
|---|---|---|
| 0:00–0:35 | Inspect environment, select supported versions, scaffold web/API, establish Docker build, CI and hosting path | Web reaches health endpoint, first build runs, hosting credentials checked privately |
| 0:35–1:35 | Reference tests, pure calculator, validation, migrations and repeatable DB seed | Nine exact triples, negative/zero and rounding tests, real calculation over HTTP |
| 1:35–2:30 | Responsive form, sample data, comparison and breakdown | Case 2 tied leaders, case 3 signed surplus, mobile and keyboard pass |
| 2:30–3:10 | Named save, list, open, edit and recalculate | Reload, change a field and prove persistence and isolation |
| 3:10–4:10 | Real tool calling, verified response, what-if and safe failure | Card experiment, advice refusal and timeout while calculator works |
| 4:10–5:00 | Deploy tested revision, run remote smoke checks and fix issues | Independent browser uses live URL, CI and deploy evidence recorded |
| 5:00–6:00 | README, targeted evaluations if stable, video, access and submission checks | Reviewer can reproduce and open everything |

Journal at each meaningful handoff within these blocks. Start hosting checks early. If constrained to four hours, collapse styling to one page, use one-turn chat, deterministic evidence templates and a single deploy target. Drop optional metrics, extra controls, admin, PDF and eval runner first. At risk of missing delivery, capture working behaviour and transparently document incomplete criteria. Do not fake a passing demo.

## Build and deployment contract

- Dockerise the Nest backend in a reproducible multi-stage build. Include generated Prisma client and a documented migration path. Use a non-root runtime, host-assigned port, explicit health probe, secret-free image and minimal build context. Choose a host that can reach PostgreSQL and support the assistant timeout. Prefer a same-origin API proxy for browser cookies.
- GitHub Actions on pull requests and main should install locked dependencies, generate Prisma client, run lint, typecheck, unit and integration tests with disposable PostgreSQL, build web and API and validate Docker build. Block deployment on failures. Use minimal permissions and no deployment credentials on untrusted PRs.
- On protected main, deploy the tested revision with a real provider integration, release migrations once via Prisma migrate deploy, seed missing lenders, deploy both services and smoke-test the public URL. Prevent overlapping releases. Keep previous working revision available. Prefer compatible schema changes. Report failed migrations explicitly. A build-only workflow misses the assignment.
- Document exact commands and required environment names once known. Include a placeholder-only .env.example, ignore local secrets and exclude them from Docker context. Separate local/test/live credentials. Keep all provider keys exclusively on the Nest server. Follow the [environment contract](providers.md) and verify native tool calls on every enabled route. Test throttling and failover with controlled fakes. No public-prefixed secrets.
- Verify production in a fresh browser, both desktop and mobile. Run the [workspace rehearsal](workspace.md) and keep local reference imagery out of the build context. Run case 2, save, reopen, ask a real question, confirm a safe refusal, check loading and errors. Test provider outage with a controlled local fake or staging configuration. Do not break the live demo to test recovery.

## README outline to complete from real evidence

1. Live app and video links, scope, synthetic-data warning, quick sample walkthrough.
2. Pinned prerequisites, exact local setup from a clean clone, database start/migration/seed, environment variables, run commands, ports and AI-unavailable behaviour.
3. Test, typecheck, lint, production build, Docker and eval commands. State which checks were actually run, against which revision, and what is mocked.
4. One diagram or sentence tracing browser → Nest → rule repository → pure calculator → result. Show how tool use shares this path. Explain trade-offs, schema, privacy, rounding and assumptions.
5. AI usage table from the journal. Identify tools used for planning, implementation and review, what they generated, what the applicant personally verified, changed or discarded and why. Use real examples only.
6. Known gaps, time spent, live-host constraints, release process and the next improvement. Never claim production readiness or hide a broken feature.

## Video rehearsal · target 4:35, hard limit 5:00

- **0:00–0:30** Open live URL. Describe the broker's question. Load the couple with two dependants.
- **0:30–1:15** Compare A/C's shared $935,000 cap and different repayments. Expand B's expense floor, surplus, assessment rate and actual rate. Show why it reaches $926,000.
- **1:15–2:10** Ask about $5,000 card limits. Show B +$47,000 and highest offer +$38,000. Point to the tool evidence. Show the original scenario remains intact.
- **2:10–2:55** Save and reopen, edit and recalculate. Load the tight budget to show two zero results and C's $50 monthly surplus. Briefly show phone layout.
- **2:55–3:30** Demonstrate refusal and, if available, a tested timeout state. Avoid exposing credentials or raw logs.
- **3:30–4:10** Explain one decision you are proud of, e.g. the single calculation path. Show the relevant test and CI proof.
- **4:10–4:35** Explain one genuine gap and what you would change. Only show features that work.

## Private submission check

- [ ] Applicant can explain every submitted line, change one lender via data, add a failing rounding test and trace an AI request live. No help from other people.
- [ ] Private GitHub repository, unsquashed meaningful history, named reviewers granted access. No real financial details, private assignment PDF, local agent state, tokens or secret history.
- [ ] Live URL reachable without developer credentials. Verify a successful test/build/deploy run for the submitted revision.
- [ ] README matches a clean-clone trial. Include actual AI usage, assumptions and omissions.
- [ ] Loom or Google Drive recording ≤5 minutes. Verify viewing permissions separately.
- [ ] Use the supplied submission form before the earlier deadline. Confirm receipt. Owner controls external sharing and submission.
