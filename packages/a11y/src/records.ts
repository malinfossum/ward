import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { RecordAt } from "./guard.ts";
import type { RouteReport } from "./report.ts";
import { oneLine } from "./rules.ts";
import type { RunPart } from "./shards.ts";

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
  // Whether the package's own test ran this one. Under Playwright's test
  // nothing writes the status, so a caught error would pass unseen.
  guarded: boolean;
  // True when the route test threw, a finding list or an error.
  threw: boolean;
  // The test's final status, written by the guard after the test. Missing
  // when the worker died first.
  status?: string;
  // What the test was expected to end with, written with status: "passed"
  // unless the suite file called test.fail(), test.fixme() or test.skip().
  expectedStatus?: string;
  // Which try this was, written with status: 0 on the first. More means the
  // route test ran again after a failure, and a pass then hides it.
  retry?: number;
  // Which repeat of the route test this is: testInfo.repeatEachIndex, 0
  // unless the command line set --repeat-each. Each repeat keeps its own
  // record, so a later repeat never writes over what an earlier one found.
  repeat: number;
  // The file and full title when this is a scenario. Missing for a route test.
  scenario?: string;
}

const recordsDir = (configDir: string): string => join(configDir, "a11y-results", ".run");

// What read returns, or null when the file or folder it reads is not there.
// Any other error is real.
function ifExists<T>(read: () => T): T | null {
  try {
    return read();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

// A hash, because a scenario's title can hold what a file name cannot. The
// repeat is part of it: --repeat-each runs a route more than once in one
// project, and one file would keep only the repeat that wrote last. So is a
// scenario's full title: two scenarios may share the last part, which the teardown
// reports.
function recordFile({ configDir, project, where, repeat, scenario = "" }: RecordAt): string {
  const name = createHash("sha256")
    .update(`${project}\n${where}\n${repeat}\n${scenario}`)
    .digest("hex");
  return join(recordsDir(configDir), `${name.slice(0, 32)}.json`);
}

// Every file of one kind. No folder means no test has written a record yet;
// any other error is real. A worker that is killed while it writes leaves half
// a file, and so does a copy that stops on the way.
function readAll<T>(configDir: string, extension: string): T[] {
  const dir = recordsDir(configDir);
  const names = ifExists(() => readdirSync(dir)) ?? [];
  return names
    .filter((name) => name.endsWith(extension))
    .map((name) => {
      const text = readFileSync(join(dir, name), "utf8");
      try {
        return JSON.parse(text) as T;
      } catch {
        throw new Error(
          `The file ${oneLine(name)} in a11y-results/.run/ is cut off. The worker that wrote it was stopped, or the copy was. Run that part, or the whole run, again.`,
        );
      }
    });
}

export function writeRecord(configDir: string, record: RunRecord): void {
  mkdirSync(recordsDir(configDir), { recursive: true });
  writeFileSync(recordFile({ configDir, ...record }), JSON.stringify(record));
}

// Changes some fields of a record already written. A test that wrote no
// record never started, so there is nothing to change.
export function updateRecord(at: RecordAt, change: Partial<RunRecord>): void {
  const file = recordFile(at);
  const text = ifExists(() => readFileSync(file, "utf8"));
  if (text === null) return;
  writeFileSync(file, JSON.stringify({ ...(JSON.parse(text) as RunRecord), ...change }));
}

export function readRecords(configDir: string): RunRecord[] {
  return readAll<RunRecord>(configDir, ".json");
}

export function clearRecords(configDir: string): void {
  rmSync(recordsDir(configDir), { recursive: true, force: true });
}

// Not .json, so readRecords never takes a part file for a record.
const PART = ".part";

export function writePart(configDir: string, part: RunPart): void {
  mkdirSync(recordsDir(configDir), { recursive: true });
  writeFileSync(join(recordsDir(configDir), `${part.current}${PART}`), JSON.stringify(part));
}

export function readParts(configDir: string): RunPart[] {
  return readAll<RunPart>(configDir, PART);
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
  return ifExists(() => readFileSync(join(configDir, "a11y-baseline.json"), "utf8"));
}
