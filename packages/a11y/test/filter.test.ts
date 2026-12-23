import assert from "node:assert/strict";
import { test } from "node:test";
import { filtersIn } from "../src/filter.ts";

const run = (...args: string[]): string[] =>
  filtersIn(["node", "cli.js", "test", "-c", "playwright.a11y.config.ts", ...args]);

test("the package's own script and options that drop no test are no filter", () => {
  assert.deepEqual(run(), []);
  assert.deepEqual(run("--workers", "4", "--reporter=line", "--repeat-each", "2", "--quiet"), []);
  assert.deepEqual(run("--trace", "on", "-j", "2", "--debug", "--headed"), []);
});

test("every option that can drop a test is named, with its value left out", () => {
  assert.deepEqual(run("--grep", "lagrer"), ["--grep"]);
  assert.deepEqual(run("--grep=lagrer"), ["--grep"]);
  assert.deepEqual(run("-g", "lagrer"), ["-g"]);
  assert.deepEqual(run("-glagrer"), ["-g"]);
  assert.deepEqual(run("-G", "lagrer", "--project", "dark-nb"), ["-G", "--project"]);
  assert.deepEqual(run("--shard", "1/2", "--last-failed"), ["--shard", "--last-failed"]);
});

test("a file on the command line is a filter", () => {
  assert.deepEqual(run("e2e/a11y/suite.spec.ts"), ["e2e/a11y/suite.spec.ts"]);
  assert.deepEqual(run("--quiet", "dialog"), ["dialog"]);
  assert.deepEqual(run("--only-changed", "main"), ["--only-changed"]);
});
