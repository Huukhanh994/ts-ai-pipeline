import type { MiddlewareFn, RetryOptions, StepContext } from '../types/index.js';
import { RetryExhaustedError, PipelineError } from '../types/index.js';
import { sleep } from '../utils/index.js';

// ---------------------------------------------------------------------------
// Retry middleware with configurable backoff strategies
// ---------------------------------------------------------------------------

function calculateDelay(
  attempt: number,
  baseDelayMs: number,
  backoff: RetryOptions['backoff'],
): number {
  switch (backoff) {
    case 'linear':
      return baseDelayMs * attempt;
    case 'exponential':
      return baseDelayMs * Math.pow(2, attempt - 1);
    case 'jitter':
      // Full jitter: random delay between 0 and the exponential cap
      return Math.random() * baseDelayMs * Math.pow(2, attempt - 1);
  }
}

export function createRetryMiddleware(opts: RetryOptions): MiddlewareFn {
  return async (ctx: StepContext, next: (ctx: StepContext) => Promise<StepContext>) => {
    let lastError: Error = new Error('Unknown error');

    for (let attempt = 1; attempt <= opts.maxAttempts; attempt++) {
      ctx.attempt = attempt;

      try {
        return await next(ctx);
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error));

        // Don't retry on non-retriable errors
        if (error instanceof PipelineError && error.code === 'VALIDATION_ERROR') {
          throw error;
        }

        if (attempt < opts.maxAttempts) {
          const delay = calculateDelay(attempt, opts.baseDelayMs, opts.backoff);
          ctx.metadata['lastRetryError'] = lastError.message;
          ctx.metadata['retryAttempt'] = attempt;
          await sleep(delay);
        }
      }
    }

    throw new RetryExhaustedError(opts.maxAttempts, lastError);
  };
}
