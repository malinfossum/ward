import assert from "node:assert/strict";
import { test } from "node:test";
import { canBaseline, finding, oneLine, RULES, RUN_ERRORS, RunError } from "../src/rules.ts";

test("a WCAG finding carries its criterion and a house rule carries none", () => {
  const lang = finding("structure/lang", "/about", "html", "No lang.");
  assert.deepEqual(lang, {
    label: "wcag",
    rule: "structure/lang",
    criterion: "3.1.1",
    where: "/about",
    target: "html",
    message: "No lang.",
    help: "https://github.com/malinfossum/ward/blob/main/packages/a11y/docs/rules.md#structurelang",
  });
  const h1 = finding("structure/one-h1", "/", "html", "No h1.");
  assert.equal(h1.label, "house");
  assert.equal("criterion" in h1, false);
});

test("every WCAG rule names a criterion and no other rule does", () => {
  for (const [id, rule] of Object.entries(RULES)) {
    assert.equal("criterion" in rule, rule.label === "wcag", id);
    assert.match(id, /^[a-z]+\/[a-z0-9-]+$/, id);
  }
});

test("only WCAG and house rules can be listed in the baseline", () => {
  assert.equal(canBaseline("structure/lang"), true);
  assert.equal(canBaseline("structure/one-h1"), true);
  assert.equal(canBaseline("suite/not-found"), false);
  assert.equal(canBaseline("structure/renamed"), false);
  assert.equal(canBaseline("toString"), false);
});

test("a run error names its rule in the message", () => {
  const error = new RunError("suite/not-ready", "the page changed");
  assert.equal(error.rule, "suite/not-ready");
  assert.equal(error.message, "suite/not-ready: the page changed");
  assert.deepEqual([...RUN_ERRORS], ["suite/not-found", "suite/not-ready", "suite/walk-limit"]);
  assert.equal(canBaseline("suite/walk-limit"), false);
});

test("oneLine never returns text that starts with a workflow command", () => {
  assert.equal(oneLine("::error::x"), ": :error::x");
  assert.equal(oneLine("\n::error::x"), ": :error::x");
  assert.equal(oneLine("  \r\n  ::error::x"), ": :error::x");
  assert.equal(oneLine("a ::error::x"), "a ::error::x");
  assert.equal(oneLine(": ::x"), ": ::x");
});

test("oneLine folds every kind of line break into one space", () => {
  assert.equal(oneLine("a\r\n::error::b\n\nc d"), "a ::error::b c d");
});

test("the duplicate-title rule is a house rule that can be listed", () => {
  assert.equal(RULES["structure/title-duplicate"].label, "house");
  assert.equal(canBaseline("structure/title-duplicate"), true);
});

test("an axe rule under the five tags can be listed, a warning or a review never", () => {
  assert.equal(canBaseline("axe/image-alt"), true);
  assert.equal(canBaseline("axe/color-contrast"), true);
  assert.equal(canBaseline("axe/target-size"), true);
  assert.equal(canBaseline("axe/region"), false);
  assert.equal(canBaseline("axe/heading-order"), false);
  assert.equal(canBaseline("axe/p-as-heading"), false);
  assert.equal(canBaseline("axe/no-such-rule"), false);
  assert.equal(canBaseline("axe-review/color-contrast"), false);
  assert.equal(canBaseline("axe/"), false);
});

test("motion/reduced is a house rule that can be listed, and motion/long is a warning that cannot", () => {
  assert.equal(RULES["motion/reduced"].label, "house");
  assert.equal(canBaseline("motion/reduced"), true);
  assert.equal(RULES["motion/long"].label, "warning");
  assert.equal(canBaseline("motion/long"), false);
});

test("both form rules are house rules that can be listed", () => {
  for (const rule of ["forms/autocomplete", "forms/paste-blocked"] as const) {
    assert.equal(RULES[rule].label, "house", rule);
    assert.equal(canBaseline(rule), true, rule);
  }
});

test("keyboard/focus-dropped is a house rule that can be listed", () => {
  assert.equal(RULES["keyboard/focus-dropped"].label, "house");
  assert.equal(canBaseline("keyboard/focus-dropped"), true);
});

test("keyboard/trap is WCAG 2.1.2 and can be listed", () => {
  assert.equal(RULES["keyboard/trap"].label, "wcag");
  assert.equal(RULES["keyboard/trap"].criterion, "2.1.2");
  assert.equal(canBaseline("keyboard/trap"), true);
});

test("the per-stop keyboard rules are house rules, and keyboard/order is a warning that cannot be listed", () => {
  for (const rule of [
    "keyboard/positive-tabindex",
    "keyboard/invisible-stop",
    "keyboard/hidden-attribute",
  ] as const) {
    assert.equal(RULES[rule].label, "house", rule);
    assert.equal(canBaseline(rule), true, rule);
  }
  assert.equal(RULES["keyboard/order"].label, "warning");
  assert.equal(canBaseline("keyboard/order"), false);
});

test("keyboard/skip-link is a house rule that can be listed", () => {
  assert.equal(RULES["keyboard/skip-link"].label, "house");
  assert.equal(canBaseline("keyboard/skip-link"), true);
});

test("focus/not-visible is WCAG 2.4.7, and faint and caret-only are house rules, all listable", () => {
  assert.equal(RULES["focus/not-visible"].label, "wcag");
  assert.equal(RULES["focus/not-visible"].criterion, "2.4.7");
  for (const rule of ["focus/faint", "focus/caret-only"] as const) {
    assert.equal(RULES[rule].label, "house", rule);
  }
  for (const rule of ["focus/not-visible", "focus/faint", "focus/caret-only"]) {
    assert.equal(canBaseline(rule), true, rule);
  }
});

test("focus/forced-colors is a house rule that can be listed", () => {
  assert.equal(RULES["focus/forced-colors"].label, "house");
  assert.equal(canBaseline("focus/forced-colors"), true);
});

test("focus/obscured is WCAG 2.4.11 and focus/partly-obscured a house rule, both listable", () => {
  assert.equal(RULES["focus/obscured"].label, "wcag");
  assert.equal(RULES["focus/obscured"].criterion, "2.4.11");
  assert.equal(RULES["focus/partly-obscured"].label, "house");
  assert.equal(canBaseline("focus/obscured"), true);
  assert.equal(canBaseline("focus/partly-obscured"), true);
});

test("oneLine leaves no command the runner reads inside a line", () => {
  // The runner finds ##[ anywhere in a line, not only at its start.
  assert.equal(oneLine("a ##[warning]x"), "a # #[warning]x");
  assert.equal(oneLine("###[error]x"), "## #[error]x");
});

test("oneLine drops control characters, so none hides a command or reaches the terminal", () => {
  // .NET trims these before it looks for ::, and JavaScript's trim does not.
  for (const code of [0x85, 0x1c, 0x1d, 0x1e, 0x1f]) {
    assert.equal(oneLine(`${String.fromCharCode(code)}::error::x`), ": :error::x");
  }
  assert.equal(oneLine("a\u001b[2Jb\u0007"), "a [2Jb");
});

test("oneLine takes a long run of spaces in linear time", () => {
  const started = performance.now();
  oneLine(`${"\u00a0".repeat(300_000)}x`);
  assert.ok(performance.now() - started < 1000);
});

test("a missing main cannot be listed, since the route's other checks do not run without one", () => {
  assert.equal(canBaseline("structure/main"), false);
});
