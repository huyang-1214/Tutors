import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
// With its extension: Vite loads this config without a bundler-style resolver.
import { serverHost, serverUrl } from "./shared/ports.ts";

export default defineConfig({
  root: "web",
  plugins: [react()],
  build: { outDir: "../dist/web", emptyOutDir: true },
  server: { host: serverHost, proxy: { "/api": serverUrl } },
});
