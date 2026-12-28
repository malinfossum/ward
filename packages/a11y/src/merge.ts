#!/usr/bin/env node
import { appendFileSync } from "node:fs";
import { failureText, finishRun } from "./finish.ts";
import { clearRecords, readParts } from "./records.ts";
import { plural } from "./rules.ts";
import { joinParts } from "./shards.ts";

// ward-a11y-merge: runs in the folder that holds playwright.a11y.config.ts,
// once the records of every part are in a11y-results/.run/.
function merge(configDir: string): string | null {
  const parts = readParts(configDir);
  const { problems, expected, filters } = joinParts(parts);
  if (problems.length > 0) return failureText("ward-a11y cannot merge the run", problems);
  const failure = finishRun(configDir, expected, filters, true);
  if (failure !== null) return failure;
  // Left behind, they would stand in for a lost part of the next run, so a
  // folder that cannot be removed is red too. A red merge keeps them, so it
  // can run again once what was missing is there.
  clearRecords(configDir);
  console.log(`ward-a11y: ${plural(parts.length, "part")} merged.`);
  return null;
}

function run(): string | null {
  try {
    return merge(process.cwd());
  } catch (error) {
    const why = error instanceof Error ? error.message : String(error);
    return failureText("ward-a11y cannot merge the run", [why]);
  }
}

const failure = run();
if (failure !== null) {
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
