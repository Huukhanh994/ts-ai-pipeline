import type { MiddlewareFn, MiddlewareOptions } from '../types/index.js';
import { toPipelineId } from '../types/index.js';
import type { InputTransform, OutputTransform } from '../transforms/index.js';
import type { AIProvider } from '../types/index.js';
import {
  createRetryMiddleware,
  createRateLimitMiddleware,
  createCacheMiddleware,
  createTimeoutMiddleware,
  createLoggerMiddleware,
} from '../middleware/index.js';
import { Step } from './step.js';
import type { StepOptions } from './step.js';
import { Pipeline } from './pipeline.executor.js';

// ---------------------------------------------------------------------------
// Pipeline builder — fluent API with generic type threading
//
// Each call to .addStep() advances the output type parameter, ensuring
// compile-time verification that consecutive step types are compatible.
//
// Usage:
//   const pipeline = PipelineBuilder
//     .create<string>('my-pipeline')
//     .addStep({ name: 'translate', provider, inputTransform, outputTransform })
//     .addStep({ name: 'summarize', provider, inputTransform, outputTransform })
//     .withMiddleware({ type: 'retry', maxAttempts: 3, baseDelayMs: 100, backoff: 'exponential' })
//     .build();
// ---------------------------------------------------------------------------

interface StepConfig<TInput, TOutput> {
  readonly name: string;
  readonly id?: string;
  readonly provider: AIProvider;
  readonly inputTransform: InputTransform<TInput>;
  readonly outputTransform: OutputTransform<TOutput>;
  readonly middlewares?: ReadonlyArray<MiddlewareOptions>;
}

// Internal representation before building
interface RawStep {
  readonly config: StepConfig<unknown, unknown>;
}

function buildMiddleware(options: MiddlewareOptions): MiddlewareFn {
  switch (options.type) {
    case 'retry': return createRetryMiddleware(options);
    case 'rateLimit': return createRateLimitMiddleware(options);
    case 'cache': return createCacheMiddleware(options);
    case 'timeout': return createTimeoutMiddleware(options);
    case 'logger': return createLoggerMiddleware(options);
  }
}

export class PipelineBuilder<TInput, TOutput> {
  private readonly pipelineName: string;
  private readonly steps: readonly RawStep[];
  private readonly globalMiddlewares: readonly MiddlewareOptions[];
  private readonly concurrency: 'sequential' | 'parallel';

  private constructor(
    name: string,
    steps: readonly RawStep[],
    globalMiddlewares: readonly MiddlewareOptions[],
    concurrency: 'sequential' | 'parallel',
  ) {
    this.pipelineName = name;
    this.steps = steps;
    this.globalMiddlewares = globalMiddlewares;
    this.concurrency = concurrency;
  }

  static create<TInput>(name: string): PipelineBuilder<TInput, TInput> {
    return new PipelineBuilder<TInput, TInput>(name, [], [], 'sequential');
  }

  // Each addStep narrows TOutput to TNext — the chain is type-safe end-to-end
  addStep<TNext>(config: StepConfig<TOutput, TNext>): PipelineBuilder<TInput, TNext> {
    return new PipelineBuilder<TInput, TNext>(
      this.pipelineName,
      [...this.steps, { config: config as StepConfig<unknown, unknown> }],
      this.globalMiddlewares,
      this.concurrency,
    );
  }

  withMiddleware(options: MiddlewareOptions): PipelineBuilder<TInput, TOutput> {
    return new PipelineBuilder<TInput, TOutput>(
      this.pipelineName,
      this.steps,
      [...this.globalMiddlewares, options],
      this.concurrency,
    );
  }

  withConcurrency(mode: 'sequential' | 'parallel'): PipelineBuilder<TInput, TOutput> {
    return new PipelineBuilder<TInput, TOutput>(
      this.pipelineName,
      this.steps,
      this.globalMiddlewares,
      mode,
    );
  }

  build(): Pipeline<TInput, TOutput> {
    const globalFns = this.globalMiddlewares.map(buildMiddleware);

    const builtSteps = this.steps.map(({ config }) => {
      const stepFns = (config.middlewares ?? []).map(buildMiddleware);
      const allMiddlewares = [...globalFns, ...stepFns];

      const opts: StepOptions<unknown, unknown> = {
        id: config.id,
        name: config.name,
        provider: config.provider,
        inputTransform: config.inputTransform as InputTransform<unknown>,
        outputTransform: config.outputTransform as OutputTransform<unknown>,
        middlewares: allMiddlewares,
      };

      return new Step(opts);
    });

    return new Pipeline<TInput, TOutput>({
      id: toPipelineId(this.pipelineName.toLowerCase().replace(/\s+/g, '-')),
      name: this.pipelineName,
      steps: builtSteps,
      concurrency: this.concurrency,
    });
  }
}
