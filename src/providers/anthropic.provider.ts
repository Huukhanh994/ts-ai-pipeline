import Anthropic from '@anthropic-ai/sdk';
import type { ChatRequest, ChatResponse, ProviderConfig } from '../types/index.js';
import { ProviderError } from '../types/index.js';
import { BaseProvider } from './base.provider.js';

type AnthropicRequest = Anthropic.MessageCreateParamsNonStreaming;
type AnthropicResponse = Anthropic.Message;
type AnthropicMessage = Anthropic.MessageParam;

export class AnthropicProvider extends BaseProvider {
  readonly name = 'anthropic' as const;
  readonly model: string;
  private readonly client: Anthropic;

  constructor(config: ProviderConfig<'anthropic'>) {
    super();
    this.model = config.model ?? 'claude-haiku-4-5-20251001';
    this.client = new Anthropic({
      apiKey: config.apiKey,
      ...(config.baseURL !== undefined && { baseURL: config.baseURL }),
    });
  }

  protected buildNativeRequest(request: ChatRequest): AnthropicRequest {
    const messages: AnthropicMessage[] = request.messages.map((msg) => ({
      role: msg.role === 'system' ? 'user' : msg.role,
      content: msg.content,
    }));

    return {
      model: this.model,
      max_tokens: request.maxTokens ?? 1024,
      messages,
      ...(request.systemPrompt !== undefined && { system: request.systemPrompt }),
      ...(request.temperature !== undefined && { temperature: request.temperature }),
      ...(request.stopSequences !== undefined && { stop_sequences: [...request.stopSequences] }),
    };
  }

  protected parseNativeResponse(raw: unknown): ChatResponse {
    const response = raw as AnthropicResponse;

    const textBlock = response.content.find(
      (block): block is Anthropic.TextBlock => block.type === 'text',
    );

    if (textBlock === undefined) {
      throw new ProviderError('No text block in Anthropic response', this.name);
    }

    const finishReason = (() => {
      switch (response.stop_reason) {
        case 'end_turn': return 'stop' as const;
        case 'max_tokens': return 'length' as const;
        case 'stop_sequence': return 'stop' as const;
        default: return 'stop' as const;
      }
    })();

    return {
      content: textBlock.text,
      model: response.model,
      finishReason,
      usage: {
        promptTokens: response.usage.input_tokens,
        completionTokens: response.usage.output_tokens,
        totalTokens: response.usage.input_tokens + response.usage.output_tokens,
      },
    };
  }

  protected async callProvider(nativeRequest: unknown): Promise<unknown> {
    try {
      return await this.client.messages.create(nativeRequest as AnthropicRequest);
    } catch (error) {
      if (error instanceof Anthropic.APIError) {
        throw new ProviderError(error.message, this.name, {
          statusCode: error.status,
          cause: error,
        });
      }
      throw error;
    }
  }

  async *stream(request: ChatRequest): AsyncGenerator<string, void, unknown> {
    const nativeRequest = this.buildNativeRequest(request);

    const stream = await this.client.messages.create({
      ...nativeRequest,
      stream: true,
    });

    for await (const event of stream) {
      if (
        event.type === 'content_block_delta' &&
        event.delta.type === 'text_delta'
      ) {
        yield event.delta.text;
      }
    }
  }
}
