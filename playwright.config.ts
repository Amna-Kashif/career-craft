import { defineConfig, devices } from "@playwright/test";

const PORT = 3310;

export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 240_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  use: { baseURL: `http://localhost:${PORT}`, trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
    { name: "tablet", use: { ...devices["Desktop Chrome"], viewport: { width: 820, height: 1180 } }, testMatch: /responsive\.spec\.ts/ },
    { name: "mobile", use: { ...devices["Pixel 7"] }, testMatch: /responsive\.spec\.ts/ },
  ],
  webServer: {
    command: `npx next dev --webpack -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    timeout: 180_000,
    env: {
      DATABASE_URL: "",
      PGLITE_DATA_DIR: "./.data/e2e-pglite",
      LOCAL_STORAGE_DIR: "./.data/e2e-uploads",
      NEXT_DIST_DIR: ".next-e2e",
      AI_PROVIDER: "mock",
      ADMIN_EMAILS: "e2e-admin@example.test",
      REQUIRE_EMAIL_VERIFICATION: "false",
      RESEND_API_KEY: "",
      BETTER_AUTH_SECRET: "e2e-secret-e2e-secret-e2e-secret-123456",
      BETTER_AUTH_URL: `http://localhost:${PORT}`,
      NEXT_PUBLIC_APP_URL: `http://localhost:${PORT}`,
    },
  },
});
