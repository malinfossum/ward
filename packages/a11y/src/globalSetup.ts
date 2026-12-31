import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import type { FullConfig } from "@playwright/test";
import { checkBaseline, utcDay } from "./baseline.ts";
import { PREVIEW_URL } from "./config.ts";
import { type A11yOptions, getRunOptions } from "./options.ts";
import { askPreview, missingBuild, pagesInBuild, strayTests, unlistedPages } from "./pages.ts";
import { clearRecords, markRefused, readBaselineText } from "./records.ts";
import { annotate } from "./report.ts";
import { oneLine } from "./rules.ts";
import { versionWarning } from "./version.ts";

// What is wrong with the build folder, from the pages found in it (null when
// the folder is missing). The names come from files a pull request controls,
// so they go through oneLine.
export function buildProblems(options: A11yOptions, pages: string[] | null): string[] {
  const folder = oneLine(options.build);
  if (pages === null) return [missingBuild(options.build)];
  return unlistedPages(pages, options).map(
    (page) =>
      `${oneLine(page)} is in ${folder} and no language lists it as a route. A page cannot ship unchecked: add it in playwright.a11y.config.ts.`,
  );
}

// Runs once before the first test: what can be refused without a browser is
// refused here, with every reason at once.
export default async function globalSetup(config: FullConfig): Promise<void> {
  const options = getRunOptions();
  const configDir = dirname(config.configFile ?? "");
  clearRecords(configDir);
  try {
    setUp(config, options, configDir);
    await askPreview(options, resolve(configDir, options.build), PREVIEW_URL);
  } catch (error) {
    // Playwright runs the teardown after a failed setup, and a run that never
    // began is not an incomplete one, whatever made the setup fail.
    markRefused(configDir);
    throw error;
  }
}

function setUp(config: FullConfig, options: A11yOptions, configDir: string): void {
  const build = resolve(configDir, options.build);
  const problems = buildProblems(options, existsSync(build) ? pagesInBuild(build) : null);

  for (const file of strayTests(resolve(configDir, "e2e/a11y"))) {
    problems.push(`e2e/a11y/${oneLine(file)} never runs. Name it *.spec.ts (or .js, .mts, .mjs).`);
  }

  // The route tests only read the baseline, so a file with errors stops here.
  const baseline = checkBaseline(readBaselineText(configDir), utcDay(new Date()));
  problems.push(...baseline.errors);
  for (const warning of [...baseline.warnings, ...versionWarning(config.version)]) {
    console.log(annotate("warning", warning));
  }

  // The reporter only knows what route tests attach, so on GitHub each reason
  // gets its own annotation here.
  if (process.env.GITHUB_ACTIONS) {
    for (const line of problems) console.log(annotate("error", line));
  }
  if (problems.length > 0) {
    throw new Error(`ward-a11y cannot start:\n${problems.map((line) => `  - ${line}`).join("\n")}`);
  }
}
