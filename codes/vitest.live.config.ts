import { defineConfig } from "vitest/config";

// Opt-in: these run the real Agent SDK (on the Claude Code login) and the real Office.
export default defineConfig({
  test: {
    include: ["{shared,server}/**/*.live.test.ts"],
    testTimeout: 300_000,
  },
});
