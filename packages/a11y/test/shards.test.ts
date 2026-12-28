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
