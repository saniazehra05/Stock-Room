import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: "list",
  use: {
    baseURL: "http://127.0.0.1:3100",
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    command: "node scripts/with-db.mjs \"npx next start -p 3100 -H 127.0.0.1\"",
    url: "http://127.0.0.1:3100/login",
    reuseExistingServer: false,
    timeout: 60 * 1000,
  },
});
