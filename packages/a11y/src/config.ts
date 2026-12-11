import { fileURLToPath } from "node:url";
import type { PlaywrightTestConfig } from "@playwright/test";
import {
  type A11yOptions,
  isCI,
  otherLanguages,
  type ProjectMeta,
  projectName,
  setRunOptions,
  validateOptions,
} from "./options.ts";

// A file next to this one: .ts when the package runs from its source, .js
// when it runs from dist.
const sibling = (name: string): string => {
  const extension = import.meta.url.endsWith(".ts") ? ".ts" : ".js";
  return fileURLToPath(new URL(`./${name}${extension}`, import.meta.url));
};

// Where "npm run preview" serves the production build: vite preview's port.
export const PREVIEW_URL = "http://localhost:4173";

// A scenario may be written in TypeScript or JavaScript, as a module either
// way. Other themes run the route tests only.
const SCENARIO_FILES = ["**/*.spec.ts", "**/*.spec.js", "**/*.spec.mts", "**/*.spec.mjs"];

// Turns my options into a Playwright config. Each theme and language pair is
// a project; the first theme is the primary one and the only one that runs
// the hand-written scenarios.
export function defineA11yConfig(options: A11yOptions): PlaywrightTestConfig {
  validateOptions(options);
  setRunOptions(options);
  const [primary] = options.themes;
  return {
    testDir: "e2e/a11y",
    outputDir: "a11y-results",
    timeout: 120_000,
    // A test.only must not pass a CI run, and a flaky check must not pass on a second try.
    forbidOnly: isCI(),
    retries: 0,
    fullyParallel: true,
    globalSetup: sibling("globalSetup"),
    globalTeardown: sibling("globalTeardown"),
    reporter: [
      ["list"],
      [sibling("reporter")],
      ["html", { outputFolder: "a11y-report", open: "never" }],
    ],
    webServer: { command: "npm run preview", url: PREVIEW_URL, reuseExistingServer: false },
    use: {
      baseURL: PREVIEW_URL,
      // No channel: headless Chromium is then the headless shell Ward's gate installs.
      browserName: "chromium",
      // My own PC reports reduced motion by default, so it is set, never inherited.
      reducedMotion: "reduce",
      viewport: { width: 1280, height: 720 },
      launchOptions: { args: ["--disable-lcd-text"] },
      trace: "retain-on-failure",
    },
    projects: options.themes.flatMap((theme) =>
      Object.keys(options.languages).map((lang) => ({
        name: projectName(theme, lang),
        metadata: { theme, lang, primary: theme === primary } satisfies ProjectMeta,
        grepInvert: otherLanguages(lang),
        testMatch: theme === primary ? [...SCENARIO_FILES] : "**/suite.spec.ts",
        use: { colorScheme: theme === "light" ? ("light" as const) : ("dark" as const) },
      })),
    ),
  };
}
