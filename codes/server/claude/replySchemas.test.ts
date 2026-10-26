import { describe, expect, it } from "vitest";
import { toClaudeJsonSchema } from "../../shared/toClaudeJsonSchema";
import * as replySchemas from "./replySchemas";

describe("the reply schemas sent to Claude", () => {
  it.each(Object.entries(replySchemas))("%s leaves out the records' bookkeeping", (_name, schema) => {
    expect(JSON.stringify(toClaudeJsonSchema(schema))).not.toMatch(/writtenIn|translations|editedByYou|rewordedByYou/);
  });
});
