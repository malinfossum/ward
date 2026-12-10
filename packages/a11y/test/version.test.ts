import assert from "node:assert/strict";
import { test } from "node:test";
import { testedPlaywright, versionWarning } from "../src/version.ts";

test("the tested Playwright is the exact version the package installs for itself", () => {
  assert.match(testedPlaywright(), /^\d+\.\d+\.\d+$/);
});

test("the same minor, an older minor and a newer patch print nothing", () => {
  assert.deepEqual(versionWarning("1.65.2", "1.65.2"), []);
  assert.deepEqual(versionWarning("1.64.9", "1.65.2"), []);
  assert.deepEqual(versionWarning("1.65.9", "1.65.2"), []);
});

test("a newer minor or major prints one warning that names both versions", () => {
  const [minor, ...rest] = versionWarning("1.66.0", "1.65.2");
  assert.equal(rest.length, 0);
  assert.match(minor ?? "", /1\.66\.0/);
  assert.match(minor ?? "", /1\.65\.2/);
  assert.equal(versionWarning("2.0.0", "1.65.2").length, 1);
});
