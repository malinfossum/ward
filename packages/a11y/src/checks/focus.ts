import type { Page } from "@playwright/test";
import pixelmatch from "pixelmatch";
import { PNG } from "pngjs";
import { type Box, restoreAfter } from "../inpage.ts";
import { finding, plural } from "../rules.ts";
import type { StopHook } from "./keyboard.ts";
import { type Size, VIEWPORT } from "./layout.ts";

// A stop is flagged under this many changed pixels around it. On
// ubuntu-latest the faintest real indicator changed 98 (a link underline),
// and the caret, which forced colors show, 15 to 19.
export const CHANGED_MIN = 30;
// The margin around the element that a capture takes, and the wider one it
// takes when nothing changed in the first: a ring with a large offset.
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

// One capture of the clip, or of the viewport when there is no clip. Never
// fullPage. Animations are stopped and the caret is hidden for the capture.
async function capture(page: Page, clip?: Box): Promise<Pixels> {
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

// Keeps the focused element, followed down through open shadow roots, and
// collapses its selection: Tab selects the text of a filled field, and the
// highlight would count as a focus style. A filled email or number field has
// a selection nothing can collapse (selectionStart is null there and
// setSelectionRange throws), so its content box, inside the border and the
// padding, where the text and its highlight are, comes back to be left out
// of the count. Until release(), a capture listener on window stops blur,
// focusout, focus and focusin, so the page's own handlers (a check that
// draws an error line on blur) see none of the pair. A listener on window
// that the page added before the helpers still runs: a known limit.
function hold(key: string): Box | null {
  const el = globalThis.__wardA11y.deepFocus();
  const field = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement ? el : null;
  let range: [number, number, "forward" | "backward" | "none"] | null = null;
  // Some input types have no selection, and reading it throws there.
  try {
    if (field && field.selectionStart !== null && field.selectionEnd !== null) {
      range = [field.selectionStart, field.selectionEnd, field.selectionDirection ?? "none"];
      field.setSelectionRange(field.selectionEnd, field.selectionEnd);
    }
  } catch {
    range = null;
  }
  const selection = getSelection();
  const text = selection && !selection.isCollapsed ? selection.getRangeAt(0).cloneRange() : null;
  if (text) selection?.collapseToEnd();
  const quiet = (event: Event): void => event.stopImmediatePropagation();
  for (const type of ["blur", "focusout", "focus", "focusin"]) addEventListener(type, quiet, true);
  Reflect.set(globalThis, key, { el, range, text, quiet });
  const takesText = ["text", "search", "email", "tel", "url", "password", "number"];
  if (!(el instanceof HTMLInputElement) || !takesText.includes(el.type)) return null;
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
  const held = Reflect.get(globalThis, key) as { el: Element | null } | undefined;
  if (held?.el instanceof HTMLElement || held?.el instanceof SVGElement) held.el.blur();
}

// Gives the element its focus back without scrolling, and its selection, and
// takes the event guard off again. el.focus() after keyboard use matches
// :focus-visible again, inside a shadow root too.
function release(key: string): void {
  const held = Reflect.get(globalThis, key) as
    | {
        el: Element | null;
        range: [number, number, "forward" | "backward" | "none"] | null;
        text: Range | null;
        quiet: (event: Event) => void;
      }
    | undefined;
  Reflect.deleteProperty(globalThis, key);
  if (!held) return;
  const { el, range, text, quiet } = held;
  try {
    if (el instanceof HTMLElement || el instanceof SVGElement) el.focus({ preventScroll: true });
    if (range && (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) {
      el.setSelectionRange(...range);
    }
    if (text) {
      getSelection()?.removeAllRanges();
      getSelection()?.addRange(text);
    }
  } finally {
    for (const type of ["blur", "focusout", "focus", "focusin"]) {
      removeEventListener(type, quiet, true);
    }
  }
}

// The focused capture and the blurred one, and the content box hold() found.
// The element gets its focus and its selection back afterwards, also when a
// capture threw.
async function pairOf(
  page: Page,
  clip?: Box,
): Promise<{ focused: Pixels; blurred: Pixels; content: Box | null }> {
  const content = await page.evaluate(hold, HELD);
  return restoreAfter(
    async () => {
      const focused = await capture(page, clip);
      await page.evaluate(blurHeld, HELD);
      return { focused, blurred: await capture(page, clip), content };
    },
    async () => {
      await page.evaluate(release, HELD);
    },
  );
}

// How many pixels differ around the focused element between a capture with
// focus and one without, at pixelmatch's default threshold. The holes, and
// the content box of a filled field whose selection cannot be collapsed, are
// left out.
export async function changedPixels(
  page: Page,
  box: Box,
  margin: number,
  holes: readonly Hole[] = [],
): Promise<number> {
  const clip = clipAround(box, margin, page.viewportSize() ?? VIEWPORT);
  if (clip === null) return 0;
  const { focused, blurred, content } = await pairOf(page, clip);
  const left = content === null ? holes : [...holes, { outer: content }];
  const ignoreMask = left.length > 0 ? maskOf(clip, left) : undefined;
  return pixelmatch(focused.data, blurred.data, null, clip.width, clip.height, { ignoreMask });
}

// Whether any pixel of the viewport differs between a capture with focus and
// one without, compared exactly: no threshold, byte for byte. Two captures of
// a page where nothing changed are identical (2,400 pairs on ubuntu-latest).
export async function viewportChanged(page: Page): Promise<boolean> {
  const { focused, blurred } = await pairOf(page);
  return !focused.data.equals(blurred.data);
}

// How the change around a flagged stop reads in a message, with the margin
// of the capture that gave the count (stress test B9).
function nearby(count: number, margin: number): string {
  if (count === 0) return `no change within ${margin} px of it stands out`;
  return `only ${plural(count, "pixel")} within ${margin} px of it ${count === 1 ? "changes" : "change"}`;
}

// The pixel compare at each stop: focused against blurred, in a clip around
// the element, widened when nothing changed. Under CHANGED_MIN, a text field
// is focus/caret-only, and anything else is focus/faint when some pixel of
// the viewport changes and focus/not-visible when none does.
export function compareHook(where: string): StopHook {
  return async (page, stop) => {
    if (stop.kind !== "element" || stop.box === null) return [];
    const near = await changedPixels(page, stop.box, MARGIN);
    const margin = near === 0 ? WIDE_MARGIN : MARGIN;
    const count = near === 0 ? await changedPixels(page, stop.box, WIDE_MARGIN) : near;
    if (count >= CHANGED_MIN) return [];
    if (stop.textField) {
      return [
        finding(
          "focus/caret-only",
          where,
          stop.target,
          `With the caret hidden, ${nearby(count, margin)} when this ${stop.role} takes focus, so the caret is all that shows it. Give it a :focus-visible outline.`,
        ),
      ];
    }
    if (await viewportChanged(page)) {
      return [
        finding(
          "focus/faint",
          where,
          stop.target,
          `When this ${stop.role} takes focus, ${nearby(count, margin)}, though something on the page does, so the focus indicator is too faint or too far away to see. Use an outline of at least 2 px in a color that stands out, close to the element.`,
        ),
      ];
    }
    return [
      finding(
        "focus/not-visible",
        where,
        stop.target,
        `This ${stop.role} changes nothing on the page when it takes focus, so nobody can see where focus is. Give it a :focus-visible style, such as an outline.`,
      ),
    ];
  };
}
