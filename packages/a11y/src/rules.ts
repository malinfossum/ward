import { AXE_RULES } from "./axeRules.ts";

export type Label = "wcag" | "house" | "warning";

export interface Finding {
  label: Label;
  rule: string;
  criterion?: string;
  where: string;
  target: string;
  message: string;
  help: string;
}

interface RuleDef {
  label: Label;
  criterion?: string;
  title: string;
}

const ROUTE_RULES = {
  "structure/main": { label: "house", title: "The page has a main landmark with content" },
  "structure/lang": {
    label: "wcag",
    criterion: "3.1.1",
    title: "The page says which language it is in, and it is the right one",
  },
  "structure/title-empty": { label: "wcag", criterion: "2.4.2", title: "The page has a title" },
  "structure/title-duplicate": { label: "house", title: "No two routes share a title" },
  "structure/one-h1": { label: "house", title: "The page has exactly one h1" },
  "structure/heading-order": { label: "house", title: "No heading level is skipped" },
  "structure/live-regions": {
    label: "house",
    title: "At most one status region and one alert region, both empty at load",
  },
  "motion/reduced": { label: "house", title: "Nothing moves when reduced motion is on" },
  "motion/long": { label: "warning", title: "No animation runs longer than 5 s or forever" },
  "forms/autocomplete": {
    label: "house",
    title: "Email, phone and password fields say what they ask for",
  },
  "forms/paste-blocked": { label: "house", title: "Password fields accept a paste" },
  "layout/reflow": {
    label: "wcag",
    criterion: "1.4.10",
    title: "Content reflows at 320 px without scrolling sideways or being cut off",
  },
  "layout/reflow-excepted": {
    label: "warning",
    title: "Content that may need two dimensions scrolls sideways or is cut off at 320 px",
  },
  "layout/text-spacing": {
    label: "wcag",
    criterion: "1.4.12",
    title: "No content is cut off with the WCAG text spacing applied",
  },
  "layout/target-44": {
    label: "house",
    title: "Every standalone target is at least 44 by 44 px at 320 px and at 1280 px",
  },
  "layout/zoom-200": {
    label: "warning",
    title: "No content is cut off at 640 by 360, the size of 1280 by 720 at 200 % zoom",
  },
  "layout/text-overlap": { label: "warning", title: "No two pieces of text overlap" },
  "keyboard/focus-dropped": {
    label: "house",
    title: "Focus never falls back to the page in the middle of the walk",
  },
  "keyboard/trap": { label: "wcag", criterion: "2.1.2", title: "Keyboard focus never gets stuck" },
  "keyboard/positive-tabindex": { label: "house", title: "No tab stop has a tabindex above 0" },
  "keyboard/invisible-stop": { label: "house", title: "Every tab stop renders a box" },
  "keyboard/hidden-attribute": {
    label: "house",
    title: "No tab stop sits under a hidden attribute that a display rule overrides",
  },
  "keyboard/order": { label: "warning", title: "Tab order follows the order on screen" },
  "keyboard/skip-link": { label: "house", title: "The skip link lands on its target" },
  "focus/not-visible": {
    label: "wcag",
    criterion: "2.4.7",
    title: "Every tab stop shows that it has focus",
  },
  "focus/faint": {
    label: "house",
    title: "The focus indicator is large enough and close to its element",
  },
  "focus/caret-only": {
    label: "house",
    title: "A text field shows more than the caret when it has focus",
  },
  "focus/forced-colors": { label: "house", title: "Focus stays visible in forced colors" },
  "focus/obscured": {
    label: "wcag",
    criterion: "2.4.11",
    title: "No focused element is hidden behind fixed or sticky content",
  },
  "focus/partly-obscured": {
    label: "house",
    title: "No focused element is partly covered by fixed or sticky content",
  },
} as const satisfies Record<string, RuleDef>;

// Rules only a scenario's helpers report. A route test never runs them, so a
// baseline entry that lists one on a route covers nothing.
const FROM_SCENARIOS = {
  "focus/on-body": { label: "house", title: "Focus is on an element when a scenario step ends" },
  "dialog/focus-in": { label: "house", title: "Focus moves into a dialog that opens" },
  "dialog/focus-escapes": { label: "house", title: "Tab stays inside an open dialog" },
  "dialog/escape": { label: "house", title: "Escape closes a dialog" },
  "dialog/focus-return": {
    label: "house",
    title: "Focus returns to the element that opened the dialog",
  },
  "route/focus": { label: "house", title: "A route change moves focus to the new page's heading" },
  "forms/error-unmarked": { label: "house", title: "A field with an error has aria-invalid" },
  "forms/error-unlinked": {
    label: "house",
    title: "A field with an error is tied to a text",
  },
  "forms/error-summary": {
    label: "house",
    title: "Focus lands on an error summary that links to each field with an error",
  },
  "announce/missing": {
    label: "wcag",
    criterion: "4.1.3",
    title: "A status message the page shows is announced",
  },
  "announce/silent": { label: "house", title: "Every action has an audible result" },
  "announce/unexpected": {
    label: "house",
    title: "Nothing is announced that is no status message",
  },
  "announce/repeated": { label: "house", title: "A message is announced once" },
  "announce/region-late": { label: "house", title: "A live region is there before it is used" },
  "announce/region-prefilled": {
    label: "house",
    title: "A live region is empty before its first message",
  },
  "announce/region-hidden": {
    label: "house",
    title: "A live region is exposed, and the same node, when its message comes",
  },
  "announce/rich-content": { label: "house", title: "A live region holds text only" },
  "announce/too-long": { label: "house", title: "A message is at most 150 characters" },
  "announce/assertive": {
    label: "house",
    title: "Only a message that must interrupt is assertive",
  },
  "announce/alert-injected": {
    label: "warning",
    title: "An alert comes into the page with its text already in it",
  },
  "announce/aria-extras": {
    label: "warning",
    title: "A live region uses aria-atomic, aria-busy or aria-relevant",
  },
  "announce/alert-plus-live": {
    label: "warning",
    title: 'role="alert" and aria-live sit on one element',
  },
  "announce/partial": {
    label: "warning",
    title: "A screen reader may read only the part of the message that changed",
  },
} as const satisfies Record<string, RuleDef>;

// Rule ids are part of the contract: every baseline entry in every repo names
// one. A renamed id is a major version.
export const RULES = { ...ROUTE_RULES, ...FROM_SCENARIOS };
export const SCENARIO_RULES: readonly string[] = Object.keys(FROM_SCENARIOS);

export type RuleId = keyof typeof RULES;

// The run could not check the page properly. These are errors, not findings,
// and cannot be listed in the baseline.
export const RUN_ERRORS = ["suite/not-found", "suite/not-ready", "suite/walk-limit"] as const;
export type RunErrorId = (typeof RUN_ERRORS)[number];

export class RunError extends Error {
  readonly rule: RunErrorId;

  constructor(rule: RunErrorId, message: string) {
    super(`${rule}: ${message}`);
    this.name = "RunError";
    this.rule = rule;
  }
}

const HELP_BASE = "https://github.com/malinfossum/ward/blob/main/packages/a11y/docs/rules.md";

// The anchor GitHub gives a heading that is the rule id: the slash drops out.
export function helpFor(rule: string): string {
  return `${HELP_BASE}#${rule.replaceAll("/", "")}`;
}

export function finding(rule: RuleId, where: string, target: string, message: string): Finding {
  const def: RuleDef = RULES[rule];
  return {
    label: def.label,
    rule,
    ...(def.criterion ? { criterion: def.criterion } : {}),
    where,
    target,
    message,
    help: helpFor(rule),
  };
}

export function canBaseline(rule: string): boolean {
  // An axe rule under the five WCAG tags can be listed. A best-practice rule is
  // a warning and an incomplete result (axe-review/) is a manual look, and
  // neither can.
  if (rule.startsWith("axe/")) return AXE_RULES.includes(rule.slice("axe/".length));
  if (!Object.hasOwn(RULES, rule)) return false;
  // Read through RuleDef, so the label is the wide type and not the union of
  // the labels RULES happens to hold.
  // Without a main the route's other checks do not run, so an entry for it would
  // hide every other defect on the route.
  if (rule === "structure/main") return false;
  const def: RuleDef = RULES[rule as RuleId];
  return def.label !== "warning";
}

export const plural = (count: number, word: string): string =>
  `${count} ${word}${count === 1 ? "" : "s"}`;

// Text from the page under test, or from a file a pull request controls, goes
// to the terminal on one line: a line that starts with :: is a workflow command,
// and so is ##[ anywhere in one. Control characters go too: some are whitespace
// to the runner and not to JavaScript, and an escape sequence drives a terminal.
// Split and trimmed piece by piece, so a long run of spaces costs linear time.
export function oneLine(text: string): string {
  const pieces = text.split(/[\p{Cc}\u2028\u2029]+/u).map((piece) => piece.trim());
  const flat = pieces
    .filter((piece) => piece !== "")
    .join(" ")
    .replaceAll("##[", "# #[");
  // The runner trims leading whitespace before it looks for ::, so text that
  // starts with it is split here, whatever indent a caller adds.
  return flat.startsWith("::") ? `: :${flat.slice(2)}` : flat;
}

// Rules that need every route, so they are decided after the run and not by
// one route test.
export const WHOLE_RUN_RULES: readonly string[] = ["structure/title-duplicate"];
