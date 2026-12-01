import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    env: { DATABASE_URL: "pglite:memory" },
    testTimeout: 30_000,
    hookTimeout: 120_000,
  },
});
