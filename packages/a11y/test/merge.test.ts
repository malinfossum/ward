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
