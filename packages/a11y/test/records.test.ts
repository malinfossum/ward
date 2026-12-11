import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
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
  ...over,
});

test("updateRecord changes the named fields of the record for that project and route", () => {
  const dir = mkdtempSync(join(tmpdir(), "ward-a11y-records-"));
  try {
    writeRecord(dir, record());
    writeRecord(dir, record({ project: "light-nb" }));
    updateRecord(dir, "dark-nb", "/about", { threw: true });
    updateRecord(dir, "dark-nb", "/about", { status: "passed" });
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
    updateRecord(dir, "dark-nb", "/gone", { threw: true });
    assert.deepEqual(readRecords(dir), []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
