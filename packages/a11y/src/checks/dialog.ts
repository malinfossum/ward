import type { JSHandle, Page } from "@playwright/test";
import { nextFrames } from "../inpage.ts";
import {
  focusNow,
  type Mark,
  PATIENCE_MS,
  poll,
  reloadedSince,
  setMark,
  settlesOn,
} from "../recorder.ts";
import { type Finding, finding, oneLine, RunError } from "../rules.ts";
import { checkAxe } from "./axe.ts";
import { onBody } from "./focusEnd.ts";
import { WALK_LIMIT } from "./keyboard.ts";
import { settle } from "./layout.ts";
import type { CheckContext, WaitOptions } from "./types.ts";

// How long focus gets to move into an open dialog, and back out of a closed one.
const FOCUS_MS = 1000;
// How long a dialog gets to close after Escape, its exit animation included.
const CLOSE_MS = 2000;
// How many keys in a row one control may hold focus with: a date and time
// field has a part per unit. An iframe may hold it up to WALK_LIMIT.
const HELD = 10;

// How long focus outside the dialog may stay there before it counts as out.
const FETCH_MS = 100;

const DIALOGS = 'dialog[open], [role="dialog"], [role="alertdialog"]';

interface Spot {
  // inside: the dialog holds focus. outside: another element does. body:
  // nothing does. left: focus went on to the browser's own controls.
  place: "inside" | "outside" | "body" | "left";
  id: number;
  target: string;
  frame: boolean;
  prevented: boolean;
}

// Where focus is, one macrotask after the last key.
const spotOf = (page: Page, dialog: JSHandle<Element>): Promise<Spot> =>
  page.evaluate(async (box) => {
    await new Promise((done) => setTimeout(done, 0));
    const helpers = globalThis.__wardA11y;
    const recorder = globalThis.__wardA11yRecorder;
    const stop = helpers.readStop();
    // readStop() names the host of a shadow root, and each control in one is a
    // stop of its own here.
    const focus = recorder.focus();
    const inside = recorder.holds(box, focus);
    const outside = stop.kind !== "body";
    return {
      place: inside ? "inside" : outside ? "outside" : stop.hasFocus ? "body" : "left",
      id: focus ? helpers.idOf(focus) : 0,
      target: focus ? recorder.nameOf(focus) : stop.target,
      frame: focus?.localName === "iframe" || focus?.localName === "frame",
      prevented: helpers.keyPrevented(),
    };
  }, dialog);

const isOpen = (page: Page, dialog: JSHandle<Element>): Promise<boolean> =>
  page.evaluate(
    ([box, css]) => box.isConnected && box.matches(css) && globalThis.__wardA11y.shown(box),
    [dialog, DIALOGS] as const,
  );

// Presses one key until a stop comes round again, and returns where focus got
// out, or null when it stayed. Focus that goes to the browser's own controls
// and comes back into the dialog has not got out: a modal <dialog> does that.
async function cycle(page: Page, dialog: JSHandle<Element>, key: string): Promise<Spot | null> {
  const seen = new Set<number>();
  let last = 0;
  let held = 0;
  let away = 0;
  for (let presses = 0; presses < WALK_LIMIT; presses++) {
    await page.keyboard.press(key);
    let now = await spotOf(page, dialog);
    if (now.place === "left") {
      if (++away > 2) return null;
      continue;
    }
    away = 0;
    if (now.place !== "inside") {
      // A focus library may fetch focus back a moment later than the key. The
      // element it fetches focus to is then the stop.
      const back = await poll(FETCH_MS, async () => {
        const later = await spotOf(page, dialog);
        return later.place === "inside" ? later : null;
      });
      if (!back) return now;
      now = back;
    }
    if (now.id === last) {
      held++;
      if (now.prevented || (!now.frame && held >= HELD)) return null;
      continue;
    }
    if (seen.has(now.id)) return null;
    seen.add(now.id);
    last = now.id;
    held = 0;
  }
  throw new RunError(
    "suite/walk-limit",
    `${key} was pressed ${WALK_LIMIT} times in a dialog and focus never came round. An iframe in it may hold the focus.`,
  );
}

interface Opened {
  dialog: JSHandle<Element>;
  // selector() of the dialog.
  target: string;
}

// The dialog the action opened: one that was not open before, the one that
// holds focus when there are more, or else the last in the document.
async function openedDialog(
  page: Page,
  before: JSHandle<Map<Element, boolean>>,
  timeout: number,
): Promise<Opened | null> {
  return poll(timeout, async () => {
    const handle = await page.evaluateHandle(
      ([old, css]) => {
        const recorder = globalThis.__wardA11yRecorder;
        const fresh = recorder
          .find(css)
          .filter((el) => old.get(el) !== true && globalThis.__wardA11y.shown(el));
        const focus = recorder.focus();
        return fresh.findLast((el) => recorder.holds(el, focus)) ?? fresh.at(-1) ?? null;
      },
      [before, DIALOGS] as const,
    );
    const dialog = handle.asElement();
    if (dialog === null) return null;
    const target = await dialog.evaluate((el) =>
      globalThis.__wardA11y.selector(globalThis.__wardA11y.hostOf(el as Element)),
    );
    return { dialog: dialog as JSHandle<Element>, target };
  });
}

// For a modal dialog: the rest of the page is out of reach while it is open.
// Opens it, checks that focus moves in, runs axe on the dialog alone, presses
// Tab and Shift+Tab for a full round each, closes it with Escape and checks
// that focus is back on the element that opened it.
export async function auditDialog(
  page: Page,
  ctx: CheckContext,
  open: () => unknown,
  { timeout = PATIENCE_MS }: WaitOptions = {},
): Promise<Finding[]> {
  const mark = await setMark(page);
  // The dialogs on the page, and whether each is open to a person.
  const before = await page.evaluateHandle(
    (css) =>
      new Map(
        globalThis.__wardA11yRecorder
          .find(css)
          .filter((el) => globalThis.__wardA11y.rendered(el))
          .map((el) => [el, globalThis.__wardA11y.shown(el)]),
      ),
    DIALOGS,
  );
  await open();
  if (await reloadedSince(page, mark)) {
    throw new Error(
      "ward-a11y: a11y.auditDialog() opened a new page and not a dialog. Go to the page first, and open the dialog in the helper.",
    );
  }
  const opened = await openedDialog(page, before, timeout);
  if (opened === null) {
    // One that opened where a screen reader cannot get to it. With the
    // attribute on itself it is a dialog that is there and still closed.
    const muted = await page.evaluate(
      ([old, css]) => {
        const { rendered, shown, selector, hostOf } = globalThis.__wardA11y;
        const el = globalThis.__wardA11yRecorder
          .find(css)
          .filter((one) => !old.has(one) && rendered(one) && !shown(one))
          .findLast((one) => !one.matches('[inert], [aria-hidden="true"]'));
        return el ? selector(hostOf(el)) : null;
      },
      [before, DIALOGS] as const,
    );
    if (muted !== null) {
      throw new Error(
        `ward-a11y: the dialog ${oneLine(muted)} opened inside an element with aria-hidden="true" or inert, so a screen reader cannot reach it. Take the attribute off, or render the dialog outside that element.`,
      );
    }
    throw new Error(
      `ward-a11y: a11y.auditDialog() waited ${timeout / 1000} s and no dialog opened: no new <dialog open>, role="dialog" or role="alertdialog" outside inert and aria-hidden="true".`,
    );
  }
  const { dialog, target } = opened;
  const out: Finding[] = [];
  const add = (rule: Parameters<typeof finding>[0], message: string): void => {
    out.push(finding(rule, ctx.where, target, message));
  };

  const entered = await poll(FOCUS_MS, async () =>
    (await spotOf(page, dialog)).place === "inside" ? true : null,
  );
  const opener = await openerOf(page, mark, dialog);
  if (opener === null) {
    throw new Error(
      "ward-a11y: a11y.auditDialog() saw no element with focus before the dialog opened, so nothing can get it back. Open the dialog with a click or a key on the control that opens it.",
    );
  }
  await settle(page);
  if (!entered) {
    const { target: at } = await focusNow(page, mark.seq);
    add("dialog/focus-in", `The dialog opened and focus stayed on ${at}. Move it into the dialog.`);
  }
  // Before the keys, which may open a list or move a slider in the dialog.
  out.push(...(await checkAxe(page, ctx, { include: target })));

  // Tab from outside would walk the page and say nothing about the dialog.
  const start = await page.evaluateHandle(() => globalThis.__wardA11yRecorder.focus());
  let escaped = false;
  if (entered) {
    for (const key of ["Tab", "Shift+Tab"]) {
      const spot = await cycle(page, dialog, key);
      if (spot === null) continue;
      escaped = true;
      const to = spot.place === "body" ? "the page itself" : spot.target;
      add(
        "dialog/focus-escapes",
        `${key} moved focus out of the open dialog, to ${to}. Keep it inside until the dialog closes, as <dialog> with showModal() does.`,
      );
      break;
    }
    // Escape is pressed where focus was when the dialog opened. On another
    // control it may close a tooltip or a list that came with the focus.
    await start.evaluate((el) => (el as HTMLElement | null)?.focus({ preventScroll: true }));
  }

  if (!(await isOpen(page, dialog))) {
    // It closes when focus leaves it, and that finding says what to fix first.
    if (escaped) return out;
    throw new Error(
      `ward-a11y: the dialog ${oneLine(target)} closed while Tab moved through it, so Escape and the way back were not checked.`,
    );
  }
  await page.keyboard.press("Escape");
  const closed = await poll(CLOSE_MS, async () => ((await isOpen(page, dialog)) ? null : true));
  if (!closed) {
    add("dialog/escape", "Escape does not close the dialog.");
    return out;
  }
  await nextFrames(page);
  const onOpener = (): Promise<true | null> =>
    page.evaluate((el) => (globalThis.__wardA11yRecorder.focus() === el ? true : null), opener.el);
  if (await settlesOn(page, FOCUS_MS, onOpener)) return out;
  const { onBody: lost, target: at } = await focusNow(page, mark.seq);
  if (lost) {
    out.push(onBody(ctx.where, `after the dialog ${target} closed`));
  } else {
    add(
      "dialog/focus-return",
      `The dialog closed and focus went to ${at}, not back to ${opener.target}, which opened it.`,
    );
  }
  return out;
}

// The last element that had focus outside the dialog since the helper started:
// the button that was clicked, or the one a key was pressed on.
async function openerOf(
  page: Page,
  mark: Mark,
  dialog: JSHandle<Element>,
): Promise<{ el: JSHandle<Element>; target: string } | null> {
  const handle = await page.evaluateHandle(
    ([box, after]) => {
      const recorder = globalThis.__wardA11yRecorder;
      return (
        recorder.focusedSince(after).findLast(
          // Some libraries first focus a wrapper around the dialog.
          (el) => !recorder.holds(box, el) && !recorder.holds(el, box),
        ) ?? null
      );
    },
    [dialog, mark.seq] as const,
  );
  const el = handle.asElement() as JSHandle<Element> | null;
  if (el === null) return null;
  const target = await el.evaluate((node) => globalThis.__wardA11yRecorder.nameOf(node));
  return { el, target };
}
