import type { StepId, PipelineId } from './pipeline.types.js';

// ---------------------------------------------------------------------------
// Step execution context — flows through the middleware onion
// ---------------------------------------------------------------------------

export interface StepContext {
  readonly stepId: StepId;
  readonly pipelineId: PipelineId;
  attempt: number;
  readonly input: unknown;
  output?: unknown;
  readonly metadata: Record<string, unknown>;
  readonly abortController: AbortController;
}

// ---------------------------------------------------------------------------
// Middleware function signature — Koa-style onion model
// Each layer receives context and a "next" thunk to call the inner layer
// ---------------------------------------------------------------------------

export type MiddlewareFn = (
  ctx: StepContext,
  next: (ctx: StepContext) => Promise<StepContext>,
) => Promise<StepContext>;

// ---------------------------------------------------------------------------
// Middleware option discriminated union
// ---------------------------------------------------------------------------

export type RetryOptions = {
  readonly type: 'retry';
  readonly maxAttempts: number;
  readonly baseDelayMs: number;
  readonly backoff: 'linear' | 'exponential' | 'jitter';
};

export type RateLimitOptions = {
  readonly type: 'rateLimit';
  readonly concurrency: number;
};

export type CacheOptions = {
  readonly type: 'cache';
  readonly ttlMs: number;
  readonly maxSize: number;
  readonly keyFn?: (input: unknown) => string;
};

export type TimeoutOptions = {
  readonly type: 'timeout';
  readonly timeoutMs: number;
};

export type LoggerOptions = {
  readonly type: 'logger';
  readonly level: 'debug' | 'info' | 'warn';
  readonly includePayload: boolean;
};

export type MiddlewareOptions =
  | RetryOptions
  | RateLimitOptions
  | CacheOptions
  | TimeoutOptions
  | LoggerOptions;
