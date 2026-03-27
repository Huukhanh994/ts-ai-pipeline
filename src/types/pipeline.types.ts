import type { z } from 'zod';

// ---------------------------------------------------------------------------
// Branded primitive types — prevent accidental ID mix-ups at compile time
// ---------------------------------------------------------------------------

declare const __brand: unique symbol;
type Brand<T, B> = T & { readonly [__brand]: B };

export type PipelineId = Brand<string, 'PipelineId'>;
export type StepId = Brand<string, 'StepId'>;

export function toPipelineId(s: string): PipelineId {
  return s as PipelineId;
}

export function toStepId(s: string): StepId {
  return s as StepId;
}

// ---------------------------------------------------------------------------
// Railway-oriented Result type — keeps errors in the type system
// ---------------------------------------------------------------------------

export type Result<T, E extends Error = PipelineError> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: E };

export function ok<T>(value: T): Result<T, never> {
  return { ok: true, value };
}

export function err<E extends Error>(error: E): Result<never, E> {
  return { ok: false, error };
}

export function isOk<T, E extends Error>(result: Result<T, E>): result is { ok: true; value: T } {
  return result.ok;
}

export function isErr<T, E extends Error>(
  result: Result<T, E>,
): result is { ok: false; error: E } {
  return !result.ok;
}

// ---------------------------------------------------------------------------
// Custom error hierarchy
// ---------------------------------------------------------------------------

export class PipelineError extends Error {
  readonly code: string;

  constructor(message: string, code: string, cause?: unknown) {
    super(message, { cause });
    this.name = 'PipelineError';
    this.code = code;
  }
}

export class ProviderError extends PipelineError {
  readonly providerName: string;
  readonly statusCode?: number;

  constructor(
    message: string,
    providerName: string,
    options?: { statusCode?: number; cause?: unknown },
  ) {
    super(message, 'PROVIDER_ERROR', options?.cause);
    this.name = 'ProviderError';
    this.providerName = providerName;
    if (options?.statusCode !== undefined) {
      this.statusCode = options.statusCode;
    }
  }
}

export class RetryExhaustedError extends PipelineError {
  readonly attempts: number;
  readonly lastError: Error;

  constructor(attempts: number, lastError: Error) {
    super(`Exhausted ${attempts} retry attempts: ${lastError.message}`, 'RETRY_EXHAUSTED', lastError);
    this.name = 'RetryExhaustedError';
    this.attempts = attempts;
    this.lastError = lastError;
  }
}

export class ValidationError extends PipelineError {
  constructor(message: string, cause?: unknown) {
    super(message, 'VALIDATION_ERROR', cause);
    this.name = 'ValidationError';
  }
}

export class TimeoutError extends PipelineError {
  readonly timeoutMs: number;

  constructor(timeoutMs: number) {
    super(`Step timed out after ${timeoutMs}ms`, 'TIMEOUT');
    this.name = 'TimeoutError';
    this.timeoutMs = timeoutMs;
  }
}

// ---------------------------------------------------------------------------
// Step lifecycle — discriminated union makes exhaustive handling easy
// ---------------------------------------------------------------------------

export type StepStatus =
  | { readonly status: 'pending' }
  | { readonly status: 'running'; readonly startedAt: Date }
  | {
      readonly status: 'success';
      readonly completedAt: Date;
      readonly durationMs: number;
    }
  | {
      readonly status: 'failed';
      readonly completedAt: Date;
      readonly durationMs: number;
      readonly error: PipelineError;
      readonly retryCount: number;
    };

// ---------------------------------------------------------------------------
// Pipeline configuration
// ---------------------------------------------------------------------------

export interface StepDefinition<TInput, TOutput> {
  readonly id: StepId;
  readonly name: string;
  readonly inputSchema?: z.ZodType<TInput>;
  readonly outputSchema?: z.ZodType<TOutput>;
}

export interface PipelineConfig<TInput, TOutput> {
  readonly id: PipelineId;
  readonly name: string;
  readonly description?: string;
  readonly concurrency: 'sequential' | 'parallel';
}

// Utility types for inferring pipeline input/output from a config
export type InferPipelineInput<T> = T extends PipelineConfig<infer I, unknown> ? I : never;
export type InferPipelineOutput<T> = T extends PipelineConfig<unknown, infer O> ? O : never;

// ---------------------------------------------------------------------------
// Execution record — produced after a pipeline run
// ---------------------------------------------------------------------------

export interface StepRecord {
  readonly stepId: StepId;
  readonly stepName: string;
  readonly status: StepStatus;
  readonly cachedHit: boolean;
}

export interface PipelineRecord<TOutput> {
  readonly pipelineId: PipelineId;
  readonly pipelineName: string;
  readonly result: Result<TOutput>;
  readonly steps: readonly StepRecord[];
  readonly startedAt: Date;
  readonly completedAt: Date;
  readonly totalDurationMs: number;
}
