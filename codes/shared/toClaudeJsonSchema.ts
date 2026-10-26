import { z } from "zod";

// The SDK rejects draft 2020-12's `$schema` key, which z.toJSONSchema always adds. A discriminated union (a Visual's
// kinds) becomes `oneOf`, which structured output doesn't take; its options are told apart by their discriminator, so
// `anyOf` says the same.
export function toClaudeJsonSchema(schema: z.ZodType): Record<string, unknown> {
  const { $schema: _dropped, ...rest } = z.toJSONSchema(schema, {
    override: ({ jsonSchema }) => {
      if (jsonSchema.oneOf === undefined) return;
      jsonSchema.anyOf = jsonSchema.oneOf;
      delete jsonSchema.oneOf;
    },
  });
  return rest;
}
