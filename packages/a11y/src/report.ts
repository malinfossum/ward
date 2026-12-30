import { type BaselineEntry, entryKey, pasteReady } from "./baseline.ts";
import { isRoute } from "./paths.ts";
import { type Finding, oneLine, plural } from "./rules.ts";

export { plural };

// The name of the attachment a route test hangs its report on, which the
// reporter reads back.
export const ATTACHMENT = "ward-a11y-findings";

export interface RouteReport {
  project: string;
  where: string;
  failing: Finding[];
  known: Finding[];
  warnings: Finding[];
  // One line per baseline entry that matched more than one finding in this
  // route test. That alone fails the route, and leaves nothing in failing.
  doubled: string[];
}

// The words a message uses for a baseline entry. Its parts come from a file a
// pull request controls.
export const describeEntry = (entry: { rule: string; target: string }): string =>
  oneLine(`${entry.rule} ${entry.target}`);

// Workflow commands end at a line break and decode %, so both are escaped. A
// property also ends at a colon or a comma.
const escapeData = (text: string): string =>
  text.replaceAll("%", "%25").replaceAll("\r", "%0D").replaceAll("\n", "%0A");
const escapeProperty = (text: string): string =>
  escapeData(text).replaceAll(":", "%3A").replaceAll(",", "%2C");
const escapeCell = (text: string): string =>
  [..."|`[]*_!"]
    .reduce(
      (out, char) => out.replaceAll(char, `\\${char}`),
      oneLine(text).replaceAll("\\", "\\\\"),
    )
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;");

// A report never presents a house rule as a WCAG failure.
export function labelText(found: Finding): string {
  if (found.label === "wcag") return `WCAG ${found.criterion ?? ""}`.trim();
  return found.label === "house" ? "house rule" : "warning";
}

function findingLines(found: Finding, indent: string, suffix = ""): string[] {
  return [
    `${indent}${labelText(found)}  ${found.rule}  ${oneLine(found.target)}${suffix}`,
    `${indent}  ${oneLine(found.message)}`,
    `${indent}  fix: ${found.help}`,
  ];
}

// What a route test throws. It is complete without the reporter, because
// --reporter on the command line replaces mine.
export function failureMessage(report: RouteReport, multi: BaselineEntry[]): string {
  const head = `${oneLine(report.where)} (${oneLine(report.project)})`;
  const first =
    report.failing.length === 0 && multi.length > 0
      ? multi.length === 1
        ? `${head}: a baseline entry matches more than one finding`
        : `${head}: ${multi.length} baseline entries match more than one finding`
      : `${head}: ${plural(report.failing.length, "finding")} not in the baseline`;
  const lines = [first];
  for (const found of report.failing) lines.push(...findingLines(found, "  "));
  for (const entry of multi) {
    lines.push(
      `  The baseline entry ${describeEntry(entry)} matches more than one finding here. One entry covers one element.`,
    );
  }
  if (report.failing.length > 0) {
    lines.push(
      "",
      "To accept a finding for now, paste its entry into a11y-baseline.json and fill in reason, issue and expires:",
      // ##[ is a runner command anywhere in a line, and \u0023 is # in JSON.
      pasteReady(report.failing).replaceAll("##[", "#\\u0023["),
    );
  }
  return lines.join("\n");
}

interface Row {
  found: Finding;
  projects: string[];
}

// Failing findings and warnings by route, each element once with the projects
// it showed up in.
function byRoute(reports: RouteReport[]): Map<string, Map<string, Row>> {
  const routes = new Map<string, Map<string, Row>>();
  for (const report of reports) {
    for (const found of [...report.failing, ...report.warnings]) {
      const rows = routes.get(report.where) ?? new Map<string, Row>();
      routes.set(report.where, rows);
      const key = entryKey(found);
      const row = rows.get(key) ?? { found, projects: [] };
      rows.set(key, row);
      if (!row.projects.includes(report.project)) row.projects.push(report.project);
    }
  }
  return routes;
}

export function terminalLines(reports: RouteReport[]): string[] {
  const lines: string[] = [];
  const known = new Map<string, Set<string>>();
  const doubled = new Map<string, Set<string>>();
  for (const report of reports) {
    for (const found of report.known) {
      const keys = known.get(report.where) ?? new Set<string>();
      known.set(report.where, keys);
      keys.add(entryKey(found));
    }
    for (const line of report.doubled) {
      const entries = doubled.get(report.where) ?? new Set<string>();
      doubled.set(report.where, entries);
      entries.add(line);
    }
  }
  const routes = byRoute(reports);
  for (const where of new Set([...routes.keys(), ...doubled.keys(), ...known.keys()])) {
    lines.push("", oneLine(where));
    for (const row of routes.get(where)?.values() ?? []) {
      lines.push(...findingLines(row.found, "  ", `  (${row.projects.join(", ")})`));
    }
    for (const line of doubled.get(where) ?? []) {
      lines.push(
        `  The baseline entry ${oneLine(line)} matches more than one finding. One entry covers one element.`,
      );
    }
    const count = known.get(where)?.size ?? 0;
    if (count > 0) lines.push(`  ${plural(count, "known finding")}, listed in the baseline`);
  }
  if (lines.length > 0) lines.unshift("ward-a11y findings");
  return lines;
}

// The baseline entries that matched more than one finding, each route and
// entry once across projects. Empty when there are none.
function doubledBlock(reports: RouteReport[]): string[] {
  const items = new Set<string>();
  for (const report of reports) {
    for (const line of report.doubled) {
      items.add(`- ${escapeCell(report.where)}: ${escapeCell(line)}`);
    }
  }
  if (items.size === 0) return [];
  return [
    "",
    "These baseline entries match more than one finding each. One entry covers one element:",
    "",
    ...items,
  ];
}

export function summaryTable(reports: RouteReport[]): string {
  const rows = new Map<string, { where: string; found: Finding; targets: Set<string> }>();
  for (const [where, found] of [...byRoute(reports)].flatMap(([route, byKey]) =>
    [...byKey.values()].map((row) => [route, row.found] as const),
  )) {
    const key = JSON.stringify([where, found.rule]);
    const row = rows.get(key) ?? { where, found, targets: new Set<string>() };
    rows.set(key, row);
    row.targets.add(found.target);
  }
  const doubled = doubledBlock(reports);
  if (rows.size === 0) {
    // A run red only from a double match has no rows and must not read as clean.
    if (doubled.length > 0) return ["### ward-a11y", ...doubled, ""].join("\n");
    const baselined = new Set(
      reports.flatMap((r) => r.known.map((found) => `${r.where}|${entryKey(found)}`)),
    ).size;
    if (baselined === 0) return "### ward-a11y\n\nNo findings.\n";
    const verb = baselined === 1 ? "is" : "are";
    return `### ward-a11y\n\nNo new findings. ${baselined} ${verb} listed in the baseline.\n`;
  }
  const sorted = [...rows.values()].sort(
    (a, b) => a.where.localeCompare(b.where) || a.found.rule.localeCompare(b.found.rule),
  );
  return [
    "### ward-a11y",
    "",
    "| Route or scenario | Label | Rule | Count |",
    "|---|---|---|---|",
    ...sorted.map(
      (row) =>
        `| ${escapeCell(row.where)} | ${escapeCell(labelText(row.found))} | ${escapeCell(row.found.rule)} | ${row.targets.size} |`,
    ),
    ...doubled,
    "",
  ].join("\n");
}

// "on 2 routes", "in 1 scenario" or both.
function placesOf(wheres: ReadonlySet<string>): string {
  const routes = [...wheres].filter(isRoute).length;
  const scenarios = wheres.size - routes;
  return [
    ...(routes > 0 ? [`on ${plural(routes, "route")}`] : []),
    ...(scenarios > 0 ? [`in ${plural(scenarios, "scenario")}`] : []),
  ].join(" and ");
}

// One annotation per rule, so a pull request shows ten rules and not three
// hundred elements.
export function annotations(reports: RouteReport[]): string[] {
  const rules = new Map<string, { first: Finding; keys: Set<string>; routes: Set<string> }>();
  for (const [where, byKey] of byRoute(reports)) {
    for (const { found } of byKey.values()) {
      const rule = rules.get(found.rule) ?? { first: found, keys: new Set(), routes: new Set() };
      rules.set(found.rule, rule);
      rule.keys.add(entryKey(found));
      rule.routes.add(where);
    }
  }
  return [...rules.values()].map(({ first, keys, routes }) => {
    const kind = first.label === "warning" ? "warning" : "error";
    const text = `${labelText(first)}: ${plural(keys.size, "finding")} ${placesOf(routes)}. First: ${first.where} ${first.target}: ${first.message} Fix: ${first.help}`;
    return `::${kind} title=${escapeProperty(`ward-a11y ${first.rule}`)}::${escapeData(oneLine(text))}`;
  });
}

// One line from the setup or the teardown: a workflow command on GitHub, a
// plain line on my machine.
export function annotate(kind: "warning" | "error", text: string): string {
  const line = oneLine(text);
  return process.env.GITHUB_ACTIONS
    ? `::${kind}::${escapeData(line)}`
    : `ward-a11y ${kind}: ${line}`;
}
