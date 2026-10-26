import { z } from "zod";
import { visualReplySchema, visualSchema } from "./schemas";

// The SDK rejects draft 2020-12's `$schema` key, which z.toJSONSchema always adds. A Lesson reply's Visual, which the
// app takes as any value, is sent as the full Visual shape. A discriminated union (a Visual's kinds) becomes `oneOf`,
// which structured output doesn't take; its options are told apart by their discriminator, so `anyOf` says the same.
export function toClaudeJsonSchema(schema: z.ZodType): Record<string, unknown> {
  const { $schema: _dropped, ...rest } = z.toJSONSchema(schema, {
    override: ({ zodSchema, jsonSchema }) => {
      if (zodSchema === visualReplySchema) Object.assign(jsonSchema, toClaudeJsonSchema(visualSchema));
      if (jsonSchema.oneOf === undefined) return;
      jsonSchema.anyOf = jsonSchema.oneOf;
      delete jsonSchema.oneOf;
    },
  });
  return rest;
}
