import { describe, it, expect } from 'vitest';
import { createPromptTransform, createStringTransform } from '../../../src/transforms/index.js';

describe('createPromptTransform', () => {
  it('interpolates template variables', () => {
    const transform = createPromptTransform({
      template: 'Translate "{{text}}" to {{language}}',
      variableExtractor: (input: { text: string; language: string }) => ({
        text: input.text,
        language: input.language,
      }),
    });

    const request = transform({ text: 'Hello', language: 'French' });

    expect(request.messages[0]?.content).toBe('Translate "Hello" to French');
  });

  it('includes systemPrompt when provided', () => {
    const transform = createPromptTransform({
      template: 'Do {{task}}',
      systemPrompt: 'You are a helpful assistant.',
      variableExtractor: (input: { task: string }) => ({ task: input.task }),
    });

    const request = transform({ task: 'something' });
    expect(request.systemPrompt).toBe('You are a helpful assistant.');
  });

  it('throws when a template variable is missing', () => {
    const transform = createPromptTransform({
      template: 'Hello {{name}} and {{other}}',
      variableExtractor: (_input: unknown) => ({ name: 'Alice' }),
    });

    expect(() => transform({})).toThrow('Template variable "{{other}}" not provided');
  });

  it('passes maxTokens and temperature through', () => {
    const transform = createPromptTransform({
      template: 'Test',
      maxTokens: 256,
      temperature: 0.7,
      variableExtractor: () => ({}),
    });

    const request = transform({});
    expect(request.maxTokens).toBe(256);
    expect(request.temperature).toBe(0.7);
  });
});

describe('createStringTransform', () => {
  it('wraps input string in a user message', () => {
    const transform = createStringTransform();
    const request = transform('Hello AI');

    expect(request.messages).toHaveLength(1);
    expect(request.messages[0]?.role).toBe('user');
    expect(request.messages[0]?.content).toBe('Hello AI');
  });

  it('applies options when provided', () => {
    const transform = createStringTransform({ systemPrompt: 'Be concise', maxTokens: 100 });
    const request = transform('Test');

    expect(request.systemPrompt).toBe('Be concise');
    expect(request.maxTokens).toBe(100);
  });
});
