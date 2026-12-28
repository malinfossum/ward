import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { defineA11yConfig, PREVIEW_URL, previewCommand } from "../src/config.ts";
import { getRunOptions, routeTitle } from "../src/options.ts";

const options = {
  build: "dist",
  themes: ["dark", "light"],
  languages: { nb: { routes: ["/", "/about"] }, en: { routes: ["/en/"] } },
};

// A scenario may be written in TypeScript or JavaScript, as a module either way.
const SCENARIOS = ["**/*.spec.ts", "**/*.spec.js", "**/*.spec.mts", "**/*.spec.mjs"];
// Other themes run the route tests only, from a suite file in any of the same extensions.
const SUITE = ["**/suite.spec.ts", "**/suite.spec.js", "**/suite.spec.mts", "**/suite.spec.mjs"];

test("one project per theme and language, and only the first theme runs the scenarios", () => {
  const config = defineA11yConfig(options);
  assert.deepEqual(
    config.projects?.map((project) => [project.name, project.testMatch, project.metadata]),
    [
      ["dark-nb", SCENARIOS, { theme: "dark", lang: "nb", primary: true }],
      ["dark-en", SCENARIOS, { theme: "dark", lang: "en", primary: true }],
      ["light-nb", SUITE, { theme: "light", lang: "nb", primary: false }],
      ["light-en", SUITE, { theme: "light", lang: "en", primary: false }],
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
    command: previewCommand("dist"),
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

// Runs fn with CI as given and GITHUB_ACTIONS unset, since a GitHub Actions
// job is CI whatever CI holds, and puts both back after.
function withCI(value: string | undefined, fn: () => void): void {
  const before = { CI: process.env.CI, GITHUB_ACTIONS: process.env.GITHUB_ACTIONS };
  try {
    delete process.env.GITHUB_ACTIONS;
    if (value === undefined) delete process.env.CI;
    else process.env.CI = value;
    fn();
  } finally {
    for (const [key, old] of Object.entries(before)) {
      if (old === undefined) delete process.env[key];
      else process.env[key] = old;
    }
  }
}

test("with CI set a test.only fails the run, and on my machine it does not", () => {
  withCI("true", () => assert.equal(defineA11yConfig(options).forbidOnly, true));
  withCI(undefined, () => assert.equal(defineA11yConfig(options).forbidOnly, false));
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
  for (const value of ["false", "0", ""]) {
    withCI(value, () =>
      assert.equal(defineA11yConfig(options).forbidOnly, false, JSON.stringify(value)),
    );
  }
});

test("the package's own fixture suite reads CI the same way", async () => {
  // Loaded fresh each time: the config reads the environment once, on load.
  const forbidOnly = async (env: Record<string, string>, tag: string): Promise<unknown> => {
    const before = { CI: process.env.CI, GITHUB_ACTIONS: process.env.GITHUB_ACTIONS };
    try {
      delete process.env.CI;
      delete process.env.GITHUB_ACTIONS;
      Object.assign(process.env, env);
      const url = new URL("../playwright.config.ts", import.meta.url);
      url.search = tag;
      return (await import(url.href)).default.forbidOnly;
    } finally {
      for (const [key, old] of Object.entries(before)) {
        if (old === undefined) delete process.env[key];
        else process.env[key] = old;
      }
    }
  };
  assert.equal(await forbidOnly({ CI: "false", GITHUB_ACTIONS: "true" }, "actions"), true);
  assert.equal(await forbidOnly({ CI: "false" }, "false"), false);
  assert.equal(await forbidOnly({ CI: "1" }, "set"), true);
});

test("the preview starts through the package's script, with the build folder as base64url", () => {
  const command = previewCommand("dist");
  assert.ok(command.startsWith(`"${process.execPath}" "`), command);
  assert.match(command, /preview\.ts" ZGlzdA$/);
  const [, , , path] = command.split('"');
  assert.ok(existsSync(path ?? ""), command);
  // Whatever a repo writes as its build folder, the shell sees only base64url.
  assert.match(previewCommand('my "build"; rm -rf / $HOME %PATH%'), /" [A-Za-z0-9_-]+$/);
  assert.throws(() => previewCommand("dist", '/opt/a"b/node'), /cannot quote/);
  assert.throws(() => previewCommand("dist", undefined, "/opt/$x/preview.js"), /cannot quote/);
});

test("the part of a split run goes to Playwright, and a whole run has none", () => {
  const before = process.env.WARD_A11Y_SHARD;
  try {
    process.env.WARD_A11Y_SHARD = "2/3";
    assert.deepEqual(defineA11yConfig(options).shard, { current: 2, total: 3 });
    delete process.env.WARD_A11Y_SHARD;
    assert.equal("shard" in defineA11yConfig(options), false);
  } finally {
    if (before === undefined) delete process.env.WARD_A11Y_SHARD;
    else process.env.WARD_A11Y_SHARD = before;
  }
});
