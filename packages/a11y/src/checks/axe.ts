import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { AxeBuilder } from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import type { AxeResults, NodeResult, Result } from "axe-core";
import { installPageHelpers } from "../inpage.ts";
import { type Finding, oneLine } from "../rules.ts";
import type { CheckContext } from "./types.ts";

// All five are named: wcag22aa alone runs one rule.
export const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] as const;
export const AXE_WARN_TAG = "best-practice";
// My own structure checks cover these, so axe does not report them twice.
// Three are best-practice rules. The other three run under the five tags:
// structure/title-empty covers document-title, and structure/lang covers
// html-has-lang and html-lang-valid (lang must match the route's listed
// language, so an invalid primary subtag already fails there). axe runs in
// every theme and structure in the primary theme only, and neither the title
// nor the language changes with the theme.
export const AXE_OFF = [
  "document-title",
  "heading-order",
  "html-has-lang",
  "html-lang-valid",
  "landmark-one-main",
  "page-has-heading-one",
] as const;

const WCAG_TAGS: readonly string[] = AXE_TAGS;

// Resolved from this file, so a newer axe-core that a repo hoists to its root
// is never the one that runs: npm nests the pinned copy under the package.
const requireHere = createRequire(import.meta.url);
let pinnedSource: string | undefined;

export function axeSource(): string {
  pinnedSource ??= readFileSync(requireHere.resolve("axe-core/axe.min.js"), "utf8");
  return pinnedSource;
}

// The axe-core this package pins, read from its own package.json, which ships
// in the tarball: src/checks/ and dist/checks/ are both two folders down.
let pinnedVersion: string | undefined;

export function pinnedAxe(): string {
  pinnedVersion ??= (() => {
    const text = readFileSync(new URL("../../package.json", import.meta.url), "utf8");
    const pkg = JSON.parse(text) as { dependencies?: Record<string, string> };
    return pkg.dependencies?.["axe-core"] ?? "";
  })();
  return pinnedVersion;
}

// wcag111 is 1.1.1 and wcag1410 is 1.4.10: a principle and a guideline are one
// digit each. The level tags (wcag2a, wcag21aa) have letters and never match.
export function criterionOf(tags: readonly string[]): string | undefined {
  const found = new Set<string>();
  for (const tag of tags) {
    const match = /^wcag(\d)(\d)(\d{1,2})$/.exec(tag);
    if (match) found.add(`${match[1]}.${match[2]}.${match[3]}`);
  }
  return found.size > 0 ? [...found].join(", ") : undefined;
}

const parts = (value: unknown): string[] =>
  Array.isArray(value) ? value.flatMap(parts) : [String(value)];

// axe's own selector for an element inside a shadow root or a frame.
export function axeTargetText(target: unknown): string {
  return parts(target).join(" >>> ");
}

// The first line of axe's failure summary that says what is wrong. The lines
// that start with "Fix" are headings.
function detailOf(node: NodeResult): string {
  return (
    (node.failureSummary ?? "")
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find((line) => line !== "" && !line.startsWith("Fix ")) ?? ""
  );
}

function messageOf(rule: Result, node: NodeResult): string {
  const detail = detailOf(node);
  return oneLine(detail === "" ? rule.help : `${rule.help}. ${detail}`);
}

// Pure: axe's results as findings. A rule under the five tags is WCAG; any
// other violation (best-practice) is a warning. An incomplete result is never
// a failure and never dropped: it is a warning that asks for a manual look.
export function axeFindings(
  results: Pick<AxeResults, "violations" | "incomplete">,
  where: string,
  targetOf: (node: NodeResult) => string,
): Finding[] {
  const out: Finding[] = [];
  for (const rule of results.violations) {
    const wcag = rule.tags.some((tag) => WCAG_TAGS.includes(tag));
    const criterion = wcag ? criterionOf(rule.tags) : undefined;
    for (const node of rule.nodes) {
      out.push({
        label: wcag ? "wcag" : "warning",
        rule: `axe/${oneLine(rule.id)}`,
        ...(criterion ? { criterion } : {}),
        where,
        target: targetOf(node),
        message: messageOf(rule, node),
        help: oneLine(rule.helpUrl),
      });
    }
  }
  for (const rule of results.incomplete) {
    for (const node of rule.nodes) {
      out.push({
        label: "warning",
        rule: `axe-review/${oneLine(rule.id)}`,
        where,
        target: targetOf(node),
        message: `Needs a manual look: ${messageOf(rule, node)}`,
        help: oneLine(rule.helpUrl),
      });
    }
  }
  return out;
}

// The package hands axe its pinned source, so any other version in the result
// means another copy reached the page. That is not a finding: the run stops.
export function assertEngine(ran: string, pin: string = pinnedAxe()): void {
  if (ran === pin) return;
  throw new Error(
    `ward-a11y: axe-core ${oneLine(ran)} ran, and this package pins ${pin}. Its rules would not match the rule list the baseline checks against. "npm ls axe-core" shows which copy was installed where.`,
  );
}

// axe writes selectors from class names, which change with every build in a
// repo that hashes them. A selector that finds exactly one element in the main
// document is rewritten to the package's own (the nearest unique id that no
// library generated, or a tag path), so a baseline entry keeps matching. For
// a target inside a shadow root, axe's first part selects the host in the main
// document: the host is rewritten the same way and axe's parts inside the root
// stay. A target in a frame keeps axe's parts.
async function stableTargets(page: Page, nodes: NodeResult[]): Promise<string[]> {
  // Per node: the part that selects in the main document, and the parts below
  // it inside a shadow root.
  const split = nodes.map((node): [head: string | null, inside: string[]] => {
    const [first, ...frames] = node.target;
    if (frames.length > 0) return [null, []];
    if (typeof first === "string") return [first, []];
    if (Array.isArray(first)) {
      const [host, ...inside] = parts(first);
      return [host ?? null, inside];
    }
    return [null, []];
  });
  const plain = split.map(([head]) => head);
  const ours = await page.evaluate((selectors: (string | null)[]) => {
    const { selector } = globalThis.__wardA11y;
    return selectors.map((css) => {
      if (css === null) return null;
      let hits: NodeListOf<Element>;
      try {
        hits = document.querySelectorAll(css);
      } catch (error) {
        // axe can write a selector querySelectorAll rejects; that target keeps
        // axe's own. Any other error is a real fault and must not be hidden.
        if (error instanceof DOMException && error.name === "SyntaxError") return null;
        throw error;
      }
      const [only] = hits;
      return hits.length === 1 && only ? selector(only) : null;
    });
  }, plain);
  return nodes.map((node, index) => {
    const mine = ours[index];
    const inside = split[index]?.[1] ?? [];
    return mine ? [mine, ...inside].join(" >>> ") : axeTargetText(node.target);
  });
}

export async function checkAxe(
  page: Page,
  ctx: CheckContext,
  scope: { include?: string; source?: string } = {},
): Promise<Finding[]> {
  await installPageHelpers(page);
  let builder = new AxeBuilder({ page, axeSource: scope.source ?? axeSource() })
    .withTags([...AXE_TAGS, AXE_WARN_TAG])
    .disableRules([...AXE_OFF]);
  if (scope.include !== undefined) builder = builder.include(scope.include);
  const results = await builder.analyze();
  assertEngine(results.testEngine.version);
  const nodes = [...results.violations, ...results.incomplete].flatMap((rule) => rule.nodes);
  const targets = await stableTargets(page, nodes);
  const byNode = new Map(nodes.map((node, index) => [node, targets[index] ?? ""]));
  return axeFindings(results, ctx.where, (node) => byNode.get(node) ?? axeTargetText(node.target));
}
