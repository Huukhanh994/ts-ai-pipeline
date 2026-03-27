import type { MiddlewareFn, CacheOptions, StepContext } from '../types/index.js';
import { hashInput } from '../utils/index.js';

// ---------------------------------------------------------------------------
// In-memory LRU cache middleware
// Caches step outputs by a hash of (stepId + input).
// Cache hits set ctx.metadata.cachedHit = true so the executor can record it.
// ---------------------------------------------------------------------------

interface CacheEntry {
  value: unknown;
  expiresAt: number;
}

export function createCacheMiddleware(opts: CacheOptions): MiddlewareFn {
  const cache = new Map<string, CacheEntry>();

  function buildKey(ctx: StepContext): string {
    if (opts.keyFn !== undefined) {
      return `${ctx.stepId}:${opts.keyFn(ctx.input)}`;
    }
    return `${ctx.stepId}:${hashInput(ctx.input)}`;
  }

  function evictExpired(): void {
    const now = Date.now();
    for (const [key, entry] of cache) {
      if (entry.expiresAt < now) {
        cache.delete(key);
      }
    }
  }

  function evictOldest(): void {
    const firstKey = cache.keys().next().value;
    if (firstKey !== undefined) {
      cache.delete(firstKey);
    }
  }

  return async (ctx: StepContext, next: (ctx: StepContext) => Promise<StepContext>) => {
    const key = buildKey(ctx);
    const now = Date.now();

    const cached = cache.get(key);
    if (cached !== undefined && cached.expiresAt > now) {
      ctx.output = cached.value;
      ctx.metadata['cachedHit'] = true;
      return ctx;
    }

    const resultCtx = await next(ctx);

    // Store the output in cache
    evictExpired();
    if (cache.size >= opts.maxSize) {
      evictOldest();
    }

    cache.set(key, {
      value: resultCtx.output,
      expiresAt: now + opts.ttlMs,
    });

    return resultCtx;
  };
}
