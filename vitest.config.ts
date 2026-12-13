import { defineConfig } from "vitest/config";
import path from "path";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname) } },
  test: {
    environment: "node",
    testTimeout: 60_000,
    fileParallelism: false,
    // Tests use a throw-away in-memory database; set TEST_DATABASE_URL to run them against a real Postgres.
    env: { DATABASE_URL: process.env.TEST_DATABASE_URL || "memory://", LLM_PROVIDER: "demo", GEMINI_API_KEY: "" },
  },
});
