import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { defineA11yConfig, PREVIEW_URL } from "../src/config.ts";
import { getRunOptions, routeTitle } from "../src/options.ts";

const options = {
  build: "dist",
  themes: ["dark", "light"],
  languages: { nb: { routes: ["/", "/about"] }, en: { routes: ["/en/"] } },
};

// A scenario may be written in TypeScript or JavaScript, as a module either way.
const SCENARIOS = ["**/*.spec.ts", "**/*.spec.js", "**/*.spec.mts", "**/*.spec.mjs"];

test("one project per theme and language, and only the first theme runs the scenarios", () => {
  const config = defineA11yConfig(options);
  assert.deepEqual(
    config.projects?.map((project) => [project.name, project.testMatch, project.metadata]),
    [
      ["dark-nb", SCENARIOS, { theme: "dark", lang: "nb", primary: true }],
      ["dark-en", SCENARIOS, { theme: "dark", lang: "en", primary: true }],
      ["light-nb", "**/suite.spec.ts", { theme: "light", lang: "nb", primary: false }],
      ["light-en", "**/suite.spec.ts", { theme: "light", lang: "en", primary: false }],
    ],
  );
  const filter = config.projects?.[1]?.grepInvert as RegExp;
  assert.equal(filter.test("a11y:nb /about"), true);
  assert.equal(filter.test("a11y:en /en/"), false);
  assert.equal(filter.test(routeTitle("nb", "/about")), true);
  assert.equal(filter.test(routeTitle("en", "/en/")), false);
});

test("the package fills in the rest: folders, the preview server, Chromium, reduced motion", () => {
  const config = defineA11yConfig(options);
  assert.equal(config.testDir, "e2e/a11y");
  assert.equal(config.outputDir, "a11y-results");
  assert.equal(config.timeout, 120_000);
  assert.equal(config.retries, 0);
  assert.deepEqual(config.webServer, {
    command: "npm run preview",
    url: PREVIEW_URL,
    reuseExistingServer: false,
  });
  assert.equal(config.use?.baseURL, PREVIEW_URL);
  assert.equal(config.use?.browserName, "chromium");
  assert.equal(config.use?.channel, undefined);
  assert.equal(config.use?.reducedMotion, "reduce");
  assert.deepEqual(config.use?.launchOptions?.args, ["--disable-lcd-text"]);
  const reporters = config.reporter as unknown as [string, unknown?][];
  assert.deepEqual(
    reporters.map(([name]) => (name.endsWith("reporter.ts") ? "ward-a11y" : name)),
    ["list", "ward-a11y", "html"],
  );
  assert.deepEqual(reporters[2]?.[1], { outputFolder: "a11y-report", open: "never" });
});

test("with CI set a test.only fails the run, and on my machine it does not", () => {
  const before = process.env.CI;
  try {
    process.env.CI = "true";
    assert.equal(defineA11yConfig(options).forbidOnly, true);
    delete process.env.CI;
    assert.equal(defineA11yConfig(options).forbidOnly, false);
  } finally {
    if (before === undefined) delete process.env.CI;
    else process.env.CI = before;
  }
});

test("the options are kept for the suite and the fixture to read", () => {
  defineA11yConfig(options);
  assert.equal(getRunOptions(), options);
});

test("options that cannot work stop the config from loading", () => {
  assert.throws(() => defineA11yConfig({ ...options, themes: [] }), /ward-a11y config: /);
});

test("the setup and the teardown are named by the path of a file that exists", () => {
  const config = defineA11yConfig(options);
  for (const [key, name] of [
    ["globalSetup", "globalSetup.ts"],
    ["globalTeardown", "globalTeardown.ts"],
  ] as const) {
    const path = config[key];
    assert.equal(typeof path, "string");
    assert.ok(String(path).endsWith(name), String(path));
    assert.ok(existsSync(String(path)), String(path));
  }
});

test("CI=false, CI=0 and an empty CI are not CI, so a test.only runs on my machine", () => {
  const before = process.env.CI;
  try {
    for (const value of ["false", "0", ""]) {
      process.env.CI = value;
      assert.equal(defineA11yConfig(options).forbidOnly, false, JSON.stringify(value));
    }
  } finally {
    if (before === undefined) delete process.env.CI;
    else process.env.CI = before;
  }
});
