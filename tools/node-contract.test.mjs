import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { git } from "./git.mjs";
import { lintCheck, partsProblem, planSteps, rewritten, trackedChanges } from "./node-contract.mjs";

// The ceiling keeps git from finding a repo above the temp folder. Each test
// file runs in a process of its own, so this reaches no other file.
process.env.GIT_CEILING_DIRECTORIES = tmpdir();

// A temp repo with the given files committed.
function repo(files) {
  const dir = mkdtempSync(join(tmpdir(), "ward-contract-"));
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  run(dir, "init", "--quiet");
  run(dir, "add", ".");
  commit(dir);
  return dir;
}

const run = (dir, ...args) => assert.equal(git(dir, args).status, 0, args.join(" "));
const commit = (dir) =>
  run(dir, "-c", "user.name=T", "-c", "user.email=t@example.com", "commit", "-qam", "T");

test("trackedChanges lists changed and deleted tracked files from the top, never untracked ones", (t) => {
  const dir = repo({ "a.js": "a\n", "web/b.js": "b\n", "web/c.js": "c\n" });
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  assert.deepEqual([...trackedChanges(join(dir, "web")).files.keys()], []);
  writeFileSync(join(dir, "web/b.js"), "B\n");
  unlinkSync(join(dir, "web/c.js"));
  writeFileSync(join(dir, "web/.eslintcache"), "{}");
  const { files } = trackedChanges(join(dir, "web"));
  assert.deepEqual([...files.keys()].sort(), ["web/b.js", "web/c.js"]);
  assert.match(files.get("web/b.js"), /^[0-9a-f]{64}$/);
  assert.equal(files.get("web/c.js"), null);
});

test("a submodule counts for an edited tracked file, never for an untracked cache in it", (t) => {
  const inner = repo({ "s.txt": "s\n" });
  const dir = repo({ "a.js": "a\n" });
  t.after(() => {
    rmSync(inner, { recursive: true, force: true });
    rmSync(dir, { recursive: true, force: true });
  });
  run(dir, "-c", "protocol.file.allow=always", "submodule", "add", "--quiet", inner, "sub");
  commit(dir);
  const around = (lint) => {
    const before = trackedChanges(dir);
    lint();
    return lintCheck(before, trackedChanges(dir));
  };
  assert.deepEqual(
    around(() => writeFileSync(join(dir, "sub/.eslintcache"), "{}")),
    {},
  );
  const edited = around(() => writeFileSync(join(dir, "sub/s.txt"), "S\n"));
  assert.match(edited.error, /changed tracked files: sub\./);
});

test("trackedChanges keeps paths from the top when the repo sets diff.relative", (t) => {
  const dir = repo({ "a.js": "a\n", "web/b.js": "b\n" });
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  run(dir, "config", "diff.relative", "true");
  writeFileSync(join(dir, "a.js"), "A\n");
  writeFileSync(join(dir, "web/b.js"), "B\n");
  const { files } = trackedChanges(join(dir, "web"));
  assert.deepEqual([...files.keys()].sort(), ["a.js", "web/b.js"]);
  assert.ok([...files.values()].every((hash) => hash !== null));
});

test("trackedChanges outside a work tree gives git's reason instead", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "ward-contract-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const { files, reason } = trackedChanges(dir);
  assert.equal(files, undefined);
  assert.match(reason, /not a git repository/);
});

test("lintCheck fails a fix that lint leaves, stages or commits, and passes a clean lint", (t) => {
  const dir = repo({ "a.js": "a\n" });
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const around = (lint) => {
    const before = trackedChanges(dir);
    lint();
    return lintCheck(before, trackedChanges(dir));
  };
  assert.deepEqual(
    around(() => writeFileSync(join(dir, ".eslintcache"), "{}")),
    {},
  );
  const left = around(() => writeFileSync(join(dir, "a.js"), "A\n"));
  assert.match(left.error, /^npm run lint changed tracked files: a\.js\. A lint that fixes/);
  const staged = around(() => {
    writeFileSync(join(dir, "a.js"), "AA\n");
    run(dir, "add", "a.js");
  });
  assert.match(staged.error, /changed tracked files: a\.js\./);
  const committed = around(() => commit(dir));
  assert.match(committed.error, /^npm run lint made a commit \([0-9a-f]{12}\)\./);
});

test("lintCheck turns git's reason into a notice, never an error", () => {
  const result = lintCheck({ reason: "fatal: not a git repository" }, { reason: "x" });
  assert.deepEqual(Object.keys(result), ["notice"]);
  assert.match(result.notice, /^git cannot read a work tree here \(fatal: not a git repository\)/);
});

test("rewritten counts a file changed before lint only when lint changes it again", () => {
  const before = new Map([
    ["kept.js", "1"],
    ["again.js", "1"],
    ["restored.js", "1"],
  ]);
  const after = new Map([
    ["kept.js", "1"],
    ["again.js", "2"],
    ["new.js", "1"],
    ["gone.js", null],
  ]);
  assert.deepEqual(rewritten(before, after), ["again.js", "gone.js", "new.js", "restored.js"]);
});

const base = {
  scripts: { lint: "x", test: "x" },
  files: ["package.json"],
  a11y: "off",
  hasPlaywright: false,
};
const names = (plan) => plan.steps.map((s) => s.name);

test("plain JS runs lint and test", () => {
  const plan = planSteps(base);
  assert.deepEqual(names(plan), ["lint", "test"]);
  assert.deepEqual(plan.missing, []);
});

test("a missing test script is reported", () => {
  const plan = planSteps({ ...base, scripts: { lint: "x" } });
  assert.deepEqual(plan.missing, ["test"]);
});

test("tsconfig.json requires typecheck", () => {
  const plan = planSteps({ ...base, files: ["package.json", "tsconfig.json"] });
  assert.deepEqual(plan.missing, ["typecheck"]);
});

test("an Astro config requires typecheck", () => {
  const plan = planSteps({ ...base, files: ["astro.config.mjs"] });
  assert.deepEqual(plan.missing, ["typecheck"]);
});

test("a wrangler config requires deploy:check", () => {
  const plan = planSteps({ ...base, files: ["wrangler.jsonc"] });
  assert.deepEqual(plan.missing, ["deploy:check"]);
});

test("steps run in contract order, with one browser install", () => {
  const scripts = {
    "test:a11y": "x",
    "test:e2e": "x",
    "deploy:check": "x",
    build: "x",
    test: "x",
    typecheck: "x",
    lint: "x",
  };
  const plan = planSteps({ ...base, scripts, a11y: "strict", hasPlaywright: true });
  assert.deepEqual(names(plan), [
    "lint",
    "typecheck",
    "test",
    "build",
    "deploy:check",
    "playwright browsers",
    "test:e2e",
    "test:a11y",
  ]);
});

test("test:e2e runs whenever it exists and never goes soft", () => {
  for (const a11y of ["off", "warn"]) {
    const plan = planSteps({ ...base, scripts: { ...base.scripts, "test:e2e": "x" }, a11y });
    const e2e = plan.steps.find((s) => s.name === "test:e2e");
    assert.equal(e2e?.soft, false, a11y);
  }
});

test("a11y off skips test:a11y even when it exists", () => {
  const plan = planSteps({ ...base, scripts: { ...base.scripts, "test:a11y": "x" } });
  assert.deepEqual(names(plan), ["lint", "test"]);
});

test("a11y warn makes test:a11y soft", () => {
  const plan = planSteps({ ...base, scripts: { ...base.scripts, "test:a11y": "x" }, a11y: "warn" });
  const a11y = plan.steps.find((s) => s.name === "test:a11y");
  assert.equal(a11y.soft, true);
});

test("a11y strict without test:a11y is reported", () => {
  assert.deepEqual(planSteps({ ...base, a11y: "strict" }).missing, ["test:a11y"]);
});

test("an unknown a11y mode throws", () => {
  assert.throws(() => planSteps({ ...base, a11y: "loud" }), /off, warn or strict/);
});

const web = {
  ...base,
  scripts: { lint: "x", test: "x", build: "x", "test:e2e": "x", "test:a11y": "x" },
  a11y: "strict",
  hasPlaywright: true,
};

test("a split run leaves test:a11y to the parts and keeps every other step", () => {
  const rest = planSteps({ ...web, run: "rest" });
  assert.deepEqual(names(rest), ["lint", "test", "build", "playwright browsers", "test:e2e"]);
  // The missing script is still named once, in the job that reads the contract.
  const { "test:a11y": _, ...without } = web.scripts;
  assert.deepEqual(planSteps({ ...web, scripts: without, run: "rest" }).missing, ["test:a11y"]);
});

test("a part builds, installs the browser and runs test:a11y, nothing else", () => {
  const part = planSteps({ ...web, run: "part" });
  assert.deepEqual(names(part), ["build", "playwright browsers", "test:a11y"]);
  assert.deepEqual(planSteps({ ...web, scripts: {}, run: "part" }).missing, ["test:a11y"]);
});

test("the merge runs the package's own command, installed and never fetched", () => {
  const { steps, missing } = planSteps({ ...web, run: "merge" });
  assert.deepEqual(missing, []);
  assert.deepEqual(steps, [
    { name: "a11y merge", cmd: "npm exec --no -- ward-a11y-merge", soft: false },
  ]);
});

test("warn softens a part and the merge, and nothing else", () => {
  for (const run of ["part", "merge"]) {
    const soft = planSteps({ ...web, a11y: "warn", run }).steps.filter((step) => step.soft);
    assert.equal(soft.length, 1, run);
  }
});

test("an unknown run is refused", () => {
  assert.throws(() => planSteps({ ...web, run: "half" }), /A11Y_RUN must be/);
});

test("a11y-parts is a whole number from 1 to 8", () => {
  for (const text of [undefined, "", "1", "8"]) assert.equal(partsProblem(text), null);
  for (const text of ["0", "9", "2.5", "-1", "x"]) {
    assert.match(partsProblem(text), /a11y-parts must be a whole number from 1 to 8/, text);
  }
});

test("a script that splits the run by itself is red, since no merge follows", () => {
  const dir = mkdtempSync(join(tmpdir(), "ward-halved-"));
  try {
    writeFileSync(
      join(dir, "leave.cjs"),
      `const fs = require("node:fs");
fs.mkdirSync("a11y-results/.run", { recursive: true });
fs.writeFileSync("a11y-results/.run/1.part", "{}");`,
    );
    const scripts = { lint: "node -v", test: "node -v", "test:a11y": "node leave.cjs" };
    writeFileSync(join(dir, "package.json"), JSON.stringify({ scripts }));
    const contract = (run) =>
      spawnSync(process.execPath, ["tools/node-contract.mjs", dir], {
        encoding: "utf8",
        env: { ...process.env, A11Y: "strict", A11Y_RUN: run, A11Y_PARTS: "" },
      });
    const whole = contract("all");
    assert.equal(whole.status, 1, whole.stdout);
    assert.match(whole.stdout, /no merge follows/);
    assert.equal(contract("part").status, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
