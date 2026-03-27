import type {
  AIProvider,
  ChatRequest,
  StepContext,
  MiddlewareFn,
  Result,
  StepId,
} from '../types/index.js';
import { ok, err, PipelineError, toStepId } from '../types/index.js';
import type { InputTransform, OutputTransform } from '../transforms/index.js';
import { compose } from '../middleware/index.js';
import type { PipelineId } from '../types/index.js';

// ---------------------------------------------------------------------------
// Step — the fundamental unit of a pipeline
//
// A Step ties together:
//   1. An AIProvider (the thing that does the actual work)
//   2. An InputTransform  (domain input  → ChatRequest)
//   3. An OutputTransform (ChatResponse  → domain output)
//   4. A composed middleware stack (retry, cache, rate-limit, etc.)
//
// Generic parameters:
//   TInput  — the domain type this step accepts
//   TOutput — the domain type this step produces
// ---------------------------------------------------------------------------

export interface StepOptions<TInput, TOutput> {
  readonly id?: string;
  readonly name: string;
  readonly provider: AIProvider;
  readonly inputTransform: InputTransform<TInput>;
  readonly outputTransform: OutputTransform<TOutput>;
  readonly middlewares?: ReadonlyArray<MiddlewareFn>;
}

export class Step<TInput, TOutput> {
  readonly id: StepId;
  readonly name: string;
  private readonly provider: AIProvider;
  private readonly inputTransform: InputTransform<TInput>;
  private readonly outputTransform: OutputTransform<TOutput>;
  private readonly composedMiddleware: MiddlewareFn;

  constructor(options: StepOptions<TInput, TOutput>) {
    this.id = toStepId(options.id ?? options.name.toLowerCase().replace(/\s+/g, '-'));
    this.name = options.name;
    this.provider = options.provider;
    this.inputTransform = options.inputTransform;
    this.outputTransform = options.outputTransform;
    this.composedMiddleware = compose(options.middlewares ?? []);
  }

  async execute(
    input: TInput,
    pipelineId: PipelineId,
  ): Promise<Result<TOutput>> {
    const ctx: StepContext = {
      stepId: this.id,
      pipelineId,
      attempt: 1,
      input,
      metadata: {},
      abortController: new AbortController(),
    };

    // The innermost "action" — what the middleware chain ultimately wraps
    const action = async (actionCtx: StepContext): Promise<StepContext> => {
      const request: ChatRequest = this.inputTransform(actionCtx.input as TInput);
      const providerResult = await this.provider.complete(request);

      if (!providerResult.ok) {
        throw providerResult.error;
      }

      const outputResult = this.outputTransform(providerResult.value);
      if (!outputResult.ok) {
        throw outputResult.error;
      }

      return { ...actionCtx, output: outputResult.value };
    };

    try {
      const resultCtx = await this.composedMiddleware(ctx, action);
      return ok(resultCtx.output as TOutput);
    } catch (error) {
      if (error instanceof PipelineError) {
        return err(error);
      }
      return err(new PipelineError(
        error instanceof Error ? error.message : String(error),
        'STEP_ERROR',
        error,
      ));
    }
  }
}
