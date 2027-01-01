import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { changedChecks, guardedChanges, scriptsChanged, warning } from "./drift.mjs";
import { git } from "./git.mjs";
import { BOM } from "./json.mjs";

test("files that decide what Ward checks are found at any depth", () => {
  const files = [
    ".github/workflows/ward.yml",
    "api/Directory.Build.props",
    "biome.json",
    "web/biome.jsonc",
    "global.json",
    "api/.config/dotnet-tools.json",
    "dotnet-tools.json",
    "a11y-baseline.json",
    "web/a11y-baseline.json",
    "playwright.a11y.config.ts",
    "web/playwright.a11y.config.mjs",
    "e2e/a11y/suite.spec.ts",
    "web/e2e/a11y/suite.spec.ts",
    "src/app.js",
    "README.md",
    "e2e/a11y/filter.spec.ts",
    "playwright.config.ts",
    "docs/a11y-baseline.json.md",
  ];
  assert.deepEqual(guardedChanges(files), files.slice(0, 13));
});

test("a changed npm script counts as a change to the checks", () => {
  const before = JSON.stringify({ scripts: { test: "node --test" } });
  const after = JSON.stringify({ scripts: { test: "exit 0" } });
  assert.equal(scriptsChanged(before, after), true);
});

test("a dependency bump alone does not", () => {
  const before = JSON.stringify({ scripts: { test: "x" }, devDependencies: { a: "1.0.0" } });
  const after = JSON.stringify({ scripts: { test: "x" }, devDependencies: { a: "1.1.0" } });
  assert.equal(scriptsChanged(before, after), false);
});

test("a package.json with a UTF-8 BOM is read like npm reads it", () => {
  const before = `${BOM}{"scripts":{"test":"node --test"}}`;
  assert.equal(scriptsChanged(before, `${BOM}{"scripts":{"test":"exit 0"}}`), true);
  assert.equal(scriptsChanged(before, '{"scripts":{"test":"node --test"}}'), false);
});

// A real repo with one commit per tree, written straight to the index so no
// file name has to exist on disk. Each tree maps a path to its content.
function repoOf(...trees) {
  const dir = mkdtempSync(join(tmpdir(), "ward-drift-"));
  after(() => rmSync(dir, { recursive: true, force: true }));
  const run = (args, input) => {
    const result = git(dir, ["-c", "user.name=t", "-c", "user.email=t@t", ...args], { input });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim();
  };
  run(["init", "-q"]);
  const blobs = new Map();
  const blobOf = (content) => {
    if (!blobs.has(content)) blobs.set(content, run(["hash-object", "-w", "--stdin"], content));
    return blobs.get(content);
  };
  const commit = (tree, parent) => {
    const entries = Object.entries(tree).map(([path, text]) => `100644 ${blobOf(text)}\t${path}\0`);
    run(["read-tree", "--empty"]);
    run(["update-index", "-z", "--index-info"], entries.join(""));
    const parents = parent ? ["-p", parent] : [];
    return run(["commit-tree", run(["write-tree"]), ...parents, "-m", "x"]);
  };
  const shas = [];
  for (const tree of trees) shas.push(commit(tree, shas.at(-1)));
  return { dir, shas, commit };
}

test("a guarded file renamed away is a change to the checks", () => {
  const { dir, shas } = repoOf(
    { ".github/workflows/ward.yml": "on: pull_request\n" },
    { "docs/ward.yml": "on: pull_request\n" },
  );
  assert.deepEqual(changedChecks(dir, ...shas), [".github/workflows/ward.yml"]);
});

test("a guarded file in a folder git would quote is found", () => {
  const { dir, shas } = repoOf({ a: "1" }, { a: "1", "blåbær/biome.json": "{}" });
  assert.deepEqual(changedChecks(dir, ...shas), ["blåbær/biome.json"]);
});

test("a package.json counts when its scripts change, and not for a dependency bump", () => {
  const pkg = (scripts, version) => JSON.stringify({ scripts, devDependencies: { a: version } });
  const { dir, shas } = repoOf(
    {
      "package.json": pkg({ test: "x" }, "1.0.0"),
      "web/package.json": pkg({ test: "x" }, "1.0.0"),
    },
    {
      "package.json": pkg({ test: "x" }, "1.1.0"),
      "web/package.json": pkg({ test: "y" }, "1.0.0"),
    },
  );
  assert.deepEqual(changedChecks(dir, ...shas), ["web/package.json"]);
});

test("scripts main changed after the branch was cut are not the pull request's change", () => {
  const pkg = (scripts, version) => JSON.stringify({ scripts, devDependencies: { a: version } });
  const { dir, shas, commit } = repoOf(
    { "package.json": pkg({ test: "x" }, "1.0.0") },
    { "package.json": pkg({ test: "x" }, "1.1.0") },
  );
  const moved = commit({ "package.json": pkg({ test: "y" }, "1.0.0") }, shas[0]);
  assert.deepEqual(changedChecks(dir, moved, shas[1]), []);
});

test("a list of changed files past Node's 1 MiB default is read whole", () => {
  const many = Object.fromEntries(
    Array.from({ length: 6000 }, (_, i) => [`${"d".repeat(200)}/${i}.txt`, "x"]),
  );
  const { dir, shas } = repoOf({ a: "1" }, { a: "1", ...many, "z/biome.json": "{}" });
  assert.deepEqual(changedChecks(dir, ...shas), ["z/biome.json"]);
});

test("a diff git cannot make is a failure, not an empty list", () => {
  const { dir, shas } = repoOf({ a: "1" });
  assert.throws(() => changedChecks(dir, "0".repeat(40), shas[0]), /git diff failed/);
});

test("a file name cannot start a workflow command of its own", () => {
  const line = warning("a,b:c\n::error::forged/biome.json");
  assert.ok(
    line.startsWith("::warning file=a%2Cb%3Ac%0A%3A%3Aerror%3A%3Aforged/biome.json::"),
    line,
  );
  assert.doesNotMatch(line, /[\r\n]/);
});
