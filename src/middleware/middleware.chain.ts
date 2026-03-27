import type { MiddlewareFn, StepContext } from '../types/index.js';

// ---------------------------------------------------------------------------
// Koa-style onion middleware composer
//
// Middleware executes in order around the innermost "action" function.
// Each layer can run code before and after calling next(), giving a
// symmetric execution model perfect for logging, retry, and caching.
//
// Execution order for [A, B, C] wrapping action:
//   A before → B before → C before → action → C after → B after → A after
// ---------------------------------------------------------------------------

export function compose(middlewares: ReadonlyArray<MiddlewareFn>): MiddlewareFn {
  return (ctx: StepContext, next: (ctx: StepContext) => Promise<StepContext>) => {
    // dispatch(i) returns a "next" thunk for layer i.
    // Creating a new thunk each time (rather than closing over a shared index)
    // allows retry middleware to call next() multiple times across attempts.
    function dispatch(i: number): (ctx: StepContext) => Promise<StepContext> {
      return async (currentCtx: StepContext) => {
        const fn: MiddlewareFn | ((ctx: StepContext) => Promise<StepContext>) =
          i < middlewares.length ? (middlewares[i] as MiddlewareFn) : next;
        return fn(currentCtx, dispatch(i + 1));
      };
    }

    return dispatch(0)(ctx);
  };
}

// ---------------------------------------------------------------------------
// Identity middleware — useful as a default "no-op" in tests
// ---------------------------------------------------------------------------

export const identityMiddleware: MiddlewareFn = async (ctx, next) => next(ctx);
