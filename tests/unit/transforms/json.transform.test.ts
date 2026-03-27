import { describe, it, expect } from 'vitest';
import { z } from 'zod';
import { createJsonTransform, textTransform } from '../../../src/transforms/index.js';
import { isOk, isErr } from '../../../src/types/index.js';
import type { ChatResponse } from '../../../src/types/index.js';

function makeChatResponse(content: string): ChatResponse {
  return {
    content,
    model: 'mock',
    finishReason: 'stop',
    usage: { promptTokens: 1, completionTokens: 1, totalTokens: 2 },
  };
}

describe('createJsonTransform', () => {
  const schema = z.object({
    name: z.string(),
    score: z.number(),
  });

  it('parses valid JSON and validates against schema', () => {
    const transform = createJsonTransform(schema);
    const result = transform(makeChatResponse('{"name": "Alice", "score": 42}'));

    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      expect(result.value.name).toBe('Alice');
      expect(result.value.score).toBe(42);
    }
  });

  it('returns ValidationError on invalid JSON', () => {
    const transform = createJsonTransform(schema);
    const result = transform(makeChatResponse('not json at all'));

    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error.code).toBe('VALIDATION_ERROR');
    }
  });

  it('returns ValidationError when JSON does not match schema', () => {
    const transform = createJsonTransform(schema);
    const result = transform(makeChatResponse('{"name": "Bob"}')); // missing "score"

    expect(isErr(result)).toBe(true);
  });

  it('strips markdown code fences before parsing', () => {
    const transform = createJsonTransform(schema);
    const result = transform(makeChatResponse('```json\n{"name": "Carol", "score": 99}\n```'));

    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      expect(result.value.name).toBe('Carol');
    }
  });
});

describe('textTransform', () => {
  it('returns the raw content string', () => {
    const result = textTransform(makeChatResponse('Hello, world!'));

    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      expect(result.value).toBe('Hello, world!');
    }
  });
});
