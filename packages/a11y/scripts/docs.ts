import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { AXE_RULES } from "../src/axeRules.ts";
import { criterionOf, pinnedAxe } from "../src/checks/axe.ts";
import { plural, RULES, SCENARIO_RULES } from "../src/rules.ts";

// Writes docs/coverage.md from docs/coverage.json, the rule list and axe-core's
// own tags. "npm run docs" runs it, and test/docs.test.ts compares the file.
export interface Criterion {
  id: string;
  name: string;
  level: "A" | "AA";
  status: "automated" | "partly" | "manual" | "not tested";
  note: string;
}

interface Coverage {
  criteria: Criterion[];
  ruleNotes: Record<string, string>;
}

const docs = new URL("../docs/", import.meta.url);

export const coverage = JSON.parse(
  readFileSync(new URL("coverage.json", docs), "utf8"),
) as Coverage;

const axe = createRequire(import.meta.url)("axe-core") as typeof import("axe-core");
const rules: [id: string, rule: { label: string; criterion?: string; title: string }][] =
  Object.entries(RULES);

export const ownRulesFor = (criterion: string): string[] =>
  rules.filter(([, rule]) => rule.criterion === criterion).map(([id]) => id);

export const axeRulesFor = (criterion: string): string[] =>
  axe
    .getRules()
    .filter(({ ruleId }) => AXE_RULES.includes(ruleId))
    .filter(({ tags }) => criterionOf(tags)?.split(", ").includes(criterion))
    .map(({ ruleId }) => ruleId)
    .sort();

const LABELS: Record<string, string> = { wcag: "WCAG", house: "house rule", warning: "warning" };
const STATUS = { automated: "automated", partly: "partly automated" } as const;

const link = (id: string): string => `[\`${id}\`](rules.md#${id.replaceAll("/", "")})`;
const row = (...cells: string[]): string =>
  `|${cells.map((cell) => (cell === "" ? " |" : ` ${cell} |`)).join("")}`;

function checkedBy(id: string): string {
  const count = axeRulesFor(id).length;
  const fromAxe = count > 0 ? [`[axe, ${plural(count, "rule")}](#axe-rules-by-criterion)`] : [];
  return [...ownRulesFor(id).map(link), ...fromAxe].join(", ");
}

export function render(): string {
  const { criteria, ruleNotes } = coverage;
  const count = (status: Criterion["status"]): number =>
    criteria.filter((item) => item.status === status).length;
  return `${[
    "# Ward a11y coverage",
    "",
    "`npm run docs` writes this page from `coverage.json` and the rules, so a change goes there.",
    "",
    "A green run does not mean that a site meets WCAG. This page says what a run checks and what it leaves to a person.",
    "",
    "- **Automated:** the run fails when a listed route breaks it as the page loads, within the limits in the last column. What opens later is on the [manual checklist](manual-checklist.md).",
    "- **Partly automated:** a rule catches some of the ways to break it. Where it only warns, the last column says so.",
    "- **Manual:** no rule decides it. It is on the [manual checklist](manual-checklist.md).",
    "- **Not tested:** neither the run nor the checklist covers it.",
    "",
    "## WCAG 2.2, level A and AA",
    "",
    `Of ${criteria.length} criteria, ${count("automated")} are automated, ${count("partly")} partly automated, ${count("manual")} manual and ${count("not tested")} not tested.`,
    "",
    row("Criterion", "Level", "Status", "Checked by", "Limits"),
    row("---", "---", "---", "---", "---"),
    ...criteria.map((item) =>
      row(
        `${item.id} ${item.name}`,
        item.level,
        item.status === "partly" ? STATUS.partly : item.status,
        checkedBy(item.id),
        item.note,
      ),
    ),
    "",
    "## axe rules by criterion",
    "",
    `From axe-core ${pinnedAxe()}. A rule can count for more than one criterion.`,
    "",
    ...criteria
      .filter((item) => axeRulesFor(item.id).length > 0)
      .map(
        (item) =>
          `- **${item.id}:** ${axeRulesFor(item.id)
            .map((id) => `\`${id}\``)
            .join(", ")}`,
      ),
    "",
    "## The package's own rules",
    "",
    "An automated rule runs on every listed route. A partly automated one runs only in a scenario that calls its helper. A warning never fails the run.",
    "",
    row("Rule", "Label", "Status", "What it asks for", "Limits"),
    row("---", "---", "---", "---", "---"),
    ...rules.map(([id, rule]) =>
      row(
        link(id),
        LABELS[rule.label] ?? rule.label,
        SCENARIO_RULES.includes(id) ? STATUS.partly : STATUS.automated,
        rule.title,
        ruleNotes[id] ?? "",
      ),
    ),
  ].join("\n")}\n`;
}

if (import.meta.main) writeFileSync(new URL("coverage.md", docs), render());
