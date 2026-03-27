import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createCacheMiddleware } from '../../../src/middleware/cache.middleware.js';
import { toStepId, toPipelineId } from '../../../src/types/index.js';
import type { StepContext } from '../../../src/types/index.js';

function makeContext(input: unknown = 'test-input'): StepContext {
  return {
    stepId: toStepId('cache-step'),
    pipelineId: toPipelineId('test-pipeline'),
    attempt: 1,
    input,
    metadata: {},
    abortController: new AbortController(),
  };
}

describe('createCacheMiddleware', () => {
  it('calls next on cache miss and stores the result', async () => {
    const middleware = createCacheMiddleware({
      type: 'cache',
      ttlMs: 10_000,
      maxSize: 10,
    });

    const ctx = makeContext();
    const next = vi.fn().mockImplementation(async (c: StepContext) => {
      return { ...c, output: 'computed-output' };
    });

    await middleware(ctx, next);
    expect(next).toHaveBeenCalledTimes(1);
  });

  it('returns cached result without calling next on cache hit', async () => {
    const middleware = createCacheMiddleware({
      type: 'cache',
      ttlMs: 10_000,
      maxSize: 10,
    });

    const next = vi.fn().mockImplementation(async (c: StepContext) => ({
      ...c,
      output: 'computed-output',
    }));

    // First call — populates cache
    await middleware(makeContext('same-input'), next);
    // Second call — should hit cache
    const ctx2 = makeContext('same-input');
    await middleware(ctx2, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(ctx2.metadata['cachedHit']).toBe(true);
    expect(ctx2.output).toBe('computed-output');
  });

  it('does not share cache between different inputs', async () => {
    const middleware = createCacheMiddleware({
      type: 'cache',
      ttlMs: 10_000,
      maxSize: 10,
    });

    const next = vi.fn().mockImplementation(async (c: StepContext) => ({ ...c, output: 'out' }));

    await middleware(makeContext('input-a'), next);
    await middleware(makeContext('input-b'), next);

    expect(next).toHaveBeenCalledTimes(2);
  });

  it('evicts entries after TTL expires', async () => {
    vi.useFakeTimers();

    const middleware = createCacheMiddleware({
      type: 'cache',
      ttlMs: 1_000,
      maxSize: 10,
    });

    const next = vi.fn().mockImplementation(async (c: StepContext) => ({ ...c, output: 'out' }));

    await middleware(makeContext(), next);

    // Advance past TTL
    vi.advanceTimersByTime(1_001);

    // Cache miss — should call next again
    await middleware(makeContext(), next);
    expect(next).toHaveBeenCalledTimes(2);

    vi.useRealTimers();
  });

  it('respects maxSize and evicts oldest entry', async () => {
    const middleware = createCacheMiddleware({
      type: 'cache',
      ttlMs: 60_000,
      maxSize: 2,
    });

    const next = vi.fn().mockImplementation(async (c: StepContext) => ({ ...c, output: 'out' }));

    await middleware(makeContext('a'), next);
    await middleware(makeContext('b'), next);
    await middleware(makeContext('c'), next); // evicts 'a'

    expect(next).toHaveBeenCalledTimes(3);

    // 'a' was evicted — should call next again
    await middleware(makeContext('a'), next);
    expect(next).toHaveBeenCalledTimes(4);
  });
});
