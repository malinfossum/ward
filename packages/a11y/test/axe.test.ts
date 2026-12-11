import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import type { AxeResults, NodeResult } from "axe-core";
import { AXE_RULES } from "../src/axeRules.ts";
import {
  AXE_OFF,
  AXE_TAGS,
  assertEngine,
  axeFindings,
  axeTargetText,
  criterionOf,
  pinnedAxe,
} from "../src/checks/axe.ts";
import { failureMessage, type RouteReport, terminalLines } from "../src/report.ts";

// axe-core runs in plain Node: @axe-core/playwright imports it on load.
const axe = createRequire(import.meta.url)("axe-core") as typeof import("axe-core");

const OFF: readonly string[] = AXE_OFF;

// The rules switched off never run, so they are not in the snapshot.
test("the axe rules under the five tags are the snapshot", () => {
  const ids = axe
    .getRules([...AXE_TAGS])
    .filter((rule) => !rule.tags.includes("experimental") && !rule.tags.includes("deprecated"))
    .map((rule) => rule.ruleId)
    .filter((id) => !OFF.includes(id))
    .sort();
  // A bump that adds or removes a rule that can fail a build lands here.
  // Under 1.0.0 rules, a new failing rule is a major and waits for me.
  assert.deepEqual(ids, [...AXE_RULES]);
});

test("the installed axe-core is the version the package pins", () => {
  assert.equal(axe.version, pinnedAxe());
  assert.equal(pinnedAxe(), "4.14.1");
});

test("the rules my structure checks cover are off: three best-practice rules and three under the five tags", () => {
  const ids = (tags: string[]): string[] => axe.getRules(tags).map((rule) => rule.ruleId);
  const practice = ids(["best-practice"]);
  const wcag = ids([...AXE_TAGS]);
  assert.deepEqual(
    OFF.filter((id) => practice.includes(id) && !wcag.includes(id)),
    ["heading-order", "landmark-one-main", "page-has-heading-one"],
  );
  assert.deepEqual(
    OFF.filter((id) => wcag.includes(id)),
    ["document-title", "html-has-lang", "html-lang-valid"],
  );
  for (const id of OFF) assert.equal(AXE_RULES.includes(id), false, id);
});

test("criterionOf reads the criterion tags and ignores the level tags", () => {
  assert.equal(criterionOf(["cat.text-alternatives", "wcag2a", "wcag111"]), "1.1.1");
  assert.equal(criterionOf(["wcag21aa", "wcag1410"]), "1.4.10");
  assert.equal(criterionOf(["wcag22aa", "wcag2411"]), "2.4.11");
  assert.equal(criterionOf(["wcag2a", "wcag412", "wcag131"]), "4.1.2, 1.3.1");
  assert.equal(criterionOf(["wcag2a", "wcag412", "wcag412"]), "4.1.2");
  assert.equal(criterionOf(["best-practice", "cat.keyboard"]), undefined);
});

const node = (target: unknown, failureSummary?: string): NodeResult =>
  ({ target, failureSummary, html: "", any: [], all: [], none: [] }) as unknown as NodeResult;

const results = {
  violations: [
    {
      id: "image-alt",
      help: "Images must have alternative text",
      helpUrl: "https://dequeuniversity.com/rules/axe/4.14/image-alt?application=playwright",
      tags: ["cat.text-alternatives", "wcag2a", "wcag111"],
      nodes: [
        node(["img"], "Fix any of the following:\n  Element does not have an alt attribute\n  x"),
      ],
    },
    {
      id: "region",
      help: "All page content should be contained by landmarks",
      helpUrl: "https://dequeuniversity.com/rules/axe/4.14/region?application=playwright",
      tags: ["cat.keyboard", "best-practice"],
      nodes: [node(["p"])],
    },
  ],
  incomplete: [
    {
      id: "color-contrast",
      help: "Elements must meet minimum color contrast ratio thresholds",
      helpUrl: "https://dequeuniversity.com/rules/axe/4.14/color-contrast?application=playwright",
      tags: ["cat.color", "wcag2aa", "wcag143"],
      nodes: [node(["#hero"], "Fix any of the following:\r\n  ::error::spoofed\n")],
    },
  ],
} as unknown as Pick<AxeResults, "violations" | "incomplete">;

test("a tagged violation is WCAG with its criterion, a best-practice one is a warning", () => {
  const findings = axeFindings(results, "/about", (n) => axeTargetText(n.target));
  assert.deepEqual(findings[0], {
    label: "wcag",
    rule: "axe/image-alt",
    criterion: "1.1.1",
    where: "/about",
    target: "img",
    message: "Images must have alternative text. Element does not have an alt attribute",
    help: "https://dequeuniversity.com/rules/axe/4.14/image-alt?application=playwright",
  });
  assert.equal(findings[1]?.label, "warning");
  assert.equal(findings[1]?.rule, "axe/region");
  assert.equal(findings[1] && "criterion" in findings[1], false);
  assert.equal(findings[1]?.message, "All page content should be contained by landmarks");
});

test("an incomplete result is a warning under axe-review and asks for a manual look, on one line", () => {
  const [, , review] = axeFindings(results, "/about", (n) => axeTargetText(n.target));
  assert.equal(review?.rule, "axe-review/color-contrast");
  assert.equal(review?.label, "warning");
  assert.equal(review && "criterion" in review, false);
  assert.match(review?.message ?? "", /^Needs a manual look: Elements must meet/);
  assert.doesNotMatch(review?.message ?? "", /[\r\n]/);
});

test("axeTargetText joins shadow and frame parts with >>>", () => {
  assert.equal(axeTargetText(["#a"]), "#a");
  assert.equal(axeTargetText([["x-card", "img"]]), "x-card >>> img");
  assert.equal(axeTargetText(["iframe", "#inner"]), "iframe >>> #inner");
  assert.equal(axeTargetText([["x-a", ["x-b", "img"]]]), "x-a >>> x-b >>> img");
});

test("the engine guard passes the pin and stops any other version", () => {
  assert.doesNotThrow(() => assertEngine("4.14.1", "4.14.1"));
  assert.throws(
    () => assertEngine("4.15.0", "4.14.1"),
    /^Error: ward-a11y: axe-core 4\.15\.0 ran, and this package pins 4\.14\.1\./,
  );
});

test("an axe rule id or help URL with a line break never starts a printed line with ::", () => {
  // axe runs in the page's realm, so its rule id and help URL are page text too.
  const odd = {
    violations: [
      {
        id: "x\n::error::y",
        help: "Odd rule",
        helpUrl: "https://example.com/rule\n::error::z",
        tags: ["wcag2a", "wcag111"],
        nodes: [node(["img"])],
      },
    ],
    incomplete: [],
  } as unknown as Pick<AxeResults, "violations" | "incomplete">;
  const failing = axeFindings(odd, "/about", (n) => axeTargetText(n.target));
  assert.doesNotMatch(failing[0]?.rule ?? "", /[\r\n]/);
  assert.doesNotMatch(failing[0]?.help ?? "", /[\r\n]/);
  const report: RouteReport = {
    project: "dark-nb",
    where: "/about",
    failing,
    known: [],
    warnings: [],
    doubled: [],
  };
  const printed = [failureMessage(report, []), ...terminalLines([report])].join("\n");
  assert.doesNotMatch(printed, /^\s*::/m);
});
