import { z } from "zod";

// The SDK rejects draft 2020-12's `$schema` key, which z.toJSONSchema always adds.
export function toClaudeJsonSchema(schema: z.ZodType): Record<string, unknown> {
  const { $schema: _dropped, ...rest } = z.toJSONSchema(schema);
  return rest;
}
