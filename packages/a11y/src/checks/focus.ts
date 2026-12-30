import type { Page } from "@playwright/test";
import pixelmatch from "pixelmatch";
import { PNG } from "pngjs";
import { type Box, type Cover, restoreAfter } from "../inpage.ts";
import { type Finding, finding, oneLine, plural, type RuleId } from "../rules.ts";
import type { Stop, StopHook } from "./keyboard.ts";
import { type Size, settle, VIEWPORT } from "./layout.ts";

// A stop is flagged under this many changed pixels around it. On
// ubuntu-latest the faintest real indicator changed 98 (a link underline),
// and the caret, which forced colors show, 15 to 19.
export const CHANGED_MIN = 30;
// The margin around the element that the first read's captures take, and the
// wider one the second read takes: a ring with a large offset, or one on the
// label of a hidden checkbox, of which the first margin may show a sliver.
export const MARGIN = 8;
export const WIDE_MARGIN = 32;

type Pixels = { width: number; height: number; data: Buffer };

// A part of the page a count leaves out: every pixel inside outer and, when
// inner is given, outside inner, which makes a ring such as a border band.
export interface Hole {
  outer: Box;
  inner?: Box;
}

// The capture around a box with a margin, in whole pixels and cut to the
// viewport, so an element at the edge of the page or partly outside it still
// gets a capture. Null when nothing of it is in the viewport.
export function clipAround(box: Box, margin: number, viewport: Size): Box | null {
  const x = Math.max(0, Math.floor(box.x - margin));
  const y = Math.max(0, Math.floor(box.y - margin));
  const right = Math.min(viewport.width, Math.ceil(box.x + box.width + margin));
  const bottom = Math.min(viewport.height, Math.ceil(box.y + box.height + margin));
  if (right - x < 1 || bottom - y < 1) return null;
  return { x, y, width: right - x, height: bottom - y };
}

// The box inside an element's own border band: its border box with the
// edges rounded, less each border width, rounded, and at least 1 px where the
// border is thinner. widths are top, right, bottom and left. The band itself
// is the hole { outer: box, inner: insideBand(box, widths) }.
export function insideBand(box: Box, widths: [number, number, number, number]): Box {
  const [top, right, bottom, left] = widths.map((width) => Math.max(1, Math.round(width)));
  const x = Math.round(box.x) + (left ?? 1);
  const y = Math.round(box.y) + (top ?? 1);
  const width = Math.round(box.x + box.width) - (right ?? 1) - x;
  const height = Math.round(box.y + box.height) - (bottom ?? 1) - y;
  return { x, y, width: Math.max(0, width), height: Math.max(0, height) };
}

// One byte per pixel of the clip, 1 in a hole and 0 elsewhere: pixelmatch 8
// skips every pixel its ignoreMask does not hold 0 for. Outer edges are
// rounded and an inner box is whole pixels already, so a hole is exact to
// the pixel: a border band one pixel wider takes a link's underline with it.
export function maskOf(clip: Box, holes: readonly Hole[]): Uint8Array {
  const mask = new Uint8Array(clip.width * clip.height);
  for (const { outer, inner } of holes) {
    const left = Math.max(clip.x, Math.round(outer.x));
    const top = Math.max(clip.y, Math.round(outer.y));
    const right = Math.min(clip.x + clip.width, Math.round(outer.x + outer.width));
    const bottom = Math.min(clip.y + clip.height, Math.round(outer.y + outer.height));
    for (let y = top; y < bottom; y++) {
      for (let x = left; x < right; x++) {
        const within =
          inner !== undefined &&
          x >= inner.x &&
          x < inner.x + inner.width &&
          y >= inner.y &&
          y < inner.y + inner.height;
        if (!within) mask[(y - clip.y) * clip.width + (x - clip.x)] = 1;
      }
    }
  }
  return mask;
}

// The pages whose captures are in forced colors: withForcedColors() adds a
// page while it runs.
const FORCED = new WeakSet<Page>();

// The sentinel: an element with an author color that forced colors replace
// with a system color.
const SENTINEL = "__ward-a11y-sentinel";

// Whether forced colors hold on the page now, read off the sentinel's
// computed color. matchMedia is no proof: after a tall fullPage screenshot it
// still reports forced colors while the page paints the author colors again.
// forced-color-adjust is inherited, so the sentinel sets its own: on a page
// that opts its root out it would keep its author color, and every capture
// would throw (stress test B6). Both are !important, so no rule of the page
// can take them over.
export async function forcedColorsHeld(page: Page): Promise<boolean> {
  return page.evaluate((id) => {
    let sentinel = document.getElementById(id);
    if (!sentinel) {
      sentinel = document.createElement("div");
      sentinel.id = id;
      sentinel.setAttribute("aria-hidden", "true");
      sentinel.style.setProperty("position", "fixed");
      sentinel.style.setProperty("left", "-500px");
      sentinel.style.setProperty("top", "0");
      sentinel.style.setProperty("forced-color-adjust", "auto", "important");
      sentinel.style.setProperty("color", "rgb(1, 2, 3)", "important");
      sentinel.textContent = "x";
      document.documentElement.append(sentinel);
    }
    return getComputedStyle(sentinel).color !== "rgb(1, 2, 3)";
  }, SENTINEL);
}

// One capture of the clip, or of the viewport when there is no clip. Never
// fullPage. Animations are stopped and the caret is hidden for the capture.
// In forced colors, emulateMedia goes again before every capture, and the
// capture is taken only when the sentinel shows forced colors hold.
async function capture(page: Page, clip?: Box): Promise<Pixels> {
  if (FORCED.has(page)) {
    await page.emulateMedia({ forcedColors: "active" });
    if (!(await forcedColorsHeld(page))) {
      throw new Error(
        "ward-a11y: forced colors did not hold for a capture: the sentinel kept its author color after emulateMedia.",
      );
    }
  }
  const shot = await page.screenshot({
    ...(clip ? { clip } : {}),
    animations: "disabled",
    caret: "hide",
  });
  return PNG.sync.read(shot);
}

// Where the focused element, its selection and the event guard wait between
// the two captures.
const HELD = "__wardA11yHeld";

// What hold() keeps for release().
interface Held {
  // The element and the boxes around it that rendered while it had focus. An
  // area in an image map never does, nor does a wrapper that is itself hidden.
  rendered: Set<Element>;
  // Set when the guarded blur took the element off the page.
  hidden?: boolean;
  el: Element | null;
  range: [number, number, "forward" | "backward" | "none"] | null;
  text: Range | null;
  guard: (on: boolean) => void;
}

// Keeps the focused element, followed down through open shadow roots, and
// collapses its selection: Tab selects the text of a filled field, and the
// highlight would count as a focus style. A filled email or number field has
// a selection nothing can collapse (selectionStart is null there and
// setSelectionRange throws), so its content box, inside the border and the
// padding, where the text and its highlight are, comes back to be left out
// of the count. Until release(), or letThrough() for the second read, a
// capture listener on window stops blur, focusout, focus and focusin, so the
// page's own handlers (a check that draws an error line on blur) see none of
// the pair. A listener on window that the page added before the helpers still
// runs: a known limit.
function hold(key: string): Box | null {
  const el = globalThis.__wardA11y.deepFocus();
  const field = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement ? el : null;
  let range: Held["range"] = null;
  // Some input types have no selection, and reading it throws there.
  try {
    if (field && field.selectionStart !== null && field.selectionEnd !== null) {
      range = [field.selectionStart, field.selectionEnd, field.selectionDirection ?? "none"];
    }
  } catch {
    range = null;
  }
  const selection = getSelection();
  const text = selection && !selection.isCollapsed ? selection.getRangeAt(0).cloneRange() : null;
  globalThis.__wardA11y.collapseSelection();
  const quiet = (event: Event): void => event.stopImmediatePropagation();
  const guard: Held["guard"] = (on) => {
    for (const type of ["blur", "focusout", "focus", "focusin"]) {
      (on ? addEventListener : removeEventListener)(type, quiet, true);
    }
  };
  guard(true);
  const rendered = new Set<Element>();
  for (let up = el; up; up = globalThis.__wardA11y.flatParent(up)) {
    if (globalThis.__wardA11y.rendered(up)) rendered.add(up);
  }
  Reflect.set(globalThis, key, { el, rendered, range, text, guard });
  if (!(el instanceof HTMLInputElement) || !globalThis.__wardA11y.takesText(el)) return null;
  if (el.value === "" || el.selectionStart !== null) return null;
  const rect = el.getBoundingClientRect();
  const style = getComputedStyle(el);
  const px = (value: string): number => Number.parseFloat(value) || 0;
  const left = Math.floor(rect.left + px(style.borderLeftWidth) + px(style.paddingLeft));
  const top = Math.floor(rect.top + px(style.borderTopWidth) + px(style.paddingTop));
  const right = Math.ceil(rect.right - px(style.borderRightWidth) - px(style.paddingRight));
  const bottom = Math.ceil(rect.bottom - px(style.borderBottomWidth) - px(style.paddingBottom));
  return { x: left, y: top, width: Math.max(0, right - left), height: Math.max(0, bottom - top) };
}

// Takes focus off the element hold() kept, without moving focus anywhere.
function blurHeld(key: string): void {
  const held = Reflect.get(globalThis, key) as Held | undefined;
  if (held?.el instanceof HTMLElement || held?.el instanceof SVGElement) held.el.blur();
}

// The second read's blur: the guard comes off first, so the page's own
// handlers run, and one macrotask lets what they put off run too.
function letThrough(key: string): Promise<void> {
  const held = Reflect.get(globalThis, key) as Held;
  held.guard(false);
  if (held.el instanceof HTMLElement || held.el instanceof SVGElement) held.el.blur();
  return new Promise((resolve) => setTimeout(resolve, 0));
}

// The second read's focus, with the page's handlers running. After the blur
// nothing should hold focus. False when something does (the page moved it, or
// gave it back before the blurred capture), and when the same element does not
// hold focus one macrotask after el.focus() (the page removed it or moved
// focus): the pair is no evidence. A selection a handler made on focus is
// collapsed again, so its highlight never counts.
async function takeBack(key: string): Promise<boolean> {
  const { el } = Reflect.get(globalThis, key) as Held;
  const now = globalThis.__wardA11y.deepFocus();
  if (now !== null && now !== document.body) return false;
  if (el instanceof HTMLElement || el instanceof SVGElement) el.focus({ preventScroll: true });
  await new Promise((done) => setTimeout(done, 0));
  const back = globalThis.__wardA11y.deepFocus() === el;
  if (back) globalThis.__wardA11y.collapseSelection();
  return back;
}

// Whether the blur itself took the element off the page, as CSS does with a
// submenu that shows only under :focus-within.
function hiddenByBlur(key: string): boolean {
  const held = Reflect.get(globalThis, key) as Held;
  const { el, rendered } = held;
  held.hidden = el !== null && rendered.has(el) && !globalThis.__wardA11y.rendered(el);
  return held.hidden;
}

// Gives the element its focus back without scrolling, and its selection, with
// the event guard on, and takes the guard off again. Says whether it took
// focus: refused is an element that is as it was and takes none from a script,
// such as the host of a closed shadow root. An element the blur hid takes none until its menu shows again,
// so the menus open from the outermost one in, each by focus on the control
// before it. el.focus() after keyboard use matches :focus-visible again,
// inside a shadow root too.
function release(key: string): "back" | "refused" | "moved" {
  const held = Reflect.get(globalThis, key) as Held | undefined;
  Reflect.deleteProperty(globalThis, key);
  if (!held) return "back";
  const { rendered, flatParent, deepFocus, finishMotion } = globalThis.__wardA11y;
  const { el, range, text, guard, hidden } = held;
  const near = ":is(a[href], button, input, select, textarea, summary, [tabindex]):not(:disabled)";
  const focus = (one: Element | undefined): void => {
    if (one instanceof HTMLElement || one instanceof SVGElement) one.focus({ preventScroll: true });
    // What shows by a transition is not there to focus before it ends.
    finishMotion();
  };
  // The outermost box the blur hid.
  const outermost = (): Element | null => {
    let found: Element | null = null;
    for (let up = el; up; up = flatParent(up)) {
      if (held.rendered.has(up) && !rendered(up)) found = up;
    }
    return found;
  };
  // Adding a listener that is already there does nothing.
  guard(true);
  try {
    if (el) focus(el);
    const tried = new Set<Element>();
    let box = hidden ? outermost() : null;
    while (box && !tried.has(box)) {
      tried.add(box);
      for (let up = flatParent(box); up && !rendered(box); up = flatParent(up)) {
        const beside = [up, ...up.querySelectorAll(near)].filter(
          (one) => one.matches(near) && !box?.contains(one) && rendered(one),
        );
        const before = (one: Element): boolean =>
          (one.compareDocumentPosition(box as Element) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
        focus(beside.findLast(before) ?? beside[0]);
      }
      if (el) focus(el);
      box = deepFocus() === el ? null : outermost();
    }
    if (range && (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) {
      el.setSelectionRange(...range);
    }
    if (text) {
      getSelection()?.removeAllRanges();
      getSelection()?.addRange(text);
    }
  } finally {
    guard(false);
  }
  const now = deepFocus();
  if (now === el) return "back";
  const asItWas = el !== null && rendered(el) && !el.matches(":disabled");
  return asItWas && (now === null || now === document.body) ? "refused" : "moved";
}

// Why a pair is no evidence. hidden: the blur hid the element, as CSS does
// with a submenu, and the page is as it was. moved: the page moved focus, or
// changed the element so that it could not get it back.
type Lost = "hidden" | "moved";

// The focused capture and the blurred one, and the content box hold() found.
// Guarded, the pair is focused then blurred, and the page's handlers see none
// of it. Unguarded, they run, and the blurred capture comes first, so what
// they draw on blur is in both captures and counts as no focus style. The
// element gets its focus and its selection back afterwards, also when a
// capture threw. A pair stays evidence when the element refuses its focus.
async function pairOf(
  page: Page,
  guarded: boolean,
  clip?: Box,
): Promise<{ focused: Pixels; blurred: Pixels; content: Box | null } | Lost> {
  const content = await page.evaluate(hold, HELD);
  let back: ReturnType<typeof release> = "back";
  const pair = await restoreAfter(
    async () => {
      if (guarded) {
        const focused = await capture(page, clip);
        await page.evaluate(blurHeld, HELD);
        const blurred = await capture(page, clip);
        if (await page.evaluate(hiddenByBlur, HELD)) return "hidden" as const;
        return { focused, blurred, content };
      }
      await page.evaluate(letThrough, HELD);
      const blurred = await capture(page, clip);
      if (!(await page.evaluate(takeBack, HELD))) return "moved" as const;
      return { focused: await capture(page, clip), blurred, content };
    },
    async () => {
      back = await page.evaluate(release, HELD);
    },
  );
  if (back === "back" || (back === "refused" && typeof pair !== "string")) return pair;
  return "moved";
}

// How many pixels differ around the focused element between a capture with
// focus and one without, at pixelmatch's default threshold. The holes, and
// the content box of a filled field whose selection cannot be collapsed, are
// left out.
export async function countAround(
  page: Page,
  guarded: boolean,
  box: Box,
  margin: number,
  holes: readonly Hole[] = [],
): Promise<number | Lost> {
  const clip = clipAround(box, margin, page.viewportSize() ?? VIEWPORT);
  if (clip === null) return 0;
  const pair = await pairOf(page, guarded, clip);
  if (typeof pair === "string") return pair;
  const { focused, blurred, content } = pair;
  const left = content === null ? holes : [...holes, { outer: content }];
  const ignoreMask = left.length > 0 ? maskOf(clip, left) : undefined;
  return pixelmatch(focused.data, blurred.data, null, clip.width, clip.height, { ignoreMask });
}

// A stop's focus style in two reads, for both compares. The first is guarded,
// at MARGIN, and a count of CHANGED_MIN or more passes the stop with none of
// the page's handlers run. Under it, the second read lets them run, so a ring
// a script adds on focus and removes on blur is seen, and its count, at
// WIDE_MARGIN, decides. An element that refused its focus back has no second
// read, so its first decides, and again is false.
async function readStyle(
  page: Page,
  box: Box,
  holes: readonly Hole[],
): Promise<{ count: number; margin: number; again: boolean } | Lost> {
  const near = await countAround(page, true, box, MARGIN, holes);
  if (typeof near === "string") return near;
  const again = await page.evaluate(() => {
    const el = globalThis.__wardA11y.deepFocus();
    return el !== null && el !== document.body;
  });
  if (near >= CHANGED_MIN || !again) return { count: near, margin: MARGIN, again };
  const count = await countAround(page, false, box, WIDE_MARGIN, holes);
  return typeof count === "string" ? count : { count, margin: WIDE_MARGIN, again };
}

// Whether any pixel of the viewport differs between a capture with focus and
// one without, compared exactly: no threshold, byte for byte. Two captures of
// a page where nothing changed are identical (2,400 pairs on ubuntu-latest).
// Read as the second read is, with the page's handlers run.
async function viewportChanged(page: Page): Promise<boolean | Lost> {
  const pair = await pairOf(page, false);
  return typeof pair === "string" ? pair : !pair.focused.data.equals(pair.blurred.data);
}

// A stop with no pair to compare: no finding and one log line. When the page
// moved focus or removed the element, the callback marks the page changed.
function lost(where: string, target: string, why: Lost, onLost: () => void): Finding[] {
  const what =
    why === "hidden"
      ? `${target} is hidden while focus is elsewhere`
      : `the page moved focus or hid the element when ${target} was blurred, or it could not take focus back`;
  console.log(oneLine(`ward-a11y: on ${where}, ${what}, so its focus style was not read.`));
  if (why === "moved") onLost();
  return [];
}

// How the change around a flagged stop reads in a message, with the margin
// of the capture that gave the count (stress test B9).
function nearby(count: number, margin: number): string {
  if (count === 0) return `no change within ${margin} px of it stands out`;
  return `only ${plural(count, "pixel")} within ${margin} px of it ${count === 1 ? "changes" : "change"}`;
}

// The sample points of the obscured read.
export const SAMPLES = 9;

// What fixed or sticky content covers of the stop now. Null when it no longer
// has focus: the page moved it, or a hook before this one could not give it back.
export async function coverNow(page: Page, stop: Stop): Promise<Cover | null> {
  return page.evaluate((id) => {
    const { byId, coverOf } = globalThis.__wardA11y;
    return byId(id) === document.activeElement ? coverOf() : null;
  }, stop.id);
}

// Whether a script gave this stop focus at load and Tab never reaches it: a
// dialog that focuses its own container. Nobody operates it, so WCAG 2.4.7
// asks no focus style of it, and neither compare reads it.
const onlyAtLoad = (stop: Stop): boolean => stop.index === 0 && !stop.tabbable;

// What both compares read at a stop: its box, what covers it, and the cover's
// boxes as holes, since a stop covered in part is compared with the cover left
// out of the count (stress test B4). Null for a stop neither compare reads: a
// frame, one with no box, one only a script focused, and one covered at all
// nine points, which is left to the obscured rules.
async function comparable(
  page: Page,
  stop: Stop,
): Promise<{ box: Box; cover: Cover; holes: Hole[] } | null> {
  if (stop.kind !== "element" || stop.box === null || onlyAtLoad(stop)) return null;
  const cover = await coverNow(page, stop);
  if (cover === null || cover.covered === SAMPLES) return null;
  return { box: stop.box, cover, holes: cover.areas.map((outer) => ({ outer })) };
}

// The pixel compare at each stop: focused against blurred, in a clip around
// the element, as readStyle() reads it. Under CHANGED_MIN, a text field is
// focus/caret-only, and anything else is focus/faint when some pixel of the
// viewport changes and focus/not-visible when none does. A stop covered in
// part is focus/faint when flagged, never focus/not-visible: its indicator may
// lie under the cover, and "nothing shows" would be a WCAG claim the compare
// cannot make. onLost runs when the page moved focus during a read.
export function compareHook(where: string, onLost: () => void = () => {}): StopHook {
  return async (page, stop) => {
    const at = await comparable(page, stop);
    if (at === null) return [];
    const read = await readStyle(page, at.box, at.holes);
    if (typeof read === "string") return lost(where, stop.target, read, onLost);
    const { count, margin, again } = read;
    if (count >= CHANGED_MIN) return [];
    const flagged = (rule: RuleId, message: string): Finding[] => [
      finding(rule, where, stop.target, message),
    ];
    if (stop.textField) {
      return flagged(
        "focus/caret-only",
        `With the caret hidden, ${nearby(count, margin)} when this ${stop.role} takes focus, so the caret is all that shows it. Give it a :focus-visible outline.`,
      );
    }
    if (at.cover.covered > 0) {
      const { by } = at.cover;
      return flagged(
        "focus/faint",
        `When this ${stop.role} takes focus, ${nearby(count, margin)} outside ${by}, which is fixed or sticky and covers part of it, so its focus indicator is too faint, too far away or under ${by}. Use an outline of at least 2 px in a color that stands out, close to the element, and keep ${by} clear of focus.`,
      );
    }
    const changed = again ? await viewportChanged(page) : count > 0;
    if (typeof changed === "string") return lost(where, stop.target, changed, onLost);
    if (changed) {
      return flagged(
        "focus/faint",
        `When this ${stop.role} takes focus, ${nearby(count, margin)}, though something on the page does, so the focus indicator is too faint or too far away to see. Use an outline of at least 2 px in a color that stands out, close to the element.`,
      );
    }
    return flagged(
      "focus/not-visible",
      `This ${stop.role} changes nothing on the page when it takes focus, so nobody can see where focus is. Give it a :focus-visible style, such as an outline.`,
    );
  };
}

// Runs with forced colors emulated, the way a high contrast theme shows the
// page, and puts them back off afterwards, also when run threw. The sentinel
// is taken out of the page again.
export async function withForcedColors<T>(page: Page, run: () => Promise<T>): Promise<T> {
  await page.emulateMedia({ forcedColors: "active" });
  FORCED.add(page);
  return restoreAfter(
    async () => {
      await settle(page);
      return run();
    },
    async () => {
      FORCED.delete(page);
      await page.evaluate((id) => document.getElementById(id)?.remove(), SENTINEL);
      await page.emulateMedia({ forcedColors: "none" });
      await settle(page);
    },
  );
}

// The border widths (top, right, bottom and left) of the element that holds
// focus, followed down through open shadow roots, whether it draws an
// outline while it has focus, and its border box when it sits inside a
// shadow root, where the stop's box is its host's (stress test B1).
async function edgesOf(page: Page): Promise<{
  widths: [number, number, number, number];
  outline: boolean;
  box: Box | null;
}> {
  return page.evaluate(() => {
    const el = globalThis.__wardA11y.deepFocus();
    if (!el) return { widths: [0, 0, 0, 0], outline: false, box: null };
    const style = getComputedStyle(el);
    const width = (value: string): number => Number.parseFloat(value) || 0;
    const rect = el.getBoundingClientRect();
    return {
      widths: [
        width(style.borderTopWidth),
        width(style.borderRightWidth),
        width(style.borderBottomWidth),
        width(style.borderLeftWidth),
      ],
      outline: style.outlineStyle !== "none" && width(style.outlineWidth) > 0,
      box:
        el === document.activeElement
          ? null
          : { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
    };
  });
}

// The compare again, in forced colors, with the element's own border band
// left out: a control repaints its border when a focus style changes its
// background, and that is no indicator. An element that draws an outline
// keeps its band: Chromium paints its own ring on a button right over the
// border, and that ring shows. Forced colors override caret-color, so a text
// field under CHANGED_MIN is focus/caret-only here too, never
// focus/forced-colors.
export function forcedColorsHook(where: string, onLost: () => void = () => {}): StopHook {
  return async (page, stop) => {
    const at = await comparable(page, stop);
    if (at === null) return [];
    const edges = await edgesOf(page);
    // Inside a shadow root the clip and the band follow the focused element.
    const box = edges.box ?? at.box;
    const band = { outer: box, inner: insideBand(box, edges.widths) };
    const read = await readStyle(page, box, edges.outline ? at.holes : [...at.holes, band]);
    if (typeof read === "string") return lost(where, stop.target, read, onLost);
    const { count, margin } = read;
    if (count >= CHANGED_MIN) return [];
    const flagged = (rule: RuleId, message: string): Finding[] => [
      finding(rule, where, stop.target, message),
    ];
    // The border is named only when its band was left out.
    const outsideIt = edges.outline ? "" : " outside its border";
    const outsideOwn = edges.outline ? "" : " outside its own border";
    if (stop.textField) {
      return flagged(
        "focus/caret-only",
        `In forced colors, ${nearby(count, margin)}${outsideIt} when this ${stop.role} takes focus, so the caret is all that shows it. Give it a :focus-visible outline, which forced colors keep.`,
      );
    }
    return flagged(
      "focus/forced-colors",
      `In forced colors, ${nearby(count, margin)}${outsideOwn} when this ${stop.role} takes focus, so focus does not show in a high contrast theme. A box-shadow or a background change disappears there; add an outline, which forced colors keep.`,
    );
  };
}
