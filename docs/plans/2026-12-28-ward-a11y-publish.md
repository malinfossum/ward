# Ward a11y, Plan 5a: Sharding, Docs and the First Publish

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `@malinfossum/ward-a11y` is on npm with honest docs, a staged publish workflow, and a run that can be split across machines without losing a whole-run check.

**Architecture:** A part of a run gets its place from the environment variable `WARD_A11Y_SHARD` (`2/4`). `defineA11yConfig()` hands it to Playwright's own `shard` option, the teardown leaves a part file instead of judging, and a small command, `ward-a11y-merge`, runs the same whole-run checks over the records of every part. Ward's `ci.yml` gets one input, `a11y-parts`, a matrix job and a merge job that `gate` needs. Publishing is a three-job workflow: one tests, one packs without ever running the test tools, and only the last, which has no checkout, can ask for an npm identity.

**Tech Stack:** TypeScript 6, Node 24+ (CI on 26), Playwright 1.65.2, `node:test`, GitHub Actions, npm 11.15.0+ staged publishing.

**Spec:** `docs/specs/2026-12-01-a11y-package-design.md` (Reporting, Changes to Ward's core, Release, Testing the package, Docs, Not proven yet). Sharding is not in the spec: I decided it on 14.12.2026 (Varde's full run is sharded, never sampled) and 28.12.2026 (it lives in Ward's `ci.yml`). Task 5 adds it to the spec.

**State:** Every task is written. The code in Tasks 1 to 10 ran green as trial files on 28.12.2026; the workflows in Tasks 5 and 6 have only met their tests, not GitHub. Self-reviewed by reading and stress-tested on 28.12.2026. Ready for my review, then the build.

**Plan 5b, not here:** the `web-react-ts` scaffold and Varde in `strict`, Varde's `build` as the prerendered build, the Playwright bump to Varde's version, `1.0.0`.

## Global Constraints

- Commits: author `malinfossum.dev@proton.me`, no `Co-Authored-By`, no AI attribution, American English, no em dashes.
- `packages/a11y` keeps its five dependencies at the exact pins in `package.json`. No task adds one.
- The tarball holds `dist/`, `README.md`, `LICENSE` and `package.json`, nothing else.
- Every action is pinned to a full SHA with a version comment. New here: `actions/download-artifact@9000827ccba6bdab643e8b6fd33ac0654aef8333 # v8.0.2`.
- Every workflow job has `timeout-minutes: 10` or `30`, and every workflow with steps sets the four telemetry opt-outs (`tools/workflows.test.mjs` holds both).
- `ward / gate` stays the one required check in every repo.
- With `a11y-parts` left out, nothing changes for a repo that calls Ward today, except two skipped jobs in the list.
- Run package commands from `packages/a11y`, root commands from the repo root.

## Review Focus

1. **A part that never reports** (canceled runner, refused setup, failed upload): the merge must be red and name the part, never green on the parts it has. Pinned in Tasks 1 and 3.
2. **"Re-run failed jobs" on one part:** the records artifact must be replaced, not refused as a duplicate name. Pinned in Task 5 (`overwrite: true`).
3. **Two callers in one workflow run whose folder names share a start** (`web` and `web-2`): one must not download the other's records. Pinned in Task 5 (the `.` separator).
4. **`--grep` left in a repo's `test:a11y` script while the run is split:** still an error in CI. Pinned in Task 1. The same for `WARD_A11Y_SHARD` set in the script with no `a11y-parts`, where no merge would follow. Pinned in Task 4.
5. **`a11y: warn` with parts:** the merge is soft as well, so a repo in `warn` is not turned red by it. Pinned in Task 4.

## File Structure

| File | Responsibility |
|---|---|
| `packages/a11y/src/shards.ts` (new) | Reads `WARD_A11Y_SHARD`, joins the parts of a run |
| `packages/a11y/src/finish.ts` (new) | The whole-run checks with their printing, shared by teardown and merge |
| `packages/a11y/src/merge.ts` (new) | The `ward-a11y-merge` command |
| `packages/a11y/src/records.ts` | Also writes and reads part files, since it owns the folder |
| `tools/node-contract.mjs` | `A11Y_RUN`: all, rest, part or merge |
| `.github/workflows/ci.yml` | `a11y-parts`, jobs `a11y-part` and `a11y-merge` |
| `.github/workflows/publish-a11y.yml` (new) | Contract job, pack job, then stage job |
| `templates/dependabot.yml`, `.github/dependabot.yml` | The `a11y` group, Ward's own block |
| `packages/a11y/docs/rules.md` (new) | One help text per rule |
| `packages/a11y/docs/coverage.json`, `packages/a11y/scripts/docs.ts` (new) | The data and the script behind `docs/coverage.md` |
| `packages/a11y/docs/manual-checklist.md` (new), `packages/a11y/README.md` | What a person checks, and the npm page |

---

### Task 1: The parts of a run

**Files:**
- Create: `packages/a11y/src/shards.ts`
- Modify: `packages/a11y/src/records.ts` (after `clearRecords`)
- Test: `packages/a11y/test/shards.test.ts`

**Interfaces:**
- Consumes: `ExpectedRoute` from `src/options.ts`, `oneLine` from `src/rules.ts`.
- Produces: `SHARD_ENV: "WARD_A11Y_SHARD"`, `interface Shard { current: number; total: number }`, `interface RunPart extends Shard { expected: ExpectedRoute[]; filters: string[] }`, `shardFrom(env?: NodeJS.ProcessEnv): Shard | null`, `joinParts(parts: RunPart[]): { problems: string[]; expected: ExpectedRoute[]; filters: string[] }`, and in `records.ts` `writePart(configDir: string, part: RunPart): void`, `readParts(configDir: string): RunPart[]`.

- [ ] **Step 1: Write the failing test**

```ts
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { clearRecords, readParts, readRecords, writePart } from "../src/records.ts";
import { joinParts, type RunPart, shardFrom } from "../src/shards.ts";

const expected = [{ project: "dark-nb", lang: "nb", where: "/" }];
const part = (current: number, over: Partial<RunPart> = {}): RunPart => ({
  current,
  total: 2,
  expected,
  filters: [],
  ...over,
});

test("no variable, or an empty one, means the run is whole", () => {
  assert.equal(shardFrom({}), null);
  assert.equal(shardFrom({ WARD_A11Y_SHARD: " " }), null);
});

test("a part and a count are read, and anything else is refused by name", () => {
  assert.deepEqual(shardFrom({ WARD_A11Y_SHARD: "2/4" }), { current: 2, total: 4 });
  for (const text of ["2", "0/2", "3/2", "a/b", "1/2/3", "-1/2", "1/2\n::error::x"]) {
    assert.throws(() => shardFrom({ WARD_A11Y_SHARD: text }), /WARD_A11Y_SHARD must be/, text);
  }
});

test("every part there gives the routes back, with nothing to complain about", () => {
  assert.deepEqual(joinParts([part(2), part(1)]), { problems: [], expected, filters: [] });
});

test("no part at all is a problem, never an empty run that passes", () => {
  assert.match(joinParts([]).problems[0] ?? "", /No part of the run left its records/);
});

test("a part that is missing is named", () => {
  const { problems } = joinParts([part(1, { total: 3 })]);
  assert.equal(problems.length, 1);
  assert.match(problems[0] ?? "", /Part 2, 3 of 3 left no records/);
});

test("parts of two different runs do not merge", () => {
  assert.match(joinParts([part(1), part(2, { total: 3 })]).problems[0] ?? "", /different counts/);
  const other = [{ project: "dark-nb", lang: "nb", where: "/new" }];
  assert.match(
    joinParts([part(1), part(2, { expected: other })]).problems[0] ?? "",
    /different routes/,
  );
});

test("a filter in any part follows the run into the merge", () => {
  const joined = joinParts([part(1, { filters: ["--grep"] }), part(2, { filters: ["--grep"] })]);
  assert.deepEqual(joined.filters, ["--grep"]);
});

test("a part file sits beside the records, is no record, and goes with them", () => {
  const dir = mkdtempSync(join(tmpdir(), "ward-parts-"));
  try {
    assert.deepEqual(readParts(dir), []);
    writePart(dir, part(1));
    writePart(dir, part(2));
    assert.deepEqual(
      readParts(dir)
        .map((item) => item.current)
        .sort(),
      [1, 2],
    );
    assert.deepEqual(readRecords(dir), []);
    clearRecords(dir);
    assert.deepEqual(readParts(dir), []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `node --test test/shards.test.ts`
Expected: FAIL, `src/shards.ts` not found.

- [ ] **Step 3: Write `src/shards.ts`**

```ts
import type { ExpectedRoute } from "./options.ts";
import { oneLine } from "./rules.ts";

// A large site's run is split across machines. Each part runs its share of
// the tests and leaves its records; the checks that need the whole run wait
// for ward-a11y-merge, which reads every part.
export const SHARD_ENV = "WARD_A11Y_SHARD";

export interface Shard {
  current: number;
  total: number;
}

// What a part leaves for the merge besides its records.
export interface RunPart extends Shard {
  // Every route in every project, from the config, not only this part's.
  expected: ExpectedRoute[];
  filters: string[];
}

export function shardFrom(env: NodeJS.ProcessEnv = process.env): Shard | null {
  const text = (env[SHARD_ENV] ?? "").trim();
  if (text === "") return null;
  const found = /^([1-9]\d?)\/([1-9]\d?)$/.exec(text);
  const current = Number(found?.[1]);
  const total = Number(found?.[2]);
  if (!found || current > total) {
    throw new Error(
      `ward-a11y: ${SHARD_ENV} must be a part and a count such as 2/4, and it is "${oneLine(text)}".`,
    );
  }
  return { current, total };
}

export function joinParts(parts: RunPart[]): {
  problems: string[];
  expected: ExpectedRoute[];
  filters: string[];
} {
  const [first] = parts;
  if (!first) {
    return {
      problems: [
        `No part of the run left its records in a11y-results/.run/. Each part runs with ${SHARD_ENV} set, through defineA11yConfig().`,
      ],
      expected: [],
      filters: [],
    };
  }
  const problems: string[] = [];
  if (parts.some((part) => part.total !== first.total)) {
    problems.push("The parts come from runs that were split into different counts.");
  } else {
    const there = new Set(parts.map((part) => part.current));
    const missing = Array.from({ length: first.total }, (_, index) => index + 1).filter(
      (number) => !there.has(number),
    );
    if (missing.length > 0) {
      problems.push(
        `Part ${missing.join(", ")} of ${first.total} left no records. The log of its own job says why.`,
      );
    }
  }
  const routes = JSON.stringify(first.expected);
  if (parts.some((part) => JSON.stringify(part.expected) !== routes)) {
    problems.push("The parts list different routes, so they did not run with the same config.");
  }
  return {
    problems,
    expected: first.expected,
    filters: [...new Set(parts.flatMap((part) => part.filters))],
  };
}
```

- [ ] **Step 4: Add the part files to `src/records.ts`**

Add `import type { RunPart } from "./shards.ts";` and, after `clearRecords`:

```ts
// Not .json, so readRecords never takes a part file for a record.
const PART = ".part";

export function writePart(configDir: string, part: RunPart): void {
  mkdirSync(recordsDir(configDir), { recursive: true });
  writeFileSync(join(recordsDir(configDir), `${part.current}${PART}`), JSON.stringify(part));
}

export function readParts(configDir: string): RunPart[] {
  const dir = recordsDir(configDir);
  return (ifExists(() => readdirSync(dir)) ?? [])
    .filter((name) => name.endsWith(PART))
    .map((name) => JSON.parse(readFileSync(join(dir, name), "utf8")) as RunPart);
}
```

- [ ] **Step 5: Run the tests, lint and types**

Run: `node --test test/shards.test.ts test/records.test.ts && npx biome check --write src test && npm run typecheck`
Expected: all pass.

- [ ] **Step 6: Commit**

```bash
git add src/shards.ts src/records.ts test/shards.test.ts
git commit -m "Let a run know which part of a split it is"
```

### Task 2: A part leaves its records, the merge judges them

**Files:**
- Create: `packages/a11y/src/finish.ts`, `packages/a11y/src/merge.ts`
- Modify: `packages/a11y/src/globalTeardown.ts`, `packages/a11y/src/config.ts`, `packages/a11y/package.json`
- Test: `packages/a11y/test/config.test.ts`, `packages/a11y/test/merge.test.ts`, `packages/a11y/test/pack.test.ts`

**Interfaces:**
- Consumes: Task 1's `shardFrom`, `joinParts`, `readParts`, `writePart`.
- Produces: `finishRun(configDir: string, expected: ExpectedRoute[], filters: string[]): string | null` (the failure text, or null), the command `ward-a11y-merge` (run in the npm project's folder, exit 0 or 1).

- [ ] **Step 1: Write the failing tests**

`test/merge.test.ts`:

```ts
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { type RunRecord, writePart, writeRecord } from "../src/records.ts";
import { RULES } from "../src/rules.ts";
import { packageRoot } from "./helpers.ts";

const expected = ["/", "/about"].map((where) => ({ project: "dark-nb", lang: "nb", where }));

const record = (where: string, title: string): RunRecord => ({
  project: "dark-nb",
  where,
  lang: "nb",
  title,
  failing: [],
  known: [],
  warnings: [],
  doubled: [],
  matched: [],
  ran: Object.keys(RULES),
  finished: true,
  guarded: true,
  threw: false,
  repeat: 0,
});

function merge(fill: (dir: string) => void) {
  const dir = mkdtempSync(join(tmpdir(), "ward-merge-"));
  try {
    fill(dir);
    const env = { ...process.env, CI: "1", GITHUB_ACTIONS: "" };
    const result = spawnSync(process.execPath, [join(packageRoot, "src", "merge.ts")], {
      cwd: dir,
      encoding: "utf8",
      env,
    });
    return { status: result.status, output: `${result.stdout}\n${result.stderr}` };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const part = (dir: string, current: number, filters: string[] = []): void =>
  writePart(dir, { current, total: 2, expected, filters });

test("two parts that cover every route merge into a green run", () => {
  const { status, output } = merge((dir) => {
    writeRecord(dir, record("/", "Forside"));
    writeRecord(dir, record("/about", "Om"));
    part(dir, 1);
    part(dir, 2);
  });
  assert.equal(status, 0, output);
  assert.match(output, /2 parts merged/);
});

test("two routes with one title are found across parts", () => {
  const { status, output } = merge((dir) => {
    writeRecord(dir, record("/", "Same"));
    writeRecord(dir, record("/about", "Same"));
    part(dir, 1);
    part(dir, 2);
  });
  assert.equal(status, 1);
  assert.match(output, /structure\/title-duplicate/);
});

test("a stale baseline entry is found once every part is in", () => {
  const { status, output } = merge((dir) => {
    writeRecord(dir, record("/", "Forside"));
    writeRecord(dir, record("/about", "Om"));
    part(dir, 1);
    part(dir, 2);
    const entry = {
      where: "/about",
      rule: "structure/one-h1",
      target: "html",
      reason: "r",
      issue: "https://github.com/malinfossum/example/issues/1",
      expires: new Date(Date.now() + 86_400_000 * 30).toISOString().slice(0, 10),
    };
    writeFileSync(join(dir, "a11y-baseline.json"), JSON.stringify({ entries: [entry] }));
  });
  assert.equal(status, 1);
  assert.match(output, /matches no finding/);
});

test("a lost part, a filtered part and an empty folder are red", () => {
  const lost = merge((dir) => {
    writeRecord(dir, record("/", "Forside"));
    writeRecord(dir, record("/about", "Om"));
    part(dir, 1);
  });
  assert.equal(lost.status, 1);
  assert.match(lost.output, /Part 2 of 2 left no records/);

  const filtered = merge((dir) => {
    writeRecord(dir, record("/", "Forside"));
    writeRecord(dir, record("/about", "Om"));
    part(dir, 1, ["--grep"]);
    part(dir, 2, ["--grep"]);
  });
  assert.equal(filtered.status, 1);
  assert.match(filtered.output, /was filtered \(--grep\)/);

  assert.equal(merge(() => undefined).status, 1);
});
```

Add to the end of `test/config.test.ts` (`options` is the file's own):

```ts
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
```

Add to `test/pack.test.ts`, in the first test after the `needed` loop:

```ts
  assert.ok(paths.includes("dist/merge.js"), "the tarball has no ward-a11y-merge command");
  assert.deepEqual(pkg.bin, { "ward-a11y-merge": "dist/merge.js" });
```

- [ ] **Step 2: Run them to see them fail**

Run: `node --test test/merge.test.ts test/config.test.ts`
Expected: FAIL, no `src/merge.ts` and no `shard`.

- [ ] **Step 3: Write `src/finish.ts`**

```ts
import { checkBaseline, utcDay } from "./baseline.ts";
import { type ExpectedRoute, isCI } from "./options.ts";
import { readBaselineText, readRecords } from "./records.ts";
import { annotate } from "./report.ts";
import { wholeRun } from "./wholeRun.ts";

// Each line gets its own annotation on GitHub, since the reporter only knows
// what the tests attached.
export function failureText(heading: string, lines: string[]): string {
  if (process.env.GITHUB_ACTIONS) {
    for (const line of lines) console.log(annotate("error", line));
  }
  return `${heading}:\n${lines.map((line) => `  - ${line}`).join("\n")}`;
}

// The checks that need every record, for a run in one piece (the teardown)
// and for one in parts (the merge). Null when nothing is wrong.
export function finishRun(
  configDir: string,
  expected: ExpectedRoute[],
  filters: string[],
): string | null {
  const { entries } = checkBaseline(readBaselineText(configDir), utcDay(new Date()));
  const records = readRecords(configDir);
  const { errors, notes } = wholeRun({ expected, records, entries, ci: isCI(), filters });
  for (const note of notes) console.log(note);
  return errors.length > 0 ? failureText("ward-a11y whole-run checks failed", errors) : null;
}
```

- [ ] **Step 4: Use it in `src/globalTeardown.ts`** (the whole file)

```ts
import { dirname } from "node:path";
import type { FullConfig } from "@playwright/test";
import { filtersIn } from "./filter.ts";
import { finishRun } from "./finish.ts";
import { expectedRoutes, getRunOptions } from "./options.ts";
import { wasRefused, writePart } from "./records.ts";
import { shardFrom } from "./shards.ts";

// Runs once after the last test. An error thrown here fails a run whose
// tests all passed (test/mechanics.test.ts holds Playwright to that).
export default async function globalTeardown(config: FullConfig): Promise<void> {
  const configDir = dirname(config.configFile ?? "");
  // Playwright runs this after a refused setup too. The setup has said why,
  // and a part that was refused leaves no part file, so the merge names it.
  if (wasRefused(configDir)) return;
  const expected = expectedRoutes(getRunOptions());
  const filters = filtersIn(config.argv);
  const shard = shardFrom();
  if (shard) {
    writePart(configDir, { ...shard, expected, filters });
    console.log(
      `ward-a11y: part ${shard.current} of ${shard.total}. The whole-run checks wait for ward-a11y-merge, which reads every part.`,
    );
    return;
  }
  const failure = finishRun(configDir, expected, filters);
  if (failure !== null) throw new Error(failure);
}
```

- [ ] **Step 5: Write `src/merge.ts`**

```ts
#!/usr/bin/env node
import { failureText, finishRun } from "./finish.ts";
import { readParts } from "./records.ts";
import { plural } from "./rules.ts";
import { joinParts } from "./shards.ts";

// ward-a11y-merge: runs in the folder that holds playwright.a11y.config.ts,
// once the records of every part are in a11y-results/.run/.
const configDir = process.cwd();
const parts = readParts(configDir);
const { problems, expected, filters } = joinParts(parts);
const failure =
  problems.length > 0
    ? failureText("ward-a11y cannot merge the run", problems)
    : finishRun(configDir, expected, filters);
if (failure === null) {
  console.log(`ward-a11y: ${plural(parts.length, "part")} merged.`);
} else {
  console.error(failure);
  process.exitCode = 1;
}
```

- [ ] **Step 6: Wire the config and the command**

In `src/config.ts` import `shardFrom` from `./shards.ts`, add `const shard = shardFrom();` after `setRunOptions(options);`, and in the returned object after `fullyParallel: true,`:

```ts
    // Not --shard on the command line, which the whole-run checks refuse as a filter.
    ...(shard ? { shard } : {}),
```

In `package.json` after `"exports"`: `"bin": { "ward-a11y-merge": "dist/merge.js" },`. The lockfile repeats `bin`, so run `npm install --package-lock-only --ignore-scripts` and check that nothing else in it changed.

- [ ] **Step 7: Run everything quick**

Run: `npx biome check --write src test package.json && npm run typecheck && npm test`
Expected: all pass, the pack test included.

- [ ] **Step 8: Commit**

```bash
git add src test package.json package-lock.json
git commit -m "Merge the parts of a split run and judge them as one"
```

### Task 3: The real path, from the tarball

**Files:**
- Modify: `packages/a11y/scripts/consumer.mjs`, `packages/a11y/fixtures/variants.mjs`, `packages/a11y/test/meta.test.ts`

**Interfaces:**
- Consumes: the `ward-a11y-merge` command, `WARD_A11Y_SHARD`.
- Produces: variant fields `parts: number` and `lostPart?: number`.

- [ ] **Step 1: Add the variants** at the end of `VARIANTS`, using the file's own `baseline()`, `config()` and `BASE`. They run in one theme: `ward-a11y / node` took 19.5 of its 30 minutes on 28.12.2026, and each of these is a full run.

```js
  // The run split in two, the way ci.yml's a11y-parts does it. exit is the merge's.
  {
    name: "parts-clean",
    parts: 2,
    files: { "playwright.a11y.config.ts": config({ ...BASE, themes: ["dark"] }) },
    env: { CI: "1" },
    exit: 0,
    output: [/part 1 of 2/, /part 2 of 2/, /2 parts merged/],
    absent: [/whole-run checks failed/, /This run is incomplete/],
  },
  {
    name: "parts-stale-entry",
    parts: 2,
    files: {
      "playwright.a11y.config.ts": config({ ...BASE, themes: ["dark"] }),
      "a11y-baseline.json": baseline(),
    },
    env: { CI: "1" },
    exit: 1,
    output: [/whole-run checks failed/, /matches no finding/],
  },
  {
    name: "parts-lost",
    parts: 2,
    files: { "playwright.a11y.config.ts": config({ ...BASE, themes: ["dark"] }) },
    lostPart: 2,
    env: { CI: "1" },
    exit: 1,
    output: [/Part 2 of 2 left no records/],
  },
```

- [ ] **Step 2: Teach the runner parts** in `scripts/consumer.mjs`

Add `"node_modules/.bin/ward-a11y-merge"` to the checks in `install()`, as its own line after the loop, since it is not under the package's folder:

```js
  if (!existsSync(join(base, "node_modules", ".bin", "ward-a11y-merge"))) {
    throw new Error("The tarball gives no ward-a11y-merge command");
  }
```

Add `"WARD_A11Y_SHARD"` to the names deleted from `env` in `runVariant`, and before `runVariant`:

```js
// The run in parts, the way ci.yml does it: each part starts from an empty
// records folder on its own machine, then the merge reads all of them.
async function runParts(variant, args, base, env) {
  const records = join(base, "a11y-results", ".run");
  const kept = join(base, "kept-records");
  let stdout = "";
  for (let part = 1; part <= variant.parts; part++) {
    if (!(await waitForPort(PORT_WAIT_MS))) throw new Error(`port ${PREVIEW_PORT} is still taken`);
    const shard = `${part}/${variant.parts}`;
    const result = run(args, { cwd: base, env: { ...env, WARD_A11Y_SHARD: shard } });
    stdout += `${result.stdout}\n${result.stderr}\n`;
    // A part whose tests failed ends the variant: none of these seeds a finding.
    if (result.status !== 0) return { ...result, stdout, stderr: `part ${shard} failed` };
    if (part !== variant.lostPart) cpSync(records, kept, { recursive: true });
  }
  rmSync(records, { recursive: true, force: true });
  cpSync(kept, records, { recursive: true });
  const command = join(base, "node_modules", "@malinfossum", "ward-a11y", "dist", "merge.js");
  const merged = run([command], { cwd: base, env });
  return { ...merged, stdout: stdout + merged.stdout };
}
```

Make `runVariant` `async`, `await` it in `main`, and replace the line that starts Playwright:

```js
  const args = [cli, "test", "-c", config, ...(variant.args ?? [])];
  const result = variant.parts
    ? await runParts(variant, args, base, env)
    : run(args, { cwd: base, env });
```

- [ ] **Step 3: Name the guards** in `GUARDS` in `test/meta.test.ts`

```ts
  "a part of a split run that left no records": ["fixtures/variants.mjs", 'name: "parts-lost"'],
  "a stale entry in a split run": ["fixtures/variants.mjs", 'name: "parts-stale-entry"'],
```

- [ ] **Step 4: Run the three variants and the meta-test**

Run: `npx biome check --write . && npm run test:a11y -- parts-clean parts-stale-entry parts-lost && node --test test/meta.test.ts`
Expected: `3 variants ok`, meta-test green. Playwright must have run tests in both parts: check the `N passed` line of each in the output with `KEEP_WORK=1` if in doubt. More parts than tests is fine: a part with no tests exits 0 and leaves its part file, and the merge is green (tried on 28.12.2026).

- [ ] **Step 5: Commit**

```bash
git add scripts/consumer.mjs fixtures/variants.mjs test/meta.test.ts
git commit -m "Run a split consumer from the tarball"
```

### Task 4: The contract runs one part, the rest, or the merge

**Files:**
- Modify: `tools/node-contract.mjs`
- Test: `tools/node-contract.test.mjs`

**Interfaces:**
- Produces: `planSteps({ scripts, files, a11y, hasPlaywright, run = "all" })`, `partsProblem(text: string | undefined): string | null`, environment `A11Y_RUN` (`all`, `rest`, `part`, `merge`) and `A11Y_PARTS`.

- [ ] **Step 1: Write the failing tests** (they use the file's own `base` and `names`)

```js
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
```

```js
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
```

Add `partsProblem` to the import from `./node-contract.mjs`, and the `node:child_process`, `node:fs`, `node:os` and `node:path` names the last test uses where the file does not import them yet.

- [ ] **Step 2: Run them to see them fail**

Run (repo root): `node --test tools/node-contract.test.mjs`
Expected: FAIL.

- [ ] **Step 3: Implement**

Below `MODES`:

```js
// all: the whole contract. The other three are a run split by a11y-parts:
// rest is everything but test:a11y, part is one share of it, merge judges them.
const RUNS = new Set(["all", "rest", "part", "merge"]);
const IN_A_PART = new Set(["build", "test:a11y"]);

export function partsProblem(text) {
  if (!text || /^[1-8]$/.test(text)) return null;
  return `a11y-parts must be a whole number from 1 to 8, and it is "${text}"`;
}
```

In `planSteps`, take `run = "all"`, and after the `MODES` check:

```js
  if (!RUNS.has(run)) throw new Error(`A11Y_RUN must be ${[...RUNS].join(", ")}, got "${run}"`);
  if (run === "merge") {
    const cmd = "npm exec --no -- ward-a11y-merge";
    return { steps: [{ name: "a11y merge", cmd, soft: a11y === "warn" }], missing: [] };
  }
```

Replace the two lines that read `contract`:

```js
  const mine = run === "part" ? contract.filter((c) => IN_A_PART.has(c.script)) : contract;
  const missing = mine.filter((c) => c.required && !has(c.script)).map((c) => c.script);
```

and in the loop: `for (const c of mine) {` with, after the `skip` line, `if (run === "rest" && c.script === "test:a11y") continue;`.

In `main`, before `planSteps`:

```js
  const problem = partsProblem(process.env.A11Y_PARTS);
  if (problem) {
    console.log(`::error::${escapeData(problem)}`);
    process.exitCode = 1;
    return;
  }
```

then `const run = process.env.A11Y_RUN || "all";`, and pass `run` to `planSteps`.

Below `partsProblem`, with `existsSync` added to the `node:fs` import:

```js
// A part of a split run leaves a part file for the merge. In a run nobody
// split, no merge comes, and the checks that need every route are lost.
export function leftAPart(dir) {
  const records = join(dir, "a11y-results", ".run");
  return existsSync(records) && readdirSync(records).some((name) => name.endsWith(".part"));
}
```

and in the loop, replace `if (status === 0) continue;`:

```js
    const halved = run === "all" && step.name === "test:a11y" && leftAPart(dir);
    if (halved) {
      console.log(
        `::${step.soft ? "warning" : "error"}::test:a11y ran one part of a split run, and no merge follows. Take WARD_A11Y_SHARD out of the script and set a11y-parts in the caller.`,
      );
    }
    if (status === 0 && !halved) continue;
```

The setup empties the records folder at every start, so a part file from an earlier run cannot trip this.

- [ ] **Step 4: Run the tests and commit**

Run: `node --test tools/node-contract.test.mjs tools/apply.test.mjs && npm run lint`
Expected: pass.

```bash
git add tools/node-contract.mjs tools/node-contract.test.mjs
git commit -m "Let the npm contract run one part of the accessibility suite"
```

### Task 5: `a11y-parts` in ci.yml

**Files:**
- Modify: `.github/workflows/ci.yml`, `docs/modules.md`, `docs/specs/2026-12-01-a11y-package-design.md`
- Test: `tools/workflows.test.mjs`

**Interfaces:**
- Consumes: `A11Y_RUN`, `A11Y_PARTS`, `WARD_A11Y_SHARD`.
- Produces: input `a11y-parts` (number, default 1), jobs `a11y-part` and `a11y-merge`.

- [ ] **Step 1: Write the failing tests**

Change the `needs` line in "the gate fails on a failed or cancelled module..." to
`/needs: \[identity, node, a11y-part, a11y-merge, dotnet, powershell\]/`, and add:

```js
test("a split accessibility run is merged and gated, and leaves no part out", () => {
  const jobs = jobsOf(".github/workflows/ci.yml");
  const part = jobs.find((job) => job.name === "a11y-part");
  const merge = jobs.find((job) => job.name === "a11y-merge");
  assert.ok(part && merge, "ci.yml has no a11y-part or a11y-merge job");
  const split = "inputs.node != '' && inputs.a11y != 'off' && inputs.a11y-parts > 1";
  assert.ok(part.body.includes(`if: ${split}\n`));
  // The merge runs after a part failed too, or a stale entry would hide behind it.
  assert.ok(merge.body.includes(`if: \${{ !cancelled() && ${split} }}\n`));
  assert.match(merge.body, /needs: a11y-part/);
  assert.match(part.body, /fail-fast: false/);
  assert.match(
    part.body,
    /WARD_A11Y_SHARD: \$\{\{ matrix\.part \}\}\/\$\{\{ inputs\.a11y-parts \}\}/,
  );
  const node = jobs.find((job) => job.name === "node");
  assert.match(node.body, /A11Y_RUN: \$\{\{ inputs\.a11y-parts > 1 && 'rest' \|\| 'all' \}\}/);
});

test("the records of a part survive a hidden folder, a re-run and a neighbor's name", () => {
  const jobs = jobsOf(".github/workflows/ci.yml");
  const part = jobs.find((job) => job.name === "a11y-part").body;
  const records = part.slice(part.indexOf("- name: Hand the records to the merge"));
  assert.match(records, /include-hidden-files: true/);
  assert.match(records, /overwrite: true/);
  // In strict a failed upload is red. In warn the merge names the lost part, softly.
  assert.match(records, /continue-on-error: \$\{\{ inputs\.a11y == 'warn' \}\}\n/);
  assert.match(records, /retention-days: 14/);
  // A folder name never holds a dot here, so web.* cannot match web-2.1.
  assert.match(
    records,
    /name: a11y-records-\$\{\{ steps\.folder\.outputs\.name \}\}\.\$\{\{ matrix\.part \}\}/,
  );
  const merge = jobs.find((job) => job.name === "a11y-merge").body;
  assert.match(merge, /pattern: a11y-records-\$\{\{ steps\.folder\.outputs\.name \}\}\.\*/);
  assert.match(merge, /merge-multiple: true/);
});

test("a part and the merge name the records alike, and two folders never share a name", () => {
  const jobs = jobsOf(".github/workflows/ci.yml");
  const naming = ["a11y-part", "a11y-merge"].map((name) => {
    const { body } = jobs.find((job) => job.name === name);
    const from = body.indexOf("- name: Name the artifacts after the folder");
    return body.slice(from, body.indexOf("      - name:", from));
  });
  assert.equal(naming[0], naming[1]);
  assert.match(naming[0], /sha256sum/);
});

test("the list of parts matches the count for every count the contract allows", () => {
  const text = readWorkflow(".github/workflows/ci.yml");
  const table = JSON.parse(text.match(/fromJSON\('(\{"1".+?\})'\)/)[1]);
  for (let count = 1; count <= 8; count++) {
    assert.deepEqual(
      table[count],
      Array.from({ length: count }, (_, index) => index + 1),
    );
  }
  assert.equal(Object.keys(table).length, 8);
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `node --test tools/workflows.test.mjs`
Expected: the new tests and the gate test FAIL.

- [ ] **Step 3: Edit `ci.yml`**

After the `a11y` input:

```yaml
      a11y-parts:
        description: >-
          Splits test:a11y across this many machines, 1 to 8, for a site whose run does not fit in one
          job. Needs @malinfossum/ward-a11y: the parts are merged and judged as one run.
        type: number
        default: 1
```

In the `node` job, add to the contract step's `env`:

```yaml
          A11Y_PARTS: ${{ inputs.a11y-parts }}
          A11Y_RUN: ${{ inputs.a11y-parts > 1 && 'rest' || 'all' }}
```

After the `node` job:

```yaml
  # One share of test:a11y each. A count outside 1 to 8 runs a single part
  # here, and the node job fails with the reason.
  a11y-part:
    if: inputs.node != '' && inputs.a11y != 'off' && inputs.a11y-parts > 1
    runs-on: ubuntu-latest
    timeout-minutes: 30
    strategy:
      # Every part reports, so one run shows every finding.
      fail-fast: false
      matrix:
        part: ${{ fromJSON('{"1":[1],"2":[1,2],"3":[1,2,3],"4":[1,2,3,4],"5":[1,2,3,4,5],"6":[1,2,3,4,5,6],"7":[1,2,3,4,5,6,7],"8":[1,2,3,4,5,6,7,8]}')[format('{0}', inputs.a11y-parts)] || fromJSON('[1]') }}
    steps:
      - name: Fetch Ward's tools at this workflow's commit
        uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          repository: ${{ job.workflow_repository }}
          ref: ${{ job.workflow_sha }}
          path: .ward
          sparse-checkout: tools
          persist-credentials: false
      - run: mv .ward "$RUNNER_TEMP/ward"
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          persist-credentials: false
      - uses: actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7.2.0
        with:
          node-version: ${{ inputs.node-version }}
          cache: npm
          cache-dependency-path: ${{ inputs.node }}/package-lock.json
      - name: Install
        working-directory: ${{ inputs.node }}
        run: npm ci
      - name: Name the artifacts after the folder
        id: folder
        env:
          NODE_DIR: ${{ inputs.node }}
        run: |
          name="${NODE_DIR//[^A-Za-z0-9_-]/-}"
          if [ "$NODE_DIR" = "." ]; then name=root; fi
          # web/app and web-app read the same without the hash, and overwrite
          # would then swap one site's records for the other's.
          hash="$(printf %s "$NODE_DIR" | sha256sum | cut -c 1-8)"
          echo "name=$name-$hash" >> "$GITHUB_OUTPUT"
      - name: One part of test:a11y
        env:
          A11Y: ${{ inputs.a11y }}
          A11Y_RUN: part
          NODE_DIR: ${{ inputs.node }}
          WARD_A11Y_SHARD: ${{ matrix.part }}/${{ inputs.a11y-parts }}
        run: node "$RUNNER_TEMP/ward/tools/node-contract.mjs" "$NODE_DIR"
      - name: Keep the accessibility report
        if: ${{ !cancelled() }}
        continue-on-error: true
        uses: actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9 # v7.0.2
        with:
          name: a11y-report-${{ steps.folder.outputs.name }}.${{ matrix.part }}
          path: |
            ${{ inputs.node }}/a11y-report/
            ${{ inputs.node }}/a11y-results/
          if-no-files-found: ignore
          overwrite: true
          retention-days: 14
      # .run is a hidden folder, which the action leaves out unless told. A part
      # that left nothing is the merge's to name, softly in warn.
      - name: Hand the records to the merge
        if: ${{ !cancelled() }}
        continue-on-error: ${{ inputs.a11y == 'warn' }}
        uses: actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9 # v7.0.2
        with:
          name: a11y-records-${{ steps.folder.outputs.name }}.${{ matrix.part }}
          path: ${{ inputs.node }}/a11y-results/.run/
          include-hidden-files: true
          if-no-files-found: ignore
          overwrite: true
          # A failed job can be re-run days later, and it needs every part's records.
          retention-days: 14

  # Stale baseline entries, duplicate titles and coverage need every part.
  a11y-merge:
    needs: a11y-part
    if: ${{ !cancelled() && inputs.node != '' && inputs.a11y != 'off' && inputs.a11y-parts > 1 }}
    runs-on: ubuntu-latest
    timeout-minutes: 10
    steps:
      - name: Fetch Ward's tools at this workflow's commit
        uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          repository: ${{ job.workflow_repository }}
          ref: ${{ job.workflow_sha }}
          path: .ward
          sparse-checkout: tools
          persist-credentials: false
      - run: mv .ward "$RUNNER_TEMP/ward"
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          persist-credentials: false
      - uses: actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7.2.0
        with:
          node-version: ${{ inputs.node-version }}
          cache: npm
          cache-dependency-path: ${{ inputs.node }}/package-lock.json
      - name: Install
        working-directory: ${{ inputs.node }}
        run: npm ci
      - name: Name the artifacts after the folder
        id: folder
        env:
          NODE_DIR: ${{ inputs.node }}
        run: |
          name="${NODE_DIR//[^A-Za-z0-9_-]/-}"
          if [ "$NODE_DIR" = "." ]; then name=root; fi
          # web/app and web-app read the same without the hash, and overwrite
          # would then swap one site's records for the other's.
          hash="$(printf %s "$NODE_DIR" | sha256sum | cut -c 1-8)"
          echo "name=$name-$hash" >> "$GITHUB_OUTPUT"
      - name: Fetch the records of every part
        uses: actions/download-artifact@9000827ccba6bdab643e8b6fd33ac0654aef8333 # v8.0.2
        with:
          pattern: a11y-records-${{ steps.folder.outputs.name }}.*
          path: ${{ inputs.node }}/a11y-results/.run
          merge-multiple: true
      - name: Judge the whole run
        env:
          A11Y: ${{ inputs.a11y }}
          A11Y_RUN: merge
          NODE_DIR: ${{ inputs.node }}
        run: node "$RUNNER_TEMP/ward/tools/node-contract.mjs" "$NODE_DIR"
```

`gate`: `needs: [identity, node, a11y-part, a11y-merge, dotnet, powershell]`.

- [ ] **Step 4: Document it**

In `docs/modules.md`, after the `a11y` paragraph:

```markdown
`a11y-parts` splits `test:a11y` across up to 8 machines, for a site whose run does not fit in one 30 minute job. It needs `@malinfossum/ward-a11y`. The `node` job then runs everything else, each part builds the site and runs its share, and a last job merges the records and runs the checks that need the whole run: coverage, duplicate titles and stale baseline entries. `ward / gate` waits for all of it. Two callers in one workflow cannot both split the same folder, since the records are named after it.
```

In the spec, at the end of "The baseline file", a `## Runs in parts` section that says the same, plus: a part is set by `WARD_A11Y_SHARD`, never by `--shard` (still a filter, still an error in CI); a part reports its own findings and leaves the whole-run checks to `ward-a11y-merge`; a part that left no records fails the merge.

- [ ] **Step 5: Run the root suite and commit**

Run: `npm run lint && npm test`
Expected: pass.

```bash
git add .github/workflows/ci.yml tools/workflows.test.mjs docs/modules.md docs/specs/2026-12-01-a11y-package-design.md
git commit -m "Split a long accessibility run across machines, behind the same gate"
```

The split jobs first run for real in Task 13, on a fixture that installs the published package. No Ward release is tagged before that run is green.

### Task 6: The publish workflow

**Files:**
- Create: `.github/workflows/publish-a11y.yml`
- Modify: `packages/a11y/package.json` (drop `"private": true`, add `publishConfig`), `packages/a11y/package-lock.json` if npm rewrites it
- Test: `tools/workflows.test.mjs`, `packages/a11y/test/pack.test.ts`

- [ ] **Step 1: Write the failing tests**

`tools/workflows.test.mjs`:

```js
test("only the stage job of publish-a11y.yml can ask for an identity, and it runs no code of mine", () => {
  const publish = join(".github/workflows", "publish-a11y.yml");
  for (const file of workflows) {
    for (const job of jobsOf(file)) {
      const may = file === publish && job.name === "stage";
      assert.equal(/id-token: write/.test(job.body), may, `${file}: job ${job.name}`);
    }
  }
  const text = readWorkflow(publish);
  assert.match(text, /^on:\r?\n {2}workflow_dispatch:\r?\n\r?\n/m);
  assert.doesNotMatch(text, /^\s+cache: |secrets\./m);
  const stage = jobsOf(publish).find((job) => job.name === "stage").body;
  assert.match(stage, /environment: npm-stage/);
  assert.match(stage, /if: github\.ref == 'refs\/heads\/main'/);
  assert.match(stage, /npm stage publish \.\/tarball\/\*\.tgz --access public --ignore-scripts/);
  assert.doesNotMatch(stage, /actions\/checkout|npm (ci|install|exec|run)|npx/);
  assert.match(stage, /needs: pack\n/);
  // The tarball is made where no test tool and no install script has run.
  const pack = jobsOf(publish).find((job) => job.name === "pack").body;
  assert.match(pack, /needs: contract\n/);
  assert.match(pack, /npm ci --ignore-scripts\n/);
  assert.match(pack, /npm pack --ignore-scripts /);
  assert.doesNotMatch(pack, /node-contract|npm (test|exec)|npx/);
});
```

`packages/a11y/test/pack.test.ts`, in the "package.json says MIT" test:

```ts
  assert.equal("private" in pkg, false);
  assert.deepEqual(pkg.publishConfig, { access: "public" });
  // Trusted publishing compares this with the repo that asks.
  assert.equal(pkg.repository.url, "git+https://github.com/malinfossum/ward.git");
```

- [ ] **Step 2: Run them to see them fail**, then write the workflow

```yaml
# Stages a new version of @malinfossum/ward-a11y on npm. Nothing is public
# until I approve the staged version with 2FA on npmjs.com, after comparing its
# checksum with the one the pack job prints. That shows npm holds the tarball
# the pack job made, and not that the tarball is good. So the test tools run in
# a job of their own, the pack job runs TypeScript and nothing else from npm,
# and no dependency's code runs where the npm identity can be requested.
name: Publish a11y

on:
  workflow_dispatch:

permissions:
  contents: read

env:
  DOTNET_CLI_TELEMETRY_OPTOUT: "1"
  ASTRO_TELEMETRY_DISABLED: "1"
  WRANGLER_SEND_METRICS: "false"
  POWERSHELL_TELEMETRY_OPTOUT: "1"

jobs:
  contract:
    runs-on: ubuntu-latest
    timeout-minutes: 30
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          persist-credentials: false
      - uses: actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7.2.0
        with:
          node-version: "26"
          package-manager-cache: false
      - run: npm ci
        working-directory: packages/a11y
      # The same checks as ward-a11y / gate, on the commit that ships.
      - name: The whole contract
        env:
          A11Y: strict
        run: node tools/node-contract.mjs packages/a11y

  pack:
    needs: contract
    runs-on: ubuntu-latest
    timeout-minutes: 10
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          persist-credentials: false
      - uses: actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7.2.0
        with:
          node-version: "26"
          package-manager-cache: false
      - run: npm ci --ignore-scripts
        working-directory: packages/a11y
      - run: npm run build
        working-directory: packages/a11y
      - name: Pack, and print the checksums to compare on npmjs.com
        working-directory: packages/a11y
        run: |
          mkdir "$RUNNER_TEMP/tarball"
          npm pack --ignore-scripts --pack-destination "$RUNNER_TEMP/tarball"
          cd "$RUNNER_TEMP/tarball"
          {
            echo "### Compare before approving"
            echo
            for file in *.tgz; do
              echo "- file: \`$file\`"
              echo "- shasum: \`$(sha1sum "$file" | cut -d ' ' -f 1)\`"
              echo "- integrity: \`sha512-$(openssl dgst -sha512 -binary "$file" | base64 -w 0)\`"
            done
          } | tee -a "$GITHUB_STEP_SUMMARY"
      - uses: actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9 # v7.0.2
        with:
          name: tarball
          path: ${{ runner.temp }}/tarball/*.tgz
          if-no-files-found: error
          overwrite: true
          retention-days: 7

  # No checkout and no install. The npm-stage environment lets only main in,
  # since npm does not check the branch.
  stage:
    needs: pack
    if: github.ref == 'refs/heads/main'
    runs-on: ubuntu-latest
    timeout-minutes: 10
    environment: npm-stage
    permissions:
      id-token: write
    steps:
      - uses: actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7.2.0
        with:
          node-version: "26"
          package-manager-cache: false
      - name: npm knows staging (11.15.0 or newer)
        run: |
          version="$(npm --version)"
          oldest="$(printf '%s\n' 11.15.0 "$version" | sort -V | head -n 1)"
          if [ "$oldest" != "11.15.0" ]; then
            echo "::error::npm $version cannot stage a version, which needs 11.15.0."
            exit 1
          fi
      - uses: actions/download-artifact@9000827ccba6bdab643e8b6fd33ac0654aef8333 # v8.0.2
        with:
          name: tarball
          path: tarball
      - run: npm stage publish ./tarball/*.tgz --access public --ignore-scripts
```

In `packages/a11y/package.json` remove `"private": true` and add `"publishConfig": { "access": "public" },` after `"engines"`.

- [ ] **Step 3: Run the tests and commit**

Run: `node --test tools/workflows.test.mjs`, then in `packages/a11y`: `npm test`, then `npm publish --dry-run --ignore-scripts` and read the file list.
Expected: pass, and the dry run names `@malinfossum/ward-a11y@0.1.0` with public access.

```bash
git add .github/workflows/publish-a11y.yml tools/workflows.test.mjs packages/a11y
git commit -m "Stage new versions of the accessibility package from CI"
```

### Task 7: Dependabot moves Playwright and the package together

**Files:**
- Modify: `templates/dependabot.yml`, `.github/dependabot.yml`
- Test: `tools/templates.test.mjs`

- [ ] **Step 1: Write the failing test**

```js
test("the a11y group comes before the catch-all and takes majors, so Playwright and the package move together", () => {
  const template = read("templates/dependabot.yml").replaceAll("\r\n", "\n");
  const npm = template.slice(
    template.indexOf("package-ecosystem: npm"),
    template.indexOf("package-ecosystem: nuget"),
  );
  const group = npm.match(/ {6}a11y:\n {8}patterns:\n((?: {10}- .+\n)+)/);
  assert.ok(group, "no a11y group in the npm block");
  assert.deepEqual(group[1].match(/"(.+?)"/g), ['"@malinfossum/ward-a11y"', '"@playwright/test"']);
  // Dependabot puts a package in the first group that matches it.
  assert.ok(npm.indexOf("a11y:") < npm.indexOf("npm-minor-patch:"));
  assert.doesNotMatch(
    npm.slice(npm.indexOf("a11y:"), npm.indexOf("npm-minor-patch:")),
    /update-types/,
  );
});

test("Ward's own Dependabot config covers the accessibility package", () => {
  const block = read(".github/dependabot.yml").split(/directory: \/packages\/a11y\r?\n/)[1];
  assert.ok(block, "no block for /packages/a11y");
  // The group of what ships comes first, or the catch-all takes its bumps.
  assert.ok(block.indexOf("runtime:") > 0);
  assert.ok(block.indexOf("runtime:") < block.indexOf("npm-minor-patch:"));
});
```

- [ ] **Step 2: Run it to see it fail**, then edit both files

In the template's npm block, first under `groups:`:

```yaml
      a11y:
        patterns:
          - "@malinfossum/ward-a11y"
          - "@playwright/test"
```

Replace the start of the opening comment, down to "is my review.":

```yaml
# Majors are never grouped, so each gets its own PR for me to read, with two
# exceptions. Ward's own references (the ci.yml tag and the pinned jobs) must
# move together, majors included, and the Ward release tag is my review. So must
# the accessibility package and the Playwright it runs on.
```

Append to `.github/dependabot.yml`:

```yaml
  # The package's own pins. ward-a11y / gate is a required check, so a bump
  # that breaks the fixture suite cannot merge.
  - package-ecosystem: npm
    directory: /packages/a11y
    schedule:
      interval: weekly
    cooldown:
      semver-major-days: 21
    groups:
      # What ships in the package. Such a bump stays red until I have read it,
      # moved the pins in test/pack.test.ts and run npm run docs on its branch.
      runtime:
        patterns: ["axe-core", "@axe-core/*", "pixelmatch", "pngjs"]
      npm-minor-patch:
        patterns: ["*"]
        update-types: [minor, patch]
```

The stop is on purpose and not new: `test/pack.test.ts` already holds the four dependencies to their exact versions, and an axe bump that adds a rule is a major for the package. Their own group keeps that red PR from holding back Biome, TypeScript and Playwright, and it moves the two axe packages together.

- [ ] **Step 3: Confirm the required check is really there**

Run: `gh api repos/malinfossum/ward/rules/branches/main --jq '[.[]|select(.type=="required_status_checks").parameters.required_status_checks[].context]'`
Expected: the list holds `ward-a11y / gate`. If it does not, stop: the new block must not land first.

- [ ] **Step 4: Run the root suite and commit**

Run: `npm test && npm run lint`

```bash
git add templates/dependabot.yml .github/dependabot.yml tools/templates.test.mjs
git commit -m "Keep Playwright and the accessibility package on one Dependabot PR"
```

### Task 8: One help text per rule

**Files:**
- Create: `packages/a11y/docs/rules.md`
- Test: `packages/a11y/test/docs.test.ts`

**Interfaces:**
- Consumes: `RULES`, `RUN_ERRORS` and `helpFor()` from `src/rules.ts`, `packageRoot` from `test/helpers.ts`.
- Produces: the page `helpFor()` already links every finding to, and `read(name)` in `test/docs.test.ts`, which Tasks 9 and 10 use.

- [ ] **Step 1: Write the failing test**

```ts
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { helpFor, RULES, RUN_ERRORS } from "../src/rules.ts";
import { packageRoot } from "./helpers.ts";

const read = (name: string): string =>
  readFileSync(join(packageRoot, name), "utf8").replaceAll("\r\n", "\n");

const label = (id: string): string => {
  const rule: { label: string; criterion?: string } | undefined = RULES[id as keyof typeof RULES];
  if (!rule) return "**Run error.**";
  if (rule.criterion) return `**WCAG ${rule.criterion}.**`;
  return rule.label === "warning" ? "**Warning.**" : "**House rule.**";
};

test("every rule and run error has one heading in docs/rules.md, with its label and a fix", () => {
  const sections = read("docs/rules.md").split(/^### /m).slice(1);
  const ids = sections.map((section) => section.slice(0, section.indexOf("\n")));
  assert.deepEqual([...ids].sort(), [...Object.keys(RULES), ...RUN_ERRORS].sort());
  sections.forEach((section, index) => {
    const id = ids[index] ?? "";
    assert.ok(section.startsWith(`${id}\n\n${label(id)} `), `${id}: the label is not ${label(id)}`);
    assert.match(section, /\n\*\*Fix:\*\* \S/, id);
  });
});

// GitHub lowercases a heading, drops what is not a letter, a digit, a space, a
// hyphen or an underscore, and turns spaces into hyphens.
test("the link in a finding is the anchor GitHub gives the heading", () => {
  for (const id of [...Object.keys(RULES), ...RUN_ERRORS]) {
    const anchor = id
      .toLowerCase()
      .replace(/[^\p{L}\p{N} _-]/gu, "")
      .replaceAll(" ", "-");
    assert.ok(helpFor(id).endsWith(`/docs/rules.md#${anchor}`), id);
  }
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `node --test test/docs.test.ts`
Expected: the first test FAILS, no `docs/rules.md`. The second passes already, since it holds `helpFor()` to GitHub's rule for anchors.

- [ ] **Step 3: Write `docs/rules.md`**

````markdown
# Ward a11y rules

Every finding links to its heading here. The heading is the rule's id, and it never changes within a major version, because baseline entries name it.

**WCAG** and **house rule** findings fail the run unless `a11y-baseline.json` lists them. A **warning** never fails it. A **run error** means the page could not be checked, and it cannot be listed.

Findings that start with `axe/` come from [axe-core](https://github.com/dequelabs/axe-core) and link to axe's own page for the rule.

## Structure

### structure/main

**House rule.** The page renders a `main` landmark with content. Without one, nothing else on the page is checked, since a blank page would pass every other rule.

**Fix:** put the page's content in one `<main>`. If it is there, look for a script that failed before it rendered.

### structure/lang

**WCAG 3.1.1.** `<html lang>` is there and its primary language is the one the route is listed under. A route under `nb` accepts `nb` and `nb-NO`.

**Fix:** set `lang` on `<html>` for each language, or move the route to the right language in `playwright.a11y.config.ts`.

### structure/title-empty

**WCAG 2.4.2.** The page has a title with text in it.

**Fix:** give each route its own `<title>`.

### structure/title-duplicate

**House rule.** No two routes in the run share a title, across languages too. It is decided after the last test, so it needs the whole run.

**Fix:** name the page first and the site second, such as "About · Example".

### structure/one-h1

**House rule.** The page has exactly one `h1`.

**Fix:** let the `h1` name the page, and make the others `h2` or lower.

### structure/heading-order

**House rule.** No heading level is skipped on the way down, such as an `h4` after an `h2`.

**Fix:** pick the level by the outline and set the size in CSS.

### structure/live-regions

**House rule.** At load the page has at most one status region and one alert region, and both are empty. A log, a timer and a marquee do not count.

**Fix:** render one empty region of each kind at most, and write every message to it.

## Motion

### motion/reduced

**House rule.** With reduced motion on, nothing has animated since the page loaded. A change that is over within 50 ms is a jump and passes. A crossfade counts as motion.

**Fix:** stop the animation under `@media (prefers-reduced-motion: reduce)`.

### motion/long

**Warning.** With motion allowed, an animation runs for more than 5 s or forever. WCAG 2.2.2 asks for a way to pause movement like that when it starts by itself beside other content.

**Fix:** end it within 5 s, or add a pause button.

## Forms

### forms/autocomplete

**House rule.** An `email`, `tel` or `password` input says what it asks for. An `autocomplete` that is missing, empty or `on` fails. It is close to WCAG 1.3.5, which covers only fields about the person filling them in.

**Fix:** use the token for the field, such as `email`, `tel`, `current-password` or `new-password`. Use `autocomplete="off"` when the field is not about that person.

### forms/paste-blocked

**House rule.** A password field accepts a paste. It is close to WCAG 3.3.8, which fails a paste block only on a sign-in step with no other method.

**Fix:** remove the handler that cancels the paste.

## Layout

### layout/reflow

**WCAG 1.4.10.** At 320 px the page does not scroll sideways, and no content passes the right edge or is cut off that was not cut off at 1280 px. An ellipsis and a line clamp are cut off on purpose and do not count.

**Fix:** let the element wrap or shrink. Look for a fixed width, a long word without `overflow-wrap`, or a grid column without `minmax(0, 1fr)`.

### layout/reflow-excepted

**Warning.** The same, for a table, an image, a code block, a toolbar or a row of panels. WCAG 1.4.10 lets content scroll sideways when it needs two dimensions.

**Fix:** check that it needs the width. If it does, let the element scroll and not the page.

### layout/text-spacing

**WCAG 1.4.12.** No content is cut off that was not before, with line height 1.5, letter spacing 0.12 em, word spacing 0.16 em and 2 em after a paragraph.

**Fix:** use `min-height` in place of `height` on boxes that hold text.

### layout/target-44

**House rule.** Every standalone target is at least 44 by 44 px at 320 px and at 1280 px. A link in running text is exempt. `a11y.audit()` measures at the size the page has then. WCAG 2.5.8 asks for 24 px, and `axe/target-size` checks that.

**Fix:** grow the element the pointer hits with padding, `min-width` or `min-height`. For a checkbox, the label counts.

### layout/zoom-200

**Warning.** No content is cut off at 640 by 360 that was not at 1280 by 720. That is the size of the page at 200 % zoom, and not real zoom.

**Fix:** as for `layout/reflow`, and look for boxes with a fixed height.

### layout/text-overlap

**Warning.** No two pieces of text cover each other.

**Fix:** look for absolute positions, negative margins and fixed heights. Text that overlaps by design can stay.

## Keyboard

The suite presses Tab through the whole page. Focus inside a shadow root counts as one stop on its host.

### keyboard/focus-dropped

**House rule.** Focus does not fall back to the page itself in the middle of the walk.

**Fix:** when a handler hides, removes or closes what has focus, move focus to the next control or to the opener first.

### keyboard/trap

**WCAG 2.1.2.** Focus never gets stuck. The walk tries Shift+Tab, Escape, Escape then Tab and the arrow keys before it reports a trap. A component that tells the user its own exit key is reported too, although WCAG allows it.

**Fix:** let Tab leave the component, or let Escape close it.

### keyboard/positive-tabindex

**House rule.** No tab stop has a `tabindex` above 0.

**Fix:** use `tabindex="0"` and move the element in the source.

### keyboard/invisible-stop

**House rule.** Every tab stop renders a box.

**Fix:** give the element a size, or take it out of the Tab order while it is not shown.

### keyboard/hidden-attribute

**House rule.** No tab stop sits under a `hidden` attribute that a `display` rule in the CSS overrides.

**Fix:** drop the attribute or the `display` rule. A global `[hidden] { display: none !important; }` prevents it.

### keyboard/order

**Warning.** No stop sits above the one before it, or to its left on the same line. In a right-to-left document, left is right. Fixed and sticky stops are left out.

**Fix:** let the order in the source follow the layout. Look for `order`, `row-reverse` and absolute positions.

### keyboard/skip-link

**House rule.** When the first stop is a link to a place on the page, the target exists, Enter stays on the page, and the next Tab lands past the target's start. A page without a skip link gets no finding from this rule.

**Fix:** give the main content the id the link names, and check that no handler cancels the link.

## Focus

The suite takes one picture of each stop with focus and one without, and compares them.

### focus/not-visible

**WCAG 2.4.7.** Something on the page changes when the stop takes focus.

**Fix:** add a `:focus-visible` outline of at least 2 px.

### focus/faint

**House rule.** At least 30 pixels change, on the element or within 32 px of it.

**Fix:** use an outline of at least 2 px in a color that stands out, close to the element.

### focus/caret-only

**House rule.** A text field shows more than the caret when it has focus. WCAG accepts the caret.

**Fix:** add a `:focus-visible` outline to the field.

### focus/forced-colors

**House rule.** Focus shows in forced colors, which Windows contrast themes use. A `box-shadow` and a background change disappear there, and the browser's recolor of an element's own border does not count.

**Fix:** use an outline. With a `box-shadow` ring, add `outline: 2px solid transparent`, which forced colors paint.

### focus/obscured

**WCAG 2.4.11.** Fixed or sticky content with a solid background does not cover all 9 points the suite reads on the focused element.

**Fix:** set `scroll-padding` to the height of the bar.

### focus/partly-obscured

**House rule.** Fixed or sticky content covers none of the points, and no see-through layer covers all of them. It is close to WCAG 2.4.12, which is AAA.

**Fix:** as for `focus/obscured`.

### focus/on-body

**House rule.** Focus is on an element when a step of a scenario ends, if an element had it before.

**Fix:** move focus before the element that has it goes away.

## Dialogs

From `a11y.auditDialog()`. All four follow the dialog pattern in the [ARIA Authoring Practices](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/). `<dialog>` with `showModal()` gives most of it for free.

### dialog/focus-in

**House rule.** Focus moves into a dialog that opens.

**Fix:** use `showModal()`, or focus the first control or the heading in the dialog.

### dialog/focus-escapes

**House rule.** Tab and Shift+Tab stay in the dialog while it is open.

**Fix:** use `showModal()`, or make the rest of the page `inert`.

### dialog/escape

**House rule.** Escape closes the dialog.

**Fix:** close it on Escape, and check that no handler cancels the `cancel` event.

### dialog/focus-return

**House rule.** Focus goes back to the element that opened the dialog. The pattern lets it go elsewhere when the opener is gone, and this rule does not.

**Fix:** focus the opener when the dialog closes. If the opener is gone by design, add a baseline entry.

## Route changes

### route/focus

**House rule.** From `a11y.expectRouteChange()`. A route change without a page load moves focus to the new page's `h1`. An `h1` that had focus before and kept it says nothing new, and fails.

**Fix:** give the `h1` `tabindex="-1"`, render a new one for each route, and focus it when the route changes.

## Fields with an error

From `a11y.expectFormErrors()`.

### forms/error-unmarked

**House rule.** A field with an error has `aria-invalid="true"`.

**Fix:** set it when the field is refused, and remove it when the value is right.

### forms/error-unlinked

**House rule.** A field with an error is tied to a text a person can see. A field tied to its hint alone passes, since the two look the same in the page. WCAG 3.3.1, 1.3.1 and 4.1.2 are close.

**Fix:** point `aria-describedby` at the error text.

### forms/error-summary

**House rule.** After a refused submit, focus is on an error summary with a link to each field that has an error.

**Fix:** render the summary above the form with one link per field, give it `tabindex="-1"`, and focus it.

## Announcements

From `a11y.expectAnnouncement()` and `a11y.expectNoAnnouncement()`. They check what the page hands to a screen reader, and not what it says.

### announce/missing

**WCAG 4.1.3.** The action shows the message on the open page, focus does not move to it, and nothing announces it.

**Fix:** write the message to a `role="status"` region that is on the page from the start.

### announce/silent

**House rule.** The action does not announce the message, and WCAG does not settle it. The message may show nowhere, may have been there before, or may have come with a new page or view. Or something else was announced.

**Fix:** announce the result of the action, or move focus to it. Check that the scenario holds the whole message.

### announce/unexpected

**House rule.** An action inside `expectNoAnnouncement()` announced something.

**Fix:** write to the live region only when there is a message for the user.

### announce/repeated

**House rule.** The message is announced once. A clear and then a write count as one.

**Fix:** keep one region, and write to it once.

### announce/region-late

**House rule.** The live region was on the page before the action.

**Fix:** render it empty from the start, and change only its text.

### announce/region-prefilled

**House rule.** The live region was empty before its first message.

**Fix:** render it empty.

### announce/region-hidden

**House rule.** The live region was not hidden when its text changed, and it was not replaced by a new node. A region outside an open modal dialog counts as hidden.

**Fix:** keep one exposed node. A dialog that shows messages needs a region of its own.

### announce/rich-content

**House rule.** The live region holds nothing that takes focus. A screen reader reads it as flat text.

**Fix:** move the link or button out of the region.

### announce/too-long

**House rule.** The message is at most 150 characters. The number is mine, with no WCAG source.

**Fix:** announce one short sentence and leave the detail on the page.

### announce/assertive

**House rule.** The message is polite, unless the scenario passes `{ assertive: true }`.

**Fix:** use `role="status"`, or pass the option when the message must interrupt.

### announce/alert-injected

**Warning.** A `role="alert"` came into the page with its text in it. Most screen readers read that.

**Fix:** an empty region that is there from the start is safer.

### announce/aria-extras

**Warning.** The region sets `aria-atomic`, `aria-busy` or `aria-relevant`, which screen readers support unevenly.

**Fix:** remove the attribute, or test it with the screen readers you support.

### announce/alert-plus-live

**Warning.** `role="alert"` and `aria-live` sit on one element, which VoiceOver on iOS reads twice.

**Fix:** keep the role alone.

### announce/partial

**Warning.** The action added only a part of the message to a region that is not atomic, so a screen reader may read that part alone.

**Fix:** clear the region and write the whole message once, or use `role="status"`.

## Run errors

### suite/not-found

**Run error.** The server answered 200, and the page shows the view that `notFound` names. So the route is listed and does not exist. A route that answers something else, or ends on another URL, stops the test with a plain error.

**Fix:** correct the route in `playwright.a11y.config.ts`, or build the page.

### suite/not-ready

**Run error.** The page was still changing while it was checked, its `ready` selector never showed, or it did not go back to its tab stops after a resize.

**Fix:** add a `ready` selector that appears when the content is loaded, or pick one that appears later. For a resize, find what the page changes and does not change back.

### suite/walk-limit

**Run error.** The keyboard walk pressed Tab 500 times without reaching the end, or the 120 s of the test ran short.

**Fix:** split a page this long. Look first for a list that adds content as focus moves, for an iframe that keeps focus, and for links with no focus style, which take longer to read.
````

- [ ] **Step 4: Run the tests and lint**

Run: `node --test test/docs.test.ts && npm run lint && npm run typecheck`
Expected: pass.

- [ ] **Step 5: Commit**

```bash
git add docs/rules.md test/docs.test.ts
git commit -m "Give every rule a help text at the link its findings carry"
```

### Task 9: The coverage table

**Files:**
- Create: `packages/a11y/docs/coverage.json`, `packages/a11y/scripts/docs.ts`, `packages/a11y/docs/coverage.md` (written by the script)
- Modify: `packages/a11y/package.json` (the `docs` script)
- Test: `packages/a11y/test/docs.test.ts`

**Interfaces:**
- Consumes: `RULES`, `SCENARIO_RULES`, `plural` from `src/rules.ts`, `AXE_RULES` from `src/axeRules.ts`, `criterionOf` and `pinnedAxe` from `src/checks/axe.ts`, `read(name)` from Task 8.
- Produces: `coverage`, `ownRulesFor(criterion)`, `axeRulesFor(criterion)`, `render()` from `scripts/docs.ts`, and `npm run docs`.

A rule's row comes from `RULES`, so none can be missing. "Checked by" comes from the rules' own criteria and axe's tags, so an axe bump that changes them turns the test red. Four criteria (1.2.2, 1.4.2, 2.4.1, 3.3.2) have an axe rule that can only ask for a manual look, read in axe-core 4.14.1, and their notes say that they only warn.

- [ ] **Step 1: Write the failing tests** in `test/docs.test.ts`, with this import under `node:test`:

```ts
import { axeRulesFor, coverage, ownRulesFor, render } from "../scripts/docs.ts";
```

```ts
test("docs/coverage.md is what npm run docs writes", () => {
  assert.equal(read("docs/coverage.md"), render(), "run npm run docs");
});

test("the coverage table has each of the 55 criteria of WCAG 2.2 A and AA once", () => {
  const { criteria } = coverage;
  assert.equal(new Set(criteria.map(({ id }) => id)).size, 55);
  assert.equal(criteria.filter(({ level }) => level === "A").length, 31);
  assert.equal(criteria.filter(({ level }) => level === "AA").length, 24);
});

test("a criterion a rule checks is automated or partly so, and no other is", () => {
  for (const { id, status, note } of coverage.criteria) {
    const checked = ownRulesFor(id).length + axeRulesFor(id).length > 0;
    assert.equal(status === "automated" || status === "partly", checked, id);
    // A claim that something is checked says where it stops.
    if (checked) assert.notEqual(note, "", id);
  }
  const ids = coverage.criteria.map(({ id }) => id);
  for (const [rule, { criterion }] of Object.entries<{ label: string; criterion?: string }>(
    RULES,
  )) {
    if (criterion) assert.ok(ids.includes(criterion), `${rule}: ${criterion} has no row`);
  }
});

test("a note belongs to a rule, and every keyboard rule says how it reads a shadow root", () => {
  for (const id of Object.keys(coverage.ruleNotes)) assert.ok(Object.hasOwn(RULES, id), id);
  for (const id of Object.keys(RULES).filter((rule) => rule.startsWith("keyboard/"))) {
    assert.match(coverage.ruleNotes[id] ?? "", /shadow root is one stop on its host/, id);
  }
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `node --test test/docs.test.ts`
Expected: FAIL, `scripts/docs.ts` not found.

- [ ] **Step 3: Write `docs/coverage.json`** (Biome puts each entry on several lines in Step 5)

```json
{
  "criteria": [
    { "id": "1.1.1", "name": "Non-text Content", "level": "A", "status": "partly", "note": "That an image has a text alternative, not that it says the right thing." },
    { "id": "1.2.1", "name": "Audio-only and Video-only (Prerecorded)", "level": "A", "status": "not tested", "note": "The checklist assumes a site with no audio or video." },
    { "id": "1.2.2", "name": "Captions (Prerecorded)", "level": "A", "status": "partly", "note": "Only warns: axe asks for a look at a video without a captions track." },
    { "id": "1.2.3", "name": "Audio Description or Media Alternative (Prerecorded)", "level": "A", "status": "not tested", "note": "As for 1.2.1." },
    { "id": "1.2.4", "name": "Captions (Live)", "level": "AA", "status": "not tested", "note": "As for 1.2.1." },
    { "id": "1.2.5", "name": "Audio Description (Prerecorded)", "level": "AA", "status": "not tested", "note": "As for 1.2.1." },
    { "id": "1.3.1", "name": "Info and Relationships", "level": "A", "status": "partly", "note": "Lists, table headers and ARIA parents and children. Text that only looks like a heading, a list or a table is not found." },
    { "id": "1.3.2", "name": "Meaningful Sequence", "level": "A", "status": "manual", "note": "" },
    { "id": "1.3.3", "name": "Sensory Characteristics", "level": "A", "status": "manual", "note": "" },
    { "id": "1.3.4", "name": "Orientation", "level": "AA", "status": "manual", "note": "" },
    { "id": "1.3.5", "name": "Identify Input Purpose", "level": "AA", "status": "partly", "note": "That an `autocomplete` value is valid. `forms/autocomplete` asks for one on email, phone and password fields, and no rule asks for it on a name or an address." },
    { "id": "1.4.1", "name": "Use of Color", "level": "A", "status": "partly", "note": "Links in running text only. Color as the only signal in a chart, a status or a field is not found." },
    { "id": "1.4.2", "name": "Audio Control", "level": "A", "status": "partly", "note": "Only warns: axe asks for a look at sound that starts by itself." },
    { "id": "1.4.3", "name": "Contrast (Minimum)", "level": "AA", "status": "partly", "note": "The page as it loads, in every theme. Text on an image or a gradient gets a warning, and a hover state is not seen." },
    { "id": "1.4.4", "name": "Resize Text", "level": "AA", "status": "partly", "note": "That the viewport tag allows zoom. `layout/zoom-200` warns about content cut off at the size of 200 % zoom, which is not real zoom." },
    { "id": "1.4.5", "name": "Images of Text", "level": "AA", "status": "manual", "note": "" },
    { "id": "1.4.10", "name": "Reflow", "level": "AA", "status": "partly", "note": "At 320 px wide. Text cut off with an ellipsis or a line clamp is never counted, and tables, images, code blocks and toolbars only warn." },
    { "id": "1.4.11", "name": "Non-text Contrast", "level": "AA", "status": "manual", "note": "The focus ring's contrast included." },
    { "id": "1.4.12", "name": "Text Spacing", "level": "AA", "status": "partly", "note": "Content that is cut off with the spacing on. Text that overlaps with it on is not found." },
    { "id": "1.4.13", "name": "Content on Hover or Focus", "level": "AA", "status": "manual", "note": "" },
    { "id": "2.1.1", "name": "Keyboard", "level": "A", "status": "partly", "note": "Scroll areas and frames the keyboard cannot reach. A control that works only with a pointer is not found." },
    { "id": "2.1.2", "name": "No Keyboard Trap", "level": "A", "status": "automated", "note": "The page as it loads. A component that tells the user its own exit key fails too, although WCAG allows it. Not inside an iframe." },
    { "id": "2.1.4", "name": "Character Key Shortcuts", "level": "A", "status": "manual", "note": "" },
    { "id": "2.2.1", "name": "Timing Adjustable", "level": "A", "status": "partly", "note": "A timed refresh in a `meta` tag only. A session that runs out is not found." },
    { "id": "2.2.2", "name": "Pause, Stop, Hide", "level": "A", "status": "partly", "note": "`blink` and `marquee`. `motion/long` warns about long animations, and a canvas or an animation run by a script is not seen." },
    { "id": "2.3.1", "name": "Three Flashes or Below Threshold", "level": "A", "status": "manual", "note": "" },
    { "id": "2.4.1", "name": "Bypass Blocks", "level": "A", "status": "partly", "note": "Only warns, when a page has no heading, no main landmark and no skip link. `structure/main` and `keyboard/skip-link` are stricter." },
    { "id": "2.4.2", "name": "Page Titled", "level": "A", "status": "partly", "note": "That there is a title, not that it describes the page." },
    { "id": "2.4.3", "name": "Focus Order", "level": "A", "status": "manual", "note": "`keyboard/order` warns and the dialog rules come close. Whether the order makes sense is for a person." },
    { "id": "2.4.4", "name": "Link Purpose (In Context)", "level": "A", "status": "partly", "note": "That a link has a name, not that the name says where it goes." },
    { "id": "2.4.5", "name": "Multiple Ways", "level": "AA", "status": "manual", "note": "" },
    { "id": "2.4.6", "name": "Headings and Labels", "level": "AA", "status": "manual", "note": "" },
    { "id": "2.4.7", "name": "Focus Visible", "level": "AA", "status": "automated", "note": "The page as it loads. A field that draws an error when it loses focus can pass on that change alone. Not inside an iframe." },
    { "id": "2.4.11", "name": "Focus Not Obscured (Minimum)", "level": "AA", "status": "partly", "note": "Fixed and sticky content only, and none that ignores the pointer." },
    { "id": "2.5.1", "name": "Pointer Gestures", "level": "A", "status": "manual", "note": "" },
    { "id": "2.5.2", "name": "Pointer Cancellation", "level": "A", "status": "manual", "note": "" },
    { "id": "2.5.3", "name": "Label in Name", "level": "A", "status": "partly", "note": "Text in the page only. Text in an image is not read." },
    { "id": "2.5.4", "name": "Motion Actuation", "level": "A", "status": "not tested", "note": "The checklist assumes a site that does not react to the device being moved." },
    { "id": "2.5.7", "name": "Dragging Movements", "level": "AA", "status": "manual", "note": "" },
    { "id": "2.5.8", "name": "Target Size (Minimum)", "level": "AA", "status": "automated", "note": "At 1280 by 720. A target that something else partly covers may get a warning. `layout/target-44` asks for 44 px, at 320 px wide too." },
    { "id": "3.1.1", "name": "Language of Page", "level": "A", "status": "automated", "note": "Against the language the route is listed under, as the page loads. A switch on an open page is on the checklist." },
    { "id": "3.1.2", "name": "Language of Parts", "level": "AA", "status": "partly", "note": "That a `lang` value is valid. A quote in another language with no `lang` is not found." },
    { "id": "3.2.1", "name": "On Focus", "level": "A", "status": "manual", "note": "The keyboard walk stops with an error when focus alone leaves the page." },
    { "id": "3.2.2", "name": "On Input", "level": "A", "status": "manual", "note": "" },
    { "id": "3.2.3", "name": "Consistent Navigation", "level": "AA", "status": "manual", "note": "" },
    { "id": "3.2.4", "name": "Consistent Identification", "level": "AA", "status": "manual", "note": "" },
    { "id": "3.2.6", "name": "Consistent Help", "level": "A", "status": "manual", "note": "" },
    { "id": "3.3.1", "name": "Error Identification", "level": "A", "status": "manual", "note": "The `forms/error-*` rules check how an error is marked and tied to its field. Whether the text says what is wrong is for a person." },
    { "id": "3.3.2", "name": "Labels or Instructions", "level": "A", "status": "partly", "note": "Only warns, about a field with more than one label. A field with no label at all fails under 4.1.2." },
    { "id": "3.3.3", "name": "Error Suggestion", "level": "AA", "status": "manual", "note": "" },
    { "id": "3.3.4", "name": "Error Prevention (Legal, Financial, Data)", "level": "AA", "status": "manual", "note": "" },
    { "id": "3.3.7", "name": "Redundant Entry", "level": "A", "status": "manual", "note": "" },
    { "id": "3.3.8", "name": "Accessible Authentication (Minimum)", "level": "AA", "status": "manual", "note": "`forms/paste-blocked` finds a password field that refuses a paste." },
    { "id": "4.1.2", "name": "Name, Role, Value", "level": "A", "status": "partly", "note": "The page as it loads. A state that does not follow what the control does is not found." },
    { "id": "4.1.3", "name": "Status Messages", "level": "AA", "status": "partly", "note": "Only the messages a scenario asks about, with `expectAnnouncement()`." }
  ],
  "ruleNotes": {
    "structure/lang": "Read as the page loads.",
    "motion/reduced": "A canvas and an animation run by a script are not seen.",
    "motion/long": "A canvas and an animation run by a script are not seen.",
    "forms/autocomplete": "A field in a shadow root is not read.",
    "forms/paste-blocked": "A field in a shadow root is not read, and a handler that ignores events made by a script passes.",
    "layout/reflow": "An ellipsis and a line clamp are never counted.",
    "layout/text-spacing": "Text that overlaps with the spacing on is not found.",
    "layout/zoom-200": "The size of the page at that zoom, not real zoom.",
    "keyboard/focus-dropped": "Focus in a shadow root is one stop on its host.",
    "keyboard/trap": "Focus in a shadow root is one stop on its host. A trap that only forced colors make is not found.",
    "keyboard/positive-tabindex": "Focus in a shadow root is one stop on its host.",
    "keyboard/invisible-stop": "Focus in a shadow root is one stop on its host.",
    "keyboard/hidden-attribute": "Focus in a shadow root is one stop on its host.",
    "keyboard/order": "Focus in a shadow root is one stop on its host. Fixed and sticky stops are left out.",
    "keyboard/skip-link": "Focus in a shadow root is one stop on its host. A page without a skip link gets no finding.",
    "focus/not-visible": "The contrast of the ring is not measured, and a field that draws an error when it loses focus can pass.",
    "focus/faint": "The contrast of the ring is not measured.",
    "focus/forced-colors": "Chromium's emulation, not a real Windows contrast theme.",
    "focus/obscured": "Content that ignores the pointer, or sits in a closed shadow root, is not seen.",
    "focus/partly-obscured": "Content that ignores the pointer, or sits in a closed shadow root, is not seen.",
    "forms/error-unlinked": "A field tied to its hint alone passes."
  }
}
```

- [ ] **Step 4: Write `scripts/docs.ts`**

```ts
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { AXE_RULES } from "../src/axeRules.ts";
import { criterionOf, pinnedAxe } from "../src/checks/axe.ts";
import { plural, RULES, SCENARIO_RULES } from "../src/rules.ts";

// Writes docs/coverage.md from docs/coverage.json, the rule list and axe-core's
// own tags. "npm run docs" runs it, and test/docs.test.ts compares the file.
export interface Criterion {
  id: string;
  name: string;
  level: "A" | "AA";
  status: "automated" | "partly" | "manual" | "not tested";
  note: string;
}

interface Coverage {
  criteria: Criterion[];
  ruleNotes: Record<string, string>;
}

const docs = new URL("../docs/", import.meta.url);

export const coverage = JSON.parse(
  readFileSync(new URL("coverage.json", docs), "utf8"),
) as Coverage;

const axe = createRequire(import.meta.url)("axe-core") as typeof import("axe-core");
const rules: [id: string, rule: { label: string; criterion?: string; title: string }][] =
  Object.entries(RULES);

export const ownRulesFor = (criterion: string): string[] =>
  rules.filter(([, rule]) => rule.criterion === criterion).map(([id]) => id);

export const axeRulesFor = (criterion: string): string[] =>
  axe
    .getRules()
    .filter(({ ruleId }) => AXE_RULES.includes(ruleId))
    .filter(({ tags }) => criterionOf(tags)?.split(", ").includes(criterion))
    .map(({ ruleId }) => ruleId)
    .sort();

const LABELS: Record<string, string> = { wcag: "WCAG", house: "house rule", warning: "warning" };
const STATUS = { automated: "automated", partly: "partly automated" } as const;

const link = (id: string): string => `[\`${id}\`](rules.md#${id.replaceAll("/", "")})`;
const row = (...cells: string[]): string =>
  `|${cells.map((cell) => (cell === "" ? " |" : ` ${cell} |`)).join("")}`;

function checkedBy(id: string): string {
  const count = axeRulesFor(id).length;
  const fromAxe = count > 0 ? [`[axe, ${plural(count, "rule")}](#axe-rules-by-criterion)`] : [];
  return [...ownRulesFor(id).map(link), ...fromAxe].join(", ");
}

export function render(): string {
  const { criteria, ruleNotes } = coverage;
  const count = (status: Criterion["status"]): number =>
    criteria.filter((item) => item.status === status).length;
  return `${[
    "# Ward a11y coverage",
    "",
    "`npm run docs` writes this page from `coverage.json` and the rules, so a change goes there.",
    "",
    "A green run does not mean that a site meets WCAG. This page says what a run checks and what it leaves to a person.",
    "",
    "- **Automated:** the run fails when a listed route breaks it as the page loads, within the limits in the last column. What opens later is on the [manual checklist](manual-checklist.md).",
    "- **Partly automated:** a rule catches some of the ways to break it. Where it only warns, the last column says so.",
    "- **Manual:** no rule decides it. It is on the [manual checklist](manual-checklist.md).",
    "- **Not tested:** neither the run nor the checklist covers it.",
    "",
    "## WCAG 2.2, level A and AA",
    "",
    `Of ${criteria.length} criteria, ${count("automated")} are automated, ${count("partly")} partly automated, ${count("manual")} manual and ${count("not tested")} not tested.`,
    "",
    row("Criterion", "Level", "Status", "Checked by", "Limits"),
    row("---", "---", "---", "---", "---"),
    ...criteria.map((item) =>
      row(
        `${item.id} ${item.name}`,
        item.level,
        item.status === "partly" ? STATUS.partly : item.status,
        checkedBy(item.id),
        item.note,
      ),
    ),
    "",
    "## axe rules by criterion",
    "",
    `From axe-core ${pinnedAxe()}. A rule can count for more than one criterion.`,
    "",
    ...criteria
      .filter((item) => axeRulesFor(item.id).length > 0)
      .map(
        (item) =>
          `- **${item.id}:** ${axeRulesFor(item.id)
            .map((id) => `\`${id}\``)
            .join(", ")}`,
      ),
    "",
    "## The package's own rules",
    "",
    "An automated rule runs on every listed route. A partly automated one runs only in a scenario that calls its helper. A warning never fails the run.",
    "",
    row("Rule", "Label", "Status", "What it asks for", "Limits"),
    row("---", "---", "---", "---", "---"),
    ...rules.map(([id, rule]) =>
      row(
        link(id),
        LABELS[rule.label] ?? rule.label,
        SCENARIO_RULES.includes(id) ? STATUS.partly : STATUS.automated,
        rule.title,
        ruleNotes[id] ?? "",
      ),
    ),
  ].join("\n")}\n`;
}

if (import.meta.main) writeFileSync(new URL("coverage.md", docs), render());
```

In `package.json`, after `"prepack"`: `"docs": "node scripts/docs.ts",`.

- [ ] **Step 5: Write the page and run the tests**

Run: `npx biome check --write docs scripts test package.json && npm run docs && node --test test/docs.test.ts && npm run lint && npm run typecheck`
Expected: pass. `docs/coverage.md` says "Of 55 criteria, 4 are automated, 22 partly automated, 24 manual and 5 not tested."

- [ ] **Step 6: Commit**

```bash
git add docs scripts/docs.ts test/docs.test.ts package.json
git commit -m "Say for each WCAG criterion and rule what a run checks"
```

### Task 10: The README and the manual checklist

**Files:**
- Modify: `packages/a11y/README.md` (the whole file)
- Create: `packages/a11y/docs/manual-checklist.md`
- Test: `packages/a11y/test/docs.test.ts`

**Interfaces:**
- Consumes: `coverage` from Task 9, `read(name)` from Task 8.

The README is also the npm page, so its links are full addresses. It describes the package as published: it lands on `main` with Task 11, right before Task 12.

- [ ] **Step 1: Write the failing tests**, and add `existsSync` to the `node:fs` import

```ts
// What a run checks, it checks as the page loads, so those criteria are on the
// checklist too. Only the ones its introduction assumes away have no task.
test("every criterion is on the manual checklist, as a task or as one it assumes away", () => {
  const checklist = read("docs/manual-checklist.md");
  const intro = checklist.slice(0, checklist.indexOf("\n## "));
  for (const { id, status } of coverage.criteria) {
    const number = `\\b${id.replaceAll(".", "\\.")}\\b`;
    const task = new RegExp(`^- \\[ \\] .*${number}`, "m").test(checklist);
    assert.ok(task || (status !== "manual" && new RegExp(number).test(intro)), id);
  }
});

// npx fetches a command that is not installed, and in CI it does not ask. The
// name ward-a11y-merge is no package of mine, so anyone could take it.
test("the README runs the merge command installed and never fetched", () => {
  const readme = read("README.md");
  assert.ok(readme.includes("npm exec --no -- ward-a11y-merge"));
  assert.doesNotMatch(readme, /npx ward-a11y-merge/);
});

test("the README names every helper of the a11y fixture", () => {
  const source = read("src/scenario.ts");
  const fixture = source.slice(source.indexOf("export interface A11y {"));
  const helpers = [...fixture.slice(0, fixture.indexOf("\n}")).matchAll(/^ {2}(\w+)\(/gm)];
  assert.ok(helpers.length > 0);
  for (const [, name] of helpers) assert.ok(read("README.md").includes(`${name}(`), name);
});

test("the README's suite file is the one the consumer fixture runs", () => {
  assert.ok(read("README.md").includes(read("fixtures/consumer/e2e/a11y/suite.spec.ts")));
});

// npm shows the README without the repo around it, so a relative link breaks there.
test("the README links with full addresses, and no page links to a file that is not there", () => {
  const blob = "https://github.com/malinfossum/ward/blob/main/";
  const links = (name: string): string[] =>
    [...read(name).matchAll(/\]\(([^)#]+)/g)].map(([, target]) => target ?? "");
  for (const target of links("README.md")) {
    assert.match(target, /^https:\/\//);
    if (target.startsWith(blob)) {
      assert.ok(existsSync(join(packageRoot, "..", "..", target.slice(blob.length))), target);
    }
  }
  for (const page of ["coverage.md", "manual-checklist.md", "rules.md"]) {
    for (const target of links(`docs/${page}`)) {
      if (target.startsWith("https://")) continue;
      assert.ok(existsSync(join(packageRoot, "docs", target)), `${page}: ${target}`);
    }
  }
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `node --test test/docs.test.ts`
Expected: the five new tests FAIL.

- [ ] **Step 3: Write `docs/manual-checklist.md`**

````markdown
# Ward a11y manual checklist

What the suite leaves to a person. Go through it before a release that changes the interface, on the production build, with test data. The numbers are WCAG 2.2 criteria, and [coverage.md](coverage.md) says what a run has checked already.

It assumes a site with no audio or video that does not react to the device being moved. A site with audio or video needs 1.2.1, 1.2.2, 1.2.3, 1.2.4, 1.2.5 and 1.4.2 as well, and one that reacts to movement needs 2.5.4.

## Keyboard and pointer

- [ ] Everything a pointer can do, the keyboard can do too, hover menus and drag included. (2.1.1)
- [ ] The Tab order makes sense on each kind of page, and after something opens or closes. (2.4.3)
- [ ] Open each menu, dialog, picker and accordion with the keyboard: Tab gets out again, each stop shows its focus, and nothing covers it. (2.1.2, 2.4.7, 2.4.11)
- [ ] A menu or another block that is repeated on every page can be skipped. (2.4.1)
- [ ] Focus alone never opens, submits or moves anything. (3.2.1)
- [ ] Changing a field or a select does not load a page or move focus without a word about it first. (3.2.2)
- [ ] What shows on hover or focus stays while the pointer is on it, and Escape closes it. (1.4.13)
- [ ] A shortcut with one letter or sign can be turned off or changed, or works only while its control has focus. (2.1.4)
- [ ] A swipe, a pinch or a path has a plain click that does the same. (2.5.1)
- [ ] A press takes effect when the button is released, and sliding off it cancels. (2.5.2)
- [ ] Whatever is dragged can also be moved with single clicks. (2.5.7)
- [ ] Targets that show only after an action are at least 24 by 24 px, or have that much space around them. (2.5.8)

## Seeing

- [ ] Icons, borders of fields, chart parts and the focus ring have a contrast of at least 3:1 with what is beside them. (1.4.11)
- [ ] Text over an image or a gradient, and text in a hover, focus or error state, has a contrast of at least 4.5:1, or 3:1 when it is large. (1.4.3)
- [ ] Color is never the only signal: look at errors, links, charts and states in grayscale. (1.4.1)
- [ ] No picture shows text that could be real text, logos aside. (1.4.5)
- [ ] Nothing flashes more than three times in a second. (2.3.1)
- [ ] The page works upright and sideways on a phone. (1.3.4)
- [ ] At 200 % and 400 % zoom in a real browser, nothing is lost and text does not overlap. (1.4.4, 1.4.10)
- [ ] With text spacing from a bookmarklet, no text overlaps. (1.4.12)
- [ ] In a Windows contrast theme, icons, selected states and the focus ring still show.
- [ ] Movement by a script or on a canvas stops with reduced motion on, and can be paused. (2.2.2)

## Meaning

- [ ] The source order reads right with the CSS turned off. (1.3.2)
- [ ] No instruction rests on shape, size, place or sound alone, such as "the button on the right". (1.3.3)
- [ ] Alt texts, titles and link texts say the right thing. (1.1.1, 2.4.2, 2.4.4)
- [ ] Headings and labels describe what they belong to. (2.4.6)
- [ ] The name of a control holds the text shown on it, text in an image too. (2.5.3)
- [ ] A page can be found in more than one way, such as a menu and a search. (2.4.5)
- [ ] Menus come in the same order on every page. (3.2.3)
- [ ] The same function has the same name and icon everywhere. (3.2.4)
- [ ] Help or contact sits in the same place on every page that has it. (3.2.6)
- [ ] The language switch changes `<html lang>` on the open page, and a quote in another language has its own `lang`. (3.1.1, 3.1.2)

## Forms and sign-in

- [ ] An error says in text which field is wrong and what is wrong with it. (3.3.1)
- [ ] It also says how to fix it, when that is known. (3.3.3)
- [ ] A field that needs a format or is required says so before it is filled in. (3.3.2)
- [ ] A legal, financial or data-changing step can be undone, checked or confirmed. (3.3.4)
- [ ] Nobody has to give the same information twice in one process. (3.3.7)
- [ ] Fields for the user's own name, address and the like have the right `autocomplete`. (1.3.5)
- [ ] Sign-in needs no memory test or puzzle: paste, a password manager or a passkey works. (3.3.8)
- [ ] A session that runs out warns first and can be extended. (2.2.1)

## With NVDA

In Firefox or Chrome on Windows, with the speech viewer on (NVDA menu, Tools).

- [ ] Reading with the down arrow gives the page in order, with nothing hidden read and nothing shown left out. (1.3.2)
- [ ] H and D jump through headings and landmarks that make sense as an outline. (1.3.1, 2.4.6)
- [ ] Each control says its name, its role and its state, and the state follows when it changes. (4.1.2)
- [ ] A dialog says its name when it opens, and the opener is read when it closes.
- [ ] A refused form reads the summary, and each field reads its error. (3.3.1)
- [ ] A route change reads the new heading, once.
- [ ] Each status message is read once, whole, and does not cut off something more important. (4.1.3)
- [ ] A message that shows because a class changed on text already in the region is read. The suite counts it as announced, and I have not heard it in NVDA yet.
````

- [ ] **Step 4: Write `README.md`**

````markdown
# Ward a11y

Accessibility checks for a website, as one Playwright suite: `@malinfossum/ward-a11y`.

It opens every route in every theme and language and runs axe, a keyboard walk and checks for focus, reflow, text spacing, target size, motion and structure. Short scenarios cover what a page load cannot reach: dialogs, forms, route changes and status messages.

I built it for my own repos, so its house rules are stricter than WCAG. A green run does not mean that a site meets WCAG. The [coverage table](https://github.com/malinfossum/ward/blob/main/packages/a11y/docs/coverage.md) says what is checked, criterion by criterion, and what is not.

---

## Quick start

You need Node 24 or newer, a production build in a folder, and a `preview` script that serves it on port 4173, as `vite preview` does.

```bash
npm install --save-dev @malinfossum/ward-a11y @playwright/test
npx playwright install --only-shell chromium
```

`playwright.a11y.config.ts`:

```ts
import { defineA11yConfig } from "@malinfossum/ward-a11y";

export default defineA11yConfig({
  build: "dist",
  themes: ["dark", "light"],
  languages: {
    nb: { routes: ["/", "/about"] },
    en: { routes: ["/en/", "/en/about"] },
  },
});
```

`e2e/a11y/suite.spec.ts`:

```ts
import { defineSuite, test } from "@malinfossum/ward-a11y";

defineSuite((title, body) => test(title, body));
```

The script in `package.json`:

```json
"test:a11y": "playwright test -c playwright.a11y.config.ts"
```

Then:

1. Add `a11y-results/` and `a11y-report/` to `.gitignore`.
2. Add `testIgnore: "**/a11y/**"` to your other Playwright config, if you have one.
3. Run `npm run build` and `npm run test:a11y`.

---

## Config

| Option | What it is |
| --- | --- |
| `build` | The folder of the production build. Every `.html` page in it must be a listed route, or the run fails. |
| `themes` | The themes. Each is written to `localStorage` under `theme` before the page loads, and `<html data-theme>` must follow. The first one is the primary theme. |
| `languages` | The routes of each language, by its code: `nb` accepts `<html lang="nb">` and `nb-NO`. |
| `languages.*.storage` | Keys for `localStorage`, for a site that keeps its language there: `en: { routes: ["/"], storage: { lang: "en" } }`. |
| `ready` | Optional. A selector that shows when the page has loaded, for all routes or per route. |
| `notFound` | Optional. A selector that only the not-found view renders. A listed route that shows it fails. |

A route has 120 s. Nothing is retried. With `CI` set, a filtered run fails, since it checked only a part.

A long run can be split across machines. In a repo that uses Ward's workflow, that is the input `a11y-parts`. Elsewhere, set `WARD_A11Y_SHARD=1/4` to `4/4` on four machines, and gather the files from each one's `a11y-results/.run/` in that same folder on one machine, with the repo checked out and `npm ci` run. Then run `npm exec --no -- ward-a11y-merge` beside the config. The folder is hidden, so an upload must be told to include hidden files.

---

## Scenarios

A scenario is a test in `e2e/a11y/`, with the fixture `a11y`. It runs in the primary theme, once per language.

```ts
import { test } from "@malinfossum/ward-a11y";

const save: Record<string, string> = { nb: "Lagre filter", en: "Save filter" };

test("saving a filter announces the result", async ({ page, a11y }) => {
  await page.goto(a11y.route({ nb: "/sok", en: "/en/search" }));
  await a11y.expectAnnouncement({ nb: "Filter lagret", en: "Filter saved" }, async () => {
    await page.getByRole("button", { name: save[a11y.lang] }).click();
  });
});
```

| Helper | What it checks |
| --- | --- |
| `audit(scope?)` | axe and the 44 px targets on the page as it is now, or on one element |
| `auditDialog(open)` | A modal dialog: focus in, Tab, axe, Escape, and focus back to the opener |
| `expectAnnouncement(text, action)` | The action announces exactly this text, once |
| `expectNoAnnouncement(action)` | Nothing is announced until 500 ms after the action |
| `expectRouteChange(action)` | The URL changes, and focus lands on the new page's `h1` |
| `expectFormErrors(submit)` | Each field with an error is marked and tied to a text, and focus lands on a summary that links to it |

`a11y.lang` and `a11y.theme` are the ones the test runs in, and `a11y.route()` picks the route for the language. All but `audit()` and `expectNoAnnouncement()` take `{ timeout }` as the last argument, 5 s by default.

- **A slow save:** wait for the answer inside `expectNoAnnouncement()`, for example with `page.waitForResponse()`. One that comes more than 500 ms after the action is not seen.
- **Test data only:** a report can hold page text and screenshots, and anyone signed in to GitHub can download the artifacts of a public repo.

---

## Findings

| Label | Fails the run | Can be listed in the baseline |
| --- | --- | --- |
| WCAG | yes | yes |
| house rule | yes | yes |
| warning | no | no |

A failed run prints each finding with its element and a link to its [help text](https://github.com/malinfossum/ward/blob/main/packages/a11y/docs/rules.md). The full report is in `a11y-report/`.

A defect you cannot fix today goes in `a11y-baseline.json`, beside the config:

```json
{
  "entries": [
    {
      "where": "/search",
      "rule": "layout/target-44",
      "target": "#filter-reset",
      "reason": "Comes from the map widget, replaced in the search redesign",
      "issue": "https://github.com/malinfossum/example/issues/12",
      "expires": "2027-02-15"
    }
  ]
}
```

`where` is the route, or the title of the scenario. The run prints an entry ready to paste. You fill in `reason`, `issue` and `expires`, which is at most 90 days ahead. An entry warns from 14 days before it expires. The run fails on an expired entry, and on one that matches no finding any more.

---

## What it does not test

The [manual checklist](https://github.com/malinfossum/ward/blob/main/packages/a11y/docs/manual-checklist.md) covers most of this, with NVDA.

- **Places it does not look:** iframes, a second page or popup a scenario opens, closed shadow roots, and routes in the client router that you did not list. The keyboard walk counts a shadow root as one stop on its host. Form fields inside one are not read.
- **Browsers and settings:** Firefox, WebKit, real zoom and real Windows contrast themes. A keyboard trap, an order problem or covered focus that exists only in forced colors is not found, nor are selected states there.
- **Keyboard and pointer:** controls that work only with a pointer, whether the focus order makes sense, focus moved by a handler that waits longer than `setTimeout(0)`, drag without another way, and single-key shortcuts.
- **What is seen:** non-text contrast, the focus ring's included, color as the only signal, a canvas, and animation run by a script. A field that draws an error when it loses focus can pass the focus check. Content that ignores the pointer can cover a focused element unseen.
- **Meaning:** whether an alt text, a title or an error message says the right thing, asking for the same information twice, time limits, and the language switch on an open page.
- **What a screen reader says:** the helpers check what the page hands to it. Order, interruption and wording need NVDA and a person.
- **WCAG 4.1.1 Parsing:** WCAG 2.2 removed it, and WCAG 2.1 now says it is [always satisfied](https://www.w3.org/TR/WCAG21/#parsing) for HTML. The Norwegian regulation [still lists it](https://www.uutilsynet.no/wcag-standarden/411-parsing-oppdeling-niva/120), and the authority says to [meet it until further notice](https://www.uutilsynet.no/fremtidig-regelverk/status-nyere-versjoner-av-wcag/1868) (all read 28.12.2026).

Next: a test with a real screen reader, and the same standard for WPF apps.

---

## License

MIT. The checks run [axe-core](https://github.com/dequelabs/axe-core), which is licensed under MPL-2.0 and installed as a dependency.

Contributions to this package are licensed under MIT.
````

- [ ] **Step 5: Run the tests and lint**

Run: `npm test && npm run lint && npm run typecheck`
Expected: pass.

- [ ] **Step 6: Commit**

```bash
git add README.md docs/manual-checklist.md test/docs.test.ts
git commit -m "Write the README npm shows and the checklist for what a run cannot see"
```

### Task 11: Review and the pull request

- [ ] **Step 1:** Run every suite: root `npm test`, `npm run lint`, `npm run test:fixtures`, `npm run test:pins`; in `packages/a11y` `npm run lint`, `npm run typecheck`, `npm test`, `npm run test:e2e`, `npm run test:a11y`. The two folders do not share state, so they run side by side; `test:e2e` and `test:a11y` both use fixed ports, so those two run one after the other.
- [ ] **Step 2:** Read the dependencies for usage data before the first install in another repo. Checked 28.12.2026 with a search for network calls in the pinned versions: `@axe-core/playwright`, `pixelmatch` and `pngjs` have none and none has an install script. `axe-core` has one `XMLHttpRequest`, which reads a stylesheet the page under test already links. Left to read: the match for "telemetry", "analytics" or "sendBeacon" in `playwright-core/lib/coreBundle.js` (`grep -nioE '.{0,80}(telemetry|analytics|sendBeacon).{0,80}'`). Anything that sends data is a stop and a question to me. Write the result under "Not proven yet" in the spec.
- [ ] **Step 3:** `/code-review xhigh` (the change touches CI and publishing), fix, then the PR with its `## Review` section. Merge on my yes, as a merge commit.

### Task 12: The first version, by hand

I do the steps marked **me**. Nothing here can be undone in practice, so each waits for the one before.

- [ ] **Step 1: The environment, before anything can use it.** GitHub creates a missing environment without protection the first time a job names it.

```bash
gh api -X PUT repos/malinfossum/ward/environments/npm-stage --input - <<'JSON'
{"deployment_branch_policy":{"protected_branches":false,"custom_branch_policies":true}}
JSON
gh api -X POST repos/malinfossum/ward/environments/npm-stage/deployment-branch-policies -f name=main -f type=branch
gh api repos/malinfossum/ward/environments/npm-stage/deployment-branch-policies --jq '[.branch_policies[].name]'
```

Expected: `["main"]`.

- [ ] **Step 2 (me):** On npmjs.com, Account: two-factor authentication is on for authorization and publishing.
- [ ] **Step 3:** The merge commit is green on its own. Ward does not require a branch to be up to date, so it can differ from what the pull request tested: `gh run list --repo malinfossum/ward --workflow ward.yml --commit <merge sha> --json event,status,conclusion` shows the `push` run as `success`. Running: wait. Red: stop. Then, from a fresh clone of `main` at that commit: `git status --porcelain` prints nothing, then in `packages/a11y` `npm ci` and `npm pack --dry-run`. I read the file list: `dist/`, `README.md`, `LICENSE`, `package.json`.
- [ ] **Step 4 (me):** `npm login` if needed, then `npm publish` in that folder, and the 2FA prompt. Version `0.1.0`, no provenance.
- [ ] **Step 5:** `npm view @malinfossum/ward-a11y version dist.shasum` answers `0.1.0`.

The trusted publisher waits for Task 13. It expires after two days unless it is used, and using it takes a version that is not published yet.

### Task 13: The published package, in parts, through the real gate

A second pull request, on `feat/a11y-published`. It is what proves Task 5 and what the first staged version ships.

**Files:**
- Create: `fixtures/node-a11y-parts/` (`package.json`, `package-lock.json`, `ok.test.js`, `serve.mjs`, `playwright.a11y.config.ts`, `e2e/a11y/suite.spec.ts`, `site/`)
- Modify: `.github/workflows/ward.yml`, `tools/workflows.test.mjs`, `packages/a11y/package.json` and its lock (version `0.1.1`), `README.md` (the node row), `docs/project-note.md` line 74, `docs/development.md` line 36

- [ ] **Step 1: The fixture.** Copy `site/`, `playwright.a11y.config.ts` and `e2e/a11y/suite.spec.ts` from `packages/a11y/fixtures/consumer/`, `serve.mjs` from `packages/a11y/fixtures/`, `ok.test.js` from `fixtures/node-ok/`. `package.json`:

```json
{
  "name": "node-a11y-parts",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "scripts": {
    "lint": "node -e \"process.exitCode = 0\"",
    "test": "node --test ok.test.js",
    "preview": "node serve.mjs site 4173",
    "test:a11y": "playwright test -c playwright.a11y.config.ts"
  },
  "devDependencies": {
    "@malinfossum/ward-a11y": "0.1.0",
    "@playwright/test": "1.65.2"
  }
}
```

Run `npm install --min-release-age-exclude=@malinfossum/ward-a11y` in it for the lockfile. My npm refuses a version younger than 3 days, and the flag lets this one package through, for this one command. Never `--min-release-age=0`, which would let every package through. `npm config get min-release-age` still says 3 afterwards. Then `npm run test:a11y`: green, installed from npm.

- [ ] **Step 2: The caller, test first.** In `tools/workflows.test.mjs`:

```js
test("Ward runs a split accessibility suite with the published package", () => {
  const job = jobsOf(".github/workflows/ward.yml").find((item) => item.name === "ward-a11y-parts");
  assert.ok(job, "no ward-a11y-parts job in ward.yml");
  assert.match(job.body, /uses: \.\/\.github\/workflows\/ci\.yml/);
  assert.match(job.body, /node: fixtures\/node-a11y-parts/);
  assert.match(job.body, /a11y: strict/);
  assert.match(job.body, /a11y-parts: 2/);
});
```

In `ward.yml` after `ward-a11y`:

```yaml
  # The split run, with the package as npm serves it: two parts and a merge.
  ward-a11y-parts:
    uses: ./.github/workflows/ci.yml
    with:
      node: fixtures/node-a11y-parts
      a11y: strict
      a11y-parts: 2
```

The fixture gets no Dependabot block here: a bump could merge with `ward-a11y-parts / gate` red until that check is required. Step 10 adds it.

- [ ] **Step 3: Prove the red path once, on the branch.** Push a commit with a stale entry in the fixture's `a11y-baseline.json`. Expected: both parts green, `a11y-merge` red with "matches no finding", `ward-a11y-parts / gate` red. Then re-run only the failed jobs: `a11y-merge` finds the records again. Then re-run part 1 alone (`gh run rerun --job <id>`): its upload replaces the old records instead of failing on the name, and the merge runs after it. Drop the commit. Then a lost part: push a commit that puts `- run: exit 1` with `if: matrix.part == 2` before Install in `a11y-part`. Expected: part 1 green, `a11y-merge` red with "Part 2 of 2 left no records", the gate red. Drop that commit too. The links to both runs go in the pull request's `## Review` section.
- [ ] **Step 4:** Docs: the README's node row and `docs/development.md` say the package is on npm, `docs/project-note.md` no longer says it is what I build next. Version `0.1.1` in `packages/a11y`.
- [ ] **Step 5:** `/code-review xhigh`, PR, green, merge on my yes. Add `ward-a11y-parts / gate` to the required checks on Ward's `main`.
- [ ] **Step 6 (me):** the trusted publisher, stage only, then dispatch and approve (Step 7) the same day. A new publisher expires after two days without a successful publish, and npm does not say whether a staged version counts:

```bash
npm trust github @malinfossum/ward-a11y --file publish-a11y.yml --repo malinfossum/ward --env npm-stage --allow-stage-publish
gh workflow run publish-a11y.yml --ref main
```

- [ ] **Step 7 (me):** On npmjs.com compare the staged version's shasum with the one in the run's summary. Download it with `npm stage download <stage-id>` into an empty folder and read the file list: `dist/`, `README.md`, `LICENSE`, `package.json`. Then approve with 2FA. `npm trust list @malinfossum/ward-a11y` still shows the publisher. In the package's settings choose "Require two-factor authentication and disallow tokens".
- [ ] **Step 8:** `npm view @malinfossum/ward-a11y@0.1.1 dist.attestations` shows provenance. If the tokenless route fails for this repo (npm/cli#9969), reject the staged version and publish by hand as in Task 12, and write that in the spec. Write the answers to the three open questions about staging under "Not proven yet" there as well.
- [ ] **Step 9:** Ask me for the Ward release that carries `a11y-parts`, `v1.13.0`, with the `v1` tag moved.
- [ ] **Step 10:** Run the command from Task 7 Step 3 and see `ward-a11y-parts / gate` in the list. Only then, in a small pull request of its own, add `/fixtures/node-a11y-parts` to `.github/dependabot.yml` as an npm block with the `a11y` group from the template.

> Stress-tested 2026-12-28 (skill f9d7844): 11 applied, 2 adapted, 0 decided by me.
