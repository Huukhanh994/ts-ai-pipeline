import type { MiddlewareFn, TimeoutOptions } from '../types/index.js';
import { TimeoutError } from '../types/index.js';

// ---------------------------------------------------------------------------
// Timeout middleware — enforces a per-step execution deadline
// ---------------------------------------------------------------------------

export function createTimeoutMiddleware(opts: TimeoutOptions): MiddlewareFn {
  return async (ctx, next) => {
    const timeoutPromise = new Promise<never>((_, reject) => {
      const timer = setTimeout(() => {
        ctx.abortController.abort();
        reject(new TimeoutError(opts.timeoutMs));
      }, opts.timeoutMs);

      // Clean up timer if the step completes before timeout
      ctx.abortController.signal.addEventListener('abort', () => clearTimeout(timer));
    });

    return Promise.race([next(ctx), timeoutPromise]);
  };
}
