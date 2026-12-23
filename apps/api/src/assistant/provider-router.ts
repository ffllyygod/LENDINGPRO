import { Inject, Injectable, Logger } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../config.ts';
import {
  callProvider,
  type FailureKind,
  ProviderFailure,
  type ProviderName,
  type ProviderReply,
  type ProviderRequest,
} from './provider-client.ts';
import { RateLimit } from '../common/rate-limit.ts';

/** One budget for a question, however many providers it takes. */
export const TOTAL_TIMEOUT_MS = 15_000;
export const ATTEMPT_TIMEOUT_MS = 7_000;
export const MAX_ATTEMPTS = 4;
export const PROVIDER_REQUESTS_PER_MINUTE = 15;
const THROTTLED_WAIT_MS = 60_000;
const TRANSIENT_WAIT_MS = 30_000;
const MIN_USEFUL_MS = 500;
/** Models usually answer within three seconds, so a last try needs at least that long. */
const LAST_RESORT_MS = 3_000;

interface Slot {
  /** Used in logs instead of anything derived from the key. */
  alias: string;
  apiKey: string;
  rejected: boolean;
}

interface Provider {
  name: ProviderName;
  model: string;
  slots: Slot[];
  /** When it may be tried again. Infinity means not until a restart. */
  restingUntil: number;
  /** It rests only because it was slow or had a hiccup, and set no time to come back. */
  isMerelySlow: boolean;
  /** After a rest, one question tests the provider while others skip it. */
  probing: boolean;
}

export class NoProviderAvailable extends Error {
  constructor(readonly timedOut: boolean) {
    super('no AI provider available');
  }
}
/** The provider answered, but refused the request. Trying elsewhere would be working around it. */
export class RequestRefused extends Error {}
/** Every provider that answered did so without a valid tool call. */
export class NoUsableReply extends Error {}
export class RequestCancelled extends Error {}

export interface RoutedRequest extends Pick<ProviderRequest, 'system' | 'question' | 'tools' | 'maxTokens'> {
  /** Logged with every call. */
  promptVersion: string;
  /** Checks the tool call. A reply that fails is asked for once more, then sent to the next provider. */
  isUsable: (reply: ProviderReply) => boolean;
}

export interface RoutedReply extends ProviderReply {
  provider: ProviderName;
  attempts: number;
}

/**
 * Tries providers in order until one answers. The second key of a provider is a
 * spare for a rejected key. It is never used after a rate limit, because both
 * keys share the same allowance.
 */
@Injectable()
export class ProviderRouter {
  private readonly logger = new Logger('AiCalls');
  private readonly providers: Provider[];
  private readonly outbound = new RateLimit(PROVIDER_REQUESTS_PER_MINUTE);

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    const settings: Record<ProviderName, { model: string; alias: string; keys: (string | undefined)[] }> = {
      nvidia: {
        model: config.NVIDIA_MODEL,
        alias: 'NV',
        keys: [config.NVIDIA_API_KEY_1, config.NVIDIA_API_KEY_2],
      },
      openrouter: {
        model: config.OPENROUTER_MODEL,
        alias: 'OR',
        keys: [config.OPENROUTER_API_KEY_1, config.OPENROUTER_API_KEY_2],
      },
    };
    this.providers = [...new Set(config.AI_PROVIDER_ORDER)].map((name) => {
      const { model, alias, keys } = settings[name];
      const slots = keys
        .map((apiKey, index) => ({ alias: `${alias}${index + 1}`, apiKey, rejected: false }))
        .filter((slot): slot is Slot => slot.apiKey !== undefined)
        .filter((slot, index, all) => all.findIndex((other) => other.apiKey === slot.apiKey) === index);
      return { name, model, slots, restingUntil: 0, isMerelySlow: false, probing: false };
    });
  }

  async ask(
    request: RoutedRequest,
    context: { requestId: string; signal: AbortSignal },
  ): Promise<RoutedReply> {
    const deadline = Date.now() + TOTAL_TIMEOUT_MS;
    let attempts = 0;
    let timedOut = false;
    let unusable = 0;

    for (const { provider, isLastResort } of this.route()) {
      if (isLastResort && deadline - Date.now() < LAST_RESORT_MS) break;
      const isProbe = isLastResort ? false : this.claim(provider);
      if (isProbe === null) continue;
      try {
        const slots = provider.slots.filter((slot) => !slot.rejected);
        let askedAgain = false;
        for (let slot = slots.shift(); slot; slot = slots.shift()) {
          const timeLeft = deadline - Date.now();
          if (timeLeft < MIN_USEFUL_MS) throw new NoProviderAvailable(true);
          if (attempts >= MAX_ATTEMPTS) throw new NoProviderAvailable(false);
          if (this.outbound.take(provider.name) > 0) break;

          attempts += 1;
          const outcome = await this.attempt(provider, slot, request, context, attempts, timeLeft);
          if (outcome instanceof ProviderFailure) {
            timedOut = outcome.kind === 'timeout';
            if (outcome.kind === 'refused') throw new RequestRefused();
            if (outcome.kind === 'unusable') {
              unusable += 1;
              if (askedAgain) break;
              askedAgain = true;
              slots.unshift(slot);
              continue;
            }
            this.recordFailure(provider, slot, outcome);
            if (outcome.kind !== 'credential') break;
            continue;
          }
          // Another question may have been told to wait in the meantime, so only a probe ends a rest.
          if (isProbe || isLastResort) provider.restingUntil = 0;
          return { ...outcome, provider: provider.name, attempts };
        }
      } finally {
        if (isProbe) provider.probing = false;
      }
    }
    if (unusable > 0) throw new NoUsableReply();
    throw new NoProviderAvailable(timedOut || deadline - Date.now() < MIN_USEFUL_MS);
  }

  /**
   * Every provider in order, then any that is resting only because it was slow.
   * Resting is meant to favour a healthy provider. When there is none, one slow
   * reply must not switch the assistant off for everyone.
   */
  private *route(): Generator<{ provider: Provider; isLastResort: boolean }> {
    for (const provider of this.providers) yield { provider, isLastResort: false };
    for (const provider of this.providers) {
      if (provider.isMerelySlow && Date.now() < provider.restingUntil) yield { provider, isLastResort: true };
    }
  }

  /** Returns null when the provider should be skipped, or whether this question is its test. */
  private claim(provider: Provider): boolean | null {
    if (provider.slots.every((slot) => slot.rejected) || provider.probing) return null;
    if (provider.restingUntil === 0) return false;
    if (Date.now() < provider.restingUntil) return null;
    provider.probing = true;
    return true;
  }

  private recordFailure(provider: Provider, slot: Slot, { kind, retryAfterMs }: ProviderFailure): void {
    const rest = (ms: number) => (provider.restingUntil = Math.max(provider.restingUntil, Date.now() + ms));
    if (kind !== 'credential') {
      provider.isMerelySlow = (kind === 'timeout' || kind === 'transient') && retryAfterMs === null;
    }
    switch (kind) {
      case 'credential':
        slot.rejected = true;
        return;
      case 'throttled':
        // A little randomness stops every waiting question from returning at once.
        rest(retryAfterMs ?? THROTTLED_WAIT_MS * (1 + Math.random() / 4));
        return;
      case 'timeout':
      case 'transient':
        rest(retryAfterMs ?? TRANSIENT_WAIT_MS);
        return;
      case 'quota':
        rest(retryAfterMs ?? Infinity);
        return;
      case 'model':
        rest(Infinity);
        return;
      case 'unusable':
      case 'refused':
        return; // says nothing about whether the provider is healthy
    }
  }

  private async attempt(
    provider: Provider,
    slot: Slot,
    { isUsable, promptVersion, ...request }: RoutedRequest,
    { requestId, signal }: { requestId: string; signal: AbortSignal },
    attempt: number,
    timeLeft: number,
  ): Promise<ProviderReply | ProviderFailure> {
    const startedAt = Date.now();
    const knownTools = request.tools.map((tool) => tool.function.name);
    const timeout = new AbortController();
    const timer = setTimeout(() => timeout.abort(), Math.min(ATTEMPT_TIMEOUT_MS, timeLeft));
    const log = (outcome: 'ok' | 'cancelled' | FailureKind, reply?: ProviderReply, status?: number | null) =>
      // Names follow the OpenTelemetry conventions for generative AI. The question,
      // the arguments and the client's figures are left out on purpose.
      this.logger.log(
        JSON.stringify({
          event: 'ai_call',
          request_id: requestId,
          prompt_version: promptVersion,
          'gen_ai.provider.name': provider.name,
          'gen_ai.request.model': provider.model,
          'gen_ai.response.model': reply?.model ?? null,
          'gen_ai.usage.input_tokens': reply?.inputTokens ?? null,
          'gen_ai.usage.output_tokens': reply?.outputTokens ?? null,
          // A name the model made up could contain anything, so it is not copied.
          tools_called:
            reply?.toolCalls.map(({ name }) => (knownTools.includes(name) ? name : 'unknown')) ?? [],
          cost_usd: reply ? (reply.costUsd ?? 0) : null,
          price_basis: 'free tier',
          key_slot: slot.alias,
          attempt,
          duration_ms: Date.now() - startedAt,
          outcome,
          http_status: status ?? null,
        }),
      );
    try {
      const reply = await callProvider(
        { ...request, provider: provider.name, model: provider.model, apiKey: slot.apiKey },
        AbortSignal.any([signal, timeout.signal]),
      );
      if (!isUsable(reply)) {
        log('unusable', reply);
        return new ProviderFailure('unusable');
      }
      log('ok', reply);
      return reply;
    } catch (error) {
      if (signal.aborted) {
        log('cancelled');
        throw new RequestCancelled();
      }
      if (!(error instanceof ProviderFailure)) throw error;
      log(error.kind, undefined, error.status);
      return error;
    } finally {
      clearTimeout(timer);
    }
  }
}
