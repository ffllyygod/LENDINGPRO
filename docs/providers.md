# AI providers and environment · Claude Code implementation contract

**Owner requirement A3.** Support two OpenRouter credentials and two NVIDIA hosted API credentials. Free-tier inference only. Automatically select the next eligible route on failure. Rate-limit incoming questions and outgoing requests. Keep this in the NestJS assistant module. This document is a plan. No keys have been installed or endpoints tested.

## As built (23 December 2026)

This section describes the code. Where it differs from the plan below, this section is right.

- NVIDIA goes first and OpenRouter second. Defaults are `nvidia/nemotron-3.5-super-vl-120b-a12b` and `nvidia/nemotron-3.5-lightning:free`. The Nemotron 3 Super named below is not in the live catalogue.
- Model reasoning is switched off. Replies take about 1 second instead of 4 to 17.
- **NVIDIA answers a wrong or revoked key with 403.** The code treats that as a rejected key. OpenRouter uses 403 for refused content, so there it still stops.
- OpenRouter models must end in `:free`, checked at startup. Requests also set a maximum price of zero.
- There is no `SESSION_SECRET`. The cookie is already 256 random bits and only its digest is used, so signing it adds nothing. Limits and timeouts are constants in the code rather than environment variables.
- Every provider call logs one JSON line, named after the OpenTelemetry conventions for generative AI.

## What the owner needs

1. A PostgreSQL connection URL, local or hosted. Generate a separate random session secret locally if using the signed cookie below. Use synthetic demo data.
2. Two standard [OpenRouter inference keys](https://openrouter.ai/settings/keys) and two [NVIDIA API Catalog keys](https://build.nvidia.com/explore/discover) for the full setup. Follow the [NVIDIA quickstart](https://docs.api.nvidia.com/nim/docs/api-quickstart). Use credentials authorised for this project. One working slot suffices for initial chat testing. No direct OpenAI or Anthropic key is required.
3. For deployment, hosting and database accounts and a private GitHub repository. Use host-managed secrets for the running API. The deploy workflow may need a host token or workload identity depending on platform. Do not request a personal GitHub token or put deployment credentials in the web app.

### Proposed environment names

Claude should create a blank, documented .env.example **during implementation**. Keep actual values in an ignored API-local environment file or runtime secret manager. No secrets in chat, Git, Docker layers, Next.js client variables, test output, telemetry or browser responses. Never log even partial key material. Use aliases OR1, OR2, NV1, NV2 for internal diagnostics.

| Name | Scope and intended value |
|---|---|
| DATABASE_URL | Secret. Nest/Prisma PostgreSQL URL. Use a separate disposable database in CI. |
| SESSION_SECRET | Secret. Proposed signing key for demo session cookies, generated from at least 32 random bytes per environment. Keep stable across restarts. Store only the opaque session ID digest for ownership. |
| APP_ORIGIN | Exact trusted web origin for mutation checks, e.g. http://localhost:3000 locally. |
| PORT | Nest listen port, e.g. 3001 locally. Respect the host's assigned port. |
| NODE_ENV | development, test or production as appropriate. |
| API_INTERNAL_URL | Next.js server only, e.g. http://localhost:3001 for a same-origin /api proxy. Browser uses relative URLs. |
| OPENROUTER_API_KEY_1, OPENROUTER_API_KEY_2 | Secret. Primary and spare OpenRouter inference keys. |
| NVIDIA_API_KEY_1, NVIDIA_API_KEY_2 | Secret. Primary and spare NVIDIA hosted inference keys. |
| OPENROUTER_MODEL | Prefer a verified, pinned tool-capable model ID ending in :free. Initial discovery option is openrouter/free. |
| NVIDIA_MODEL | Exact verified free hosted model ID from the catalogue. Missing or unverified means skip this provider. |
| AI_PROVIDER_ORDER | Proposed default openrouter,nvidia. Allow one provider or reversed order. Validate against these two names only. |
| AI_SESSION_RPM, AI_IP_RPM | Proposed app ceilings of 5 questions per session and 10 per trusted client IP in a rolling minute. |
| OPENROUTER_RPM, NVIDIA_RPM | Proposed conservative outbound limits of 5 attempts per provider per minute across its two slots. Lower to match actual allowances. |
| AI_TIMEOUT_MS, AI_ATTEMPT_TIMEOUT_MS | Proposed 10000 overall and 4500 per upstream attempt, including failover in the overall budget. |

Only the credential values and infrastructure-specific settings need owner input. Use the documented defaults for tuning. Provider keys are optional at startup. Without any eligible provider, signal chat unavailable and keep the rest of the product healthy. Never use demo credentials as defaults.

## Model and tool gates

- OpenRouter uses [provider routing](https://openrouter.ai/docs/guides/routing/provider-selection) via https://openrouter.ai/api/v1/chat/completions. Supply native tools and require supported parameters using provider.require_parameters. Allow only verified free IDs or the [free router](https://openrouter.ai/openrouter/free). The router can vary its chosen model, so record the resolved ID when available. Disable paid model fallbacks, paid add-ons and paid credit paths.
- NVIDIA uses https://integrate.api.nvidia.com/v1/chat/completions for compatible hosted models. [Nemotron 3 Super](https://build.nvidia.com/nvidia/nemotron-3-super-120b-a12b) is a candidate to check, not a certified choice. Verify access, zero-cost entitlement, native tools and allowed use for the target environment. NVIDIA describes [developer access](https://docs.api.nvidia.com/nim/docs/product) as prototyping, research, development and testing. Disable the route wherever the intended use is not covered. No automatic purchase or paid upgrade.
- Review the live catalogue and account limits at setup and before submission. A model name or OpenAI-compatible endpoint alone does not prove tool support. Use a synthetic case 2 smoke test per enabled route. Require an actual structured tool call for the $5,000 card question and correct server evidence. No raw model-generated JSON in ordinary prose as a substitute. Keep unverified routes out of live traffic. Use fake adapters in CI.
- The model proposes a request to **calculate_borrowing_power**. Validate the tool name and patch, then execute the shared Nest calculator on the same rules snapshot. Only server facts can populate answers. Render the verified result directly to minimise requests. No second model call is needed for wording. Refusals and clarification carry no numerical answer. Every route must follow [the assistant contract](assistant.md).
- Tell the user that a question may be processed by either enabled provider. Send minimal context, avoid client identities and keep all example data synthetic. Never replay a previous provider's raw response or tool IDs to another provider.

## Bounded failover policy

Treat keys as credential backups. [OpenRouter limits](https://openrouter.ai/docs/api_reference/limits) explicitly state that extra keys do not increase capacity. Default to a shared budget within each provider. Never assume NVIDIA keys have independent allowances.

1. Validate the input and baseline. Apply both app limits before contacting any provider. Count one logical question once, regardless of fallback. Allow one active request per session. Use trusted proxy configuration for IPs. An app-level limit returns 429 with Retry-After and **zero** provider calls. The calculator and saved-scenario endpoints do not consume chat quotas.
2. Choose the first configured, verified and healthy slot in provider order, primary before spare. Skip blank, duplicate, disabled and cooling slots. Check and reserve outbound budget atomically for every upstream attempt, including probes and fallbacks. Keep one shared limiter per provider across sessions. Respect lower provider quotas and daily reset signals. A single-instance demo can use bounded, expiring in-memory counters. Document restart limitations. Use shared atomic state before scaling replicas.
3. Follow the failure table. Never race providers. Try each eligible slot at most once, maximum four total attempts per question, with **one** absolute deadline. Abort timed-out calls and cancel on disconnect. Disable implicit SDK retries. Do not wait through long cooldowns. Stop immediately on success, cancellation, deadline or exhausted candidates.
4. After successful tool validation execute only once and return verified facts. A calculator or database failure belongs to the application. Do not resend the question to another model. Late results cannot change the active draft or cause another save.

| Event | Action |
|---|---|
| Explicit invalid, expired or revoked key, e.g. confirmed 401 | Disable this credential until replacement or configuration reload. Try its spare immediately if eligible, then next provider. |
| Shared or ambiguous provider 429, outbound limit reached | Skip both keys for that provider. Honour Retry-After or reset headers. For unknown transient throttling use a conservative 60-second cooldown with jitter. Move to the other eligible provider immediately. |
| Explicit daily/free quota exhaustion or billing required | Suspend the affected provider until its reported reset or verified restoration. If reset is unknown, require entitlement recheck. No paid route. |
| Timeout, network failure, transient 5xx | Cool down the affected provider and try the other within remaining time. After cooldown allow one recovery probe on the next request. Reset on success. |
| Explicitly unsupported tool model | Disable that model until corrected, then try another verified route. |
| Bad request, access policy denial, safety refusal, ambiguous patch, untrusted tool or missing mandatory call | No blind retry or policy bypass. Return a safe error, refusal or clarification. Never render unverified numbers. |
| No eligible route remains | Return safe assistant-only unavailability (503 or deadline 504). Preserve form, saved data and results. Offer manual retry when appropriate. |

Parse Retry-After as seconds or HTTP date. Respect explicit do-not-retry signals. Never expose provider error bodies. Track request ID, provider, slot alias, resolved model, latency, attempt number, status and tool outcome without question text or secrets.

## Required proof for A3

| Controlled test | Expected trace |
|---|---|
| OR1 succeeds | OR1 only, one verified calculation. |
| OR1 revoked, OR2 healthy | OR1 → OR2. Following question skips OR1. |
| OpenRouter quota exhausted, NVIDIA healthy | OR1 → NV1. OR2 skipped. During cooldown the next question starts at NV1. |
| OR1 revoked, OR2 throttled, NV1 invalid, NV2 healthy | OR1 → OR2 → NV1 → NV2 within deadline. Same patch and baseline, one result. |
| Both providers exhausted, keys absent or all models unverified | No paid fallback. Form, calculation, list, save and reopen still work. |
| User rate limit exceeded or parallel duplicate | Reject before provider access. No key rotation. |
| Deadline, late response, malformed tool call or advice question | No unsupported financial answer, no mutation and no retry loop. |
| Cooldown expires, cancelled request, simultaneous sessions | Verify single recovery probe, cancellation and provider-wide counters with fake time. |

Record the actual route tests separately from the ten semantic evaluations. Never exhaust real free quotas deliberately to test failure. Use synthetic provider responses and a controlled clock.
