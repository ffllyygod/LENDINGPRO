import { randomUUID } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import type { ToolCall } from '../assistant/provider-client.ts';
import {
  NoProviderAvailable,
  NoUsableReply,
  ProviderRouter,
  RequestCancelled,
  RequestRefused,
} from '../assistant/provider-router.ts';
import { ApiException } from '../common/api-exception.ts';
import type { LenderDraft } from '../contracts.ts';
import {
  type FillFormArguments,
  LENDER_PROMPT_VERSION,
  NOT_A_LENDER,
  draftLender,
  fillFormArguments,
  lenderPrompt,
  lenderTools,
} from './lender-draft.ts';
import { LenderService } from './lender.service.ts';

const PROBLEMS = {
  lender_unclear: 'Which lender should change? Use its name as it appears in the list.',
  nothing_found:
    'That doesn\u2019t describe a lender\u2019s rules. Try a name, a rate and any other rules you know.',
};

@Injectable()
export class LenderDraftService {
  constructor(
    private readonly lenders: LenderService,
    private readonly router: ProviderRouter,
  ) {}

  /** Reads a description into a form for a person to check. It never writes to the database. */
  async draft(description: string, signal: AbortSignal): Promise<LenderDraft> {
    const current = await this.lenders.list();
    const names = current.rules.map((rule) => rule.name);
    const startedAt = Date.now();
    try {
      const reply = await this.router.ask(
        {
          system: lenderPrompt(names),
          question: description,
          tools: lenderTools(names),
          promptVersion: LENDER_PROMPT_VERSION,
          maxTokens: 900, // eight rules, each with a quote
          isUsable: ({ toolCalls }) => readCall(toolCalls, names) !== null,
        },
        { requestId: randomUUID(), signal },
      );
      const proposal = readCall(reply.toolCalls, names);
      const draft = proposal ? draftLender(proposal, description, current.rules) : 'nothing_found';
      if (typeof draft === 'string') {
        throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, { code: draft, message: PROBLEMS[draft] });
      }
      return {
        ...draft,
        rules: current,
        trace: {
          tool: reply.toolCalls[0]!.name,
          provider: reply.provider === 'nvidia' ? 'NVIDIA' : 'OpenRouter',
          model: reply.model,
          promptVersion: LENDER_PROMPT_VERSION,
          attempts: reply.attempts,
          durationMs: Date.now() - startedAt,
        },
      };
    } catch (error) {
      throw toApiException(error);
    }
  }
}

/** Undefined means the model says this is not a lender. Null means the reply cannot be used. */
function readCall(
  calls: readonly ToolCall[],
  names: readonly string[],
): FillFormArguments | undefined | null {
  const [call, ...extra] = calls;
  if (!call || extra.length > 0) return null;
  if (call.name === NOT_A_LENDER) return undefined;
  try {
    return fillFormArguments(names).safeParse(JSON.parse(call.arguments)).data ?? null;
  } catch {
    return null;
  }
}

function toApiException(error: unknown): unknown {
  if (error instanceof NoProviderAvailable) {
    return new ApiException(
      error.timedOut ? HttpStatus.GATEWAY_TIMEOUT : HttpStatus.SERVICE_UNAVAILABLE,
      {
        code: 'assistant_unavailable',
        message: 'The AI is unavailable right now. You can still fill in the form yourself.',
      },
      error,
    );
  }
  if (error instanceof RequestRefused || error instanceof NoUsableReply) {
    return new ApiException(HttpStatus.BAD_GATEWAY, {
      code: 'answer_unverified',
      message: 'The AI couldn\u2019t read that. Try rewording it, or fill in the form yourself.',
    });
  }
  if (error instanceof RequestCancelled) {
    return new ApiException(HttpStatus.BAD_REQUEST, { code: 'cancelled', message: 'That was cancelled.' });
  }
  return error;
}
