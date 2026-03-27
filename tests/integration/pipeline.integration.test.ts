/**
 * Integration test — exercises the full pipeline with MockProvider
 *
 * This test is the "showpiece": it reads like real production usage and verifies
 * the entire execution path from PipelineBuilder to typed output.
 */
import { describe, it, expect } from 'vitest';
import { z } from 'zod';
import { PipelineBuilder } from '../../src/pipeline/pipeline.builder.js';
import { createJsonTransform, textTransform, createStringTransform, createPromptTransform } from '../../src/transforms/index.js';
import { isOk, isErr } from '../../src/types/index.js';
import { MockProvider } from '../fixtures/mock.provider.js';

// ---------------------------------------------------------------------------
// Scenario 1: String → String pipeline (translate then summarize)
// ---------------------------------------------------------------------------
describe('String pipeline (translate → summarize)', () => {
  it('threads output through two steps and returns final text', async () => {
    const provider = new MockProvider({
      responses: [
        {
          content: 'Bonjour le monde',
          model: 'mock',
          finishReason: 'stop',
          usage: { promptTokens: 5, completionTokens: 5, totalTokens: 10 },
        },
        {
          content: 'A French greeting.',
          model: 'mock',
          finishReason: 'stop',
          usage: { promptTokens: 5, completionTokens: 5, totalTokens: 10 },
        },
      ],
    });

    const pipeline = PipelineBuilder
      .create<string>('translate-summarize')
      .addStep({
        name: 'translate',
        provider,
        inputTransform: createStringTransform({
          systemPrompt: 'Translate to French.',
        }),
        outputTransform: textTransform,
      })
      .addStep({
        name: 'summarize',
        provider,
        inputTransform: createStringTransform({
          systemPrompt: 'Summarize in one sentence.',
        }),
        outputTransform: textTransform,
      })
      .build();

    const record = await pipeline.run('Hello world');

    expect(isOk(record.result)).toBe(true);
    if (isOk(record.result)) {
      expect(record.result.value).toBe('A French greeting.');
    }

    // Verify step 2 received step 1's output as its input
    expect(provider.calls[1]?.messages[0]?.content).toBe('Bonjour le monde');

    // Both steps recorded as success
    expect(record.steps).toHaveLength(2);
    expect(record.steps.every((s) => s.status.status === 'success')).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Scenario 2: Structured JSON output with Zod validation
// ---------------------------------------------------------------------------
describe('Structured output pipeline (JSON + Zod)', () => {
  const sentimentSchema = z.object({
    sentiment: z.enum(['positive', 'negative', 'neutral']),
    confidence: z.number().min(0).max(1),
    reasoning: z.string(),
  });

  type SentimentInput = { text: string };

  it('returns a validated typed object from AI output', async () => {
    const provider = new MockProvider({
      responses: [{
        content: '{"sentiment": "positive", "confidence": 0.95, "reasoning": "Enthusiastic language"}',
        model: 'mock',
        finishReason: 'stop',
        usage: { promptTokens: 10, completionTokens: 20, totalTokens: 30 },
      }],
    });

    const pipeline = PipelineBuilder
      .create<SentimentInput>('sentiment-pipeline')
      .addStep({
        name: 'analyze',
        provider,
        inputTransform: createPromptTransform({
          template: 'Analyze sentiment of: "{{text}}"',
          variableExtractor: (input) => ({ text: input.text }),
        }),
        outputTransform: createJsonTransform(sentimentSchema),
      })
      .build();

    const record = await pipeline.run({ text: 'TypeScript is amazing!' });

    expect(isOk(record.result)).toBe(true);
    if (isOk(record.result)) {
      expect(record.result.value.sentiment).toBe('positive');
      expect(record.result.value.confidence).toBe(0.95);
      expect(typeof record.result.value.reasoning).toBe('string');
    }
  });

  it('returns ValidationError when AI returns malformed JSON', async () => {
    const provider = new MockProvider({
      responses: [{
        content: 'I think it is positive!', // not JSON
        model: 'mock',
        finishReason: 'stop',
        usage: { promptTokens: 1, completionTokens: 1, totalTokens: 2 },
      }],
    });

    const pipeline = PipelineBuilder
      .create<SentimentInput>('sentiment-pipeline-fail')
      .addStep({
        name: 'analyze',
        provider,
        inputTransform: createPromptTransform({
          template: 'Analyze: {{text}}',
          variableExtractor: (input) => ({ text: input.text }),
        }),
        outputTransform: createJsonTransform(sentimentSchema),
      })
      .build();

    const record = await pipeline.run({ text: 'test' });

    expect(isErr(record.result)).toBe(true);
    if (isErr(record.result)) {
      expect(record.result.error.code).toBe('VALIDATION_ERROR');
    }
  });
});

// ---------------------------------------------------------------------------
// Scenario 3: Pipeline with retry middleware
// ---------------------------------------------------------------------------
describe('Pipeline with retry middleware', () => {
  it('succeeds after transient provider failure', async () => {
    const provider = new MockProvider({
      failTimes: 2,
      responses: [{
        content: 'Success after retries',
        model: 'mock',
        finishReason: 'stop',
        usage: { promptTokens: 1, completionTokens: 1, totalTokens: 2 },
      }],
    });

    const pipeline = PipelineBuilder
      .create<string>('retry-pipeline')
      .addStep({
        name: 'flaky-step',
        provider,
        inputTransform: createStringTransform(),
        outputTransform: textTransform,
      })
      .withMiddleware({
        type: 'retry',
        maxAttempts: 3,
        baseDelayMs: 0,
        backoff: 'linear',
      })
      .build();

    const record = await pipeline.run('test input');

    expect(isOk(record.result)).toBe(true);
    expect(provider.callCount).toBe(3); // 2 failures + 1 success
    if (isOk(record.result)) {
      expect(record.result.value).toBe('Success after retries');
    }
  });
});

// ---------------------------------------------------------------------------
// Scenario 4: Pipeline timing and metadata
// ---------------------------------------------------------------------------
describe('Pipeline record metadata', () => {
  it('records total duration and step count', async () => {
    const provider = new MockProvider();

    const pipeline = PipelineBuilder
      .create<string>('metadata-pipeline')
      .addStep({ name: 'step-a', provider, inputTransform: createStringTransform(), outputTransform: textTransform })
      .addStep({ name: 'step-b', provider, inputTransform: createStringTransform(), outputTransform: textTransform })
      .build();

    const record = await pipeline.run('input');

    expect(record.totalDurationMs).toBeGreaterThanOrEqual(0);
    expect(record.startedAt).toBeInstanceOf(Date);
    expect(record.completedAt).toBeInstanceOf(Date);
    expect(record.steps).toHaveLength(2);
  });
});
