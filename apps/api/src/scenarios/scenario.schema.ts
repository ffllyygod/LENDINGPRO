import { z } from 'zod';
import { scenarioInputsSchema } from '../common/inputs.schema.ts';
import type { SaveScenarioRequest, UpdateScenarioRequest } from '../contracts.ts';

export const saveScenarioSchema = z.strictObject({
  name: z
    .string({ error: 'Enter a name for this scenario' })
    .trim()
    .min(1, 'Enter a name for this scenario')
    .max(80, 'Use 80 characters or fewer')
    .regex(/^\P{Cc}*$/u, 'Remove the hidden characters from the name')
    .regex(/[\p{L}\p{N}\p{P}\p{S}]/u, 'Enter a name for this scenario'),
  inputs: scenarioInputsSchema,
  rulesVersion: z.string().min(1).max(64),
}) satisfies z.ZodType<SaveScenarioRequest>;

export const updateScenarioSchema = saveScenarioSchema.extend({
  revision: z.int().min(1),
}) satisfies z.ZodType<UpdateScenarioRequest>;
