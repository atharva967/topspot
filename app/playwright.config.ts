import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests: a real browser clicks through TopSpot like a customer.
 * Run with `npm run e2e` (scripts/e2e.mjs prepares a fresh database and keeps the browser inside the project).
 * The site runs as a production build on port 3100 with the payment simulator and dev mailbox — no real money or emails.
 */
const PORT = Number(process.env.E2E_PORT || 3100);
const BASE = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: process.env.CI ? [["list"], ["html", { open: "never", outputFolder: "e2e-report" }]] : [["list"]],
  outputDir: "e2e-results",
  use: {
    baseURL: BASE,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `npx next start -p ${PORT}`,
    url: `${BASE}/api/health`,
    timeout: 120_000,
    reuseExistingServer: false,
    stdout: "pipe",
  },
});
