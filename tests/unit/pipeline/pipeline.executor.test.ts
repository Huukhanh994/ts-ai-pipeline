import { describe, it, expect, vi } from 'vitest';
import { PipelineBuilder } from '../../../src/pipeline/pipeline.builder.js';
import { textTransform, createStringTransform } from '../../../src/transforms/index.js';
import { isOk, isErr } from '../../../src/types/index.js';
import { MockProvider } from '../../fixtures/mock.provider.js';

describe('Pipeline executor', () => {
  describe('sequential mode', () => {
    it('threads output of step N as input to step N+1', async () => {
      const provider = new MockProvider({
        responses: [
          {
            content: 'step-1-output',
            model: 'mock',
            finishReason: 'stop',
            usage: { promptTokens: 1, completionTokens: 1, totalTokens: 2 },
          },
          {
            content: 'step-2-output',
            model: 'mock',
            finishReason: 'stop',
            usage: { promptTokens: 1, completionTokens: 1, totalTokens: 2 },
          },
        ],
      });

      const receivedInputs: string[] = [];

      const pipeline = PipelineBuilder
        .create<string>('sequential-test')
        .addStep({
          name: 'step-1',
          provider,
          inputTransform: (input: string) => {
            receivedInputs.push(input);
            return { messages: [{ role: 'user', content: input }] };
          },
          outputTransform: textTransform,
        })
        .addStep({
          name: 'step-2',
          provider,
          inputTransform: (input: string) => {
            receivedInputs.push(input);
            return { messages: [{ role: 'user', content: input }] };
          },
          outputTransform: textTransform,
        })
        .build();

      const record = await pipeline.run('initial-input');

      expect(isOk(record.result)).toBe(true);
      expect(receivedInputs[0]).toBe('initial-input');
      expect(receivedInputs[1]).toBe('step-1-output');
      if (isOk(record.result)) {
        expect(record.result.value).toBe('step-2-output');
      }
    });

    it('halts pipeline when a step fails', async () => {
      const failingProvider = new MockProvider({ failTimes: 99 });
      const successProvider = new MockProvider();
      const step2Next = vi.fn();

      const pipeline = PipelineBuilder
        .create<string>('halt-on-failure')
        .addStep({
          name: 'fail-step',
          provider: failingProvider,
          inputTransform: createStringTransform(),
          outputTransform: textTransform,
        })
        .addStep({
          name: 'should-not-run',
          provider: successProvider,
          inputTransform: (input: string) => {
            step2Next(input);
            return { messages: [{ role: 'user', content: input }] };
          },
          outputTransform: textTransform,
        })
        .build();

      const record = await pipeline.run('input');

      expect(isErr(record.result)).toBe(true);
      expect(step2Next).not.toHaveBeenCalled();
      expect(record.steps).toHaveLength(1);
      expect(record.steps[0]?.status.status).toBe('failed');
    });

    it('records step results in the pipeline record', async () => {
      const provider = new MockProvider();

      const pipeline = PipelineBuilder
        .create<string>('record-test')
        .addStep({
          name: 'step-a',
          provider,
          inputTransform: createStringTransform(),
          outputTransform: textTransform,
        })
        .addStep({
          name: 'step-b',
          provider,
          inputTransform: createStringTransform(),
          outputTransform: textTransform,
        })
        .build();

      const record = await pipeline.run('input');

      expect(record.steps).toHaveLength(2);
      expect(record.steps[0]?.status.status).toBe('success');
      expect(record.steps[1]?.status.status).toBe('success');
    });
  });

  describe('parallel mode', () => {
    it('runs all steps concurrently', async () => {
      const startTimes: number[] = [];

      const provider = new MockProvider();
      provider.complete = async (req) => {
        startTimes.push(Date.now());
        await new Promise((r) => setTimeout(r, 50));
        return { ok: true, value: { content: 'out', model: 'mock', finishReason: 'stop', usage: { promptTokens: 1, completionTokens: 1, totalTokens: 2 } } };
      };

      const pipeline = PipelineBuilder
        .create<string>('parallel-test')
        .addStep({ name: 's1', provider, inputTransform: createStringTransform(), outputTransform: textTransform })
        .addStep({ name: 's2', provider, inputTransform: createStringTransform(), outputTransform: textTransform })
        .addStep({ name: 's3', provider, inputTransform: createStringTransform(), outputTransform: textTransform })
        .withConcurrency('parallel')
        .build();

      const start = Date.now();
      await pipeline.run('input');
      const elapsed = Date.now() - start;

      // Parallel: should complete much faster than 3 × 50ms
      expect(elapsed).toBeLessThan(200);
      expect(startTimes).toHaveLength(3);
    });
  });

  describe('events', () => {
    it('emits pipeline.start and pipeline.complete events', async () => {
      const provider = new MockProvider();
      const pipeline = PipelineBuilder
        .create<string>('events-test')
        .addStep({ name: 's', provider, inputTransform: createStringTransform(), outputTransform: textTransform })
        .build();

      const startEvent = vi.fn();
      const completeEvent = vi.fn();
      pipeline.emitter.on('pipeline.start', startEvent);
      pipeline.emitter.on('pipeline.complete', completeEvent);

      await pipeline.run('input');

      expect(startEvent).toHaveBeenCalledTimes(1);
      expect(completeEvent).toHaveBeenCalledTimes(1);
    });
  });
});
