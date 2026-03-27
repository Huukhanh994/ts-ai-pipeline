import { describe, it, expect } from 'vitest';
import { Step } from '../../../src/pipeline/step.js';
import { textTransform, createStringTransform } from '../../../src/transforms/index.js';
import { isOk, isErr, toPipelineId } from '../../../src/types/index.js';
import { MockProvider } from '../../fixtures/mock.provider.js';

const PIPELINE_ID = toPipelineId('test-pipeline');

describe('Step', () => {
  it('executes successfully and returns the transformed output', async () => {
    const provider = new MockProvider({
      responses: [{
        content: 'Hello from AI',
        model: 'mock',
        finishReason: 'stop',
        usage: { promptTokens: 5, completionTokens: 10, totalTokens: 15 },
      }],
    });

    const step = new Step({
      name: 'greet',
      provider,
      inputTransform: createStringTransform(),
      outputTransform: textTransform,
    });

    const result = await step.execute('say hello', PIPELINE_ID);

    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      expect(result.value).toBe('Hello from AI');
    }
  });

  it('returns an error result when the provider fails', async () => {
    const provider = new MockProvider({ failTimes: 99 });

    const step = new Step({
      name: 'failing-step',
      provider,
      inputTransform: createStringTransform(),
      outputTransform: textTransform,
    });

    const result = await step.execute('any input', PIPELINE_ID);

    expect(isErr(result)).toBe(true);
  });

  it('passes the transformed input to the provider', async () => {
    const provider = new MockProvider();

    const step = new Step({
      name: 'input-check',
      provider,
      inputTransform: (input: string) => ({
        messages: [{ role: 'user', content: `PREFIXED: ${input}` }],
      }),
      outputTransform: textTransform,
    });

    await step.execute('hello', PIPELINE_ID);

    expect(provider.calls[0]?.messages[0]?.content).toBe('PREFIXED: hello');
  });

  it('auto-generates a step ID from name if not provided', () => {
    const step = new Step({
      name: 'My Step Name',
      provider: new MockProvider(),
      inputTransform: createStringTransform(),
      outputTransform: textTransform,
    });

    expect(step.id).toBe('my-step-name');
  });

  it('uses the provided step ID', () => {
    const step = new Step({
      id: 'custom-id',
      name: 'My Step',
      provider: new MockProvider(),
      inputTransform: createStringTransform(),
      outputTransform: textTransform,
    });

    expect(step.id).toBe('custom-id');
  });
});
