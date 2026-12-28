import assert from "node:assert/strict";
import { test } from "node:test";
import {
  budgetHook,
  keyboardRules,
  mergeWidths,
  outOfOrder,
  type Stop,
  stepOf,
  TIME_MARGIN,
  type Walk,
  type WalkEvent,
  walkFindings,
} from "../src/checks/keyboard.ts";
import type { CheckContext } from "../src/checks/types.ts";
import type { Box } from "../src/inpage.ts";
import { finding, RULES, RunError, SCENARIO_RULES } from "../src/rules.ts";

const box = (x: number, y: number, width = 100, height = 20): Box => ({ x, y, width, height });

// A link stop in a column, 40 px below the one before it. Its serial id is
// not its index, as in the page.
const stop = (index: number, over: Partial<Stop> = {}): Stop => ({
  index,
  id: 100 + index,
  kind: "element",
  hasFocus: true,
  target: `#s${index}`,
  role: "link",
  box: box(0, index * 40),
  previousBox: null,
  tabindex: null,
  tabbable: true,
  textField: false,
  hiddenAttribute: false,
  fixed: false,
  inDialog: false,
  ...over,
});

const walkOf = (stops: Stop[], events: WalkEvent[] = [], rtl = false): Walk => ({
  stops,
  events,
  presses: stops.length + 1,
  rtl,
});

// Each stop's previousBox is the box of the stop before it, as the walk reads it.
const chained = (stops: Stop[]): Stop[] =>
  stops.map((one, at) => ({ ...one, previousBox: stops[at - 1]?.box ?? null }));

const ctx = (primary: boolean): CheckContext => ({
  where: "/",
  lang: "nb",
  theme: "dark",
  primary,
});

test("a dropped focus is one house finding on the stop before it", () => {
  const walk = walkOf(
    [stop(1), stop(2, { role: "button" }), stop(3)],
    [
      { kind: "dropped", after: 2 },
      { kind: "dropped", after: 2 },
    ],
  );
  const findings = walkFindings(walk, "/");
  assert.deepEqual(
    findings.map((found) => [found.rule, found.label, found.target]),
    [["keyboard/focus-dropped", "house", "#s2"]],
  );
  assert.match(findings[0]?.message ?? "", /^After this button, the next Tab sent focus back/);
});

test("focus dropped before the first stop is a finding on the page itself", () => {
  const findings = walkFindings(walkOf([stop(1)], [{ kind: "dropped", after: 0 }]), "/");
  assert.deepEqual(
    findings.map((found) => found.target),
    ["body"],
  );
  assert.match(findings[0]?.message ?? "", /^The first Tab sent focus back/);
});

test("an element that lets go of focus as Tab reaches it gets the finding, not the stop before it", () => {
  const walk = walkOf(
    [stop(1), stop(2)],
    [{ kind: "dropped", after: 2, culprit: { target: "#blink", role: "button" } }],
  );
  const findings = walkFindings(walk, "/");
  assert.deepEqual(
    findings.map((found) => [found.rule, found.target]),
    [["keyboard/focus-dropped", "#blink"]],
  );
  assert.match(
    findings[0]?.message ?? "",
    /^This button let go of focus as soon as Tab reached it/,
  );
});

test("a stop is its element: a target seen before with a new id is a new stop", () => {
  const last = stop(2);
  // Serial id to place in walk.stops, as the walk keeps them.
  const seen = new Map([
    [101, 0],
    [102, 1],
  ]);
  // A row of a virtualized list that took the place and the selector of
  // the row before it.
  assert.deepEqual(stepOf(stop(3, { target: "#s2" }), last, seen, false), { kind: "new" });
  assert.deepEqual(stepOf(stop(3, { id: 102 }), last, seen, false), { kind: "held" });
  assert.deepEqual(stepOf(stop(3, { id: 102, kind: "frame" }), last, seen, true), {
    kind: "held",
  });
  assert.deepEqual(stepOf(stop(3, { id: 102 }), last, seen, true), { kind: "stuck" });
  assert.deepEqual(stepOf(stop(3, { id: 101, target: "#elsewhere" }), last, seen, false), {
    kind: "again",
    at: 0,
  });
  const body = { id: 0, kind: "body" as const, target: "body" };
  assert.deepEqual(stepOf(stop(3, { ...body, hasFocus: true }), last, seen, false), {
    kind: "dropped",
  });
  assert.deepEqual(stepOf(stop(3, { ...body, hasFocus: false }), last, seen, false), {
    kind: "left",
  });
});

test("a walk with no events and plain stops has no findings", () => {
  assert.deepEqual(walkFindings(walkOf(chained([stop(1), stop(2), stop(3)])), "/"), []);
});

test("the keyboard group runs the walk, the compare and the obscured read in every theme and the skip link and forced colors in the primary one", () => {
  const every = [
    "keyboard/focus-dropped",
    "keyboard/trap",
    "keyboard/positive-tabindex",
    "keyboard/invisible-stop",
    "keyboard/hidden-attribute",
    "keyboard/order",
    "focus/not-visible",
    "focus/faint",
    "focus/caret-only",
    "focus/obscured",
    "focus/partly-obscured",
  ];
  assert.deepEqual(keyboardRules(ctx(false)), every);
  assert.deepEqual(keyboardRules(ctx(true)), [
    ...every,
    "keyboard/skip-link",
    "focus/forced-colors",
  ]);
});

test("the keyboard group runs every keyboard and focus rule there is in the primary theme", () => {
  const all = Object.keys(RULES).filter(
    (rule) => /^(keyboard|focus)\//.test(rule) && !SCENARIO_RULES.includes(rule),
  );
  assert.deepEqual([...keyboardRules(ctx(true))].sort(), all.sort());
});

test("a stuck stop is a WCAG trap on that stop, and a cycle names its first stop", () => {
  const stuck = walkFindings(
    walkOf([stop(1), stop(2, { role: "text field" })], [{ kind: "trap", at: [2] }]),
    "/",
  );
  assert.deepEqual(
    stuck.map((found) => [found.rule, found.label, found.criterion, found.target]),
    [["keyboard/trap", "wcag", "2.1.2", "#s2"]],
  );
  assert.match(
    stuck[0]?.message ?? "",
    /^Focus gets stuck on this text field: it cancels the Tab key, and Shift\+Tab, Escape, Escape then Tab, ArrowDown, ArrowRight, ArrowUp, ArrowLeft all leave focus on it/,
  );
  const cycle = walkFindings(
    walkOf([stop(1), stop(2), stop(3)], [{ kind: "trap", at: [2, 3] }]),
    "/",
  );
  assert.deepEqual(
    cycle.map((found) => found.target),
    ["#s2"],
  );
  assert.match(cycle[0]?.message ?? "", /^Focus cycles through 2 stops from this link on/);
});

test("a way out by a key, a jump or a restart is no finding", () => {
  const walk = walkOf(chained([stop(0), stop(1), stop(2), stop(3), stop(4)]), [
    { kind: "restarted", after: 1 },
    { kind: "escaped", key: "Escape", at: [2] },
    { kind: "jumped", from: 3, to: "#s4" },
  ]);
  assert.deepEqual(walkFindings(walk, "/"), []);
});

test("a tabindex above 0 is a finding, and 0, -1 or none is not", () => {
  const walk = walkOf([
    stop(1, { tabindex: 3 }),
    stop(2, { tabindex: 0 }),
    stop(3, { tabindex: -1 }),
    stop(4),
  ]);
  const findings = walkFindings(walk, "/");
  assert.deepEqual(
    findings.map((found) => [found.rule, found.label, found.target]),
    [["keyboard/positive-tabindex", "house", "#s1"]],
  );
  assert.match(findings[0]?.message ?? "", /tabindex="3"/);
});

test("a stop with no box is an invisible stop", () => {
  const findings = walkFindings(walkOf([stop(1), stop(2, { box: null })]), "/");
  assert.deepEqual(
    findings.map((found) => [found.rule, found.label, found.target]),
    [["keyboard/invisible-stop", "house", "#s2"]],
  );
});

test("a stop under an overridden hidden attribute is a finding", () => {
  const findings = walkFindings(walkOf([stop(1, { hiddenAttribute: true })]), "/");
  assert.deepEqual(
    findings.map((found) => [found.rule, found.label, found.target]),
    [["keyboard/hidden-attribute", "house", "#s1"]],
  );
});

test("a stop the walk met twice is one finding per rule", () => {
  const twice = { target: "#again", tabindex: 2, hiddenAttribute: true };
  const walk = walkOf(
    [stop(1, twice), stop(2), stop(3, twice), stop(4)],
    [{ kind: "restarted", after: 2 }],
  );
  assert.deepEqual(
    walkFindings(walk, "/").map((found) => `${found.rule} ${found.target}`),
    ["keyboard/positive-tabindex #again", "keyboard/hidden-attribute #again"],
  );
});

test("order: wholly above and not to the right, or on the row and wholly left, is before", () => {
  const previous = box(200, 200);
  // Above and to the left, and above while overlapping it sideways.
  assert.equal(outOfOrder(previous, box(0, 100), false), true);
  assert.equal(outOfOrder(previous, box(250, 100), false), true);
  // Above and starting to its right: the top of a footer's next column.
  assert.equal(outOfOrder(previous, box(300, 100), false), false);
  // On the same row: wholly left warns, to the right does not.
  assert.equal(outOfOrder(previous, box(50, 205), false), true);
  assert.equal(outOfOrder(previous, box(350, 205), false), false);
  // Below, anywhere: the next line.
  assert.equal(outOfOrder(previous, box(0, 240), false), false);
  // Touching edges count: a box that ends where the previous starts is above.
  assert.equal(outOfOrder(previous, box(0, 180), false), true);
});

test("order is mirrored right to left", () => {
  const previous = box(200, 200);
  assert.equal(outOfOrder(previous, box(350, 100), true), true);
  assert.equal(outOfOrder(previous, box(0, 100), true), false);
  assert.equal(outOfOrder(previous, box(350, 205), true), true);
  assert.equal(outOfOrder(previous, box(50, 205), true), false);
});

test("an order finding is a warning on the later stop that names the one before it", () => {
  const stops = chained([stop(1, { box: box(200, 0) }), stop(2, { box: box(0, 0) })]);
  const findings = walkFindings(walkOf(stops), "/");
  assert.deepEqual(
    findings.map((found) => [found.rule, found.label, found.target]),
    [["keyboard/order", "warning", "#s2"]],
  );
  assert.match(
    findings[0]?.message ?? "",
    /comes after #s1 in the Tab order but sits above it or to its left/,
  );
});

test("order skips stop 0, fixed stops, stops with no box, and the stop after a restart, a key or a jump", () => {
  const left = box(0, 0);
  const right = box(200, 0);
  const pair = (first: Partial<Stop>, second: Partial<Stop>, events: WalkEvent[] = []) =>
    walkFindings(
      walkOf(
        chained([stop(1, { box: right, ...first }), stop(2, { box: left, ...second })]),
        events,
      ),
      "/",
    ).filter((found) => found.rule === "keyboard/order");
  assert.equal(pair({}, {}).length, 1);
  assert.deepEqual(pair({ fixed: true }, {}), []);
  assert.deepEqual(pair({}, { fixed: true }), []);
  assert.deepEqual(pair({}, { box: null }), []);
  assert.deepEqual(pair({}, {}, [{ kind: "restarted", after: 1 }]), []);
  assert.deepEqual(pair({}, {}, [{ kind: "escaped", key: "Escape", at: [1] }]), []);
  assert.deepEqual(pair({}, {}, [{ kind: "jumped", from: 1, to: "#s2" }]), []);
  // Stop 0 lies before the box it would be read after, so only the skip keeps
  // it quiet.
  const zero = chained([stop(0, { box: left }), stop(1, { box: right })]).map((one) =>
    one.index === 0 ? { ...one, previousBox: right } : one,
  );
  assert.equal(walkFindings(walkOf(zero), "/").filter((found) => found.target === "#s0").length, 0);
});

test("order skips a step to or from a positive tabindex, and still reports a jump back after it", () => {
  const left = box(0, 0);
  const right = box(200, 0);
  const order = (stops: Stop[]) =>
    walkFindings(walkOf(chained(stops)), "/")
      .filter((found) => found.rule === "keyboard/order")
      .map((found) => found.target);
  // Back to the positive one, and back from it.
  assert.deepEqual(order([stop(1, { box: right }), stop(2, { box: left, tabindex: 3 })]), []);
  assert.deepEqual(order([stop(1, { box: right, tabindex: 3 }), stop(2, { box: left })]), []);
  assert.deepEqual(
    order([
      stop(1, { box: box(400, 0), tabindex: 3 }),
      stop(2, { box: right }),
      stop(3, { box: left }),
    ]),
    ["#s3"],
  );
});

test("one finding per rule and element across both widths, naming the widths it failed at", () => {
  const trap = (message: string) => finding("keyboard/trap", "/", "#editor", message);
  const order = finding("keyboard/order", "/", "#s2", "Out of order.");
  const cover = finding("focus/obscured", "/", "#save", "Covered.");
  const merged = mergeWidths([trap("Stuck."), order], [trap("Stuck at 320."), cover]);
  assert.deepEqual(
    merged.map((found) => [found.rule, found.target, found.message]),
    [
      ["keyboard/trap", "#editor", "Stuck. (at 1280 px and at 320 px)"],
      ["keyboard/order", "#s2", "Out of order."],
      ["focus/obscured", "#save", "Covered. (at 320 px)"],
    ],
  );
});

// Stress test B2: a long page ends with a cause, not Playwright's timeout.
test("the time budget lets a walk go on until the test's timeout less the margin, then stops it with a cause", async () => {
  const budget = { started: 1000, timeout: 120_000 };
  const last = budget.started + budget.timeout - TIME_MARGIN;
  // The hook reads no page, so none is passed.
  assert.deepEqual(await budgetHook("/a", budget, () => last)(null as never, stop(40)), []);
  await assert.rejects(
    budgetHook("/a", budget, () => last + 1)(null as never, stop(40)),
    (error) => {
      assert.ok(error instanceof RunError);
      assert.equal(error.rule, "suite/walk-limit");
      assert.match(
        error.message,
        /^suite\/walk-limit: \/a: the keyboard check had walked 40 stops in this pass after 105\.0 s.* so it stopped here, on the link #s40\./,
      );
      return true;
    },
  );
});
