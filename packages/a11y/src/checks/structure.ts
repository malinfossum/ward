import type { Page } from "@playwright/test";
import { pageState, readPage } from "../inpage.ts";
import { type Finding, finding } from "../rules.ts";
import type { CheckContext } from "./types.ts";

// The precondition for every other check: a blank page would pass them all.
export async function checkMain(page: Page, ctx: CheckContext): Promise<Finding[]> {
  const { hasMain } = await readPage(page, pageState);
  if (hasMain) return [];
  return [
    finding(
      "structure/main",
      ctx.where,
      "main",
      'The page rendered no main landmark (<main> or role="main") with content, so nothing else on it was checked.',
    ),
  ];
}

export async function checkStructure(page: Page, ctx: CheckContext): Promise<Finding[]> {
  const facts = await page.evaluate(() => {
    const { selector, rendered } = globalThis.__wardA11y;
    const headings = [...document.querySelectorAll("h1, h2, h3, h4, h5, h6")]
      .filter(rendered)
      .map((el) => ({ level: Number(el.localName.slice(1)), target: selector(el) }));
    const live =
      '[role="status"], [role="alert"], output, [aria-live="polite"], [aria-live="assertive"]';
    const regions = [...document.querySelectorAll(live)]
      .filter(rendered)
      .filter((el) => el.getAttribute("aria-live") !== "off")
      // A log, timer or marquee is not a status or alert region, whatever
      // aria-live says. Any other element with aria-live is decided by it.
      .filter((el) => !["log", "timer", "marquee"].includes(el.getAttribute("role") ?? ""))
      .map((el) => {
        // An explicit aria-live decides the politeness over the role.
        const explicit = el.getAttribute("aria-live");
        const assertive =
          explicit === "assertive" || (explicit === null && el.getAttribute("role") === "alert");
        return {
          kind: assertive ? ("alert" as const) : ("status" as const),
          filled: (el.textContent ?? "").trim() !== "",
          target: selector(el),
        };
      });
    return {
      lang: document.documentElement.getAttribute("lang"),
      title: document.title.trim(),
      headings,
      regions,
    };
  });

  const out: Finding[] = [];
  const add = (rule: Parameters<typeof finding>[0], target: string, message: string): void => {
    out.push(finding(rule, ctx.where, target, message));
  };

  // The route's language is the primary subtag: nb accepts nb and nb-NO.
  const primary = (facts.lang ?? "").split("-")[0]?.toLowerCase() ?? "";
  if (facts.lang === null) {
    add("structure/lang", "html", "<html> has no lang attribute.");
  } else if (facts.lang.trim() === "") {
    add("structure/lang", "html", "<html> has an empty lang.");
  } else if (primary !== ctx.lang.toLowerCase()) {
    add(
      "structure/lang",
      "html",
      `<html lang> is "${facts.lang}", and this route is listed under "${ctx.lang}".`,
    );
  }

  if (facts.title === "")
    add("structure/title-empty", "title", "The page title is missing or empty.");

  const h1 = facts.headings.filter((heading) => heading.level === 1);
  if (h1.length === 0) add("structure/one-h1", "html", "The page has no h1.");
  for (const extra of h1.slice(1)) {
    add("structure/one-h1", extra.target, `The page has ${h1.length} h1 elements. It gets one.`);
  }

  let previous = 0;
  for (const heading of facts.headings) {
    if (previous > 0 && heading.level > previous + 1) {
      add(
        "structure/heading-order",
        heading.target,
        `An h${heading.level} follows an h${previous}, so a level is skipped.`,
      );
    }
    previous = heading.level;
  }

  // One finding per region, whatever is wrong with it: one baseline entry
  // covers one element.
  for (const kind of ["status", "alert"] as const) {
    facts.regions
      .filter((region) => region.kind === kind)
      .forEach((region, index) => {
        const reasons: string[] = [];
        if (index > 0)
          reasons.push(`it is ${kind} region number ${index + 1}, and a page gets one`);
        if (region.filled) reasons.push("it is not empty at load");
        if (reasons.length > 0) {
          add("structure/live-regions", region.target, `Live region: ${reasons.join("; ")}.`);
        }
      });
  }

  return out;
}
