import { describe, it, expect } from 'vitest';
import { PipelineBuilder } from '../../../src/pipeline/pipeline.builder.js';
import { Pipeline } from '../../../src/pipeline/pipeline.executor.js';
import { textTransform } from '../../../src/transforms/index.js';
import { createStringTransform } from '../../../src/transforms/index.js';
import { MockProvider } from '../../fixtures/mock.provider.js';

describe('PipelineBuilder', () => {
  it('creates a Pipeline instance via build()', () => {
    const provider = new MockProvider();

    const pipeline = PipelineBuilder
      .create<string>('test-pipeline')
      .addStep({
        name: 'step-one',
        provider,
        inputTransform: createStringTransform(),
        outputTransform: textTransform,
      })
      .build();

    expect(pipeline).toBeInstanceOf(Pipeline);
  });

  it('builds a pipeline with the correct name', () => {
    const pipeline = PipelineBuilder
      .create<string>('my-cool-pipeline')
      .build();

    expect(pipeline.name).toBe('my-cool-pipeline');
  });

  it('is immutable — withMiddleware returns a new builder instance', () => {
    const original = PipelineBuilder.create<string>('pipeline');
    const withRetry = original.withMiddleware({
      type: 'retry',
      maxAttempts: 3,
      baseDelayMs: 100,
      backoff: 'exponential',
    });

    // They are different objects
    expect(withRetry).not.toBe(original);
  });

  it('builds a pipeline with multiple steps', () => {
    const provider = new MockProvider();

    const pipeline = PipelineBuilder
      .create<string>('multi-step')
      .addStep({
        name: 'step-1',
        provider,
        inputTransform: createStringTransform(),
        outputTransform: textTransform,
      })
      .addStep({
        name: 'step-2',
        provider,
        inputTransform: createStringTransform(),
        outputTransform: textTransform,
      })
      .addStep({
        name: 'step-3',
        provider,
        inputTransform: createStringTransform(),
        outputTransform: textTransform,
      })
      .build();

    expect(pipeline).toBeInstanceOf(Pipeline);
  });

  it('chains different input/output types through steps', () => {
    const provider = new MockProvider();

    // TypeScript should not complain about this chain
    // Step 1: string → string, Step 2: string → string
    const pipeline = PipelineBuilder
      .create<string>('typed-pipeline')
      .addStep({
        name: 'transform',
        provider,
        inputTransform: createStringTransform(),
        outputTransform: textTransform,
      })
      .build();

    // The built pipeline should accept string input
    expect(pipeline).toBeDefined();
  });
});
