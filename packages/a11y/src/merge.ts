#!/usr/bin/env node
import { failureText, finishRun } from "./finish.ts";
import { readParts } from "./records.ts";
import { plural } from "./rules.ts";
import { joinParts } from "./shards.ts";

// ward-a11y-merge: runs in the folder that holds playwright.a11y.config.ts,
// once the records of every part are in a11y-results/.run/.
const configDir = process.cwd();
const parts = readParts(configDir);
const { problems, expected, filters } = joinParts(parts);
const failure =
  problems.length > 0
    ? failureText("ward-a11y cannot merge the run", problems)
    : finishRun(configDir, expected, filters);
if (failure === null) {
  console.log(`ward-a11y: ${plural(parts.length, "part")} merged.`);
} else {
  console.error(failure);
  process.exitCode = 1;
}
