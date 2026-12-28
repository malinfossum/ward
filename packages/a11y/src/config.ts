import { fileURLToPath } from "node:url";
import type { PlaywrightTestConfig } from "@playwright/test";
import { VIEWPORT } from "./checks/layout.ts";
import {
  type A11yOptions,
  isCI,
  otherLanguages,
  type ProjectMeta,
  projectName,
  setRunOptions,
  validateOptions,
} from "./options.ts";
import { oneLine } from "./rules.ts";
import { shardFrom } from "./shards.ts";

// A file next to this one: .ts when the package runs from its source, .js
// when it runs from dist.
const sibling = (name: string): string => {
  const extension = import.meta.url.endsWith(".ts") ? ".ts" : ".js";
  return fileURLToPath(new URL(`./${name}${extension}`, import.meta.url));
};

// Where "npm run preview" serves the production build: vite preview's port.
export const PREVIEW_URL = "http://localhost:4173";

// Characters that do not stay literal between double quotes in cmd or sh.
// A backslash is a path separator on Windows and an escape elsewhere.
const UNQUOTABLE = process.platform === "win32" ? /["$%`\r\n]/ : /["$%`\\\r\n]/;

// Playwright starts the web server before the global setup, so the preview
// goes through the package's own script, which names a missing build folder
// first. The shell sees two quoted paths and base64url, nothing else.
export function previewCommand(
  build: string,
  node: string = process.execPath,
  script: string = sibling("preview"),
): string {
  for (const path of [node, script]) {
    if (UNQUOTABLE.test(path)) {
      throw new Error(
        `ward-a11y: the path ${oneLine(path)} holds a character the preview command cannot quote (a double quote, $, %, a backtick, a line break, or a backslash outside Windows). Move Node or the repo to a path without one.`,
      );
    }
  }
  return `"${node}" "${script}" ${Buffer.from(build, "utf8").toString("base64url")}`;
}

// A scenario may be written in TypeScript or JavaScript, as a module either
// way. Other themes run the route tests only, from a suite file in any of the
// same four extensions.
const EXTENSIONS = ["ts", "js", "mts", "mjs"];
const SCENARIO_FILES = EXTENSIONS.map((extension) => `**/*.spec.${extension}`);
const SUITE_FILES = EXTENSIONS.map((extension) => `**/suite.spec.${extension}`);

// Turns my options into a Playwright config. Each theme and language pair is
// a project; the first theme is the primary one and the only one that runs
// the hand-written scenarios.
export function defineA11yConfig(options: A11yOptions): PlaywrightTestConfig {
  validateOptions(options);
  setRunOptions(options);
  const shard = shardFrom();
  const [primary] = options.themes;
  return {
    testDir: "e2e/a11y",
    outputDir: "a11y-results",
    timeout: 120_000,
    // A test.only must not pass a CI run, and a flaky check must not pass on a second try.
    forbidOnly: isCI(),
    retries: 0,
    fullyParallel: true,
    // Not --shard on the command line, which the whole-run checks refuse as a filter.
    ...(shard ? { shard } : {}),
    globalSetup: sibling("globalSetup"),
    globalTeardown: sibling("globalTeardown"),
    reporter: [
      ["list"],
      [sibling("reporter")],
      ["html", { outputFolder: "a11y-report", open: "never" }],
    ],
    webServer: {
      command: previewCommand(options.build),
      url: PREVIEW_URL,
      reuseExistingServer: false,
    },
    use: {
      baseURL: PREVIEW_URL,
      // No channel: headless Chromium is then the headless shell Ward's gate installs.
      browserName: "chromium",
      // My own PC reports reduced motion by default, so it is set, never inherited.
      reducedMotion: "reduce",
      // The layout checks resize the page and always put it back to this size.
      viewport: VIEWPORT,
      launchOptions: { args: ["--disable-lcd-text"] },
      trace: "retain-on-failure",
    },
    projects: options.themes.flatMap((theme) =>
      Object.keys(options.languages).map((lang) => ({
        name: projectName(theme, lang),
        metadata: { theme, lang, primary: theme === primary } satisfies ProjectMeta,
        grepInvert: otherLanguages(lang),
        testMatch: theme === primary ? SCENARIO_FILES : SUITE_FILES,
        use: { colorScheme: theme === "light" ? ("light" as const) : ("dark" as const) },
      })),
    ),
  };
}
