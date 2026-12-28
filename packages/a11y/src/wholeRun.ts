import { type BaselineEntry, matchFindings, pasteReady, staleEntries } from "./baseline.ts";
import type { ExpectedRoute } from "./options.ts";
import { isRoute, sameWhere } from "./paths.ts";
import type { RunRecord } from "./records.ts";
import { labelText, plural } from "./report.ts";
import { type Finding, finding, oneLine, SCENARIO_RULES, WHOLE_RUN_RULES } from "./rules.ts";

export interface WholeRunInput {
  // Every route in every project, from the config.
  expected: ExpectedRoute[];
  records: RunRecord[];
  entries: BaselineEntry[];
  ci: boolean;
  // The command line options and files that narrowed the run (filtersIn).
  filters?: string[];
}

// Two routes that share a title, across languages too. One page is one
// language and one route, whatever number of themes it ran in. A route that
// two languages share gets one finding, so one baseline entry covers it.
export function duplicateTitles(records: RunRecord[]): Finding[] {
  const pagesByTitle = new Map<string, Map<string, RunRecord>>();
  for (const run of records) {
    if (!isRoute(run.where) || run.title.trim() === "") continue;
    const pages = pagesByTitle.get(run.title) ?? new Map<string, RunRecord>();
    pagesByTitle.set(run.title, pages);
    pages.set(`${run.lang}\n${run.where}`, run);
  }
  const byRoute = new Map<string, Finding>();
  for (const [title, pages] of pagesByTitle) {
    if (pages.size < 2) continue;
    for (const [key, run] of pages) {
      if (byRoute.has(run.where)) continue;
      const others = [...pages]
        .filter(([other]) => other !== key)
        .map(([, other]) => `${other.where} (${other.lang})`);
      byRoute.set(
        run.where,
        finding(
          "structure/title-duplicate",
          run.where,
          "title",
          `The title "${title}" is also the title of ${others.join(", ")}.`,
        ),
      );
    }
  }
  return [...byRoute.values()].sort((a, b) => a.where.localeCompare(b.where));
}

const firstOf = (runs: RunRecord[]): string => {
  const [first] = [...runs].sort(
    (a, b) => a.project.localeCompare(b.project) || a.where.localeCompare(b.where),
  );
  return `${oneLine(first?.where ?? "")} in ${oneLine(first?.project ?? "")}`;
};

// A run in one piece fails by its own tests. The merge ran none, so it reads
// their status from the records. No status means the worker died. A test that
// passed in its part because the suite file told it to fail, or that ran
// outside the package's test, is guardErrors's to report. A test that fails
// after the guard wrote its status (an afterAll hook, a page that will not
// close) is red in its own part only.
export function failedTests(records: RunRecord[]): string[] {
  const failed = records.filter(
    ({ guarded, status, expectedStatus }) =>
      guarded && (status === undefined || !["passed", "skipped", expectedStatus].includes(status)),
  );
  if (failed.length === 0) return [];
  const where = failed.length === 1 ? "its own part" : "their own parts";
  return [
    `${plural(failed.length, "test")} failed in ${where}. The first is ${firstOf(failed)}. The log of that part says why.`,
  ];
}

const isScenario = (run: RunRecord): boolean => run.scenario !== undefined;

// One error for all the tests of a kind that did the same wrong thing.
const kindError = (runs: RunRecord[], kind: string, what: string, fix: string): string[] =>
  runs.length > 0
    ? [`${plural(runs.length, kind)} ${what} The first is ${firstOf(runs)}. ${fix}`]
    : [];

const SUITE_LINE = "defineSuite((title, body) => test(title, body));";

// What the suite file did to the route tests, one line per kind. These hold
// whether or not the run was complete: a suite file that hides failures is
// wrong on a filtered run on my machine too. A record with no status makes no
// claim, because a worker that died wrote none.
export function guardErrors(all: RunRecord[]): string[] {
  const errors: string[] = [];
  const records = all.filter((run) => !isScenario(run));
  const report = (runs: RunRecord[], what: string, fix: string): void => {
    errors.push(...kindError(runs, "route test", what, fix));
  };
  const oneLineSuite = `The suite file is one line: ${SUITE_LINE}`;
  report(
    records.filter((run) => run.guarded === false),
    "ran outside the package's test, so an error caught on the way would pass unseen.",
    `e2e/a11y/suite.spec.ts must import test from @malinfossum/ward-a11y: import { defineSuite, test } from "@malinfossum/ward-a11y"; ${SUITE_LINE}`,
  );
  const guarded = records.filter((run) => run.guarded);
  // test.skip() and test.fixme() also set the expected status, to skipped;
  // the skip line below covers those, so this line is for test.fail().
  report(
    guarded.filter(
      (run) =>
        run.expectedStatus !== undefined &&
        run.expectedStatus !== "passed" &&
        run.status !== "skipped",
    ),
    "ran marked as expected to fail, so a failing route counted as a pass.",
    `Nothing in e2e/a11y/suite.spec.ts may call test.fail(). ${oneLineSuite}`,
  );
  // The config sets retries: 0, so a retry means the suite file or the
  // command line asked for one, and a pass on the second try hides the first.
  report(
    guarded.filter((run) => (run.retry ?? 0) > 0),
    "ran again after a failure, so a route that fails only now and then would pass.",
    "A route test runs once: no retries in e2e/a11y/suite.spec.ts and no --retries on the command line.",
  );
  report(
    guarded.filter((run) => run.status === "skipped"),
    "skipped itself after it started, so something in e2e/a11y/suite.spec.ts turns a failing route into a skip.",
    oneLineSuite,
  );
  // A caught error leaves threw set. A body that is not awaited passes while
  // the route still runs, so its record never finishes; once Playwright closes
  // the page the route throws too, so the two causes share one line.
  report(
    guarded.filter((run) => run.status === "passed" && (run.threw || !run.finished)),
    "passed while the route threw or was still running, so something in e2e/a11y/suite.spec.ts catches the error or does not await the route.",
    oneLineSuite,
  );
  return [...errors, ...scenarioErrors(all.filter(isScenario))];
}

// The same for scenarios. A scenario cannot catch what its helpers find: the
// guard fails it after its last line. What is left is a test told to fail, a
// second try, and two tests one baseline entry could not tell apart.
function scenarioErrors(runs: RunRecord[]): string[] {
  const errors = [
    ...kindError(
      runs.filter((run) => run.expectedStatus === "failed"),
      "scenario",
      "ran marked as expected to fail, so what it found counted as a pass.",
      "Take test.fail() out and list the finding in a11y-baseline.json with a reason and an expiry date.",
    ),
    ...kindError(
      runs.filter((run) => (run.retry ?? 0) > 0),
      "scenario",
      "ran again after a failure, so one that fails only now and then would pass.",
      "No retries in e2e/a11y/ and no --retries on the command line.",
    ),
  ];
  const twins = runs.filter((run) =>
    runs.some(
      (other) =>
        other.project === run.project &&
        other.where === run.where &&
        other.scenario !== run.scenario,
    ),
  );
  const titles = [...new Set(twins.map((run) => oneLine(run.where)))].sort();
  for (const title of titles) {
    errors.push(
      `Two scenarios have the title "${title}", and a baseline entry finds a scenario by its title. Give each its own, also when they sit in different files or describe blocks.`,
    );
  }
  return errors;
}

const union = (a: string[], b: string[]): string[] => [...new Set([...a, ...b])];

// One record per route in each project. --repeat-each runs a route test more
// than once, and each repeat keeps its own record. The checks after the run
// read the route once: the first repeat's title, every rule that ran and
// every entry that matched in any repeat, and a repeat that did not finish
// or threw counts for the route. Scenario repeats that skipped themselves are
// taken out first and merged on their own (afterRun).
export function mergeRepeats(records: RunRecord[]): RunRecord[] {
  const byRoute = new Map<string, RunRecord>();
  for (const run of records.toSorted((a, b) => a.repeat - b.repeat)) {
    const key = `${run.project}\n${run.where}`;
    const seen = byRoute.get(key);
    byRoute.set(
      key,
      seen === undefined
        ? run
        : {
            ...seen,
            ran: union(seen.ran, run.ran),
            matched: union(seen.matched, run.matched),
            finished: seen.finished && run.finished,
            threw: seen.threw || run.threw,
          },
    );
  }
  return [...byRoute.values()];
}

// The checks that need the whole run. The guard errors come first, read every
// repeat and always count; the rest only mean something when every route ran
// in every project.
export function wholeRun(input: WholeRunInput): { errors: string[]; notes: string[] } {
  const rest = afterRun(input);
  return { errors: [...guardErrors(input.records), ...rest.errors], notes: rest.notes };
}

function afterRun({ expected, records: all, entries, ci, filters = [] }: WholeRunInput): {
  errors: string[];
  notes: string[];
} {
  // A scenario that skipped itself did not run to its end. Taken
  // out before the repeats are merged: one skipped repeat would else make the
  // scenario look unfinished, and that stops the checks without an error.
  const skips = (run: RunRecord): boolean => isScenario(run) && run.status === "skipped";
  const asleep = mergeRepeats(all.filter(skips));
  const records = mergeRepeats(all.filter((run) => !skips(run)));
  const started = new Set(records.map((run) => `${run.project}\n${run.where}`));
  const missing = expected.filter((route) => !started.has(`${route.project}\n${route.where}`));
  if (missing.length > 0) {
    const [first] = missing;
    const ran = `${expected.length - missing.length} of ${plural(expected.length, "route test")} ran`;
    if (!ci) {
      const note = `ward-a11y: whole-run checks skipped, because this run did not cover every route (${ran}).`;
      return { errors: [], notes: [note] };
    }
    return {
      errors: [
        `This run is incomplete: ${ran}. The first one missing is ${oneLine(first?.where ?? "")} in ${oneLine(first?.project ?? "")}. In CI and in a merge every route runs in every project: no --grep, --project or file filter, no skipped route test, and e2e/a11y/suite.spec.ts must call defineSuite().`,
      ],
      notes: [],
    };
  }

  // Every route ran, and a filter can still have dropped a scenario.
  if (filters.length > 0) {
    const what = filters.map(oneLine).join(" ");
    if (!ci) {
      const note = `ward-a11y: whole-run checks skipped, because this run was filtered (${what}).`;
      return { errors: [], notes: [note] };
    }
    return {
      errors: [
        `This run was filtered (${what}), so a scenario may have been left out. In CI and in a merge every scenario runs: no --grep, --project, --shard or file filter.`,
      ],
      notes: [],
    };
  }

  const unfinished = records.filter((run) => !run.finished);
  if (unfinished.length > 0) {
    const kinds = [
      [unfinished.filter((run) => !isScenario(run)).length, "route test"],
      [unfinished.filter(isScenario).length, "scenario"],
    ] as const;
    const what = kinds.filter(([count]) => count > 0).map(([count, kind]) => plural(count, kind));
    const note = `ward-a11y: whole-run checks skipped, because ${what.join(" and ")} did not finish. Their own errors say why.`;
    return { errors: [], notes: [note] };
  }

  const errors: string[] = [];
  const notes: string[] = [];
  if (asleep.length > 0) {
    const what = `${plural(asleep.length, "scenario")} skipped itself. The first is ${firstOf(asleep)}.`;
    if (ci)
      errors.push(
        `${what} In CI and in a merge every scenario runs in every language and every repeat.`,
      );
    else notes.push(`ward-a11y: ${what}`);
  }
  // What a scenario matched before it skipped itself is still a finding.
  const matched = new Set([...records, ...asleep].flatMap((run) => run.matched));
  const unlisted: Finding[] = [];
  for (const found of duplicateTitles(records)) {
    const mine = entries.filter((entry) => sameWhere(entry.where, found.where));
    const match = matchFindings([found], mine);
    for (const key of match.matched) matched.add(key);
    unlisted.push(...match.unlisted);
  }
  for (const found of unlisted) {
    errors.push(
      `${oneLine(found.where)}: ${labelText(found)}  ${found.rule}  ${oneLine(found.message)} Fix: ${found.help}`,
    );
  }
  // An entry for a rule that never ran on its route is not stale: the route
  // had no main, so its other checks were skipped. Whole-run rules are decided
  // above and stay as they are.
  // An entry for a route nobody ran stays checkable: its route is gone. So
  // does every entry for a scenario: one that finished ran all its helpers,
  // and a helper that is gone takes its entry with it. A scenario's rule on a
  // route covers nothing at all.
  const skipped = (entry: BaselineEntry): boolean => {
    if (!isRoute(entry.where)) return false;
    if ([...WHOLE_RUN_RULES, ...SCENARIO_RULES].includes(entry.rule)) return false;
    const runs = records.filter((run) => sameWhere(run.where, entry.where));
    return runs.length > 0 && !runs.some((run) => run.ran.includes(entry.rule));
  };
  for (const entry of staleEntries(
    entries.filter((entry) => !skipped(entry)),
    matched,
  )) {
    const ran = isRoute(entry.where) || records.some((run) => run.where === entry.where);
    const partly = ran && asleep.some((run) => run.where === entry.where);
    const why = partly
      ? "Its scenario skipped itself in part of this run, so the defect may still be there. Take the skip out first."
      : ran
        ? "The defect is fixed, so the entry goes."
        : "No scenario with that title ran: it was renamed, removed or skipped.";
    errors.push(
      `The baseline entry ${oneLine(`${entry.where} ${entry.rule} ${entry.target}`)} matches no finding. ${why}`,
    );
  }
  if (unlisted.length > 0) {
    errors.push(
      `To accept a finding for now, paste its entry into a11y-baseline.json and fill in reason, issue and expires:\n${pasteReady(unlisted)}`,
    );
  }
  return { errors, notes };
}
