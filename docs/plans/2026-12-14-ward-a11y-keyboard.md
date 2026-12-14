# Ward a11y package, Plan 3 of 5: the keyboard walk and the focus checks

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Execution:** subagent-driven (locked for Ward). A fresh implementer per task, a fresh reviewer per task, then one whole-branch review before the pull request.

**Goal:** every route test walks the page with the Tab key, at 1280 px in every theme and at 320 px and in forced colors in the primary theme, and fails on keyboard traps, dropped focus, stops with no visible focus and focused elements hidden behind fixed content, each rule with a fixture page that fails with exactly that rule and one that passes clean. The Plan 2 leftovers on the run path are fixed on the way.

**Architecture:** the walk lives in `src/checks/keyboard.ts`: it presses Tab, waits one macrotask, reads the focused element through the in-page helpers, and hands each stop to hooks that run while the stop still holds focus. The pixel compare lives in `src/checks/focus.ts` (`pixelmatch` and `pngjs`, both new): two clipped captures per stop, focused and blurred, and one exact whole-viewport pair for a stop under the threshold. The obscured read is an in-page helper (nine `elementFromPoint` samples and the cover's computed background). The group joins `CHECKS` between axe and layout as `keyboard`, runs in every theme, resizes the page (its 320 px walk), and tells the route test when it changed the page on purpose so the last tab-stop count is taken again.

**Tech Stack:** TypeScript 6.0.3 built by `tsc` alone to ESM, Node 26, `node:test`, `@playwright/test` 1.65.2 (peer `>=1.65.0 <2`), `axe-core` and `@axe-core/playwright` 4.14.1, `pixelmatch` 8.0.0 and `pngjs` (new, exact, version in "What this plan installs"), Biome 2.6.9.

**Spec:** `docs/specs/2026-12-01-a11y-package-design.md`. Read § Page-level checks, § Keyboard, § Testing the package and § Not proven yet before Task 1. Plans 1 and 2 are built and merged (ward#78, ward#79 at `a3443ed`). Plan 2's "What Plan 2 leaves for the later plans" and the Review section of the ward#79 pull request body are the starting point here.

## The five plans

| Plan | Holds |
|---|---|
| 1 | package skeleton, rule list, baseline, report text, config, route tests, structure checks, whole-run checks, reporter, consumer fixture, Ward's gate (merged, ward#78) |
| 2 | axe, motion, forms, layout (merged, ward#79) |
| **3, this one** | keyboard walk, focus compare, forced colors, focus obscured, `suite/walk-limit`; the Linux measurements came first |
| 4 | the recorder and the scenario helpers |
| 5 | README, status table, manual checklist, first publish, `publish-a11y.yml`, Dependabot groups, Varde and the `web-react-ts` scaffold in `strict`, `1.0.0` |

## Global Constraints

Copied from the spec:

- "A real Tab walk from the top of the page to the end. The initial focus is recorded as stop 0, since an open modal starts focused. One macrotask settles after each press, so a handler that moves focus in a `setTimeout(0)` is seen."
- "`<body>` focused with `document.hasFocus()` false means the walk left the page and is complete. `<body>` with `hasFocus()` true means focus was dropped. The same element twice with the Tab press `defaultPrevented` means stuck. A stop revisited before the end means a cycle."
- "the walk then tries Shift+Tab, Escape and the arrow keys. If one of them moves focus out of the cycle, the walk goes on from there and nothing is reported. ... Only when all of them fail is it `keyboard/trap`."
- "While focus is inside an iframe, the page's active element stays the `<iframe>` on every press. The walk counts that as one stop and keeps pressing until focus leaves the frame. ... a frame that never lets go ends in `suite/walk-limit`."
- "The config sets a test timeout of 120 s per route, and a walk stops after 500 Tab presses and fails as `suite/walk-limit`." (Both numbers are checked against the Linux run in "Measured on Linux" below.)
- The table "No full cross product": keyboard walk and focus compare at 1280 px in every theme; focus compare in forced colors and the keyboard walk at 320 px (no compare) in the primary theme only.
- "Order inside a route test: motion, structure, axe, keyboard, layout, forms."
- The focus compare: "Press Tab, capture, `el.blur()`, capture, `el.focus({ preventScroll: true })`." "Captures are `page.screenshot({ clip })` around the element with a margin." "animations disabled, caret hidden, the mouse never moved, the selection collapsed ..., `--disable-lcd-text`." "A stop is flagged under 30 changed pixels. ... The margin is 8 px and widens to 32 px when the count is 0." "Nothing is compared against a stored image." "A flagged stop gets one more pair of captures, of the whole viewport, compared exactly with no threshold. No differing pixel anywhere is `focus/not-visible` ... Any difference makes it `focus/faint`."
- Forced colors: "captures use `page.screenshot({ clip })` only; `emulateMedia` is applied again before every capture; a sentinel element's computed system color is checked before a capture is trusted." "Pixels on the element's own border band are masked out before counting."
- Focus obscured: "Nine sample points per focused element (center, corners, edge midpoints) read with `elementFromPoint`." "the WCAG label needs an opaque background on the covering element or one of its ancestors up to the fixed or sticky box." "a cookie banner over a focused element fails."
- "`suite/not-found`, `suite/not-ready` and `suite/walk-limit` ... are errors, not findings, and cannot be listed in the baseline."
- "A rule carries the `WCAG` label only when a page that conforms to the criterion cannot trip it." "A report never presents a house rule as a WCAG failure."
- "A finding is one shape everywhere: `label`, `rule`, `criterion` (for `wcag`), `where`, `target`, `message`, and `help`." "`checks/*`: one file per check group; each returns findings and never throws on a finding."
- "One entry covers one element." "`target` is matched as an exact string."
- "Every check has a fixture page that must fail with exactly its rule and a clean one that must pass." The guard list includes "`suite/walk-limit`".
- "Plan 3 reads `pixelmatch` and `pngjs` before it installs them." (Plan 1)

Mine, for every task (unchanged from Plan 2 unless marked new):

- No em dashes anywhere: code, comments, docs, commit messages, the PR body. Rewrite the sentence instead. US spelling. First person in docs and comments ("my rule"), never "the user".
- Commits are authored as the repo's configured git user. Never a `Co-Authored-By` trailer or any AI attribution. Stage explicit paths only, never `git add -A` or `git commit -a`. Commit after every task.
- **New:** work happens on branch `feat/a11y-keyboard`, cut from `main` at `a3443ed`. This plan is committed on it first. Never switch branches inside a task.
- `packages/a11y/package.json` keeps `"private": true`. Nothing is published, tagged, released or merged here.
- Every dependency is pinned to an exact version. Install nothing this plan does not name.
- The package's source is erasable TypeScript only (no `enum`, no parameter properties, no namespaces), and relative imports end in `.ts`.
- Scripts start processes as argument arrays, never shell strings. A failing script sets `process.exitCode = 1`.
- The Bash tool collapses a doubled backslash and eats backticks in heredocs, `node -e` and `sed` replacements. Write every file that holds a regular expression or a backslash with the Write or Edit tool.
- An invisible character is written as its escape, never as the character itself. After any task that touches `src/rules.ts`, `src/inpage.ts` or a test that holds such a character, run `LC_ALL=C.UTF-8 grep -rnP "[\x{FEFF}\x{2028}\x{2029}\x{00A0}]" packages/a11y/src packages/a11y/test packages/a11y/e2e` and expect no output.
- Biome formats at 100 columns. After writing code, run `npx biome check --write <the files you touched>` in `packages/a11y`, then `npm run lint` there.
- At the end of every task, in `packages/a11y`: `npm run lint`, `npm run typecheck`, `npm test` and `npm run test:e2e` are green, and `npm run test:a11y` is green for every task that touches `src/` outside `src/checks/` or wires a group into `CHECKS`. In the Ward root: `npm run lint` and `npm test` are green. Test totals are stated as "previous count + N" and read off the run, never invented.
- Text that comes from the page under test never reaches the terminal, an annotation or the summary with a line break in it.
- A function that runs inside the page is sent as text, so it uses nothing from outside its own braces. The shared in-page helpers live in `pageHelpers()` in `src/inpage.ts` and are reached as `globalThis.__wardA11y`. Every target string comes from its `selector()`.
- A check that changes the page (viewport, emulated media, focus, scroll, the URL hash) puts it back before it returns, in a `finally`, and settles after putting it back.
- One finding per element per rule in a route test. When a check sees the same element fail one rule twice (two widths, two passes), it reports it once and names both in the message.
- **New:** the mouse is never moved by the keyboard group, and the group never clicks. Keys only.

## What this plan installs

My review of this plan is the yes for these, and nothing else is installed:

- In `packages/a11y`, as `dependencies` (exact): `pixelmatch` 8.0.0 (ISC) and `pngjs` at the version in "Measured on Linux" (MIT). The pre-plan spike read both published packages for install scripts and network calls (result in "Measured on Linux"). Task 7 reads the installed copies again before anything runs them and stops on any network call. Plan 5 still does the full read of all five dependencies before the first install in a consumer repo.

## Measured on Linux (pre-plan spike, ubuntu-latest)

FILLED FROM THE SPIKE RUN BEFORE THIS PLAN IS COMMITTED.

## Review Focus

Each line is an input the spec implies but does not spell out as a test, with the behavior a reasonable person expects, most likely first. The test that pins it is in the named task.

1. **A page that opens with a modal or a cookie dialog holding focus**, which Escape closes. Expected: no `keyboard/trap` and no `keyboard/focus-dropped`; the walk starts over from the top after Escape, the page's own stops are all walked, and the route does not fail as `suite/not-ready` because the walk closed the dialog. Pinned in Task 4.
2. **A roving-tabindex widget** (a tablist or toolbar where one item has `tabindex="0"` and arrows move between items). Expected: one stop for the widget, no trap, and the next Tab leaves it. Pinned in Task 3.
3. **A single-page app with a hash router** (`<a href="#/about">`) and a skip link `href="#main"`. Expected: the skip-link probe changes no route, puts the hash and the scroll back, and the URL check after the group passes. Pinned in Task 6.
4. **A sticky header that covers the focused element after the browser scrolls it into view**, on a page with no `scroll-padding-top`. Expected: `focus/obscured` or `focus/partly-obscured` on the stops it covers, and nothing once the page sets `scroll-padding-top` to the header's height. Pinned in Task 9.
5. **A focused element at the edge of the viewport or partly outside it** (the last link in a horizontal scroller, an element whose margin box crosses the page edge). Expected: the capture clip is clamped to the viewport, the compare runs, and the check never errors on a clip outside the page. Pinned in Task 7.

## Reference facts (verified 14.12.2026)

- `main` is at `a3443ed` (ward#79 merged 11.12.2026). Task 1 Step 0 runs every suite once and records the totals; later tasks state theirs as that count plus N.
- `ward-a11y / node` took 8 min 27 s on `ubuntu-latest` in the merge run 48858163697, before any walk. Ward's node job has 30 minutes for the whole contract.
- From the code (read 14.12.2026): `runCheck` in `src/route.ts` wraps every error from a group in a plain `Error` with `cause`, so a `RunError` thrown inside a group loses its rule today. `rulesOf(group)` in `src/route.ts` lists the `RULES` ids that start with `<group>/`, so `focus/*` ids need the group's own `rules`. `nextFrames` is in `src/inpage.ts`, not in `motion.ts`. `measureTargets` in `src/checks/layout.ts` reads the element's own `opacity` only; `outOfSight(el)` in `pageHelpers()` already reads the ancestors. `forms.ts` accepts any `autocomplete` attribute, `""` and `"on"` included. `recordFile` in `src/records.ts` hashes project and route only. `routeOfUrl` reads the pathname only, so a changed hash never changes the route. `scripts/consumer.mjs` checks port 4173 once before each variant and fails the variant when it is taken.
- The pull request ward#79 named these for Plan 3 (its Review section), and my calls of 14.12.2026 put them in: the port wait in `scripts/consumer.mjs`; `assertStillReady` blaming the resize for a change a late fetch made; a client redirect that lands during a check group; the record file shared by parallel `--repeat-each` runs; the settle chain; targets inside an opacity-0 ancestor; the LOSS wording ("text" for any content); `forms/autocomplete` accepting `""` and `"on"`; the `cause` printed with raw line breaks. Plan 5 keeps: moving `Reasons` into `rules.ts`, unifying the three "matches more than one finding" sentences, memoized ancestor walks, `findOverlaps` clipping both axes, settle's `getAnimations()` skipping shadow roots.

## My calls while writing (tell me on review)

Her calls of 14.12.2026 are marked **(hers)**; the rest are mine.

1. **(hers) The walk at 320 px checks every walk rule but the pixel compare:** trap, focus-dropped, positive-tabindex, invisible-stop, hidden-attribute, obscured, partly-obscured and order. A finding with the same rule and target at both widths is one finding whose message names both widths.
2. **(hers) A component that only Shift+Tab leaves is not a trap,** as WCAG 2.1.2 reads. The walk focuses the first focusable element after it in DOM order and goes on, so the stops after it are still checked. The jump is written to the test's log.
3. **(hers) Linux numbers came from a throwaway spike workflow** on `spike/linux-measure`, deleted after this plan recorded them.
4. **`keyboard/order`, "clearly above or before":** a stop warns when its box lies wholly above the previous stop's box and does not start to its right, or overlaps it vertically and lies wholly to its left. Mirrored when the document's direction is `rtl`. A footer's next column (up and to the right) does not warn. Stops that are fixed or sticky, stop 0, and the stop after a jump or a restart are skipped.
5. **The skip-link probe runs once, after the walk at 1280 px, in the primary theme only,** and only when the first stop is a link whose `href` is `#id` and an element with that id exists. It presses Enter, then Tab, then puts the hash back with `history.replaceState` and the scroll position back. A hash router never sees a navigation.
6. **A modal that opens with the page:** when Escape closes it and focus lands on `<body>` with `hasFocus()` true, the walk starts over from the top of the page. That is a restart, not `keyboard/focus-dropped`.
7. **The group tells the route test when it changed the page on purpose.** Escape or an arrow key may close a dialog or move a widget, which changes the tab-stop count the route test compares at the end. `CheckContext` gains `changedPage?: boolean`; the keyboard group sets it when it pressed anything but Tab, and the route test then counts the tab stops again after the group, so layout and forms compare against the page the walk left.
8. **`runCheck` passes a `RunError` through unwrapped,** so `suite/walk-limit` (and any other run error from inside a group) keeps its rule and stays a run error. Other errors are still wrapped with the group and the route.
9. **The forced-colors compare is a second walk at 1280 px in the primary theme.** Obscured runs on the 1280 px walks and the 320 px walk, not in forced colors. The skip-link probe runs on the first 1280 px walk only.
10. **`caret-only` covers inputs that take text, `textarea` and `contenteditable`.** With the caret hidden, such a field under 30 changed pixels is `focus/caret-only`, never `focus/not-visible`.
11. **The record file is kept per repeat,** keyed by project, route and `testInfo.repeatEachIndex`. The whole-run checks read every repeat for the guard and merge repeats of one route in one project for the rest (one title, the union of what ran and what matched).
12. **If the Linux run in Task 11 projects past 20 of the node job's 30 minutes,** the task stops and reports both numbers instead of lowering the limits.

## File map

Everything is under `packages/a11y/` unless the path starts elsewhere.

| Path | Task | What |
|---|---|---|
| `scripts/consumer.mjs` | 1 | waits for port 4173 instead of failing at once |
| `src/records.ts`, `src/wholeRun.ts`, `src/fixture.ts` | 1 | one record per repeat; the whole-run checks merge repeats |
| `src/route.ts` | 1, 3, 10 | `cause` on one line; `RunError` passes through; the URL check after every group; `keyboard` joins `CHECKS`; `changedPage`; the resize list |
| `src/checks/layout.ts`, `src/checks/forms.ts` | 2, 10 | opacity-0 ancestors, LOSS wording, `autocomplete` `""` and `"on"`; the settle chain |
| `src/rules.ts` | 3 to 9 | the new rules; `suite/walk-limit` |
| `src/checks/types.ts` | 3 | `changedPage` |
| `src/inpage.ts` | 3, 5, 9 | the stop read, the per-stop facts, the cover read |
| `src/checks/keyboard.ts` | 3 to 6, 9, 10 | the walk, the walk rules, the skip-link probe, the obscured findings, the widths |
| `src/checks/focus.ts` | 7, 8 | the pixel compare and the forced-colors pass |
| `test/*.test.ts` | every task | unit tests |
| `e2e/keyboard.spec.ts`, `e2e/focus.spec.ts`, `e2e/carry.spec.ts` | 3 to 10 | the fixture suite |
| `fixtures/site/keyboard/**`, `fixtures/site/focus/**` | 3 to 9 | one failing and one passing page per rule |
| `fixtures/variants.mjs`, `fixtures/consumer/**` | 1, 11 | new consumer variants |
| `test/meta.test.ts` | 3 to 9 | new rules, the `suite/walk-limit` guard |
| `docs/specs/2026-12-01-a11y-package-design.md` | 2, 11 | the autocomplete row; the Keyboard section and Not proven yet updated from the Linux numbers |

## The tasks

| Task | Deliverable |
|---|---|
| 1 | The run path: the port wait, one record per repeat, the `cause` on one line |
| 2 | Plan 2 minors: opacity-0 ancestors in target-44, the LOSS wording, `autocomplete` `""` and `"on"` |
| 3 | The walk: Tab, one macrotask, stop reads, the end of the walk, iframes, `keyboard/focus-dropped`, `suite/walk-limit`; the group in `CHECKS` at 1280 px; `RunError` through `runCheck`; the URL check after every group |
| 4 | Traps: stuck and cycling, the escape keys, the back-only jump, the modal restart, `keyboard/trap`, `changedPage` |
| 5 | The per-stop rules: `keyboard/positive-tabindex`, `keyboard/invisible-stop`, `keyboard/hidden-attribute`, `keyboard/order` |
| 6 | The skip-link probe: `keyboard/skip-link` |
| 7 | The focus compare: install and read `pixelmatch` and `pngjs`; `focus/not-visible`, `focus/faint`, `focus/caret-only` |
| 8 | Forced colors: `focus/forced-colors` |
| 9 | Focus obscured: `focus/obscured`, `focus/partly-obscured` |
| 10 | The walk at 320 px, one finding across widths, the rules per theme, the resize list in `assertStillReady`, the settle chain |
| 11 | The consumer fixture, the Linux run in CI against the limits, the spec lines |

Each task's interfaces are in its own **Interfaces** block, which is the source of truth. The names below are the contract between tasks; a task that needs to change one says so in its block and every later task follows it.

- `src/rules.ts` (Tasks 3 to 9) adds, each with the task that first reports it:
  - `"keyboard/focus-dropped"`: house, "Focus never falls back to the page in the middle of the walk" (3)
  - `"keyboard/trap"`: wcag 2.1.2, "Keyboard focus never gets stuck" (4)
  - `"keyboard/positive-tabindex"`: house, "No tab stop has a tabindex above 0" (5)
  - `"keyboard/invisible-stop"`: house, "Every tab stop renders a box" (5)
  - `"keyboard/hidden-attribute"`: house, "No tab stop sits under a hidden attribute that a display rule overrides" (5)
  - `"keyboard/order"`: warning, "Tab order follows the order on screen" (5)
  - `"keyboard/skip-link"`: house, "The skip link lands on its target" (6)
  - `"focus/not-visible"`: wcag 2.4.7, "Every tab stop shows that it has focus" (7)
  - `"focus/faint"`: house, "The focus indicator is large enough and close to its element" (7)
  - `"focus/caret-only"`: house, "A text field shows more than the caret when it has focus" (7)
  - `"focus/forced-colors"`: house, "Focus stays visible in forced colors" (8)
  - `"focus/obscured"`: wcag 2.4.11, "No focused element is hidden behind fixed or sticky content" (9)
  - `"focus/partly-obscured"`: house, "No focused element is partly covered by fixed or sticky content" (9)
  - `RUN_ERRORS` gains `"suite/walk-limit"` (3).
- `src/checks/types.ts` (Task 4): `CheckContext` gains `changedPage?: boolean`, set by a group that changed the page on purpose.
- `src/route.ts`:
  - `runCheck` rethrows a `RunError` as it is (3).
  - After every group, the route test compares `routeOfUrl(page.url())` with `where` and throws a plain `Error` (through `oneLine`) that names the group and the URL it landed on (3).
  - `Check.rules` becomes `readonly string[] | ((ctx: CheckContext) => readonly string[])` (10; Task 3 uses the array form with every id it reports so far).
  - The entry `{ name: "keyboard", everyTheme: true, resizes: true, rules: keyboardRules, run: checkKeyboard }` sits between axe and layout (3 adds it without `resizes`; 10 adds `resizes` and the function form of `rules`).
  - `assertStillReady(page, stops, route, hasReady, resizes)` takes `resizes: { group: string; before: number; after: number }[]` and blames the first group whose count changed across its resize, naming the group, its widths, and late content as the other cause (10).
- `src/inpage.ts` `pageHelpers()` gains (reached as `globalThis.__wardA11y`):
  - `readStop(): StopRead` (3): the focused element as the walk sees it; `interface StopRead { kind: "element" | "body" | "frame"; hasFocus: boolean; target: string; box: Box | null; tabindex: number | null; textField: boolean; hiddenAttribute: boolean; fixed: boolean; inDialog: boolean }` with `interface Box { x: number; y: number; width: number; height: number }` in viewport coordinates. `target` is `selector(el)`, or `"body"`. Task 5 fills `tabindex`, `hiddenAttribute` and `fixed`; Task 3 sets them to `null`, `false`, `false`.
  - `nextInDomOrder(after: string): string | null` (4): the target of the first focusable element after the element `after` names that is not inside it, or null.
  - `coverOf(): Cover` (9): `interface Cover { covered: number; opaque: boolean; by: string | null }`, the nine samples for the focused element: how many hit fixed or sticky content outside it, whether every covering chain has an opaque background up to the fixed or sticky box, and the cover's target.
- `src/checks/keyboard.ts`:
  - `WALK_LIMIT` (3): the press cap, from "Measured on Linux".
  - `interface Stop extends StopRead { index: number }` (3). Stop 0 is the focus at load, recorded only when it is an element.
  - `type WalkEvent = { kind: "dropped"; after: number } | { kind: "trap"; at: number[]; tried: string[] } | { kind: "escaped"; key: string; at: number[] } | { kind: "jumped"; from: number; to: string } | { kind: "restarted"; after: number }` (3 has `dropped`; 4 adds the rest).
  - `interface Walk { stops: Stop[]; events: WalkEvent[]; presses: number; width: number }` (3).
  - `type StopHook = (page: Page, stop: Stop) => Promise<Finding[]>` (3): runs while the stop holds focus, after the stop is read.
  - `walkPage(page: Page, where: string, hooks?: StopHook[]): Promise<{ walk: Walk; findings: Finding[] }>` (3): throws `RunError("suite/walk-limit", ...)` at `WALK_LIMIT` presses; `findings` are what the hooks returned.
  - `walkFindings(walk: Walk, where: string): Finding[]` (3 for dropped; 4 trap; 5 the per-stop rules and order).
  - `skipLinkFindings(page: Page, walk: Walk, where: string): Promise<Finding[]>` (6).
  - `obscuredHook(where: string): StopHook` (9).
  - `mergeWidths(wide: Finding[], narrow: Finding[]): Finding[]` (10): one finding per rule and target; a pair becomes one finding whose message ends "(at 1280 px and at 320 px)".
  - `keyboardRules(ctx: CheckContext): readonly string[]` (3, widened by every later task): the ids the group runs in that theme.
  - `checkKeyboard(page: Page, ctx: CheckContext): Promise<Finding[]>` (3, grown by every later task). Its final order in the primary theme: the walk at 1280 px with the compare and obscured hooks, the skip-link probe, the forced-colors walk with its hook, the walk at 320 px with the obscured hook; in other themes, the walk at 1280 px with the compare and obscured hooks.
- `src/checks/focus.ts`:
  - `CHANGED_MIN = 30`, `MARGIN = 8`, `WIDE_MARGIN = 32` (7), adjusted only by "Measured on Linux".
  - `prepareCaptures(page: Page): Promise<() => Promise<void>>` (7): hides the caret and collapses the selection for the walk; returns the restore.
  - `changedPixels(page: Page, box: Box, margin: number, mask?: Box): Promise<number>` (7; `mask` from 8): capture the clip, blur the active element, capture, focus it again with `preventScroll`, count differing pixels.
  - `viewportChanged(page: Page): Promise<boolean>` (7): the exact whole-viewport pair.
  - `compareHook(where: string): StopHook` (7): `focus/not-visible`, `focus/faint`, `focus/caret-only`.
  - `forcedColorsHook(where: string): StopHook` and `withForcedColors<T>(page: Page, run: () => Promise<T>): Promise<T>` (8).
- `src/records.ts` (Task 1): `recordFile(configDir, project, where, repeat)`; `RunRecord.repeat: number`; `writeRecord` and `updateRecord` take the repeat.
- `scripts/consumer.mjs` (Task 1): `waitForPort(deadlineMs)` polls every 250 ms for up to 15 s before each variant, then fails the variant naming the holder as today.

---

TASKS FOLLOW.
