import { defineConfig } from "@playwright/test";
import { isCI } from "./src/options.ts";

// The fixture suite calls the checks directly on the pages in fixtures/site.
// It is the package's test:e2e and always fails hard.
export default defineConfig({
  testDir: "e2e",
  outputDir: "a11y-results/fixture-suite",
  forbidOnly: isCI(),
  retries: 0,
  fullyParallel: true,
  reporter: [["list"]],
  webServer: {
    command: "node fixtures/serve.mjs fixtures/site 4174",
    url: "http://localhost:4174/",
    reuseExistingServer: false,
  },
  use: {
    baseURL: "http://localhost:4174",
    browserName: "chromium",
    reducedMotion: "reduce",
    launchOptions: { args: ["--disable-lcd-text"] },
  },
});
