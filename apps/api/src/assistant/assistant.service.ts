import { randomUUID } from 'node:crypto';
import type { z } from 'zod';
import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { CalculationService } from '../calculations/calculation.service.ts';
import { ApiException } from '../common/api-exception.ts';
import type { AskRequest, AskResponse, CalculationResponse, ScenarioInputs } from '../contracts.ts';
import { LenderRepository } from '../lenders/lender.repository.ts';
import type { RuleSet } from '../lenders/lender-rules.ts';
import { type Answer, clarify, constraints, decline, explain, whatIf } from './answer.ts';
import {
  NoProviderAvailable,
  NoUsableReply,
  ProviderRouter,
  RequestCancelled,
  RequestRefused,
  type RoutedReply,
} from './provider-router.ts';
import type { ToolCall } from './provider-client.ts';
import {
  asksForAdvice,
  asksForMeaning,
  borrowingGoal,
  hideLenderNames,
  lifeEvents,
  numberMentions,
} from './question.ts';
import { RateLimit } from '../common/rate-limit.ts';
import { fieldsNamed, resolveChanges } from './resolve-changes.ts';
import {
  CALCULATE,
  type CalculateArguments,
  PROMPT_VERSION,
  RESPOND,
  calculateArguments,
  respondArguments,
  systemPrompt,
  toolDefinitions,
} from './tools.ts';

export const QUESTIONS_PER_SESSION = 10;
export const QUESTIONS_PER_ADDRESS = 20;

export interface Asker {
  session: string;
  address: string;
  signal: AbortSignal;
}

@Injectable()
export class AssistantService {
  private readonly logger = new Logger('AiQuestions');
  private readonly perSession = new RateLimit(QUESTIONS_PER_SESSION);
  private readonly perAddress = new RateLimit(QUESTIONS_PER_ADDRESS);
  private readonly answering = new Set<string>();

  constructor(
    private readonly calculations: CalculationService,
    private readonly lenders: LenderRepository,
    private readonly router: ProviderRouter,
  ) {}

  /** Reads and calculates only. Nothing here can save or change a scenario. */
  async ask(request: AskRequest, asker: Asker): Promise<AskResponse> {
    const ruleSet = await this.lenders.loadRuleSet();
    if (ruleSet.version !== request.rulesVersion) throw ApiException.rulesChanged('ask');
    const baseline = this.calculations.calculateWith(request.inputs, ruleSet);

    this.checkLimits(asker);
    this.answering.add(asker.session);
    const names = ruleSet.rules.map((rule) => rule.name);
    const startedAt = Date.now();
    const requestId = randomUUID();
    let outcome = 'failed';
    try {
      const reply = await this.router.ask(
        {
          system: systemPrompt(names),
          question: request.question,
          tools: toolDefinitions(names),
          promptVersion: PROMPT_VERSION,
          isUsable: ({ toolCalls }) => hasValidCalls(toolCalls, ruleSet),
        },
        { requestId, signal: asker.signal },
      );
      const { tool, answer } = this.answer(
        reply,
        hideLenderNames(request.question, names),
        baseline,
        ruleSet,
      );
      outcome = answer.kind;
      return {
        ...answer,
        trace: {
          tool,
          provider: reply.provider === 'nvidia' ? 'NVIDIA' : 'OpenRouter',
          model: reply.model,
          promptVersion: PROMPT_VERSION,
          attempts: reply.attempts,
          durationMs: Date.now() - startedAt,
        },
      };
    } catch (error) {
      throw toApiException(error);
    } finally {
      this.answering.delete(asker.session);
      this.logger.log(
        JSON.stringify({
          event: 'ai_question',
          request_id: requestId,
          outcome,
          duration_ms: Date.now() - startedAt,
        }),
      );
    }
  }

  /** Checks the model's tool call, then builds the answer from the calculator. */
  private answer(
    reply: RoutedReply,
    question: string,
    baseline: CalculationResponse,
    ruleSet: RuleSet,
  ): { tool: string; answer: Answer } {
    const [call, ...extra] = reply.toolCalls;
    if (!call) throw unverified();
    const mentions = numberMentions(question);
    const names = ruleSet.rules.map((rule) => rule.name);
    const unknownLender = () =>
      clarify('unknown_lender', mentions, new Intl.ListFormat('en-AU').format(names));

    if (call.name === RESPOND && extra.length === 0) {
      const { reason } = parse(respondArguments, call.arguments);
      if (reason === 'personal_advice') return { tool: RESPOND, answer: decline(reason) };
      if (namesUnknownLender(question)) return { tool: RESPOND, answer: unknownLender() };
      if (reason === 'unrelated' || reason === 'lender_rules') {
        return { tool: RESPOND, answer: decline(reason) };
      }
      // "What if they lose their job?" deserves a better question than "I couldn't match that".
      const known = mentions.some((mention) => mention.negative)
        ? 'negative_amount'
        : lifeEvents(question)[0];
      return { tool: RESPOND, answer: clarify(known ?? reason, mentions) };
    }
    if (![call, ...extra].every((one) => one.name === CALCULATE || one.name === RESPOND)) throw unverified();
    // Advice is declined even when it is mixed with a factual question.
    const adviceCall = [call, ...extra].some(
      (one) => one.name === RESPOND && parse(respondArguments, one.arguments).reason === 'personal_advice',
    );
    if (adviceCall || asksForAdvice(question)) return { tool: call.name, answer: decline('personal_advice') };
    if (extra.length > 0) return { tool: call.name, answer: clarify('one_question', mentions) };

    const proposal = parse(calculateArguments(names), call.arguments);
    if (namesUnknownLender(question)) return { tool: CALCULATE, answer: unknownLender() };

    return { tool: CALCULATE, answer: this.calculate(proposal, question, baseline, ruleSet) };
  }

  private calculate(
    proposal: CalculateArguments,
    question: string,
    baseline: CalculationResponse,
    ruleSet: RuleSet,
  ): Answer {
    const resolved = resolveChanges(proposal, question, baseline.inputs);
    if (!resolved.ok) return clarify(resolved.reason, numberMentions(question), resolved.detail);

    const run = (inputs: ScenarioInputs) => this.calculations.calculateWith(inputs, ruleSet);
    const isWhatIf = proposal.question_type === 'test_change' || resolved.changes.length > 0;
    if (isWhatIf) {
      return whatIf(baseline, run(resolved.inputs), resolved.changes, resolved.notes, resolved.goal);
    }
    // The model picked the calculator, so run it again rather than reuse a figure.
    const fresh = run(baseline.inputs);
    if (proposal.question_type === 'find_biggest_constraint') {
      return constraints(fresh, run, fieldsNamed(question));
    }
    const goal = borrowingGoal(question, numberMentions(question));
    if (goal && proposal.topic === 'monthly_repayment') {
      const isOnScreen = fresh.results.some((result) => goal.eq(result.maximum));
      if (!isOnScreen) return clarify('repayment_amount', []);
    }
    const keys = proposal.lenders?.map((name) => ruleSet.rules.find((rule) => rule.name === name)!.key);
    return explain(fresh, keys, proposal.topic, goal, asksForMeaning(question));
  }

  /** All limits are checked before any provider is contacted. */
  private checkLimits({ session, address }: Asker): void {
    if (this.answering.has(session)) {
      throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, {
        code: 'question_in_progress',
        message: 'Your last question is still being answered. Wait for it to finish.',
      });
    }
    const wait =
      this.perAddress.wait(address) || this.perSession.take(session) || this.perAddress.take(address);
    if (wait > 0) throw new TooManyQuestions(Math.ceil(wait / 1_000));
  }
}

export class TooManyQuestions extends ApiException {
  constructor(readonly retryAfterSeconds: number) {
    super(HttpStatus.TOO_MANY_REQUESTS, {
      code: 'too_many_questions',
      message: `That\u2019s a lot of questions at once. Try again in ${retryAfterSeconds} ${retryAfterSeconds === 1 ? 'second' : 'seconds'}.`,
    });
  }
}

const unverified = () =>
  new ApiException(HttpStatus.BAD_GATEWAY, {
    code: 'answer_unverified',
    message:
      'I couldn\u2019t verify an answer to that. Your comparison is still correct. Try rewording the question.',
  });

/** At least one call, only to our two tools, each with arguments that match its schema. */
function hasValidCalls(calls: readonly ToolCall[], { rules }: RuleSet): boolean {
  const schemas = new Map<string, z.ZodType>([
    [CALCULATE, calculateArguments(rules.map((rule) => rule.name))],
    [RESPOND, respondArguments],
  ]);
  return (
    calls.length > 0 &&
    calls.every((call) => {
      try {
        return schemas.get(call.name)?.safeParse(JSON.parse(call.arguments)).success ?? false;
      } catch {
        return false;
      }
    })
  );
}

function parse<T>(schema: { safeParse(value: unknown): { success: boolean; data?: T } }, text: string): T {
  try {
    const result = schema.safeParse(JSON.parse(text));
    if (result.success) return result.data as T;
  } catch {
    // Not JSON. Treated the same as wrong arguments.
  }
  throw unverified();
}

/**
 * "Lender Z" must be questioned, not quietly answered with other lenders. The
 * known names are already hidden. "Which lender I use" is not about a Lender I.
 */
const namesUnknownLender = (question: string) => /\blender (?!I\b)[a-z0-9]\b(?!['’])/i.test(question);

function toApiException(error: unknown): unknown {
  if (error instanceof NoProviderAvailable) {
    const message =
      'The assistant is unavailable right now. The calculator and your saved scenarios still work. Try again in a minute.';
    return new ApiException(
      error.timedOut ? HttpStatus.GATEWAY_TIMEOUT : HttpStatus.SERVICE_UNAVAILABLE,
      { code: 'assistant_unavailable', message },
      error,
    );
  }
  if (error instanceof RequestRefused || error instanceof NoUsableReply) return unverified();
  if (error instanceof RequestCancelled) {
    return new ApiException(HttpStatus.BAD_REQUEST, {
      code: 'cancelled',
      message: 'The question was cancelled.',
    });
  }
  return error;
}
