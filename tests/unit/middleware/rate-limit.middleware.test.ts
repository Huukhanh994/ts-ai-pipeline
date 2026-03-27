import { describe, it, expect, vi } from 'vitest';
import { createRateLimitMiddleware } from '../../../src/middleware/rate-limit.middleware.js';
import { toStepId, toPipelineId } from '../../../src/types/index.js';
import type { StepContext } from '../../../src/types/index.js';

function makeContext(): StepContext {
  return {
    stepId: toStepId('rl-step'),
    pipelineId: toPipelineId('test-pipeline'),
    attempt: 1,
    input: 'input',
    metadata: {},
    abortController: new AbortController(),
  };
}

describe('createRateLimitMiddleware', () => {
  it('allows calls within concurrency limit', async () => {
    const middleware = createRateLimitMiddleware({ type: 'rateLimit', concurrency: 5 });
    const next = vi.fn().mockResolvedValue(makeContext());

    await Promise.all([
      middleware(makeContext(), next),
      middleware(makeContext(), next),
      middleware(makeContext(), next),
    ]);

    expect(next).toHaveBeenCalledTimes(3);
  });

  it('limits concurrent executions to the concurrency cap', async () => {
    const middleware = createRateLimitMiddleware({ type: 'rateLimit', concurrency: 1 });

    const order: number[] = [];
    let callCount = 0;

    const next = vi.fn().mockImplementation(async (ctx: StepContext): Promise<StepContext> => {
      const myIndex = ++callCount;
      // Small delay to let subsequent calls queue up
      await new Promise((r) => setTimeout(r, 10));
      order.push(myIndex);
      return ctx;
    });

    await Promise.all([
      middleware(makeContext(), next),
      middleware(makeContext(), next),
      middleware(makeContext(), next),
    ]);

    // With concurrency 1, calls must be sequential
    expect(order).toEqual([1, 2, 3]);
    expect(next).toHaveBeenCalledTimes(3);
  });
});
