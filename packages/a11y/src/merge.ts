#!/usr/bin/env node
import { appendFileSync } from "node:fs";
import { failureText, finishRun } from "./finish.ts";
import { clearRecords, readParts, readRecords } from "./records.ts";
import { plural } from "./rules.ts";
import { joinParts } from "./shards.ts";
import { failedTests } from "./wholeRun.ts";

// ward-a11y-merge: runs in the folder that holds playwright.a11y.config.ts,
// once the records of every part are in a11y-results/.run/.
const configDir = process.cwd();
const parts = readParts(configDir);
const { problems, expected, filters } = joinParts(parts);
const failure =
  problems.length > 0
    ? failureText("ward-a11y cannot merge the run", problems)
    : finishRun(configDir, expected, filters, failedTests(readRecords(configDir)));
if (failure === null) {
  // Left behind, they would stand in for a lost part of the next run. A red
  // merge keeps them, so it can run again once what was missing is there.
  clearRecords(configDir);
  console.log(`ward-a11y: ${plural(parts.length, "part")} merged.`);
} else {
  console.error(failure);
  // Each part wrote a summary of its own, and all of them can be clean.
  const summary = process.env.GITHUB_STEP_SUMMARY;
  if (summary) {
    appendFileSync(
      summary,
      "### ward-a11y\n\nThe merged run failed. See the log and the annotations.\n",
    );
  }
  process.exitCode = 1;
}
