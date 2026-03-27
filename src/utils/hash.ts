import { createHash } from 'node:crypto';

export function hashInput(input: unknown): string {
  const serialized = JSON.stringify(input, Object.keys(input as object).sort());
  return createHash('sha256').update(serialized).digest('hex').slice(0, 16);
}
