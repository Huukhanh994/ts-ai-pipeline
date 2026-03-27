import type { ChatRequest, ChatResponse, Result } from '../types/index.js';

// ---------------------------------------------------------------------------
// Transform types — pure functions that sit at the edges of a Step
// InputTransform:  domain input  →  provider ChatRequest
// OutputTransform: provider ChatResponse  →  domain output (with validation)
// ---------------------------------------------------------------------------

export type InputTransform<TInput> = (input: TInput) => ChatRequest;

export type OutputTransform<TOutput> = (response: ChatResponse) => Result<TOutput>;
