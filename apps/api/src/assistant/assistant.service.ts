import { randomUUID } from 'node:crypto';
import type { z } from 'zod';
import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { SOLVABLE, workBackwards } from '../calculations/work-backwards.ts';
import { CalculationService } from '../calculations/calculation.service.ts';
import { ApiException } from '../common/api-exception.ts';
import type {
  AskRequest,
  AskResponse,
  CalculationResponse,
  InputField,
  PreviousQuestion,
  ScenarioInputs,
} from '../contracts.ts';
import { LenderRepository } from '../lenders/lender.repository.ts';
import type { RuleSet } from '../lenders/lender-rules.ts';
import { type Answer, answerTarget, constraints, continued, explain, whatIf } from './answer.ts';
import { clarify, decline } from './replies.ts';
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
  asksAboutDeposit,
  asksForAdvice,
  figureAskedFor,
  hideLenderNames,
  isCompleteQuestion,
  numberMentions,
  refersBack,
  termIn,
} from './question.ts';
import { MAX_QUESTION_LENGTH } from './assistant.schema.ts';
import { listChanges } from '../common/input-changes.ts';
import { RateLimit } from '../common/rate-limit.ts';
import { type Resolution, fieldsNamed, resolveChanges, withoutRepeats } from './resolve-changes.ts';
import {
  CALCULATE,
  type CalculateArguments,
  PROMPT_VERSION,
  RESPOND,
  calculateArguments,
  respondArguments,
  systemPrompt,
  toolDefinitions,
  withPrevious,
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
          question: withPrevious(request.question, request.previous),
          tools: toolDefinitions(names),
          promptVersion: PROMPT_VERSION,
          isUsable: ({ toolCalls }) => hasValidCalls(toolCalls, ruleSet),
        },
        { requestId, signal: asker.signal },
      );
      const { tool, answer } = this.answer(reply, request, baseline, ruleSet);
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
    request: AskRequest,
    baseline: CalculationResponse,
    ruleSet: RuleSet,
  ): { tool: string; answer: Omit<AskResponse, 'trace'> } {
    const [call, ...extra] = reply.toolCalls;
    if (!call) throw unverified();
    const calls = [call, ...extra];
    if (!calls.every((one) => one.name === CALCULATE || one.name === RESPOND)) throw unverified();
    const names = ruleSet.rules.map((rule) => rule.name);
    const question = hideLenderNames(request.question, names);
    const mentions = numberMentions(question);
    const followsOn = calls.some(({ name, arguments: args }) =>
      name === CALCULATE
        ? parse(calculateArguments(names), args).follows_on
        : parse(respondArguments, args).follows_on,
    );
    let previous = followsOn ? request.previous : undefined;
    // Nothing was calculated, so the next question starts where this one did.
    const say = (answer: Answer) => ({
      tool: call.name,
      answer: {
        ...answer,
        next: nextContext(request.question, previous, {
          answered: answer.kind !== 'clarify',
          inputs: previous?.inputs ?? request.inputs,
        }),
      },
    });

    const reasons = calls
      .filter((one) => one.name === RESPOND)
      .map((one) => parse(respondArguments, one.arguments).reason);
    // Advice is declined even when it is mixed with a factual question.
    if (reasons.includes('personal_advice') || asksForAdvice(question))
      return say(decline('personal_advice'));
    if (namesUnknownLender(question)) {
      return say(clarify('unknown_lender', mentions, new Intl.ListFormat('en-AU').format(names)));
    }
    if (extra.length > 0) return say(clarify('one_question', mentions));
    const changesSomething =
      call.name === CALCULATE && parse(calculateArguments(names), call.arguments).changes?.length;
    if (asksAboutDeposit(question) && !changesSomething) return say(decline('deposit'));
    const [reason] = reasons;
    if (reason === 'unrelated' || reason === 'lender_rules') return say(decline(reason));
    if (reason && reason !== 'personal_advice') {
      return say(clarify(mentions.some(({ negative }) => negative) ? 'negative_amount' : reason, mentions));
    }

    const proposal = hideNamesInQuotes(parse(calculateArguments(names), call.arguments), names);
    const shown = baseline.results.map((result) => result.maximum);
    let resolved = resolveChanges(proposal, {
      question,
      previous: previous && {
        answered: previous.answered,
        question: hideLenderNames(previous.question, names),
        ...(previous.earlier && { earlier: hideLenderNames(previous.earlier, names) }),
      },
      start: previous?.inputs ?? request.inputs,
      screen: request.inputs,
      shown,
    });
    if (previous && isCompleteQuestion(question)) {
      // The model may take a new question for a follow-up. If it stands by itself, the old one can go.
      const own = previous.answered ? withoutRepeats(proposal, question, previous, request.inputs) : proposal;
      const alone = resolveChanges(own, { question, start: request.inputs, shown });
      const isNew = previous.answered
        ? alone.ok && (alone.hasChanges || alone.target !== null) && !refersBack(question)
        : !resolved.ok;
      if (alone.ok && isNew) [resolved, previous] = [alone, undefined];
    }
    if (!resolved.ok) return say(clarify(resolved.reason, mentions, resolved.detail));

    const answer = this.calculate(proposal, question, resolved, baseline, ruleSet);
    // The user can always see which details an answer started from.
    const setAside = !previous && request.previous && differ(request.previous.inputs, request.inputs);
    const notes = [
      ...(resolved.keepsChange ? ['This keeps the change from your earlier question.'] : []),
      ...(setAside
        ? ['This starts from the details on screen, without the change from your last question.']
        : []),
      ...answer.notes,
      ...(answer.variant?.warnings ?? []).filter((warning) => !baseline.warnings?.includes(warning)),
    ];
    const next = nextContext(request.question, previous, {
      answered: answer.kind !== 'clarify',
      inputs: resolved.inputs,
    });
    return { tool: CALCULATE, answer: { ...answer, notes, next } };
  }

  private calculate(
    proposal: CalculateArguments,
    question: string,
    { inputs, hasChanges, keepsChange, notes, target }: Extract<Resolution, { ok: true }>,
    baseline: CalculationResponse,
    ruleSet: RuleSet,
  ): Answer {
    const run = (tested: ScenarioInputs) => this.calculations.calculateWith(tested, ruleSet);
    const after = run(inputs);
    const changes = listChanges(baseline.inputs, inputs);
    const chosen = ruleSet.rules.filter((rule) => proposal.lenders?.includes(rule.name));
    const keys = chosen.map((rule) => rule.key);
    const context = { before: baseline, after, changes, notes };

    if (proposal.question_type === 'work_backwards' && target) {
      if (!proposal.solve_for && namesOnlyUnsolvable(question, changes)) return clarify('not_solvable', []);
      const targets = (chosen.length > 0 ? chosen : ruleSet.rules).map((rule) =>
        workBackwards(inputs, rule, target, proposal.solve_for ?? 'income'),
      );
      return continued(answerTarget(targets, target), context);
    }
    // "And for Lender B?" asks about the last change again. Once that change is
    // on screen, it asks about the results as they are.
    const isSameAgain =
      proposal.question_type === 'test_change' ||
      (proposal.question_type === 'explain_result' &&
        !proposal.topic &&
        !/\b(?:why|how|explain)\b/i.test(question));
    const isWhatIf = hasChanges || (keepsChange && isSameAgain && !proposal.asks_meaning);
    if (isWhatIf) return whatIf(context, target, keys, figureAskedFor(question));
    if (proposal.question_type === 'find_biggest_constraint') {
      return continued(constraints(after, run, fieldsNamed(question)), context);
    }
    if (target && proposal.topic === 'monthly_repayment') {
      const isOnScreen = after.results.some((result) => target.eq(result.maximum));
      if (!isOnScreen) return clarify('repayment_amount', []);
    }
    const topic = (proposal.asks_meaning && termIn(question)) || proposal.topic;
    return continued(explain(after, keys, topic, target, proposal.asks_meaning), context);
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

/** What the page sends back with the next question. Nothing about a conversation is stored here. */
function nextContext(
  question: string,
  previous: PreviousQuestion | undefined,
  { answered, inputs }: { answered: boolean; inputs: ScenarioInputs },
): PreviousQuestion {
  if (!previous) return { question, answered, inputs };
  // Until it is answered, a question and the replies to it belong together.
  const isOpen = !previous.answered && !answered;
  const earlier = isOpen ? previous.earlier : joined(previous.earlier, previous.question);
  return {
    question: isOpen ? joined(previous.question, question) : question,
    answered,
    inputs,
    ...(earlier && { earlier }),
  };
}

/** The same limit as one question. When both do not fit, the newer one matters more. */
const joined = (older: string | undefined, newer: string) => {
  const both = older ? `${older}\n${newer}` : newer;
  return both.length <= MAX_QUESTION_LENGTH ? both : newer;
};

const differ = (one: ScenarioInputs, other: ScenarioInputs) => listChanges(one, other).length > 0;

/** The question has its lender names hidden, so the words quoted from it need the same. */
const hideNamesInQuotes = (proposal: CalculateArguments, names: string[]): CalculateArguments => ({
  ...proposal,
  changes: proposal.changes?.map((change) => ({ ...change, quote: hideLenderNames(change.quote, names) })),
  left_out: proposal.left_out && hideLenderNames(proposal.left_out, names),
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

/** "How many children could they have?" Income is only the default when nothing else is named. */
const namesOnlyUnsolvable = (question: string, changes: readonly { field: InputField }[]) => {
  const asked = fieldsNamed(question).filter((field) => !changes.some((change) => change.field === field));
  return (
    asked.length > 0 &&
    asked.every((field) => !SOLVABLE.some((solvable) => solvable === field)) &&
    !/\b(?:earn\w*|incomes?|pay|paid|salar(?:y|ies)|wages?)\b/i.test(question)
  );
};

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
