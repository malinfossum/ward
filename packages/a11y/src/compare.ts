import type { TestInfo } from "@playwright/test";
import { type BaselineEntry, checkBaseline, matchFindings, utcDay } from "./baseline.ts";
import { sameWhere } from "./paths.ts";
import { readBaselineText } from "./records.ts";
import { ATTACHMENT, describeEntry, type RouteReport } from "./report.ts";
import type { Finding } from "./rules.ts";

export const emptyReport = (project: string, where: string): RouteReport => ({
  project,
  where,
  failing: [],
  known: [],
  warnings: [],
  doubled: [],
});

// Holds what one route or scenario found against its baseline entries. The
// setup has already refused a baseline file with errors; here it is only read.
export function compareWithBaseline(
  at: { configDir: string; project: string; where: string },
  findings: Finding[],
): { report: RouteReport; matched: string[]; multi: BaselineEntry[] } {
  const { entries } = checkBaseline(readBaselineText(at.configDir), utcDay(new Date()));
  const mine = entries.filter((entry) => sameWhere(entry.where, at.where));
  // matchFindings counts every finding it gets toward a double match, so it
  // only ever sees the findings of one project and one route or scenario.
  const { unlisted, known, multi, matched } = matchFindings(findings, mine);
  const report: RouteReport = {
    ...emptyReport(at.project, at.where),
    failing: unlisted,
    known,
    warnings: findings.filter((found) => found.label === "warning"),
    doubled: multi.map(describeEntry),
  };
  return { report, matched, multi };
}

export const attachReport = (testInfo: TestInfo, report: RouteReport): Promise<void> =>
  testInfo.attach(ATTACHMENT, { body: JSON.stringify(report), contentType: "application/json" });
