import pLimit from 'p-limit';
import type { MiddlewareFn, RateLimitOptions } from '../types/index.js';

// ---------------------------------------------------------------------------
// Rate-limit middleware using p-limit for concurrency control
// The limiter is shared across all calls via closure, so the entire pipeline
// respects the same concurrency cap — not just individual steps.
// ---------------------------------------------------------------------------

export function createRateLimitMiddleware(opts: RateLimitOptions): MiddlewareFn {
  const limit = pLimit(opts.concurrency);

  return async (ctx, next) => {
    return limit(() => next(ctx));
  };
}
