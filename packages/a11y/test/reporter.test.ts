import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { FullResult, TestCase, TestResult } from "@playwright/test/reporter";
import { ATTACHMENT, type RouteReport } from "../src/report.ts";
import WardA11yReporter from "../src/reporter.ts";
import { finding } from "../src/rules.ts";

const report: RouteReport = {
  project: "dark-nb",
  where: "/about",
  failing: [finding("structure/lang", "/about", "html", "No lang.")],
  known: [],
  warnings: [],
  doubled: [],
};

const result = (
  attachments: TestResult["attachments"],
  status: TestResult["status"] = "failed",
): TestResult => ({ attachments, status }) as TestResult;

const attach = (data: RouteReport) => ({
  name: ATTACHMENT,
  contentType: "application/json",
  body: Buffer.from(JSON.stringify(data)),
});

const attached = result([
  { name: "trace", contentType: "application/zip", path: "trace.zip" },
  attach(report),
]);

const ENV_KEYS = ["GITHUB_ACTIONS", "GITHUB_STEP_SUMMARY", "WARD_A11Y_SHARD"] as const;

function saveEnv(): Record<string, string | undefined> {
  return Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));
}

function restoreEnv(before: Record<string, string | undefined>): void {
  for (const key of ENV_KEYS) {
    const value = before[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

// Runs a reporter with GitHub's summary file pointing at a temp folder and
// returns what it wrote there.
function summaryOf(run: (reporter: WardA11yReporter) => void): string {
  const dir = mkdtempSync(join(tmpdir(), "ward-a11y-reporter-"));
  const summary = join(dir, "summary.md");
  const before = saveEnv();
  try {
    process.env.GITHUB_STEP_SUMMARY = summary;
    run(new WardA11yReporter());
    return readFileSync(summary, "utf8");
  } finally {
    restoreEnv(before);
    rmSync(dir, { recursive: true, force: true });
  }
}

test("on GitHub the reporter prints the list, one annotation per rule and the job summary", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "ward-a11y-reporter-"));
  const summary = join(dir, "summary.md");
  const before = saveEnv();
  const log = t.mock.method(console, "log", () => {});
  try {
    process.env.GITHUB_ACTIONS = "true";
    process.env.GITHUB_STEP_SUMMARY = summary;
    const reporter = new WardA11yReporter();
    reporter.onTestEnd({} as TestCase, attached);
    reporter.onTestEnd({} as TestCase, result([], "passed"));
    reporter.onEnd({ status: "failed" } as FullResult);
    const printed = log.mock.calls.map((call) => String(call.arguments[0])).join("\n");
    assert.match(printed, /ward-a11y findings/);
    assert.match(printed, /^::error title=ward-a11y structure\/lang::/m);
    assert.match(
      readFileSync(summary, "utf8"),
      /\| \/about \| WCAG 3\.1\.1 \| structure\/lang \| 1 \|/,
    );
    assert.doesNotMatch(readFileSync(summary, "utf8"), /not in this table/);
    // A run that failed in the setup or the teardown must not read as clean.
    new WardA11yReporter().onEnd({ status: "failed" } as FullResult);
    assert.match(
      readFileSync(summary, "utf8"),
      /The run failed\. See the log and the annotations\./,
    );
    assert.doesNotMatch(readFileSync(summary, "utf8"), /Some failures are not in this table\./);
  } finally {
    restoreEnv(before);
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a part's summary says that the whole-run checks come later", () => {
  const text = summaryOf((reporter) => {
    process.env.WARD_A11Y_SHARD = "1/2";
    reporter.onEnd({ status: "passed" } as FullResult);
  });
  assert.match(text, /Part 1 of 2\. The checks that need the whole run come in the merge\./);
});

test("on my machine it prints the list and nothing else, and a clean run prints nothing", (t) => {
  const before = saveEnv();
  const log = t.mock.method(console, "log", () => {});
  try {
    delete process.env.GITHUB_ACTIONS;
    delete process.env.GITHUB_STEP_SUMMARY;
    const reporter = new WardA11yReporter();
    reporter.onTestEnd({} as TestCase, attached);
    reporter.onEnd({ status: "failed" } as FullResult);
    const printed = log.mock.calls.map((call) => String(call.arguments[0])).join("\n");
    assert.match(printed, /ward-a11y findings/);
    assert.doesNotMatch(printed, /^::/m);

    log.mock.resetCalls();
    new WardA11yReporter().onEnd({ status: "passed" } as FullResult);
    assert.equal(log.mock.callCount(), 0);
  } finally {
    restoreEnv(before);
  }
});

test("an attachment that is not valid JSON is skipped, never thrown", (t) => {
  t.mock.method(console, "log", () => {});
  const reporter = new WardA11yReporter();
  const broken = result([
    { name: ATTACHMENT, contentType: "application/json", body: Buffer.from("{ not json") },
  ]);
  assert.doesNotThrow(() => reporter.onTestEnd({} as TestCase, broken));
});

test("a setup refusal has no reports: the summary says the run failed outside them", (t) => {
  t.mock.method(console, "log", () => {});
  const text = summaryOf((reporter) => reporter.onEnd({ status: "failed" } as FullResult));
  assert.doesNotMatch(text, /No findings\./);
  assert.match(text, /### ward-a11y/);
  assert.match(text, /The run failed\. See the log and the annotations\./);
  assert.doesNotMatch(text, /Some failures are not in this table\./);
});

test("a failed test with no report beside a failed route adds the line to the table", (t) => {
  t.mock.method(console, "log", () => {});
  const text = summaryOf((reporter) => {
    reporter.onTestEnd({} as TestCase, attached);
    reporter.onTestEnd({} as TestCase, result([], "failed"));
    reporter.onEnd({ status: "failed" } as FullResult);
  });
  assert.match(text, /\| \/about \| WCAG 3\.1\.1 \| structure\/lang \| 1 \|/);
  assert.match(text, /Some failures are not in this table\./);
});

test("an error reported by Playwright adds the line even when every route failure is shown", (t) => {
  t.mock.method(console, "log", () => {});
  const text = summaryOf((reporter) => {
    reporter.onTestEnd({} as TestCase, attached);
    reporter.onError();
    reporter.onEnd({ status: "failed" } as FullResult);
  });
  assert.match(text, /structure\/lang/);
  assert.match(text, /Some failures are not in this table\./);
});

test("a route test that failed only on a multi-match is a route failure, not an outside one", (t) => {
  t.mock.method(console, "log", () => {});
  const multiOnly: RouteReport = { ...report, failing: [], known: [], warnings: [] };
  const text = summaryOf((reporter) => {
    reporter.onTestEnd({} as TestCase, result([attach(multiOnly)], "failed"));
    reporter.onEnd({ status: "failed" } as FullResult);
  });
  assert.doesNotMatch(text, /No findings\./);
  assert.match(text, /The run failed\. See the log and the annotations\./);
  assert.doesNotMatch(text, /not in this table/);
});

test("a green run with no findings still says so", (t) => {
  t.mock.method(console, "log", () => {});
  const clean: RouteReport = { ...report, failing: [] };
  const text = summaryOf((reporter) => {
    reporter.onTestEnd({} as TestCase, result([attach(clean)], "passed"));
    reporter.onEnd({ status: "passed" } as FullResult);
  });
  assert.match(text, /No findings\./);
  assert.doesNotMatch(text, /The run failed/);
});

test("a skipped test without a report is not an outside failure", (t) => {
  t.mock.method(console, "log", () => {});
  const text = summaryOf((reporter) => {
    reporter.onTestEnd({} as TestCase, result([], "skipped"));
    reporter.onTestEnd({} as TestCase, attached);
    reporter.onEnd({ status: "failed" } as FullResult);
  });
  assert.match(text, /structure\/lang/);
  assert.doesNotMatch(text, /not in this table/);
});

test("a report attached before doubled existed is read as having none", (t) => {
  t.mock.method(console, "log", () => {});
  const older = {
    project: "dark-nb",
    where: "/about",
    failing: report.failing,
    known: [],
    warnings: [],
  };
  const body = Buffer.from(JSON.stringify(older));
  const text = summaryOf((reporter) => {
    reporter.onTestEnd(
      {} as TestCase,
      result([{ name: ATTACHMENT, contentType: "application/json", body }]),
    );
    reporter.onEnd({ status: "failed" } as FullResult);
  });
  assert.match(text, /\| \/about \| WCAG 3\.1\.1 \| structure\/lang \| 1 \|/);
});

test("a route red only from a double match gets a summary that names the entry", (t) => {
  t.mock.method(console, "log", () => {});
  const doubledOnly: RouteReport = { ...report, failing: [], doubled: ["structure/one-h1 h1"] };
  const text = summaryOf((reporter) => {
    reporter.onTestEnd({} as TestCase, result([attach(doubledOnly)], "failed"));
    reporter.onEnd({ status: "failed" } as FullResult);
  });
  assert.match(text, /^- \/about: structure\/one-h1 h1$/m);
  assert.doesNotMatch(text, /No findings\.|No new findings|The run failed|not in this table/);
});

test("a route test that passed with failing findings, beside a teardown error, keeps its row and adds the line", (t) => {
  t.mock.method(console, "log", () => {});
  const text = summaryOf((reporter) => {
    reporter.onTestEnd({} as TestCase, result([attach(report)], "passed"));
    reporter.onError();
    reporter.onEnd({ status: "failed" } as FullResult);
  });
  assert.match(text, /\| \/about \| WCAG 3\.1\.1 \| structure\/lang \| 1 \|/);
  assert.match(text, /Some failures are not in this table\./);
});
