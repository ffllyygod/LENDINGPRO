# 008 · 23 December 2026, IST · The AI assistant

**Goal** — Brief, "Ask about this scenario": answer questions through the calculator, show the numbers, stay in scope, fail clearly and keep keys safe. Requirements A1 to A3 in the PRD.

## How one question travels

1. The browser sends the question, the client's inputs and the rules version to `POST /api/assistant/questions`.
2. NestJS checks the origin, the input, the rules version and the limits. A bad request never reaches an AI provider.
3. The model gets the question, the lender names and the input names. It never gets the client's figures. It must reply with a call to one of two tools.
4. `question.ts` reads the numbers in the question without AI. `resolve-changes.ts` compares them with the model's proposal and either accepts it or asks the user.
5. The normal calculator runs. It is the same function the form uses.
6. `answer.ts` writes the sentences from the results. The model's own text is thrown away.

## Decisions to be ready to explain

| Decision | Why | Cost |
|---|---|---|
| The model picks a tool and nothing else | A model that writes the answer can state a wrong number beside a right one | Answers follow templates, so they sound less free |
| The server checks every number against the question | Models confuse "to $5,000" with "by $5,000" | Unusual wording gets a question back |
| Unclear means ask, not guess | A wrong loan amount costs more than one more message | More follow-up questions |
| Model reasoning switched off | Replies took about 1 second instead of 4 to 17 | The server checks have to be strong |
| Two providers, a shared time limit, and rests after failures | Free services are slow or full at times | More code than one call with a retry |
| The spare key is used only when a key is rejected | Using it after a rate limit would be dodging the provider's limit | None that matters here |
| Plain `fetch`, no AI SDK | SDKs retry on their own, which would break the time limit | We parse the reply ourselves, with Zod |

## Three bugs worth talking about

**1. The fake provider agreed with my wrong assumption.** All failover tests passed. Then I ran one live test with a wrong key and the backup never started. NVIDIA reports a bad key as 403, and the code treated 403 as "refused, do not retry". A mock only proves the code matches what its author believes. Now 403 from NVIDIA moves to the next key or provider, and there is a test for it.

**2. The checks looked for known problems and accepted everything else.** An independent AI review tried phrases a broker would type and got wrong figures. "$20,000 more a year" was added to the monthly income. "Paid off the credit cards" was treated as closing them. When a question had two changes, one could be dropped. We turned the rule around. Every number in the question must be used, already be on screen, or be pointed out. Otherwise the assistant asks. We wrote the tests first, and 48 failed before the fix.

**3. The backup model sent a broken tool call once.** This appeared in an evaluation run, right after NVIDIA timed out. The code gave up at once. Now it asks again once, then tries the next provider, and still stops after four attempts.

## Proof

- 248 API unit tests, 66 integration tests, 18 web unit tests and 21 browser tests pass. One browser test is skipped locally because it needs the live site.
- Failover worked with a wrong NVIDIA key, and again when NVIDIA timed out during an evaluation.
- Real models, scored by `npm run eval`:

| Set | Prompt | Result | Miss |
|---|---|---|---|
| 10 main questions, NVIDIA | ask-1 | 10/10 | |
| 10 main questions, OpenRouter | ask-1 | 10/10 | |
| 26 held-out questions, first run | ask-1 | 25/26 | H22, "only one of them applied" got a follow-up question |
| 10 main questions | ask-2 | 10/10 | |
| 26 held-out questions, second run | ask-2 | 25/26 | H12, the broken tool call above |
| 26 held-out questions, after the retry fix | ask-2 | 26/26 | |

The held-out questions were written before the prompt was tuned. After the first run we fixed what they showed, so only that first 25/26 is a fair test of unseen questions.

**Not tested** — A screen reader. Safari. Several API instances, because the limits live in memory. The assistant on the live site, until this is released.

**Simplified** — No chat memory: each question stands alone, so "and for Lender B?" will not work. No streaming, because answers take about a second. No agent framework, because there is one model turn.

## For you to learn

A tool call is only a suggestion in JSON. The model does not run anything. Our server decides whether to run it, with which values, and what to say about the result. This is the main point of the whole feature.

**Live exercise** — Add a new input the assistant may change. Start at `NUMERIC_FIELDS` in `tools.ts` and follow the type errors. Then delete the field's entry in `FIELD_WORDS` and see what the compiler says.

**Quick question to rehearse** — "What if the model returns the right tool with the wrong number?" Answer: `checkAgainstQuestion` finds no such number in the question, and the user gets a question back instead of a figure.

**For the next AI** — Do not add a phrase rule without a failing test. Do not weaken the "every number is accounted for" check to make an evaluation pass. Run one live test with a wrong key after changing the router.

**AI use** — Claude Code wrote the code, tests and this entry. A separate Claude agent reviewed the branch without seeing the author's conclusions and found the problems in bug 2. All of its main findings were reproduced before they were fixed. Some of its minor suggestions were left out, such as a retry time on "question in progress". The owner's review is pending.

**Risks and next step** — Free models can change or disappear. Their names are settings, so a swap needs no code. Next: release, ask one live question, then the client PDF, the lender rules screen and the README.
