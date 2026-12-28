import { dirname } from "node:path";
import type { FullConfig } from "@playwright/test";
import { checkBaseline, utcDay } from "./baseline.ts";
import { filtersIn } from "./filter.ts";
import { expectedRoutes, getRunOptions, isCI } from "./options.ts";
import { readBaselineText, readRecords, wasRefused } from "./records.ts";
import { annotate } from "./report.ts";
import { wholeRun } from "./wholeRun.ts";

// Runs once after the last test. An error thrown here fails a run whose
// tests all passed (test/mechanics.test.ts holds Playwright to that).
export default async function globalTeardown(config: FullConfig): Promise<void> {
  const configDir = dirname(config.configFile ?? "");
  // Playwright runs this after a refused setup too. The setup has said why.
  if (wasRefused(configDir)) return;
  const { entries } = checkBaseline(readBaselineText(configDir), utcDay(new Date()));
  const { errors, notes } = wholeRun({
    expected: expectedRoutes(getRunOptions()),
    records: readRecords(configDir),
    entries,
    ci: isCI(),
    filters: filtersIn(config.argv),
  });
  for (const note of notes) console.log(note);
  if (process.env.GITHUB_ACTIONS) {
    for (const line of errors) console.log(annotate("error", line));
  }
  if (errors.length > 0) {
    throw new Error(
      `ward-a11y whole-run checks failed:\n${errors.map((line) => `  - ${line}`).join("\n")}`,
    );
  }
}
