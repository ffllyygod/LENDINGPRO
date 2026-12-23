import { z } from 'zod';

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
