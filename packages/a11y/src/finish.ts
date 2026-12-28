import { checkBaseline, utcDay } from "./baseline.ts";
import { type ExpectedRoute, isCI } from "./options.ts";
import { readBaselineText, readRecords } from "./records.ts";
import { annotate } from "./report.ts";
import { wholeRun } from "./wholeRun.ts";

// Each line gets its own annotation on GitHub, since the reporter only knows
// what the tests attached.
export function failureText(heading: string, lines: string[]): string {
  if (process.env.GITHUB_ACTIONS) {
    for (const line of lines) console.log(annotate("error", line));
  }
  return `${heading}:\n${lines.map((line) => `  - ${line}`).join("\n")}`;
}

// The checks that need every record, for a run in one piece (the teardown)
// and for one in parts (the merge). Null when nothing is wrong.
export function finishRun(
  configDir: string,
  expected: ExpectedRoute[],
  filters: string[],
): string | null {
  const { entries } = checkBaseline(readBaselineText(configDir), utcDay(new Date()));
  const records = readRecords(configDir);
  const { errors, notes } = wholeRun({ expected, records, entries, ci: isCI(), filters });
  for (const note of notes) console.log(note);
  return errors.length > 0 ? failureText("ward-a11y whole-run checks failed", errors) : null;
}
