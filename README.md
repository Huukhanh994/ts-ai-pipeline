# ts-ai-pipeline

A type-safe AI workflow orchestration engine for chaining AI provider calls with composable middleware.

```
┌─────────────────────────────────────────────────────────────┐
│                         Pipeline                            │
│                                                             │
│  Input  ──►  Step 1  ──►  Step 2  ──►  Step N  ──►  Output │
│              │                                              │
│              └── Middleware Stack (onion model)             │
│                    ├── Logger                               │
│                    ├── Retry (exponential backoff)          │
│                    ├── Rate Limiter                         │
│                    └── Cache (LRU + TTL)                    │
└─────────────────────────────────────────────────────────────┘
```

## Features

- **Type-safe pipeline composition** — generic type parameters thread through each step, caught at compile time
- **Multiple AI providers** — Anthropic and OpenAI with a shared interface; swap with one line
- **Onion middleware model** — Koa-style composition: retry, rate limiting, caching, logging
- **Railway-oriented error handling** — `Result<T, E>` keeps errors in the type system, no unchecked throws
- **Zod-validated structured outputs** — parse and validate JSON from LLMs with full type inference
- **Typed event emitter** — mapped types enforce event name/payload correctness at compile time
- **Strict TypeScript config** — `exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`, branded IDs

## Quick Start

```bash
npm install
cp .env.example .env   # add your API keys
npm run demo
```

## Usage

### Simple string pipeline

```typescript
import { PipelineBuilder } from './src/pipeline/index.js';
import { AnthropicProvider } from './src/providers/index.js';
import { createStringTransform, textTransform } from './src/transforms/index.js';
import { isOk } from './src/types/index.js';

const provider = new AnthropicProvider({ apiKey: process.env.ANTHROPIC_API_KEY! });

const pipeline = PipelineBuilder
  .create<string>('translate-summarize')
  .addStep({
    name: 'translate-to-french',
    provider,
    inputTransform: createStringTransform({ systemPrompt: 'Translate to French.' }),
    outputTransform: textTransform,
  })
  .addStep({
    name: 'summarize',
    provider,
    inputTransform: createStringTransform({ systemPrompt: 'Summarize in one sentence.' }),
    outputTransform: textTransform,
  })
  .withMiddleware({ type: 'retry', maxAttempts: 3, baseDelayMs: 500, backoff: 'exponential' })
  .withMiddleware({ type: 'rateLimit', concurrency: 5 })
  .build();

const record = await pipeline.run('TypeScript is a typed superset of JavaScript.');

if (isOk(record.result)) {
  console.log(record.result.value); // Final French summary
}
```

### Structured JSON output

```typescript
import { z } from 'zod';
import { createJsonTransform, createPromptTransform } from './src/transforms/index.js';

const sentimentSchema = z.object({
  sentiment: z.enum(['positive', 'negative', 'neutral']),
  confidence: z.number().min(0).max(1),
  reasoning: z.string(),
});

// result.value is fully typed as z.infer<typeof sentimentSchema>
const pipeline = PipelineBuilder
  .create<{ text: string }>('sentiment')
  .addStep({
    name: 'analyze',
    provider,
    inputTransform: createPromptTransform({
      template: 'Analyze sentiment of: "{{text}}"',
      systemPrompt: 'Respond with valid JSON only.',
      variableExtractor: (input) => ({ text: input.text }),
    }),
    outputTransform: createJsonTransform(sentimentSchema),
  })
  .build();
```

### Listen to pipeline events

```typescript
pipeline.emitter.on('step.complete', ({ stepId, durationMs }) => {
  console.log(`${stepId} completed in ${durationMs}ms`);
});

pipeline.emitter.on('pipeline.error', ({ error }) => {
  console.error('Pipeline failed:', error.message);
});
```

## Architecture

| Concept | File | TypeScript Pattern |
|---|---|---|
| Railway Result type | `src/types/pipeline.types.ts` | Discriminated union, type guards |
| Branded IDs | `src/types/pipeline.types.ts` | Unique symbol brands |
| Onion middleware | `src/middleware/middleware.chain.ts` | Higher-order functions |
| Retry w/ backoff | `src/middleware/retry.middleware.ts` | `Extract<>` utility type |
| Fluent builder | `src/pipeline/pipeline.builder.ts` | Generic type threading |
| Provider abstraction | `src/providers/base.provider.ts` | Abstract class, Template Method |
| Typed events | `src/events/pipeline.emitter.ts` | Mapped types, `keyof` |
| Zod + TS integration | `src/transforms/json.transform.ts` | `z.infer<>`, runtime + compile safety |
| Env validation | `src/config/environment.ts` | Zod schema → derived types |

## Scripts

```bash
npm test              # run all tests
npm run test:coverage # run tests with coverage report
npm run typecheck     # TypeScript type check (no emit)
npm run lint          # ESLint
npm run build         # compile to dist/
npm run demo          # run the interactive demo
```

## Design Decisions

**Why `Result<T, E>` instead of throw/catch?**
Thrown errors break generic inference — you cannot type `catch (e)` beyond `unknown`. `Result<T, E>` keeps errors first-class values in the type system, enables exhaustive handling, and chains naturally through pipeline steps.

**Why Koa-style onion middleware over Express-style?**
Express middleware has no return value and relies on mutation. The onion model has a typed return value at every layer, making it composable, testable in isolation, and predictable for ordering (retry wraps logger wraps rate-limit wraps the actual call).

**Why the fluent builder with generic type threading?**
A plain config object can't narrow types at each step. The builder's `.addStep()` advances `TOutput → TNext`, giving compile-time verification that consecutive steps are type-compatible across the entire chain.

**Why `exactOptionalPropertyTypes` and `noUncheckedIndexedAccess`?**
These eliminate two classes of subtle bugs that standard `strict: true` misses: treating `undefined` the same as a missing property, and unsafe array/record index access. Both flags signal deep TypeScript familiarity.

## Requirements

- Node.js 20+
- TypeScript 5.4+
