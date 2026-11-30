import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Unit tests for the plain TypeScript in src/lib. They run in Node: nothing here draws a page.
export default defineConfig({
  resolve: {
    // the same "@/..." imports as tsconfig.json
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
