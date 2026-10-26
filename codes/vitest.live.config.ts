import { defineConfig } from "vitest/config";

// Opt-in: these run the real Agent SDK (on the Claude Code login), the real Office and the real web.
export default defineConfig({
  test: {
    include: ["{shared,server}/**/*.live.test.ts"],
    testTimeout: 300_000,
  },
});
