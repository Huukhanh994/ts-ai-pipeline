import type { AIProvider, ChatRequest, ChatResponse, Result, ProviderName } from '../../src/types/index.js';
import { ok, err, ProviderError } from '../../src/types/index.js';

// ---------------------------------------------------------------------------
// MockProvider — deterministic fake for unit and integration tests
//
// Features:
//   - Configurable response queue (responses consumed in order)
//   - Configurable failure mode: fail N times then succeed
//   - Call recording for assertion
// ---------------------------------------------------------------------------

export interface MockProviderOptions {
  responses?: ChatResponse[];
  failTimes?: number;
  failWith?: Error;
}

export const DEFAULT_MOCK_RESPONSE: ChatResponse = {
  content: 'Mock AI response',
  model: 'mock-model',
  finishReason: 'stop',
  usage: { promptTokens: 10, completionTokens: 20, totalTokens: 30 },
};

export class MockProvider implements AIProvider {
  readonly name: ProviderName = 'openai';
  readonly model: string = 'mock-model';

  readonly calls: ChatRequest[] = [];

  private responseQueue: ChatResponse[];
  private failTimesRemaining: number;
  private readonly failWith: Error;

  constructor(options: MockProviderOptions = {}) {
    this.responseQueue = options.responses ? [...options.responses] : [DEFAULT_MOCK_RESPONSE];
    this.failTimesRemaining = options.failTimes ?? 0;
    this.failWith = options.failWith ?? new ProviderError('Mock provider error', 'openai');
  }

  async complete(request: ChatRequest): Promise<Result<ChatResponse>> {
    this.calls.push(request);

    if (this.failTimesRemaining > 0) {
      this.failTimesRemaining--;
      return err(this.failWith as ProviderError);
    }

    const response = this.responseQueue.shift() ?? DEFAULT_MOCK_RESPONSE;
    return ok(response);
  }

  reset(): void {
    this.calls.length = 0;
    this.failTimesRemaining = 0;
  }

  setResponses(responses: ChatResponse[]): void {
    this.responseQueue = [...responses];
  }

  get callCount(): number {
    return this.calls.length;
  }
}
