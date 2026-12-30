import type { Page } from "@playwright/test";
import { entryKey } from "../baseline.ts";
import {
  type Box,
  contextDestroyed,
  type Focused,
  restoreAfter,
  type StopRead,
  stopsNow,
} from "../inpage.ts";
import { readyAdvice } from "../options.ts";
import { routeOfUrl } from "../paths.ts";
import { type Finding, finding, oneLine, plural, type RuleId, RunError } from "../rules.ts";
import { compareHook, coverNow, forcedColorsHook, SAMPLES, withForcedColors } from "./focus.ts";
import { atViewport, NARROW, settle } from "./layout.ts";
import type { CheckContext } from "./types.ts";

// The most key presses one walk makes before it stops with suite/walk-limit.
// Measured on ubuntu-latest: Varde's longest walk took 119 presses.
export const WALK_LIMIT = 500;

// A stop the walk met. Index 0 is the focus at load, recorded only when an
// open modal holds it; the stops a key reached count on from 1, in the order
// the walk met them, with no gaps.
export interface Stop extends StopRead {
  index: number;
}

export type WalkEvent =
  // Focus fell back to the page after the stop with this index. culprit is
  // the element Tab reached when that element let go of focus at once (it
  // blurred, removed or hid itself), and the finding goes on it. key is the
  // escape key that dropped it on the way out of a set that no modal held:
  // the set's first stop is then the stop with this index.
  | {
      kind: "dropped";
      after: number;
      key?: string;
      culprit?: { target: string; role: string };
    }
  // None of ESCAPE_KEYS moved focus out of these stops, and the walk ended
  // there.
  | { kind: "trap"; at: number[] }
  // This key moved focus out of these stops, and the walk went on.
  | { kind: "escaped"; key: string; at: number[] }
  // Only Shift+Tab left the stop with this index, so the walk moved focus
  // to the first element after it in document order and went on.
  | { kind: "jumped"; from: number; to: string }
  // The walk started over from the top: a key closed a modal, or Tab left the
  // page from a modal that traps nothing, with no key pressed.
  | { kind: "restarted"; after: number };

export interface Walk {
  stops: Stop[];
  events: WalkEvent[];
  presses: number;
  // The document's computed direction is right to left.
  rtl: boolean;
}

// Runs while the stop holds focus, after the walk read it.
export type StopHook = (page: Page, stop: Stop) => Promise<Finding[]>;

// The keys the walk tries, in this order, when Tab is stuck or cycles.
// WCAG 2.1.2 lets a component keep focus when a standard key gets out.
// Escape+Tab is one sequence, Escape and then Tab: CodeMirror 6 keeps Tab
// and Shift+Tab for indenting and lets the Tab right after an Escape leave.
const ESCAPE_KEYS = [
  "Shift+Tab",
  "Escape",
  "Escape+Tab",
  "ArrowDown",
  "ArrowRight",
  "ArrowUp",
  "ArrowLeft",
];

// A stop that held focus over this many presses (a frame the Tab key cannot
// leave) is named when the walk runs out of presses.
const HELD_LONG = 20;

// One read after a key: where focus is, whether the page canceled the key,
// and the last element a focus event reached since the read before.
interface Read {
  stop: StopRead;
  prevented: boolean;
  focused: Focused | null;
}

// Where the mark toTop() leaves in the page waits for the read after the key.
const TOP_MARK = "__wardA11yTopMark";

// Sends one key, waits one macrotask so a handler that moves focus in a
// setTimeout(0) is seen, and reads where focus is, in one round trip. A mark
// that still holds focus (the page canceled Tab) goes before the read, so it
// is never a stop.
// previous is the serial id of the stop before, whose box is read in the
// same call.
async function pressAndRead(page: Page, key: string, previous: number | undefined): Promise<Read> {
  await page.keyboard.press(key);
  return page.evaluate(
    async ({ before, mark }) => {
      await new Promise((done) => setTimeout(done, 0));
      const helpers = globalThis.__wardA11y;
      (Reflect.get(globalThis, mark) as Element | undefined)?.remove();
      Reflect.deleteProperty(globalThis, mark);
      return {
        stop: helpers.readStop(before),
        prevented: helpers.keyPrevented(),
        focused: helpers.lastFocus(),
      };
    },
    { before: previous, mark: TOP_MARK },
  );
}

// Lets one macrotask run in the page, so a handler that moves focus in a
// setTimeout(0) has run.
async function macrotask(page: Page): Promise<void> {
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 0)));
}

// Moves the point the next Tab starts from to the top of the document. A
// throwaway element at the start of body takes focus and is removed; a blur
// alone leaves the point at the element that had focus. From a removed element
// Chromium goes on in source order and stays among the tabindex 0 stops, so
// where the page has a positive tabindex the mark has tabindex 1 and stays
// until Tab has left it: the next Tab then goes to the lowest positive
// tabindex, as on a fresh page. The focus event the mark took is cleared, so
// it never names a drop.
async function toTop(page: Page): Promise<void> {
  await page.evaluate((key) => {
    const positive = [...document.querySelectorAll<HTMLElement>("[tabindex]")].some(
      (el) => el.tabIndex > 0,
    );
    const mark = document.createElement("span");
    mark.tabIndex = positive ? 1 : -1;
    document.body.prepend(mark);
    mark.focus({ preventScroll: true });
    if (positive) {
      Reflect.set(globalThis, key, mark);
      // Removing a focused element fires focusout inside remove(), where a
      // second remove() throws, so this one waits for a microtask.
      mark.addEventListener("focusout", () => queueMicrotask(() => mark.remove()), { once: true });
    } else {
      mark.remove();
    }
    globalThis.__wardA11y.lastFocus();
  }, TOP_MARK);
}

// Whether a native modal is open, a dialog opened with showModal(). The page
// behind it is inert, unlike behind a bare aria-modal.
async function nativeModalOpen(page: Page): Promise<boolean> {
  return page.evaluate(() => document.querySelector("dialog:modal") !== null);
}

// What one read after Tab means for the walk. Elements are told apart by
// their serial id, never by target: in a virtualized list the next row
// takes the selector of the row before it.
export type Step =
  // Focus left the page for the browser: the walk is complete.
  | { kind: "left" }
  // Focus fell back to the page itself.
  | { kind: "dropped" }
  // Focus moved inside the last stop without the page canceling Tab: a
  // frame, the parts of a date field, a shadow root. One stop.
  | { kind: "held" }
  // The page canceled Tab on the last stop.
  | { kind: "stuck" }
  // A stop met before, at this place in walk.stops: a cycle.
  | { kind: "again"; at: number }
  // An element the walk has not met since it last started over.
  | { kind: "new" };

// seen maps the serial id of each stop since the walk last started over to
// its place in walk.stops.
export function stepOf(
  read: StopRead,
  last: Stop | undefined,
  seen: ReadonlyMap<number, number>,
  prevented: boolean,
): Step {
  if (read.kind === "body") return { kind: read.hasFocus ? "dropped" : "left" };
  if (last !== undefined && read.id === last.id) {
    return { kind: read.kind === "frame" || !prevented ? "held" : "stuck" };
  }
  const at = seen.get(read.id);
  return at === undefined ? { kind: "new" } : { kind: "again", at };
}

// A drop after the last stop. When the element Tab reached let go of focus
// as it arrived, its focus event names it, and the finding goes on it
// rather than on the innocent stop before it.
function dropAfter(last: Stop | undefined, focused: Focused | null): WalkEvent {
  const after = last?.index ?? 0;
  if (focused === null || focused.id === last?.id) return { kind: "dropped", after };
  return { kind: "dropped", after, culprit: { target: focused.target, role: focused.role } };
}

function walkLimit(walk: Walk, where: string, held: number): RunError {
  const last = walk.stops.at(-1);
  const holder =
    last !== undefined && held >= HELD_LONG
      ? ` The ${last.role} ${last.target} held focus for the last ${held} presses${last.kind === "frame" ? ", and what is inside a frame is not checked" : ""}. Check that Tab can leave it.`
      : ` A page with this many stops is too long for one walk. A list that the arrow keys move through, such as a tab list or a menu, takes one stop.`;
  return new RunError(
    "suite/walk-limit",
    oneLine(
      `${where}: the keyboard walk pressed keys ${WALK_LIMIT} times, saw ${plural(walk.stops.length, "stop")} and never reached the end of the page.${holder}`,
    ),
  );
}

// The walk itself. It records a stop each time focus reaches an element it
// has not seen since it last started over, and runs the guard and the hooks
// on it.
async function walkFrom(
  page: Page,
  where: string,
  hooks: StopHook[],
  guard: StopHook | undefined,
  walk: Walk,
  findings: Finding[],
): Promise<void> {
  let next = 0;
  // The stops since the walk last started over or got out of a trap, by
  // serial id, with their place in walk.stops: a revisit among them is a
  // cycle.
  let seen = new Map<number, number>();
  // Where in walk.stops the walk last started over.
  let startedAt = 0;
  // The stops of the trap sets the walk got out of, by serial id. Meeting one
  // again, it jumps past without pressing the keys again.
  const escaped = new Set<number>();
  // How many presses in a row focus stayed on the last stop.
  let held = 0;

  const add = async (read: StopRead): Promise<void> => {
    const stop: Stop = { ...read, index: next++ };
    seen.set(stop.id, walk.stops.length);
    walk.stops.push(stop);
    held = 0;
    for (const hook of guard ? [guard, ...hooks] : hooks) {
      findings.push(...(await hook(page, stop)));
    }
  };
  const press = (key: string): Promise<Read> => {
    if (walk.presses >= WALK_LIMIT) throw walkLimit(walk, where, held);
    walk.presses++;
    return pressAndRead(page, key, walk.stops.at(-1)?.id);
  };
  // One escape key, or Escape and then Tab for Escape+Tab, each press
  // counted. Where focus is after the last one.
  const tryKey = async (key: string): Promise<StopRead> => {
    if (key !== "Escape+Tab") return (await press(key)).stop;
    await press("Escape");
    return (await press("Tab")).stop;
  };
  const restart = async (): Promise<void> => {
    walk.events.push({ kind: "restarted", after: walk.stops.at(-1)?.index ?? 0 });
    await toTop(page);
    seen = new Map();
    startedAt = walk.stops.length;
  };

  // Moves focus to the first element after the set in document order that
  // is not in it and takes focus, and goes on from there. An element that
  // leaves focus where it was (it sits behind an open modal, or its handler
  // gives focus back) is passed over: read as a stop, it would be the old
  // element again, on every jump. So is one that sends focus back into the
  // set or to another stop the walk has met, such as the sentinel after a
  // widget. One that lets go of focus as it arrives is a dropped focus, as it
  // is under Tab, and the jump goes on to the next. What follows is read again
  // after each try, since a page may render it again when an element gets
  // focus. Nothing follows an element that was itself replaced, and then the
  // jump goes on with the elements read before it. The guard runs before each
  // try, since a page can hold thousands of elements that refuse focus. False
  // when there is none.
  const jump = async (set: Stop[]): Promise<boolean> => {
    const ids = set.map((stop) => stop.id);
    const from = set.at(-1);
    if (from === undefined) return false;
    const after = (one: number): Promise<number[] | null> =>
      page.evaluate((id) => globalThis.__wardA11y.followingInDom(id), one);
    let following = (await after(from.id)) ?? [];
    for (;;) {
      const [to, ...rest] = following;
      if (to === undefined) return false;
      following = rest;
      if (ids.includes(to)) continue;
      if (guard) findings.push(...(await guard(page, from)));
      const tried = await page.evaluate(
        async ({ id, before }) => {
          const helpers = globalThis.__wardA11y;
          const el = helpers.byId(id) as HTMLElement | null;
          const was = document.activeElement;
          helpers.lastFocus();
          el?.focus();
          await new Promise((done) => setTimeout(done, 0));
          const now = document.activeElement;
          const stop = helpers.readStop(before);
          const focused = helpers.lastFocus();
          if (stop.kind === "body") return { stop, focused };
          return now === was && now !== el ? null : { stop, focused };
        },
        { id: to, before: from.id },
      );
      following = (await after(to)) ?? rest;
      if (tried === null) continue;
      const { stop: read, focused } = tried;
      if (read.kind === "body") {
        // With no focus event, the element never took focus.
        if (focused !== null) walk.events.push(dropAfter(from, focused));
        continue;
      }
      if (ids.includes(read.id)) continue;
      if (read.id !== to && (seen.has(read.id) || escaped.has(read.id))) continue;
      walk.events.push({ kind: "jumped", from: from.index, to: read.target });
      await add(read);
      return true;
    }
  };

  // Stuck or cycling is not yet a trap: WCAG 2.1.2 lets a component keep
  // focus when a standard key gets out. True when the walk goes on.
  const getOut = async (set: Stop[]): Promise<boolean> => {
    const ids = set.map((stop) => stop.id);
    const at = set.map((stop) => stop.index);
    if (ids.some((id) => escaped.has(id))) return jump(set);
    for (const key of ESCAPE_KEYS) {
      const read = await tryKey(key);
      if (read.kind !== "body" && ids.includes(read.id)) continue;
      for (const id of ids) escaped.add(id);
      // A modal open at load holds stop 0. Whatever key got out of it (an
      // Escape that hands focus to a link in the footer, Shift+Tab), the
      // page behind it is walked from the top, so no stop before the place
      // focus landed is missed.
      if (set.some((stop) => stop.index === 0)) {
        await restart();
        return true;
      }
      // Back out is a way out (my call): the walk jumps past the component,
      // since a Tab from the stop before it would only enter it again.
      if (key === "Shift+Tab") {
        if (await jump(set)) return true;
        walk.events.push({ kind: "escaped", key, at });
        return false;
      }
      if (read.kind === "body") {
        if (!read.hasFocus) {
          walk.events.push({ kind: "escaped", key, at });
          return false;
        }
        // The key closed a modal, and focus fell back to the page: the page
        // behind it is walked from the top.
        if (set.some((stop) => stop.inDialog)) {
          await restart();
          return true;
        }
        // Anything else that drops focus to the page on its way out breaks
        // "focus returns on close, never to <body>". Tab goes on from where
        // it was; starting over would walk the page twice.
        walk.events.push({ kind: "escaped", key, at }, { kind: "dropped", after: at[0] ?? 0, key });
        seen = new Map();
        return true;
      }
      walk.events.push({ kind: "escaped", key, at });
      seen = new Map();
      await add(read);
      return true;
    }
    walk.events.push({ kind: "trap", at });
    return false;
  };

  // Where focus is when the walk starts. The first walk of a route test
  // starts at load, where an open modal already holds focus: that element
  // is stop 0. Any other element that holds focus (a heading a script
  // focused, a field with autofocus) is no stop of its own, and the walk
  // starts from the top, so the stops before it are met.
  const start = await page.evaluate(() => globalThis.__wardA11y.readStop());
  if (start.kind === "element" && start.inDialog) {
    await add(start);
  } else {
    next = 1;
    await toTop(page);
  }

  for (;;) {
    const { stop: read, prevented, focused } = await press("Tab");
    const last = walk.stops.at(-1);
    const step = stepOf(read, last, seen, prevented);
    if (step.kind === "left") {
      // Focus left the page, so the walk is complete, with two exceptions.
      // A native modal that opened with the page: Tab runs through it and out
      // of the page, and the page behind it is inert. Escape closes it, and
      // the walk starts over on the page behind. And a walk that began at
      // stop 0 and has not started over: an aria-modal that traps nothing,
      // last in the source, sends Tab off the end with the page never met.
      // It starts over once from the top, with no key pressed.
      if (await nativeModalOpen(page)) {
        if (walk.stops.slice(startedAt).some((stop) => stop.inDialog)) {
          await press("Escape");
          if (!(await nativeModalOpen(page))) {
            await restart();
            continue;
          }
        }
      } else if (startedAt === 0 && walk.stops[0]?.index === 0) {
        await restart();
        continue;
      }
      return;
    }
    if (step.kind === "dropped") {
      walk.events.push(dropAfter(last, focused));
      continue;
    }
    if (step.kind === "held") {
      held++;
      continue;
    }
    if (step.kind === "new") {
      await add(read);
      continue;
    }
    // Stuck on the last stop, or a cycle back to the stop at step.at.
    const set = step.kind === "again" ? walk.stops.slice(step.at) : walk.stops.slice(-1);
    if (await getOut(set)) continue;
    return;
  }
}

// Walks from the top of the page, or from the focused element when an open
// modal holds focus at load. Puts back the scroll it found, the page's and every
// box's, and leaves
// no element focused. Throws suite/walk-limit after WALK_LIMIT presses. It
// does not settle: the keyboard group settles once after its last pass. The
// guard runs before the hooks at every stop, and before every element a jump
// tries.
export async function walkPage(
  page: Page,
  where: string,
  hooks: StopHook[] = [],
  guard?: StopHook,
): Promise<{ walk: Walk; findings: Finding[] }> {
  const { x, y, rtl } = await page.evaluate(() => {
    globalThis.__wardA11y.holdScroll();
    return {
      x: scrollX,
      y: scrollY,
      rtl: getComputedStyle(document.documentElement).direction === "rtl",
    };
  });
  const walk: Walk = {
    stops: [],
    events: [],
    presses: 0,
    rtl,
  };
  const findings: Finding[] = [];
  await restoreAfter(
    () => walkFrom(page, where, hooks, guard, walk, findings),
    async () => {
      await page.evaluate(
        ({ left, top }) => {
          (document.activeElement as HTMLElement | null)?.blur();
          // A page that loaded again has no helpers, and nothing to put back.
          globalThis.__wardA11y?.putScroll();
          scrollTo(left, top);
        },
        { left: x, top: y },
      );
    },
  );
  return { walk, findings };
}

// Whether box lies clearly before previous in reading order: wholly above
// it and not starting to its right, or beside it on a row it overlaps and
// wholly to its left. Mirrored right to left. The first column of a footer
// followed by the top of the next column is up and to the right: no warning.
export function outOfOrder(previous: Box, box: Box, rtl: boolean): boolean {
  const above = box.y + box.height <= previous.y;
  const sameRow = box.y < previous.y + previous.height && box.y + box.height > previous.y;
  const startsBeyond = rtl ? box.x + box.width <= previous.x : box.x >= previous.x + previous.width;
  const wholeBefore = rtl ? box.x >= previous.x + previous.width : box.x + box.width <= previous.x;
  return (above && !startsBeyond) || (sameRow && wholeBefore);
}

// The findings the walk itself shows, without the hooks'. One finding per
// rule and element, even when the walk met the element twice.
export function walkFindings(walk: Walk, where: string): Finding[] {
  const out: Finding[] = [];
  const add = (rule: RuleId, target: string, message: string): void => {
    out.push(finding(rule, where, target, message));
  };
  const byIndex = new Map(walk.stops.map((stop) => [stop.index, stop]));
  // The stops focus reached by something other than the next Tab: a key
  // that got out of a trap, a jump, or the start over.
  const moved = new Set<number>();

  for (const event of walk.events) {
    if (event.kind === "dropped") {
      const stop = byIndex.get(event.after);
      if (event.culprit !== undefined) {
        add(
          "keyboard/focus-dropped",
          event.culprit.target,
          `This ${event.culprit.role} let go of focus as soon as Tab reached it, so focus fell back to the page itself and a screen reader loses its place. When a handler hides, removes or blurs the focused element, move focus to the next control first.`,
        );
      } else if (event.key !== undefined && stop !== undefined) {
        add(
          "keyboard/focus-dropped",
          stop.target,
          `${event.key} closed what this ${stop.role} is part of and sent focus back to the page itself instead of to the control that opened it, so a screen reader loses its place. When a component closes, move focus back to its opener.`,
        );
      } else {
        add(
          "keyboard/focus-dropped",
          stop?.target ?? "body",
          stop
            ? `After this ${stop.role}, the next Tab sent focus back to the page itself instead of to the next stop, so a screen reader loses its place. When a handler hides, removes or blurs the focused element, move focus to the next control first.`
            : "The first Tab sent focus back to the page itself instead of to the first stop, so a screen reader loses its place. When a handler hides, removes or blurs the focused element, move focus to the next control first.",
        );
      }
    } else if (event.kind === "trap") {
      const first = byIndex.get(event.at[0] ?? -1);
      const cycle = event.at.length > 1;
      // "Escape+Tab" reads as a chord, and it is two presses.
      const tried = ESCAPE_KEYS.map((key) => (key === "Escape+Tab" ? "Escape then Tab" : key)).join(
        ", ",
      );
      add(
        "keyboard/trap",
        first?.target ?? "body",
        cycle
          ? `Focus cycles through ${plural(event.at.length, "stop")} from this ${first?.role ?? "element"} on, and ${tried} all leave it there, so a keyboard user cannot get out. Let Escape close the component or let Tab move on past it.`
          : `Focus gets stuck on this ${first?.role ?? "element"}: it cancels the Tab key, and ${tried} all leave focus on it, so a keyboard user cannot get out. Let Tab move on, or let Escape or Shift+Tab leave it.`,
      );
    } else if (event.kind === "escaped") {
      moved.add(Math.max(...event.at) + 1);
    } else if (event.kind === "jumped") {
      moved.add(event.from + 1);
    } else {
      moved.add(event.after + 1);
    }
  }

  for (const stop of walk.stops) {
    if (stop.kind === "body") continue;
    const what = `This ${stop.role}`;
    if (stop.tabindex !== null && stop.tabindex > 0) {
      add(
        "keyboard/positive-tabindex",
        stop.target,
        `${what} has tabindex="${stop.tabindex}", so Tab reaches it out of the page's order. Use tabindex="0" and move the element in the source instead.`,
      );
    }
    if (stop.box === null) {
      add(
        "keyboard/invisible-stop",
        stop.target,
        `${what} takes focus but renders no box, so nobody can see where focus is. Give it a size, or take it out of the Tab order while it is not shown.`,
      );
    }
    if (stop.hiddenAttribute) {
      add(
        "keyboard/hidden-attribute",
        stop.target,
        `${what} sits under a hidden attribute that a display rule in the CSS overrides, so it shows and takes focus while the markup says it is hidden. Drop the attribute or the display rule.`,
      );
    }
    const previous = byIndex.get(stop.index - 1);
    // A step to or from a positive tabindex is out of the page's order by
    // design, and keyboard/positive-tabindex already reports the cause.
    if (
      stop.index > 0 &&
      !moved.has(stop.index) &&
      previous !== undefined &&
      (stop.tabindex ?? 0) <= 0 &&
      (previous.tabindex ?? 0) <= 0 &&
      !stop.fixed &&
      !previous.fixed &&
      stop.box !== null &&
      stop.previousBox !== null &&
      outOfOrder(stop.previousBox, stop.box, walk.rtl)
    ) {
      add(
        "keyboard/order",
        stop.target,
        `${what} comes after ${previous.target} in the Tab order but sits ${walk.rtl ? "above it or to its right" : "above it or to its left"} on screen, so focus jumps back. Check that the order in the source follows the layout.`,
      );
    }
  }
  return oncePerElement(out);
}

// Fixed or sticky content over the focused element, read at nine points.
// All nine under a background color with alpha 1 is WCAG 2.4.11. Some of
// them, or all nine under a layer with no solid background color, is my
// house rule: 2.4.11 only asks that part of the element shows, and 2.4.12 is
// my bar.
export function obscuredHook(where: string): StopHook {
  return async (page, stop) => {
    if (stop.kind !== "element" || stop.box === null) return [];
    const cover = await coverNow(page, stop);
    if (cover === null || cover.covered === 0) return [];
    const { by } = cover;
    const flagged = (rule: RuleId, message: string): Finding[] => [
      finding(rule, where, stop.target, message),
    ];
    const fix = `Set scroll-padding on the page as tall as ${by}, so the browser scrolls focus clear of it, or keep ${by} out of the way.`;
    if (cover.covered === SAMPLES && cover.opaque) {
      return flagged(
        "focus/obscured",
        `This ${stop.role} is hidden behind ${by}, which is fixed or sticky, when it has focus: all ${SAMPLES} points of it are under a solid background, so nobody can see where focus is. ${fix}`,
      );
    }
    const how =
      cover.covered === SAMPLES
        ? `all ${SAMPLES} points of it are under a layer with no solid background color, which may let it show through`
        : `${cover.covered} of ${SAMPLES} points of it are covered`;
    return flagged(
      "focus/partly-obscured",
      `This ${stop.role} is partly covered by ${by}, which is fixed or sticky, when it has focus: ${how}. ${fix}`,
    );
  };
}

// The first stop Tab reached from the top of the page: the first after the
// walk last started over, or the first after the focus at load.
function firstTabStop(walk: Walk): Stop | undefined {
  const restarts = walk.events.filter((event) => event.kind === "restarted");
  const from = restarts.length > 0 ? (restarts.at(-1)?.after ?? 0) + 1 : 1;
  return walk.stops.find((stop) => stop.index >= from);
}

// The mark the skip-link probe sets on window before Enter. A link that
// loads another document (a <base href> turns #main into /#main) leaves it
// behind.
const SKIP_MARK = "__wardA11ySkipProbe";

// Whether the page is still the document the probe started on, after one
// macrotask: the mark is there and the path is the same. A context that a
// navigation destroyed is not.
async function stillOn(page: Page, path: string): Promise<boolean> {
  try {
    return await page.evaluate(
      async ({ mark, start }) => {
        await new Promise((done) => setTimeout(done, 0));
        return Reflect.get(globalThis, mark) === true && location.pathname === start;
      },
      { mark: SKIP_MARK, start: path },
    );
  } catch (error) {
    if (contextDestroyed(error)) return false;
    throw error;
  }
}

// The skip-link probe, once per route: when the first stop is a link to
// #id, Enter on it and one Tab must land on the target, inside it or after
// it. A link to an id no element has is a finding of its own, and so is a
// link whose Enter loads another document. The hash and the scroll position
// are put back with history.replaceState and scrollTo, which fire no
// hashchange or popstate, and no element is left focused. replaceState does
// not reset :target, so a #nav link that opens a :target menu leaves the
// page changed: when the tab stops differ after the restore, the probe sets
// ctx.changedPage and the route test loads the route again.
// A hash router that reads every hash as a route still sees the #id once,
// on Enter: a known limit. It does not settle: the forced-colors walk comes
// next, after a reload, and settles first.
export async function skipLinkFindings(
  page: Page,
  walk: Walk,
  ctx: CheckContext,
): Promise<Finding[]> {
  const { where } = ctx;
  const first = firstTabStop(walk);
  if (first === undefined || first.kind !== "element") return [];
  const link = await page.evaluate((stopId) => {
    const el = globalThis.__wardA11y.byId(stopId);
    if (!(el instanceof HTMLAnchorElement)) return null;
    const href = el.getAttribute("href") ?? "";
    // "#" is no target, and "#/about" or "#!/about" is a hash route.
    if (!/^#[^/!]/.test(href)) return null;
    // HTML tries the fragment as written first, then percent-decoded. A name
    // matches only an <a name>.
    const raw = href.slice(1);
    const candidates = [raw];
    try {
      const decoded = decodeURIComponent(raw);
      if (decoded !== raw) candidates.push(decoded);
    } catch {
      // A stray % stays as it is.
    }
    const hasName = (name: string): boolean =>
      [...document.getElementsByName(name)].some((found) => found instanceof HTMLAnchorElement);
    const matched = candidates.find(
      (name) => document.getElementById(name) !== null || hasName(name),
    );
    // With no such id, HTML reads "top" in any case as the top of the page.
    if (matched === undefined && candidates.at(-1)?.toLowerCase() === "top") return null;
    // el.href resolves against a <base href>, so #main can point at another page.
    const to = new URL(el.href);
    const leaves =
      to.origin !== location.origin ||
      to.pathname !== location.pathname ||
      to.search !== location.search;
    return { id: matched ?? candidates.at(-1) ?? raw, exists: matched !== undefined, leaves };
  }, first.id);
  if (link === null) return [];
  const id = oneLine(link.id);
  const flagged = (message: string): Finding[] => [
    finding("keyboard/skip-link", where, first.target, message),
  ];
  if (!link.exists) {
    return flagged(
      `This skip link points to #${id}, and no element on the page has that id, so it goes nowhere. Give the main content id="${id}", or point the link at the id it has.`,
    );
  }
  if (link.leaves) {
    return flagged(
      `This skip link leaves the page: Enter on it loads another document instead of moving to #${id} on this one, so it skips nothing. A <base href> element turns "#${id}" into a link to another path; write the link as this page's path with the hash.`,
    );
  }
  const stopsBefore = await stopsNow(page);
  const before = await page.evaluate((mark) => {
    Reflect.set(globalThis, mark, true);
    return { url: location.href, path: location.pathname, x: scrollX, y: scrollY };
  }, SKIP_MARK);
  // early is the stop the Tab after Enter reached when it comes before the
  // target, or null.
  const landed = await restoreAfter(
    async (): Promise<{ left: true } | { left: false; early: string | null }> => {
      await page.evaluate(
        (stopId) => (globalThis.__wardA11y.byId(stopId) as HTMLElement | null)?.focus(),
        first.id,
      );
      await page.keyboard.press("Enter");
      // A link that loaded another document: no Tab, nothing to read.
      if (!(await stillOn(page, before.path))) return { left: true };
      await page.keyboard.press("Tab");
      await macrotask(page);
      const early = await page.evaluate((name) => {
        const goal =
          document.getElementById(name) ??
          [...document.getElementsByName(name)].find((found) => found instanceof HTMLAnchorElement);
        const now = document.activeElement;
        // Focus on the page itself, on the target or around it, is not before it.
        if (!goal || !now || now === document.body || now.contains(goal)) return null;
        const preceding =
          (goal.compareDocumentPosition(now) & Node.DOCUMENT_POSITION_PRECEDING) !== 0;
        return preceding ? globalThis.__wardA11y.selector(now) : null;
      }, link.id);
      return { left: false, early };
    },
    async () => {
      // On another document, writing the old URL back would hide where the
      // route went; the URL check after the group names it.
      if (!(await stillOn(page, before.path))) return;
      await page.evaluate(
        ({ url, x, y, mark }) => {
          history.replaceState(history.state, "", url);
          Reflect.deleteProperty(globalThis, mark);
          (document.activeElement as HTMLElement | null)?.blur();
          scrollTo(x, y);
        },
        { ...before, mark: SKIP_MARK },
      );
    },
  );
  if (landed.left) {
    return flagged(
      `This skip link leaves the page: Enter on it loaded another document instead of moving to #${id} on this one, so it skips nothing. Check that no handler on the link navigates away.`,
    );
  }
  const stopsAfter = await stopsNow(page);
  if (stopsAfter !== stopsBefore) {
    ctx.changedPage = true;
    console.log(
      oneLine(
        `ward-a11y: on ${where}, Enter on the skip link ${first.target} changed the page's tab stops from ${stopsBefore} to ${stopsAfter}, so the route is loaded again before the next check.`,
      ),
    );
  }
  if (landed.early === null) return [];
  return flagged(
    `After Enter on this skip link, the next Tab lands on ${landed.early}, which comes before #${id}, so the link skips nothing. Check that no handler cancels the link and that its target is on the page when the link is used.`,
  );
}

const WALK_RULES: readonly RuleId[] = [
  "keyboard/focus-dropped",
  "keyboard/trap",
  "keyboard/positive-tabindex",
  "keyboard/invisible-stop",
  "keyboard/hidden-attribute",
  "keyboard/order",
];

// The rules of the pixel compare and the obscured read at each stop.
const COMPARE_RULES: readonly RuleId[] = ["focus/not-visible", "focus/faint", "focus/caret-only"];
const OBSCURED_RULES: readonly RuleId[] = ["focus/obscured", "focus/partly-obscured"];

// The rule ids the keyboard group runs in this theme. The skip-link probe
// and the forced-colors compare run in the primary theme only.
export function keyboardRules(ctx: CheckContext): readonly RuleId[] {
  const every = [...WALK_RULES, ...COMPARE_RULES, ...OBSCURED_RULES];
  return ctx.primary ? [...every, "keyboard/skip-link", "focus/forced-colors"] : every;
}

// One finding per rule and element: a stop the walk met twice, before and
// after a restart, ran its hooks twice. The first finding is kept.
function oncePerElement(findings: Finding[]): Finding[] {
  const out = new Map<string, Finding>();
  for (const found of findings) if (!out.has(entryKey(found))) out.set(entryKey(found), found);
  return [...out.values()];
}

// The findings of two passes over the page, one per rule and element. An
// element that fails a rule in both keeps the first pass's message, which
// ends naming both passes; one that fails it in the second pass alone ends
// with secondOnly. The caller gives no secondOnly when its messages already
// name the pass. second holds one finding per rule and element already.
function mergePasses(
  first: Finding[],
  second: Finding[],
  both: string,
  secondOnly = "",
): Finding[] {
  const out = new Map(first.map((found) => [entryKey(found), found]));
  for (const found of second) {
    const seen = out.get(entryKey(found));
    if (seen === undefined) {
      out.set(
        entryKey(found),
        secondOnly ? { ...found, message: `${found.message} ${secondOnly}` } : found,
      );
    } else {
      out.set(entryKey(found), { ...seen, message: `${seen.message} ${both}` });
    }
  }
  return [...out.values()];
}

// Writes each jump to the test's log, on one line: the walk moved focus
// itself there, which no keyboard user can do.
function logJumps(walk: Walk, where: string): void {
  for (const event of walk.events) {
    if (event.kind !== "jumped") continue;
    const from = walk.stops.find((stop) => stop.index === event.from);
    console.log(
      oneLine(
        `ward-a11y: on ${where}, only Shift+Tab left ${from?.target ?? "a stop"}, so the keyboard walk moved focus to ${event.to} and went on.`,
      ),
    );
  }
}

// One finding per rule and element across the walks at 1280 px and at 320
// px. An element that fails a rule at both widths is one finding whose
// message names both; one that fails it at 320 px alone names that width.
export function mergeWidths(wide: Finding[], narrow: Finding[]): Finding[] {
  return mergePasses(wide, narrow, "(at 1280 px and at 320 px)", "(at 320 px)");
}

// The time the walks leave for the rest of the route test: layout, forms,
// the last count and the report. Plan 2's slowest route test took 9.1 s on
// ubuntu-latest.
export const TIME_MARGIN = 15_000;

// Stops the keyboard group with a cause before the route test runs out of
// time (stress test B2). Before the other hooks of each stop it compares the
// time since the route test started with its timeout less TIME_MARGIN, and
// past it throws suite/walk-limit naming the route, the stops this walk
// reached, the last of them and the seconds spent. A run error cannot be listed in the
// baseline, as a timeout cannot, but it says why.
export function budgetHook(
  where: string,
  budget: { started: number; timeout: number },
  now: () => number = Date.now,
): StopHook {
  return async (_page, stop) => {
    const spent = now() - budget.started;
    if (spent <= budget.timeout - TIME_MARGIN) return [];
    throw new RunError(
      "suite/walk-limit",
      oneLine(
        `${where}: the keyboard check had walked ${plural(stop.index, "stop")} in this pass after ${(spent / 1000).toFixed(1)} s, which leaves less than ${TIME_MARGIN / 1000} s of the ${budget.timeout / 1000} s test timeout for the checks after it, so it stopped here, on the ${stop.role} ${stop.target}. A stop that shows no focus takes one or two more pairs of captures than one that does: give links and buttons a :focus-visible outline, or split a page this long.`,
      ),
    );
  };
}

// A walk, with the tab stops of the page right before and right after it.
// When the two differ, changedAt is how old the page was, in ms, when the walk
// first read a count that was not the one before it.
interface CountedWalk {
  walk: Walk;
  findings: Finding[];
  before: number;
  after: number;
  changedAt: number;
}

// How long ago the page's document started to load, in ms.
async function ageOf(page: Page): Promise<number> {
  return page.evaluate(() => performance.now());
}

async function countedWalk(
  page: Page,
  where: string,
  hooks: StopHook[],
  guard?: StopHook,
): Promise<CountedWalk> {
  const before = await stopsNow(page);
  // A menu that opens on focus and closes again puts the count back, and
  // then the change that lasts is still to come.
  let changedAt: number | undefined;
  const watch: StopHook = async () => {
    if ((await stopsNow(page)) === before) changedAt = undefined;
    else changedAt ??= await ageOf(page);
    return [];
  };
  const { walk, findings } = await walkPage(page, where, [watch, ...hooks], guard);
  const after = await stopsNow(page);
  return { walk, findings, before, after, changedAt: changedAt ?? (await ageOf(page)) };
}

// The tab stops right before and right after the resize to 320 px, from
// before, counted before the walk there, and the count now. When that walk
// changed the page (an escape key closed a dialog, a list loaded more links),
// the two mix its change with the resize's, so fresh loads the route again
// and it is resized to 320 px and back once more with no walk (stress test
// B7). A test that calls the group directly sets no reload, and the resize
// runs on the page as it is.
async function resizeCounts(
  page: Page,
  narrow: CountedWalk,
  before: number,
  fresh: () => Promise<void>,
): Promise<{ before: number; after: number }> {
  if (!changedBy(narrow)) return { before, after: await stopsNow(page) };
  await fresh();
  const again = await stopsNow(page);
  await atViewport(page, NARROW, async () => undefined);
  return { before: again, after: await stopsNow(page) };
}

// Whether a walk pressed a key other than Tab, jumped or started over: an
// escape key, a jump or a restart may have closed a dialog or moved a widget.
// A walk can start over with no key pressed, and that counts too.
function steered(walk: Walk): boolean {
  return walk.events.some((event) => event.kind !== "dropped");
}

// Whether a walk changed the page. Tab alone can: a button hides itself when
// it takes focus, or a list loads more links as Tab comes near.
function changedBy({ walk, before, after }: CountedWalk): boolean {
  return steered(walk) || before !== after;
}

// Marks the page changed when a walk changed it, so the route test loads the
// route again before the next group, and no reload takes the walk's own
// change for content that was still loading.
function markChanged(walked: CountedWalk, where: string, ctx: CheckContext): void {
  if (!changedBy(walked)) return;
  ctx.changedPage = true;
  if (steered(walked.walk)) return;
  console.log(
    oneLine(
      `ward-a11y: on ${where}, the page went from ${walked.before} tab stops to ${walked.after} while Tab walked it, so the route is loaded again before the next check.`,
    ),
  );
}

// The least time the page is left alone to show whether its tab stops change
// with no key pressed.
const STAND_STILL = 3000;

// Tab stops that changed while the walk pressed only Tab have two causes: the
// walk (a finding, or nothing wrong) or content that was still loading, and
// then the walk read half a page. Called on the route loaded again. The count
// the group started with must be there again, and still be there with no key
// pressed once the page is STAND_STILL ms older than it was when the walk saw
// the change. Otherwise the route was not ready. Content that lands later than
// a change Tab made passes unseen: a known limit. When the test's timeout
// leaves no time for the wait, the group stops with that cause.
async function assertLoaded(
  page: Page,
  ctx: CheckContext,
  loaded: number,
  last: CountedWalk,
): Promise<void> {
  const { where, budget } = ctx;
  const wait = Math.max(STAND_STILL, last.changedAt + STAND_STILL - (await ageOf(page)));
  if (budget && Date.now() + wait > budget.started + budget.timeout - TIME_MARGIN) {
    throw new RunError(
      "suite/walk-limit",
      oneLine(
        `${where} went from ${last.before} tab stops to ${last.after} while Tab walked it, and the ${budget.timeout / 1000} s test timeout leaves no time to load it again and see for ${(wait / 1000).toFixed(1)} s whether they change without Tab. If content was still loading: ${readyAdvice(ctx.hasReady ?? false)} If the page adds content as Tab moves through it, split a page this long.`,
      ),
    );
  }
  await page.waitForTimeout(wait);
  const now = await stopsNow(page);
  if (now === loaded) return;
  throw new RunError(
    "suite/not-ready",
    oneLine(
      `${where} had ${loaded} tab stops when the keyboard check started and ${now} once it was loaded again and left alone for ${(wait / 1000).toFixed(1)} s, so the check ran on a page that was still loading. ${readyAdvice(ctx.hasReady ?? false)}`,
    ),
  );
}

// Whether the page still has the helpers the walks read. A skip link whose
// Enter loaded another document leaves a page without them: no walk runs
// there, and the URL check after the group names where the route went
// (stress test A4).
async function stillHelped(page: Page): Promise<boolean> {
  try {
    return await page.evaluate(() => "__wardA11y" in globalThis);
  } catch (error) {
    if (contextDestroyed(error)) return false;
    throw error;
  }
}

// The keyboard group. In every theme: the walk at 1280 px with the pixel
// compare and the obscured read at each stop. In the primary theme, after
// it: the skip-link probe; a second walk at 1280 px in forced colors with the
// forced-colors compare, whose own walk findings repeat the first walk's and
// are left out; and a walk at 320 px with every walk rule and the obscured
// read, but no pixel compare, whose resize the group counts around itself
// for the route test. Each walk starts on the route loaded again, and with a
// budget every walk stops with a cause before the test runs out of time. The
// page is back at the size it had when this returns. It settles once per
// change of the page, not once per pass: withForcedColors() settles after it
// turns forced colors on and off, and atViewport() after each resize, so the
// walks and the skip-link probe put back focus and the scroll and leave the
// settle to the step after them.
export async function checkKeyboard(page: Page, ctx: CheckContext): Promise<Finding[]> {
  const guard = ctx.budget ? budgetHook(ctx.where, ctx.budget) : undefined;
  // A compare whose blur made the page move focus changed the page.
  const changed = (): void => {
    ctx.changedPage = true;
  };
  // Loads the route again, always, before each walk: every walk starts on the
  // page as it loads. A cookie dialog the walk before closed is back (stress
  // test A3), and how old the page is when its tab stops change is told from
  // this walk's own load. last is the walk before. The first time Tab alone
  // changed its tab stops, the page also has to show that they stand still
  // without it. A test that calls the group directly sets no reload, and its
  // walks go on from the page as it is.
  // A load may take all the time the guard at each stop leaves for the checks
  // after this group, so the time the last one took must be there first.
  let proven = false;
  let took = 0;
  const fresh = async (last?: CountedWalk): Promise<void> => {
    if (!ctx.reload) return;
    const began = Date.now();
    if (ctx.budget && began + took > ctx.budget.started + ctx.budget.timeout - TIME_MARGIN) {
      throw new RunError(
        "suite/walk-limit",
        oneLine(
          `${ctx.where} took ${(took / 1000).toFixed(1)} s to load, and the ${ctx.budget.timeout / 1000} s test timeout leaves no time to load it again for the next keyboard walk. Split a page this long, or find out what makes it slow to load.`,
        ),
      );
    }
    await ctx.reload();
    took = Date.now() - began;
    if (!last || proven || steered(last.walk) || !changedBy(last)) return;
    await assertLoaded(page, ctx, first.before, last);
    proven = true;
  };
  await fresh();
  // first.before is the number of tab stops the group started with. The
  // obscured read goes first: the compare may not get focus back to the stop.
  const first = await countedWalk(
    page,
    ctx.where,
    [obscuredHook(ctx.where), compareHook(ctx.where, changed)],
    guard,
  );
  const { walk, findings } = first;
  markChanged(first, ctx.where, ctx);
  logJumps(walk, ctx.where);
  const wide = [...oncePerElement(findings), ...walkFindings(walk, ctx.where)];
  if (!ctx.primary) {
    if (ctx.changedPage) await fresh(first);
    // The one settle after the walk put back focus and the scroll.
    await settle(page);
    return wide;
  }
  const skip = await skipLinkFindings(page, walk, ctx);
  if (!(await stillHelped(page))) {
    // The skip link loaded another document. The walks left run when it is
    // this route once more and can be loaded again. On another route none
    // does: the URL check after the group names it, and no resize was made
    // here.
    ctx.changedPage = true;
    await page.waitForLoadState();
    if (!ctx.reload || routeOfUrl(page.url()) !== ctx.where) {
      const stops = await stopsNow(page);
      ctx.resized = { before: stops, after: stops };
      return [...wide, ...skip];
    }
  }
  await fresh(first);
  const forced = await withForcedColors(page, () =>
    countedWalk(page, ctx.where, [forcedColorsHook(ctx.where, changed)], guard),
  );
  markChanged(forced, ctx.where, ctx);
  await fresh(forced);
  const before = await stopsNow(page);
  const narrow = await atViewport(page, NARROW, () =>
    countedWalk(page, ctx.where, [obscuredHook(ctx.where)], guard),
  );
  markChanged(narrow, ctx.where, ctx);
  ctx.resized = await resizeCounts(page, narrow, before, () => fresh(narrow));
  return mergeWidths(
    mergePasses(
      [...wide, ...skip],
      oncePerElement(forced.findings),
      "(with and without forced colors)",
    ),
    [...oncePerElement(narrow.findings), ...walkFindings(narrow.walk, ctx.where)],
  );
}
