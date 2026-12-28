import { oneLine } from "./rules.ts";

// The package's own test guards every test it runs: it is how a route test's
// final status reaches the run record. One worker runs one test at a time, so
// one slot per worker process is enough.

export interface RecordAt {
  configDir: string;
  project: string;
  where: string;
  // testInfo.repeatEachIndex: each repeat of a route test has its own record.
  repeat: number;
  // The file and full title of a scenario, so two that share a title keep a
  // record each. Missing for a route test.
  scenario?: string;
}

let guarded: string | undefined;
let record: RecordAt | undefined;
let misuse: string | undefined;

// Every attempt of a test starts here, a retry too, so a record from an
// earlier attempt never counts against the next one.
export function enterGuard(testId: string): void {
  guarded = testId;
  record = undefined;
  misuse = undefined;
}

export function isGuarded(testId: string): boolean {
  return guarded === testId;
}

// A route test names its run record, so the guard can write the final status
// into it once the test is over. One test holds one record: a test that runs
// a second route would write its status into the last route's record only,
// and the routes before it could fail unseen. So the second one throws, and
// the guard keeps the first such error, so the test fails with it even when
// the suite file catches it.
export function registerRecord(testId: string, at: RecordAt): void {
  if (guarded !== testId) return;
  if (record !== undefined) {
    misuse ??= oneLine(
      `ward-a11y: one test ran ${record.where} and then ${at.where}. Each route needs its own test, so its status reaches its own record: e2e/a11y/suite.spec.ts hands defineSuite a function that registers one test per call, and is one line: defineSuite((title, body) => test(title, body));`,
    );
    throw new Error(misuse);
  }
  record = at;
}

// The error a guarded test ran into by running more than one route, if any.
export function guardError(testId: string): string | undefined {
  return guarded === testId ? misuse : undefined;
}

// Ends the guard and hands back the record the test registered, if any.
export function leaveGuard(testId: string): RecordAt | undefined {
  if (guarded !== testId) return undefined;
  const at = record;
  guarded = undefined;
  record = undefined;
  misuse = undefined;
  return at;
}
