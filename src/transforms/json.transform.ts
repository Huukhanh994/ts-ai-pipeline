import type { z } from 'zod';
import type { OutputTransform } from './transform.types.js';
import { ok, err, ValidationError } from '../types/index.js';

// ---------------------------------------------------------------------------
// JSON output transform
//
// Validates the provider's string response as structured JSON using a Zod schema.
// This is the pattern for type-safe structured outputs from LLMs:
//   - Runtime safety via Zod ensures the JSON matches the expected shape
//   - Compile-time safety flows naturally from the generic type parameter
// ---------------------------------------------------------------------------

export function createJsonTransform<T>(schema: z.ZodType<T>): OutputTransform<T> {
  return (response) => {
    let parsed: unknown;

    try {
      // Strip markdown code fences that some models add around JSON
      const cleaned = response.content
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();
      parsed = JSON.parse(cleaned);
    } catch (error) {
      return err(new ValidationError(`Failed to parse JSON response: ${String(error)}`));
    }

    const validated = schema.safeParse(parsed);
    if (!validated.success) {
      return err(new ValidationError(`Response does not match expected schema: ${validated.error.message}`));
    }

    return ok(validated.data);
  };
}

// ---------------------------------------------------------------------------
// Plain text output transform — just returns the content string
// ---------------------------------------------------------------------------

export const textTransform: OutputTransform<string> = (response) => ok(response.content);
