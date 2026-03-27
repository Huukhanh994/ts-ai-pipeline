import { EventEmitter } from 'node:events';
import type { PipelineId, StepId, PipelineError } from '../types/index.js';

// ---------------------------------------------------------------------------
// Typed EventEmitter using mapped types
//
// By constraining emit/on/off to keyof PipelineEvents, the compiler enforces
// that event names and payload shapes always match — no stringly-typed events.
// ---------------------------------------------------------------------------

export interface PipelineEvents {
  'pipeline.start': { pipelineId: PipelineId; input: unknown };
  'pipeline.complete': { pipelineId: PipelineId; output: unknown; durationMs: number };
  'pipeline.error': { pipelineId: PipelineId; error: PipelineError };
  'step.start': { pipelineId: PipelineId; stepId: StepId; attempt: number };
  'step.complete': { pipelineId: PipelineId; stepId: StepId; durationMs: number };
  'step.retry': { pipelineId: PipelineId; stepId: StepId; attempt: number; error: string };
  'step.cached': { pipelineId: PipelineId; stepId: StepId };
  'step.error': { pipelineId: PipelineId; stepId: StepId; error: PipelineError };
}

export class PipelineEmitter {
  private readonly emitter = new EventEmitter();

  emit<K extends keyof PipelineEvents>(event: K, payload: PipelineEvents[K]): void {
    this.emitter.emit(event, payload);
  }

  on<K extends keyof PipelineEvents>(
    event: K,
    handler: (payload: PipelineEvents[K]) => void,
  ): this {
    this.emitter.on(event, handler);
    return this;
  }

  off<K extends keyof PipelineEvents>(
    event: K,
    handler: (payload: PipelineEvents[K]) => void,
  ): this {
    this.emitter.off(event, handler);
    return this;
  }

  once<K extends keyof PipelineEvents>(
    event: K,
    handler: (payload: PipelineEvents[K]) => void,
  ): this {
    this.emitter.once(event, handler);
    return this;
  }
}
