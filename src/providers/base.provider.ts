import type { AIProvider, ChatRequest, ChatResponse, ProviderName } from '../types/index.js';
import type { Result } from '../types/index.js';
import { ProviderError, ok, err } from '../types/index.js';

// ---------------------------------------------------------------------------
// Abstract base provider — Template Method pattern
// Subclasses implement the SDK-specific translation layer;
// the base class owns the error-handling contract.
// ---------------------------------------------------------------------------

export abstract class BaseProvider implements AIProvider {
  abstract readonly name: ProviderName;
  abstract readonly model: string;

  // Subclasses translate our neutral ChatRequest into the native SDK request shape
  protected abstract buildNativeRequest(request: ChatRequest): unknown;

  // Subclasses translate the native SDK response into our neutral ChatResponse
  protected abstract parseNativeResponse(raw: unknown): ChatResponse;

  // Subclasses call the actual SDK method
  protected abstract callProvider(nativeRequest: unknown): Promise<unknown>;

  async complete(request: ChatRequest): Promise<Result<ChatResponse>> {
    try {
      const nativeRequest = this.buildNativeRequest(request);
      const rawResponse = await this.callProvider(nativeRequest);
      const response = this.parseNativeResponse(rawResponse);
      return ok(response);
    } catch (error) {
      return err(this.normalizeError(error));
    }
  }

  protected normalizeError(error: unknown): ProviderError {
    if (error instanceof ProviderError) return error;

    const message = error instanceof Error ? error.message : String(error);
    return new ProviderError(message, this.name, { cause: error });
  }
}
