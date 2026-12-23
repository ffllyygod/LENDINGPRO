import { Logger } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type AppConfig, loadConfig } from '../config.ts';
import {
  MAX_ATTEMPTS,
  NoProviderAvailable,
  PROVIDER_REQUESTS_PER_MINUTE,
  ProviderRouter,
  NoUsableReply,
  RequestCancelled,
  RequestRefused,
} from './provider-router.ts';
import { toolDefinitions } from './tools.ts';

const ALL_KEYS = {
  OPENROUTER_API_KEY_1: 'secret-or-1',
  OPENROUTER_API_KEY_2: 'secret-or-2',
  NVIDIA_API_KEY_1: 'secret-nv-1',
  NVIDIA_API_KEY_2: 'secret-nv-2',
};
const config = (env: Record<string, string> = {}): AppConfig =>
  loadConfig({
    DATABASE_URL: 'postgresql://x:x@localhost/x',
    APP_ORIGIN: 'http://localhost:3000',
    ...ALL_KEYS,
    ...env,
  });

type Reply = () => Response | Promise<Response>;
const ok: Reply = () =>
  Response.json({
    model: 'resolved-model',
    choices: [
      { message: { tool_calls: [{ function: { name: 'calculate_borrowing_power', arguments: '{}' } }] } },
    ],
    usage: { prompt_tokens: 700, completion_tokens: 40 },
  });
const status =
  (code: number, headers: Record<string, string> = {}, message = 'private provider text'): Reply =>
  () =>
    Response.json({ error: { code, message } }, { status: code, headers });

/** Fake providers. Each key has its own scripted reply, and every call is recorded. */
let replies: Record<string, Reply>;
let calls: string[];
let logs: string[];

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-23T00:00:00Z') });
  replies = {};
  calls = [];
  logs = [];
  vi.spyOn(Logger.prototype, 'log').mockImplementation((line: string) => void logs.push(line));
  vi.stubGlobal('fetch', (_url: string, init: RequestInit) => {
    const key = (init.headers as Record<string, string>)['Authorization']!.replace('Bearer secret-', '');
    const slot = key.replace('-', '').toUpperCase();
    calls.push(slot);
    return new Promise<Response>((resolve, reject) => {
      init.signal!.addEventListener('abort', () => reject(new Error('aborted')));
      Promise.resolve((replies[slot] ?? ok)()).then(resolve, reject);
    });
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const ask = (router: ProviderRouter, signal = new AbortController().signal) =>
  router.ask(
    {
      system: 'system',
      question: 'PRIVATE QUESTION',
      tools: toolDefinitions(['Lender A']),
      promptVersion: 'test',
      isUsable: (reply) => reply.toolCalls[0]?.arguments !== 'nonsense',
    },
    { requestId: 'r1', signal },
  );
const callsDuring = async (action: () => Promise<unknown>) => {
  calls = [];
  await action().catch(() => undefined);
  return calls;
};

describe('choosing a provider', () => {
  it('uses only the first key while it works', async () => {
    const router = new ProviderRouter(config());
    expect(await ask(router)).toMatchObject({ provider: 'nvidia', attempts: 1, model: 'resolved-model' });
    expect(calls).toEqual(['NV1']);
  });

  it('follows the configured order and skips blank or repeated keys', async () => {
    const env = {
      AI_PROVIDER_ORDER: 'openrouter,nvidia',
      OPENROUTER_API_KEY_1: ' ',
      NVIDIA_API_KEY_2: 'secret-nv-1',
    };
    replies = { OR2: status(401), NV1: status(401) };
    const router = new ProviderRouter(config(env));
    await expect(ask(router)).rejects.toThrow(NoProviderAvailable);
    expect(calls).toEqual(['OR2', 'NV1']);
  });

  it('uses the spare key when the first is rejected, and remembers', async () => {
    replies = { NV1: status(401) };
    const router = new ProviderRouter(config());
    expect(await callsDuring(() => ask(router))).toEqual(['NV1', 'NV2']);
    expect(await callsDuring(() => ask(router))).toEqual(['NV2']);
  });

  it('never tries the spare key after a rate limit', async () => {
    replies = { NV1: status(429) };
    const router = new ProviderRouter(config());
    expect(await callsDuring(() => ask(router))).toEqual(['NV1', 'OR1']);
    expect(await callsDuring(() => ask(router))).toEqual(['OR1']);
  });

  it('works through a mix of failures within one question', async () => {
    replies = { NV1: status(401), NV2: status(429), OR1: status(401) };
    const router = new ProviderRouter(config());
    expect(await ask(router)).toMatchObject({ provider: 'openrouter', attempts: 4 });
    expect(calls).toEqual(['NV1', 'NV2', 'OR1', 'OR2']);
    expect(calls.length).toBeLessThanOrEqual(MAX_ATTEMPTS);
  });

  it('does not try elsewhere when a provider refuses the request', async () => {
    const env = { AI_PROVIDER_ORDER: 'openrouter,nvidia' };
    for (const code of [400, 403, 422]) {
      replies = { OR1: status(code) };
      calls = [];
      await expect(ask(new ProviderRouter(config(env)))).rejects.toThrow(RequestRefused);
      expect(calls).toEqual(['OR1']);
    }
  });

  it('treats a 403 from NVIDIA as a rejected key, which is how it reports one', async () => {
    replies = { NV1: status(403) };
    const router = new ProviderRouter(config({ NVIDIA_API_KEY_2: '' }));
    expect(await callsDuring(() => ask(router))).toEqual(['NV1', 'OR1']);
    expect(await callsDuring(() => ask(router))).toEqual(['OR1']);
  });

  it('reports no provider when there are no keys', async () => {
    const none = Object.fromEntries(Object.keys(ALL_KEYS).map((name) => [name, '']));
    await expect(ask(new ProviderRouter(config(none)))).rejects.toThrow(NoProviderAvailable);
    expect(calls).toEqual([]);
  });

  it('refuses a paid OpenRouter model at startup', () => {
    expect(() => config({ OPENROUTER_MODEL: 'openai/gpt-paid' })).toThrow('OPENROUTER_MODEL');
  });
});

describe('a reply without a valid tool call', () => {
  const nonsense: Reply = () =>
    Response.json({
      choices: [
        {
          message: {
            tool_calls: [{ function: { name: 'calculate_borrowing_power', arguments: 'nonsense' } }],
          },
        },
      ],
    });

  it('is asked for once more', async () => {
    let first = true;
    replies = {
      NV1: () => {
        const reply = first ? nonsense() : ok();
        first = false;
        return reply;
      },
    };
    expect(await ask(new ProviderRouter(config()))).toMatchObject({ provider: 'nvidia', attempts: 2 });
  });

  it('then goes to the next provider, without resting the first', async () => {
    replies = { NV1: nonsense };
    const router = new ProviderRouter(config());
    expect(await ask(router)).toMatchObject({ provider: 'openrouter', attempts: 3 });
    expect(calls).toEqual(['NV1', 'NV1', 'OR1']);
    replies = {};
    expect(await callsDuring(() => ask(router))).toEqual(['NV1']);
  });

  it('gives up within the attempt limit when nobody makes sense', async () => {
    replies = { NV1: nonsense, OR1: nonsense };
    await expect(ask(new ProviderRouter(config()))).rejects.toThrow(NoUsableReply);
    expect(calls).toEqual(['NV1', 'NV1', 'OR1', 'OR1']);
  });
});

describe('resting a provider', () => {
  const restAfter = async (reply: Reply) => {
    replies = { NV1: reply };
    const router = new ProviderRouter(config({ NVIDIA_API_KEY_2: '' }));
    await ask(router);
    replies = {};
    return async (ms: number) => {
      await vi.advanceTimersByTimeAsync(ms);
      return callsDuring(() => ask(router));
    };
  };

  it('waits as long as Retry-After asks, in seconds or as a date', async () => {
    const seconds = await restAfter(status(429, { 'retry-after': '120' }));
    expect(await seconds(119_000)).toEqual(['OR1']);
    expect(await seconds(2_000)).toEqual(['NV1']);

    const date = await restAfter(status(429, { 'retry-after': new Date(Date.now() + 90_000).toUTCString() }));
    expect(await date(88_000)).toEqual(['OR1']);
    expect(await date(3_000)).toEqual(['NV1']);
  });

  it('reads a reset time given in milliseconds', async () => {
    const next = await restAfter(status(429, { 'x-ratelimit-reset': String(Date.now() + 200_000) }));
    expect(await next(199_000)).toEqual(['OR1']);
    expect(await next(2_000)).toEqual(['NV1']);
  });

  it('stays off when the model is missing', async () => {
    for (const code of [404, 410]) {
      const next = await restAfter(status(code));
      expect(await next(7 * 24 * 3_600_000)).toEqual(['OR1']);
    }
  });

  it('recognises a used-up daily allowance, even inside a 200 reply', async () => {
    const next = await restAfter(() =>
      Response.json({ error: { code: 429, message: 'Rate limit exceeded: free-models-per-day' } }),
    );
    expect(await next(3_600_000)).toEqual(['OR1']);
  });

  it('tries a used-up allowance again after midnight UTC, when free allowances reset', async () => {
    for (const reply of [status(402), status(429, {}, 'free-models-per-day')]) {
      vi.setSystemTime(new Date('2026-12-23T18:00:00Z'));
      const next = await restAfter(reply);
      expect(await next(5 * 3_600_000)).toEqual(['OR1']);
      expect(await next(3_600_000 + 1)).toEqual(['NV1']);
    }
  });

  // Seen on the live site: NVIDIA refused for about ten seconds, and the
  // assistant then stayed off for a minute.
  describe('when a provider is busy and no other can answer', () => {
    const onlyNvidia = { OPENROUTER_API_KEY_1: '', OPENROUTER_API_KEY_2: '' };
    const settle = async (router: ProviderRouter, ms: number) => {
      const result = ask(router).catch((error: unknown) => error);
      await vi.advanceTimersByTimeAsync(ms);
      return result;
    };

    it('waits a few seconds and asks the same key once more', async () => {
      let refusals = 1;
      replies = { NV1: () => (refusals-- > 0 ? status(429)() : ok()) };
      const router = new ProviderRouter(config(onlyNvidia));
      expect(await settle(router, 7_000)).toMatchObject({ provider: 'nvidia', attempts: 2 });
      expect(calls).toEqual(['NV1', 'NV1']);
      expect(await callsDuring(() => ask(router))).toEqual(['NV1']);
    });

    it('waits longer each time it is refused, and never past the time limit', async () => {
      vi.spyOn(Math, 'random').mockReturnValue(0);
      const startedAt = Date.now();
      const times: number[] = [];
      const refuse = status(429);
      replies = { NV1: () => (times.push((Date.now() - startedAt) / 1_000), refuse()) };
      const router = new ProviderRouter(config(onlyNvidia));
      expect(await settle(router, 13_000)).toBeInstanceOf(NoProviderAvailable);
      expect(times.map(Math.floor)).toEqual([0, 3, 9]);
      // It now rests until second 21. The next question waits for that, and asks once.
      expect(await settle(router, 13_000)).toBeInstanceOf(NoProviderAvailable);
      expect(times.map(Math.floor)).toEqual([0, 3, 9, 21]);
      // This rest is longer than a question may take, so nothing is sent.
      expect(await settle(router, 1_000)).toBeInstanceOf(NoProviderAvailable);
      expect(times).toHaveLength(4);
    });

    it('stops waiting when the user leaves', async () => {
      replies = { NV1: status(429) };
      const user = new AbortController();
      const result = ask(new ProviderRouter(config(onlyNvidia)), user.signal).catch(
        (error: unknown) => error,
      );
      await vi.advanceTimersByTimeAsync(1_000);
      user.abort();
      expect(await result).toBeInstanceOf(RequestCancelled);
      expect(calls).toEqual(['NV1']);
    });
  });

  // Seen while testing: the backup had used its free allowance, so one slow reply
  // switched the assistant off for 30 seconds.
  it('tries a slow provider again when no other can answer', async () => {
    const quota = status(429, {}, 'free-models-per-day');
    let slow = true;
    replies = { OR1: quota, NV1: () => (slow ? new Promise<Response>(() => undefined) : ok()) };
    const router = new ProviderRouter(config());
    const first = ask(router);
    await vi.advanceTimersByTimeAsync(6_900);
    slow = false;
    await vi.advanceTimersByTimeAsync(200);
    expect(await first).toMatchObject({ provider: 'nvidia', attempts: 3 });
    expect(calls).toEqual(['NV1', 'OR1', 'NV1']);
    expect(await callsDuring(() => ask(router))).toEqual(['NV1']);
  });

  it('prefers a healthy backup to a slow provider', async () => {
    replies = { NV1: status(503) };
    const router = new ProviderRouter(config());
    expect(await callsDuring(() => ask(router))).toEqual(['NV1', 'OR1']);
    expect(await callsDuring(() => ask(router))).toEqual(['OR1']);
  });

  it('never cuts short a wait that a provider asked for', async () => {
    replies = { NV1: status(429, { 'retry-after': '40' }), OR1: status(503, { 'retry-after': '40' }) };
    const router = new ProviderRouter(config());
    expect(await callsDuring(() => ask(router))).toEqual(['NV1', 'OR1']);
    expect(await callsDuring(() => ask(router))).toEqual([]);
  });

  it('sends one test question after a rest while others skip the provider', async () => {
    replies = { NV1: status(503) };
    const router = new ProviderRouter(config());
    await ask(router);
    await vi.advanceTimersByTimeAsync(31_000);
    let finish = () => {};
    replies = { NV1: () => new Promise((resolve) => (finish = () => resolve(ok()))) };
    calls = [];
    const probe = ask(router);
    await ask(router);
    expect(calls).toEqual(['NV1', 'OR1']);
    finish();
    expect(await probe).toMatchObject({ provider: 'nvidia' });
    replies = {};
    expect(await callsDuring(() => ask(router))).toEqual(['NV1']);
  });

  it('keeps resting when a question that started earlier succeeds', async () => {
    const router = new ProviderRouter(config());
    let finish = () => {};
    replies = { NV1: () => new Promise((resolve) => (finish = () => resolve(ok()))) };
    const earlier = ask(router);
    replies = { NV1: status(429, { 'retry-after': '3600' }) };
    await ask(router);
    finish();
    expect(await earlier).toMatchObject({ provider: 'nvidia' });
    replies = {};
    expect(await callsDuring(() => ask(router))).toEqual(['OR1']);
  });
});

describe('time and volume limits', () => {
  const never: Reply = () => new Promise(() => {});

  it('gives up on a slow provider, then stops at the overall deadline', async () => {
    replies = { NV1: never, OR1: never };
    const startedAt = Date.now();
    const result = ask(new ProviderRouter(config())).catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(await result).toBeInstanceOf(NoProviderAvailable);
    expect(await result).toMatchObject({ timedOut: true });
    expect(calls).toEqual(['NV1', 'OR1']);
    const durations = logs.map((line) => (JSON.parse(line) as { duration_ms: number }).duration_ms);
    expect(durations).toEqual([7_000, 7_000]);
    expect(Date.now() - startedAt).toBeLessThanOrEqual(20_000);
  });

  it('stops at once when the user leaves', async () => {
    replies = { NV1: never };
    const user = new AbortController();
    const result = ask(new ProviderRouter(config()), user.signal).catch((error: unknown) => error);
    user.abort();
    expect(await result).toBeInstanceOf(RequestCancelled);
    expect(calls).toEqual(['NV1']);
  });

  it('shares one outbound limit per provider across all users', async () => {
    const router = new ProviderRouter(config({ OPENROUTER_API_KEY_1: '', OPENROUTER_API_KEY_2: '' }));
    for (let i = 0; i < PROVIDER_REQUESTS_PER_MINUTE; i++) await ask(router);
    await expect(ask(router)).rejects.toThrow(NoProviderAvailable);
    expect(calls).toHaveLength(PROVIDER_REQUESTS_PER_MINUTE);
    await vi.advanceTimersByTimeAsync(60_000);
    await ask(router);
    expect(calls).toHaveLength(PROVIDER_REQUESTS_PER_MINUTE + 1);
  });
});

describe('logging', () => {
  it('records the call without the question, the key or provider text', async () => {
    replies = { NV1: status(401) };
    await ask(new ProviderRouter(config()));
    expect(logs.map((line) => JSON.parse(line) as object)).toMatchObject([
      { outcome: 'credential', key_slot: 'NV1', http_status: 401, attempt: 1 },
      {
        outcome: 'ok',
        key_slot: 'NV2',
        attempt: 2,
        tools_called: ['calculate_borrowing_power'],
        'gen_ai.usage.input_tokens': 700,
        'gen_ai.usage.output_tokens': 40,
        cost_usd: 0,
      },
    ]);
    expect(logs.join()).not.toMatch(/PRIVATE QUESTION|secret|private provider text/);
  });
});
