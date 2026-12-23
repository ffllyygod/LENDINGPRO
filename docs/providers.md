# AI providers and failover

**Requirement A3** — Two OpenRouter keys and two NVIDIA keys, free inference only, rate limits, and automatic failover within fixed limits. All of it lives in `provider-router.ts` and `provider-client.ts`. The chat and the lender description share one router, so they share its limits.

This describes the code as built. The first plan is in this file's Git history.

## Settings

| Name | Meaning |
|---|---|
| `NVIDIA_API_KEY_1`, `NVIDIA_API_KEY_2` | Main and spare key. Blank keys are skipped |
| `OPENROUTER_API_KEY_1`, `OPENROUTER_API_KEY_2` | Main and spare key |
| `AI_PROVIDER_ORDER` | Default `nvidia,openrouter` |
| `NVIDIA_MODEL`, `OPENROUTER_MODEL` | Defaults are in `.env.example` |

Keys exist only in the API's environment. They never reach the browser, logs or Git. An OpenRouter model must end in `:free`, checked at startup, and each request also sets a maximum price of zero.

## Rules

- A question has 15 seconds and at most four attempts, one at a time. Each attempt has 7 seconds.
- Each provider gets at most 15 requests a minute across both of its keys. **The second key is used only when the first is rejected, never to get around a limit.**
- Only a valid tool call counts as a reply. The calculation runs once, after a reply is accepted. A database fault is never sent to another model.
- The user is told that a free AI service reads the question.

| What happened | What the router does |
|---|---|
| Key rejected: 401, or 403 from NVIDIA | Stops using that key until a restart and tries the spare, then the next provider |
| Provider busy: 429 | Rests both keys for the time given, or 3 seconds, doubling up to a minute while it keeps refusing. Tries the other provider. If nobody else can answer, waits for the rest to end and asks the same key again, at most twice and inside the same 15 seconds |
| Free allowance used up | Rests the provider until its reset time, or until midnight UTC if it gives none |
| Timeout, network failure or 5xx | Rests the provider for 30 seconds and tries the other. If nobody else can answer, tries the slow one once more |
| Reply without a valid tool call | Asks once more, then tries the next provider |
| Refused content, such as 403 from OpenRouter | Stops. Another provider is not used to get around a refusal |
| Nobody left | The chat says it is unavailable. Everything else keeps working |

Each call writes one JSON log line, named after the OpenTelemetry conventions for generative AI: prompt version, provider, key slot, model, tools, time, tokens and cost.

## Proof

`provider-router.spec.ts` covers each row above with scripted replies and a controlled clock. The scripted provider once hid a real fault, because NVIDIA answers a wrong key with 403. After changing the router, make one live call with a wrong key too.
