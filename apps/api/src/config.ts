import { z } from 'zod';

/** A blank line in an env file means the key is not set. */
const optionalSecret = z
  .string()
  .trim()
  .optional()
  .transform((value) => value || undefined);

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/, error: 'must be a PostgreSQL connection URL' }),
  APP_ORIGIN: z.url({
    protocol: /^https?$/,
    error: 'must be the web app origin, such as http://localhost:3000',
  }),
  /** Commit being served. Render sets this, and the deploy job waits for it. */
  RENDER_GIT_COMMIT: z.string().default('local'),

  // Optional too. Without it, nobody can change lender rules through the app.
  ADMIN_PASSWORD: optionalSecret.refine(
    (value) => value === undefined || /^[\x21-\x7e]{16,128}$/.test(value),
    {
      error: 'must be 16 to 128 letters, numbers or symbols, without spaces',
    },
  ),

  // The assistant is optional. Without a key it is off, and everything else works.
  NVIDIA_API_KEY_1: optionalSecret,
  NVIDIA_API_KEY_2: optionalSecret,
  OPENROUTER_API_KEY_1: optionalSecret,
  OPENROUTER_API_KEY_2: optionalSecret,
  NVIDIA_MODEL: z.string().min(1).default('nvidia/nemotron-3.5-super-vl-120b-a12b'),
  OPENROUTER_MODEL: z
    .string()
    .endsWith(':free', 'must be a free model, ending in ":free"')
    .default('nvidia/nemotron-3.5-lightning:free'),
  AI_PROVIDER_ORDER: z
    .string()
    .default('nvidia,openrouter')
    .transform((value) => value.split(',').map((name) => name.trim()))
    .pipe(z.array(z.enum(['nvidia', 'openrouter'])).min(1)),
});

export type AppConfig = z.infer<typeof envSchema>;
export const APP_CONFIG = Symbol('APP_CONFIG');

/** Fails at startup and names the bad variables, never their values. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const result = envSchema.safeParse(env);
  if (result.success) return result.data;
  const problems = result.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`);
  throw new Error(`Invalid environment configuration\n  ${problems.join('\n  ')}`);
}
