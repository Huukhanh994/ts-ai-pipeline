import type { Result } from './pipeline.types.js';

// ---------------------------------------------------------------------------
// Chat message primitives
// ---------------------------------------------------------------------------

export type MessageRole = 'user' | 'assistant' | 'system';

export interface ChatMessage {
  readonly role: MessageRole;
  readonly content: string;
}

export interface TokenUsage {
  readonly promptTokens: number;
  readonly completionTokens: number;
  readonly totalTokens: number;
}

// ---------------------------------------------------------------------------
// Provider request / response contracts
// ---------------------------------------------------------------------------

export interface ChatRequest {
  readonly messages: readonly ChatMessage[];
  readonly systemPrompt?: string;
  readonly maxTokens?: number;
  readonly temperature?: number;
  readonly stopSequences?: readonly string[];
}

export type FinishReason = 'stop' | 'length' | 'content_filter' | 'tool_call';

export interface ChatResponse {
  readonly content: string;
  readonly usage: TokenUsage;
  readonly model: string;
  readonly finishReason: FinishReason;
}

// ---------------------------------------------------------------------------
// Provider name + config map (mapped type enforces correct config per name)
// ---------------------------------------------------------------------------

export type ProviderName = 'openai' | 'anthropic';

type ProviderConfigMap = {
  openai: {
    readonly apiKey: string;
    readonly organization?: string;
    readonly baseURL?: string;
    readonly model?: string;
  };
  anthropic: {
    readonly apiKey: string;
    readonly baseURL?: string;
    readonly model?: string;
  };
};

export type ProviderConfig<T extends ProviderName> = ProviderConfigMap[T];

// ---------------------------------------------------------------------------
// Core provider interface
// ---------------------------------------------------------------------------

export interface AIProvider {
  readonly name: ProviderName;
  readonly model: string;
  complete(request: ChatRequest): Promise<Result<ChatResponse>>;
  stream?(request: ChatRequest): AsyncGenerator<string, void, unknown>;
}
