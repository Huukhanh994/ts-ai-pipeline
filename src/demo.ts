/**
 * Demo: AI Pipeline in action
 *
 * This demo shows the fluent PipelineBuilder API chaining two steps:
 *   1. Translate a text to French
 *   2. Summarize the translated text
 *
 * To run: ANTHROPIC_API_KEY=your_key npm run demo
 */
import 'dotenv/config';
import { z } from 'zod';
import { PipelineBuilder } from './pipeline/index.js';
import { AnthropicProvider } from './providers/index.js';
import { createStringTransform, textTransform, createJsonTransform, createPromptTransform } from './transforms/index.js';
import { isOk } from './types/index.js';
import { getEnv } from './config/index.js';

async function main(): Promise<void> {
  const env = getEnv();

  if (env.ANTHROPIC_API_KEY === undefined) {
    console.error('ANTHROPIC_API_KEY not set. Copy .env.example to .env and add your key.');
    process.exit(1);
  }

  const provider = new AnthropicProvider({
    apiKey: env.ANTHROPIC_API_KEY,
    model: 'claude-haiku-4-5-20251001',
  });

  // ---------------------------------------------------------------------------
  // Pipeline 1: Simple string → string pipeline
  // ---------------------------------------------------------------------------
  const translatePipeline = PipelineBuilder
    .create<string>('translate-and-summarize')
    .addStep({
      name: 'translate-to-french',
      provider,
      inputTransform: createStringTransform({
        systemPrompt: 'You are a professional translator. Translate the user text to French.',
        maxTokens: 512,
      }),
      outputTransform: textTransform,
    })
    .addStep({
      name: 'summarize',
      provider,
      inputTransform: createStringTransform({
        systemPrompt: 'Summarize the following text in one sentence.',
        maxTokens: 128,
      }),
      outputTransform: textTransform,
    })
    .withMiddleware({
      type: 'retry',
      maxAttempts: 3,
      baseDelayMs: 500,
      backoff: 'exponential',
    })
    .build();

  // Subscribe to events
  translatePipeline.emitter.on('step.complete', ({ stepId, durationMs }) => {
    console.log(`  ✓ Step "${stepId}" completed in ${durationMs}ms`);
  });

  console.log('Running Pipeline 1: translate → summarize\n');
  const record = await translatePipeline.run(
    'TypeScript is a strongly typed programming language that builds on JavaScript.',
  );

  if (isOk(record.result)) {
    console.log(`\nFinal output: ${record.result.value}`);
    console.log(`Total time:   ${record.totalDurationMs}ms`);
  } else {
    console.error('Pipeline failed:', record.result.error.message);
  }

  // ---------------------------------------------------------------------------
  // Pipeline 2: Structured JSON output with Zod validation
  // ---------------------------------------------------------------------------
  const sentimentSchema = z.object({
    sentiment: z.enum(['positive', 'negative', 'neutral']),
    confidence: z.number().min(0).max(1),
    reasoning: z.string(),
  });

  type SentimentInput = { text: string };

  const sentimentPipeline = PipelineBuilder
    .create<SentimentInput>('sentiment-analysis')
    .addStep({
      name: 'analyze-sentiment',
      provider,
      inputTransform: createPromptTransform({
        template: 'Analyze the sentiment of: "{{text}}"',
        systemPrompt: `You are a sentiment analysis expert.
Respond ONLY with valid JSON matching this schema:
{"sentiment": "positive"|"negative"|"neutral", "confidence": 0.0-1.0, "reasoning": "..."}`,
        maxTokens: 256,
        variableExtractor: (input) => ({ text: input.text }),
      }),
      outputTransform: createJsonTransform(sentimentSchema),
    })
    .build();

  console.log('\n---\nRunning Pipeline 2: sentiment analysis\n');
  const sentimentRecord = await sentimentPipeline.run({
    text: 'I absolutely love how TypeScript catches errors at compile time!',
  });

  if (isOk(sentimentRecord.result)) {
    const { sentiment, confidence, reasoning } = sentimentRecord.result.value;
    console.log(`Sentiment:  ${sentiment} (${(confidence * 100).toFixed(0)}% confidence)`);
    console.log(`Reasoning:  ${reasoning}`);
  } else {
    console.error('Pipeline failed:', sentimentRecord.result.error.message);
  }
}

main().catch(console.error);
