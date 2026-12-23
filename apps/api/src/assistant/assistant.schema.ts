import { z } from 'zod';
import { scenarioInputsSchema } from '../common/inputs.schema.ts';
import type { AskRequest } from '../contracts.ts';

export const askSchema = z.strictObject({
  question: z
    .string({ error: 'Type a question' })
    .trim()
    .min(1, 'Type a question')
    .max(1_000, 'Keep the question under 1,000 characters'),
  inputs: scenarioInputsSchema,
  rulesVersion: z.string().min(1).max(64),
}) satisfies z.ZodType<AskRequest>;
