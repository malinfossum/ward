import { checkBaseline, utcDay } from "./baseline.ts";
import { type ExpectedRoute, isCI } from "./options.ts";
import { readBaselineText, readRecords } from "./records.ts";
import { annotate } from "./report.ts";
import { failedTests, wholeRun } from "./wholeRun.ts";

// Each line gets its own annotation on GitHub, since the reporter only knows
// what the tests attached.
export function failureText(heading: string, lines: string[]): string {
  if (process.env.GITHUB_ACTIONS) {
    for (const line of lines) console.log(annotate("error", line));
  }
  return `${heading}:\n${lines.map((line) => `  - ${line}`).join("\n")}`;
}

// The checks that need every record, for a run in one piece (the teardown)
// and for one in parts (the merge). The merge adds the tests that failed in
// their parts, and it holds the run to CI's rules on my machine too: whoever
// merges wants the whole run judged, and a green merge removes the records.
// Null when nothing is wrong.
export function finishRun(
  configDir: string,
  expected: ExpectedRoute[],
  filters: string[],
  merged = false,
): string | null {
  const baseline = checkBaseline(readBaselineText(configDir), utcDay(new Date()));
  const records = readRecords(configDir);
  const ci = merged || isCI();
  const { errors: found, notes } = wholeRun({
    expected,
    records,
    entries: baseline.entries,
    ci,
    filters,
  });
  // The setup of a run refuses a baseline with errors. The merge has no setup,
  // and it can run days after the parts, when an entry has expired.
  const errors = merged ? [...baseline.errors, ...failedTests(records), ...found] : found;
  for (const note of notes) console.log(note);
  return errors.length > 0 ? failureText("ward-a11y whole-run checks failed", errors) : null;
}
