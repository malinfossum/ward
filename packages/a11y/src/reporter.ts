import { appendFileSync } from "node:fs";
import type { FullResult, Reporter, TestCase, TestResult } from "@playwright/test/reporter";
import {
  ATTACHMENT,
  annotations,
  type RouteReport,
  summaryTable,
  terminalLines,
} from "./report.ts";
import { shardFrom } from "./shards.ts";

// Prints what the route tests found. It reads the report each test attached
// and decides nothing: --reporter on the command line replaces it, and the
// run passes or fails the same.
export default class WardA11yReporter implements Reporter {
  #reports: RouteReport[] = [];
  #routeFailed = false;
  #unreported = false;

  onTestEnd(_test: TestCase, result: TestResult): void {
    const failed = ["failed", "timedOut", "interrupted"].includes(result.status);
    if (failed && !result.attachments.some((a) => a.name === ATTACHMENT)) {
      this.#unreported = true;
    }
    for (const attachment of result.attachments) {
      if (attachment.name !== ATTACHMENT || !attachment.body) continue;
      // A route test that attached its report and did not pass failed on the
      // route, also when the only cause was a baseline entry that matched
      // more than one finding, which leaves nothing in `failing`.
      if (result.status !== "passed") this.#routeFailed = true;
      try {
        // A report from an older package version has no doubled list.
        const parsed = JSON.parse(attachment.body.toString("utf8")) as RouteReport;
        this.#reports.push({ ...parsed, doubled: parsed.doubled ?? [] });
      } catch {
        // A report that cannot be read is left out; the test's own error stands.
      }
    }
  }

  // Playwright reports errors in the global setup and teardown here.
  onError(): void {
    this.#unreported = true;
  }

  onEnd(result: FullResult): void {
    const lines = terminalLines(this.#reports);
    if (lines.length > 0) console.log(lines.join("\n"));
    if (process.env.GITHUB_ACTIONS) {
      for (const line of annotations(this.#reports)) console.log(line);
    }
    const path = process.env.GITHUB_STEP_SUMMARY;
    if (!path) return;
    const red = result.status !== "passed";
    let text = summaryTable(this.#reports);
    // A red run never says "No findings.": the failure may be one the reports
    // do not show, such as a refusal in the setup or the teardown.
    let replaced = false;
    if (red && text === summaryTable([])) {
      text = "### ward-a11y\n\nThe run failed. See the log and the annotations.\n";
      replaced = true;
    }
    // The replacement already points at the log, so it needs no second line.
    if (red && !replaced && (this.#unreported || !this.#routeFailed)) {
      text += "\nSome failures are not in this table. See the log and the annotations.\n";
    }
    // A part can be clean while the merge is red, so it never speaks for the run.
    const shard = shardFrom();
    if (shard) {
      text += `\nPart ${shard.current} of ${shard.total}. The checks that need the whole run come in the merge.\n`;
    }
    appendFileSync(path, text);
  }

  printsToStdio(): boolean {
    return true;
  }
}
