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

// The checks that need the whole run. They only mean something when every
// route ran in every project.
export function wholeRun({ expected, records, entries, ci }: WholeRunInput): {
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
