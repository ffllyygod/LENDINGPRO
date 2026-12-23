# Ask about this scenario · behaviour and evaluation

**Invariant** — Every numerical scenario answer is supported by a successful calculator tool invocation on that turn. All financial facts, comparisons, rankings and deltas originate in NestJS. A model never receives authority to save or edit a scenario. The reviewer should be able to verify the response without trusting model arithmetic.

Follow [A3 provider routing](providers.md) on every route. The owner requires free-only OpenRouter and NVIDIA, two credentials each, with shared quota handling and automatic failover.

## As built (23 December 2026)

This section describes the code. Where it differs from the plan below, this section is right.

1. One model turn with a forced tool call. The model gets the question, the lender names and the input names. It never gets the client's figures.
2. Two tools. `calculate_borrowing_power` takes a question type, a topic, lender names and changes. Database keys stay out of the prompt, because a key can differ from the name on screen. `respond_without_numbers` takes only a reason, and the API owns the wording.
3. A change is a field, an operation and a number from the question. Operations are `set`, `increase_by`, `decrease_by` and the two percentage versions. NestJS does the arithmetic.
4. `question.ts` reads the numbers in the question without AI. Lender names are hidden first, so "Bank 24" is not read as an amount. `resolve-changes.ts` refuses any proposed number, field or direction that the question does not support, and asks instead. Every number in the question must be used, already be on screen, or be pointed out. An amount must also belong to the detail named beside it, so two amounts cannot be swapped.
   - Weekly, fortnightly and yearly amounts are converted in the same way as the form, and the answer shows the conversion. "24 months" is a two-year term. "Twice a month" is asked about.
   - A part of the question that the model leaves out, such as "and no rental income", is asked about.
   - A divorce, retirement, lost job or one-off bonus is asked about, because the calculator cannot guess the effect on income.
5. "Paid off the car loan" is calculated, not clarified. It clears repayments and balances and states that it assumes this is the only loan. This was the owner's decision. A payment holiday changes the repayments only.
6. Paying off a credit card is explained, not calculated, because lenders count the limit.
7. "What holds them back most?" names each lender's limit, then reruns the calculator with up to five fixed changes and shows every result.
8. "Can they borrow $1 million?" is answered by comparing that amount with the results. Working backwards to a required income is declined.
9. Advice is declined by the model, and again by a fixed check if the model misses it.
10. A reply without a valid tool call is asked for once more, then sent to the next provider, within the same limits. If every other provider is unavailable, one that was only slow is tried again, but never one that reported a rate limit.
11. Limits are 10 questions a minute per browser, 20 per address and 15 requests a minute per provider. A question has 15 seconds, and each attempt 7.

Evaluation uses [evals.json](evals.json) for the ten questions and [evals-held-out.json](evals-held-out.json) for 26 written before the prompt was tuned. [evals-review.json](evals-review.json) holds 24 that two reviews found answered badly. Its expected amounts come from a separate Python calculator. Run `npm run eval`, and add `-- held-out` or `-- review` for the others.

## Proposed minimal loop

1. Accept a question (trimmed, bounded to 1,000 characters), validated baseline and matching rules version. Treat the question as untrusted text. Never send a name, owner cookie, database ID, key or logs to the provider. Send only the context needed to identify the request, e.g. available lender keys and supported input names. Warn users to omit personal identifiers. Configure server-only credentials, per-session rate limits and a short total timeout.
2. Use a real provider's native tool calling. Define one read-only `calculate_borrowing_power` tool with strict argument schema. Proposed arguments are intent (explain, compare, what_if or constraints), optional lender keys and a sparse patch of **absolute** changed inputs in the [dictionary](calculation.md). Allow no rule overrides, SQL, arbitrary object keys, saved IDs or results. Use a separate structured route for clarification and refusal, without calculations. Decline personal advice even when bundled with a legitimate request. Do not use a general-purpose chatbot fallback.
3. Validate tool name, call count, types, field allowlist, ranges and intent server-side. Reject malformed or invented changes. Ensure the requested field and absolute value match the user's explicit instruction. Ask for clarification on uncertain units, relative edits or ambiguous debts. No inferred household totals. If supporting a relative operation, represent it explicitly and calculate the target on the server. Do not ask the model to infer the new value by arithmetic.
4. Execute using the same immutable rules for baseline and variant. Compute all before/after amounts, signed differences, leaders and reasons on the server. Return evidence keyed by lender and metric. For explanation-only prompts still invoke the calculator with no changes. Do not allow numbers from conversation history to replace a tool call.
5. Render short natural-language answers from validated intent and server facts. A deterministic response template after native tool selection is the simplest dependable option. For the free-tier build, render locally after the validated invocation. Select routes compatible with this single model turn. Render numeric values only from server evidence. Discard unsolicited model prose, invented citations, unknown tools and unsupported claims. Explain this choice in the README.
6. Attach a visible evidence panel showing assumptions changed, lender, maximum, binding constraint, relevant amounts and links to the breakdown. For previews show old, new and delta. Distinguish individual change from overall leader change. Avoid misleading precision. No automatic application. Clear chat or visibly separate it on baseline changes. Each question defaults to the displayed baseline. Ask for restatement of ambiguous follow-ups.
7. On eligible failures try the next healthy route within the original 10-second deadline. After exhaustion, invalid response or missing required tool call, return a safe unavailable state. “I couldn't verify that answer. Your comparison is still available. Try again.” Cancel outstanding requests when possible. No fake answer, automatic spend loop or loss of draft. Preserve rest of app.

### Scope examples

- “Why does C win?” Check the premise. In case 2 it shares the lead with A. Explain both C's surplus and its DTI cap. Never explain a false lead.
- “Pay off the car” clears repayments and balances and states the assumption that it is the only loan. A part payment is asked about or applied to the balance only.
- “What's holding them back most?” Identify each binding constraint. No universal most important input exists without a defined perturbation. Offer to test a specific change. An optional sensitivity comparison must disclose its perturbations and compare like units.
- Advice response example — “I can explain the borrowing estimates or test a change to the inputs. I can't recommend buying a property or choosing a loan.”

## Evaluation protocol

Use [evals.json](evals.json) with [reference.csv](reference.csv). Each trial starts fresh. Money in test data is AUD. Compare JSON numeric expectations and API money strings by normalising to exact decimal values, preserving signs and ignoring trailing zeros. Basis points remain integers. Each `rows` tuple is [maximum, binding limit, optional change from same lender's baseline]. Expected patch values are normalised AUD strings. `facts` are required structured evidence. `must` is a human semantic check, separate from the automatic score.

- Write a small TypeScript runner as a stretch deliverable. Reuse the production service entry point. In a controlled seeded database group the CSV by case. Validate each trace against kind, tool execution, patch, required rows and facts. Forbid unverified numerical output, writes and unexpected tools. Assert no calls for refusal/clarification. Compare data, never brittle exact prose.
- CI uses a deterministic fake provider to test orchestration, invalid arguments, unknown tools, no-tool responses, timeout and redaction. Explicitly label this a contract test. Separately run the ten questions with the real model when configured and authorised. Record prompt version, model, date, count passed/10, failures by ID and the separate manual review. Count unavailable cases as failures in a live run. Never label fixture replay as model accuracy.
- For every provider call, optional structured metrics include request ID, prompt version, model, tool names, latency, status, input/output token totals and estimated cost with dated price source. Mark missing usage or cost unknown. Exclude raw prompts, completions, arguments, financial data, headers and provider error bodies. Verify redaction on failure.
- Also test late responses after switching scenarios, mixed advice requests, invented lender names, malformed changes and two simultaneous requests. The baseline and saved record must remain identical.
