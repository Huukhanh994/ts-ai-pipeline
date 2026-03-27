import { z } from 'zod';

// ---------------------------------------------------------------------------
// Zod-validated environment configuration
//
// Validates process.env at startup and fails fast with clear error messages.
// The `Env` type is derived FROM the runtime schema — no duplication.
// ---------------------------------------------------------------------------

const envSchema = z.object({
  OPENAI_API_KEY: z.string().min(1).optional(),
  ANTHROPIC_API_KEY: z.string().min(1).optional(),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  RATE_LIMIT_RPS: z.coerce.number().int().positive().default(10),
  CACHE_TTL_MS: z.coerce.number().int().positive().default(60_000),
});

export type Env = z.infer<typeof envSchema>;

export function loadEnv(): Env {
  const result = envSchema.safeParse(process.env);

  if (!result.success) {
    const issues = result.error.issues
      .map((issue) => `  ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }

  return result.data;
}

let cachedEnv: Env | undefined;

export function getEnv(): Env {
  if (cachedEnv === undefined) {
    cachedEnv = loadEnv();
  }
  return cachedEnv;
}
