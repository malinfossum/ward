import type { Page } from "@playwright/test";
import { type Focused, restoreAfter, type StopRead } from "../inpage.ts";
import { type Finding, finding, oneLine, plural, type RuleId, RunError } from "../rules.ts";
import { settle, VIEWPORT } from "./layout.ts";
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
  // blurred, removed or hid itself), and the finding goes on it.
  { kind: "dropped"; after: number; culprit?: { target: string; role: string } };

export interface Walk {
  stops: Stop[];
  events: WalkEvent[];
  presses: number;
  width: number;
}

// Runs while the stop holds focus, after the walk read it.
export type StopHook = (page: Page, stop: Stop) => Promise<Finding[]>;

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

// Sends one key, waits one macrotask so a handler that moves focus in a
// setTimeout(0) is seen, and reads where focus is, in one round trip.
// previous is the serial id of the stop before, whose box is read in the
// same call.
async function pressAndRead(page: Page, key: string, previous: number | undefined): Promise<Read> {
  await page.keyboard.press(key);
  return page.evaluate(
    (before) =>
      new Promise<Read>((resolve, reject) => {
        setTimeout(() => {
          // A read that throws (a client redirect took the helpers away)
          // fails the call instead of leaving it waiting.
          try {
            const helpers = globalThis.__wardA11y;
            resolve({
              stop: helpers.readStop(before),
              prevented: helpers.keyPrevented(),
              focused: helpers.lastFocus(),
            });
          } catch (error) {
            reject(error);
          }
        }, 0);
      }),
    previous,
  );
}

// Moves the point the next Tab starts from to the top of the document. A
// throwaway element at the start of body takes focus and is removed; a blur
// alone leaves the point at the element that had focus. The focus event the
// mark took is cleared, so it never names a drop.
async function toTop(page: Page): Promise<void> {
  await page.evaluate(() => {
    const mark = document.createElement("span");
    mark.tabIndex = -1;
    document.body.prepend(mark);
    mark.focus({ preventScroll: true });
    mark.remove();
    globalThis.__wardA11y.lastFocus();
  });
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
// has not seen since it last started over, and runs the hooks on it.
async function walkFrom(
  page: Page,
  where: string,
  hooks: StopHook[],
  walk: Walk,
  findings: Finding[],
): Promise<void> {
  let next = 0;
  // The stops so far, by serial id, with their place in walk.stops: a
  // revisit among them is a cycle.
  const seen = new Map<number, number>();
  // How many presses in a row focus stayed on the last stop.
  let held = 0;

  const add = async (read: StopRead): Promise<void> => {
    const stop: Stop = { ...read, index: next++ };
    seen.set(stop.id, walk.stops.length);
    walk.stops.push(stop);
    held = 0;
    for (const hook of hooks) findings.push(...(await hook(page, stop)));
  };
  const press = (key: string): Promise<Read> => {
    if (walk.presses >= WALK_LIMIT) throw walkLimit(walk, where, held);
    walk.presses++;
    return pressAndRead(page, key, walk.stops.at(-1)?.id);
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
    if (step.kind === "left") return;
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
    // Stuck on the last stop, or a cycle back to a stop before it. The
    // walk ends here.
    return;
  }
}

// Walks the page with the Tab key from where focus is now, or from the top
// when nothing has focus. Puts back the scroll position it found and leaves
// no element focused. Throws suite/walk-limit after WALK_LIMIT presses.
export async function walkPage(
  page: Page,
  where: string,
  hooks: StopHook[] = [],
): Promise<{ walk: Walk; findings: Finding[] }> {
  const { x, y } = await page.evaluate(() => ({ x: scrollX, y: scrollY }));
  const walk: Walk = {
    stops: [],
    events: [],
    presses: 0,
    width: page.viewportSize()?.width ?? VIEWPORT.width,
  };
  const findings: Finding[] = [];
  await restoreAfter(
    () => walkFrom(page, where, hooks, walk, findings),
    async () => {
      await page.evaluate(
        ({ left, top }) => {
          (document.activeElement as HTMLElement | null)?.blur();
          scrollTo(left, top);
        },
        { left: x, top: y },
      );
      await settle(page);
    },
  );
  return { walk, findings };
}

// The findings the walk itself shows, without the hooks'. One finding per
// rule and element, even when the walk met the element twice.
export function walkFindings(walk: Walk, where: string): Finding[] {
  const out = new Map<string, Finding>();
  const add = (rule: RuleId, target: string, message: string): void => {
    const key = `${rule} ${target}`;
    if (!out.has(key)) out.set(key, finding(rule, where, target, message));
  };
  const byIndex = new Map(walk.stops.map((stop) => [stop.index, stop]));

  for (const event of walk.events) {
    const stop = byIndex.get(event.after);
    if (event.culprit !== undefined) {
      add(
        "keyboard/focus-dropped",
        event.culprit.target,
        `This ${event.culprit.role} let go of focus as soon as Tab reached it, so focus fell back to the page itself and a screen reader loses its place. When a handler hides, removes or blurs the focused element, move focus to the next control first.`,
      );
      continue;
    }
    add(
      "keyboard/focus-dropped",
      stop?.target ?? "body",
      stop
        ? `After this ${stop.role}, the next Tab sent focus back to the page itself instead of to the next stop, so a screen reader loses its place. When a handler hides, removes or blurs the focused element, move focus to the next control first.`
        : "The first Tab sent focus back to the page itself instead of to the first stop, so a screen reader loses its place. When a handler hides, removes or blurs the focused element, move focus to the next control first.",
    );
  }
  return [...out.values()];
}

const WALK_RULES = ["keyboard/focus-dropped"];

// The rule ids the keyboard group runs in this theme.
export function keyboardRules(_ctx: CheckContext): readonly string[] {
  return WALK_RULES;
}

// The keyboard group: the walk at 1280 px. It runs in every theme.
export async function checkKeyboard(page: Page, ctx: CheckContext): Promise<Finding[]> {
  const { walk, findings } = await walkPage(page, ctx.where);
  return [...findings, ...walkFindings(walk, ctx.where)];
}
