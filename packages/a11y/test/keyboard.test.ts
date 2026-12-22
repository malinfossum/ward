import assert from "node:assert/strict";
import { test } from "node:test";
import {
  keyboardRules,
  type Stop,
  stepOf,
  type Walk,
  type WalkEvent,
  walkFindings,
} from "../src/checks/keyboard.ts";
import type { CheckContext } from "../src/checks/types.ts";
import type { Box } from "../src/inpage.ts";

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
  textField: false,
  hiddenAttribute: false,
  fixed: false,
  inDialog: false,
  ...over,
});

const walkOf = (stops: Stop[], events: WalkEvent[] = []): Walk => ({
  stops,
  events,
  presses: stops.length + 1,
  width: 1280,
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

test("the keyboard group's rules are the same in every theme", () => {
  const walk = ["keyboard/focus-dropped", "keyboard/trap"];
  assert.deepEqual(keyboardRules(ctx(true)), walk);
  assert.deepEqual(keyboardRules(ctx(false)), walk);
});

test("a stuck stop is a WCAG trap on that stop, and a cycle names its first stop", () => {
  const tried = [
    "Shift+Tab",
    "Escape",
    "Escape+Tab",
    "ArrowDown",
    "ArrowRight",
    "ArrowUp",
    "ArrowLeft",
  ];
  const stuck = walkFindings(
    walkOf([stop(1), stop(2, { role: "text field" })], [{ kind: "trap", at: [2], tried }]),
    "/",
  );
  assert.deepEqual(
    stuck.map((found) => [found.rule, found.label, found.criterion, found.target]),
    [["keyboard/trap", "wcag", "2.1.2", "#s2"]],
  );
  assert.match(
    stuck[0]?.message ?? "",
    /^Focus gets stuck on this text field: it cancels the Tab key/,
  );
  const cycle = walkFindings(
    walkOf([stop(1), stop(2), stop(3)], [{ kind: "trap", at: [2, 3], tried }]),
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
