import { existsSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

if (existsSync(".env")) process.loadEnvFile(".env");

/**
 * Golden path, end to end, against its own dev server on bos_test (wiped and seeded by e2e/global-setup.ts), so the
 * development database is never touched. Run with `pnpm test:e2e`.
 */
const PORT = 3201;
const baseURL = `http://localhost:${PORT}`;
const testDb = process.env.DATABASE_TEST_URL ?? "";

export default defineConfig({
  testDir: "e2e",
  workers: 1,
  fullyParallel: false,
  retries: 0,
  timeout: 120_000,
  expect: { timeout: 20_000 },
  globalSetup: "./e2e/global-setup.ts",
  outputDir: "test-results/e2e",
  reporter: [["list"], ["html", { open: "never", outputFolder: "playwright-report" }]],
  use: { baseURL, trace: "retain-on-failure", screenshot: "only-on-failure", actionTimeout: 20_000, navigationTimeout: 60_000 },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } }],
  webServer: {
    command: `pnpm exec next dev -p ${PORT}`,
    url: `${baseURL}/login`,
    reuseExistingServer: false,
    timeout: 240_000,
    env: {
      DATABASE_URL: testDb,
      APP_URL: baseURL,
      BETTER_AUTH_URL: baseURL,
      S3_BUCKET: process.env.S3_TEST_BUCKET ?? "bos-test",
      NEXT_DIST_DIR: ".next-e2e",
    },
  },
});
