import { describe, it, expect, vi } from 'vitest';
import { createRetryMiddleware } from '../../../src/middleware/retry.middleware.js';
import { RetryExhaustedError, ValidationError } from '../../../src/types/index.js';
import { toStepId, toPipelineId } from '../../../src/types/index.js';
import type { StepContext } from '../../../src/types/index.js';

function makeContext(): StepContext {
  return {
    stepId: toStepId('test-step'),
    pipelineId: toPipelineId('test-pipeline'),
    attempt: 1,
    input: 'test-input',
    metadata: {},
    abortController: new AbortController(),
  };
}

describe('createRetryMiddleware', () => {
  it('calls next once when it succeeds on first attempt', async () => {
    const middleware = createRetryMiddleware({
      type: 'retry',
      maxAttempts: 3,
      baseDelayMs: 0,
      backoff: 'linear',
    });

    const next = vi.fn().mockResolvedValue(makeContext());
    const ctx = makeContext();

    const result = await middleware(ctx, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(result).toBeDefined();
  });

  it('retries on failure and succeeds on second attempt', async () => {
    const middleware = createRetryMiddleware({
      type: 'retry',
      maxAttempts: 3,
      baseDelayMs: 0,
      backoff: 'linear',
    });

    let callCount = 0;
    const next = vi.fn().mockImplementation(async () => {
      callCount++;
      if (callCount === 1) throw new Error('Transient error');
      return makeContext();
    });

    await middleware(makeContext(), next);

    expect(next).toHaveBeenCalledTimes(2);
  });

  it('throws RetryExhaustedError after exhausting all attempts', async () => {
    const middleware = createRetryMiddleware({
      type: 'retry',
      maxAttempts: 3,
      baseDelayMs: 0,
      backoff: 'linear',
    });

    const next = vi.fn().mockImplementation(async () => {
      throw new Error('Permanent error');
    });

    // Attach rejection handler before awaiting to avoid unhandled rejection warning
    const assertion = expect(middleware(makeContext(), next)).rejects.toThrow(RetryExhaustedError);
    await assertion;

    expect(next).toHaveBeenCalledTimes(3);
  });

  it('does not retry on ValidationError', async () => {
    const middleware = createRetryMiddleware({
      type: 'retry',
      maxAttempts: 3,
      baseDelayMs: 0,
      backoff: 'linear',
    });

    const next = vi.fn().mockImplementation(async () => {
      throw new ValidationError('Schema mismatch');
    });

    await expect(middleware(makeContext(), next)).rejects.toThrow(ValidationError);

    expect(next).toHaveBeenCalledTimes(1);
  });

  it('increments ctx.attempt on each retry', async () => {
    const middleware = createRetryMiddleware({
      type: 'retry',
      maxAttempts: 3,
      baseDelayMs: 0,
      backoff: 'linear',
    });

    const attempts: number[] = [];
    const next = vi.fn().mockImplementation(async (ctx: StepContext) => {
      attempts.push(ctx.attempt);
      if (ctx.attempt < 3) throw new Error('Retry me');
      return ctx;
    });

    await middleware(makeContext(), next);

    expect(attempts).toEqual([1, 2, 3]);
  });

  it('records last error in metadata', async () => {
    const middleware = createRetryMiddleware({
      type: 'retry',
      maxAttempts: 2,
      baseDelayMs: 0,
      backoff: 'linear',
    });

    const ctx = makeContext();
    const next = vi.fn().mockImplementation(async () => {
      if (ctx.attempt === 1) throw new Error('First failure');
      return ctx;
    });

    await middleware(ctx, next);

    expect(ctx.metadata['lastRetryError']).toBe('First failure');
  });

  it('uses exponential backoff delay calculation', async () => {
    vi.useFakeTimers();

    const middleware = createRetryMiddleware({
      type: 'retry',
      maxAttempts: 3,
      baseDelayMs: 100,
      backoff: 'exponential',
    });

    let callCount = 0;
    const next = vi.fn().mockImplementation(async () => {
      callCount++;
      if (callCount < 3) throw new Error('Not yet');
      return makeContext();
    });

    const resultPromise = middleware(makeContext(), next);
    await vi.runAllTimersAsync();
    await resultPromise;

    expect(next).toHaveBeenCalledTimes(3);

    vi.useRealTimers();
  });
});
