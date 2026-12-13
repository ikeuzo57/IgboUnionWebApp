import { defineConfig } from "@playwright/test";

// Runs against a live stack (Nginx on :8080) that has been migrated and loaded with
// sample events dated from 2098-01-01. infrastructure/docker/e2e.sh does all of that.
export default defineConfig({
  testDir: "e2e",
  snapshotPathTemplate: "{testDir}/__screenshots__/{projectName}/{arg}{ext}",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // A test that only passes on retry is a flaky test; report it as a failure.
  failOnFlakyTests: !!process.env.CI,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: process.env.BASE_URL ?? "http://localhost:8080",
    trace: "retain-on-failure",
    // Screenshots must not depend on the machine's clock or locale.
    locale: "en-US",
    timezoneId: "America/Chicago",
  },
  // Full-page shots of long pages can need more than the default 5 s on a busy runner.
  expect: { timeout: 15_000, toHaveScreenshot: { maxDiffPixelRatio: 0.01, animations: "disabled" } },
  projects: [
    { name: "desktop", use: { viewport: { width: 1440, height: 900 } } },
    { name: "mobile", use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
  ],
});
