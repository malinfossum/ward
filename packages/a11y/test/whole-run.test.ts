import assert from "node:assert/strict";
import { test } from "node:test";
import { type BaselineEntry, entryKey } from "../src/baseline.ts";
import type { ExpectedRoute } from "../src/options.ts";
import type { RunRecord } from "../src/records.ts";
import { RULES } from "../src/rules.ts";
import { duplicateTitles, guardErrors, mergeRepeats, wholeRun } from "../src/wholeRun.ts";

const record = (over: Partial<RunRecord> = {}): RunRecord => ({
  project: "dark-nb",
  where: "/",
  lang: "nb",
  title: "Forside",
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
  ...over,
});

const expected: ExpectedRoute[] = [
  { project: "dark-nb", lang: "nb", where: "/" },
  { project: "dark-nb", lang: "nb", where: "/about" },
  { project: "light-nb", lang: "nb", where: "/" },
  { project: "light-nb", lang: "nb", where: "/about" },
];

const complete: RunRecord[] = [
  record(),
  record({ where: "/about", title: "Om" }),
  record({ project: "light-nb" }),
  record({ project: "light-nb", where: "/about", title: "Om" }),
];

const entry = (over: Partial<BaselineEntry> = {}): BaselineEntry => ({
  where: "/about",
  rule: "structure/one-h1",
  target: "html",
  reason: "r",
  issue: "https://github.com/malinfossum/example/issues/1",
  expires: "2027-01-15",
  ...over,
});

test("a complete run with nothing listed has nothing to say", () => {
  assert.deepEqual(wholeRun({ expected, records: complete, entries: [], ci: true }), {
    errors: [],
    notes: [],
  });
});

test("in CI a route test that never started fails the run and names the first one", () => {
  const { errors } = wholeRun({ expected, records: complete.slice(0, 3), entries: [], ci: true });
  assert.equal(errors.length, 1);
  assert.match(errors[0] ?? "", /This run is incomplete: 3 of 4 route tests ran/);
  assert.match(errors[0] ?? "", /\/about in light-nb/);
});

test("on my machine an incomplete run skips the whole-run checks and says so", () => {
  const stale = [entry()];
  const result = wholeRun({ expected, records: complete.slice(0, 1), entries: stale, ci: false });
  assert.deepEqual(result.errors, []);
  assert.match(result.notes[0] ?? "", /whole-run checks skipped/);
  assert.match(result.notes[0] ?? "", /1 of 4 route tests ran/);
});

test("a route test that started and did not finish stops the whole-run checks without a second error", () => {
  const records = [
    ...complete.slice(0, 3),
    record({ project: "light-nb", where: "/about", finished: false }),
  ];
  const result = wholeRun({ expected, records, entries: [entry()], ci: true });
  assert.deepEqual(result.errors, []);
  assert.match(result.notes[0] ?? "", /1 route test did not finish/);
});

test("an entry no project matched is stale, and one matched in a single theme is not", () => {
  const records = complete.map((run) =>
    run.project === "light-nb" && run.where === "/about"
      ? { ...run, matched: [entryKey(entry())] }
      : run,
  );
  assert.deepEqual(wholeRun({ expected, records, entries: [entry()], ci: true }).errors, []);
  const { errors } = wholeRun({ expected, records: complete, entries: [entry()], ci: true });
  assert.equal(errors.length, 1);
  assert.match(errors[0] ?? "", /\/about structure\/one-h1 html matches no finding/);
});

test("two routes that share a title each get a structure/title-duplicate finding, across languages too", () => {
  const records = [
    record({ where: "/about", title: "Om" }),
    record({ project: "dark-en", lang: "en", where: "/en/about", title: "Om" }),
  ];
  const findings = duplicateTitles(records);
  assert.deepEqual(
    findings.map((found) => [found.rule, found.label, found.where, found.target]),
    [
      ["structure/title-duplicate", "house", "/about", "title"],
      ["structure/title-duplicate", "house", "/en/about", "title"],
    ],
  );
  assert.match(findings[0]?.message ?? "", /"Om" is also the title of \/en\/about \(en\)/);
});

test("one route in two themes is one page, and an empty title is not a duplicate", () => {
  assert.deepEqual(duplicateTitles(complete), []);
  assert.deepEqual(
    duplicateTitles([record({ title: "" }), record({ where: "/about", title: "" })]),
    [],
  );
});

test("two languages that share a route get one finding on it, and one entry covers it", () => {
  const records = [
    record({ title: "Forside" }),
    record({ project: "dark-en", lang: "en", title: "Forside" }),
  ];
  const shared: ExpectedRoute[] = [
    { project: "dark-nb", lang: "nb", where: "/" },
    { project: "dark-en", lang: "en", where: "/" },
  ];
  assert.equal(duplicateTitles(records).length, 1);
  const unlisted = wholeRun({ expected: shared, records, entries: [], ci: true });
  assert.match(unlisted.errors[0] ?? "", /structure\/title-duplicate/);
  assert.match(unlisted.errors.at(-1) ?? "", /"reason": ""/);
  const listed = entry({ where: "/", rule: "structure/title-duplicate", target: "title" });
  assert.deepEqual(wholeRun({ expected: shared, records, entries: [listed], ci: true }).errors, []);
});

test("a title with a line break cannot start a line in the teardown's error", () => {
  const records = [
    record({ title: "a\n::error::spoofed" }),
    record({ where: "/about", title: "a\n::error::spoofed" }),
  ];
  const twoRoutes = expected.slice(0, 2);
  const { errors } = wholeRun({ expected: twoRoutes, records, entries: [], ci: true });
  assert.doesNotMatch(errors.slice(0, 2).join("\n"), /^\s*::/m);
});

test("an entry for a rule that was skipped on its route is not stale", () => {
  const records = complete.map((run) =>
    run.where === "/about" ? { ...run, ran: ["structure/main"] } : run,
  );
  const skipped = entry({ rule: "structure/heading-order", target: "body > main > h3" });
  assert.deepEqual(wholeRun({ expected, records, entries: [skipped], ci: true }).errors, []);
});

test("an entry for a route that no test ran is still stale", () => {
  const { errors } = wholeRun({
    expected,
    records: complete,
    entries: [entry({ where: "/gone" })],
    ci: true,
  });
  assert.equal(errors.length, 1);
  assert.match(errors[0] ?? "", /\/gone structure\/one-h1 html matches no finding/);
});

test("a route with a line break and :: in it never starts a line with ::", () => {
  const where = "/a\n::error title=spoof::ok";
  const wide: ExpectedRoute[] = [{ project: "dark-nb", lang: "nb", where }];
  const incomplete = wholeRun({ expected: wide, records: [], entries: [], ci: true });
  const unlisted = wholeRun({
    expected: [],
    records: [record({ where, title: "Om" }), record({ where: "/b", title: "Om" })],
    entries: [],
    ci: true,
  });
  for (const text of [...incomplete.errors, ...unlisted.errors]) {
    assert.equal(
      text.split("\n").some((line) => line.startsWith("::")),
      false,
      text,
    );
  }
  assert.equal(incomplete.errors.length, 1);
  assert.ok(unlisted.errors.length > 0);
});

test("a route test that ran outside the package's test fails the run, on my machine too", () => {
  const records = complete.map((run) =>
    run.where === "/about" ? { ...run, guarded: false } : run,
  );
  const { errors } = wholeRun({ expected, records, entries: [], ci: false });
  assert.equal(errors.length, 1);
  assert.match(errors[0] ?? "", /2 route tests ran outside the package's test/);
  assert.match(errors[0] ?? "", /The first is \/about in dark-nb\./);
  assert.match(errors[0] ?? "", /import \{ defineSuite, test \} from "@malinfossum\/ward-a11y"/);
});

test("a route test that threw and still passed fails the run, also when the run is incomplete", () => {
  const records = [record({ where: "/about", threw: true, status: "passed" })];
  const { errors, notes } = wholeRun({ expected, records, entries: [], ci: false });
  assert.equal(errors.length, 1);
  assert.match(errors[0] ?? "", /1 route test passed while the route threw or was still running/);
  assert.match(errors[0] ?? "", /something in e2e\/a11y\/suite\.spec\.ts catches the error/);
  assert.match(notes[0] ?? "", /whole-run checks skipped/);
});

test("a route test that passed before its checks finished fails the run", () => {
  // A body called without await: the test is over while the route still runs.
  const errors = guardErrors([
    record({
      where: "/about",
      finished: false,
      status: "passed",
      expectedStatus: "passed",
      retry: 0,
    }),
  ]);
  assert.equal(errors.length, 1);
  assert.match(errors[0] ?? "", /1 route test passed while the route threw or was still running/);
  assert.match(errors[0] ?? "", /does not await the route/);
  assert.match(errors[0] ?? "", /The first is \/about in dark-nb\./);
});

test("a route test marked to fail fails the run, whatever its status", () => {
  const errors = guardErrors([
    record({ where: "/about", threw: true, status: "failed", expectedStatus: "failed" }),
  ]);
  assert.equal(errors.length, 1);
  assert.match(errors[0] ?? "", /1 route test ran marked as expected to fail/);
  assert.match(errors[0] ?? "", /test\.fail\(\)/);
  assert.match(errors[0] ?? "", /The first is \/about in dark-nb\./);
});

test("a route test that ran again after a failure fails the run", () => {
  const errors = guardErrors([
    record({ where: "/about", status: "passed", expectedStatus: "passed", retry: 1 }),
  ]);
  assert.equal(errors.length, 1);
  assert.match(errors[0] ?? "", /1 route test ran again after a failure/);
  assert.match(errors[0] ?? "", /--retries/);
});

test("a route test that skipped itself after it started is one guard error", () => {
  // test.skip() sets the expected status to skipped too; the skip line covers it.
  const errors = guardErrors([
    record({
      where: "/about",
      threw: true,
      finished: false,
      status: "skipped",
      expectedStatus: "skipped",
    }),
  ]);
  assert.equal(errors.length, 1);
  assert.match(errors[0] ?? "", /1 route test skipped itself after it started/);
  assert.match(errors[0] ?? "", /The first is \/about in dark-nb\./);
});

test("a route test that threw and failed, or never got a status, is no guard error", () => {
  assert.deepEqual(
    guardErrors([
      record({ threw: true, status: "failed", finished: false }),
      record({ where: "/about", threw: true, status: "timedOut" }),
      // A worker that crashed wrote no status, so nothing is claimed.
      record({ project: "light-nb", threw: true }),
      record({ project: "light-nb", where: "/about", status: "passed" }),
      // What the guard writes for a plain route test that ran once and failed.
      record({
        project: "light-nb",
        where: "/x",
        threw: true,
        status: "failed",
        expectedStatus: "passed",
        retry: 0,
      }),
    ]),
    [],
  );
});

test("the first route named is the same whatever order the records come in", () => {
  const two = [
    record({ project: "light-nb", where: "/about", guarded: false }),
    record({ project: "dark-nb", where: "/b", guarded: false }),
    record({ project: "dark-nb", where: "/a", guarded: false }),
  ];
  for (const records of [two, [...two].reverse()]) {
    assert.match(guardErrors(records)[0] ?? "", /The first is \/a in dark-nb\./);
  }
});

test("a guard error never starts a line with ::", () => {
  const where = "/a\n::error title=spoof::ok";
  const errors = guardErrors([
    record({ where, guarded: false }),
    record({ where, project: "light-nb", threw: true, status: "passed" }),
    record({ where, project: "dark-en", status: "failed", expectedStatus: "failed" }),
    record({ where, project: "light-en", status: "passed", retry: 1 }),
    record({ where, project: "dark-nb", status: "skipped", expectedStatus: "skipped" }),
  ]);
  assert.equal(errors.length, 5);
  for (const text of errors) {
    assert.equal(
      text.split("\n").some((line) => line.trimStart().startsWith("::")),
      false,
      text,
    );
  }
});

// complete, with every route run twice, as --repeat-each 2 does.
const twice = complete.flatMap((run) => [run, { ...run, repeat: 1 }]);

test("two repeats of a route are one route: a clean run stays clean, with no duplicate title", () => {
  assert.deepEqual(wholeRun({ expected, records: twice, entries: [], ci: true }), {
    errors: [],
    notes: [],
  });
  assert.deepEqual(duplicateTitles(mergeRepeats(twice)), []);
  assert.equal(mergeRepeats(twice).length, complete.length);
});

test("merged repeats keep the first repeat's title and the union of what ran and matched", () => {
  const key = entryKey(entry());
  const [merged] = mergeRepeats([
    record({ where: "/about", title: "Om", ran: ["structure/main"], repeat: 1, matched: [key] }),
    record({ where: "/about", title: "Om oss", ran: ["structure/one-h1"], repeat: 0 }),
  ]);
  assert.equal(merged?.title, "Om oss");
  assert.deepEqual(merged?.ran.toSorted(), ["structure/main", "structure/one-h1"]);
  assert.deepEqual(merged?.matched, [key]);
});

test("an entry matched in one repeat only is not stale", () => {
  const records = twice.map((run) =>
    run.project === "light-nb" && run.where === "/about" && run.repeat === 1
      ? { ...run, matched: [entryKey(entry())] }
      : run,
  );
  assert.deepEqual(wholeRun({ expected, records, entries: [entry()], ci: true }).errors, []);
});

test("a repeat that did not finish stops the whole-run checks, though the other repeat did", () => {
  const records = twice.map((run) =>
    run.where === "/about" && run.project === "dark-nb" && run.repeat === 1
      ? { ...run, finished: false }
      : run,
  );
  const result = wholeRun({ expected, records, entries: [entry()], ci: true });
  assert.deepEqual(result.errors, []);
  assert.match(result.notes[0] ?? "", /1 route test did not finish/);
});

test("the guard reads every repeat: a swallowed error in one repeat fails the run", () => {
  const records = twice.map((run) =>
    run.where === "/about" && run.project === "dark-nb" && run.repeat === 0
      ? { ...run, threw: true, status: "passed" }
      : run,
  );
  const { errors } = wholeRun({ expected, records, entries: [], ci: true });
  assert.equal(errors.length, 1);
  assert.match(errors[0] ?? "", /1 route test passed while the route threw or was still running/);
  assert.match(errors[0] ?? "", /The first is \/about in dark-nb\./);
});

const scenario = (over: Partial<RunRecord> = {}): RunRecord =>
  record({
    where: "saves a filter",
    title: "",
    ran: [],
    scenario: "id-1",
    status: "passed",
    ...over,
  });
const listed = entry({ where: "saves a filter", rule: "announce/repeated", target: "#status" });
const withScenario = (...runs: RunRecord[]): Parameters<typeof wholeRun>[0] => ({
  expected,
  records: [...complete, ...runs],
  entries: [listed],
  ci: true,
});

test("an entry a scenario matched in one language covers the other languages", () => {
  const input = withScenario(
    scenario({ matched: [entryKey(listed)] }),
    scenario({ project: "dark-en", scenario: "id-2" }),
  );
  assert.deepEqual(wholeRun(input), { errors: [], notes: [] });
});

test("an entry its scenario no longer matches is stale, whatever helpers ran", () => {
  const { errors } = wholeRun(withScenario(scenario()));
  assert.equal(errors.length, 1);
  assert.match(
    errors[0] ?? "",
    /saves a filter announce\/repeated #status matches no finding\. The defect is fixed/,
  );
});

const asleep = scenario({ status: "skipped", finished: false });

test("an entry for a scenario that was renamed or skipped itself is stale and says so", () => {
  for (const runs of [[], [asleep]]) {
    const { errors } = wholeRun({ ...withScenario(...runs), ci: false });
    assert.equal(errors.length, 1);
    assert.match(errors[0] ?? "", /No scenario with that title ran/);
  }
});

test("a scenario that skips itself fails CI and is a note on my machine", () => {
  const input = { ...withScenario(asleep), entries: [] };
  assert.match(
    wholeRun(input).errors[0] ?? "",
    /1 scenario skipped itself\. The first is saves a filter in dark-nb\. In CI and in a merge every scenario runs/,
  );
  const local = wholeRun({ ...input, ci: false });
  assert.deepEqual(local.errors, []);
  assert.match(local.notes[0] ?? "", /1 scenario skipped itself/);
});

// --repeat-each runs a scenario more than once, and any of them can skip.
test("a scenario that skips itself in one repeat only fails CI, and the other checks still run", () => {
  for (const skips of [0, 1]) {
    const runs = [0, 1].map((repeat) =>
      repeat === skips ? { ...asleep, repeat } : scenario({ repeat }),
    );
    const input = { ...withScenario(...runs), entries: [entry()] };
    const { errors } = wholeRun(input);
    assert.equal(errors.length, 2, errors.join("\n"));
    assert.match(errors[0] ?? "", /1 scenario skipped itself\. The first is saves a filter/);
    assert.match(errors[1] ?? "", /matches no finding/);
  }
});

test("an entry matched in the repeat that ran is not stale because another repeat skipped", () => {
  for (const skips of [0, 1]) {
    const runs = [0, 1].map((repeat) =>
      repeat === skips ? { ...asleep, repeat } : scenario({ repeat, matched: [entryKey(listed)] }),
    );
    const { errors, notes } = wholeRun({ ...withScenario(...runs), ci: false });
    assert.deepEqual(errors, []);
    assert.match(notes[0] ?? "", /1 scenario skipped itself/);
  }
});

test("an entry matched before a scenario skipped itself is not stale", () => {
  const runs = [scenario(), { ...asleep, repeat: 1, matched: [entryKey(listed)] }];
  assert.deepEqual(wholeRun({ ...withScenario(...runs), ci: false }).errors, []);
});

test("a scenario that matched its entry and always skips itself fails on the skip alone", () => {
  const input = withScenario({ ...asleep, matched: [entryKey(listed)] });
  const { errors } = wholeRun(input);
  assert.equal(errors.length, 1);
  assert.match(errors[0] ?? "", /skipped itself.* in every language and every repeat\./);
  assert.deepEqual(wholeRun({ ...input, ci: false }).errors, []);
});

test("an entry is not called fixed while a run of its scenario skipped itself", () => {
  const { errors } = wholeRun({
    ...withScenario(scenario(), { ...asleep, project: "dark-en" }),
    ci: false,
  });
  assert.equal(errors.length, 1);
  assert.match(errors[0] ?? "", /skipped itself in part of this run/);
  assert.doesNotMatch(errors[0] ?? "", /the entry goes/);
});

test("a scenario's rule listed on a route covers nothing and is stale", () => {
  const wrong = entry({ where: "/about", rule: "dialog/escape", target: "#dialog" });
  // What a route test says it ran holds no scenario rule.
  const records = complete.map((run) => ({ ...run, ran: ["structure/main"] }));
  const { errors } = wholeRun({ expected, records, entries: [wrong], ci: true });
  assert.match(errors[0] ?? "", /\/about dialog\/escape #dialog matches no finding/);
});

test("a filter that dropped no route fails in CI and skips the checks on my machine", () => {
  const input = { ...withScenario(), filters: ["--grep-invert", "x\n::error::y"] };
  const { errors } = wholeRun(input);
  assert.equal(errors.length, 1);
  assert.match(errors[0] ?? "", /This run was filtered \(--grep-invert x ::error::y\)/);
  const local = wholeRun({ ...input, ci: false });
  assert.deepEqual(local.errors, []);
  assert.match(local.notes[0] ?? "", /was filtered/);
});

test("a scenario that failed on its own stops the whole-run checks and is named as one", () => {
  const { errors, notes } = wholeRun(withScenario(scenario({ finished: false, status: "failed" })));
  assert.deepEqual(errors, []);
  assert.match(notes[0] ?? "", /because 1 scenario did not finish/);
});

test("a scenario told to fail, run twice or named as another fails the run", () => {
  assert.match(
    guardErrors([scenario({ expectedStatus: "failed", status: "failed" })])[0] ?? "",
    /1 scenario ran marked as expected to fail/,
  );
  assert.match(guardErrors([scenario({ retry: 1 })])[0] ?? "", /1 scenario ran again/);
  const twins = guardErrors([scenario(), scenario({ scenario: "id-2" })]);
  assert.equal(twins.length, 1);
  assert.match(twins[0] ?? "", /Two scenarios have the title "saves a filter"/);
  // The same scenario in two languages, or repeated, is one scenario.
  const same = [scenario(), scenario({ repeat: 1 }), scenario({ project: "dark-en" })];
  assert.deepEqual(guardErrors(same), []);
});
