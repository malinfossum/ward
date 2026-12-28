import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { type RunRecord, readRecords, updateRecord, writeRecord } from "../src/records.ts";

const record = (over: Partial<RunRecord> = {}): RunRecord => ({
  project: "dark-nb",
  where: "/about",
  failing: [],
  known: [],
  warnings: [],
  doubled: [],
  lang: "nb",
  title: "",
  matched: [],
  ran: [],
  finished: false,
  guarded: true,
  threw: false,
  repeat: 0,
  ...over,
});

test("updateRecord changes the named fields of the record for that project and route", () => {
  const dir = mkdtempSync(join(tmpdir(), "ward-a11y-records-"));
  try {
    writeRecord(dir, record());
    writeRecord(dir, record({ project: "light-nb" }));
    updateRecord(
      { configDir: dir, project: "dark-nb", where: "/about", repeat: 0 },
      { threw: true },
    );
    updateRecord(
      { configDir: dir, project: "dark-nb", where: "/about", repeat: 0 },
      { status: "passed" },
    );
    const byProject = Object.fromEntries(readRecords(dir).map((run) => [run.project, run]));
    assert.deepEqual(byProject["dark-nb"], record({ threw: true, status: "passed" }));
    assert.deepEqual(byProject["light-nb"], record({ project: "light-nb" }));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("updateRecord for a route that wrote no record does nothing", () => {
  const dir = mkdtempSync(join(tmpdir(), "ward-a11y-records-"));
  try {
    updateRecord(
      { configDir: dir, project: "dark-nb", where: "/gone", repeat: 0 },
      { threw: true },
    );
    assert.deepEqual(readRecords(dir), []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// U+2028 stands in for a line break, which Windows does not allow in a name.
test("the name of a file that was cut off is printed on one line", () => {
  const dir = mkdtempSync(join(tmpdir(), "ward-a11y-records-"));
  try {
    mkdirSync(join(dir, "a11y-results", ".run"), { recursive: true });
    writeFileSync(join(dir, "a11y-results", ".run", "x\u2028y.json"), "{");
    assert.throws(() => readRecords(dir), /The file x y\.json in /);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("each repeat of a route keeps its own record, and an update reaches its repeat only", () => {
  const dir = mkdtempSync(join(tmpdir(), "ward-a11y-records-"));
  try {
    writeRecord(dir, record({ repeat: 0 }));
    writeRecord(dir, record({ repeat: 1 }));
    updateRecord(
      { configDir: dir, project: "dark-nb", where: "/about", repeat: 0 },
      { threw: true },
    );
    const byRepeat = Object.fromEntries(readRecords(dir).map((run) => [run.repeat, run]));
    assert.equal(readRecords(dir).length, 2);
    assert.deepEqual(byRepeat[0], record({ repeat: 0, threw: true }));
    assert.deepEqual(byRepeat[1], record({ repeat: 1 }));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
