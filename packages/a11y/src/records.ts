import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { RouteReport } from "./report.ts";

// What one route test or scenario leaves behind for the checks that need the
// whole run: stale baseline entries, duplicate titles, coverage.
export interface RunRecord extends RouteReport {
  lang: string;
  title: string;
  // The keys of the baseline entries this test matched.
  matched: string[];
  // The rule ids whose checks ran on this route. A route without a main skips
  // every other check, so a baseline entry for a skipped rule is not stale.
  ran: string[];
  // False from the moment the test starts until its findings are compared. A
  // route with no record never started; one left at false threw on the way.
  finished: boolean;
}

const recordsDir = (configDir: string): string => join(configDir, "a11y-results", ".run");

export function writeRecord(configDir: string, record: RunRecord): void {
  const dir = recordsDir(configDir);
  mkdirSync(dir, { recursive: true });
  // A hash, because a scenario's title can hold what a file name cannot.
  const name = createHash("sha256").update(`${record.project}\n${record.where}`).digest("hex");
  writeFileSync(join(dir, `${name.slice(0, 32)}.json`), JSON.stringify(record));
}

// No folder means no test has written a record yet; any other error is real.
export function readRecords(configDir: string): RunRecord[] {
  const dir = recordsDir(configDir);
  let names: string[];
  try {
    names = readdirSync(dir);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
  return names
    .filter((name) => name.endsWith(".json"))
    .map((name) => JSON.parse(readFileSync(join(dir, name), "utf8")) as RunRecord);
}

export function clearRecords(configDir: string): void {
  rmSync(recordsDir(configDir), { recursive: true, force: true });
}

const REFUSED = ".refused";

// Left by the setup when it refuses to start. Playwright runs the teardown
// after a failed setup too, and a run that never began is not an incomplete one.
export function markRefused(configDir: string): void {
  mkdirSync(recordsDir(configDir), { recursive: true });
  writeFileSync(join(recordsDir(configDir), REFUSED), "");
}

export function wasRefused(configDir: string): boolean {
  return existsSync(join(recordsDir(configDir), REFUSED));
}

// The text of a11y-baseline.json next to the config, or null when there is no file.
export function readBaselineText(configDir: string): string | null {
  try {
    return readFileSync(join(configDir, "a11y-baseline.json"), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}
