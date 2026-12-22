import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { cleanup, playwright, probe } from "./helpers.ts";

interface JsonSuite {
  specs?: { title: string; tests: { projectName: string; results: { status: string }[] }[] }[];
  suites?: JsonSuite[];
}

// Every test in a JSON report as "project | title | statuses", sorted.
function ran(stdout: string): string[] {
  const report = JSON.parse(stdout) as { suites: JsonSuite[] };
  const out: string[] = [];
  const walk = (suite: JsonSuite): void => {
    for (const spec of suite.specs ?? []) {
      for (const run of spec.tests) {
        out.push(
          `${run.projectName} | ${spec.title} | ${run.results.map((r) => r.status).join(",")}`,
        );
      }
    }
    for (const child of suite.suites ?? []) walk(child);
  };
  for (const suite of report.suites) walk(suite);
  return out.sort();
}

// The generated teardown holds a template literal. Its dollar sign and brace are
// joined here so the string in this file has no template syntax inside it.
const TEMPLATE_OPEN = "$" + "{";

test("an error thrown from globalTeardown fails a run whose tests all passed, and the function gets the config", () => {
  const dir = probe({
    "playwright.config.mjs":
      'export default { testDir: ".", reporter: "line", globalTeardown: "./teardown.mjs" };\n',
    "teardown.mjs": [
      "export default async function teardown(config) {",
      `  throw new Error(\`whole-run check failed, configFile is a ${TEMPLATE_OPEN}typeof config?.configFile}\`);`,
      "}",
      "",
    ].join("\n"),
    "a.spec.mjs": 'import { test } from "@playwright/test";\ntest("passes", () => {});\n',
  });
  try {
    const { status, output } = playwright(dir);
    assert.equal(status, 1, output);
    assert.match(output, /whole-run check failed, configFile is a string/);
  } finally {
    cleanup(dir);
  }
});

const LANGUAGE_PROBE = {
  "playwright.config.mjs": [
    "export default {",
    '  testDir: ".",',
    "  projects: [",
    '    { name: "dark-nb", grepInvert: /a11y:(?!nb )\\S+ \\// },',
    '    { name: "dark-en", grepInvert: /a11y:(?!en )\\S+ \\// },',
    "  ],",
    "};",
    "",
  ].join("\n"),
  "a.spec.mjs": [
    'import { test } from "@playwright/test";',
    'test("a11y:nb /", () => {});',
    'test("a11y:en /en/", () => {});',
    'test("saving a filter announces the result", () => {});',
    "",
  ].join("\n"),
};

test("a project's grepInvert keeps another language's route tests out, with nothing shown as skipped", () => {
  const dir = probe(LANGUAGE_PROBE);
  try {
    const { status, stdout, output } = playwright(dir, ["--reporter=json"]);
    assert.equal(status, 0, output);
    assert.deepEqual(ran(stdout), [
      "dark-en | a11y:en /en/ | passed",
      "dark-en | saving a filter announces the result | passed",
      "dark-nb | a11y:nb / | passed",
      "dark-nb | saving a filter announces the result | passed",
    ]);
  } finally {
    cleanup(dir);
  }
});

test("a --grep on the command line narrows inside each project's own filter", () => {
  const dir = probe(LANGUAGE_PROBE);
  try {
    const { status, stdout, output } = playwright(dir, ["--reporter=json", "--grep", "a11y:"]);
    assert.equal(status, 0, output);
    assert.deepEqual(ran(stdout), [
      "dark-en | a11y:en /en/ | passed",
      "dark-nb | a11y:nb / | passed",
    ]);
  } finally {
    cleanup(dir);
  }
});

test("an auto fixture sees the final status after use(): passed when the body caught its own error", () => {
  const dir = probe({
    "playwright.config.mjs": 'export default { testDir: ".", reporter: "line" };\n',
    "a.spec.mjs": [
      'import { test as base } from "@playwright/test";',
      "const test = base.extend({",
      "  guard: [",
      "    async ({}, use, testInfo) => {",
      "      await use();",
      '      console.log("STATUS " + testInfo.title + ": " + testInfo.status);',
      "    },",
      "    { auto: true },",
      "  ],",
      "});",
      'test("swallows", async () => {',
      "  try {",
      '    throw new Error("caught");',
      "  } catch {}",
      "});",
      'test("fails", async () => {',
      '  throw new Error("real");',
      "});",
      "",
    ].join("\n"),
  });
  try {
    const { status, output } = playwright(dir, ["--workers=1"]);
    assert.equal(status, 1, output);
    assert.match(output, /STATUS swallows: passed/);
    assert.match(output, /STATUS fails: failed/);
    assert.match(output, /\b1 passed\b/);
    assert.match(output, /\b1 failed\b/);
  } finally {
    cleanup(dir);
  }
});

test("Playwright starts the web server before the global setup, and prints what it wrote to stderr", () => {
  const dir = probe({
    "playwright.config.mjs": [
      "export default {",
      '  testDir: ".",',
      '  reporter: "line",',
      '  globalSetup: "./setup.mjs",',
      '  webServer: { command: "node server.mjs", url: "http://localhost:4199", reuseExistingServer: false },',
      "};",
      "",
    ].join("\n"),
    "setup.mjs": [
      'import { writeFileSync } from "node:fs";',
      "export default async function setup() {",
      '  writeFileSync("setup-ran.txt", "");',
      "}",
      "",
    ].join("\n"),
    "server.mjs": 'console.error("the preview server refuses");\nprocess.exit(1);\n',
    "a.spec.mjs": 'import { test } from "@playwright/test";\ntest("passes", () => {});\n',
  });
  try {
    const { status, output } = playwright(dir);
    assert.equal(status, 1, output);
    assert.match(output, /\[WebServer\] the preview server refuses/);
    assert.equal(existsSync(join(dir, "setup-ran.txt")), false, output);
  } finally {
    cleanup(dir);
  }
});

test("Playwright prints an error's cause as its name and message, then only the frame lines of its stack", () => {
  const dir = probe({
    "playwright.config.mjs": 'export default { testDir: ".", reporter: "line" };\n',
    "a.spec.mjs": [
      'import { test } from "@playwright/test";',
      'test("throws", () => {',
      '  const cause = new Error("the cause on one line");',
      '  cause.stack = ["Error: a header", "that is not a frame", "    at frame (x.mjs:1:1)"].join("\\n");',
      '  throw new Error("the outer error", { cause });',
      "});",
      "",
    ].join("\n"),
  });
  try {
    const { status, output } = playwright(dir);
    assert.equal(status, 1, output);
    assert.match(output, /\[cause\]: Error: the cause on one line\r?\n\s+at frame \(x\.mjs:1:1\)/);
  } finally {
    cleanup(dir);
  }
});
