import type { Page } from "@playwright/test";
import {
  type Clip,
  installPageHelpers,
  nextFrames,
  type OverflowRoot,
  pageState,
  readPage,
  restoreAfter,
} from "../inpage.ts";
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

// What settle() compares: the tab stops and the document's scroll size. And
// whether a transition or an animation that ends is still running: a box
// that narrows inside a clipper changes neither the stops nor the scroll
// size while it moves. An animation that runs forever never ends, so it
// never holds the read back.
async function shapeOf(page: Page): Promise<{ shape: string; moving: boolean }> {
  const { stops } = await readPage(page, pageState);
  const { size, moving } = await readPage(page, () => {
    const root = document.documentElement;
    const ends = (animation: Animation): boolean =>
      Number.isFinite(Number(animation.effect?.getComputedTiming().endTime));
    return {
      size: `${root.scrollWidth} x ${root.scrollHeight}`,
      moving: document
        .getAnimations()
        .some((animation) => animation.playState === "running" && ends(animation)),
    };
  });
  return { shape: `${stops} stops, ${size}`, moving };
}

// After a resize or a new style sheet: two animation frames for the layout
// and the media queries, then the page's shape read every 150 ms until it
// has not changed for 300 ms with nothing moving. A header that re-renders
// from a debounced resize handler (100 to 250 ms, as the usual useWindowSize
// hook does it) or from a ResizeObserver and a state update changes after
// the frames, and one quiet gap of 150 ms would miss a 200 ms debounce. The
// cost is at least 300 ms per settle. A page that never settles gets 2 s and
// the checks go on; the route's last count of tab stops reports it if it
// matters.
export async function settle(page: Page): Promise<void> {
  await nextFrames(page);
  const deadline = Date.now() + SETTLE_LIMIT;
  let last = (await shapeOf(page)).shape;
  let quiet = 0;
  while (quiet < SETTLE_QUIET && Date.now() < deadline) {
    await page.waitForTimeout(SETTLE_GAP);
    const now = await shapeOf(page);
    quiet = now.shape === last && !now.moving ? quiet + 1 : 0;
    last = now.shape;
  }
}

// Runs at another size and always puts back the size it found: 1280 x 720 in
// a route test, VIEWPORT when Playwright reports no size. The route test
// counts its tab stops once more after the checks, and a page left at 320 px
// counts different ones. When the read threw, its error is the one thrown.
export async function atViewport<T>(page: Page, size: Size, run: () => Promise<T>): Promise<T> {
  const before = page.viewportSize() ?? VIEWPORT;
  return restoreAfter(
    async () => {
      await page.setViewportSize(size);
      await settle(page);
      return run();
    },
    async () => {
      await page.setViewportSize(before);
      await settle(page);
    },
  );
}

export interface NarrowFacts {
  clips: Clip[];
  roots: OverflowRoot[];
  pageScroll: boolean;
}

// What a later read clips that the remembered read (1280 px) did not, by
// element and axis. The page tells the elements apart, so a selector that
// shifts between widths never makes an old clip look new. An element mounted
// after that read is told by its selector, axis and kind.
export function newlyClipped(after: Clip[], counts: (clip: Clip) => boolean): Clip[] {
  return after.filter((clip) => counts(clip) && !clip.known);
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

export function reflowFindings(where: string, narrow: NarrowFacts): Finding[] {
  const reasons = new Reasons();
  const ruleFor = (excepted: boolean): RuleId =>
    excepted ? "layout/reflow-excepted" : "layout/reflow";
  for (const root of narrow.roots) {
    reasons.add(ruleFor(root.excepted), root.target, "passes the right edge of the screen");
  }
  for (const clip of newlyClipped(narrow.clips, reflowLoss)) {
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
// Content-Security-Policy blocks inline styles and allows this. When the
// read threw, its error is the one thrown.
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
  return restoreAfter(
    async () => {
      await settle(page);
      return run();
    },
    async () => {
      await page.evaluate((key) => {
        const sheet: unknown = Reflect.get(globalThis, key);
        document.adoptedStyleSheets = document.adoptedStyleSheets.filter((own) => own !== sheet);
        Reflect.deleteProperty(globalThis, key);
      }, SHEET);
      await settle(page);
    },
  );
}

// How content is lost, by axis and kind: the reflow reasons for a box that
// hides its overflow, and the two kinds that cut off on purpose. The clipping
// detector counts text, focusable elements and images, so the words say
// content. lost() drops scrolling before anything reads this.
const LOSS: Record<string, string> = {
  ...CLIP_REASON,
  "x ellipsis": "ends its content in an ellipsis",
  "y clamp": "cuts off its content at its line clamp",
};

const lost = (clip: Clip): boolean => clip.kind !== "scroll";

// One finding per element a later read clips that the remembered one did
// not, under one rule. sentence gets how the element loses its content.
function clipFindings(
  where: string,
  after: Clip[],
  rule: RuleId,
  sentence: (loses: string) => string,
): Finding[] {
  const reasons = new Reasons();
  for (const clip of newlyClipped(after, lost)) {
    reasons.add(rule, clip.target, LOSS[`${clip.axis} ${clip.kind}`] ?? "");
  }
  return reasons.findings(where, (_rule, list) => sentence(list.join(" and ")));
}

export function spacingFindings(where: string, after: Clip[]): Finding[] {
  return clipFindings(
    where,
    after,
    "layout/text-spacing",
    (loses) =>
      `With the WCAG text spacing applied (line height 1.5, letter spacing 0.12 em, word spacing 0.16 em, 2 em after a paragraph), this element ${loses}. It did not before.`,
  );
}

export interface Target {
  target: string;
  width: number;
  height: number;
}

export interface Overlap {
  target: string;
  other: string;
}

// Runs inside the page, through page.evaluate, so it uses nothing from
// outside its own braces. The standalone targets under 44 x 44 px at the
// current viewport.
function measureTargets(): Target[] {
  const { selector, rendered, visuallyHidden, offScreen, clippers, clipTo, outOfSight } =
    globalThis.__wardA11y;
  const TARGETS =
    'a[href], button, input:not([type="hidden"]), select, textarea, summary, [role="button"], [role="link"], [role="checkbox"], [role="radio"], [role="switch"], [role="tab"], [role="menuitem"], [role="option"]';
  // A link in running text: shown inline, in a block that holds words of its
  // own. The block's text minus every target in it and minus visually hidden
  // text must hold a letter or a digit, so a row of bare links, with or
  // without a separator such as a dot or a bar, is a row of standalone targets.
  const inRunningText = (el: Element): boolean => {
    if (getComputedStyle(el).display !== "inline") return false;
    let block = el.parentElement;
    while (block && getComputedStyle(block).display === "inline") block = block.parentElement;
    if (!block) return false;
    let left = "";
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const owner = node.parentElement;
      if (!owner || visuallyHidden(owner)) continue;
      const inTarget = owner.closest(TARGETS);
      if (inTarget && block.contains(inTarget) && inTarget !== block) continue;
      left += node.textContent ?? "";
    }
    return /[\p{L}\p{N}]/u.test(left);
  };
  // A click on a label activates its control, so the largest box counts. A
  // control that is visually hidden or at opacity 0 (a styled checkbox, radio
  // or switch) is hit through its label alone. A hidden control with no
  // rendered label, such as a skip link until it takes focus, is no target:
  // an <a> has no labels.
  const boxOf = (el: Element): { box: DOMRect; owner: Element } | null => {
    const labels = [...((el as Partial<HTMLInputElement>).labels ?? [])].filter(
      (label) => rendered(label) && !visuallyHidden(label),
    );
    const unseen = visuallyHidden(el) || getComputedStyle(el).opacity === "0";
    const owners = unseen ? labels : [el, ...labels];
    let best: { box: DOMRect; owner: Element } | null = null;
    for (const owner of owners) {
      const box = owner.getBoundingClientRect();
      if (!best || box.width * box.height > best.box.width * best.box.height) best = { box, owner };
    }
    return best;
  };
  // Whether any of a box shows through the elements above it that clip: a
  // link in a menu folded shut shows nothing and is no target. A box that
  // shows in part is measured whole.
  const shows = ({ box, owner }: { box: DOMRect; owner: Element }): boolean => {
    const seen = clipTo(box, clippers(owner.parentElement));
    return seen.right > seen.left && seen.bottom > seen.top;
  };
  const out: Target[] = [];
  for (const el of document.querySelectorAll(TARGETS)) {
    // outOfSight is also true for an element under an ancestor at opacity 0,
    // across shadow roots: a control inside a panel that faded out is no
    // target, though it is still rendered. A custom switch hides its input
    // in a wrapper at opacity 0 inside a label that shows, and the pointer
    // hits that label, so a control is left out only when every label of it
    // is out of sight too. Its own opacity 0 is read by boxOf.
    const labels = [...((el as Partial<HTMLInputElement>).labels ?? [])];
    if (!rendered(el) || el.matches(":disabled")) continue;
    if (outOfSight(el) && labels.every(outOfSight)) continue;
    if (el.matches('a[href], [role="link"]') && inRunningText(el)) continue;
    const found = boxOf(el);
    if (!found || found.box.width === 0 || found.box.height === 0 || !shows(found)) continue;
    // Placed out of reach on purpose: a skip link above the page until it
    // takes focus, a button in a drawer slid out past the edge.
    if (offScreen(found.owner)) continue;
    const { box } = found;
    // Unrounded: a 43.6 px button is under 44 px. The 0.01 px absorbs
    // layout rounding on a box that is 44 px by its CSS.
    if (box.width >= 44 - 0.01 && box.height >= 44 - 0.01) continue;
    out.push({ target: selector(el), width: box.width, height: box.height });
  }
  return out;
}

// Runs inside the page. Text of two different elements whose line boxes
// overlap by more than 2 px across and by more than a quarter of the smaller
// box's height down, once per element. At line-height 1 the boxes of two
// wrapped lines overlap by a few pixels, because the font's ascent and
// descent are taller than the line; that is not overlapping text.
function findOverlaps(): Overlap[] {
  const { selector, visuallyHidden, clippers, clipTo } = globalThis.__wardA11y;
  // Enough for a long page; past it the rest is not read.
  const LIMIT = 5000;
  const boxes: Array<{ owner: Element; left: number; top: number; right: number; bottom: number }> =
    [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let node = walker.nextNode(); node && boxes.length < LIMIT; node = walker.nextNode()) {
    const owner = node.parentElement;
    if (!owner || (node.textContent ?? "").trim() === "") continue;
    if (!owner.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
    if (visuallyHidden(owner)) continue;
    // Text a clipping ancestor cuts off is not on screen: clip each rect
    // against the padding box of every ancestor that does not show overflow,
    // its owner included.
    const clips = clippers(owner);
    range.selectNodeContents(node);
    for (const box of range.getClientRects()) {
      const { left, top, right, bottom } = clipTo(box, clips);
      if (right - left > 0 && bottom - top > 0) boxes.push({ owner, left, top, right, bottom });
    }
  }
  // Top to bottom, each box against the boxes still open at its top only.
  boxes.sort((a, b) => a.top - b.top);
  const found = new Map<string, Overlap>();
  let open: typeof boxes = [];
  for (const box of boxes) {
    open = open.filter((other) => other.bottom > box.top + 2);
    for (const other of open) {
      if (other.owner === box.owner) continue;
      const across = Math.min(other.right, box.right) - Math.max(other.left, box.left);
      const down = Math.min(other.bottom, box.bottom) - Math.max(other.top, box.top);
      const shorter = Math.min(other.bottom - other.top, box.bottom - box.top);
      if (across <= 2 || down <= Math.max(2, shorter / 4)) continue;
      // The element later in the document is the finding; the message names the other.
      const follows =
        other.owner.compareDocumentPosition(box.owner) & Node.DOCUMENT_POSITION_FOLLOWING;
      const later = follows ? box.owner : other.owner;
      const earlier = follows ? other.owner : box.owner;
      const target = selector(later);
      if (!found.has(target)) found.set(target, { target, other: selector(earlier) });
    }
    open.push(box);
  }
  return [...found.values()];
}

// The targets under 44 x 44 px at the size the page is now: audit() measures
// a scenario's state with it.
// With a scope, only the targets in the one element it selects.
export async function undersizedTargets(page: Page, scope?: string): Promise<Target[]> {
  await installPageHelpers(page);
  const targets = await page.evaluate(measureTargets);
  if (scope === undefined) return targets;
  const inside = await page.evaluate(
    ([css, found]) => {
      const root = document.querySelector(css);
      return found.map((target) => root?.contains(document.querySelector(target)) ?? false);
    },
    [scope, targets.map((one) => one.target)] as const,
  );
  return targets.filter((_, index) => inside[index]);
}

// What two widths found, by element, in the order the widths are given.
function perElement<T extends { target: string }>(
  found: Array<[width: string, items: T[]]>,
): Array<{ target: string; seen: Array<[string, T]> }> {
  const byTarget = new Map<string, Array<[string, T]>>();
  for (const [width, items] of found) {
    for (const item of items) {
      const seen = byTarget.get(item.target) ?? [];
      byTarget.set(item.target, seen);
      seen.push([width, item]);
    }
  }
  return [...byTarget]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([target, seen]) => ({ target, seen }));
}

// A size in the message, to one decimal. A side under 44 px never reads as
// 44: 43.96 px shows as 43.9.
const px = (value: number): string => {
  const shown = Math.round(value * 10) / 10;
  return String(value < 44 - 0.01 ? Math.min(shown, 43.9) : shown);
};

// One finding per element, whatever number of sizes it was measured at.
export function targetFindings(where: string, sizes: Array<[size: string, Target[]]>): Finding[] {
  return perElement(sizes).map(({ target, seen }) => {
    const measured = seen.map(([at, size]) => `${px(size.width)} × ${px(size.height)} px at ${at}`);
    return finding(
      "layout/target-44",
      where,
      target,
      `It measures ${measured.join(" and ")}. A standalone target is at least 44 × 44 px.`,
    );
  });
}

export function zoomFindings(where: string, zoomed: Clip[]): Finding[] {
  return clipFindings(
    where,
    zoomed,
    "layout/zoom-200",
    (loses) =>
      `At 640 × 360, the size of a 1280 × 720 screen at 200 % zoom, this element ${loses}. It does not at 1280 × 720.`,
  );
}

export function overlapFindings(where: string, narrow: Overlap[], wide: Overlap[]): Finding[] {
  return perElement([
    ["320 px", narrow],
    ["1280 px", wide],
  ]).map(({ target, seen }) => {
    const others = [...new Set(seen.map(([, pair]) => pair.other))].join(", ");
    const widths = seen.map(([width]) => width).join(" and ");
    return finding(
      "layout/text-overlap",
      where,
      target,
      `Its text overlaps the text of ${others} at ${widths}.`,
    );
  });
}

// Runs in the primary theme only. Each read waits for the page to settle;
// the page is back at the size it had when this returns.
export async function checkLayout(page: Page, ctx: CheckContext): Promise<Finding[]> {
  const read = (): Promise<Clip[]> => page.evaluate(() => globalThis.__wardA11y.clippedNow());
  // Every later read tells its clips apart from this one, element by element.
  await page.evaluate(() => globalThis.__wardA11y.clippedNow(true));
  const spaced = await withTextSpacing(page, read);
  const wideTargets = await page.evaluate(measureTargets);
  const wideOverlaps = await page.evaluate(findOverlaps);
  // From 320 px straight to 640 x 360 and back to the size the page had, so
  // the page settles at 1280 px once and not between the two reads.
  const { narrow, zoomed } = await atViewport(page, NARROW, async () => {
    const narrow = {
      facts: await page.evaluate(() => {
        const helpers = globalThis.__wardA11y;
        return { clips: helpers.clippedNow(), ...helpers.overflowRoots() };
      }),
      targets: await page.evaluate(measureTargets),
      overlaps: await page.evaluate(findOverlaps),
    };
    await page.setViewportSize(ZOOM);
    await settle(page);
    return { narrow, zoomed: await read() };
  });
  return [
    ...reflowFindings(ctx.where, narrow.facts),
    ...spacingFindings(ctx.where, spaced),
    ...targetFindings(ctx.where, [
      ["320 px", narrow.targets],
      ["1280 px", wideTargets],
    ]),
    ...zoomFindings(ctx.where, zoomed),
    ...overlapFindings(ctx.where, narrow.overlaps, wideOverlaps),
  ];
}
