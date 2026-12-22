import { type BaselineEntry, matchFindings, pasteReady, staleEntries } from "./baseline.ts";
import type { ExpectedRoute } from "./options.ts";
import { sameWhere } from "./paths.ts";
import type { RunRecord } from "./records.ts";
import { labelText, plural } from "./report.ts";
import { type Finding, finding, oneLine, WHOLE_RUN_RULES } from "./rules.ts";

export interface WholeRunInput {
  // Every route in every project, from the config.
  expected: ExpectedRoute[];
  records: RunRecord[];
  entries: BaselineEntry[];
  ci: boolean;
}

// Two routes that share a title, across languages too. One page is one
// language and one route, whatever number of themes it ran in. A route that
// two languages share gets one finding, so one baseline entry covers it.
export function duplicateTitles(records: RunRecord[]): Finding[] {
  const pagesByTitle = new Map<string, Map<string, RunRecord>>();
  for (const run of records) {
    if (!run.where.startsWith("/") || run.title.trim() === "") continue;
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

const SUITE_LINE = "defineSuite((title, body) => test(title, body));";

// What the suite file did to the route tests, one line per kind. These hold
// whether or not the run was complete: a suite file that hides failures is
// wrong on a filtered run on my machine too. A record with no status makes no
// claim, because a worker that died wrote none.
export function guardErrors(records: RunRecord[]): string[] {
  const errors: string[] = [];
  const report = (runs: RunRecord[], what: string, fix: string): void => {
    if (runs.length > 0) {
      errors.push(
        `${plural(runs.length, "route test")} ${what} The first is ${firstOf(runs)}. ${fix}`,
      );
    }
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
  return errors;
}

const union = (a: string[], b: string[]): string[] => [...new Set([...a, ...b])];

// One record per route in each project. --repeat-each runs a route test more
// than once, and each repeat keeps its own record. The checks after the run
// read the route once: the first repeat's title, every rule that ran and
// every entry that matched in any repeat, and a repeat that did not finish
// or threw counts for the route.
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
// repeat and always count; the rest read one merged record per route and only
// mean something when every route ran in every project.
export function wholeRun(input: WholeRunInput): { errors: string[]; notes: string[] } {
  const rest = afterRun({ ...input, records: mergeRepeats(input.records) });
  return { errors: [...guardErrors(input.records), ...rest.errors], notes: rest.notes };
}

function afterRun({ expected, records, entries, ci }: WholeRunInput): {
  errors: string[];
  notes: string[];
} {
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
        `This run is incomplete: ${ran}. The first one missing is ${oneLine(first?.where ?? "")} in ${oneLine(first?.project ?? "")}. In CI every route runs in every project: no --grep, --project or file filter, no skipped route test, and e2e/a11y/suite.spec.ts must call defineSuite().`,
      ],
      notes: [],
    };
  }

  const unfinished = records.filter((run) => !run.finished);
  if (unfinished.length > 0) {
    const note = `ward-a11y: whole-run checks skipped, because ${plural(unfinished.length, "route test")} did not finish. Their own errors are above.`;
    return { errors: [], notes: [note] };
  }

  const errors: string[] = [];
  const matched = new Set(records.flatMap((run) => run.matched));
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
  // An entry for a route nobody ran stays checkable: its route is gone.
  const skipped = (entry: BaselineEntry): boolean => {
    if (WHOLE_RUN_RULES.includes(entry.rule)) return false;
    const runs = records.filter((run) => sameWhere(run.where, entry.where));
    return runs.length > 0 && !runs.some((run) => run.ran.includes(entry.rule));
  };
  for (const entry of staleEntries(
    entries.filter((entry) => !skipped(entry)),
    matched,
  )) {
    errors.push(
      `The baseline entry ${oneLine(`${entry.where} ${entry.rule} ${entry.target}`)} matches no finding. The defect is fixed, so the entry goes.`,
    );
  }
  if (unlisted.length > 0) {
    errors.push(
      `To accept a finding for now, paste its entry into a11y-baseline.json and fill in reason, issue and expires:\n${pasteReady(unlisted)}`,
    );
  }
  return { errors, notes: [] };
}
