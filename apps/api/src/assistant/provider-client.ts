import { z } from 'zod';

export type ProviderName = 'nvidia' | 'openrouter';

export interface ProviderRequest {
  provider: ProviderName;
  apiKey: string;
  model: string;
  system: string;
  question: string;
  tools: ToolDefinition[];
  /** Room for the tool call. Most need far less. */
  maxTokens?: number;
}

export interface ToolDefinition {
  type: string;
  function: { name: string; description: string; parameters: unknown };
}

export interface ToolCall {
  name: string;
  /** Raw JSON text from the model. Not checked yet. */
  arguments: string;
}

export interface ProviderReply {
  toolCalls: ToolCall[];
  model: string;
  inputTokens: number | null;
  outputTokens: number | null;
  costUsd: number | null;
}

export type FailureKind =
  /** The key is wrong or revoked. */
  | 'credential'
  /** Too many requests. */
  | 'throttled'
  /** The free allowance is used up or payment is required. */
  | 'quota'
  /** No answer in time. */
  | 'timeout'
  /** Network trouble or a server error. */
  | 'transient'
  /** The model does not exist or cannot use tools. */
  | 'model'
  /** It answered, but not with a valid tool call. */
  | 'unusable'
  /** Refused for another reason. Asking elsewhere would not be right. */
  | 'refused';

/** Carries only a category and a wait time. Provider messages are never kept, logged or shown. */
export class ProviderFailure extends Error {
  constructor(
    readonly kind: FailureKind,
    readonly status: number | null = null,
    readonly retryAfterMs: number | null = null,
  ) {
    super(`provider ${kind}`);
  }
}

const URLS: Record<ProviderName, string> = {
  nvidia: 'https://integrate.api.nvidia.com/v1/chat/completions',
  openrouter: 'https://openrouter.ai/api/v1/chat/completions',
};

// Choosing a tool needs no long reasoning. Turning it off made replies several
// times faster, and the server checks every choice anyway.
const EXTRAS: Record<ProviderName, object> = {
  nvidia: { chat_template_kwargs: { enable_thinking: false } },
  openrouter: {
    reasoning: { enabled: false },
    // Only hosts that support tools, and never a paid fallback.
    provider: { require_parameters: true, max_price: { prompt: 0, completion: 0 } },
  },
};

const replySchema = z.object({
  model: z.string().optional(),
  choices: z
    .array(
      z.object({
        message: z.object({
          tool_calls: z
            .array(z.object({ function: z.object({ name: z.string(), arguments: z.string() }) }))
            .nullish(),
        }),
      }),
    )
    .min(1),
  usage: z
    .object({
      prompt_tokens: z.number().optional(),
      completion_tokens: z.number().optional(),
      cost: z.number().optional(),
    })
    .nullish(),
});

/** Sends one request with plain fetch, so there are no hidden retries. */
export async function callProvider(request: ProviderRequest, signal: AbortSignal): Promise<ProviderReply> {
  const { provider, apiKey, model, system, question, tools, maxTokens = 500 } = request;
  let response: Response;
  let body: unknown;
  try {
    response = await fetch(URLS[provider], {
      method: 'POST',
      signal,
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: question },
        ],
        tools,
        tool_choice: 'required',
        temperature: 0,
        max_tokens: maxTokens,
        ...EXTRAS[provider],
      }),
    });
    body = await response.json().catch(() => null);
    signal.throwIfAborted(); // the body may have been cut off by the timeout
  } catch {
    throw new ProviderFailure(signal.aborted ? 'timeout' : 'transient');
  }
  if (!response.ok) throw describeFailure(provider, response.status, response.headers, body);

  const parsed = replySchema.safeParse(body);
  // OpenRouter can report an upstream error inside a 200 reply.
  if (!parsed.success) {
    const code = errorCode(body);
    throw code === null
      ? new ProviderFailure('transient', 200)
      : describeFailure(provider, code, response.headers, body);
  }
  const { choices, usage, model: resolved } = parsed.data;
  return {
    toolCalls: (choices[0]!.message.tool_calls ?? []).map((call) => call.function),
    model: resolved ?? model,
    inputTokens: usage?.prompt_tokens ?? null,
    outputTokens: usage?.completion_tokens ?? null,
    costUsd: usage?.cost ?? null,
  };
}

const errorSchema = z.object({
  error: z.object({
    code: z.number().optional(),
    message: z.string().optional(),
    metadata: z.object({ headers: z.record(z.string(), z.unknown()).optional() }).optional(),
  }),
});

function errorCode(body: unknown): number | null {
  const parsed = errorSchema.safeParse(body);
  return parsed.success ? (parsed.data.error.code ?? null) : null;
}

function describeFailure(
  provider: ProviderName,
  status: number,
  headers: Headers,
  body: unknown,
): ProviderFailure {
  const parsed = errorSchema.safeParse(body);
  const error = parsed.success ? parsed.data.error : undefined;
  const wait = retryAfter(headers, error?.metadata?.headers);

  // NVIDIA answers a wrong or revoked key with 403. OpenRouter uses 403 for refused content.
  if (status === 401 || (status === 403 && provider === 'nvidia'))
    return new ProviderFailure('credential', status);
  if (status === 402) return new ProviderFailure('quota', status, wait);
  if (status === 429) {
    const daily = /per[- ]day|daily/i.test(error?.message ?? '');
    return new ProviderFailure(daily ? 'quota' : 'throttled', status, wait);
  }
  if (status === 404 || status === 410) return new ProviderFailure('model', status);
  if (status === 408 || status >= 500) return new ProviderFailure('transient', status, wait);
  return new ProviderFailure('refused', status);
}

/** Reads Retry-After in seconds or as a date, or OpenRouter's reset time in milliseconds. */
function retryAfter(headers: Headers, nested: Record<string, unknown> | undefined): number | null {
  const header = headers.get('retry-after');
  if (header !== null) {
    const seconds = Number(header);
    const wait = Number.isFinite(seconds) ? seconds * 1_000 : Date.parse(header) - Date.now();
    if (Number.isFinite(wait) && wait > 0) return wait;
  }
  const reset = Number(headers.get('x-ratelimit-reset') ?? nested?.['X-RateLimit-Reset'] ?? NaN);
  const wait = reset - Date.now();
  return Number.isFinite(wait) && wait > 0 ? wait : null;
}
