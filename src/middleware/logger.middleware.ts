import { createLogger, transports, format } from 'winston';
import type { MiddlewareFn, LoggerOptions } from '../types/index.js';

// ---------------------------------------------------------------------------
// Structured logger middleware using Winston
// Logs step lifecycle events as JSON with timing information
// ---------------------------------------------------------------------------

const winstonLogger = createLogger({
  format: format.combine(format.timestamp(), format.json()),
  transports: [new transports.Console()],
});

export function createLoggerMiddleware(opts: LoggerOptions): MiddlewareFn {
  return async (ctx, next) => {
    const startMs = Date.now();

    const baseFields = {
      stepId: ctx.stepId,
      pipelineId: ctx.pipelineId,
      attempt: ctx.attempt,
      ...(opts.includePayload && { input: ctx.input }),
    };

    winstonLogger.log(opts.level, 'step.start', baseFields);

    try {
      const resultCtx = await next(ctx);
      const durationMs = Date.now() - startMs;

      winstonLogger.log(opts.level, 'step.complete', {
        ...baseFields,
        durationMs,
        cachedHit: resultCtx.metadata['cachedHit'] ?? false,
        ...(opts.includePayload && { output: resultCtx.output }),
      });

      return resultCtx;
    } catch (error) {
      const durationMs = Date.now() - startMs;
      const errorMessage = error instanceof Error ? error.message : String(error);

      winstonLogger.warn('step.error', {
        ...baseFields,
        durationMs,
        error: errorMessage,
      });

      throw error;
    }
  };
}
