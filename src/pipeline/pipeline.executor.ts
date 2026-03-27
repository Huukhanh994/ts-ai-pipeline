import type {
  PipelineId,
  PipelineRecord,
  StepRecord,
  Result,
  PipelineError,
} from '../types/index.js';
import { ok, err } from '../types/index.js';
import { PipelineEmitter } from '../events/index.js';
import type { Step } from './step.js';

// ---------------------------------------------------------------------------
// Pipeline — executes an ordered sequence of Steps
// ---------------------------------------------------------------------------

export interface PipelineOptions<TInput, TOutput> {
  readonly id: PipelineId;
  readonly name: string;
  readonly steps: readonly Step<unknown, unknown>[];
  readonly concurrency: 'sequential' | 'parallel';
}

export class Pipeline<TInput, TOutput> {
  readonly id: PipelineId;
  readonly name: string;
  private readonly steps: readonly Step<unknown, unknown>[];
  private readonly concurrency: 'sequential' | 'parallel';
  readonly emitter: PipelineEmitter = new PipelineEmitter();

  constructor(options: PipelineOptions<TInput, TOutput>) {
    this.id = options.id;
    this.name = options.name;
    this.steps = options.steps;
    this.concurrency = options.concurrency;
  }

  async run(input: TInput): Promise<PipelineRecord<TOutput>> {
    const startedAt = new Date();
    this.emitter.emit('pipeline.start', { pipelineId: this.id, input });

    let result: Result<TOutput>;
    const stepRecords: StepRecord[] = [];

    if (this.concurrency === 'sequential') {
      result = await this.runSequential(input, stepRecords);
    } else {
      result = await this.runParallel(input, stepRecords);
    }

    const completedAt = new Date();
    const totalDurationMs = completedAt.getTime() - startedAt.getTime();

    if (result.ok) {
      this.emitter.emit('pipeline.complete', {
        pipelineId: this.id,
        output: result.value,
        durationMs: totalDurationMs,
      });
    } else {
      this.emitter.emit('pipeline.error', {
        pipelineId: this.id,
        error: result.error,
      });
    }

    return {
      pipelineId: this.id,
      pipelineName: this.name,
      result,
      steps: stepRecords,
      startedAt,
      completedAt,
      totalDurationMs,
    };
  }

  private async runSequential(
    input: TInput,
    stepRecords: StepRecord[],
  ): Promise<Result<TOutput>> {
    let current: unknown = input;

    for (const step of this.steps) {
      const stepStart = Date.now();

      this.emitter.emit('step.start', {
        pipelineId: this.id,
        stepId: step.id,
        attempt: 1,
      });

      const result = await step.execute(current, this.id);
      const durationMs = Date.now() - stepStart;

      if (!result.ok) {
        stepRecords.push({
          stepId: step.id,
          stepName: step.name,
          cachedHit: false,
          status: {
            status: 'failed',
            completedAt: new Date(),
            durationMs,
            error: result.error,
            retryCount: 0,
          },
        });

        this.emitter.emit('step.error', {
          pipelineId: this.id,
          stepId: step.id,
          error: result.error,
        });

        return err(result.error) as Result<TOutput>;
      }

      stepRecords.push({
        stepId: step.id,
        stepName: step.name,
        cachedHit: false,
        status: {
          status: 'success',
          completedAt: new Date(),
          durationMs,
        },
      });

      this.emitter.emit('step.complete', {
        pipelineId: this.id,
        stepId: step.id,
        durationMs,
      });

      current = result.value;
    }

    return ok(current as TOutput);
  }

  private async runParallel(
    input: TInput,
    stepRecords: StepRecord[],
  ): Promise<Result<TOutput>> {
    // In parallel mode all steps receive the same input and run concurrently.
    // The final output is the result of the last step (by index) that succeeded.
    const settled = await Promise.allSettled(
      this.steps.map((step) => step.execute(input, this.id)),
    );

    let lastSuccessValue: unknown = input;
    let firstError: PipelineError | undefined;

    for (let i = 0; i < settled.length; i++) {
      const outcome = settled[i];
      const step = this.steps[i];

      if (outcome === undefined || step === undefined) continue;

      if (outcome.status === 'fulfilled') {
        const result = outcome.value;
        if (result.ok) {
          lastSuccessValue = result.value;
          stepRecords.push({
            stepId: step.id,
            stepName: step.name,
            cachedHit: false,
            status: { status: 'success', completedAt: new Date(), durationMs: 0 },
          });
        } else {
          if (firstError === undefined) firstError = result.error;
          stepRecords.push({
            stepId: step.id,
            stepName: step.name,
            cachedHit: false,
            status: {
              status: 'failed',
              completedAt: new Date(),
              durationMs: 0,
              error: result.error,
              retryCount: 0,
            },
          });
        }
      } else {
        const error = outcome.reason instanceof Error ? outcome.reason : new Error(String(outcome.reason));
        stepRecords.push({
          stepId: step.id,
          stepName: step.name,
          cachedHit: false,
          status: {
            status: 'failed',
            completedAt: new Date(),
            durationMs: 0,
            error: error as PipelineError,
            retryCount: 0,
          },
        });
      }
    }

    if (firstError !== undefined) {
      return err(firstError) as Result<TOutput>;
    }

    return ok(lastSuccessValue as TOutput);
  }
}
