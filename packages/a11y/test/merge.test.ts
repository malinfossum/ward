import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { entryKey } from "../src/baseline.ts";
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
  status: "passed",
  repeat: 0,
});

function merge(fill: (dir: string) => void, ci = "1") {
  const dir = mkdtempSync(join(tmpdir(), "ward-merge-"));
  try {
    fill(dir);
    const summary = join(dir, "summary.md");
    const env = { ...process.env, CI: ci, GITHUB_ACTIONS: "", GITHUB_STEP_SUMMARY: summary };
    const result = spawnSync(process.execPath, [join(packageRoot, "src", "merge.ts")], {
      cwd: dir,
      encoding: "utf8",
      env,
    });
    return {
      status: result.status,
      output: `${result.stdout}\n${result.stderr}`,
      summary: existsSync(summary) ? readFileSync(summary, "utf8") : "",
      kept: existsSync(join(dir, "a11y-results", ".run", "1.part")),
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const part = (dir: string, current: number, filters: string[] = []): void =>
  writePart(dir, { current, total: 2, expected, filters });

test("two parts that cover every route merge into a green run", () => {
  const { status, output, summary, kept } = merge((dir) => {
    writeRecord(dir, record("/", "Forside"));
    writeRecord(dir, record("/about", "Om"));
    part(dir, 1);
    part(dir, 2);
  });
  assert.equal(status, 0, output);
  assert.match(output, /2 parts merged/);
  assert.equal(summary, "");
  // Left behind, they would stand in for a lost part of the next run.
  assert.equal(kept, false);
});

test("a test that failed in its own part makes the merge red too", () => {
  const { status, output } = merge((dir) => {
    writeRecord(dir, { ...record("/", "Forside"), status: "failed", threw: true });
    writeRecord(dir, record("/about", "Om"));
    part(dir, 1);
    part(dir, 2);
  });
  assert.equal(status, 1, output);
  assert.match(output, /1 test failed in its own part\. The first is \/ in dark-nb\./);
  assert.doesNotMatch(output, /parts merged/);
});

test("a test whose worker died makes the merge red", () => {
  const { status, output } = merge((dir) => {
    const { status: _, ...died } = record("/", "Forside");
    writeRecord(dir, { ...died, finished: false });
    writeRecord(dir, record("/about", "Om"));
    part(dir, 1);
    part(dir, 2);
  });
  assert.equal(status, 1, output);
  assert.match(output, /1 test failed in its own part/);
});

test("a test the suite file hid is blamed on the suite file, not on its part", () => {
  const { status, output } = merge((dir) => {
    const { status: _, ...unguarded } = record("/", "Forside");
    writeRecord(dir, { ...unguarded, guarded: false });
    writeRecord(dir, { ...record("/about", "Om"), status: "failed", expectedStatus: "failed" });
    part(dir, 1);
    part(dir, 2);
  });
  assert.equal(status, 1, output);
  assert.match(output, /1 route test ran outside the package's test/);
  assert.match(output, /1 route test ran marked as expected to fail/);
  assert.doesNotMatch(output, /failed in/);
});

test("a merge judges the whole run without CI set too, and keeps the records", () => {
  const { status, output, kept } = merge((dir) => {
    writeRecord(dir, record("/", "Forside"));
    part(dir, 1);
    part(dir, 2);
  }, "");
  assert.equal(status, 1, output);
  assert.match(output, /This run is incomplete: 1 of 2 route tests ran/);
  assert.equal(kept, true);
});

test("a record that was cut off is named, and the merge is red without a stack trace", () => {
  const { status, output, summary, kept } = merge((dir) => {
    writeRecord(dir, record("/", "Forside"));
    part(dir, 1);
    part(dir, 2);
    writeFileSync(join(dir, "a11y-results", ".run", "cut.json"), '{"project":"dark');
  });
  assert.equal(status, 1, output);
  assert.match(output, /The file cut\.json in a11y-results\/\.run\/ is cut off/);
  assert.doesNotMatch(output, /SyntaxError|at JSON\.parse/);
  assert.match(summary, /The merged run failed/);
  assert.equal(kept, true);
});

test("a red merge says so in the job summary and keeps the records", () => {
  const { status, summary, kept } = merge((dir) => {
    writeRecord(dir, record("/", "Same"));
    writeRecord(dir, record("/about", "Same"));
    part(dir, 1);
    part(dir, 2);
  });
  assert.equal(status, 1);
  assert.match(summary, /The merged run failed\. See the log and the annotations\./);
  assert.equal(kept, true);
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

// Each part's setup refuses such a file. The merge can run later, or beside
// another checkout, and it has no setup.
test("a baseline the merge cannot use is red, and the records stay", () => {
  const expired = {
    where: "/about",
    rule: "structure/one-h1",
    target: "html",
    reason: "r",
    issue: "https://github.com/malinfossum/example/issues/1",
    expires: "2026-01-01",
  };
  for (const [text, why] of [
    ["{", /a11y-baseline\.json is not valid JSON/],
    [JSON.stringify({ entries: [expired] }), /expired on 2026-01-01/],
  ] as const) {
    const { status, output, kept } = merge((dir) => {
      writeRecord(dir, record("/", "Forside"));
      writeRecord(dir, { ...record("/about", "Om"), matched: [entryKey(expired)] });
      part(dir, 1);
      part(dir, 2);
      writeFileSync(join(dir, "a11y-baseline.json"), text);
    });
    assert.equal(status, 1, output);
    assert.match(output, why);
    assert.doesNotMatch(output, /parts merged/);
    assert.equal(kept, true);
  }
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
