// The package's own test guards every test it runs: it is how a route test's
// final status reaches the run record. One worker runs one test at a time, so
// one slot per worker process is enough.

export interface RecordAt {
  configDir: string;
  project: string;
  where: string;
}

let guarded: string | undefined;
let record: RecordAt | undefined;

export function enterGuard(testId: string): void {
  guarded = testId;
  record = undefined;
}

export function isGuarded(testId: string): boolean {
  return guarded === testId;
}

// A route test names its run record, so the guard can write the final status
// into it once the test is over.
export function registerRecord(testId: string, at: RecordAt): void {
  if (guarded === testId) record = at;
}

// Ends the guard and hands back the record the test registered, if any.
export function leaveGuard(testId: string): RecordAt | undefined {
  if (guarded !== testId) return undefined;
  const at = record;
  guarded = undefined;
  record = undefined;
  return at;
}
