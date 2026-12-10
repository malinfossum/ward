import assert from "node:assert/strict";
import { test } from "node:test";
import {
  type BaselineEntry,
  checkBaseline,
  entryKey,
  matchFindings,
  pasteReady,
  staleEntries,
  utcDay,
} from "../src/baseline.ts";
import { finding } from "../src/rules.ts";

const TODAY = "2026-12-03";

const entry = (over: Partial<BaselineEntry> = {}): BaselineEntry => ({
  where: "/search",
  rule: "structure/one-h1",
  target: "main > h1:nth-of-type(2)",
  reason: "Comes from the map widget, replaced in the search redesign",
  issue: "https://github.com/malinfossum/example/issues/12",
  expires: "2027-01-15",
  ...over,
});

const file = (...entries: unknown[]): string => JSON.stringify({ entries });

test("no file means no entries and no errors", () => {
  assert.deepEqual(checkBaseline(null, TODAY), { entries: [], errors: [], warnings: [] });
});

test("a complete entry inside its dates is accepted without a word", () => {
  const result = checkBaseline(file(entry()), TODAY);
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.warnings, []);
  assert.deepEqual(result.entries, [entry()]);
});

test("an entry is valid through its expires date in UTC and expired the day after", () => {
  assert.deepEqual(checkBaseline(file(entry({ expires: TODAY })), TODAY).errors, []);
  const [error] = checkBaseline(file(entry({ expires: "2026-12-02" })), TODAY).errors;
  assert.match(error ?? "", /expired on 2026-12-02/);
});

test("from 14 days before the date the entry gets a warning, and not a day earlier", () => {
  assert.equal(checkBaseline(file(entry({ expires: "2026-12-18" })), TODAY).warnings.length, 0);
  const [warning] = checkBaseline(file(entry({ expires: "2026-12-17" })), TODAY).warnings;
  assert.match(warning ?? "", /expires in 14 days \(2026-12-17\)/);
  assert.equal(checkBaseline(file(entry({ expires: TODAY })), TODAY).warnings.length, 1);
});

test("a warning one day out says 1 day", () => {
  const [warning] = checkBaseline(file(entry({ expires: "2026-12-04" })), TODAY).warnings;
  assert.match(warning ?? "", /expires in 1 day \(2026-12-04\)/);
});

test("an expiry more than 90 days ahead is refused, 90 exactly is fine", () => {
  assert.deepEqual(checkBaseline(file(entry({ expires: "2027-03-03" })), TODAY).errors, []);
  const [error] = checkBaseline(file(entry({ expires: "2027-03-04" })), TODAY).errors;
  assert.match(error ?? "", /more than 90 days ahead/);
  assert.match(error ?? "", /2027-03-03/);
});

test("a date in my own format or a date that does not exist names the format it wants", () => {
  for (const expires of ["15.02.2027", "2027-02-30", "2027-13-01", "2027-2-5", ""]) {
    const { errors } = checkBaseline(file(entry({ expires })), TODAY);
    assert.equal(errors.length, 1, expires);
    assert.match(errors[0] ?? "", /YYYY-MM-DD/, expires);
    assert.doesNotMatch(errors[0] ?? "", /expired/, expires);
  }
});

test("an empty reason and an issue that is not an issue URL are both named", () => {
  const { errors } = checkBaseline(file(entry({ reason: "  ", issue: "see the board" })), TODAY);
  assert.equal(errors.length, 2);
  assert.match(errors[0] ?? "", /reason is empty/);
  assert.match(errors[1] ?? "", /issue must be an issue URL/);
  const pull = "https://github.com/malinfossum/example/pull/12";
  assert.equal(checkBaseline(file(entry({ issue: pull })), TODAY).errors.length, 1);
});

test("a run error and an unknown rule cannot be listed", () => {
  for (const rule of ["suite/not-ready", "structure/renamed"]) {
    const [error] = checkBaseline(file(entry({ rule })), TODAY).errors;
    assert.match(error ?? "", /cannot be listed/, rule);
  }
});

test("two entries for the same where, rule and target are a duplicate, whatever form the route takes", () => {
  const { errors } = checkBaseline(file(entry(), entry({ where: "/search/" })), TODAY);
  assert.equal(errors.length, 1);
  assert.match(errors[0] ?? "", /Entry 2/);
  assert.match(errors[0] ?? "", /same where, rule and target/);
});

test("a file in the wrong shape gives readable errors and never throws", () => {
  assert.match(checkBaseline("{ not json", TODAY).errors[0] ?? "", /not valid JSON/);
  assert.match(checkBaseline("[]", TODAY).errors[0] ?? "", /"entries" array/);
  assert.match(checkBaseline("null", TODAY).errors[0] ?? "", /"entries" array/);
  assert.match(checkBaseline('{"entries":{}}', TODAY).errors[0] ?? "", /"entries" array/);
  assert.match(checkBaseline(file("text"), TODAY).errors[0] ?? "", /Entry 1 is not an object/);
  const numbered = checkBaseline(file({ ...entry(), expires: 20270115, reason: null }), TODAY);
  assert.match(numbered.errors[0] ?? "", /Entry 1 needs reason, expires as text/);
});

test("a UTF-8 BOM in front of the file is read like any editor reads it", () => {
  assert.deepEqual(checkBaseline(`\uFEFF${file(entry())}`, TODAY).errors, []);
});

test("an error never carries a line break from the file", () => {
  const { errors } = checkBaseline(
    file(entry({ target: "a\n::error::spoofed", reason: "" })),
    TODAY,
  );
  assert.equal(errors.length, 1);
  assert.doesNotMatch(errors[0] ?? "", /[\r\n]/);
});

test("matching sorts findings into unlisted and known, and leaves warnings alone", () => {
  const known = finding("structure/one-h1", "/search/", "main > h1:nth-of-type(2)", "Two h1.");
  const fresh = finding("structure/lang", "/search", "html", "No lang.");
  const match = matchFindings([known, fresh], [entry()]);
  assert.deepEqual(match.unlisted, [fresh]);
  assert.deepEqual(match.known, [known]);
  assert.deepEqual(match.multi, []);
  assert.deepEqual(match.matched, [entryKey(entry())]);
});

test("an entry that matches two findings in one project is reported, one entry covers one element", () => {
  const twice = finding("structure/one-h1", "/search", "main > h1:nth-of-type(2)", "Two h1.");
  assert.deepEqual(matchFindings([twice, twice], [entry()]).multi, [entry()]);
});

test("an entry nothing matched is stale", () => {
  const other = entry({ target: "#gone" });
  assert.deepEqual(staleEntries([entry(), other], [entryKey(entry())]), [other]);
});

test("the entry ready to paste has the three answers empty and lists each element once", () => {
  const one = finding("structure/lang", "/about", "html", "No lang.");
  assert.deepEqual(JSON.parse(pasteReady([one, one])), [
    { where: "/about", rule: "structure/lang", target: "html", reason: "", issue: "", expires: "" },
  ]);
});

test("utcDay is the date in UTC, not on my clock", () => {
  assert.equal(utcDay(new Date("2026-12-03T23:30:00-05:00")), "2026-12-04");
});
