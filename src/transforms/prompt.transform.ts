import type { ChatRequest } from '../types/index.js';
import type { InputTransform } from './transform.types.js';

// ---------------------------------------------------------------------------
// Prompt template transform
//
// Interpolates a template string with typed variables extracted from the input.
// Template variables use {{variableName}} syntax.
// ---------------------------------------------------------------------------

export interface PromptTemplate<TInput> {
  readonly template: string;
  readonly systemPrompt?: string;
  readonly maxTokens?: number;
  readonly temperature?: number;
  readonly variableExtractor: (input: TInput) => Record<string, string>;
}

export function createPromptTransform<TInput>(
  config: PromptTemplate<TInput>,
): InputTransform<TInput> {
  return (input: TInput): ChatRequest => {
    const variables = config.variableExtractor(input);

    const userContent = config.template.replace(/\{\{(\w+)\}\}/g, (match, key: string) => {
      const value = variables[key];
      if (value === undefined) {
        throw new Error(`Template variable "{{${key}}}" not provided`);
      }
      return value;
    });

    return {
      messages: [{ role: 'user', content: userContent }],
      ...(config.systemPrompt !== undefined && { systemPrompt: config.systemPrompt }),
      ...(config.maxTokens !== undefined && { maxTokens: config.maxTokens }),
      ...(config.temperature !== undefined && { temperature: config.temperature }),
    };
  };
}

// ---------------------------------------------------------------------------
// Simple passthrough transform — wraps a raw string in a user message
// ---------------------------------------------------------------------------

export function createStringTransform(
  options?: Pick<ChatRequest, 'systemPrompt' | 'maxTokens' | 'temperature'>,
): InputTransform<string> {
  return (input: string): ChatRequest => ({
    messages: [{ role: 'user', content: input }],
    ...options,
  });
}
