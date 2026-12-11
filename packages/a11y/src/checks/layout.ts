import type { Page } from "@playwright/test";
import { type Clip, nextFrames, type OverflowRoot, pageState } from "../inpage.ts";
import { type Finding, finding, type RuleId } from "../rules.ts";
import type { CheckContext } from "./types.ts";

export type Size = { width: number; height: number };

// The size every route test runs at. The layout checks leave the page at the
// size they found, which in a route test is this one.
export const VIEWPORT: Size = { width: 1280, height: 720 };
// The width WCAG 1.4.10 names: 1280 px at 400 % zoom.
export const NARROW: Size = { width: 320, height: 720 };
// 1280 x 720 at 200 % zoom.
export const ZOOM: Size = { width: 640, height: 360 };

// How often settle() reads the page, how many reads in a row must agree
// after the first (two gaps, so 300 ms with no change), and when it gives up.
const SETTLE_GAP = 150;
const SETTLE_QUIET = 2;
const SETTLE_LIMIT = 2000;

// What settle() compares: the tab stops and the document's scroll size.
async function shapeOf(page: Page): Promise<string> {
  const { stops } = await page.evaluate(pageState);
  const size = await page.evaluate(() => {
    const root = document.documentElement;
    return `${root.scrollWidth} x ${root.scrollHeight}`;
  });
  return `${stops} stops, ${size}`;
}

// After a resize or a new style sheet: two animation frames for the layout
// and the media queries, then the page's shape read every 150 ms until it
// has not changed for 300 ms. A header that re-renders from a debounced
// resize handler (100 to 250 ms, as the usual useWindowSize hook does it) or
// from a ResizeObserver and a state update changes after the frames, and one
// quiet gap of 150 ms would miss a 200 ms debounce. The cost is at least
// 300 ms per settle. A page that never settles gets 2 s and the checks go
// on; the route's last count of tab stops reports it if it matters.
export async function settle(page: Page): Promise<void> {
  await nextFrames(page);
  const deadline = Date.now() + SETTLE_LIMIT;
  let last = await shapeOf(page);
  let quiet = 0;
  while (quiet < SETTLE_QUIET && Date.now() < deadline) {
    await page.waitForTimeout(SETTLE_GAP);
    const now = await shapeOf(page);
    quiet = now === last ? quiet + 1 : 0;
    last = now;
  }
}

// Runs at another size and always puts back the size it found: 1280 x 720 in
// a route test, VIEWPORT when Playwright reports no size. The route test
// counts its tab stops once more after the checks, and a page left at 320 px
// counts different ones.
export async function atViewport<T>(page: Page, size: Size, run: () => Promise<T>): Promise<T> {
  const before = page.viewportSize() ?? VIEWPORT;
  try {
    await page.setViewportSize(size);
    await settle(page);
    return await run();
  } finally {
    await page.setViewportSize(before);
    await settle(page);
  }
}

export interface NarrowFacts {
  clips: Clip[];
  roots: OverflowRoot[];
  pageScroll: boolean;
}

const clipKey = (clip: Clip): string => `${clip.axis}\n${clip.target}`;

// What the second read clips that the first did not, by element and axis.
export function newlyClipped(
  before: Clip[],
  after: Clip[],
  counts: (clip: Clip) => boolean,
): Clip[] {
  const seen = new Set(before.map(clipKey));
  return after.filter((clip) => counts(clip) && !seen.has(clipKey(clip)));
}

// Collects reasons per rule and element, so one element is one finding.
class Reasons {
  readonly #byKey = new Map<string, { rule: RuleId; target: string; reasons: string[] }>();

  add(rule: RuleId, target: string, reason: string): void {
    const key = `${rule}\n${target}`;
    const entry = this.#byKey.get(key) ?? { rule, target, reasons: [] };
    this.#byKey.set(key, entry);
    if (!entry.reasons.includes(reason)) entry.reasons.push(reason);
  }

  findings(where: string, message: (rule: RuleId, reasons: string[]) => string): Finding[] {
    return [...this.#byKey.values()]
      .sort((a, b) => a.rule.localeCompare(b.rule) || a.target.localeCompare(b.target))
      .map((entry) => finding(entry.rule, where, entry.target, message(entry.rule, entry.reasons)));
  }

  get size(): number {
    return this.#byKey.size;
  }
}

const EXCEPTED_NOTE =
  " It is, or holds, a table, an image, a code block, a toolbar or a row of panels, which WCAG 1.4.10 lets scroll in two dimensions. Check that it needs the width.";

// At 320 px, what passes the right edge and what is cut off or scrolls
// sideways that was not at 1280 px. Ellipsis and line clamp are cut off on
// purpose and never count here.
const reflowLoss = (clip: Clip): boolean =>
  clip.axis === "x" ? clip.kind === "hidden" || clip.kind === "scroll" : clip.kind === "hidden";

const CLIP_REASON: Record<string, string> = {
  "x hidden": "cuts off its content sideways",
  "x scroll": "scrolls its content sideways",
  "y hidden": "cuts off its content at the bottom",
};

export function reflowFindings(where: string, narrow: NarrowFacts, wide: Clip[]): Finding[] {
  const reasons = new Reasons();
  const ruleFor = (excepted: boolean): RuleId =>
    excepted ? "layout/reflow-excepted" : "layout/reflow";
  for (const root of narrow.roots) {
    reasons.add(ruleFor(root.excepted), root.target, "passes the right edge of the screen");
  }
  for (const clip of newlyClipped(wide, narrow.clips, reflowLoss)) {
    reasons.add(
      ruleFor(clip.excepted),
      clip.target,
      CLIP_REASON[`${clip.axis} ${clip.kind}`] ?? "",
    );
  }
  if (narrow.pageScroll && reasons.size === 0) {
    reasons.add("layout/reflow", "html", "scrolls sideways");
  }
  return reasons.findings(where, (rule, list) => {
    const subject =
      list.includes("scrolls sideways") && list.length === 1 ? "the page" : "this element";
    const text = `At 320 px ${subject} ${list.join(" and ")}.`;
    return rule === "layout/reflow-excepted" ? `${text}${EXCEPTED_NOTE}` : text;
  });
}

// The WCAG 1.4.12 values, all at once, over every author rule that is not
// itself !important with a higher specificity.
export const SPACING_CSS =
  "* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; } p { margin-bottom: 2em !important; }";

// Where the sheet waits in the page between adding and removing it.
const SHEET = "__wardA11ySpacing";

// A constructable sheet, never a <style> element: a strict
// Content-Security-Policy blocks inline styles and allows this.
export async function withTextSpacing<T>(page: Page, run: () => Promise<T>): Promise<T> {
  await page.evaluate(
    ([css, key]) => {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(css);
      Reflect.set(globalThis, key, sheet);
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    },
    [SPACING_CSS, SHEET] as const,
  );
  try {
    await settle(page);
    return await run();
  } finally {
    await page.evaluate((key) => {
      const sheet: unknown = Reflect.get(globalThis, key);
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter((own) => own !== sheet);
      Reflect.deleteProperty(globalThis, key);
    }, SHEET);
    await settle(page);
  }
}

// How content is lost, by axis and kind. Scrolling loses nothing.
const LOSS: Record<string, string> = {
  "x hidden": "cuts off its text sideways",
  "y hidden": "cuts off its text at the bottom",
  "x ellipsis": "ends its text in an ellipsis",
  "y clamp": "cuts its text off at its line clamp",
};

const lost = (clip: Clip): boolean => clip.kind !== "scroll";

export function spacingFindings(where: string, before: Clip[], after: Clip[]): Finding[] {
  const reasons = new Reasons();
  for (const clip of newlyClipped(before, after, lost)) {
    reasons.add("layout/text-spacing", clip.target, LOSS[`${clip.axis} ${clip.kind}`] ?? "");
  }
  return reasons.findings(
    where,
    (_rule, list) =>
      `With the WCAG text spacing applied (line height 1.5, letter spacing 0.12 em, word spacing 0.16 em, 2 em after a paragraph), this element ${list.join(" and ")}. It did not before.`,
  );
}

// Runs in the primary theme only. Each read waits for the page to settle;
// the page is back at the size it had when this returns.
export async function checkLayout(page: Page, ctx: CheckContext): Promise<Finding[]> {
  const read = (): Promise<Clip[]> => page.evaluate(() => globalThis.__wardA11y.clippedNow());
  const wide = await read();
  const spaced = await withTextSpacing(page, read);
  const narrow = await atViewport(page, NARROW, () =>
    page.evaluate(() => {
      const helpers = globalThis.__wardA11y;
      return { clips: helpers.clippedNow(), ...helpers.overflowRoots() };
    }),
  );
  return [...reflowFindings(ctx.where, narrow, wide), ...spacingFindings(ctx.where, wide, spaced)];
}
