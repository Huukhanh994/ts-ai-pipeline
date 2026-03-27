import OpenAI from 'openai';
import type { ChatRequest, ChatResponse, ProviderConfig } from '../types/index.js';
import { ProviderError } from '../types/index.js';
import { BaseProvider } from './base.provider.js';

type OpenAIRequest = OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming;
type OpenAIResponse = OpenAI.Chat.Completions.ChatCompletion;
type OpenAIMessage = OpenAI.Chat.Completions.ChatCompletionMessageParam;

export class OpenAIProvider extends BaseProvider {
  readonly name = 'openai' as const;
  readonly model: string;
  private readonly client: OpenAI;

  constructor(config: ProviderConfig<'openai'>) {
    super();
    this.model = config.model ?? 'gpt-4o-mini';
    this.client = new OpenAI({
      apiKey: config.apiKey,
      ...(config.organization !== undefined && { organization: config.organization }),
      ...(config.baseURL !== undefined && { baseURL: config.baseURL }),
    });
  }

  protected buildNativeRequest(request: ChatRequest): OpenAIRequest {
    const messages: OpenAIMessage[] = [];

    if (request.systemPrompt !== undefined) {
      messages.push({ role: 'system', content: request.systemPrompt });
    }

    for (const msg of request.messages) {
      messages.push({ role: msg.role, content: msg.content });
    }

    return {
      model: this.model,
      messages,
      ...(request.maxTokens !== undefined && { max_tokens: request.maxTokens }),
      ...(request.temperature !== undefined && { temperature: request.temperature }),
      ...(request.stopSequences !== undefined && { stop: [...request.stopSequences] }),
    };
  }

  protected parseNativeResponse(raw: unknown): ChatResponse {
    const response = raw as OpenAIResponse;
    const choice = response.choices[0];

    if (choice === undefined) {
      throw new ProviderError('No choices returned from OpenAI', this.name);
    }

    const content = choice.message.content;
    if (content === null || content === undefined) {
      throw new ProviderError('Empty content in OpenAI response', this.name);
    }

    const finishReason = (() => {
      switch (choice.finish_reason) {
        case 'stop': return 'stop' as const;
        case 'length': return 'length' as const;
        case 'content_filter': return 'content_filter' as const;
        case 'tool_calls': return 'tool_call' as const;
        default: return 'stop' as const;
      }
    })();

    return {
      content,
      model: response.model,
      finishReason,
      usage: {
        promptTokens: response.usage?.prompt_tokens ?? 0,
        completionTokens: response.usage?.completion_tokens ?? 0,
        totalTokens: response.usage?.total_tokens ?? 0,
      },
    };
  }

  protected async callProvider(nativeRequest: unknown): Promise<unknown> {
    try {
      return await this.client.chat.completions.create(nativeRequest as OpenAIRequest);
    } catch (error) {
      if (error instanceof OpenAI.APIError) {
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
    const stream = await this.client.chat.completions.create({
      ...nativeRequest,
      stream: true,
    });

    for await (const chunk of stream) {
      const delta = chunk.choices[0]?.delta?.content;
      if (delta !== undefined && delta !== null) {
        yield delta;
      }
    }
  }
}
