import { z } from 'zod';
import { scenarioInputsSchema } from '../common/inputs.schema.ts';
import type { AskRequest } from '../contracts.ts';

export const MAX_QUESTION_LENGTH = 1_000;

const question = z
  .string({ error: 'Type a question' })
  .trim()
  .min(1, 'Type a question')
  .max(MAX_QUESTION_LENGTH, 'Keep the question under 1,000 characters');

export const askSchema = z.strictObject({
  question,
  inputs: scenarioInputsSchema,
  rulesVersion: z.string().min(1).max(64),
  // Sent by the browser, so it is checked like any other input. It can only change this answer.
  previous: z.exactOptional(
    z.strictObject({
      question,
      answered: z.boolean(),
      inputs: scenarioInputsSchema,
      earlier: z.exactOptional(question),
    }),
  ),
}) satisfies z.ZodType<AskRequest>;
