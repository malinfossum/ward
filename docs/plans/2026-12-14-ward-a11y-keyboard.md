# Ward a11y package, Plan 3 of 5: the keyboard walk and the focus checks

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Execution:** subagent-driven (locked for Ward). A fresh implementer per task, a fresh reviewer per task, then one whole-branch review before the pull request.

**Goal:** every route test walks the page with the Tab key, at 1280 px in every theme and at 320 px and in forced colors in the primary theme, and fails on keyboard traps, dropped focus, stops with no visible focus and focused elements hidden behind fixed content, each rule with a fixture page that fails with exactly that rule and one that passes clean. The Plan 2 leftovers on the run path are fixed on the way.

**Architecture:** the walk lives in `src/checks/keyboard.ts`: it presses Tab, waits one macrotask, reads the focused element through the in-page helpers, and hands each stop to hooks that run while the stop still holds focus. The pixel compare lives in `src/checks/focus.ts` (`pixelmatch` and `pngjs`, both new): two clipped captures per stop, focused and blurred, and one exact whole-viewport pair for a stop under the threshold. The obscured read is an in-page helper (nine `elementFromPoint` samples and the cover's computed background). The group joins `CHECKS` between axe and layout as `keyboard`, runs in every theme, resizes the page (its 320 px walk), and tells the route test when it changed the page on purpose so the route test loads the route again before the next walk and the next group.

**Tech Stack:** TypeScript 6.0.3 built by `tsc` alone to ESM, Node 26, `node:test`, `@playwright/test` 1.65.2 (peer `>=1.65.0 <2`), `axe-core` and `@axe-core/playwright` 4.14.1, `pixelmatch` 8.0.0 and `pngjs` 7.0.0 (both new, exact), Biome 2.6.9.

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
- A check that changes the page (viewport, emulated media, focus, scroll, the URL hash) puts it back before it returns, in a `finally`, and settles after putting it back. **New:** a step whose next step changes the page again and settles skips its own settle (call 16): the walks and the skip-link probe put focus and the scroll back without settling.
- One finding per element per rule in a route test. When a check sees the same element fail one rule twice (two widths, two passes), it reports it once and names both in the message.
- **New:** the mouse is never moved by the keyboard group, and the group never clicks. Keys only.

## What this plan installs

My review of this plan is the yes for these, and nothing else is installed:

- In `packages/a11y`, as `dependencies` (exact): `pixelmatch` 8.0.0 (ISC) and `pngjs` at the version in "Measured on Linux" (MIT). The pre-plan spike read both published packages for install scripts and network calls (result in "Measured on Linux"). Task 7 reads the installed copies again before anything runs them and stops on any network call. Plan 5 still does the full read of all five dependencies before the first install in a consumer repo.

## Measured on Linux (pre-plan spike, ubuntu-latest)

Run 49273628962 on `spike/linux-measure` (`b4b8bb1`), 14.12.2026: ubuntu-latest with 4 vCPUs, Chromium 159.0.8154.6 from Playwright 1.65.2, `--disable-lcd-text`, 1280 x 720. Four jobs, all green: the fixture pages (M1 to M4), a served Varde build in nb and in en (M1, M5), and Plan 2's suite on Varde (M6). The spike branch is deleted once this plan is committed.

- **M0, the packages:** `pixelmatch` 8.0.0 and `pngjs` 7.0.0 have no install scripts and make no network call. `pngjs` is pinned at 7.0.0.
- **M1, identical captures:** 0 differing pixels in every one of 50 pairs, threshold 0, on 18 fixture cases (9 focus styles in light and dark, at load and focused) and on 12 Varde routes (whole viewport). The exact whole-viewport pair is reliable on Linux.
- **M2, the compare (changed pixels in the clip, three runs each, the same every run):** link underline 98, faint 1 px outline 262 (light), 2 px outline 532, box-shadow ring 766, background change 448 (light) and 1719 (dark), outline with a 20 px offset 0 at 8 px and 820 at 32 px. A button with `outline: none` and text fields with the caret hidden read 0. The faint outline in dark reads 0 under pixelmatch's default threshold but 262 in the exact pair, so it is `focus/faint`, not `focus/not-visible`. On Varde the faintest passing stop changed 162 pixels, and the only flagged stop was the landing page's search field (0 in the clip, 499 nb and 535 en in the exact pair): `focus/caret-only`.
- **M3, forced colors:** the sentinel read the system color in every capture. The `fullPage` trap is real on Linux: after a tall `fullPage` screenshot the page drops forced colors (sentinel `rgb(1, 2, 3)`), and `emulateMedia` restores it. The band mask stays exact: the underline link changed 97 pixels outside its band and 0 when the band is widened by 1 px. Forced colors overrides `caret-color`: text fields changed 15 pixels (fixture) and 19 (Varde's search field), all caret, so `focus/caret-only` applies in forced colors too. `outline: none`, the box-shadow ring and the background change (446 pixels, all on the band) changed 0 outside the band; the outlines changed 262, 532 and 820 (at 32 px).
- **M4, obscured:** every covered button read 9 of 9 samples covered. The opaque rule (a solid background color or a background image on the chain up to the fixed or sticky box, with opacity 1 all along) predicted whether the button shows through in 14 of 14 cases (solid, half-transparent color, image, backdrop blur, solid at opacity 0.6, solid ancestor, transparent; each sticky and fixed).
- **M5, timing on Varde (6 routes per language):** the walk alone takes 16.5 ms a press; the compare adds about 68 ms a stop, the forced-colors compare the same. The longest walk had 118 stops in 119 presses (`/sok`); the 320 px walk has fewer stops (101 there). No walk dropped focus, revisited a stop or moved the scroll. The slowest keyboard group (every walk, compare and theme as this plan runs them) took 31.4 s on `/sok`, so with Plan 2's slowest route test (9.1 s) a route test stays near 41 s, a third of the 120 s timeout. A walk that hits the 500-press cap takes about 8 s, or about 42 s if every press is a new stop with the compare. Read 14.12.2026 for the stress test (B2): M5 ran as a plain Node script (`spikes/linux/varde.mjs` on `spike/linux-measure` launches Chromium and opens its contexts itself, with no tracing), while M6 ran Plan 2's suite through the package config, which sets `trace: "retain-on-failure"`. So these per-stop times carry no trace cost, and Varde's stops nearly all passed, which costs one capture pair where a flagged stop costs three. Task 11 times a page of 450 flagged stops once under the package config.
- **M6, Plan 2's suite on Varde:** 602 route tests (301 routes in light and dark) took 20.8 minutes on 2 workers, mean 3.6 s, slowest 9.1 s.
- **Projection:** the keyboard group adds about 1316 s of serial work per language on Varde, so its full run comes to about 43 minutes on 2 workers. Her call of 14.12.2026: every check stays as specced, and Plan 5's Varde caller shards the run (call 13). Ward's own node job runs only its fixtures and stays well inside its 30 minutes.

So the numbers stand: `WALK_LIMIT = 500`, the 120 s test timeout, `CHANGED_MIN = 30`, `MARGIN = 8`, `WIDE_MARGIN = 32`.

## Review Focus

Each line is an input the spec implies but does not spell out as a test, with the behavior a reasonable person expects, most likely first. The test that pins it is in the named task.

1. **A page that opens with a modal or a cookie dialog holding focus**, which Escape closes. Expected: no `keyboard/trap` and no `keyboard/focus-dropped`; the walk starts over from the top after Escape, the page's own stops are all walked, and the route does not fail as `suite/not-ready` because the walk closed the dialog. Pinned in Task 4.
2. **A roving-tabindex widget** (a tablist or toolbar where one item has `tabindex="0"` and arrows move between items). Expected: one stop for the widget, no trap, and the next Tab leaves it. Pinned in Task 3.
3. **A single-page app with a hash router** (`<a href="#/about">`) and a skip link `href="#main"`. Expected: the skip-link probe changes no route, puts the hash and the scroll back, and the URL check after the group passes. Pinned in Task 6.
4. **A fixed cookie banner at the bottom that covers the focused element after the browser scrolls it into view**, on a page with no `scroll-padding-bottom`. Expected: `focus/obscured` or `focus/partly-obscured` on the stops it covers, and only the stops the page cannot scroll clear of once it sets `scroll-padding-bottom` to the banner's height. A sticky header covers nothing on a forward walk, because the browser scrolls each next stop up from below (probed: 0 of 40 stops under a 100 px header; a 120 px bottom banner covered 14 of 40, and 2 with `scroll-padding-bottom`). Pinned in Task 9, with a named test for the header.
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
4. **`keyboard/order`, "clearly above or before":** a stop warns when its box lies wholly above the previous stop's box and does not start to its right, or overlaps it vertically and lies wholly to its left. Mirrored when the document's direction is `rtl`. A footer's next column (up and to the right) does not warn. Stops that are fixed or sticky, stop 0, and the stop after a jump, a restart or an escape key are skipped.
5. **The skip-link probe runs once, after the walk at 1280 px, in the primary theme only,** and only when the first stop is a link whose `href` is `#id` and an element with that id exists. It presses Enter, then Tab, then puts the hash back with `history.replaceState` and the scroll position back. A hash router never sees a navigation.
6. **A modal that opens with the page:** when Escape closes it and focus lands on `<body>` with `hasFocus()` true, the walk starts over from the top of the page. That is a restart, not `keyboard/focus-dropped`. Since the stress test (A1, A6): the focus at load is stop 0 only inside an open modal, any key that gets out of a set holding stop 0 restarts the walk, and Escape to `<body>` restarts it only from a set in an open modal; from any other set it is `keyboard/focus-dropped`.
7. **The group tells the route test when it changed the page on purpose.** Escape or an arrow key may close a dialog or move a widget, which changes the tab-stop count the route test compares at the end. `CheckContext` gains `changedPage?: boolean`; the keyboard group sets it when a walk event other than `dropped` happened (an escape key, a jump, a restart). Since the stress test (A3, my call 14.12): the route test then loads the route again before the next group (`CheckContext.reload`), so layout and forms run on the page as it loads, a cookie dialog the walk closed included, and a group with more than one walk reloads before its next walk. Since my review (14.12): every reload first puts back the storage the route test started with (`storageState()` before the first load, `setStorageState()` and a sessionStorage clear before each reload), so a dialog that saved "closed" when Escape closed it opens again. The skip-link probe sets it only when the page's tab stops differ after its restore (A4): the probe puts the hash, the scroll and focus back, but not `:target`, and a skip link that changes nothing keeps the late-load check as it was.
8. **`runCheck` passes a `RunError` through unwrapped,** so `suite/walk-limit` (and any other run error from inside a group) keeps its rule and stays a run error. Other errors are still wrapped with the group and the route.
9. **The forced-colors compare is a second walk at 1280 px in the primary theme.** Obscured runs on the 1280 px walks and the 320 px walk, not in forced colors. The skip-link probe runs on the first 1280 px walk only.
10. **`caret-only` covers inputs that take text, `textarea` and `contenteditable`.** With the caret hidden, such a field under 30 changed pixels is `focus/caret-only`, never `focus/not-visible`.
11. **The record file is kept per repeat,** keyed by project, route and `testInfo.repeatEachIndex`. The whole-run checks read every repeat for the guard and merge repeats of one route in one project for the rest (one title, the union of what ran and what matched).
12. **If the Linux run in Task 11 projects past 20 of the node job's 30 minutes,** the task stops and reports both numbers instead of lowering the limits.
13. **(hers) Varde's full run is sharded in Plan 5, not sampled.** The spike projects about 43 minutes for Varde on 2 workers (Plan 2's 20.8 plus the keyboard group's 22). Every check runs on every route; Plan 5's Varde caller splits the run with Playwright's `--shard` across matrix jobs and sets the workers to the CPU count. Plan 5 inherits this line.
14. **In forced colors the border band is masked only when the element draws no outline.** Chromium's own ring on a default button sits on the button's border band (207 pixels, every one on the band). Masking the band always would fail every default-styled button as `focus/forced-colors`. Task 11 adds the exception to the spec's decision 7. Since my review (14.12): Task 8's passing page holds a box-shadow ring over `outline: 2px solid transparent`, the common forced-colors pattern; forced colors paint that outline in a system color (probed: `rgb(55, 0, 110)`, solid, 2 px, and the focused capture differs from the blurred one).
15. **A stop that fixed or sticky content covers is not compared.** The captures would see the cover, so a link under a cookie banner would read as `focus/not-visible`, a WCAG 2.4.7 claim on a page that may meet 2.4.7. The obscured rules report the stop instead, so the route still fails. Known limit: the element's own indicator gets no verdict until the cover moves. Since the stress test (B4): only a stop `focus/obscured` reports skips the compare. A stop covered in part is compared with the covering boxes left out of the count, and when flagged it is `focus/faint` naming the cover, never `focus/not-visible`, so a baseline entry for `focus/partly-obscured` cannot hide a stop with no indicator.
16. **The settle chain:** a settle that the next step's own settle follows with no read between them is dropped. The walks and the skip-link probe no longer settle after putting focus and the scroll back, and layout reads 320 px and 640 px inside one `atViewport`. Probed on four fixture pages: the keyboard group went from 7 or 8 settles to 4 in the primary theme, layout from 6 to 5.
17. **One finding per element per rule across passes:** `mergeWidths` ends a finding seen at both widths "(at 1280 px and at 320 px)" and one seen at 320 px only "(at 320 px)". A caret-only field the forced-colors walk also reports becomes one finding ending "(with and without forced colors)"; the forced-colors walk's own walk rules are dropped, since the first walk at the same width found the same. Since my review (14.12): that holds unless a `@media (forced-colors: active)` rule changes what takes focus, and Task 11 names that in the spec's "does not test" item.
18. **No `@types/pngjs`:** `pngjs` ships no types, and a third dependency is not worth one call. `src/pngjs.d.ts` declares `PNG.sync.read()` only.

## Stress test (14.12.2026)

Two fresh-context reviews: Tasks 1 to 6 (A1 to A10) and Tasks 7 to 11 (B1 to B10). Every finding is folded into the task that owns the code; the probes behind them are in Probed while writing.

- **A1 (applied, Tasks 3 and 4):** stop 0 is recorded only when the focus at load is inside an open modal; any other focused element (a heading a script focused, an `autofocus` field) is blurred and the walk starts from the top (Task 3 Step 8). Any key that gets out of a set holding stop 0 restarts the walk from the top (Task 4 Step 8). Proof: the heading and autofocus tests (Task 3 Step 5), `trap/footer.html` (Task 4 Steps 3 and 4).
- **A2 (decided by me, Tasks 3 and 4):** My call 14.12: a `WeakMap<Element, number>` in `pageHelpers()` gives each element a serial id; `readStop` returns it as `id`, and `seen`, the escaped sets, the same-element test, `previousBox`, `nextInDomOrder`, the jump and the skip-link probe find elements by it. `target` names stops in reports and baseline keys only. Proof: `stepOf`'s unit test (Task 3 Step 4) and `focus-dropped/virtual.html`, 30 rows, 30 stops (Task 3 Step 5).
- **A3 (decided by me, Tasks 4, 8 and 10):** My call 14.12: after a group sets `ctx.changedPage`, the route test loads the route again (`load()` and `ctx.reload` in `checkRoute`) before the next group, and a group with more than one walk reloads before its next walk; the recount goes (Task 4 Steps 6 and 9). The keyboard group reloads before the forced-colors walk (Task 8 Step 7) and before the walk at 320 px (Task 10 Step 3), and walks no further after a skip link that left the page (Task 8 Step 7). Proof: the variant `modal-small-target`, `layout/target-44` on a 20 px button in a dialog at load (Task 4 Step 11), and its forced-colors half: the same button, with a box-shadow its only focus style, is `focus/forced-colors` in the primary theme (Task 8 Step 9). Added in my review (14.12): the reload puts back the storage the route test started with (Task 4 Step 9). Proof: the variant `modal-remembered`, whose dialog saves "closed" in localStorage on Escape (Task 4 Step 11).
- **A4 (adapted, Task 6):** the probe counts the tab stops before it and after its restore and sets `ctx.changedPage` when they differ, so the route reloads; it marks `window` before Enter and writes the URL back only when the mark and the path survive, else reports `keyboard/skip-link` "leaves the page" (Task 6 Step 6). Proof: `skip-link/target-menu.html`, `skip-link/base.html` (Task 6 Steps 3 and 4) and the variant `skip-link-target-menu` (Task 6 Step 8).
- **A5 (applied, Task 2):** target-44 skips a control under an ancestor at opacity 0 only when every label of it is out of sight too (Task 2 Step 2). Proof: a 20 px custom switch in `target-44/fail.html` (Task 2 Step 1).
- **A6 (applied, Task 4):** Escape to `<body>` restarts the walk only from a set holding stop 0 or a stop inside an open modal; from any other set it records `escaped` and `dropped` with the key, and Tab goes on (Task 4 Step 8). Proof: the mid-page menu test (Task 4 Step 4); the sheet in Task 5's restart test became a modal.
- **A7 (applied, Task 3):** the finding goes on the element Tab reached when it let go of focus at once, named by `lastFocus()` (Task 3 Steps 7 and 8). The probe moved the listener from `focusin` to `focus`. Proof: a unit test (Task 3 Step 4) and the blink test (Task 3 Step 5).
- **A8 (applied, Task 4):** `Escape+Tab`, Escape and then Tab, comes after Escape in `ESCAPE_KEYS` (Task 4 Step 8). Proof: the editor test (Task 4 Step 4).
- **A9 (applied, Task 3):** the variant `redirect-during-walk` and its `GUARDS` entry (Task 3 Step 11). It also needed `assertOnRoute` to keep no cause for a destroyed context (Task 3 Step 9).
- **A10 (adapted, with B1, Tasks 3, 7, 8, 9 and 11):** the walk keeps one stop per shadow host (Task 3's comments say any shadow root); the reads that act on the focused element follow `shadowRoot.activeElement` down (B1, Tasks 7, 8 and 9); Task 11's spec edit names it in "does not test" and the status table.
- **B1 (applied, Tasks 7, 8 and 9):** `deepFocus()` in `pageHelpers()` follows `shadowRoot.activeElement` down; `hold`, `blurHeld` and `release` (Task 7 Step 8), `edgesOf` (Task 8 Step 6) and `coverOf` (Task 9 Step 6) act on that element, and `coverOf` leaves out the host in its hit test. Proof: `focus/not-visible/shadow.html` (Task 7 Step 5: `compared(page)` is `[]`, the inner button keeps focus after the hook) and `focus/obscured/shadow.html` (Task 9 Step 4: `focus/obscured` at 1280 px with the compare first).
- **B2 (decided by me, Tasks 10 and 11):** My call 14.12: `budgetHook` runs first at every stop of every walk when the route test sets `ctx.budget`, and past the timeout less `TIME_MARGIN` (15 s) throws `suite/walk-limit` naming the route, the stops and the seconds (Task 10 Step 3, unit test in Step 1). Task 11 Steps 6 to 9 run the temporary variant `many-unstyled` (450 links, `outline: none`, primary theme) once on ubuntu-latest and revert it; over 100 s, or the guard ending it, and call 12 applies. M5 ran without the package config's trace (Measured on Linux).
- **B3 (applied, Task 7):** a filled `email` or `number` field, whose selection cannot be collapsed, has its content box left out through `ignoreMask` in both compares (`hold` returns it, Step 8). Proof: `caret-only/fail.html` gains both fields (Step 4), and its test reads `focus/caret-only` on them (Step 5).
- **B4 (applied, Task 9):** only a stop `focus/obscured` reports skips the compare; a partly covered stop is compared with `Cover.areas` left out and is at most `focus/faint`, naming the cover (Steps 6 and 7). Proof: a 60 x 60 fixed chat button over the corner of an `outline: none` button gives `focus/faint` and `focus/partly-obscured` (Step 4).
- **B5 (applied, Task 9):** only a background color at alpha 1 earns the WCAG 2.4.11 label; an image-only cover is `focus/partly-obscured` (Step 6). Proof: the opaque-rule test reads `9 false` for `image` and for the new `fade` (Step 4).
- **B6 (applied, Task 8):** the sentinel sets an inline `forced-color-adjust: auto` (Step 6). Proof: a page with `:root { forced-color-adjust: none }` gives findings and no throw, and a sentinel set to `none` inside `withForcedColors` makes the capture throw (Step 4).
- **B7 (applied, Task 10):** `checkKeyboard` counts the tab stops right before and after its own resize to 320 px and hands the pair over in `ctx.resized`; when the walk at 320 px itself changed the page, it loads the route again and counts around a resize with no walk (Step 3). The route test records the pair also when the group changed the page (Step 5). Proof: the variant `modal-resize-sticks` (Steps 1 and 6).
- **B8 (applied, Task 7):** during each compare pair, a capture listener on `window` stops `blur`, `focusout`, `focus` and `focusin` (Step 8). Proof: a field in `caret-only/fail.html` that draws an error line on blur stays `focus/caret-only`, and no line shows while the hook runs (Steps 4 and 5).
- **B9 (applied, Tasks 7 and 8):** the margin that produced the count reaches `nearby` and the forced-colors message. Proof: `focus/faint/dot.html`, a 4 px dot 16 px out, reads "within 32 px" (Task 7 Step 5).
- **B10 (applied, Task 11 Step 7):** after `gh workflow run`, the step polls `gh run list` every 5 s for up to 60 s until a run on `HEAD` appears and prints its id.

**Considered and rejected** (cites in the reports):

- A 500-press cap as an unlistable run error (plan "Measured on Linux", spec line 224).
- Focus moved later than a `setTimeout(0)` (spec line 256, Task 3 known limits).
- A window keydown listener that hides a canceled Tab (Task 3 known limits).
- Iframes (spec lines 269 to 272).
- A component only Shift+Tab leaves (call 2).
- A non-standard exit key the component advertises (spec lines 784 to 786).
- `oneLineCause` dropping a nested cause (Probed while writing, Tasks 1, 2 and 11).
- `autocomplete="off"` and invalid tokens passing (Task 2's scope, spec Forms row).
- A hash router that sees `#main` once (Task 6, known limit).
- Task 7's install without `--ignore-scripts` (`consumer.mjs:64`, What this plan installs).
- A stale box after smooth scroll (probed, Measured on Linux).
- An off-viewport stop reported as not visible (Task 7 Step 8, `changedPixels`).
- pixelmatch's `includeAA: false` (pixelmatch `index.js`, Task 7).
- A `delegatesFocus` host (probed, Probed while writing).
- A vacuous "Test timeout" count (already folded, Task 11).

## File map

Everything is under `packages/a11y/` unless the path starts elsewhere.

| Path | Task | What |
|---|---|---|
| `scripts/consumer.mjs`, `scripts/port.ts` (new) | 1, 11 | waits for port 4173 instead of failing at once (`port.ts` holds `waitForPort` so a unit test can import it; outside `files`, never packed); the slowest-test line |
| `src/records.ts`, `src/wholeRun.ts`, `src/fixture.ts` | 1 | one record per repeat; the whole-run checks merge repeats |
| `src/route.ts` | 1, 3, 4, 10 | `cause` on one line; `RunError` passes through; the URL check after every group; `keyboard` joins `CHECKS`; the load and the reload after a changed page; the resize list |
| `src/checks/layout.ts`, `src/checks/forms.ts`, `src/guard.ts` | 1, 2, 10 | `RecordAt.repeat`; opacity-0 ancestors, LOSS wording, `autocomplete` `""` and `"on"`; the settle chain and the resize widths |
| `src/rules.ts` | 3 to 9 | the new rules; `suite/walk-limit` |
| `src/checks/types.ts` | 4, 10 | `changedPage`, `reload`; `resized`, `budget` |
| `src/inpage.ts` | 3, 4, 5, 7, 9 | the stop read, the per-stop facts, `deepFocus`, the cover read |
| `src/checks/keyboard.ts` | 3 to 10 | the walk, the walk rules, the skip-link probe, the compare and forced-colors walks, the obscured findings, the widths |
| `src/checks/focus.ts` | 7, 8, 9 | the pixel compare and the forced-colors pass; hidden stops skipped, partly covered ones compared outside the cover |
| `src/pngjs.d.ts` (new) | 7 | types for the one `pngjs` call |
| `package.json`, `package-lock.json` | 7 | `pixelmatch` and `pngjs` |
| `test/*.test.ts` | every task | unit tests |
| `e2e/keyboard.spec.ts` (new), `e2e/focus.spec.ts` (new) | 3 to 10 | the fixture suite |
| `e2e/ready.spec.ts`, `e2e/layout.spec.ts`, `e2e/forms.spec.ts` | 1, 2, 3, 10 | the cause on one line, `RunError` through `runCheck`, `assertOnRoute`, the resize list; the Plan 2 minors |
| `fixtures/site/keyboard/**`, `fixtures/site/focus/**`, `fixtures/site/walk-limit.html`, `fixtures/site/redirect-on-key.html` | 3 to 9 | one failing and one passing page per rule; the walk-limit and redirect pages |
| `fixtures/site/layout/target-44/*.html`, `fixtures/site/forms/autocomplete/*.html` | 2 | the opacity-0 wrapper and the custom switch, the empty and `on` values |
| `fixtures/variants.mjs`, `fixtures/consumer/**` | 1, 3, 4, 6, 8, 10, 11 | new consumer variants (`redirect-during-walk` in 3, `modal-at-load`, `modal-small-target` and `modal-remembered` in 4, `skip-link-target-menu` in 6, `modal-resize-sticks` in 10, three in 11 and `many-unstyled` for one run); `modal-small-target` gains a box-shadow-only button in 8; `resize-sticks` names the keyboard group |
| `test/meta.test.ts` | 1, 3, 11 | `GUARDS` entries: `repeat-swallowed`, the `suite/walk-limit` guard, `redirect-during-walk`, the walk-limit variant (new rules need no edit: the meta-test reads `RULES`) |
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
| 10 | The walk at 320 px, one finding across widths, the rules per theme, the resize list in `assertStillReady` with the keyboard group's own count, the time budget, the settle chain |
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
- `src/checks/types.ts` (Task 4): `CheckContext` gains `changedPage?: boolean`, set by a group that changed the page on purpose, and `reload?: () => Promise<void>`, set by the route test: it loads the route again the way the route test first loaded it, takes the tab stops from that load and clears `changedPage` (stress test A3). A group with more than one walk calls `ctx.reload` before its next walk when the last walk or the skip-link probe set `changedPage` (Tasks 8 and 10). Task 10 adds `resized?: { before: number; after: number }`, the tab stops around the keyboard group's own resize (stress test B7), and `budget?: { started: number; timeout: number }`, the route test's start and timeout (stress test B2).
- `src/route.ts`:
  - `runCheck` rethrows a `RunError` as it is (3).
  - After every group, the route test compares `routeOfUrl(page.url())` with `where` and throws a plain `Error` (through `oneLine`) that names the group and the URL it landed on (3).
  - `assertOnRoute(page, where, group, error?)` is exported and runs after every group (3).
  - `Check.rules` becomes `readonly string[] | ((ctx: CheckContext) => readonly string[])` (3, so Task 6 can list `keyboard/skip-link` in the primary theme only).
  - `assertOnRoute` keeps no cause when the group's error was the page's context going away (3, stress test A9).
  - `checkRoute` loads the route through one local `load()` and, after a group that set `ctx.changedPage`, through `ctx.reload` again before the next group; `stops` comes from the latest load. The tab-stop recount after a changed page is gone (4, stress test A3).
  - The entry `{ name: "keyboard", everyTheme: true, rules: keyboardRules, run: checkKeyboard }` sits between axe and layout (3); Task 10 adds `resizes: [NARROW.width]`.
  - `Check.resizes?: readonly number[]` (10): the widths a group resizes to, `[NARROW.width]` for keyboard and `[NARROW.width, ZOOM.width]` for layout. `export interface Resize { group: string; widths: readonly number[]; before: number; after: number }`; `assertStillReady(page, stops, route, hasReady = false, resizes: readonly Resize[] = [])` blames the first group whose count changed across its resize, naming the group, its widths, and late content as the other cause. A resize is recorded in the primary theme only, from `ctx.resized` when the group set it and from the counts around the group otherwise, and also when the group set `ctx.changedPage` (10, stress test B7).
  - `checkRoute` sets `ctx.budget = { started, timeout: testInfo.timeout }` when the test has a timeout, `started` taken as `checkRoute` begins (10, stress test B2).
- `src/inpage.ts` `pageHelpers()` gains (reached as `globalThis.__wardA11y`):
  - `readStop(previous?: number): StopRead` (3): the focused element as the walk sees it, and the box of the previous stop, found by its serial id, read in the same call, so `keyboard/order` compares boxes read at one moment (the page scrolls between stops); `interface StopRead { kind: "element" | "body" | "frame"; hasFocus: boolean; id: number; target: string; role: string; box: Box | null; previousBox: Box | null; tabindex: number | null; textField: boolean; hiddenAttribute: boolean; fixed: boolean; inDialog: boolean }`. `id` is a serial number from a `WeakMap<Element, number>` inside `pageHelpers()`, given the first time a read meets the element, 0 for the page itself: the walk keys `seen`, the escaped sets, the same-element test and `previousBox` by it, and `target` only names the stop in reports and baseline keys (stress test A2). `role` is the element in plain words ("link", "button", "text field", "frame", "element"); every walk message names it. `interface Box { x: number; y: number; width: number; height: number }` is in viewport coordinates. `target` is `selector(el)`, or `"body"`. Task 5 fills `tabindex`, `hiddenAttribute` and `fixed`; Task 3 sets them to `null`, `false`, `false`.
  - `keyPrevented(): boolean` (3): whether the page canceled the last keydown, read off the event a window capture listener kept. Date and time inputs hold focus for 4 Tab presses without canceling Tab, so "the same element twice" alone is not stuck.
  - `lastFocus(): Focused | null` (3): `interface Focused { id: number; target: string; role: string }`, the last element a `focus` event reached since the last call, kept by a capture listener on `window` (`focus`, not `focusin`: probed, stress test A7).
  - `byId(id: number): Element | null` (3): the element with that serial id while it is in the document.
  - `deepFocus(): Element | null` (7): `document.activeElement` followed down through every open shadow root's `activeElement`; a closed root stops at its host (stress test B1). The compare, the forced-colors edges and the cover read act on it; the walk keeps one stop per host.
  - `contextDestroyed` is exported from `src/inpage.ts` (3).
  - `nextInDomOrder(after: number): number | null` (4): the serial id of the first focusable element after the element with the serial id `after` that is not inside it, or null.
  - `coverOf(): Cover` (9): `interface Cover { covered: number; opaque: boolean; by: string | null; areas: Box[] }`, the nine samples for `deepFocus()`: how many hit fixed or sticky content outside `document.activeElement`, whether every covering chain has a background color with alpha 1 up to the fixed or sticky box (an image alone does not count, stress test B5), `by`, the `selector()` of the fixed or sticky box the cover sits in (`#cookies`, not a paragraph inside it), and `areas`, the boxes of the covering fixed or sticky boxes, which the compare leaves out (stress test B4).
- `src/checks/keyboard.ts`:
  - `WALK_LIMIT` (3): the press cap, from "Measured on Linux".
  - `interface Stop extends StopRead { index: number }` (3). Stop 0 is the focus at load, recorded only when it is an element inside an open modal (`inDialog`); any other focus at load is no stop, and the walk starts from the top (stress test A1).
  - `type WalkEvent = { kind: "dropped"; after: number; key?: string; culprit?: { target: string; role: string } } | { kind: "trap"; at: number[]; tried: string[] } | { kind: "escaped"; key: string; at: number[] } | { kind: "jumped"; from: number; to: string } | { kind: "restarted"; after: number }` (3 has `dropped` with `culprit`, stress test A7; 4 adds `key` on `dropped`, stress test A6, and the rest). `tried` and `escaped.key` use the key names of `ESCAPE_KEYS`: `Shift+Tab`, `Escape`, `Escape+Tab` (Escape and then Tab, stress test A8), `ArrowDown`, `ArrowRight`, `ArrowUp`, `ArrowLeft`.
  - `type Step` and `stepOf(read: StopRead, last: Stop | undefined, seen: ReadonlyMap<number, number>, prevented: boolean): Step` (3): what one read after Tab means (`left`, `dropped`, `held`, `stuck`, `again` with its place, `new`), by serial id; exported for the unit tests.
  - `interface Walk { stops: Stop[]; events: WalkEvent[]; presses: number; width: number; rtl: boolean }` (3; `rtl` from 5, so the pure `walkFindings` can mirror `keyboard/order`).
  - `type StopHook = (page: Page, stop: Stop) => Promise<Finding[]>` (3): runs while the stop holds focus, after the stop is read.
  - `walkPage(page: Page, where: string, hooks?: StopHook[]): Promise<{ walk: Walk; findings: Finding[] }>` (3): throws `RunError("suite/walk-limit", ...)` at `WALK_LIMIT` presses, counting every key it presses (Tab, the escape keys, the end-of-walk Escape); `findings` are what the hooks returned. From Task 10 it no longer settles after putting focus and the scroll back.
  - `walkFindings(walk: Walk, where: string): Finding[]` (3 for dropped; 4 trap; 5 the per-stop rules and order).
  - `outOfOrder(previous: Box, box: Box, rtl: boolean): boolean` (5), exported for the unit tests.
  - `skipLinkFindings(page: Page, walk: Walk, ctx: CheckContext): Promise<Finding[]>` (6): it takes `ctx` since it sets `ctx.changedPage` when the page's tab stops differ after its restore, and it reports a link whose Enter loads another document (stress test A4).
  - `obscuredHook(where: string): StopHook` (9).
  - `TIME_MARGIN = 15_000` and `budgetHook(where: string, budget: { started: number; timeout: number }, now?: () => number): StopHook` (10): throws `RunError("suite/walk-limit", ...)` naming the route, the stops of the walk and the seconds once the time since `started` passes `timeout - TIME_MARGIN` (stress test B2).
  - `mergeWidths(wide: Finding[], narrow: Finding[]): Finding[]` (10): one finding per rule and target; a pair becomes one finding whose message ends "(at 1280 px and at 320 px)", and a finding at 320 px only ends "(at 320 px)".
  - `keyboardRules(ctx: CheckContext): readonly string[]` (3, widened by Tasks 4 to 9 as each adds a rule; Task 10 adds none): the ids the group runs in that theme.
  - `checkKeyboard(page: Page, ctx: CheckContext): Promise<Finding[]>` (3, grown by every later task). Its final order in the primary theme: the walk at 1280 px with the compare and obscured hooks, the skip-link probe, the forced-colors walk with its hook, the walk at 320 px with the obscured hook; in other themes, the walk at 1280 px with the compare and obscured hooks. Before each walk after the first, it calls `ctx.reload` when `ctx.changedPage` is set (stress test A3), and after a skip link that loaded another document it walks no further (8). From Task 10, `budgetHook` comes first in every walk's hooks when `ctx.budget` is set, and the group sets `ctx.resized` from the tab stops around its resize to 320 px.
- `src/checks/focus.ts`:
  - `CHANGED_MIN = 30`, `MARGIN = 8`, `WIDE_MARGIN = 32` (7), adjusted only by "Measured on Linux".
  - `interface Hole { outer: Box; inner?: Box }` and `maskOf(clip: Box, holes: readonly Hole[]): Uint8Array` (7): a part of the page a count leaves out (inside `outer` and, with `inner`, outside it), as pixelmatch 8's `ignoreMask`.
  - `changedPixels(page: Page, box: Box, margin: number, holes?: readonly Hole[]): Promise<number>` (7): collapse the selection of the field `deepFocus()` finds, capture the clip, blur that element, capture, focus it again with `preventScroll`, put the selection back, count differing pixels outside the holes. A filled `email` or `number` field, whose selection cannot be collapsed, adds its content box as a hole (stress test B3), and while the pair runs a capture listener on `window` stops `blur`, `focusout`, `focus` and `focusin` (stress test B8). The border band (8) and the covering boxes (9) come in as holes. No `prepareCaptures`: `page.screenshot()` hides the caret itself, and Tab selects a filled field's text again at every stop.
  - `clipAround(box, margin, viewport)` and `maskOf` (7), `insideBand(box, widths)` and `forcedColorsHeld(page)` (8), exported for the tests.
  - `viewportChanged(page: Page): Promise<boolean>` (7): the exact whole-viewport pair.
  - `compareHook(where: string): StopHook` (7): `focus/not-visible`, `focus/faint`, `focus/caret-only`.
  - `forcedColorsHook(where: string): StopHook` and `withForcedColors<T>(page: Page, run: () => Promise<T>): Promise<T>` (8). The band is masked only when the element draws no outline (call 14). The sentinel sets its own `forced-color-adjust: auto` (stress test B6). Every message names the margin whose capture gave the count (stress test B9).
  - `SAMPLES = 9` and `hiddenBy(cover: Cover): boolean` (9). Task 9 makes `compareHook` and `forcedColorsHook` skip a stop `hiddenBy` finds hidden, and leave the cover's `areas` out of the count on a partly covered one, where `compareHook` reports a flagged stop that is not a text field as `focus/faint`, never `focus/not-visible` (call 15, stress test B4).
- `src/records.ts` (Task 1): `recordFile(configDir, project, where, repeat)`; `RunRecord.repeat: number`; `writeRecord` takes the repeat, and `updateRecord(configDir, project, where, repeat, change)` takes it before `change`; `RecordAt` in `src/guard.ts` gains `repeat`.
- `scripts/port.ts` (Task 1), imported by `scripts/consumer.mjs`: `waitForPort(deadlineMs, deps?)` polls every 250 ms for up to 15 s before each variant, then fails the variant naming the holder as today.

---

## Probed while writing (14.12.2026)

Three writers drafted the tasks and ran every code block in a copy of the package (Windows, Playwright 1.65.2). Their contract changes are folded into the contract above; their findings stand here as written.

**Tasks 1, 2 and 11**

- **Cause decision (probed, Playwright 1.65.2):** Playwright prints a cause as `[cause]: <name>: <message>` from `cause.message`, then only the lines of `cause.stack` that are frames; it never prints the stack's header lines, and it prints no cause that is not an `Error`. So `runCheck` passes `oneLineCause(error)`: a new `Error` with the same `name`, `oneLine(message)`, and a stack of that one line plus the original's frame lines. A non-Error stays as it is.
- **Cause, nested (probed):** Playwright prints a cause's own cause too, recursively. The copy carries no nested cause, so a deeper cause is dropped; my errors and Playwright's have none today.
- **Repeat probe:** the clean consumer under `--repeat-each 2` already passes today (3 runs, with and without `CI`, no `structure/title-duplicate`, no skip note). The real defect is a later repeat writing over an earlier repeat's record: the `repeat-swallowed` variant exits 0 today (probed), so a swallowed error in repeat 0 passes unseen. That variant is Task 1's red-first proof.
- **`mergeRepeats`** changes no outcome of today's `afterRun` (it already took unions over records, and `duplicateTitles` keys pages by language and route). It is written to the contract and pins the merge rules, including which repeat's title counts (the lowest).
- **New file `scripts/port.ts`** (not in the File map): `consumer.mjs` runs `main()` at import, so a helper inside it cannot be unit-tested. `port.ts` is erasable TypeScript that Node 26 imports from the `.mjs` and the test imports directly; it is outside `files`, so it is never packed. `waitForPort(deadlineMs, deps?)` keeps the contract's call shape and adds an optional second argument for the probe and the clock.
- **`RecordAt` in `src/guard.ts` gains `repeat`**, and `updateRecord` takes it as its fourth argument, before `change`. Neither is named in the contract beyond "take the repeat".
- **Task 1 touches `test/meta.test.ts`** (one `GUARDS` entry for `repeat-swallowed`); the File map lists that file for Tasks 3 to 9 only.
- **LOSS decision:** the clipping detector counts text, focusable elements and labeled images (`losesContentX`, `losesContentY`, `CONTENT` in `src/inpage.ts`), and the kind (`ellipsis`, `clamp`) is chosen by style, not by what is lost. So all four phrases say "content". `CLIP_REASON` already says "cuts off its content sideways/at the bottom" word for word, so `LOSS` now spreads it instead of repeating the two strings.
- **`outOfSight` read:** it walks every ancestor, crossing shadow roots to their hosts, and returns true for one at `opacity: 0`; it does not read the element's own opacity, which `boxOf` keeps handling. `measureTargets` reads `document.querySelectorAll` only, so a target inside a shadow root is not measured either way.
- **Red-first for target-44 (probed in a package copy):** with the opacity-0 wrapper on `pass.html` and the old code, 5 existing layout tests fail; the new named test is the sixth.
- **Autocomplete pass page** already had `autocomplete="off"` (`#contact-tel`); I added `autocomplete=" OFF "` on an email field to pin trim and case.
- **Default ring probe (Windows, headless shell 1.65.2):** the consumer's link changes 392 px (light) and 596 px (dark) in an 8 px clip, the same with `forcedColors: "active"`. So Task 11 Step 1 expects no red on the consumer site; the CSS fix is written as the fallback.
- **Task 11 adds a "slowest test" suffix to `consumer.mjs`** (File map lists it for Task 1 only): the script prints a variant's Playwright output only when the variant fails, so a green CI log shows no route test durations to check against 120 s.
- **Ward's `push` trigger is `main` only,** so Task 11 starts the Linux run with `gh workflow run ward.yml --ref feat/a11y-keyboard` (workflow_dispatch) after the push.
- **Task 11 also rewrites the "Limits" paragraph** of the spec's run section: it points to "Not proven yet" and holds the 500.
- **Left in "Not proven yet":** the teardown and type-declaration items, which Plan 1 already proved (`test/mechanics.test.ts`, `types.check.ts`). Out of my scope; flagged for you.
- **The `focus-not-visible` variant expects `focus/forced-colors` on the same button in `dark-nb`** (an `outline: none` button changes nothing in forced colors either, its border is masked). If Task 8 reports it differently, follow Task 8.
- **`walk-limit` variant** imports `WALK_LIMIT` from `src/checks/keyboard.ts` into `fixtures/variants.mjs` (Node strips the types) and runs one theme, so it is one capped walk. Its duration is the closest a variant Ward keeps gets to 120 s, which is why Step 8 reads it. (The stress test, B2, adds `many-unstyled` for one run in Steps 6 to 9, which comes closer.)

**Tasks 3 to 6**

Probes ran 14.12.2026 on the package's Playwright 1.65.2 (Chromium headless shell, `--disable-lcd-text`, `reducedMotion: "reduce"`, 1280 x 720), then the full Task 3 to 6 code ran in a copy of the package: Task 3's state alone (19 unit tests, 22 e2e, consumer variants clean, paste-toast, client-redirect ok) and the final state (29 unit tests in the touched files, the whole e2e suite 191 passed, consumer variants clean, modal-at-load, paste-toast, resize-sticks, client-redirect, responsive-debounced ok; modal-at-load goes red with the recount removed).

- p1, end of the walk: after the last stop, Tab leaves `document.activeElement` as `<body>` with `document.hasFocus()` false; one more Tab comes back to the first stop with `hasFocus()` true.
- p1 and p2, dropped focus: a button that blurs itself on focus, removes itself on its Tab keydown, hides itself on focus, or cancels Tab and blurs itself leaves `<body>` with `hasFocus()` true, and the next Tab goes on after that element, not from the top.
- p1, iframes: the page's active element is the `<iframe>` for each stop inside it (2 presses for 2 buttons), then the walk moves on; a frame whose capture listener cancels Tab holds it forever.
- p1, roving tabindex: a tablist with one `tabindex="0"` tab is one stop, and the next Tab leaves it.
- p3, inner parts: `input type="date"` and `type="time"` hold focus for 4 Tab presses each with the key not canceled; `<video controls>` and `<select>` take 1 press.
- p2, canceled keys: a capture listener on `window` that keeps the event reads `defaultPrevented` true after dispatch, also when the element's handler calls `stopImmediatePropagation()`; the first Tab onto the element reads false.
- p2, a stuck element that cancels every keydown keeps focus through Shift+Tab, Escape and ArrowDown.
- p2, a script modal at load (focus on its first button, a keydown handler that cycles Tab): Shift+Tab stays in the cycle; Escape that removes it leaves `<body>` with `hasFocus()` true, and the next Tab reaches the page's first link.
- p2, a native `<dialog>` opened with `showModal()` at load: focus starts on its first button, Tab runs through the dialog and then out of the page (`hasFocus()` false) without reaching the inert page behind; Escape sent while the page has no focus still closes it, and the next Tab reaches the page. So the walk presses Escape at its end when a stop was in an open modal (Task 4).
- p3, the top of the page: blurring the active element or collapsing the selection on body leaves the next Tab at the element after the blurred one; focusing a throwaway `tabindex="-1"` span prepended to body and removing it sends the next Tab to the first stop, also after the walk left the page (the native-dialog run).
- p3, `el.focus()` after keyboard use matches `:focus-visible` (matters for the jump and for Task 7's compare on a jumped stop).
- p3 and p6, boxes: an `<area>` has no client rects, a 0 x 0 bounding box and computed `display: none`, so its box comes from its image and `coords` (a circle at 150,50 r 40 read 80 x 80); a `<summary>` has a normal box (1264 x 18); a 0 x 0 button with `overflow: hidden` has one client rect of zero area while its text range is 23 x 15, so the contents fallback runs only when overflow is visible; a link around a floated 40 px image reads 0 x 0 and its contents range 40 x 40; a `display: contents` link has `tabIndex` 0 and Tab skips it in this Chromium.
- p3, `hidden` with an author `display` rule: the button and a link under an overridden `hidden` ancestor both take focus, and `closest("[hidden]")` finds both.
- p4 and p4b, a client redirect on keydown: the next `page.evaluate` either throws "Execution context was destroyed" while `page.url()` still shows the old URL (`waitForLoadState("load")` does not change that; `waitForURL` with a predicate resolves in under 10 ms), or runs on the new page, where the helpers are missing.
- First e2e run of the final code, 1 of 144 repeats: an in-page promise whose `setTimeout` callback threw (helpers missing after the redirect) never settled and the test timed out at 30 s. The reads now reject on a throw; 25 repeats of that test passed after.
- p4b and p5, history: `history.replaceState` fires no `hashchange` and no `popstate`; Enter on a `#main` link fires `popstate` then `hashchange`.
- p5, skip links: Enter on `href="#main"` (main without `tabindex`) leaves `<body>` focused with `hasFocus()` true and the next Tab lands inside main; with nothing focusable in main it lands on the first stop after main; a click handler that cancels the link leaves focus on it, the hash unchanged, and the next Tab goes to the nav link before main.
- p5 and the e2e run, timing: 500 presses with one read each took 8.3 to 8.8 s on Windows; a frame that never lets go reached the limit in 1.8 to 2.5 s.
- Decision: stuck means the same element twice with the Tab press canceled. The same element twice without that is focus moving inside it (a frame, a date field's parts, an open or closed shadow root, which shows as its host): one stop, and a refocus in a `setTimeout(0)` that never lets go ends in `suite/walk-limit`, which names the element that held focus for 20 or more presses.
- Decision: Shift+Tab is first in the key order. When it gets out, the walk does not go on from the stop before the component (the next Tab would enter it again): it jumps past it (call 2). With nothing after it, the walk records `escaped` with Shift+Tab and ends.
- Decision: `WALK_LIMIT` counts every key the walk presses (Tab, the escape keys and the end-of-walk Escape), not only Tab.
- Decision: the stop after an `escaped` event is skipped for `keyboard/order` too, with the stop after `jumped` and `restarted`: focus got there by a key other than the next Tab.
- Decision on the skip link: the first stop is the first one after the last restart, or the first one Tab reached (index 1 or later). `href="#"`, `#/...` and `#!...` are not skip links. A missing target fails (the spec row); call 5's "an element with that id exists" gates only the Enter probe.
- Decision, flagged against call 7's wording: the skip-link probe's Enter does not set `changedPage`. The probe puts back the hash, the scroll and focus, and recounting after it would weaken the late-load check for every route with a skip link. Only walk events other than `dropped` set it. (Superseded in part by the stress test, A4: the probe sets it when the page's tab stops differ after its restore, and the route then loads again instead of counting again.)

**Tasks 7 to 10**

Probes ran 14.12.2026 on Windows (Playwright 1.65.2, its Chromium headless shell, `--disable-lcd-text`, `reducedMotion: "reduce"`, 1280 x 720) in a copy of the package with Tasks 3 to 6 applied from `tasks-3-6.md` (Tasks 1 and 2 left out: none of their edits touches a line these tasks quote) and `pixelmatch` 8.0.0 and `pngjs` 7.0.0 copied from the spike, never installed. The consumer script in the copy copied the two packages into the consumer install instead of fetching them; that line is not in this plan.

- **Counts on the copy, before the stress test.** Task 6 state: unit 188, e2e 191, consumer 37 variants ok. Task 7: unit 193, e2e 204, 37 ok. Task 8: 196, 214, 37 ok. Task 9: 197, 223, 37 ok. Task 10: 198, 226, 37 ok. The copy fails one unit test of its own (the LICENSE test reads `../../LICENSE`, which the copy's folder does not have), so each `ℹ fail` there was 1; in the repo every count passes. Lint and typecheck were clean at the end of every task. The Ward root suites were not run (the copy holds the package only).
- **The two packages, read before anything ran them:** `pixelmatch/index.js` imports nothing; `bin/pixelmatch` imports `pngjs`, `fs` and the index. `pngjs/lib` requires only `assert`, `buffer`, `stream`, `util`, `zlib` and its own files. No `http`, `https`, `net`, `tls`, `dgram`, `dns`, `child_process`, `fetch`, `XMLHttpRequest`, `WebSocket` or `process.env` anywhere outside `browser.js` (the bundled browser build, never loaded by Node), and no install script in either `package.json`. Task 7 Step 2 runs the same reads on the installed copies.
- **pixelmatch 8 has `ignoreMask`** (one byte per pixel, non-zero is skipped), so the band mask is an option of the count and not a split after it. With it, the underline link in forced colors changed 98 pixels outside its band (the spike, which split after the count, read 97 on Linux).
- **Compare numbers on Windows (8 px / 32 px):** `outline: none` button 0 / 0, viewport pair identical: `focus/not-visible`. 1 px `#2a2a2a` ring on `#121212`: 0 / 0, viewport pair differs: `focus/faint` (as on Linux). Ring 20 px out: 0 / 636. Ring 40 px out: 0 / 0, viewport pair differs: `focus/faint`. 2 px ring 332, underline link 100, filled text field with `outline: none` 17 (the selection collapsed; without the collapse the highlight counts). A row of links in an `overflow-x: auto` scroller with no padding read 12 to 48: the scroller clips the outline, a real `focus/faint`; the edge page pads its scroller.
- **Forced colors on Windows (outside the band):** box-shadow ring 0, background change 0 (246 on the band), 2 px ring 332, underline 98, text field, textarea and contenteditable with `outline: none` all `focus/caret-only` in 3 of 3 runs. A `type="search"` field with a value read 31 in forced colors, over `CHANGED_MIN`, so the forced pass alone does not flag it; the pass without forced colors (caret hidden, 17) still reports it `focus/caret-only`. The caret-only pages use `type="text"`, where both passes agree.
- **The fullPage trap is real on Windows too:** inside `withForcedColors`, the sentinel read forced colors, a `fullPage` screenshot of a 3000 px page dropped them (sentinel back to its author color, `matchMedia` still true), and the next `capture()` put them back. Pinned in Task 8.
- **Obscured (Task 9):** the variants page (the spike's seven covers, under a sticky header and a fixed banner) read 9 of 9 covered every time, and `opaque` matched the spike's rule in 14 of 14. A bar over the top half of a button read 6 of 9.
- **Review Focus 4 does not happen as written, flag for you.** A forward Tab walk never left a stop under a sticky header in this Chromium: 40 links under a 100 px sticky header, 0 stops covered with or without `scroll-padding-top`, because the browser scrolls the next stop up from below. Shift+Tab does leave stops under it (`#l29` covered on the way up), but the walk never goes back. Fixed content at the bottom does cover stops: a 120 px cookie banner covered 14 of 40 stops, and `scroll-padding-bottom` cut that to the 2 at the end of a page that cannot scroll further. So Task 9 pins Review Focus 4 with a bottom banner (`focus/obscured/fail.html` against `pass.html`, which adds `scroll-padding-bottom`), and a named test pins that the sticky header covers nothing on a forward walk. The skeleton's Review Focus 4 wants rewording.
- **The settle chain, my reading.** Plan 2's simplify pass skipped "one settle fewer and one shapeOf evaluate (Plan 3 owns the settle chain)" (ward#79 Review). I read the chain as settles that follow each other with no read between them: a step puts the page back and settles, and the next step changes the page again and settles again, so the first wait buys nothing. Plan 2 had one (`checkLayout` settled at 1280 px between its 320 px and 640 px reads). The keyboard group would add four more: each walk and the skip-link probe settled after putting focus and the scroll back, right before `withForcedColors` or `atViewport` changed the page and settled again. Task 10 takes those out. Measured on four fixture pages in the primary theme: the keyboard group went from 7 or 8 settles to 4 (3185 to 2554 ms, 3622 to 2188, 3260 to 2325, 3762 to 2425), layout from 6 to 5 (about 2.2 s to 1.8 s); other themes keep their one settle. The full e2e run went from 42.2 s (Task 9) to 36.0 s with Task 10's three tests added. I left the second evaluate in `shapeOf`: it is one round trip per read, and the memoizing items Plan 5 keeps are the place for it.
- **Timing on Windows:** a 100-button page through the whole group took 8.7 s in a theme that is not primary (one walk with the compare and the obscured read, about 80 ms a stop) and 19.8 s in the primary one. A walk that reaches the 500-press cap with the compare on every stop took 41.7 s (the skeleton projects about 42 s on Linux). Task 11's `walk-limit` variant is that walk.
- **Task 11's three variants, run as Task 11 writes them on the Task 10 code:** `focus-not-visible`, `keyboard-trap` and `walk-limit` all `ok` (3 variants ok, 81.6 s with the pack). So the `focus-not-visible` variant's `dark-nb` count of 2 holds: an `outline: none` button draws no outline, its band is masked, and it is `focus/forced-colors` as well as `focus/not-visible`. Task 11 needs no change for its variants. Its spec edit needs two lines more: the outline exception to the band mask, and that the compare skips a covered stop. Its Writer note on the default ring covered links only; buttons needed the exception above.
- **Decision: a covered stop is not compared.** Known limit, in the code: an element under a banner gets no verdict on its own indicator until the banner moves. The obscured rule fails the route meanwhile, so nothing passes unseen. (Superseded in part by the stress test, B4: a baseline entry for `focus/partly-obscured` would let a stop with no indicator pass unseen, so only a stop `focus/obscured` reports skips the compare, and a partly covered one is compared with the cover left out.)
- **Decision: one finding per element per rule across passes.** The forced-colors walk's caret-only finding on a field the first walk already reported becomes one finding ending "(with and without forced colors)". The forced-colors walk's own walk rules (trap, order) are dropped, since the first walk at the same width found the same.
- **Decision: the walk at 320 px runs last,** after the forced-colors walk, as the skeleton's contract orders it. Running it before forced colors leaves one chained settle either way.
- **Decision on the messages:** each names the stop's role from `StopRead.role` ("This button", "this text field"), the cover's selector for the obscured rules, and the fix (an outline, `scroll-padding`).

**Stress test, Tasks 2 to 6 (14.12.2026)**

Probes ran 14.12.2026 on Windows with the package's Playwright 1.65.2 (its Chromium headless shell, `--disable-lcd-text`, `reducedMotion: "reduce"`, 1280 x 720) against pages served from a scratch folder outside the repo, deleted after. The folded code itself was not run in a package copy: each task's red-first step is its first run.

- **A4, `:target`:** Enter on a first-stop `<a href="#nav">` whose menu `#nav:target` shows took the page from 2 tab stops to 4, with `:target` matching and the hash `#nav`; the next Tab landed on the menu's first link. `history.replaceState` back to the path left the hash empty, `:target` still matching and 4 stops. So `replaceState` does not reset `:target`, and the probe compares the tab stops before it and after its restore.
- **A4, `<base href="/">`:** Enter on `#main` loads `/#main`. In 5 of 5 runs the `page.evaluate` right after Enter threw "Execution context was destroyed" while `page.url()` still showed the old URL; after `waitForLoadState("load")` the path was `/` and the mark set before Enter was gone. So the probe checks the mark and the path, and treats a destroyed context as having left.
- **A7, the culprit's focus event:** a capture `focusin` listener on `window` saw only two of four elements that let go of focus as Tab reached them: a button that blurs itself in its `focusin` handler and one that hides itself (`display: none`) on focus. It missed a button that blurs itself in its own `focus` handler and one that removes itself on focus. A capture `focus` listener on `window` saw all four. Each left `<body>` focused with `hasFocus()` true. So `lastFocus()` listens to `focus`.
- **A2, the virtualized list:** 30 rows, each removing the first row on `focusin` unless that row holds focus: 30 Tabs focused 30 different rows, and the 31st left the page. Every focused row sat at `div:nth-of-type(1) > a` when it was read, so by selector the walk would have seen one stop.
- **A6, a menu that removes itself on Escape:** focus fell to `<body>` with `hasFocus()` true, and the next Tab reached the link after the menu.
- **A8, read, not probed:** CodeMirror's reference (codemirror.net/docs/ref, `indentWithTab`, `temporarilySetTabFocusMode`) and its changelog (`@codemirror/view` 0.19.48: the escape hatch follows an Escape no handler took) confirm the Escape-then-Tab way out.
- **A9, the cause:** with the cause kept, the `redirect-during-walk` variant would print `[cause]: Error: ... Execution context was destroyed` under my words (Task 1's probe: Playwright prints a cause's message), and its `absent` check would fail. So `assertOnRoute` keeps no cause for a destroyed context.

**Stress test, Tasks 7 to 11 (14.12.2026)**

Probes ran 14.12.2026 on Windows with the package's Playwright 1.65.2 (its Chromium headless shell, `--disable-lcd-text`, `reducedMotion: "reduce"`, 1280 x 720) on pages set with `page.setContent`, from a scratch folder outside the repo, deleted after. `pixelmatch` is not installed before Task 7, so these counts are exact: a pixel counts when any channel differs, read off the PNGs decoded in the browser. The folded code itself was not run: each task's red-first step is its first run.

- **B1, a shadow host without `delegatesFocus`:** with focus on the button inside, `document.activeElement` is the host, `host.shadowRoot.activeElement` the button, and `elementFromPoint` on the button returns the host. `host.blur()` and then `host.focus()` left `<body>` focused. Blurring the button and calling its own `focus({ preventScroll: true })` gave it focus back: `activeElement` the host, `shadowRoot.activeElement` the button, `:focus-visible` matching, and the next Tab went on past the component. Its ring 20 px out changed 0 pixels at 8 px and 620 at 32 px.
- **B3, filled email and number fields with `outline: none`:** `selectionStart` is `null`, `setSelectionRange` throws `InvalidStateError`, and `getSelection()` reads collapsed while its text is the field's value. The highlight changed 1500 pixels (email) and 660 (number) in an 8 px clip; with the content box (inside the border and the padding, rounded outward) left out, 0 for both. A text field whose selection was collapsed changed 0 either way.
- **B6, `:root { forced-color-adjust: none }` in forced colors:** a sentinel with no inline value kept `rgb(1, 2, 3)`, and so did one set to `none`; one with an inline `forced-color-adjust: auto` read `rgb(0, 0, 0)`. On that page a box-shadow ring kept 482 changed pixels, and a button with `outline: none` changed 0.
- **B8, a field with a blur handler:** a capture listener on `window` that calls `stopImmediatePropagation()` on `blur`, `focusout`, `focus` and `focusin` kept every page handler from running through a `blur()` and `focus()` pair: the field's `onblur` that inserts an error line, its own `focus` and `focusout` listeners, a capture `focusin` listener on `document` and a `focusout` listener on `body`. With the listener removed, the next `blur()` ran the field's `onblur` and `focusout` and body's `focusout`, and the error line appeared.
- **B9, a 4 px dot 16 px to the right of a button with `outline: none`:** 0 changed pixels at 8 px, 16 at 32 px.
- **B2, M5 and the trace (read, not probed):** see "Measured on Linux", M5. The spike branch has been deleted since.
- **My review, the reload and storage (probed 14.12.2026, Playwright 1.65.2):** a dialog that saves "closed" to localStorage on Escape stays closed on a plain reload; `storageState({ indexedDB: true })` before the first load and `setStorageState()` plus a sessionStorage clear before the reload bring it back, keep a key the context's own `storageState` seeded and the theme init script's key, leave `document.hasFocus()` true and one page open, and take 51 ms.
- **My review, a transparent outline in forced colors (probed):** `outline: 2px solid transparent; outline-offset: 2px; box-shadow: 0 0 0 4px` reads `rgba(0, 0, 0, 0)` without forced colors and `rgb(55, 0, 110)` with them, and the focused clip differs from the blurred one in both.

---

### Task 1: The run path: the port wait, one record per repeat, the cause on one line

Three leftovers from the ward#79 review, all on the path a run takes before any check: the consumer script fails a variant the moment port 4173 is taken, even by a server that is a few hundred milliseconds from letting go; every repeat of a route test under `--repeat-each` writes one shared record file, so a later repeat writes over an earlier one and the guard misses what the earlier one did; and the error `runCheck` rethrows keeps the original as its `cause`, which Playwright prints with the page's own line breaks.

Probed before this task was written, 14.12.2026, Playwright 1.65.2 on Windows: a test that throws `new Error("outer", { cause })` prints `[cause]: <name>: <message>` taken from `cause.message`, then only the lines of `cause.stack` that are frames (`    at ...`). A stack header that differs from the message is not printed. A cause that is not an `Error` (a string) is not printed at all. A cause's own cause is printed below it. And the clean consumer under `--repeat-each 2 --workers 1`, with a suite file that swallows an error in repeat 0 only, exits 0: repeat 1 wrote a fresh record over repeat 0's.

**Files:**
- Create: `packages/a11y/scripts/port.ts`, `packages/a11y/test/port.test.ts`
- Modify: `packages/a11y/scripts/consumer.mjs` (the port wait)
- Modify: `packages/a11y/src/records.ts` (`RunRecord.repeat`, `recordFile`, `writeRecord`, `updateRecord`)
- Modify: `packages/a11y/src/guard.ts` (`RecordAt.repeat`), `packages/a11y/src/fixture.ts` (the guard's update)
- Modify: `packages/a11y/src/route.ts` (`oneLineCause`, `runCheck`, the repeat in `runRoute` and `checkRoute`)
- Modify: `packages/a11y/src/wholeRun.ts` (`mergeRepeats`, `wholeRun`)
- Modify: `packages/a11y/fixtures/variants.mjs` (`repeat-each`, `repeat-swallowed`)
- Test: `packages/a11y/test/records.test.ts`, `packages/a11y/test/whole-run.test.ts`, `packages/a11y/test/guard.test.ts`, `packages/a11y/test/mechanics.test.ts`, `packages/a11y/test/meta.test.ts` (one `GUARDS` entry), `packages/a11y/e2e/ready.spec.ts`

**Interfaces:**
- Consumes: `oneLine` from `src/rules.ts`; `testInfo.repeatEachIndex` from Playwright; `probe`, `playwright`, `cleanup` from `test/helpers.ts`.
- Produces, from `scripts/port.ts`: `PREVIEW_PORT = 4173`; `POLL_MS = 250`; `portTaken(): Promise<boolean>` (moved from `consumer.mjs`, unchanged); `waitForPort(deadlineMs: number, deps?: { taken?, now?, sleep? }): Promise<boolean>`, true once the port is free, false when it is still taken at the deadline. `consumer.mjs` calls it with 15 000 ms before each variant.
- Produces, from `src/records.ts`: `RunRecord.repeat: number`; `recordFile(configDir, project, where, repeat)` (module-private, as today); `writeRecord(configDir, record)` keys the file by `record.repeat`; `updateRecord(configDir, project, where, repeat, change)`.
- Produces, from `src/guard.ts`: `RecordAt.repeat: number`. `runRoute` fills it from `testInfo.repeatEachIndex`.
- Produces, from `src/wholeRun.ts`: `mergeRepeats(records: RunRecord[]): RunRecord[]`, one record per project and route: the lowest repeat's fields, `ran` and `matched` as unions, `finished` only when every repeat finished, `threw` when any repeat threw. `wholeRun` hands `guardErrors` every record and `afterRun` the merged ones.
- Produces, in `src/route.ts`: `runCheck` keeps its signature; its error's `cause` is a one-line copy of what the group threw (module-private `oneLineCause`). `RunError` is still wrapped like any other error here: Task 3 makes it pass through.

- [ ] **Step 0: Run every suite once and record the baseline**

Run in `packages/a11y`: `npm run lint && npm run typecheck && npm test`, then `npm run test:e2e`, then `npm run test:a11y`.
Then in the Ward root: `npm run lint && npm test`.
Expected: all green, nothing changed yet. Read four totals off the output and write them into the SDD ledger for this plan as the baseline every later task adds to:
- `npm test` in `packages/a11y`: the `ℹ tests` line (and `ℹ pass` equal to it).
- `npm run test:e2e`: the `N passed` line.
- `npm run test:a11y`: the `N variants ok` line.
- `npm test` in the root: the `ℹ tests` line.

If any of them is red on an untouched `feat/a11y-keyboard`, stop and report it before changing anything.

- [ ] **Step 1: Write the failing test for the port wait**

`packages/a11y/test/port.test.ts`:

```ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { POLL_MS, waitForPort } from "../scripts/port.ts";

// A fake clock: sleep moves it on, and the probe answers from a list.
function fake(answers: boolean[]) {
  let time = 0;
  const asked: number[] = [];
  const slept: number[] = [];
  return {
    asked,
    slept,
    taken: async (): Promise<boolean> => {
      asked.push(time);
      return answers.shift() ?? true;
    },
    now: (): number => time,
    sleep: async (ms: number): Promise<void> => {
      slept.push(ms);
      time += ms;
    },
  };
}

test("a free port is free at once, with no wait", async () => {
  const clock = fake([false]);
  assert.equal(await waitForPort(15_000, clock), true);
  assert.deepEqual(clock.asked, [0]);
  assert.deepEqual(clock.slept, []);
});

test("a port that frees up within the deadline is waited for, every 250 ms", async () => {
  const clock = fake([true, true, true, false]);
  assert.equal(await waitForPort(15_000, clock), true);
  assert.equal(POLL_MS, 250);
  assert.deepEqual(clock.asked, [0, 250, 500, 750]);
  assert.deepEqual(clock.slept, [250, 250, 250]);
});

test("a port still taken at the deadline is not free, and the last ask is at the deadline", async () => {
  const clock = fake([]);
  assert.equal(await waitForPort(1000, clock), false);
  assert.deepEqual(clock.asked, [0, 250, 500, 750, 1000]);
});
```

Run in `packages/a11y`: `node --test test/port.test.ts`
Expected: FAIL, the file does not load: `Cannot find module` for `../scripts/port.ts`.

- [ ] **Step 2: Write the port helper and wire it into the consumer script**

`packages/a11y/scripts/port.ts` (Node 26 imports it from `consumer.mjs` with its types stripped; it is outside `files`, so it is never packed):

```ts
import { connect } from "node:net";
import { setTimeout as sleepFor } from "node:timers/promises";

// The port the package's preview server listens on. A variant whose server
// outlived its run keeps it bound, and every variant after it then tests that
// old server or fails to start its own.
export const PREVIEW_PORT = 4173;

// How often the wait asks again.
export const POLL_MS = 250;

// Whether anything answers on the preview port, over IPv4 or IPv6.
export function portTaken(): Promise<boolean> {
  const probe = (host: string): Promise<boolean> =>
    new Promise((resolve) => {
      const socket = connect({ host, port: PREVIEW_PORT });
      socket.setTimeout(1000);
      socket.once("connect", () => {
        socket.destroy();
        resolve(true);
      });
      socket.once("timeout", () => {
        socket.destroy();
        resolve(false);
      });
      socket.once("error", () => resolve(false));
    });
  return Promise.all([probe("127.0.0.1"), probe("::1")]).then((hits) => hits.includes(true));
}

export interface PortWait {
  taken?: () => Promise<boolean>;
  now?: () => number;
  sleep?: (ms: number) => Promise<unknown>;
}

// A server that just shut down can hold the port for a moment, so the wait
// asks every 250 ms until the port is free or deadlineMs has passed. True
// when the port is free. The probe and the clock can be handed in, so a
// test needs no socket and no real time.
export async function waitForPort(
  deadlineMs: number,
  { taken = portTaken, now = Date.now, sleep = sleepFor }: PortWait = {},
): Promise<boolean> {
  const end = now() + deadlineMs;
  for (;;) {
    if (!(await taken())) return true;
    if (now() >= end) return false;
    await sleep(POLL_MS);
  }
}
```

In `packages/a11y/scripts/consumer.mjs`, remove the line:

```js
import { connect } from "node:net";
```

and replace:

```js
import { VARIANTS } from "../fixtures/variants.mjs";
```

with:

```js
import { VARIANTS } from "../fixtures/variants.mjs";
import { PREVIEW_PORT, waitForPort } from "./port.ts";
```

Replace the whole block from `// The port the package's preview server listens on.` down to the closing brace of `function portTaken()` (the `PREVIEW_PORT` constant and `portTaken`, which now live in `port.ts`) with:

```js
// How long a variant waits for the port before it fails: a server that
// Playwright just stopped can take a moment to let go of it.
const PORT_WAIT_MS = 15_000;
```

In `main()`, replace:

```js
      if (await portTaken()) {
        failed++;
        const holder = previous
          ? `The last variant that ran, ${previous}, left its server bound.`
          : "No variant has run yet, so another program holds it.";
        console.log(`FAIL ${variant.name}`);
        console.log(`     port ${PREVIEW_PORT} was taken before it started. ${holder}`);
```

with:

```js
      if (!(await waitForPort(PORT_WAIT_MS))) {
        failed++;
        const holder = previous
          ? `The last variant that ran, ${previous}, left its server bound.`
          : "No variant has run yet, so another program holds it.";
        console.log(`FAIL ${variant.name}`);
        console.log(
          `     port ${PREVIEW_PORT} was still taken ${PORT_WAIT_MS / 1000} s after the variant was due to start. ${holder}`,
        );
```

Run in `packages/a11y`: `npx biome check --write scripts/port.ts scripts/consumer.mjs test/port.test.ts` then `node --test test/port.test.ts`
Expected: 3 passed.

- [ ] **Step 3: Write the failing tests for one record per repeat**

In `packages/a11y/test/records.test.ts`, the `record` helper gains `repeat: 0` after `threw: false`:

```ts
  guarded: true,
  threw: false,
  repeat: 0,
  ...over,
```

Every `updateRecord` call in that file gains the repeat before the change:

```ts
    updateRecord(dir, "dark-nb", "/about", 0, { threw: true });
    updateRecord(dir, "dark-nb", "/about", 0, { status: "passed" });
```

```ts
    updateRecord(dir, "dark-nb", "/gone", 0, { threw: true });
```

and append:

```ts
test("each repeat of a route keeps its own record, and an update reaches its repeat only", () => {
  const dir = mkdtempSync(join(tmpdir(), "ward-a11y-records-"));
  try {
    writeRecord(dir, record({ repeat: 0 }));
    writeRecord(dir, record({ repeat: 1 }));
    updateRecord(dir, "dark-nb", "/about", 0, { threw: true });
    const byRepeat = Object.fromEntries(readRecords(dir).map((run) => [run.repeat, run]));
    assert.equal(readRecords(dir).length, 2);
    assert.deepEqual(byRepeat[0], record({ repeat: 0, threw: true }));
    assert.deepEqual(byRepeat[1], record({ repeat: 1 }));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
```

In `packages/a11y/test/guard.test.ts`, replace the shared record:

```ts
const at: RecordAt = { configDir: "/repo", project: "dark-nb", where: "/about" };
```

with:

```ts
const at: RecordAt = { configDir: "/repo", project: "dark-nb", where: "/about", repeat: 0 };
```

In `packages/a11y/test/whole-run.test.ts`, change the import from `../src/wholeRun.ts` to:

```ts
import { duplicateTitles, guardErrors, mergeRepeats, wholeRun } from "../src/wholeRun.ts";
```

give the `record` helper `repeat: 0` after `threw: false`:

```ts
  guarded: true,
  threw: false,
  repeat: 0,
  ...over,
```

and append (write this block with the Write or Edit tool: it holds regular expressions with backslashes):

```ts
// complete, with every route run twice, as --repeat-each 2 does.
const twice = complete.flatMap((run) => [run, { ...run, repeat: 1 }]);

test("two repeats of a route are one route: a clean run stays clean, with no duplicate title", () => {
  assert.deepEqual(wholeRun({ expected, records: twice, entries: [], ci: true }), {
    errors: [],
    notes: [],
  });
  assert.deepEqual(duplicateTitles(mergeRepeats(twice)), []);
  assert.equal(mergeRepeats(twice).length, complete.length);
});

test("merged repeats keep the first repeat's title and the union of what ran and matched", () => {
  const key = entryKey(entry());
  const [merged] = mergeRepeats([
    record({ where: "/about", title: "Om", ran: ["structure/main"], repeat: 1, matched: [key] }),
    record({ where: "/about", title: "Om oss", ran: ["structure/one-h1"], repeat: 0 }),
  ]);
  assert.equal(merged?.title, "Om oss");
  assert.deepEqual(merged?.ran.toSorted(), ["structure/main", "structure/one-h1"]);
  assert.deepEqual(merged?.matched, [key]);
});

test("an entry matched in one repeat only is not stale", () => {
  const records = twice.map((run) =>
    run.project === "light-nb" && run.where === "/about" && run.repeat === 1
      ? { ...run, matched: [entryKey(entry())] }
      : run,
  );
  assert.deepEqual(wholeRun({ expected, records, entries: [entry()], ci: true }).errors, []);
});

test("a repeat that did not finish stops the whole-run checks, though the other repeat did", () => {
  const records = twice.map((run) =>
    run.where === "/about" && run.project === "dark-nb" && run.repeat === 1
      ? { ...run, finished: false }
      : run,
  );
  const result = wholeRun({ expected, records, entries: [entry()], ci: true });
  assert.deepEqual(result.errors, []);
  assert.match(result.notes[0] ?? "", /1 route test did not finish/);
});

test("the guard reads every repeat: a swallowed error in one repeat fails the run", () => {
  const records = twice.map((run) =>
    run.where === "/about" && run.project === "dark-nb" && run.repeat === 0
      ? { ...run, threw: true, status: "passed" }
      : run,
  );
  const { errors } = wholeRun({ expected, records, entries: [], ci: true });
  assert.equal(errors.length, 1);
  assert.match(errors[0] ?? "", /1 route test passed while the route threw or was still running/);
  assert.match(errors[0] ?? "", /The first is \/about in dark-nb\./);
});
```

Run in `packages/a11y`: `npm test`
Expected: FAIL. `test/whole-run.test.ts` does not load (`mergeRepeats` is not exported). In `test/records.test.ts` the new test fails: one file holds both repeats, so `readRecords` returns 1 record, not 2.

Run: `npm run typecheck`
Expected: errors that `repeat` does not exist in type `RunRecord` and `RecordAt`, that `updateRecord` expects 4 arguments and got 5, and that `mergeRepeats` has no export.

- [ ] **Step 4: Add the consumer variants that show the overwrite, and see the second one fail**

In `packages/a11y/fixtures/variants.mjs`, add these two entries to `VARIANTS` after the `suite-retries` variant and before `build-missing`:

```js
  {
    // Every route test twice, as --repeat-each 2 runs it. Each repeat keeps
    // its own record, and the whole-run checks read a route once.
    name: "repeat-each",
    args: ["--repeat-each", "2"],
    env: { CI: "1" },
    exit: 0,
    output: [/\b20 passed\b/],
    absent: [/structure\/title-duplicate/, /whole-run checks/, /route tests? passed while/],
  },
  {
    // Two repeats of one route, one after the other in one worker: the
    // first throws and the suite file swallows it, the second passes. With
    // one record for both, the second wrote over the first and the run
    // passed.
    name: "repeat-swallowed",
    args: [
      "--repeat-each",
      "2",
      "--workers",
      "1",
      "--project",
      "dark-nb",
      "--grep",
      "a11y:nb /about",
    ],
    files: {
      "e2e/a11y/suite.spec.ts": `import { defineSuite, test } from "@malinfossum/ward-a11y";

defineSuite((title, body) =>
  test(title, async ({ page }, testInfo) => {
    if (testInfo.repeatEachIndex === 0) {
      await page.addInitScript(() => {
        document.addEventListener("DOMContentLoaded", () => {
          document.querySelector("main")?.insertAdjacentHTML("beforeend", "<h3>Hopper over h2</h3>");
        });
      });
    }
    try {
      await body({ page }, testInfo);
    } catch {
      // Swallowed.
    }
  }),
);
`,
    },
    exit: 1,
    output: [
      /\b2 passed\b/,
      /1 route test passed while the route threw or was still running/,
      /The first is \/about in dark-nb\./,
    ],
  },
```

In `packages/a11y/test/meta.test.ts`, add to `GUARDS` after the `"a route test that runs again after a failure"` entry:

```ts
  "a repeat that writes over another repeat's record": [
    "fixtures/variants.mjs",
    'name: "repeat-swallowed"',
  ],
```

Run in `packages/a11y`: `npx biome check --write fixtures/variants.mjs test/meta.test.ts` then `npm run test:a11y -- repeat-each repeat-swallowed`
Expected: `ok   repeat-each` and `FAIL repeat-swallowed` with `exit code 0, expected 1` and `the output lacks /1 route test passed while the route threw or was still running/`. The tail shows `2 passed` and the finding the reporter printed: Playwright and the reporter saw it, the guard did not.

- [ ] **Step 5: Key the record by the repeat and merge repeats after the run**

In `packages/a11y/src/records.ts`, add the field at the end of `RunRecord`, after `retry?: number;`:

```ts
  // Which repeat of the route test this is: testInfo.repeatEachIndex, 0
  // unless the command line set --repeat-each. Each repeat keeps its own
  // record, so a later repeat never writes over what an earlier one found.
  repeat: number;
```

Replace `recordFile`, `writeRecord` and the head of `updateRecord`:

```ts
// A hash, because a scenario's title can hold what a file name cannot.
function recordFile(configDir: string, project: string, where: string): string {
  const name = createHash("sha256").update(`${project}\n${where}`).digest("hex");
  return join(recordsDir(configDir), `${name.slice(0, 32)}.json`);
}

export function writeRecord(configDir: string, record: RunRecord): void {
  mkdirSync(recordsDir(configDir), { recursive: true });
  writeFileSync(recordFile(configDir, record.project, record.where), JSON.stringify(record));
}

// Changes some fields of a record already written. A route that wrote no
// record never started, so there is nothing to change.
export function updateRecord(
  configDir: string,
  project: string,
  where: string,
  change: Partial<RunRecord>,
): void {
  const file = recordFile(configDir, project, where);
```

with (Write or Edit tool: the template literals hold `\n`):

```ts
// A hash, because a scenario's title can hold what a file name cannot. The
// repeat is part of it: --repeat-each runs a route more than once in one
// project, and one file would keep only the repeat that wrote last.
function recordFile(configDir: string, project: string, where: string, repeat: number): string {
  const name = createHash("sha256").update(`${project}\n${where}\n${repeat}`).digest("hex");
  return join(recordsDir(configDir), `${name.slice(0, 32)}.json`);
}

export function writeRecord(configDir: string, record: RunRecord): void {
  mkdirSync(recordsDir(configDir), { recursive: true });
  writeFileSync(
    recordFile(configDir, record.project, record.where, record.repeat),
    JSON.stringify(record),
  );
}

// Changes some fields of a record already written. A route that wrote no
// record never started, so there is nothing to change.
export function updateRecord(
  configDir: string,
  project: string,
  where: string,
  repeat: number,
  change: Partial<RunRecord>,
): void {
  const file = recordFile(configDir, project, where, repeat);
```

In `packages/a11y/src/guard.ts`, `RecordAt` gains the repeat:

```ts
export interface RecordAt {
  configDir: string;
  project: string;
  where: string;
  // testInfo.repeatEachIndex: each repeat of a route test has its own record.
  repeat: number;
}
```

In `packages/a11y/src/fixture.ts`, replace:

```ts
        updateRecord(at.configDir, at.project, at.where, {
```

with:

```ts
        updateRecord(at.configDir, at.project, at.where, at.repeat, {
```

In `packages/a11y/src/route.ts`, in `runRoute`, replace:

```ts
    where: normalizeRoute(route),
  };
```

with:

```ts
    where: normalizeRoute(route),
    repeat: testInfo.repeatEachIndex,
  };
```

and:

```ts
    updateRecord(at.configDir, at.project, at.where, { threw: true });
```

with:

```ts
    updateRecord(at.configDir, at.project, at.where, at.repeat, { threw: true });
```

In `checkRoute`, replace:

```ts
  const { configDir, project, where } = at;
```

with:

```ts
  const { configDir, project, where, repeat } = at;
```

and give both `writeRecord` calls the repeat as their last field. The first one ends:

```ts
    ran: [],
    finished: false,
    guarded,
    threw: false,
    repeat,
  });
```

and the second one ends:

```ts
    ran,
    finished: true,
    guarded,
    threw: false,
    repeat,
  });
```

In `packages/a11y/src/wholeRun.ts`, replace:

```ts
// The checks that need the whole run. The guard errors come first and always
// count; the rest only mean something when every route ran in every project.
export function wholeRun(input: WholeRunInput): { errors: string[]; notes: string[] } {
  const rest = afterRun(input);
  return { errors: [...guardErrors(input.records), ...rest.errors], notes: rest.notes };
}
```

with (Write or Edit tool: the key holds `\n`):

```ts
const union = (a: string[], b: string[]): string[] => [...new Set([...a, ...b])];

// One record per route in each project. --repeat-each runs a route test more
// than once, and each repeat keeps its own record. The checks after the run
// read the route once: the first repeat's title, every rule that ran and
// every entry that matched in any repeat, and a repeat that did not finish
// or threw counts for the route.
export function mergeRepeats(records: RunRecord[]): RunRecord[] {
  const byRoute = new Map<string, RunRecord>();
  for (const run of records.toSorted((a, b) => a.repeat - b.repeat)) {
    const key = `${run.project}\n${run.where}`;
    const seen = byRoute.get(key);
    byRoute.set(
      key,
      seen === undefined
        ? run
        : {
            ...seen,
            ran: union(seen.ran, run.ran),
            matched: union(seen.matched, run.matched),
            finished: seen.finished && run.finished,
            threw: seen.threw || run.threw,
          },
    );
  }
  return [...byRoute.values()];
}

// The checks that need the whole run. The guard errors come first, read every
// repeat and always count; the rest read one merged record per route and only
// mean something when every route ran in every project.
export function wholeRun(input: WholeRunInput): { errors: string[]; notes: string[] } {
  const rest = afterRun({ ...input, records: mergeRepeats(input.records) });
  return { errors: [...guardErrors(input.records), ...rest.errors], notes: rest.notes };
}
```

`guardErrors` stays as it is: it gets every record, so a swallowed error in any repeat is a guard error.

- [ ] **Step 6: Run the record tests and the two variants to see them pass**

Run in `packages/a11y`: `npx biome check --write src/records.ts src/guard.ts src/fixture.ts src/route.ts src/wholeRun.ts test/records.test.ts test/guard.test.ts test/whole-run.test.ts` then `npm run typecheck && npm test`
Expected: typecheck clean; `npm test` is the Step 0 count plus 9 (3 port, 1 records, 5 whole-run), all pass.

Run: `npm run test:a11y -- repeat-each repeat-swallowed suite-swallows suite-retries`
Expected: `4 variants ok`. `repeat-swallowed` now exits 1 with `1 route test passed while the route threw or was still running` and `The first is /about in dark-nb.`

- [ ] **Step 7: Write the failing tests for a cause on one line**

In `packages/a11y/e2e/ready.spec.ts`, replace the whole test `"a check that throws names the check and the route on one line, with the cause kept"` with these two (Write or Edit tool: they hold `\n` and a regular expression):

```ts
test("a check that throws names the check and the route on one line, with the cause kept on one line", async ({
  page,
}) => {
  const cause = new TypeError("ward-a11y: boom\non two lines\n::error::spoofed");
  const check = {
    name: "layout",
    everyTheme: false,
    run: async (): Promise<Finding[]> => {
      throw cause;
    },
  };
  const failure = await runCheck(check, page, ctx, oneLine("/a\n::error title=x::y")).catch(
    (error: Error) => error,
  );
  expect((failure as Error).message).toBe(
    "ward-a11y: the layout check failed on /a ::error title=x::y: boom on two lines ::error::spoofed",
  );
  // Playwright prints a cause's name and message, then its frame lines.
  const kept = (failure as Error).cause as Error;
  expect(kept.name).toBe("TypeError");
  expect(kept.message).toBe("ward-a11y: boom on two lines ::error::spoofed");
  const [header, ...frames] = (kept.stack ?? "").split("\n");
  expect(header).toBe("TypeError: ward-a11y: boom on two lines ::error::spoofed");
  // Every frame of the original, and nothing else.
  expect(frames).toEqual((cause.stack ?? "").split("\n").slice(3));
  expect(frames.length).toBeGreaterThan(0);
  for (const frame of frames) expect(frame).toMatch(/^\s+at /);
});

test("a check that throws something other than an Error keeps it as the cause", async ({
  page,
}) => {
  const check = {
    name: "layout",
    everyTheme: false,
    run: async (): Promise<Finding[]> => {
      throw "a\nstring";
    },
  };
  const failure = await runCheck(check, page, ctx, "/a").catch((error: Error) => error);
  expect((failure as Error).message).toBe("ward-a11y: the layout check failed on /a: a string");
  expect((failure as Error).cause).toBe("a\nstring");
});
```

`slice(3)`: the original's stack starts with its three message lines, `TypeError: ward-a11y: boom`, `on two lines` and `::error::spoofed`, and its frames follow.

Append to `packages/a11y/test/mechanics.test.ts`, which holds Playwright to what the fix relies on (Write or Edit tool: the generated spec holds `\\n`, which must reach the file as two characters):

```ts
test("Playwright prints an error's cause as its name and message, then only the frame lines of its stack", () => {
  const dir = probe({
    "playwright.config.mjs": 'export default { testDir: ".", reporter: "line" };\n',
    "a.spec.mjs": [
      'import { test } from "@playwright/test";',
      'test("throws", () => {',
      '  const cause = new Error("the cause on one line");',
      '  cause.stack = ["Error: a header", "that is not a frame", "    at frame (x.mjs:1:1)"].join("\\n");',
      '  throw new Error("the outer error", { cause });',
      "});",
      "",
    ].join("\n"),
  });
  try {
    const { status, output } = playwright(dir);
    assert.equal(status, 1, output);
    assert.match(output, /\[cause\]: Error: the cause on one line\r?\n\s+at frame \(x\.mjs:1:1\)/);
  } finally {
    cleanup(dir);
  }
});
```

Run in `packages/a11y`: `npm run test:e2e -- e2e/ready.spec.ts`
Expected: FAIL in the first new test: `kept.message` is `ward-a11y: boom\non two lines\n::error::spoofed`, because the cause is still the original object. The string test passes already.

Run: `node --test test/mechanics.test.ts`
Expected: PASS, including the new test: Playwright 1.65.2 prints the cause's message and the frame line, and neither stack header line (probed 14.12.2026). It is there so a Playwright bump that starts printing the stack as it is fails here.

- [ ] **Step 8: Put the cause on one line**

In `packages/a11y/src/route.ts`, replace:

```ts
// Runs one check group. An error from inside it (Playwright's, the page's, or
// my own) names the group and the route, on one line, with the original
// error kept as its cause. `shown` is the route already through oneLine.
```

with (Write or Edit tool: it holds a regular expression):

```ts
// The error a check threw, as the cause of the error that names the group.
// Playwright prints a cause as its name and message, then the lines of its
// stack that are frames. The message may hold the page's text, so the copy
// has it on one line, and its stack is that line and the original frames.
// Playwright does not print a cause that is not an Error, so that stays.
function oneLineCause(error: unknown): unknown {
  if (!(error instanceof Error)) return error;
  const copy = new Error(oneLine(error.message));
  copy.name = error.name;
  const header = `${error.name}: ${error.message}`;
  const stack = error.stack ?? "";
  const rest = stack.startsWith(header) ? stack.slice(header.length) : stack;
  const frames = rest.split("\n").filter((line) => /^\s+at /.test(line));
  copy.stack = [`${copy.name}: ${copy.message}`, ...frames].join("\n");
  return copy;
}

// Runs one check group. An error from inside it (Playwright's, the page's, or
// my own) names the group and the route, on one line, with the original
// error kept as its cause, on one line too. `shown` is the route already
// through oneLine.
```

In `runCheck`, replace:

```ts
      cause: error,
```

with:

```ts
      cause: oneLineCause(error),
```

Run in `packages/a11y`: `npx biome check --write src/route.ts e2e/ready.spec.ts test/mechanics.test.ts` then `npm run test:e2e -- e2e/ready.spec.ts`
Expected: every test in the file passes, the two new ones included.

- [ ] **Step 9: Run every suite**

Run in `packages/a11y`: `npm run lint && npm run typecheck && npm test && npm run test:e2e && npm run test:a11y`
Expected: `npm test` is the Step 0 count plus 10 (3 port, 1 records, 5 whole-run, 1 mechanics), all pass, and the meta-test passes with the new guard. `npm run test:e2e` is the Step 0 count plus 1 (the old cause test was replaced by two). `npm run test:a11y` ends with the Step 0 `variants ok` count plus 2 (`repeat-each`, `repeat-swallowed`).

Then in the Ward root: `npm run lint && npm test`, both green with the Step 0 count.

- [ ] **Step 10: Commit**

```bash
git add packages/a11y/scripts/port.ts packages/a11y/scripts/consumer.mjs packages/a11y/src/records.ts packages/a11y/src/guard.ts packages/a11y/src/fixture.ts packages/a11y/src/route.ts packages/a11y/src/wholeRun.ts packages/a11y/fixtures/variants.mjs packages/a11y/test/port.test.ts packages/a11y/test/records.test.ts packages/a11y/test/guard.test.ts packages/a11y/test/whole-run.test.ts packages/a11y/test/mechanics.test.ts packages/a11y/test/meta.test.ts packages/a11y/e2e/ready.spec.ts
git commit -m "Wait for the preview port between consumer variants, keep one run record per repeat, and print a check's cause on one line"
```

---

### Task 2: Plan 2 minors: opacity-0 ancestors in target-44, the LOSS wording, autocomplete "" and "on"

Three small gaps from the ward#79 review. `measureTargets` reads a control's own opacity only, so a 20 px button inside a panel that faded out to `opacity: 0` is still a target finding; `outOfSight(el)` in `pageHelpers()` already walks the ancestors and crosses shadow roots to their hosts. The text-spacing and zoom messages say a box "cuts off its text" when the clipping detector also counts links, buttons and labeled images, and the reflow messages already say "content". And `forms/autocomplete` accepts any attribute, so `autocomplete=""` and `autocomplete="on"`, which name no token, pass.

**Files:**
- Modify: `packages/a11y/src/checks/layout.ts` (`measureTargets`, `LOSS`)
- Modify: `packages/a11y/src/checks/forms.ts` (the autocomplete read and its message)
- Modify: `packages/a11y/fixtures/site/layout/target-44/pass.html`, `packages/a11y/fixtures/site/layout/target-44/fail.html` (the custom switch, stress test A5), `packages/a11y/fixtures/site/forms/autocomplete/fail.html`, `packages/a11y/fixtures/site/forms/autocomplete/pass.html`
- Modify: `docs/specs/2026-12-01-a11y-package-design.md` (the Forms row)
- Test: `packages/a11y/test/layout.test.ts`, `packages/a11y/e2e/layout.spec.ts`, `packages/a11y/e2e/forms.spec.ts`

**Interfaces:**
- Consumes: `globalThis.__wardA11y.outOfSight` from `src/inpage.ts` (exists, unchanged); `CLIP_REASON` in `src/checks/layout.ts` (exists, unchanged); `zoomFindings`, `spacingFindings`, `undersizedTargets` from `src/checks/layout.ts`.
- Produces: no new exports. `undersizedTargets` and the `layout/target-44` findings leave out a control under an ancestor at `opacity: 0` unless one of its labels shows (stress test A5). The `layout/text-spacing` and `layout/zoom-200` messages say "content" in all four loss phrases. `forms/autocomplete` also fails a value that is empty or `on` after trimming, in any case, and its message says which of the three it saw. `off` still passes.

- [ ] **Step 1: Write the failing e2e for a target under an ancestor at opacity 0**

In `packages/a11y/fixtures/site/layout/target-44/pass.html`, add this line inside `<main>`, after the `<p>Les <a href="/">vilkårene</a> før du går videre.</p>` line:

```html
      <div id="faded" style="opacity: 0"><button id="ghost" type="button" aria-label="Lukk" style="width: 20px; height: 20px; padding: 0">x</button></div>
```

Append to `packages/a11y/e2e/layout.spec.ts`:

```ts
test("a 20 px button inside a wrapper at opacity 0 is no target until the wrapper shows", async ({
  page,
}) => {
  await page.goto("/layout/target-44/pass");
  expect(await undersizedTargets(page)).toEqual([]);
  await page.evaluate(() => {
    document.querySelector<HTMLElement>("#faded")?.style.setProperty("opacity", "1");
  });
  const found = await undersizedTargets(page);
  expect(found.map((target) => target.target)).toEqual(["#ghost"]);
});
```

In `packages/a11y/fixtures/site/layout/target-44/fail.html`, add this line inside `<main>`, right after the `<label ...><input id="tiny" ...> Varsler</label>` line (stress test A5: a custom switch whose input sits in a wrapper at opacity 0 inside a label that shows; the label is what the pointer hits, and it is 20 px tall):

```html
      <label id="sound" style="display: inline-block; height: 20px; line-height: 20px; position: relative"><span style="opacity: 0; position: absolute"><input id="switch" type="checkbox"></span> Lyd</label>
```

In `packages/a11y/e2e/layout.spec.ts`, in the test `"a 32 px button and a hidden checkbox in a 20 px label are target findings"`, replace:

```ts
    ["layout/target-44", "#p2"],
    ["layout/target-44", "#tiny"],
  ]);
  expect(findings[0]?.message).toContain("32 × 32 px at 320 px and 32 × 32 px at 1280 px");
  expect(findings[6]?.message).toMatch(/× 20 px at 320 px and [\d.]+ × 20 px at 1280 px/);
```

with:

```ts
    ["layout/target-44", "#p2"],
    ["layout/target-44", "#switch"],
    ["layout/target-44", "#tiny"],
  ]);
  expect(findings[0]?.message).toContain("32 × 32 px at 320 px and 32 × 32 px at 1280 px");
  // The switch's input sits in a wrapper at opacity 0: its label is measured.
  expect(findings[6]?.message).toMatch(/× 20 px at 320 px and [\d.]+ × 20 px at 1280 px/);
  expect(findings[7]?.message).toMatch(/× 20 px at 320 px and [\d.]+ × 20 px at 1280 px/);
```

Write this with the Edit tool: it holds a regular expression with backslashes.

Run in `packages/a11y`: `npm run test:e2e -- e2e/layout.spec.ts`
Expected: FAIL, 6 tests, each with `#ghost` among the targets: `layout/target-44: the passing page is clean`, `a 43.6 px button is under 44 px, and the message gives its size to one decimal`, `a skip link, a link in a sentence and a checkbox in a 44 px label, shown or hidden, are not undersized`, `skip links above the page and a button in a drawer slid out are no targets, a 30 px link on the page is`, `a button that grows to 44 px above 768 px fails at 320 px only`, and the new test (probed on a copy of the package, 14.12.2026: the first five fail on the page change alone). The fail-page test with `#switch` passes on the old code, which measures the switch through its label: it guards Step 2, where a skip on `outOfSight(el)` alone would drop the switch (stress test A5).

- [ ] **Step 2: Skip a target nobody can see**

In `packages/a11y/src/checks/layout.ts`, in `measureTargets`, replace:

```ts
  const { selector, rendered, visuallyHidden, offScreen, clippers, clipTo } = globalThis.__wardA11y;
```

with:

```ts
  const { selector, rendered, visuallyHidden, offScreen, clippers, clipTo, outOfSight } =
    globalThis.__wardA11y;
```

and in its loop replace:

```ts
    if (!rendered(el) || el.matches(":disabled")) continue;
```

with:

```ts
    // outOfSight is also true for an element under an ancestor at opacity 0,
    // across shadow roots: a control inside a panel that faded out is no
    // target, though it is still rendered. A custom switch hides its input
    // in a wrapper at opacity 0 inside a label that shows, and the pointer
    // hits that label, so a control is left out only when every label of it
    // is out of sight too. Its own opacity 0 is read by boxOf.
    const labels = [...((el as Partial<HTMLInputElement>).labels ?? [])];
    if (!rendered(el) || el.matches(":disabled")) continue;
    if (outOfSight(el) && labels.every(outOfSight)) continue;
```

`rendered` stays in the destructuring: the first line keeps skipping a control that is not rendered at all, as before, and `boxOf` still uses it for the labels. A control with no labels (`#ghost`) has `labels.every(outOfSight)` true, so it is skipped on its ancestor alone.

Run in `packages/a11y`: `npx biome check --write src/checks/layout.ts e2e/layout.spec.ts` then `npm run test:e2e -- e2e/layout.spec.ts`
Expected: every test in the file passes.

- [ ] **Step 3: Write the failing tests for the loss wording**

In `packages/a11y/test/layout.test.ts`, in the test `"text spacing fails what the override newly cuts off, once per element"`, replace:

```ts
    /cuts off its text sideways and cuts off its text at the bottom/,
```

with:

```ts
    /cuts off its content sideways and cuts off its content at the bottom/,
```

In the test `"text that starts to end in an ellipsis under the override counts"`, replace:

```ts
  assert.match(findings[0]?.message ?? "", /ends its text in an ellipsis/);
```

with:

```ts
  assert.match(findings[0]?.message ?? "", /ends its content in an ellipsis/);
```

and append:

```ts
test("every kind of loss names content, since a clip can cut off a link or an image", () => {
  const kinds: [Clip["axis"], Clip["kind"], string][] = [
    ["x", "hidden", "cuts off its content sideways"],
    ["y", "hidden", "cuts off its content at the bottom"],
    ["x", "ellipsis", "ends its content in an ellipsis"],
    ["y", "clamp", "cuts off its content at its line clamp"],
  ];
  for (const [axis, kind, words] of kinds) {
    const [found] = zoomFindings("/", [clip({ axis, kind })]);
    const message = found?.message ?? "";
    assert.ok(message.includes(`this element ${words}.`), message);
    assert.ok(!message.includes("its text"), message);
  }
});
```

Run in `packages/a11y`: `node --test test/layout.test.ts`
Expected: FAIL, 3 tests: the two changed assertions and the new test, each on a message that still says "its text".

- [ ] **Step 4: Say content**

In `packages/a11y/src/checks/layout.ts`, replace:

```ts
// How content is lost, by axis and kind. Scrolling loses nothing.
const LOSS: Record<string, string> = {
  "x hidden": "cuts off its text sideways",
  "y hidden": "cuts off its text at the bottom",
  "x ellipsis": "ends its text in an ellipsis",
  "y clamp": "cuts its text off at its line clamp",
};
```

with:

```ts
// How content is lost, by axis and kind: the reflow reasons for a box that
// hides its overflow, and the two kinds that cut off on purpose. The clipping
// detector counts text, focusable elements and images, so the words say
// content. lost() drops scrolling before anything reads this.
const LOSS: Record<string, string> = {
  ...CLIP_REASON,
  "x ellipsis": "ends its content in an ellipsis",
  "y clamp": "cuts off its content at its line clamp",
};
```

`CLIP_REASON` is declared above it and already holds `"x hidden": "cuts off its content sideways"` and `"y hidden": "cuts off its content at the bottom"`. Its `"x scroll"` entry comes along and is never read here, because `clipFindings` keeps only the clips `lost()` passes.

And replace the comment above `clipFindings`:

```ts
// not, under one rule. sentence gets how the element loses its text.
```

with:

```ts
// not, under one rule. sentence gets how the element loses its content.
```

Run in `packages/a11y`: `npx biome check --write src/checks/layout.ts test/layout.test.ts` then `node --test test/layout.test.ts`
Expected: all pass.

- [ ] **Step 5: Write the failing e2e for an empty or "on" autocomplete**

`packages/a11y/fixtures/site/forms/autocomplete/fail.html` gains two fields with no token, so the page still fails with this rule alone (no paste handler, so `forms/paste-blocked` stays quiet):

```html
<!doctype html>
<html lang="nb" data-theme="dark">
  <head><meta charset="utf-8"><title>Autocomplete, fail</title></head>
  <body>
    <main>
      <h1>Kontakt</h1>
      <form>
        <label for="email">E-post</label>
        <input id="email" type="email">
        <label for="tel">Telefon</label>
        <input id="tel" type="tel" autocomplete=" ">
        <label for="password">Passord</label>
        <input id="password" type="password" autocomplete="ON">
      </form>
    </main>
  </body>
</html>
```

`packages/a11y/fixtures/site/forms/autocomplete/pass.html` keeps its `off` field and gains one in another case with spaces around it, a field for a friend's address:

```html
<!doctype html>
<html lang="nb" data-theme="dark">
  <head><meta charset="utf-8"><title>Autocomplete, pass</title></head>
  <body>
    <main>
      <h1>Kontakt</h1>
      <form>
        <label for="email">E-post</label>
        <input id="email" type="email" autocomplete="email">
        <label for="tel">Telefon</label>
        <input id="tel" type="tel" autocomplete="tel">
        <label for="contact-tel">Telefon til kontaktperson</label>
        <input id="contact-tel" type="tel" autocomplete="off">
        <label for="friend-email">E-post til en venn</label>
        <input id="friend-email" type="email" autocomplete=" OFF ">
        <label for="password">Passord</label>
        <input id="password" type="password" autocomplete="current-password">
      </form>
    </main>
  </body>
</html>
```

Append to `packages/a11y/e2e/forms.spec.ts`:

```ts
test("a missing, empty or on autocomplete fails, and the message says which", async ({ page }) => {
  const findings = await formsOn(page, "/forms/autocomplete/fail");
  expect(findings.map((found) => [found.rule, found.target])).toEqual([
    ["forms/autocomplete", "#email"],
    ["forms/autocomplete", "#tel"],
    ["forms/autocomplete", "#password"],
  ]);
  expect(findings[0]?.message).toContain("has no autocomplete attribute");
  expect(findings[1]?.message).toContain("has an empty autocomplete attribute");
  expect(findings[2]?.message).toContain('has autocomplete="on", which names no token');
});
```

Run in `packages/a11y`: `npm run test:e2e -- e2e/forms.spec.ts`
Expected: FAIL in the new test only: the check returns `#email` alone, because `#tel` and `#password` have the attribute. `forms/autocomplete: the failing page fails with exactly this rule` and `the passing page is clean` still pass.

- [ ] **Step 6: Count an empty or "on" value as no token**

In `packages/a11y/src/checks/forms.ts`, add this function after the `PERSONAL` constant:

```ts
// What is wrong with a field's autocomplete value, trimmed and in lowercase.
function noToken(value: string | null): string {
  if (value === null) return "has no autocomplete attribute";
  if (value === "") return "has an empty autocomplete attribute";
  return 'has autocomplete="on", which names no token';
}
```

Inside the `page.evaluate`, replace:

```ts
    // Every field in the document, rendered or not: the attribute is there or
    // it is not, whatever step of the form is showing. The check reads the
    // type, so a type="text" field with inputmode="email" is not read.
    const missing = fields
      .filter((field) => personal.includes(field.type) && !field.hasAttribute("autocomplete"))
      .map((field) => ({ target: selector(field), type: field.type }));
```

with:

```ts
    // Every field in the document, rendered or not: the attribute is there or
    // it is not, whatever step of the form is showing. The check reads the
    // type, so a type="text" field with inputmode="email" is not read. An
    // empty value and "on" (any case) name no token, so they count as
    // missing; "off" is how I say a field is not about the person.
    const missing = fields
      .filter((field) => personal.includes(field.type))
      .map((field) => ({
        target: selector(field),
        type: field.type,
        value: field.getAttribute("autocomplete")?.trim().toLowerCase() ?? null,
      }))
      .filter(({ value }) => value === null || value === "" || value === "on");
```

In the returned list, replace:

```ts
    ...facts.missing.map(({ target, type }) =>
      finding(
        "forms/autocomplete",
        ctx.where,
        target,
        `This ${type} field has no autocomplete attribute. Give it the token for what it asks, such as "email", "tel", "current-password" or "new-password", or autocomplete="off" when the field is not about the person filling it in. Close to WCAG 1.3.5, which covers only fields about the person filling it in.`,
      ),
    ),
```

with:

```ts
    ...facts.missing.map(({ target, type, value }) =>
      finding(
        "forms/autocomplete",
        ctx.where,
        target,
        `This ${type} field ${noToken(value)}. Give it the token for what it asks, such as "email", "tel", "current-password" or "new-password", or autocomplete="off" when the field is not about the person filling it in. Close to WCAG 1.3.5, which covers only fields about the person filling it in.`,
      ),
    ),
```

The page's attribute value never reaches the message: `noToken` gets one of three fixed values back from the page.

Run in `packages/a11y`: `npx biome check --write src/checks/forms.ts e2e/forms.spec.ts` then `npm run test:e2e -- e2e/forms.spec.ts`
Expected: every test in the file passes.

- [ ] **Step 7: Update the Forms row in the spec**

In `docs/specs/2026-12-01-a11y-package-design.md`, § Forms, replace:

```
| `forms/autocomplete` | house rule | an `email`, `tel` or `password` input has no `autocomplete` attribute |
```

with:

```
| `forms/autocomplete` | house rule | an `email`, `tel` or `password` input has no `autocomplete` attribute, or one that is empty or `on` |
```

- [ ] **Step 8: Run every suite**

Run in `packages/a11y`: `npm run lint && npm run typecheck && npm test && npm run test:e2e`
Expected: `npm test` is the Task 1 count plus 1, all pass. `npm run test:e2e` is the Task 1 count plus 2 (one layout test, one forms test). This task touches `src/checks/` only, so `npm run test:a11y` is not required; the consumer's only password field (`paste-toast`) has `autocomplete="current-password"`.

Then in the Ward root: `npm run lint && npm test`, both green with the same counts as before.

- [ ] **Step 9: Commit**

```bash
git add packages/a11y/src/checks/layout.ts packages/a11y/src/checks/forms.ts packages/a11y/fixtures/site/layout/target-44/pass.html packages/a11y/fixtures/site/layout/target-44/fail.html packages/a11y/fixtures/site/forms/autocomplete/fail.html packages/a11y/fixtures/site/forms/autocomplete/pass.html packages/a11y/test/layout.test.ts packages/a11y/e2e/layout.spec.ts packages/a11y/e2e/forms.spec.ts docs/specs/2026-12-01-a11y-package-design.md
git commit -m "Leave out targets under an ancestor at opacity 0, say content where a clip cuts off more than text, and fail an empty or on autocomplete"
```

---

### Task 3: The walk

The walk every keyboard and focus rule in this plan stands on. It reads where focus is at load (stop 0 when an element inside an open modal has it; any other element that holds focus, such as a heading a script focused or an `autofocus` field, is no stop of its own, and the walk starts from the top so no stop before it is missed: stress test A1), then presses Tab, lets one macrotask run, and reads the focused element through the in-page helpers in the same call. Each element it has not met is a stop, and the hooks run on it while it holds focus. An element is known by a serial number the page helpers give it the first time a read meets it, not by its `selector()`: in a virtualized list the row that takes focus moves into the place of a row that was removed and gets that row's `nth-of-type` path (stress test A2, probed). The target string names the stop in a report and a baseline entry, nothing else. This task gives the walk one rule of its own, `keyboard/focus-dropped`, and one run error, `suite/walk-limit`, and wires the group into the route test at 1280 px in every theme. Traps come in Task 4: until then, a walk that gets stuck or cycles ends there with no finding.

What the probes showed (Probed while writing, Tasks 3 to 6): the walk is complete when `<body>` holds focus with `document.hasFocus()` false, and focus that falls back to `<body>` with `hasFocus()` true is dropped, after which Chromium's next Tab goes on after the element that let it go. An iframe keeps the page's active element on the `<iframe>` while Tab moves inside it, and so do a date field's parts and a shadow root's host; none of them cancels Tab, so "same element twice, Tab not canceled" is one stop, and only "same element twice, Tab canceled" is stuck. That needs `keyPrevented()`, read off the keydown a capture listener on `window` kept.

Two route-test fixes from the ward#79 Review list ride along. `runCheck` passes a `RunError` through as it is (call 8), so `suite/walk-limit` keeps its rule. And the route test compares its URL with `where` after every group: a client redirect that lands during a group used to surface as a context error from deep inside a read. When a group throws because its page went away, the check waits up to 2 s for the URL to change first, because the probe showed `page.url()` still on the old page at that moment.

Known limits, written into the code as comments: focus inside any shadow root, open or closed, counts as one stop on its host (Tasks 7 and 9 read the element focused inside an open root for the compare and the obscured read, stress test A10 with B1); a page listener on `window` added before the helpers that stops keydown hides a canceled Tab; a handler that moves focus later than a `setTimeout(0)` is not seen.

When focus falls back to `<body>` because the element Tab reached let go of it at once (it blurred, removed or hid itself as focus arrived), the finding goes on that element, not on the stop before it. A capture listener on `window` keeps the last element a `focus` event reached. It listens to `focus`, not `focusin`: the probe of 14.12.2026 showed a capture `focusin` listener misses an element that blurs or removes itself in its own `focus` handler, while a capture `focus` listener sees all four kinds (stress test A7).

A client redirect that lands during the walk is pinned on the real path by the consumer variant `redirect-during-walk` (stress test A9): every e2e test here calls `walkPage` and `assertOnRoute` directly, so without it the route loop's wiring could be left out and the suite would stay green.

**Files:**
- Create: `packages/a11y/src/checks/keyboard.ts`, `packages/a11y/e2e/keyboard.spec.ts`, `packages/a11y/test/keyboard.test.ts`
- Create: `packages/a11y/fixtures/site/keyboard/focus-dropped/fail.html`, `packages/a11y/fixtures/site/keyboard/focus-dropped/pass.html`, `packages/a11y/fixtures/site/keyboard/focus-dropped/autofocus.html`, `packages/a11y/fixtures/site/keyboard/focus-dropped/virtual.html`, `packages/a11y/fixtures/site/walk-limit.html`, `packages/a11y/fixtures/site/redirect-on-key.html`
- Modify: `packages/a11y/src/rules.ts` (the rule, `suite/walk-limit`), `packages/a11y/src/inpage.ts` (`Box`, `StopRead`, `Focused`, `readStop`, `keyPrevented`, `lastFocus`, `byId`, `contextDestroyed` exported), `packages/a11y/src/route.ts` (`Check.rules`, `runCheck`, `assertOnRoute`, `CHECKS`, the loop), `packages/a11y/fixtures/variants.mjs` (`redirect-during-walk`)
- Test: `packages/a11y/test/rules.test.ts`, `packages/a11y/test/meta.test.ts` (two guards), `packages/a11y/e2e/ready.spec.ts`

**Interfaces:**
- Consumes: `finding`, `Finding`, `RuleId`, `RunError`, `oneLine`, `plural` from `src/rules.ts`; `installPageHelpers`, `readPage`, `pageState`, `restoreAfter` and `globalThis.__wardA11y.selector` from `src/inpage.ts`; `settle` and `VIEWPORT` from `src/checks/layout.ts`; `CheckContext` from `src/checks/types.ts`; `routeOfUrl` from `src/paths.ts`; `runCheck`, `CHECKS` and the loop in `checkRoute` in `src/route.ts` as Task 1 left them.
- Produces, in `src/inpage.ts`: `interface Box { x; y; width; height }`; `interface StopRead` with every contract field plus `role`, `previousBox` and `id` (the contract under The tasks); `interface Focused { id: number; target: string; role: string }`; `PageHelpers.readStop(previous?: number): StopRead`, which here sets `tabindex: null`, `hiddenAttribute: false`, `fixed: false` and a plain bounding box (Task 5 fills them), and reads the previous stop's box by its serial id; `PageHelpers.keyPrevented(): boolean`; `PageHelpers.lastFocus(): Focused | null`, the element the last `focus` event reached since the last call; `PageHelpers.byId(id: number): Element | null`, the element with that serial id while it is in the document; `export const contextDestroyed`.
- Produces, from `src/checks/keyboard.ts`: `WALK_LIMIT = 500`; `interface Stop extends StopRead { index: number }` (0 is the focus at load when it is inside an open modal, then 1, 2, 3 with no gaps); `type WalkEvent = { kind: "dropped"; after: number; culprit?: { target: string; role: string } }`; `interface Walk { stops; events; presses; width }`; `type StopHook`; `type Step` and `stepOf(read, last, seen, prevented): Step`, what one read after Tab means, by serial id (exported for the unit test); `walkPage(page, where, hooks?)`, which records the focus it finds as stop 0 only inside an open modal and otherwise starts from the top, puts back the scroll, leaves no element focused and throws `RunError("suite/walk-limit", ...)` at `WALK_LIMIT` presses; `walkFindings(walk, where)`; `keyboardRules(ctx)` returning `["keyboard/focus-dropped"]`; `checkKeyboard(page, ctx)`, the walk at the size the page has (1280 px in a route test).
- Produces, in `src/route.ts`: `Check.rules?: readonly string[] | ((ctx: CheckContext) => readonly string[])`; `runCheck` rethrows a `RunError` unwrapped; `assertOnRoute(page: Page, where: string, group: string, error?: unknown): Promise<void>`, which keeps no cause when the group's error was the page's context going away (the URL says what happened); `CHECKS` gains `{ name: "keyboard", everyTheme: true, rules: keyboardRules, run: checkKeyboard }` between axe and layout.
- New rule id `keyboard/focus-dropped` (house). `RUN_ERRORS` gains `suite/walk-limit`. New consumer variant `redirect-during-walk` and its `GUARDS` entry.

- [ ] **Step 1: Add the rule, the run error and their unit tests**

In `packages/a11y/src/rules.ts`, add the rule to `RULES` after `"layout/text-overlap"`:

```ts
  "keyboard/focus-dropped": {
    label: "house",
    title: "Focus never falls back to the page in the middle of the walk",
  },
```

and replace the `RUN_ERRORS` line with:

```ts
export const RUN_ERRORS = ["suite/not-found", "suite/not-ready", "suite/walk-limit"] as const;
```

In `packages/a11y/test/rules.test.ts`, in the test "a run error names its rule in the message", replace:

```ts
  assert.deepEqual([...RUN_ERRORS], ["suite/not-found", "suite/not-ready"]);
```

with:

```ts
  assert.deepEqual([...RUN_ERRORS], ["suite/not-found", "suite/not-ready", "suite/walk-limit"]);
  assert.equal(canBaseline("suite/walk-limit"), false);
```

and append:

```ts
test("keyboard/focus-dropped is a house rule that can be listed", () => {
  assert.equal(RULES["keyboard/focus-dropped"].label, "house");
  assert.equal(canBaseline("keyboard/focus-dropped"), true);
});
```

In `packages/a11y/test/meta.test.ts`, add the guard to `GUARDS` right after the `"suite/not-ready"` line:

```ts
  "suite/walk-limit": ["e2e/keyboard.spec.ts", "suite\\/walk-limit"],
```

Write the meta-test line with the Edit tool: it holds a doubled backslash.

- [ ] **Step 2: Run the unit tests to see the meta-tests fail**

Run in `packages/a11y`: `npm test`
Expected: FAIL in `test/meta.test.ts`, twice: `keyboard/focus-dropped has no fail.html`, and `suite/walk-limit: e2e/keyboard.spec.ts` (the file does not exist yet, so the read throws ENOENT). The rules tests pass.

- [ ] **Step 3: Write the fixture pages**

`packages/a11y/fixtures/site/keyboard/focus-dropped/fail.html` (a menu button that blurs itself on Tab):

```html
<!doctype html>
<html lang="nb" data-theme="dark">
  <head><meta charset="utf-8"><title>Focus dropped, fail</title></head>
  <body>
    <main>
      <h1>Meny</h1>
      <p>
        <a href="/">Forside</a>
        <button id="menu" type="button">Meny</button>
        <a href="/kontakt">Kontakt</a>
      </p>
    </main>
    <script>
      // A menu button that closes its menu on Tab and blurs itself, so
      // focus falls back to the page.
      document.querySelector("#menu").addEventListener("keydown", (event) => {
        if (event.key !== "Tab") return;
        event.preventDefault();
        event.currentTarget.blur();
      });
    </script>
  </body>
</html>
```

`packages/a11y/fixtures/site/keyboard/focus-dropped/pass.html` (a roving tabindex, Review Focus 2):

```html
<!doctype html>
<html lang="nb" data-theme="dark">
  <head><meta charset="utf-8"><title>Focus dropped, pass</title></head>
  <body>
    <main>
      <h1>Faner</h1>
      <p><a href="/">Forside</a></p>
      <div role="tablist" aria-label="Tema">
        <button id="tab-1" role="tab" type="button" aria-selected="true" tabindex="0">Mørk</button>
        <button id="tab-2" role="tab" type="button" aria-selected="false" tabindex="-1">Lys</button>
        <button id="tab-3" role="tab" type="button" aria-selected="false" tabindex="-1">System</button>
      </div>
      <p><a href="/kontakt">Kontakt</a></p>
    </main>
    <script>
      // A roving tabindex: one tab is a stop, and the arrow keys move
      // between the tabs.
      const tabs = [...document.querySelectorAll('[role="tab"]')];
      for (const tab of tabs) {
        tab.addEventListener("keydown", (event) => {
          const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
          if (!step) return;
          event.preventDefault();
          const next = tabs[(tabs.indexOf(tab) + step + tabs.length) % tabs.length];
          for (const other of tabs) {
            other.tabIndex = other === next ? 0 : -1;
            other.setAttribute("aria-selected", String(other === next));
          }
          next.focus();
        });
      }
    </script>
  </body>
</html>
```

`packages/a11y/fixtures/site/walk-limit.html` (the guard page: more stops than one walk takes; a page at the top of the site, since `fixtures/site/<group>/<name>` folders must be rules):

```html
<!doctype html>
<html lang="nb" data-theme="dark">
  <head><meta charset="utf-8"><title>Walk limit</title></head>
  <body>
    <main>
      <h1>Mange knapper</h1>
      <div id="many"></div>
    </main>
    <script>
      // More stops than one walk takes.
      const many = document.querySelector("#many");
      for (let n = 1; n <= 520; n++) {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = `Knapp ${n}`;
        many.append(button);
      }
    </script>
  </body>
</html>
```

`packages/a11y/fixtures/site/redirect-on-key.html` (30 links, so the walk is still running when the redirect lands):

```html
<!doctype html>
<html lang="nb" data-theme="dark">
  <head><meta charset="utf-8"><title>Redirect on key</title></head>
  <body>
    <main>
      <h1>Videre</h1>
      <div id="links"></div>
    </main>
    <script>
      // A client router that sends the page on at the first key press.
      const links = document.querySelector("#links");
      for (let n = 1; n <= 30; n++) links.insertAdjacentHTML("beforeend", `<a href="/">Lenke ${n}</a> `);
      addEventListener("keydown", () => location.replace("/"), { once: true });
    </script>
  </body>
</html>
```

`packages/a11y/fixtures/site/keyboard/focus-dropped/autofocus.html` (stress test A1: a search field with `autofocus` after two nav links, so focus at load sits after stops the walk must still meet):

```html
<!doctype html>
<html lang="nb" data-theme="dark">
  <head><meta charset="utf-8"><title>Focus dropped, a field with autofocus</title></head>
  <body>
    <nav><a id="home" href="/">Forside</a> <a id="about" href="/om">Om oss</a></nav>
    <main>
      <h1>Søk</h1>
      <form role="search"><label for="search">Søk</label> <input id="search" type="search" autofocus></form>
      <p><a id="help" href="/hjelp">Hjelp</a></p>
    </main>
  </body>
</html>
```

`packages/a11y/fixtures/site/keyboard/focus-dropped/virtual.html` (stress test A2: a virtualized list, where the focused row takes the `nth-of-type` path of the row that was removed above it):

```html
<!doctype html>
<html lang="nb" data-theme="dark">
  <head><meta charset="utf-8"><title>Focus dropped, a virtualized list</title></head>
  <body>
    <main>
      <h1>Rader</h1>
      <div id="rows"></div>
    </main>
    <script>
      // A virtualized list: when a row takes focus, the row above it that
      // scrolled out is removed, so the focused row moves into its place.
      const rows = document.querySelector("#rows");
      for (let n = 1; n <= 30; n++) {
        rows.insertAdjacentHTML("beforeend", `<div class="row"><a href="/">Rad ${n}</a></div>`);
      }
      rows.addEventListener("focusin", (event) => {
        const first = rows.firstElementChild;
        if (first && !first.contains(event.target)) first.remove();
      });
    </script>
  </body>
</html>
```

- [ ] **Step 4: Write the unit tests**

`packages/a11y/test/keyboard.test.ts`:

```ts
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
  assert.match(findings[0]?.message ?? "", /^This button let go of focus as soon as Tab reached it/);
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
  assert.deepEqual(keyboardRules(ctx(true)), ["keyboard/focus-dropped"]);
  assert.deepEqual(keyboardRules(ctx(false)), ["keyboard/focus-dropped"]);
});
```

- [ ] **Step 5: Write the fixture-suite tests**

`packages/a11y/e2e/keyboard.spec.ts` (write it with the Write tool: it holds regular expressions):

```ts
import { expect, type Page, test } from "@playwright/test";
import { checkKeyboard, WALK_LIMIT, type Walk, walkPage } from "../src/checks/keyboard.ts";
import type { CheckContext } from "../src/checks/types.ts";
import { installPageHelpers } from "../src/inpage.ts";
import { assertOnRoute } from "../src/route.ts";
import { type Finding, RunError } from "../src/rules.ts";

const ctx = (): CheckContext => ({ where: "/fixture", lang: "nb", theme: "dark", primary: true });

async function open(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await installPageHelpers(page);
}

async function findingsOn(page: Page, path: string): Promise<Finding[]> {
  await open(page, path);
  return checkKeyboard(page, ctx());
}

async function rulesOn(page: Page, path: string): Promise<string[]> {
  return [...new Set((await findingsOn(page, path)).map((found) => found.rule))];
}

// The page's walk, with each stop as "index target".
async function walkOn(page: Page): Promise<{ stops: string[]; walk: Walk }> {
  const { walk } = await walkPage(page, "/fixture");
  return { stops: walk.stops.map((stop) => `${stop.index} ${stop.target}`), walk };
}

const RULES_HERE = ["keyboard/focus-dropped"];

for (const rule of RULES_HERE) {
  test(`${rule}: the failing page fails with exactly this rule`, async ({ page }) => {
    expect(await rulesOn(page, `/${rule}/fail`)).toEqual([rule]);
  });

  test(`${rule}: the passing page is clean`, async ({ page }) => {
    expect(await rulesOn(page, `/${rule}/pass`)).toEqual([]);
  });
}

test("focus that falls back to the page is dropped after the stop that let it go, and the walk goes on", async ({
  page,
}) => {
  await open(page, "/keyboard/focus-dropped/fail");
  const { stops, walk } = await walkOn(page);
  expect(stops).toEqual([
    "1 body > main > p > a:nth-of-type(1)",
    "2 #menu",
    "3 body > main > p > a:nth-of-type(2)",
  ]);
  expect(walk.events).toEqual([{ kind: "dropped", after: 2 }]);
  const findings = await checkKeyboard(page, ctx());
  expect(findings.map((found) => [found.rule, found.label, found.target])).toEqual([
    ["keyboard/focus-dropped", "house", "#menu"],
  ]);
  expect(findings[0]?.message).toMatch(/^After this button, the next Tab sent focus back/);
});

test("a roving tabindex widget is one stop, and the next Tab leaves it", async ({ page }) => {
  await open(page, "/keyboard/focus-dropped/pass");
  const { stops, walk } = await walkOn(page);
  expect(stops).toEqual([
    "1 body > main > p:nth-of-type(1) > a",
    "2 #tab-1",
    "3 body > main > p:nth-of-type(2) > a",
  ]);
  expect(walk.events).toEqual([]);
});

test("the walk ends when focus leaves the page, with no element left focused and the scroll put back", async ({
  page,
}) => {
  await open(page, "/keyboard/focus-dropped/pass");
  const { walk } = await walkOn(page);
  // One Tab per stop, and one more that leaves the page.
  expect(walk.presses).toBe(walk.stops.length + 1);
  expect(walk.width).toBe(1280);
  expect(
    await page.evaluate(() => [document.activeElement === document.body, scrollX, scrollY]),
  ).toEqual([true, 0, 0]);
});

// Stress test A1: stop 0 is only an open modal's focus. A heading a single
// page app focuses after a route change is no tab stop, and with its outline
// off it would read as a stop that shows no focus.
test("an element a script focused at load is no stop of its own, and the walk starts from the top", async ({
  page,
}) => {
  await open(page, "/keyboard/focus-dropped/pass");
  const focusHeading = () =>
    page.evaluate(() => {
      const heading = document.querySelector<HTMLElement>("h1");
      heading?.setAttribute("tabindex", "-1");
      heading?.style.setProperty("outline", "none");
      heading?.focus();
    });
  await focusHeading();
  const { stops, walk } = await walkOn(page);
  expect(walk.stops[0]?.index).toBe(1);
  expect(stops).toEqual([
    "1 body > main > p:nth-of-type(1) > a",
    "2 #tab-1",
    "3 body > main > p:nth-of-type(2) > a",
  ]);
  await focusHeading();
  expect(await checkKeyboard(page, ctx())).toEqual([]);
});

test("a field with autofocus is no stop 0, and the walk meets the links before it", async ({
  page,
}) => {
  await open(page, "/keyboard/focus-dropped/autofocus");
  await expect(page.locator("#search")).toBeFocused();
  const { stops } = await walkOn(page);
  expect(stops).toEqual(["1 #home", "2 #about", "3 #search", "4 #help"]);
});

// Stress test A2: by selector, row 2 would read as focus moving inside row 1,
// and the walk would see one stop.
test("a virtualized list whose rows take each other's selector is one stop per row", async ({
  page,
}) => {
  await open(page, "/keyboard/focus-dropped/virtual");
  const { stops, walk } = await walkOn(page);
  expect(stops).toHaveLength(30);
  expect(stops.slice(0, 2)).toEqual([
    "1 #rows > div:nth-of-type(1) > a",
    "2 #rows > div:nth-of-type(1) > a",
  ]);
  expect(stops.at(-1)).toBe("30 #rows > div > a");
  expect(walk.events).toEqual([]);
  expect(await findingsOn(page, "/keyboard/focus-dropped/virtual")).toEqual([]);
});

// Stress test A7: the button blurs itself in its focus handler, so the read
// after Tab sees <body>. The finding names the button, not the link before.
test("an element that blurs itself as Tab reaches it gets the focus-dropped finding", async ({
  page,
}) => {
  await open(page, "/keyboard/focus-dropped/pass");
  await page.evaluate(() => {
    document
      .querySelector("main")
      ?.insertAdjacentHTML(
        "beforeend",
        '<p><button id="blink" type="button">Blunk</button> <a id="after-blink" href="/">Etter</a></p>',
      );
    document.querySelector("#blink")?.addEventListener("focus", (event) => {
      if (event.currentTarget instanceof HTMLElement) event.currentTarget.blur();
    });
  });
  const { stops, walk } = await walkOn(page);
  expect(stops.slice(-2)).toEqual(["3 body > main > p:nth-of-type(2) > a", "4 #after-blink"]);
  expect(walk.events).toEqual([
    { kind: "dropped", after: 3, culprit: { target: "#blink", role: "button" } },
  ]);
  const findings = await checkKeyboard(page, ctx());
  expect(findings.map((found) => [found.rule, found.target])).toEqual([
    ["keyboard/focus-dropped", "#blink"],
  ]);
  expect(findings[0]?.message).toMatch(/^This button let go of focus as soon as Tab reached it/);
});

test("an iframe that holds focus is one stop, and the walk goes on after it", async ({ page }) => {
  await open(page, "/keyboard/focus-dropped/pass");
  await page.evaluate(() => {
    document
      .querySelector("main")
      ?.insertAdjacentHTML(
        "beforeend",
        '<iframe id="frame" title="Kart" srcdoc="<button>En</button><button>To</button>"></iframe><p><a id="last" href="/">Siste</a></p>',
      );
  });
  const { stops, walk } = await walkOn(page);
  expect(stops.slice(-2)).toEqual(["4 #frame", "5 #last"]);
  expect(walk.stops.find((stop) => stop.target === "#frame")?.kind).toBe("frame");
});

test("suite/walk-limit: a page with more stops than one walk takes stops the walk as a run error", async ({
  page,
}) => {
  await open(page, "/walk-limit");
  const failure = await walkPage(page, "/walk-limit").catch((error: unknown) => error);
  expect(failure).toBeInstanceOf(RunError);
  expect((failure as RunError).rule).toBe("suite/walk-limit");
  expect((failure as RunError).message).toMatch(
    /^suite\/walk-limit: \/walk-limit: the keyboard walk pressed keys 500 times, saw 500 stops and never reached the end of the page\. A page with this many stops is too long for one walk\./,
  );
  expect(WALK_LIMIT).toBe(500);
});

test("a frame the Tab key cannot leave ends in suite/walk-limit, naming the frame", async ({
  page,
}) => {
  await open(page, "/keyboard/focus-dropped/pass");
  await page.evaluate(() => {
    document
      .querySelector("main")
      ?.insertAdjacentHTML(
        "beforeend",
        `<iframe id="frame" title="Kart" srcdoc="<button>Inne</button><script>addEventListener('keydown', (event) => { if (event.key === 'Tab') event.preventDefault(); }, true)</script>"></iframe>`,
      );
  });
  const failure = await walkPage(page, "/frame").catch((error: unknown) => error);
  expect((failure as RunError).rule).toBe("suite/walk-limit");
  expect((failure as RunError).message).toMatch(
    /saw 4 stops and never reached the end of the page\. The frame #frame held focus for the last \d+ presses, and what is inside a frame is not checked\./,
  );
});

// The spec's macrotask: without the wait after each press, the read sees
// #late still focused with Tab canceled, and the walk stops there.
test("a handler that moves focus in a setTimeout(0) is seen, and the walk goes on from where it put focus", async ({
  page,
}) => {
  await open(page, "/keyboard/focus-dropped/pass");
  await page.evaluate(() => {
    document
      .querySelector("main")
      ?.insertAdjacentHTML(
        "beforeend",
        '<p><button id="late" type="button">Senere</button> <a id="skipped" href="/">Hoppes over</a> <a id="far" href="/">Langt unna</a></p>',
      );
    document.querySelector("#late")?.addEventListener("keydown", (event) => {
      if (!(event instanceof KeyboardEvent) || event.key !== "Tab") return;
      event.preventDefault();
      setTimeout(() => document.querySelector<HTMLElement>("#far")?.focus(), 0);
    });
  });
  const { stops, walk } = await walkOn(page);
  expect(stops.slice(-2)).toEqual(["4 #late", "5 #far"]);
  expect(walk.events).toEqual([]);
});

test("an element that takes focus back in a setTimeout(0) after every Tab ends in suite/walk-limit, naming it", async ({
  page,
}) => {
  await open(page, "/keyboard/focus-dropped/pass");
  await page.evaluate(() => {
    document
      .querySelector("main")
      ?.insertAdjacentHTML(
        "beforeend",
        '<p><button id="hold" type="button">Hold</button> <a id="after-hold" href="/">Etter</a></p>',
      );
    const hold = document.querySelector<HTMLElement>("#hold");
    hold?.addEventListener("keydown", (event) => {
      if (event instanceof KeyboardEvent && event.key === "Tab") setTimeout(() => hold.focus(), 0);
    });
  });
  const failure = await walkPage(page, "/hold").catch((error: unknown) => error);
  expect((failure as RunError).rule).toBe("suite/walk-limit");
  expect((failure as RunError).message).toMatch(
    /saw 4 stops and never reached the end of the page\. The button #hold held focus for the last \d+ presses\. Check that Tab can leave it\.$/,
  );
});

test("a client redirect that lands during the walk fails the route on its URL, naming the group", async ({
  page,
}) => {
  await open(page, "/redirect-on-key");
  // The walk breaks on the page that went away, or reads the new one.
  const failure = await walkPage(page, "/redirect-on-key").then(
    () => undefined,
    (error: unknown) => error,
  );
  await expect(assertOnRoute(page, "/redirect-on-key", "keyboard", failure)).rejects.toThrow(
    "ward-a11y: /redirect-on-key ended on / while the keyboard check ran. A listed route must stay on its own URL.",
  );
});
```

The `WALK_LIMIT` line pins the spec's number. When "Measured on Linux" changes the constant, this regular expression and that line change with it.

In `packages/a11y/e2e/ready.spec.ts`, replace the two imports from `../src/route.ts` and `../src/rules.ts`:

```ts
import { assertStillReady, runCheck, waitUntilReady } from "../src/route.ts";
import { type Finding, oneLine } from "../src/rules.ts";
```

with:

```ts
import { assertOnRoute, assertStillReady, runCheck, waitUntilReady } from "../src/route.ts";
import { type Finding, oneLine, RunError } from "../src/rules.ts";
```

and append:

```ts
test("a run error from inside a check group passes through with its rule", async ({ page }) => {
  const thrown = new RunError("suite/walk-limit", "/a: the keyboard walk pressed keys 500 times.");
  const check = {
    name: "keyboard",
    everyTheme: true,
    run: async (): Promise<Finding[]> => {
      throw thrown;
    },
  };
  const failure = await runCheck(check, page, ctx, "/a").catch((error: unknown) => error);
  expect(failure).toBe(thrown);
});

test("a group that leaves the route's URL fails the route, naming the group and where it landed", async ({
  page,
}) => {
  await page.goto("/");
  await assertOnRoute(page, "/", "axe");
  await page.evaluate(() => history.replaceState(null, "", "/elsewhere"));
  await expect(assertOnRoute(page, "/", "axe")).rejects.toThrow(
    "ward-a11y: / ended on /elsewhere while the axe check ran. A listed route must stay on its own URL.",
  );
  // A hash is no new route.
  await page.evaluate(() => history.replaceState(null, "", "/#main"));
  await assertOnRoute(page, "/", "axe");
});
```

- [ ] **Step 6: Run the new tests to see them fail**

Run in `packages/a11y`: `npm test`
Expected: FAIL. `test/keyboard.test.ts` cannot load `../src/checks/keyboard.ts`; the meta-tests now pass.

Run in `packages/a11y`: `npm run test:e2e -- e2e/keyboard.spec.ts e2e/ready.spec.ts`
Expected: FAIL. `e2e/keyboard.spec.ts` errors with a module-not-found error for `../src/checks/keyboard.ts`, and `e2e/ready.spec.ts` errors on the missing export `assertOnRoute`.

- [ ] **Step 7: Read the stop in the page**

In `packages/a11y/src/inpage.ts`, add these two interfaces right above `export interface PageHelpers {`:

```ts
// A box in viewport coordinates.
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

// Where focus is, as the keyboard walk reads it after a key press.
export interface StopRead {
  // element: an element of the page has focus. body: nothing has, and
  // hasFocus tells focus that fell back to the page (true) from focus that
  // left it for the browser (false). frame: focus is inside an iframe, which
  // the walk does not enter, so the page's active element is the iframe.
  kind: "element" | "body" | "frame";
  hasFocus: boolean;
  // The serial number the page helpers gave the element the first time a
  // read met it, or 0 for the page itself. The walk tells elements apart by
  // it: two elements can share a selector over time.
  id: number;
  // selector() of the element, or "body". It names the stop in a report.
  target: string;
  // What the element is, in plain words for a message: "link", "button".
  role: string;
  // The box the element shows, or null when it renders none.
  box: Box | null;
  // The box of the stop before it, read in the same call, so a scroll
  // between two reads moves both boxes the same way. Null when there is no
  // stop before it or that element is gone.
  previousBox: Box | null;
  // The tabindex attribute as the browser parses it, or null when it is
  // absent or not a number.
  tabindex: number | null;
  // An input that takes typed text, a textarea or a contenteditable element.
  textField: boolean;
  // The element or an ancestor has the hidden attribute, and the element
  // renders anyway because an author display rule overrides it.
  hiddenAttribute: boolean;
  // The element or an ancestor is position: fixed or sticky.
  fixed: boolean;
  // The element is inside an open modal: a dialog opened with showModal(),
  // or an element with aria-modal="true".
  inDialog: boolean;
}

// The element the last focus event reached, as the walk names it.
export interface Focused {
  id: number;
  target: string;
  role: string;
}
```

In `PageHelpers`, add as its first four members:

```ts
  readStop(previous?: number): StopRead;
  keyPrevented(): boolean;
  lastFocus(): Focused | null;
  byId(id: number): Element | null;
```

Inside `pageHelpers()`, right above its `return {`, add this block (write it with the Edit tool: it holds regular expressions):

```ts
  // A serial number for each element a read meets, kept as long as the
  // document. selector() can name two elements the same over time: in a
  // virtualized list the row that takes focus moves into the place of a row
  // that was removed and gets its nth-of-type path (probed 14.12.2026). 0 is
  // the page itself.
  const serials = new WeakMap<Element, number>();
  const elements = new Map<number, WeakRef<Element>>();
  let lastSerial = 0;
  function idOf(el: Element): number {
    let id = serials.get(el);
    if (id === undefined) {
      lastSerial++;
      id = lastSerial;
      serials.set(el, id);
      elements.set(id, new WeakRef(el));
    }
    return id;
  }
  // The element with this serial number, while it is still in the document.
  function byId(id: number): Element | null {
    const el = elements.get(id)?.deref();
    return el?.isConnected ? el : null;
  }

  // The last element a focus event reached, kept by a listener on window in
  // the capture phase and named when it arrives: an element that blurs,
  // removes or hides itself as focus reaches it leaves <body> focused, and
  // this names it. focus, not focusin: probed, a capture focusin listener
  // misses an element that blurs or removes itself in its own focus handler.
  // The read clears it, so it only ever names what the last key reached.
  let lastFocused: Focused | null = null;
  addEventListener(
    "focus",
    (event) => {
      const el = event.target;
      if (el instanceof Element) lastFocused = { id: idOf(el), target: selector(el), role: roleOf(el) };
    },
    true,
  );
  function lastFocus(): Focused | null {
    const seen = lastFocused;
    lastFocused = null;
    return seen;
  }

  // The last keydown the page saw, kept by a listener on window in the
  // capture phase, which runs before any handler on an element. Whether a
  // handler canceled the key is read off the event after dispatch, so a
  // handler that also stops propagation is still seen. A page listener on
  // window that was added first and stops the event leaves nothing here,
  // and the key counts as not canceled.
  let lastKey: KeyboardEvent | null = null;
  addEventListener(
    "keydown",
    (event) => {
      lastKey = event;
    },
    true,
  );
  function keyPrevented(): boolean {
    const prevented = lastKey?.defaultPrevented ?? false;
    lastKey = null;
    return prevented;
  }

  // The words a message uses for a stop: its ARIA role when it has one I
  // know, or what its tag is.
  const ROLE_WORDS: Record<string, string> = {
    button: "button",
    checkbox: "checkbox",
    combobox: "combo box",
    gridcell: "grid cell",
    link: "link",
    menuitem: "menu item",
    menuitemcheckbox: "menu item",
    menuitemradio: "menu item",
    option: "option",
    radio: "radio button",
    searchbox: "search field",
    slider: "slider",
    spinbutton: "number field",
    switch: "switch",
    tab: "tab",
    textbox: "text field",
    treeitem: "tree item",
  };
  const INPUT_WORDS: Record<string, string> = {
    button: "button",
    checkbox: "checkbox",
    color: "color picker",
    date: "date field",
    "datetime-local": "date field",
    file: "file picker",
    image: "button",
    month: "date field",
    radio: "radio button",
    range: "slider",
    reset: "button",
    submit: "button",
    time: "time field",
    week: "date field",
  };
  const TAG_WORDS: Record<string, string> = {
    a: "link",
    area: "link",
    audio: "audio player",
    button: "button",
    frame: "frame",
    iframe: "frame",
    select: "select menu",
    summary: "summary",
    textarea: "text field",
    video: "video",
  };
  function roleOf(el: Element): string {
    const role = (el.getAttribute("role") ?? "").trim().split(/\s+/)[0] ?? "";
    const word = ROLE_WORDS[role];
    if (word) return word;
    if (el instanceof HTMLInputElement) return INPUT_WORDS[el.type] ?? "text field";
    const tag = TAG_WORDS[el.localName];
    if (tag) return tag;
    return el instanceof HTMLElement && el.isContentEditable ? "text field" : "element";
  }

  // The input types that take typed text and show a caret.
  const TEXT_TYPES = ["text", "search", "email", "tel", "url", "password", "number"];
  const takesText = (el: Element): boolean =>
    (el instanceof HTMLInputElement && TEXT_TYPES.includes(el.type)) ||
    el instanceof HTMLTextAreaElement ||
    (el instanceof HTMLElement && el.isContentEditable);

  // The box an element shows, or null when it has no area.
  function boxOf(el: Element): Box | null {
    const rect = el.getBoundingClientRect();
    if (rect.width * rect.height === 0) return null;
    return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
  }

  // Where focus is now. Focus inside a shadow root, open or closed, shows as
  // its host, which the walk counts as one stop, as it does a frame.
  // previous is the serial id of the stop before; a stop that is gone has no
  // box.
  function readStop(previous?: number): StopRead {
    const el = document.activeElement;
    const hasFocus = document.hasFocus();
    const before = previous ? byId(previous) : null;
    const previousBox = before ? boxOf(before) : null;
    if (!el || el === document.body || el === document.documentElement) {
      return {
        kind: "body",
        hasFocus,
        id: 0,
        target: "body",
        role: "page",
        box: null,
        previousBox,
        tabindex: null,
        textField: false,
        hiddenAttribute: false,
        fixed: false,
        inDialog: false,
      };
    }
    return {
      kind: el.localName === "iframe" || el.localName === "frame" ? "frame" : "element",
      hasFocus,
      id: idOf(el),
      target: selector(el),
      role: roleOf(el),
      box: boxOf(el),
      previousBox,
      tabindex: null,
      textField: takesText(el),
      hiddenAttribute: false,
      fixed: false,
      inDialog: el.closest('dialog:modal, [aria-modal="true"]') !== null,
    };
  }

```

Add `readStop,`, `keyPrevented,`, `lastFocus,` and `byId,` as the first four entries of the object `pageHelpers()` returns. The focus listener calls `roleOf`, which is declared further down the block: a function declaration is hoisted, and the listener runs only after `pageHelpers()` has returned.

Near the end of the file, replace:

```ts
const contextDestroyed = (error: unknown): boolean =>
```

with:

```ts
export const contextDestroyed = (error: unknown): boolean =>
```

- [ ] **Step 8: Write the walk**

`packages/a11y/src/checks/keyboard.ts`:

```ts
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
```

- [ ] **Step 9: Wire the group into the route test**

In `packages/a11y/src/route.ts`, add the import next to the other check imports:

```ts
import { checkKeyboard, keyboardRules } from "./checks/keyboard.ts";
```

and replace the import from `./inpage.ts` with:

```ts
import { contextDestroyed, installPageHelpers, pageState, readPage } from "./inpage.ts";
```

In the `Check` interface, replace:

```ts
  rules?: readonly string[];
```

with:

```ts
  // A function gives the ids for the theme: the keyboard group's skip-link
  // probe runs in the primary theme only.
  rules?: readonly string[] | ((ctx: CheckContext) => readonly string[]);
```

In the comment above `runCheck` (as Task 1 left it), replace:

```ts
// error kept as its cause, on one line too. `shown` is the route already
// through oneLine.
```

with:

```ts
// error kept as its cause, on one line too. A run error (suite/walk-limit)
// passes through as it is, so it keeps its rule and stays a run error.
// `shown` is the route already through oneLine.
```

and make the first line of its `catch` block:

```ts
    if (error instanceof RunError) throw error;
```

Keep the rest of the `catch` block as Task 1 left it.

Right below `runCheck`, add:

```ts
// After a check group: a client redirect that landed while the group ran
// fails the route in my own words, naming the group. When the group threw
// because its page went away, the new page's URL may not be in yet, so the
// check waits up to 2 s for the URL to change, and that error is not kept
// as the cause: Playwright would print its "Execution context was
// destroyed" under my words, and the URL already says what happened. Any
// other error is kept as the cause, and any error or none is compared with
// the URL as it is.
export async function assertOnRoute(
  page: Page,
  where: string,
  group: string,
  error?: unknown,
): Promise<void> {
  const destroyed = error !== undefined && contextDestroyed(error);
  if (destroyed) {
    await page
      .waitForURL((url) => routeOfUrl(url.href) !== where, { timeout: 2000 })
      .catch(() => undefined);
  }
  const landed = routeOfUrl(page.url());
  if (landed === where) return;
  throw new Error(
    oneLine(
      `ward-a11y: ${where} ended on ${landed} while the ${group} check ran. A listed route must stay on its own URL.`,
    ),
    error === undefined || destroyed ? undefined : { cause: error },
  );
}
```

Replace the comment above `CHECKS` and add the keyboard entry between axe and layout, so the head of the file's check list reads:

```ts
// The order is fixed: motion, structure, axe, keyboard, layout, forms. Motion
// goes first, because a screenshot with animations disabled changes what
// getAnimations() returns. The keyboard walk runs in every theme. Layout
// resizes the page and puts back the size it found before the route test
// counts its tab stops for the last time, right before forms.
const CHECKS: Check[] = [
  { name: "motion", everyTheme: false, run: checkMotion },
  { name: "structure", everyTheme: false, run: checkStructure },
  {
    name: "axe",
    everyTheme: true,
    rules: AXE_RULES.map((id) => `axe/${id}`),
    run: (page, ctx) => checkAxe(page, ctx),
  },
  { name: "keyboard", everyTheme: true, rules: keyboardRules, run: checkKeyboard },
  { name: "layout", everyTheme: false, resizes: true, run: checkLayout },
  { name: "forms", everyTheme: false, changesPage: true, run: checkForms },
];
```

Right below `rulesOf`, add:

```ts
// The rule ids a group ran in this theme.
const rulesFor = (check: Check, ctx: CheckContext): readonly string[] =>
  typeof check.rules === "function" ? check.rules(ctx) : (check.rules ?? rulesOf(check.name));
```

In `checkRoute`'s loop, replace:

```ts
      findings.push(...(await runCheck(check, page, ctx, shown)));
      if (before !== undefined) resize = { before, after: (await readPage(page, pageState)).stops };
      ran.push(...(check.rules ?? rulesOf(check.name)));
```

with:

```ts
      // A client redirect that lands while a group reads the page breaks the
      // read. The route then fails on its URL, in my words, naming the group.
      const found = await runCheck(check, page, ctx, shown).catch(async (error: unknown) => {
        await assertOnRoute(page, where, check.name, error);
        throw error;
      });
      await assertOnRoute(page, where, check.name);
      findings.push(...found);
      if (before !== undefined) resize = { before, after: (await readPage(page, pageState)).stops };
      ran.push(...rulesFor(check, ctx));
```

The URL check after the loop stays: it covers a route whose `structure/main` finding skipped every group.

- [ ] **Step 10: Run the keyboard tests to see them pass**

Run in `packages/a11y`: `npx biome check --write src/inpage.ts src/rules.ts src/route.ts src/checks/keyboard.ts e2e/keyboard.spec.ts e2e/ready.spec.ts test/keyboard.test.ts test/rules.test.ts test/meta.test.ts` then `npm test` and `npm run test:e2e -- e2e/keyboard.spec.ts e2e/ready.spec.ts`
Expected: `npm test` all pass. The e2e run passes: the 15 keyboard tests (the 520-button walk-limit test and the held-focus one take about 8 to 9 s each) and every ready test, the 2 new ones included.

If a failing page reports a second rule, fix the page, not the check.

- [ ] **Step 11: Add the consumer variant that must fail when a redirect lands during the walk**

Every e2e test above calls `walkPage` and `assertOnRoute` directly, so the `.catch` that Step 9 put in the route loop has no test on the real path, and the existing `client-redirect` variant redirects before any group runs (stress test A9).

In `packages/a11y/test/meta.test.ts`, add the guard to `GUARDS` right after the `"suite/walk-limit"` line:

```ts
  "a client redirect that lands during a check group": [
    "fixtures/variants.mjs",
    'name: "redirect-during-walk"',
  ],
```

Run in `packages/a11y`: `npm test`
Expected: FAIL in `test/meta.test.ts`, once: `a client redirect that lands during a check group: fixtures/variants.mjs`.

In `packages/a11y/fixtures/variants.mjs`, add this page above `const day = (offset) =>`:

```js
// A client router that sends the page on at the first key press. Nothing
// before the keyboard group presses a key, so the redirect lands while the
// walk reads the page: the route must fail in my words, naming the group,
// never with Playwright's context error.
const REDIRECT_ON_KEY = page({
  body: `<main><h1>Om</h1><p><a href="/" style="display: inline-block; min-width: 44px; min-height: 44px; line-height: 44px">Forside</a></p></main>
    <script>addEventListener("keydown", () => location.replace("/"), { once: true });</script>`,
});
```

and add this entry as the last element of `VARIANTS`:

```js
  {
    name: "redirect-during-walk",
    files: { "site/about/index.html": REDIRECT_ON_KEY },
    exit: 1,
    output: [
      /ward-a11y: \/about ended on \/ while the keyboard check ran\. A listed route must stay on its own URL\./,
    ],
    absent: [/Execution context was destroyed/],
  },
```

Write both with the Edit tool: the entry holds regular expressions with backslashes.

Run in `packages/a11y`: `npx biome check --write fixtures/variants.mjs test/meta.test.ts` then `npm test` and `npm run test:a11y -- redirect-during-walk`
Expected: `npm test` passes, and `ok   redirect-during-walk`. To see it guard the wiring once, replace the `.catch(async (error: unknown) => { ... })` on `runCheck` in `checkRoute` with nothing, so the call reads `const found = await runCheck(check, page, ctx, shown);`, run the variant again (expected: `FAIL redirect-during-walk`: the output holds `the keyboard check failed on /about` and no `ended on / while the keyboard check ran`), and put the `.catch` back as Step 9 wrote it. Without the cause rule in `assertOnRoute` the variant fails too, on `Execution context was destroyed` in the printed cause (Task 1's probe: Playwright prints a cause's message).

- [ ] **Step 12: Run every suite**

Run in `packages/a11y`: `npm run lint && npm run typecheck && npm test && npm run test:e2e && npm run test:a11y`
Expected: `npm test` is the previous count plus 7 (6 in `test/keyboard.test.ts`, 1 in `test/rules.test.ts`; the new guard is a line in an existing test), all pass. `npm run test:e2e` is the previous count plus 17 (15 in `e2e/keyboard.spec.ts`, 2 in `e2e/ready.spec.ts`). `npm run test:a11y` ends with the previous `variants ok` count plus 1 (`redirect-during-walk`): the consumer's pages walk clean in both themes, and `client-redirect` still fails with its own words.

Then in the Ward root: `npm run lint && npm test`, both green with the same counts as before.

Run the invisible-character check from Global Constraints (this task touched `src/rules.ts` and `src/inpage.ts`) and expect no output.

- [ ] **Step 13: Commit**

```bash
git add packages/a11y/src/rules.ts packages/a11y/src/inpage.ts packages/a11y/src/checks/keyboard.ts packages/a11y/src/route.ts packages/a11y/e2e/keyboard.spec.ts packages/a11y/e2e/ready.spec.ts packages/a11y/test/keyboard.test.ts packages/a11y/test/rules.test.ts packages/a11y/test/meta.test.ts packages/a11y/fixtures/site/keyboard packages/a11y/fixtures/site/walk-limit.html packages/a11y/fixtures/site/redirect-on-key.html packages/a11y/fixtures/variants.mjs
git commit -m "Add the keyboard walk with keyboard/focus-dropped and suite/walk-limit, pass run errors through runCheck, check the route's URL after every group, and pin a redirect during the walk on the real path"
```

---

### Task 4: Traps

Stuck or cycling is not yet a trap. WCAG 2.1.2 lets a component hold focus as long as a standard key gets out, and its own example is a modal that cycles Tab and closes on Escape. So when Tab is stuck (the same element twice, the Tab press canceled) or cycles (a stop met again before the end), the walk tries Shift+Tab, Escape, Escape then Tab, ArrowDown, ArrowRight, ArrowUp and ArrowLeft, in that order, and the first key that moves focus out of the stuck element or the cycle wins. Escape then Tab is one sequence, recorded as `Escape+Tab`: CodeMirror 6 with `indentWithTab` keeps Tab and Shift+Tab and lets the next Tab leave right after Escape, which uses standard keys only (stress test A8). The walk tells the stuck element and the cycle's members by their serial ids (stress test A2):

- **A set that holds stop 0**, a modal open at load, gets the walk started over from the top whatever key got out of it (stress test A1): Escape that closes it, Escape that hands focus to a "Cookie settings" link in the footer, Shift+Tab. The walk records `restarted` and walks the page behind it, so no stop before the place focus landed is missed.
- **Shift+Tab** gets out backwards. That is no finding (call 2), but a Tab from the stop before the component would only enter it again. So the walk asks `nextInDomOrder()` for the first element after the component, focuses it with `el.focus()` from the page, records `jumped`, and goes on. With nothing after it, the walk records `escaped` and ends.
- **Escape that leaves `<body>` focused with `hasFocus()` true** closed a modal (call 6) when the set holds a stop inside an open modal: the walk records `restarted` and walks the page behind it from the top. From any other set it dropped focus on the way out, which breaks the house rule that focus returns on close and never to `<body>`: the walk records `escaped` and `dropped` (with the key), which is `keyboard/focus-dropped` on the set's first stop, and Tab goes on from there (stress test A6). Starting over there would walk the whole page twice and could push a long page into `suite/walk-limit`.
- **Any other key** that lands on an element records `escaped`, and the walk goes on from there.
- **None of them**: `trap`, the finding `keyboard/trap` (WCAG 2.1.2) on the stuck element or the cycle's first stop, and the walk ends, since it cannot go on.

The walk remembers every set it got out of. Meeting one again later, it jumps past without pressing the keys again, so a menu whose Escape sends focus back to its opener cannot loop.

A native `<dialog>` opened with `showModal()` at load behaves another way (Probed while writing, p2): Tab runs through it and out of the page, and the page behind it is inert, so the walk ends having seen only the dialog. So when the walk ends and a stop since its last start was in an open modal that is still open, it presses Escape once. If that closes the modal, the walk records `restarted` and walks the page.

Any key but Tab may close a dialog or move a widget, and that changes the tab-stop count the route test compares at the end (call 7). The group sets `ctx.changedPage` when its walk recorded any event but `dropped`, and the route test loads the route again before the next group: `page.goto`, `waitUntilReady`, the URL, theme and not-found checks, `installPageHelpers`, the same steps as its first load, and the tab stops come from that load. Without it, a page that opens with a cookie dialog fails every route as `suite/not-ready` (Review Focus 1). With a recount in its place, layout's reflow, target-44 and text-spacing reads would never see the dialog, and a cookie dialog is the usual home of small targets (stress test A3, my call 14.12). `CheckContext.reload` holds that load, so a group with more than one walk loads the route again before its next walk when the last one set `changedPage` (Tasks 8 and 10). The consumer variants `modal-at-load` and `modal-small-target` pin the reload on the real path.

**Files:**
- Create: `packages/a11y/fixtures/site/keyboard/trap/fail.html`, `packages/a11y/fixtures/site/keyboard/trap/pass.html`, `packages/a11y/fixtures/site/keyboard/trap/native.html`, `packages/a11y/fixtures/site/keyboard/trap/footer.html`
- Modify: `packages/a11y/src/rules.ts` (the rule), `packages/a11y/src/checks/types.ts` (`changedPage`, `reload`), `packages/a11y/src/inpage.ts` (`nextInDomOrder`), `packages/a11y/src/checks/keyboard.ts`, `packages/a11y/src/route.ts` (the load, and the reload after a group that changed the page), `packages/a11y/fixtures/variants.mjs` (`modal-at-load`, `modal-small-target`)
- Test: `packages/a11y/test/keyboard.test.ts`, `packages/a11y/test/rules.test.ts`, `packages/a11y/e2e/keyboard.spec.ts`

**Interfaces:**
- Consumes: everything Task 3 produced; `readPage` and `pageState` from `src/inpage.ts`, which `src/route.ts` already imports.
- Produces, in `src/checks/types.ts`: `CheckContext.changedPage?: boolean`; `CheckContext.reload?: () => Promise<void>`, set by the route test: it loads the route again the way the route test first loaded it, takes the tab stops from that load and clears `changedPage`.
- Produces, in `src/inpage.ts`: `PageHelpers.nextInDomOrder(after: number): number | null`, the serial id of the first element after the element with the serial id `after`, in document order, not inside it, rendered, enabled and with a `tabIndex` of 0 or more.
- Produces, from `src/checks/keyboard.ts`: the full `WalkEvent` union (`dropped { after; key?; culprit? }`, `trap { at; tried }`, `escaped { key; at }`, `jumped { from; to }`, `restarted { after }`); `walkPage` handles stuck and cycling focus by serial id, the jump, the restarts (a set that holds stop 0, whatever key gets out of it; Escape to `<body>` from a set in an open modal; the native modal at the end), Escape to `<body>` from any other set as `escaped` plus `dropped`, the `Escape+Tab` sequence and remembered sets; `walkFindings` reports `keyboard/trap` and the Escape drop; `keyboardRules` returns `["keyboard/focus-dropped", "keyboard/trap"]`; `checkKeyboard` sets `ctx.changedPage` and writes each jump to the test's log on one line.
- Produces, in `src/route.ts`: `checkRoute` loads the route through one local `load()`; after a group that set `ctx.changedPage`, it loads the route again through `ctx.reload` before the next group, so `stops` comes from that load and the flag is cleared. The tab-stop recount is gone.
- New rule id `keyboard/trap` (WCAG 2.1.2).

- [ ] **Step 1: Add the rule and its unit test**

In `packages/a11y/src/rules.ts`, add the rule to `RULES` after `"keyboard/focus-dropped"`:

```ts
  "keyboard/trap": { label: "wcag", criterion: "2.1.2", title: "Keyboard focus never gets stuck" },
```

Append to `packages/a11y/test/rules.test.ts`:

```ts
test("keyboard/trap is WCAG 2.1.2 and can be listed", () => {
  assert.equal(RULES["keyboard/trap"].label, "wcag");
  assert.equal(RULES["keyboard/trap"].criterion, "2.1.2");
  assert.equal(canBaseline("keyboard/trap"), true);
});
```

- [ ] **Step 2: Run the unit tests to see the meta-test fail**

Run in `packages/a11y`: `npm test`
Expected: FAIL in `test/meta.test.ts` with `keyboard/trap has no fail.html`. The new rules test passes.

- [ ] **Step 3: Write the fixture pages**

`packages/a11y/fixtures/site/keyboard/trap/fail.html` (an editor that cancels Tab, Shift+Tab, Escape and the arrows):

```html
<!doctype html>
<html lang="nb" data-theme="dark">
  <head><meta charset="utf-8"><title>Trap, fail</title></head>
  <body>
    <main>
      <h1>Kode</h1>
      <p><a href="/">Forside</a></p>
      <div id="editor" role="textbox" aria-label="Kode" aria-multiline="true" tabindex="0">let x = 1;</div>
      <p><a href="/hjelp">Hjelp</a></p>
    </main>
    <script>
      // An editor that keeps every key: Tab, Shift+Tab, Escape and the arrows.
      document.querySelector("#editor").addEventListener("keydown", (event) => {
        event.preventDefault();
      });
    </script>
  </body>
</html>
```

`packages/a11y/fixtures/site/keyboard/trap/pass.html` (a cookie dialog that opens with the page, cycles Tab and closes on Escape, Review Focus 1, and an editor that keeps Tab and lets Shift+Tab out):

```html
<!doctype html>
<html lang="nb" data-theme="dark">
  <head><meta charset="utf-8"><title>Trap, pass</title></head>
  <body>
    <div id="consent" role="dialog" aria-modal="true" aria-labelledby="consent-title" style="position: fixed; inset: auto 0 0 0; padding: 16px; background: #111; color: #fff">
      <p id="consent-title">Vi bruker informasjonskapsler.</p>
      <button id="accept" type="button">Godta</button>
      <button id="reject" type="button">Avvis</button>
    </div>
    <main>
      <h1>Kode</h1>
      <p><a id="before" href="/">Forside</a></p>
      <div id="editor" role="textbox" aria-label="Kode" aria-multiline="true" tabindex="0">let x = 1;</div>
      <p><a id="after" href="/hjelp">Hjelp</a></p>
    </main>
    <script>
      // A cookie dialog that opens with the page, holds focus, cycles Tab
      // and closes on Escape.
      const consent = document.querySelector("#consent");
      const choices = [...consent.querySelectorAll("button")];
      choices[0].focus();
      consent.addEventListener("keydown", (event) => {
        if (event.key === "Escape") {
          consent.remove();
          return;
        }
        if (event.key !== "Tab") return;
        event.preventDefault();
        const at = choices.indexOf(document.activeElement);
        const step = event.shiftKey ? -1 : 1;
        choices[(at + step + choices.length) % choices.length].focus();
      });
      // An editor that keeps Tab for indenting. Shift+Tab leaves it.
      document.querySelector("#editor").addEventListener("keydown", (event) => {
        if (event.key === "Tab" && !event.shiftKey) event.preventDefault();
      });
    </script>
  </body>
</html>
```

`packages/a11y/fixtures/site/keyboard/trap/native.html` (a native modal at load):

```html
<!doctype html>
<html lang="nb" data-theme="dark">
  <head><meta charset="utf-8"><title>Trap, a native modal at load</title></head>
  <body>
    <dialog id="consent" aria-labelledby="consent-title">
      <p id="consent-title">Vi bruker informasjonskapsler.</p>
      <button id="accept" type="button">Godta</button>
      <button id="reject" type="button">Avvis</button>
    </dialog>
    <main>
      <h1>Forside</h1>
      <p><a id="first" href="/">Forside</a> <a id="second" href="/om">Om oss</a></p>
    </main>
    <script>
      document.querySelector("#consent").showModal();
    </script>
  </body>
</html>
```

`packages/a11y/fixtures/site/keyboard/trap/footer.html` (stress test A1: a cookie dialog at load whose Escape hands focus to the cookie settings link in the footer, past the page's own stops):

```html
<!doctype html>
<html lang="nb" data-theme="dark">
  <head><meta charset="utf-8"><title>Trap, a dialog at load that hands focus to the footer</title></head>
  <body>
    <div id="consent" role="dialog" aria-modal="true" aria-labelledby="consent-title" style="position: fixed; inset: auto 0 0 0; padding: 16px; background: #111; color: #fff">
      <p id="consent-title">Vi bruker informasjonskapsler.</p>
      <button id="accept" type="button">Godta</button>
      <button id="reject" type="button">Avvis</button>
    </div>
    <main>
      <h1>Forside</h1>
      <p><a id="first" href="/">Forside</a> <a id="second" href="/om">Om oss</a></p>
    </main>
    <footer><a id="settings" href="/cookies">Innstillinger for informasjonskapsler</a></footer>
    <script>
      // A cookie dialog that opens with the page, holds focus and cycles Tab.
      // Escape closes it and hands focus to the settings link in the footer.
      const consent = document.querySelector("#consent");
      const choices = [...consent.querySelectorAll("button")];
      choices[0].focus();
      consent.addEventListener("keydown", (event) => {
        if (event.key === "Escape") {
          consent.remove();
          document.querySelector("#settings").focus();
          return;
        }
        if (event.key !== "Tab") return;
        event.preventDefault();
        const at = choices.indexOf(document.activeElement);
        const step = event.shiftKey ? -1 : 1;
        choices[(at + step + choices.length) % choices.length].focus();
      });
    </script>
  </body>
</html>
```

- [ ] **Step 4: Write the tests**

In `packages/a11y/test/keyboard.test.ts`, replace the test "the keyboard group's rules are the same in every theme" with:

```ts
test("the keyboard group's rules are the same in every theme", () => {
  const walk = ["keyboard/focus-dropped", "keyboard/trap"];
  assert.deepEqual(keyboardRules(ctx(true)), walk);
  assert.deepEqual(keyboardRules(ctx(false)), walk);
});
```

and append:

```ts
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
```

In `packages/a11y/e2e/keyboard.spec.ts`, replace the imports from `../src/checks/keyboard.ts`, `../src/inpage.ts` and `../src/route.ts`:

```ts
import { checkKeyboard, WALK_LIMIT, type Walk, walkPage } from "../src/checks/keyboard.ts";
```

```ts
import { installPageHelpers } from "../src/inpage.ts";
import { assertOnRoute } from "../src/route.ts";
```

with:

```ts
import {
  checkKeyboard,
  WALK_LIMIT,
  type Walk,
  walkFindings,
  walkPage,
} from "../src/checks/keyboard.ts";
```

```ts
import { installPageHelpers, pageState, readPage } from "../src/inpage.ts";
import { assertOnRoute, assertStillReady, waitUntilReady } from "../src/route.ts";
```

replace `const RULES_HERE = ["keyboard/focus-dropped"];` with:

```ts
const RULES_HERE = ["keyboard/focus-dropped", "keyboard/trap"];
```

and append:

```ts
test("a trap no key gets out of ends the walk, with the keys it tried", async ({ page }) => {
  await open(page, "/keyboard/trap/fail");
  const { stops, walk } = await walkOn(page);
  expect(stops).toEqual(["1 body > main > p:nth-of-type(1) > a", "2 #editor"]);
  expect(walk.events).toEqual([
    {
      kind: "trap",
      at: [2],
      tried: [
        "Shift+Tab",
        "Escape",
        "Escape+Tab",
        "ArrowDown",
        "ArrowRight",
        "ArrowUp",
        "ArrowLeft",
      ],
    },
  ]);
  const findings = await checkKeyboard(page, ctx());
  expect(findings.map((found) => [found.rule, found.label, found.criterion, found.target])).toEqual(
    [["keyboard/trap", "wcag", "2.1.2", "#editor"]],
  );
  expect(findings[0]?.message).toMatch(
    /^Focus gets stuck on this text field: it cancels the Tab key/,
  );
});

test("a dialog at load that cycles Tab and closes on Escape starts the walk over, and a component only Shift+Tab leaves is jumped past", async ({
  page,
}) => {
  await open(page, "/keyboard/trap/pass");
  const { stops, walk } = await walkOn(page);
  expect(stops).toEqual(["0 #accept", "1 #reject", "2 #before", "3 #editor", "4 #after"]);
  expect(walk.events).toEqual([
    { kind: "restarted", after: 1 },
    { kind: "jumped", from: 3, to: "#after" },
  ]);
});

test("a native modal at load is closed with Escape once Tab leaves the page, and the page behind it is walked", async ({
  page,
}) => {
  await open(page, "/keyboard/trap/native");
  const { stops, walk } = await walkOn(page);
  expect(stops).toEqual(["0 #accept", "1 #reject", "2 #first", "3 #second"]);
  expect(walk.events).toEqual([{ kind: "restarted", after: 1 }]);
  expect(await rulesOn(page, "/keyboard/trap/native")).toEqual([]);
});

test("a component that keeps Tab and lets Escape out is escaped, and the walk goes on from there", async ({
  page,
}) => {
  await open(page, "/keyboard/focus-dropped/pass");
  await page.evaluate(() => {
    document
      .querySelector("main")
      ?.insertAdjacentHTML(
        "beforeend",
        '<div id="menu" role="menu" tabindex="0" aria-label="Valg">Valg</div><p><a id="out" href="/">Ut</a></p>',
      );
    document.querySelector("#menu")?.addEventListener("keydown", (event) => {
      if (!(event instanceof KeyboardEvent)) return;
      if (event.key === "Tab") event.preventDefault();
      if (event.key === "Escape") document.querySelector<HTMLElement>("#out")?.focus();
    });
  });
  const { stops, walk } = await walkOn(page);
  expect(stops.slice(-2)).toEqual(["4 #menu", "5 #out"]);
  expect(walk.events).toEqual([{ kind: "escaped", key: "Escape", at: [4] }]);
});

test("a component that keeps Tab, Shift+Tab and Escape and lets an arrow key out is escaped with that key", async ({
  page,
}) => {
  await open(page, "/keyboard/focus-dropped/pass");
  await page.evaluate(() => {
    document
      .querySelector("main")
      ?.insertAdjacentHTML(
        "beforeend",
        '<div id="grid" role="application" tabindex="0" aria-label="Rutenett">Rutenett</div><p><a id="out" href="/">Ut</a></p>',
      );
    document.querySelector("#grid")?.addEventListener("keydown", (event) => {
      if (!(event instanceof KeyboardEvent)) return;
      if (event.key === "ArrowDown") {
        document.querySelector<HTMLElement>("#out")?.focus();
        return;
      }
      event.preventDefault();
    });
  });
  const { stops, walk } = await walkOn(page);
  expect(stops.slice(-2)).toEqual(["4 #grid", "5 #out"]);
  expect(walk.events).toEqual([{ kind: "escaped", key: "ArrowDown", at: [4] }]);
});

// Both trap pages are stuck on one element; this is the cycle a script modal
// with no Escape makes, the trap most pages have.
test("a cycle no key gets out of is a WCAG trap on its first stop", async ({ page }) => {
  await open(page, "/keyboard/focus-dropped/pass");
  await page.evaluate(() => {
    document
      .querySelector("main")
      ?.insertAdjacentHTML(
        "beforeend",
        '<div id="choices" role="group" aria-label="Valg"><button id="c1" type="button">En</button> <button id="c2" type="button">To</button></div><p><a id="out" href="/">Ut</a></p>',
      );
    const box = document.querySelector("#choices");
    const buttons = [...(box?.querySelectorAll<HTMLElement>("button") ?? [])];
    box?.addEventListener("keydown", (event) => {
      if (!(event instanceof KeyboardEvent)) return;
      event.preventDefault();
      if (event.key !== "Tab") return;
      const at = buttons.indexOf(document.activeElement as HTMLElement);
      const step = event.shiftKey ? -1 : 1;
      buttons[(at + step + buttons.length) % buttons.length]?.focus();
    });
  });
  const { stops, walk } = await walkOn(page);
  expect(stops.slice(-2)).toEqual(["4 #c1", "5 #c2"]);
  expect(walk.events).toEqual([
    {
      kind: "trap",
      at: [4, 5],
      tried: [
        "Shift+Tab",
        "Escape",
        "Escape+Tab",
        "ArrowDown",
        "ArrowRight",
        "ArrowUp",
        "ArrowLeft",
      ],
    },
  ]);
  const traps = walkFindings(walk, "/fixture").filter((found) => found.rule === "keyboard/trap");
  expect(traps.map((found) => [found.rule, found.criterion, found.target])).toEqual([
    ["keyboard/trap", "2.1.2", "#c1"],
  ]);
  expect(traps[0]?.message).toMatch(/^Focus cycles through 2 stops from this button on/);
});

test("a trap the walk got out of is jumped past when the walk meets it again", async ({ page }) => {
  await open(page, "/keyboard/focus-dropped/pass");
  // Escape sends focus back to the link before the menu, so the next Tab
  // enters the menu again.
  await page.evaluate(() => {
    document
      .querySelector("main")
      ?.insertAdjacentHTML(
        "beforeend",
        '<p><a id="opener" href="/">Valg</a></p><div id="menu" role="menu" tabindex="0" aria-label="Valg">Valg</div><p><a id="out" href="/">Ut</a></p>',
      );
    document.querySelector("#menu")?.addEventListener("keydown", (event) => {
      if (!(event instanceof KeyboardEvent)) return;
      if (event.key === "Tab") event.preventDefault();
      if (event.key === "Escape") document.querySelector<HTMLElement>("#opener")?.focus();
    });
  });
  const { stops, walk } = await walkOn(page);
  expect(walk.events.map((event) => event.kind)).toEqual(["escaped", "jumped"]);
  expect(stops.slice(-4)).toEqual(["5 #menu", "6 #opener", "7 #menu", "8 #out"]);
});

test("the group marks the page changed when the walk closed a dialog, and a new load brings the dialog back", async ({
  page,
}) => {
  await page.goto("/keyboard/trap/pass");
  const stops = await waitUntilReady(page);
  await installPageHelpers(page);
  const context = ctx();
  await checkKeyboard(page, context);
  expect(context.changedPage).toBe(true);
  // The page the walk left has the dialog's two buttons fewer: compared with
  // it, the route would fail as suite/not-ready, and layout would never see
  // the dialog.
  expect((await readPage(page, pageState)).stops).toBe(stops - 2);
  await expect(assertStillReady(page, stops, "/fixture")).rejects.toThrow(/suite\/not-ready/);
  // What the route test's reload does: the route as it loads, dialog and all.
  await page.goto("/keyboard/trap/pass");
  expect(await waitUntilReady(page)).toBe(stops);
  await assertStillReady(page, stops, "/fixture");
});

// Stress test A1: the dialog holds stop 0, so the walk starts over from the
// top when Escape gets out, and main's links are walked though Escape sent
// focus to the footer.
test("a dialog at load whose Escape hands focus to the footer starts the walk over from the top", async ({
  page,
}) => {
  await open(page, "/keyboard/trap/footer");
  const { stops, walk } = await walkOn(page);
  expect(stops).toEqual(["0 #accept", "1 #reject", "2 #first", "3 #second", "4 #settings"]);
  expect(walk.events).toEqual([{ kind: "restarted", after: 1 }]);
});

// Stress test A6: no modal held this menu, so Escape that drops focus to the
// page is focus-dropped, and starting over would walk the page twice.
test("Escape that drops focus from a menu that was no modal is focus-dropped, and the walk goes on", async ({
  page,
}) => {
  await open(page, "/keyboard/focus-dropped/pass");
  await page.evaluate(() => {
    document
      .querySelector("main")
      ?.insertAdjacentHTML(
        "beforeend",
        '<div id="menu" role="menu" aria-label="Valg"><button id="m1" role="menuitem" type="button">En</button> <button id="m2" role="menuitem" type="button">To</button></div><p><a id="out" href="/">Ut</a></p>',
      );
    // A menu open on the page that cycles Tab and removes itself on Escape
    // without giving focus back to anything.
    const menu = document.querySelector("#menu");
    const items = [...(menu?.querySelectorAll<HTMLElement>("button") ?? [])];
    menu?.addEventListener("keydown", (event) => {
      if (!(event instanceof KeyboardEvent) || !menu) return;
      if (event.key === "Escape") {
        menu.remove();
        return;
      }
      if (event.key !== "Tab") return;
      event.preventDefault();
      items.find((item) => item !== document.activeElement)?.focus();
    });
  });
  const { stops, walk } = await walkOn(page);
  expect(stops.slice(-3)).toEqual(["4 #m1", "5 #m2", "6 #out"]);
  expect(walk.events).toEqual([
    { kind: "escaped", key: "Escape", at: [4, 5] },
    { kind: "dropped", after: 4, key: "Escape" },
  ]);
  expect(walk.presses).toBeLessThan(2 * walk.stops.length);
  const dropped = walkFindings(walk, "/fixture").filter(
    (found) => found.rule === "keyboard/focus-dropped",
  );
  expect(dropped.map((found) => found.target)).toEqual(["#m1"]);
  expect(dropped[0]?.message).toMatch(/^Escape closed what this menu item is part of/);
});

// Stress test A8: CodeMirror 6's way out (codemirror.net/docs/ref,
// temporarilySetTabFocusMode): an Escape the editor does not handle lets the
// next Tab leave.
test("an editor that lets Tab leave right after Escape is escaped with Escape+Tab, and is no trap", async ({
  page,
}) => {
  await open(page, "/keyboard/focus-dropped/pass");
  await page.evaluate(() => {
    document
      .querySelector("main")
      ?.insertAdjacentHTML(
        "beforeend",
        '<div id="code" role="textbox" aria-label="Kode" aria-multiline="true" tabindex="0">let x = 1;</div><p><a id="out" href="/">Ut</a></p>',
      );
    // Tab and Shift+Tab indent, except the Tab right after Escape.
    let leaving = false;
    document.querySelector("#code")?.addEventListener("keydown", (event) => {
      if (!(event instanceof KeyboardEvent)) return;
      if (event.key === "Escape") {
        leaving = true;
        return;
      }
      const lets = event.key === "Tab" && leaving;
      leaving = false;
      if (event.key === "Tab" && !lets) event.preventDefault();
    });
  });
  const { stops, walk } = await walkOn(page);
  expect(stops.slice(-2)).toEqual(["4 #code", "5 #out"]);
  expect(walk.events).toEqual([{ kind: "escaped", key: "Escape+Tab", at: [4] }]);
  expect(walkFindings(walk, "/fixture")).toEqual([]);
});

test("a walk that pressed only Tab leaves the page unchanged", async ({ page }) => {
  await open(page, "/keyboard/focus-dropped/fail");
  const context = ctx();
  await checkKeyboard(page, context);
  expect(context.changedPage).toBeUndefined();
});
```

- [ ] **Step 5: Run the new tests to see them fail**

Run in `packages/a11y`: `npm test`
Expected: FAIL in `test/keyboard.test.ts`: "a stuck stop is a WCAG trap" gets a `keyboard/focus-dropped` finding on `body` (Task 3's `walkFindings` reads every event as a drop), and "a way out by a key" gets two (on `#s1` and on `body`).

Run in `packages/a11y`: `npm run test:e2e -- e2e/keyboard.spec.ts`
Expected: FAIL. "keyboard/trap: the failing page fails with exactly this rule" gets `[]` (the walk ends at the stuck editor with no event), the pass-page walk ends at stop 1 when the dialog cycles, the native-modal and footer walks end after `#reject`, the arrow-key, Escape+Tab and cycle walks end on `#grid`, on `#code` and after `#c2` with no event, the menu walk ends after `#m2`, and the changed-page test reads `changedPage` as `undefined`.

- [ ] **Step 6: Tell the route test when the page changed on purpose**

In `packages/a11y/src/checks/types.ts`, add to `CheckContext` after `primary`:

```ts
  // Set by a group that changed the page on purpose (the keyboard walk
  // pressed Escape and closed a dialog), so the route test loads the route
  // again before the next group.
  changedPage?: boolean;
  // Set by the route test: loads the route again the way the route test
  // first loaded it, takes the tab stops from that load and clears
  // changedPage. A group with more than one walk calls it before its next
  // walk when the last one set changedPage, so every walk starts on the
  // page as it loads.
  reload?: () => Promise<void>;
```

- [ ] **Step 7: Find the first element after a component**

In `packages/a11y/src/inpage.ts`, add to `PageHelpers` after `keyPrevented(): boolean;`:

```ts
  nextInDomOrder(after: number): number | null;
```

Inside `pageHelpers()`, right below `readStop`, add:

```ts
  // The elements Tab can reach, by tag and attribute. The walk's own reads
  // decide what really takes focus; this list is only for the jump past a
  // component that Shift+Tab alone leaves.
  const FOCUSABLE =
    'a[href], button, input, select, textarea, summary, iframe, [tabindex], [contenteditable=""], [contenteditable="true"]';

  // The serial id of the first element after the element with the serial
  // id `after`, in document order and not inside it, that Tab could reach:
  // rendered, enabled and not taken out of the order with a negative
  // tabindex.
  function nextInDomOrder(after: number): number | null {
    const from = byId(after);
    if (!from) return null;
    for (const el of document.querySelectorAll<HTMLElement>(FOCUSABLE)) {
      if (from.contains(el)) continue;
      if (!(from.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)) continue;
      if (el.tabIndex < 0 || el.matches(":disabled") || !rendered(el)) continue;
      return idOf(el);
    }
    return null;
  }
```

and add `nextInDomOrder,` to the returned object after `keyPrevented,`.

- [ ] **Step 8: Get out of stuck and cycling focus**

In `packages/a11y/src/checks/keyboard.ts`, replace the `WalkEvent` type:

```ts
export type WalkEvent =
  // Focus fell back to the page after the stop with this index. culprit is
  // the element Tab reached when that element let go of focus at once (it
  // blurred, removed or hid itself), and the finding goes on it.
  { kind: "dropped"; after: number; culprit?: { target: string; role: string } };
```

with:

```ts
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
  // No key moved focus out of these stops, and the walk ended there.
  | { kind: "trap"; at: number[]; tried: string[] }
  // This key moved focus out of these stops, and the walk went on.
  | { kind: "escaped"; key: string; at: number[] }
  // Only Shift+Tab left the stop with this index, so the walk moved focus
  // to the first element after it in document order and went on.
  | { kind: "jumped"; from: number; to: string }
  // A key closed a modal, and the walk started over from the top.
  | { kind: "restarted"; after: number };
```

Right above the comment `// A stop that held focus over this many presses`, add:

```ts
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

```

Right below `toTop`, add:

```ts
// Whether a modal is open: a dialog opened with showModal(), or a rendered
// element with aria-modal="true".
async function modalOpen(page: Page): Promise<boolean> {
  return page.evaluate(
    () =>
      document.querySelector("dialog:modal") !== null ||
      [...document.querySelectorAll('[aria-modal="true"]')].some((el) => el.checkVisibility()),
  );
}
```

Replace the whole `walkFrom` function, from its comment `// The walk itself.` to its closing brace, with:

```ts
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
  // The stops since the walk last started over or got out of a trap, by
  // serial id, with their place in walk.stops: a revisit among them is a
  // cycle.
  let seen = new Map<number, number>();
  // Where in walk.stops the walk last started over.
  let startedAt = 0;
  // The trap sets the walk got out of, by serial id. Meeting one again, it
  // jumps past without pressing the keys again.
  const escaped: number[][] = [];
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
  // is not in it, and goes on from there. False when there is none.
  const jump = async (set: Stop[]): Promise<boolean> => {
    const ids = set.map((stop) => stop.id);
    const from = set.at(-1);
    if (from === undefined) return false;
    const after = (id: number): Promise<number | null> =>
      page.evaluate((one) => globalThis.__wardA11y.nextInDomOrder(one), id);
    let to = await after(from.id);
    while (to !== null && ids.includes(to)) to = await after(to);
    if (to === null) return false;
    const read = await page.evaluate(
      ({ id, before }) =>
        new Promise<StopRead>((resolve, reject) => {
          (globalThis.__wardA11y.byId(id) as HTMLElement | null)?.focus();
          setTimeout(() => {
            try {
              resolve(globalThis.__wardA11y.readStop(before));
            } catch (error) {
              reject(error);
            }
          }, 0);
        }),
      { id: to, before: from.id },
    );
    walk.events.push({ kind: "jumped", from: from.index, to: read.target });
    await add(read);
    return true;
  };

  // Stuck or cycling is not yet a trap: WCAG 2.1.2 lets a component keep
  // focus when a standard key gets out. True when the walk goes on.
  const getOut = async (set: Stop[]): Promise<boolean> => {
    const ids = set.map((stop) => stop.id);
    const at = set.map((stop) => stop.index);
    if (escaped.some((known) => known.some((id) => ids.includes(id)))) {
      return jump(set);
    }
    for (const key of ESCAPE_KEYS) {
      const read = await tryKey(key);
      if (read.kind !== "body" && ids.includes(read.id)) continue;
      escaped.push(ids);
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
    walk.events.push({ kind: "trap", at, tried: [...ESCAPE_KEYS] });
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
      // Focus left the page, so the walk is complete. Unless a native modal
      // that opened with the page held it: Tab runs through the modal and
      // out of the page, and the page behind it is inert. Escape closes it,
      // and the walk starts over on the page behind.
      const inModal = walk.stops.slice(startedAt).some((stop) => stop.inDialog);
      if (inModal && (await modalOpen(page))) {
        await press("Escape");
        if (!(await modalOpen(page))) {
          await restart();
          continue;
        }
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
```

In `walkFindings`, replace the loop over `walk.events`:

```ts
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
```

with:

```ts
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
      add(
        "keyboard/trap",
        first?.target ?? "body",
        cycle
          ? `Focus cycles through ${plural(event.at.length, "stop")} from this ${first?.role ?? "element"} on, and ${event.tried.join(", ")} all leave it there, so a keyboard user cannot get out. Let Escape close the component or let Tab move on past it.`
          : `Focus gets stuck on this ${first?.role ?? "element"}: it cancels the Tab key, and ${event.tried.join(", ")} all leave focus on it, so a keyboard user cannot get out. Let Tab move on, or let Escape or Shift+Tab leave it.`,
      );
    }
  }
```

Replace everything from `const WALK_RULES` to the end of the file with:

```ts
const WALK_RULES = ["keyboard/focus-dropped", "keyboard/trap"];

// The rule ids the keyboard group runs in this theme.
export function keyboardRules(_ctx: CheckContext): readonly string[] {
  return WALK_RULES;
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

// The keyboard group: the walk at 1280 px. It runs in every theme.
export async function checkKeyboard(page: Page, ctx: CheckContext): Promise<Finding[]> {
  const { walk, findings } = await walkPage(page, ctx.where);
  // Any key but Tab may have closed a dialog or moved a widget.
  if (walk.events.some((event) => event.kind !== "dropped")) ctx.changedPage = true;
  logJumps(walk, ctx.where);
  return [...findings, ...walkFindings(walk, ctx.where)];
}
```

- [ ] **Step 9: Load the route again after a group that changed the page**

My call of 14.12.2026 (stress test A3): a recount would leave layout, the forced-colors walk and the 320 px walk on the page the walk left, so a cookie dialog the walk closed with Escape would never be measured. The route test loads the route again instead, with the same steps as its first load.

In `packages/a11y/src/route.ts`, in `checkRoute`, replace everything from `  const response = await page.goto(route);` down to and including the `ctx` line:

```ts
  const response = await page.goto(route);
  // The not-found page is a page of the build, listed like any other. It
  // renders the not-found view by design, and some preview servers answer 404
  // for it, so it alone may do both.
  const notFoundPage = isNotFoundPage(route);
  const status = response?.status();
  if (status !== 200 && !(notFoundPage && status === 404)) {
    throw new Error(
      `ward-a11y: ${shown} answered ${status ?? "nothing"}. A listed route must answer 200.`,
    );
  }
  // A client router redirects or renders its not-found view after the load
  // event, so the page settles before anything is read off it.
  const stops = await waitUntilReady(
    page,
    readyFor(options, route),
    route,
    notFoundPage ? undefined : options.notFound,
  );
  const landed = routeOfUrl(page.url());
  if (landed !== where) {
    throw new Error(
      `ward-a11y: ${shown} ended on ${oneLine(landed)}. A listed route must stay on its own URL.`,
    );
  }
  const theme = await readPage(page, () => document.documentElement.dataset.theme ?? null);
  if (theme !== meta.theme) {
    throw new Error(
      `ward-a11y: <html data-theme> is ${JSON.stringify(theme)} on ${shown}, after localStorage "theme" was set to "${meta.theme}" before load. The package only knows that way of choosing a theme.`,
    );
  }
  if (!notFoundPage && options.notFound && (await showsNotFound(page, options.notFound))) {
    throw notFoundError(route, options.notFound);
  }

  await installPageHelpers(page);
  const ctx: CheckContext = { where, lang, theme: meta.theme, primary: meta.primary };
```

with:

```ts
  // The not-found page is a page of the build, listed like any other. It
  // renders the not-found view by design, and some preview servers answer 404
  // for it, so it alone may do both.
  const notFoundPage = isNotFoundPage(route);
  // Loads the route, waits until it is ready, checks that it stayed on its
  // URL in its theme, installs the page helpers and returns its tab stops.
  // The storage and the animation recorder above are init scripts, so they
  // run again on every load. The route test loads the route here, and again
  // after a group that changed the page on purpose.
  const load = async (): Promise<number> => {
    const response = await page.goto(route);
    const status = response?.status();
    if (status !== 200 && !(notFoundPage && status === 404)) {
      throw new Error(
        `ward-a11y: ${shown} answered ${status ?? "nothing"}. A listed route must answer 200.`,
      );
    }
    // A client router redirects or renders its not-found view after the load
    // event, so the page settles before anything is read off it.
    const count = await waitUntilReady(
      page,
      readyFor(options, route),
      route,
      notFoundPage ? undefined : options.notFound,
    );
    const landed = routeOfUrl(page.url());
    if (landed !== where) {
      throw new Error(
        `ward-a11y: ${shown} ended on ${oneLine(landed)}. A listed route must stay on its own URL.`,
      );
    }
    const theme = await readPage(page, () => document.documentElement.dataset.theme ?? null);
    if (theme !== meta.theme) {
      throw new Error(
        `ward-a11y: <html data-theme> is ${JSON.stringify(theme)} on ${shown}, after localStorage "theme" was set to "${meta.theme}" before load. The package only knows that way of choosing a theme.`,
      );
    }
    if (!notFoundPage && options.notFound && (await showsNotFound(page, options.notFound))) {
      throw notFoundError(route, options.notFound);
    }
    await installPageHelpers(page);
    return count;
  };
  // The storage as the route test starts, before the first load: the
  // project's own storageState (a signed-in session, say) and nothing the
  // page wrote. Read before any page of the origin is open, it costs nothing
  // unless the project seeds storage.
  const stored = await page.context().storageState({ indexedDB: true });
  let stops = await load();
  // A group that changed the page on purpose (the walk closed a cookie
  // dialog with Escape) has the route loaded again, so the walks and groups
  // after it see the page as it loads: layout measures the dialog's buttons,
  // and the last count compares with this load, not with the page the walk
  // left. The storage goes back first, since many dialogs save "closed" when
  // they close and would stay closed on the next load. setStorageState puts
  // back cookies, localStorage and IndexedDB; sessionStorage belongs to the
  // tab, so the page clears it itself.
  const reload = async (): Promise<void> => {
    await readPage(page, () => sessionStorage.clear());
    await page.context().setStorageState(stored);
    stops = await load();
    ctx.changedPage = false;
  };
  const ctx: CheckContext = { where, lang, theme: meta.theme, primary: meta.primary, reload };
```

`reload` refers to `ctx`, which is declared after it: the arrow runs only once a group has run, so `ctx` is in place by then.

The storage restore (my review of 14.12.2026, probed the same day on Playwright 1.65.2): `storageState()` before the first load holds the cookies and the origins the project's own `storageState` seeded, and `setStorageState()` (Playwright 1.59 and later, inside the peer range) clears and refills every origin the context has visited through a hidden page it closes again. In the probe, a dialog that Escape had marked closed in localStorage, a cookie and sessionStorage stayed closed on a plain reload and opened again after the restore; the seeded `auth` key and the theme init script's key survived, `document.hasFocus()` stayed true, one page was left open, and the restore cost 51 ms. Known limit: a `pagehide` handler that writes storage runs after the restore, during the next `goto`, and keeps what it wrote.

In the loop, right below the line `if (before !== undefined) resize = { before, after: (await readPage(page, pageState)).stops };`, add:

```ts
      if (ctx.changedPage) await reload();
```

- [ ] **Step 10: Run the keyboard tests to see them pass**

Run in `packages/a11y`: `npx biome check --write src/rules.ts src/inpage.ts src/route.ts src/checks/types.ts src/checks/keyboard.ts e2e/keyboard.spec.ts test/keyboard.test.ts test/rules.test.ts` then `npm test` and `npm run test:e2e -- e2e/keyboard.spec.ts`
Expected: both pass. The e2e run is 29 tests. The trap pass-page tests print one line to the log: `ward-a11y: on /fixture, only Shift+Tab left #editor, so the keyboard walk moved focus to #after and went on.`

- [ ] **Step 11: Add the consumer variants that must pass and be measured with a dialog at load**

In `packages/a11y/fixtures/variants.mjs`, add these two pages above `const day = (offset) =>`:

```js
// A cookie dialog that opens with the page, holds focus, cycles Tab and
// closes on Escape. The keyboard walk closes it and starts over, and the
// route test loads the page again before layout: the route must pass, never
// fail as suite/not-ready.
const MODAL_AT_LOAD = page({
  body: `<div id="consent" role="dialog" aria-modal="true" aria-labelledby="consent-title" style="position: fixed; inset: auto 0 0 0; padding: 16px; background: #000; color: #fff">
      <p id="consent-title">Vi bruker informasjonskapsler.</p>
      <button type="button" style="min-width: 44px; min-height: 44px">Godta</button>
      <button type="button" style="min-width: 44px; min-height: 44px">Avvis</button>
    </div>
    <main><h1>Om</h1><p><a href="/" style="display: inline-block; min-width: 44px; min-height: 44px; line-height: 44px">Forside</a></p></main>
    <script>
      const consent = document.querySelector("#consent");
      const choices = [...consent.querySelectorAll("button")];
      choices[0].focus();
      consent.addEventListener("keydown", (event) => {
        if (event.key === "Escape") {
          consent.remove();
          return;
        }
        if (event.key !== "Tab") return;
        event.preventDefault();
        const at = choices.indexOf(document.activeElement);
        const step = event.shiftKey ? -1 : 1;
        choices[(at + step + choices.length) % choices.length].focus();
      });
    </script>`,
});

// The same dialog with a 20 px close button (stress test A3). The walk
// closes the dialog, so only the reload lets layout measure the button: the
// route must fail with layout/target-44 on it.
const MODAL_SMALL_TARGET = page({
  body: `<div id="consent" role="dialog" aria-modal="true" aria-labelledby="consent-title" style="position: fixed; inset: auto 0 0 0; padding: 16px; background: #000; color: #fff">
      <p id="consent-title">Vi bruker informasjonskapsler.</p>
      <button type="button" style="min-width: 44px; min-height: 44px">Godta</button>
      <button type="button" style="min-width: 44px; min-height: 44px">Avvis</button>
      <button id="small" type="button" aria-label="Lukk" style="width: 20px; height: 20px; padding: 0">x</button>
    </div>
    <main><h1>Om</h1><p><a href="/" style="display: inline-block; min-width: 44px; min-height: 44px; line-height: 44px">Forside</a></p></main>
    <script>
      const consent = document.querySelector("#consent");
      const choices = [...consent.querySelectorAll("button")];
      choices[0].focus();
      consent.addEventListener("keydown", (event) => {
        if (event.key === "Escape") {
          consent.remove();
          return;
        }
        if (event.key !== "Tab") return;
        event.preventDefault();
        const at = choices.indexOf(document.activeElement);
        const step = event.shiftKey ? -1 : 1;
        choices[(at + step + choices.length) % choices.length].focus();
      });
    </script>`,
});

// The same dialog with its 20 px close button, remembering in localStorage
// that Escape closed it, as many cookie banners do. Only the storage put back
// before the reload opens it again for layout: the route must fail with
// layout/target-44 on the button.
const MODAL_REMEMBERED = page({
  body: `<div id="consent" role="dialog" aria-modal="true" aria-labelledby="consent-title" style="position: fixed; inset: auto 0 0 0; padding: 16px; background: #000; color: #fff">
      <p id="consent-title">Vi bruker informasjonskapsler.</p>
      <button type="button" style="min-width: 44px; min-height: 44px">Godta</button>
      <button type="button" style="min-width: 44px; min-height: 44px">Avvis</button>
      <button id="close" type="button" aria-label="Lukk" style="width: 20px; height: 20px; padding: 0">x</button>
    </div>
    <main><h1>Om</h1><p><a href="/" style="display: inline-block; min-width: 44px; min-height: 44px; line-height: 44px">Forside</a></p></main>
    <script>
      const consent = document.querySelector("#consent");
      const choices = [...consent.querySelectorAll("button")];
      if (localStorage.getItem("consent-closed")) consent.remove();
      else choices[0].focus();
      consent.addEventListener("keydown", (event) => {
        if (event.key === "Escape") {
          localStorage.setItem("consent-closed", "1");
          consent.remove();
          return;
        }
        if (event.key !== "Tab") return;
        event.preventDefault();
        const at = choices.indexOf(document.activeElement);
        const step = event.shiftKey ? -1 : 1;
        choices[(at + step + choices.length) % choices.length].focus();
      });
    </script>`,
});
```

and add these three entries as the last elements of `VARIANTS`:

```js
  {
    name: "modal-at-load",
    files: { "site/about/index.html": MODAL_AT_LOAD },
    exit: 0,
    output: [/\b10 passed\b/],
    absent: [/suite\/not-ready/, /keyboard\//],
  },
  {
    name: "modal-small-target",
    files: { "site/about/index.html": MODAL_SMALL_TARGET },
    exit: 1,
    output: [/house rule {2}layout\/target-44 {2}#small/],
    absent: [/suite\/not-ready/, /keyboard\//],
  },
  {
    name: "modal-remembered",
    files: { "site/about/index.html": MODAL_REMEMBERED },
    exit: 1,
    output: [/house rule {2}layout\/target-44 {2}#close/],
    absent: [/suite\/not-ready/, /keyboard\//],
  },
```

Write all three with the Edit tool: the entries hold regular expressions with backslashes. The 20 px button also fails axe's `target-size` (WCAG 2.5.8, 24 px) in both themes, on the page as it loads; that finding comes before the walk and proves nothing about the reload, so the variants name only `layout/target-44`.

Run in `packages/a11y`: `npx biome check --write fixtures/variants.mjs` then `npm run test:a11y -- modal-at-load modal-small-target modal-remembered`
Expected: `ok   modal-at-load`, `ok   modal-small-target` and `ok   modal-remembered`. To see them guard the reload once, change `if (ctx.changedPage) await reload();` in `checkRoute` to `if (false) await reload();` and run the first two again (expected: `FAIL modal-at-load`, its output tail holding `suite/not-ready: /about had 3 tab stops when its checks started and 1 when they ended`: the dialog's two buttons and the link, then the link alone; and `FAIL modal-small-target`, with no `layout/target-44` line). Then put the line back as Step 9 wrote it. To see the storage restore guard `modal-remembered` once, delete the line `await page.context().setStorageState(stored);` in `reload` and run `npm run test:a11y -- modal-remembered` (expected: `FAIL modal-remembered`, with no `layout/target-44` line: the reload found `consent-closed` and the dialog stayed closed). Then put the line back.

- [ ] **Step 12: Run every suite**

Run in `packages/a11y`: `npm run lint && npm run typecheck && npm test && npm run test:e2e && npm run test:a11y`
Expected: `npm test` is the previous count plus 3 (2 in `test/keyboard.test.ts`, 1 in `test/rules.test.ts`), all pass. `npm run test:e2e` is the previous count plus 14 (2 rule tests, 12 named ones). `npm run test:a11y` ends with the previous `variants ok` count plus 3 (`modal-at-load`, `modal-small-target`, `modal-remembered`).

Then in the Ward root: `npm run lint && npm test`, both green with the same counts as before.

Run the invisible-character check from Global Constraints (this task touched `src/rules.ts` and `src/inpage.ts`) and expect no output.

- [ ] **Step 13: Commit**

```bash
git add packages/a11y/src/rules.ts packages/a11y/src/inpage.ts packages/a11y/src/route.ts packages/a11y/src/checks/types.ts packages/a11y/src/checks/keyboard.ts packages/a11y/e2e/keyboard.spec.ts packages/a11y/test/keyboard.test.ts packages/a11y/test/rules.test.ts packages/a11y/fixtures/site/keyboard/trap packages/a11y/fixtures/variants.mjs
git commit -m "Report keyboard/trap only when Shift+Tab, Escape, Escape then Tab and the arrows all fail, jump past a component only Shift+Tab leaves, restart after a dialog at load, and load the route again with its starting storage after the walk changed the page"
```

---

### Task 5: The per-stop rules

Four rules read off each stop the walk records: `keyboard/positive-tabindex`, `keyboard/invisible-stop` and `keyboard/hidden-attribute` (house rules), and the `keyboard/order` warning. `readStop()` fills the three fields Task 3 left at `null`, `false`, `false`, and its box now means what the rule needs.

What "renders no box" means, from the probes (Probed while writing, p3 and p6): an `<area>` has no client rects, a 0 x 0 bounding box and a computed `display: none`, so its box is its shape on the image that uses its map. A link around a floated image reads 0 x 0 while its image shows 40 x 40, and a `display: contents` element has no box of its own, so an element with no size whose overflow shows takes the box of what it holds. A 0 x 0 button that clips its overflow shows nothing, although its text range measures 23 x 15, so the fallback never runs for an element that clips. A `<summary>` has an ordinary box. Tab skips a `display: contents` link in this Chromium, so it never becomes a stop; the fallback covers a browser that lets it.

`keyboard/order` follows call 4: a stop warns when its box lies wholly above the previous stop's box and does not start to its right, or overlaps it vertically and lies wholly to its left, mirrored when the document's computed `direction` is `rtl`. The walk reads the previous stop's box in the same call as the stop's own (`previousBox`, in the contract under The tasks), because focusing a stop scrolls the page and two viewport boxes from two reads would not compare. Skipped: stop 0, a stop or a previous stop that is fixed or sticky, a stop with no box, and the stop after `jumped`, `restarted` or `escaped`, since a key other than the next Tab put focus there.

A stop the walk meets twice (before and after a restart) is one finding per rule: `walkFindings` already keys its findings by rule and target.

**Files:**
- Create, under `packages/a11y/fixtures/site/keyboard/`: `positive-tabindex/fail.html`, `positive-tabindex/pass.html`, `invisible-stop/fail.html`, `invisible-stop/pass.html`, `hidden-attribute/fail.html`, `hidden-attribute/pass.html`, `order/fail.html`, `order/pass.html`, `order/rtl.html`
- Modify: `packages/a11y/src/rules.ts` (four rules), `packages/a11y/src/inpage.ts` (the box, `tabindex`, `hiddenAttribute`, `fixed`), `packages/a11y/src/checks/keyboard.ts` (`Walk.rtl`, `outOfOrder`, `walkFindings`, `keyboardRules`)
- Test: `packages/a11y/test/keyboard.test.ts`, `packages/a11y/test/rules.test.ts`, `packages/a11y/e2e/keyboard.spec.ts`

**Interfaces:**
- Consumes: everything Task 4 produced.
- Produces, in `src/inpage.ts`: `readStop()` fills `tabindex` (the attribute as the browser parses it, `null` when absent or not starting with a number), `hiddenAttribute` (`closest('[hidden]:not([hidden="until-found" i])')`, since a focused element renders), `fixed` (the element, or an area's image, or an ancestor is `fixed` or `sticky`) and `box` as above. `previousBox` uses the same box.
- Produces, from `src/checks/keyboard.ts`: `Walk.rtl: boolean`, read by `walkPage` from the document element's computed `direction`; `outOfOrder(previous: Box, box: Box, rtl: boolean): boolean`; `walkFindings` adds the four rules; `keyboardRules` returns the six walk rules.
- New rule ids: `keyboard/positive-tabindex`, `keyboard/invisible-stop`, `keyboard/hidden-attribute` (house) and `keyboard/order` (warning). A finding's `target` is the stop's target; an order finding is on the later stop and its message names the earlier one.

- [ ] **Step 1: Add the rules and their unit test**

In `packages/a11y/src/rules.ts`, add the four rules to `RULES` after `"keyboard/trap"`:

```ts
  "keyboard/positive-tabindex": { label: "house", title: "No tab stop has a tabindex above 0" },
  "keyboard/invisible-stop": { label: "house", title: "Every tab stop renders a box" },
  "keyboard/hidden-attribute": {
    label: "house",
    title: "No tab stop sits under a hidden attribute that a display rule overrides",
  },
  "keyboard/order": { label: "warning", title: "Tab order follows the order on screen" },
```

Append to `packages/a11y/test/rules.test.ts`:

```ts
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
```

- [ ] **Step 2: Run the unit tests to see the meta-test fail**

Run in `packages/a11y`: `npm test`
Expected: FAIL in `test/meta.test.ts` with `keyboard/positive-tabindex has no fail.html`. The new rules test passes.

- [ ] **Step 3: Write the fixture pages**

Each failing page has one defect, and every page keeps its stops in the order they sit on screen, so `keyboard/order` stays quiet outside its own pages.

`packages/a11y/fixtures/site/keyboard/positive-tabindex/fail.html` (the button is first in the source too, so the jump ahead shows in no other rule):

```html
<!doctype html>
<html lang="nb" data-theme="dark">
  <head><meta charset="utf-8"><title>Positive tabindex, fail</title></head>
  <body>
    <main>
      <h1>Søk</h1>
      <p>
        <button id="search" type="button" tabindex="1">Søk</button>
        <a href="/">Forside</a>
      </p>
    </main>
  </body>
</html>
```

`packages/a11y/fixtures/site/keyboard/positive-tabindex/pass.html` (`tabindex="0"` on a custom control, and `tabindex="-1"` on a heading a script focuses):

```html
<!doctype html>
<html lang="nb" data-theme="dark">
  <head><meta charset="utf-8"><title>Positive tabindex, pass</title></head>
  <body>
    <main>
      <h1>Søk</h1>
      <p>
        <span id="custom" role="button" tabindex="0">Søk</span>
        <a href="/">Forside</a>
      </p>
      <h2 id="results" tabindex="-1">Resultater</h2>
    </main>
  </body>
</html>
```

`packages/a11y/fixtures/site/keyboard/invisible-stop/fail.html` (a button of no size that clips its text):

```html
<!doctype html>
<html lang="nb" data-theme="dark">
  <head><meta charset="utf-8"><title>Invisible stop, fail</title></head>
  <body>
    <main>
      <h1>Skjema</h1>
      <p>
        <a href="/">Forside</a>
        <button id="ghost" type="button" style="width: 0; height: 0; padding: 0; border: 0; overflow: hidden">Lukk</button>
        <a href="/kontakt">Kontakt</a>
      </p>
    </main>
  </body>
</html>
```

`packages/a11y/fixtures/site/keyboard/invisible-stop/pass.html` (a skip link that shows on focus, two image map areas, a summary, a link around a floated image, and a `display: contents` link):

```html
<!doctype html>
<html lang="nb" data-theme="dark">
  <head>
    <meta charset="utf-8">
    <title>Invisible stop, pass</title>
    <style>
      .skip { position: absolute; left: -10000px; }
      .skip:focus { position: static; }
    </style>
  </head>
  <body>
    <a class="skip" href="#main">Hopp til innhold</a>
    <main id="main">
      <h1>Kart</h1>
      <img src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='200' height='100'/%3E" width="200" height="100" usemap="#regions" alt="Regioner">
      <map name="regions">
        <area id="north" href="/nord" shape="rect" coords="0,0,100,100" alt="Nord">
        <area id="south" href="/sor" shape="circle" coords="150,50,40" alt="Sør">
      </map>
      <details><summary id="more">Mer om kartet</summary><p>Tekst.</p></details>
      <p><a id="logo" href="/"><img src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='40' height='40'/%3E" width="40" height="40" alt="Forside" style="float: left"></a></p>
      <div style="clear: both"><a id="contents" href="/om" style="display: contents"><span>Om oss</span></a></div>
    </main>
  </body>
</html>
```

`packages/a11y/fixtures/site/keyboard/hidden-attribute/fail.html` (a class rule overrides the button's `hidden`):

```html
<!doctype html>
<html lang="nb" data-theme="dark">
  <head>
    <meta charset="utf-8">
    <title>Hidden attribute, fail</title>
    <style>
      .chip { display: inline-block; }
    </style>
  </head>
  <body>
    <main>
      <h1>Filter</h1>
      <p>
        <a href="/">Forside</a>
        <button id="clear" class="chip" type="button" hidden>Tøm filter</button>
        <a href="/kontakt">Kontakt</a>
      </p>
    </main>
  </body>
</html>
```

`packages/a11y/fixtures/site/keyboard/hidden-attribute/pass.html` (the same button, hidden as its markup says):

```html
<!doctype html>
<html lang="nb" data-theme="dark">
  <head><meta charset="utf-8"><title>Hidden attribute, pass</title></head>
  <body>
    <main>
      <h1>Filter</h1>
      <p>
        <a href="/">Forside</a>
        <button id="clear" type="button" hidden>Tøm filter</button>
        <a href="/kontakt">Kontakt</a>
      </p>
    </main>
  </body>
</html>
```

`packages/a11y/fixtures/site/keyboard/order/fail.html` (a row reversed by CSS, so the second link in the source sits to the left of the first):

```html
<!doctype html>
<html lang="nb" data-theme="dark">
  <head><meta charset="utf-8"><title>Order, fail</title></head>
  <body>
    <main>
      <h1>Handlinger</h1>
      <p style="display: flex; flex-direction: row-reverse; justify-content: flex-end; gap: 16px">
        <a id="save" href="/lagre">Lagre</a>
        <a id="cancel" href="/avbryt">Avbryt</a>
      </p>
    </main>
  </body>
</html>
```

`packages/a11y/fixtures/site/keyboard/order/pass.html` (a footer with two columns: from the bottom of the first to the top of the next is up and to the right):

```html
<!doctype html>
<html lang="nb" data-theme="dark">
  <head><meta charset="utf-8"><title>Order, pass</title></head>
  <body>
    <main>
      <h1>Bunntekst</h1>
      <p><a href="/">Forside</a></p>
    </main>
    <footer style="display: flex; gap: 48px">
      <ul>
        <li><a href="/om">Om oss</a></li>
        <li><a href="/jobb">Jobb hos oss</a></li>
        <li><a href="/presse">Presse</a></li>
      </ul>
      <ul>
        <li><a href="/hjelp">Hjelp</a></li>
        <li><a href="/kontakt">Kontakt</a></li>
      </ul>
    </footer>
  </body>
</html>
```

`packages/a11y/fixtures/site/keyboard/order/rtl.html` (right to left: two links on one row, the second to the left of the first, and a footer whose next column is up and to the left):

```html
<!doctype html>
<html lang="ar" dir="rtl" data-theme="dark">
  <head><meta charset="utf-8"><title>Order, right to left</title></head>
  <body>
    <main>
      <h1>تذييل</h1>
      <p><a href="/">الرئيسية</a> <a href="/about">من نحن</a></p>
    </main>
    <footer style="display: flex; gap: 48px">
      <ul>
        <li><a href="/help">مساعدة</a></li>
        <li><a href="/contact">اتصل بنا</a></li>
      </ul>
      <ul>
        <li><a href="/jobs">وظائف</a></li>
      </ul>
    </footer>
  </body>
</html>
```

- [ ] **Step 4: Write the tests**

In `packages/a11y/test/keyboard.test.ts`, replace the import from `../src/checks/keyboard.ts` with:

```ts
import {
  keyboardRules,
  outOfOrder,
  type Stop,
  stepOf,
  type Walk,
  type WalkEvent,
  walkFindings,
} from "../src/checks/keyboard.ts";
```

replace `walkOf` with:

```ts
const walkOf = (stops: Stop[], events: WalkEvent[] = [], rtl = false): Walk => ({
  stops,
  events,
  presses: stops.length + 1,
  width: 1280,
  rtl,
});
```

replace the test "the keyboard group's rules are the same in every theme" with:

```ts
test("the keyboard group's rules are the same in every theme", () => {
  const walk = [
    "keyboard/focus-dropped",
    "keyboard/trap",
    "keyboard/positive-tabindex",
    "keyboard/invisible-stop",
    "keyboard/hidden-attribute",
    "keyboard/order",
  ];
  assert.deepEqual(keyboardRules(ctx(true)), walk);
  assert.deepEqual(keyboardRules(ctx(false)), walk);
});
```

and append:

```ts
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
  const zero = chained([stop(0, { box: right }), stop(1, { box: left })]).map((one) =>
    one.index === 0 ? { ...one, previousBox: left } : one,
  );
  assert.equal(walkFindings(walkOf(zero), "/").filter((found) => found.target === "#s0").length, 0);
});
```

In `packages/a11y/e2e/keyboard.spec.ts`, replace `RULES_HERE` with:

```ts
const RULES_HERE = [
  "keyboard/focus-dropped",
  "keyboard/trap",
  "keyboard/positive-tabindex",
  "keyboard/invisible-stop",
  "keyboard/hidden-attribute",
  "keyboard/order",
];
```

and append:

```ts
test("a stop the walk meets twice, before and after a restart, is one finding per rule", async ({
  page,
}) => {
  await open(page, "/keyboard/positive-tabindex/fail");
  // A modal sheet after the button that cycles Tab and hides itself on
  // Escape, so focus falls back to the page and the walk starts over from
  // the top. aria-modal makes it a modal: from a set that no modal held, a
  // drop to the page is keyboard/focus-dropped instead (stress test A6).
  await page.evaluate(() => {
    document
      .querySelector("main")
      ?.insertAdjacentHTML(
        "beforeend",
        '<div id="sheet" role="dialog" aria-modal="true" aria-label="Valg"><button id="one" type="button">En</button> <button id="two" type="button">To</button></div>',
      );
    const sheet = document.querySelector<HTMLElement>("#sheet");
    const buttons = [...document.querySelectorAll<HTMLElement>("#sheet button")];
    sheet?.addEventListener("keydown", (event) => {
      if (!(event instanceof KeyboardEvent) || !sheet) return;
      if (event.key === "Escape") sheet.hidden = true;
      if (event.key !== "Tab") return;
      event.preventDefault();
      buttons.find((button) => button !== document.activeElement)?.focus();
    });
  });
  const { stops, walk } = await walkOn(page);
  expect(walk.events.map((event) => event.kind)).toEqual(["restarted"]);
  expect(stops.filter((stop) => stop.endsWith("#search"))).toHaveLength(2);
  const findings = (await checkKeyboard(page, ctx())).filter(
    (found) => found.rule === "keyboard/positive-tabindex",
  );
  expect(findings.map((found) => found.target)).toEqual(["#search"]);
});

test("an image map area, a summary and a link around a floated image all render a box", async ({
  page,
}) => {
  await open(page, "/keyboard/invisible-stop/pass");
  const { walk } = await walkOn(page);
  const boxed = walk.stops.map((stop) => [stop.target, stop.box !== null]);
  expect(boxed).toEqual([
    ["body > a", true],
    ["#north", true],
    ["#south", true],
    ["#more", true],
    ["#logo", true],
  ]);
  // The circle's box is its bounding square on the image.
  const south = walk.stops.find((stop) => stop.target === "#south");
  expect([south?.box?.width, south?.box?.height]).toEqual([80, 80]);
});

test("a fixed or sticky stop is not compared for order", async ({ page }) => {
  await open(page, "/keyboard/order/pass");
  // A chat button pinned to the top left, last in the source.
  await page.evaluate(() => {
    document.body.insertAdjacentHTML(
      "beforeend",
      '<div style="position: fixed; top: 0; left: 0"><a id="chat" href="/chat">Chat</a></div>',
    );
  });
  const { walk } = await walkOn(page);
  expect(walk.stops.at(-1)?.target).toBe("#chat");
  expect(walk.stops.at(-1)?.fixed).toBe(true);
  expect(await checkKeyboard(page, ctx())).toEqual([]);
});

test("the order rule reads a right-to-left page from the right", async ({ page }) => {
  await open(page, "/keyboard/order/rtl");
  const { walk } = await walkOn(page);
  expect(walk.rtl).toBe(true);
  expect(await checkKeyboard(page, ctx())).toEqual([]);
});
```

The `display: contents` link in the invisible-stop pass page is in no stop list on purpose: Tab skips it in this Chromium (Probed while writing, p6). If a Chromium update starts to stop on it, the boxes test fails with a sixth entry; add `["#contents", true]` then, since the contents fallback gives it its span's box.

- [ ] **Step 5: Run the new tests to see them fail**

Run in `packages/a11y`: `npm test`
Expected: FAIL. `test/keyboard.test.ts` cannot load: `../src/checks/keyboard.ts` does not provide an export named `outOfOrder`.

Run in `packages/a11y`: `npm run test:e2e -- e2e/keyboard.spec.ts`
Expected: FAIL. Each of the four new failing pages gets `[]`, the boxes test finds `#north`, `#south` and `#logo` with no box, and the rtl test reads `walk.rtl` as `undefined`.

- [ ] **Step 6: Read the per-stop facts in the page**

In `packages/a11y/src/inpage.ts`, replace Task 3's box function:

```ts
  // The box an element shows, or null when it has no area.
  function boxOf(el: Element): Box | null {
    const rect = el.getBoundingClientRect();
    if (rect.width * rect.height === 0) return null;
    return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
  }
```

with (write it with the Edit tool: it holds regular expressions):

```ts
  // The image that uses an area's map. An area has no box of its own: its
  // computed display is none and it has no client rects.
  function imageOf(area: HTMLAreaElement): Element | null {
    const name = area.closest("map")?.name ?? "";
    if (name === "") return null;
    return document.querySelector(`img[usemap="#${CSS.escape(name)}" i]`);
  }

  // An area's shape on its image, from its coords in CSS pixels from the
  // image's top left corner, cut to the image. The default shape is the
  // whole image.
  function areaRect(area: HTMLAreaElement): DOMRect | null {
    const image = imageOf(area);
    if (!image) return null;
    const box = image.getBoundingClientRect();
    const n = area.coords
      .split(/[\s,]+/)
      .filter((part) => part !== "")
      .map(Number);
    const shape = area.shape.toLowerCase();
    let edges = [0, 0, box.width, box.height];
    if (shape.startsWith("circ") && n.length >= 3) {
      const [x = 0, y = 0, r = 0] = n;
      edges = [x - r, y - r, x + r, y + r];
    } else if (shape.startsWith("poly") && n.length >= 6) {
      const xs = n.filter((_, index) => index % 2 === 0);
      const ys = n.filter((_, index) => index % 2 === 1);
      edges = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    } else if (shape !== "default" && n.length >= 4) {
      const [a = 0, b = 0, c = 0, d = 0] = n;
      edges = [Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d)];
    }
    const [left = 0, top = 0, right = 0, bottom = 0] = edges;
    const x = Math.max(left, 0);
    const y = Math.max(top, 0);
    return new DOMRect(
      box.left + x,
      box.top + y,
      Math.min(right, box.width) - x,
      Math.min(bottom, box.height) - y,
    );
  }

  // The box a stop shows, or null when it renders none. An area shows its
  // shape on the image. An element with no size whose overflow shows (a
  // link around a floated image, or display: contents, which has no box of
  // its own) shows what it holds. An element with no size that clips its
  // overflow shows nothing.
  function boxOf(el: Element): Box | null {
    let rect = el instanceof HTMLAreaElement ? areaRect(el) : el.getBoundingClientRect();
    if (rect === null) return null;
    const style = getComputedStyle(el);
    const shows = style.overflowX === "visible" && style.overflowY === "visible";
    if (rect.width * rect.height === 0 && shows && !(el instanceof HTMLAreaElement)) {
      const range = document.createRange();
      range.selectNodeContents(el);
      rect = range.getBoundingClientRect();
    }
    if (rect.width * rect.height === 0) return null;
    return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
  }

  // The element whose ancestors place it: an area is placed by its image.
  const placed = (el: Element): Element =>
    el instanceof HTMLAreaElement ? (imageOf(el) ?? el) : el;

  // Fixed or sticky, on the element or an ancestor.
  function pinned(el: Element): boolean {
    for (let up: Element | null = placed(el); up; up = up.parentElement) {
      const { position } = getComputedStyle(up);
      if (position === "fixed" || position === "sticky") return true;
    }
    return false;
  }

  // A focused element renders, so the hidden attribute on it or an ancestor
  // means an author display rule overrides it. hidden="until-found" renders
  // its box on purpose and is left out.
  const underHidden = (el: Element): boolean =>
    el.closest('[hidden]:not([hidden="until-found" i])') !== null;

  // The tabindex attribute as the browser parses it: leading spaces, a sign
  // and digits, anything after them ignored. Null when it is absent or does
  // not start with a number.
  function tabindexOf(el: Element): number | null {
    const raw = el.getAttribute("tabindex");
    if (raw === null || !/^\s*[-+]?\d/.test(raw)) return null;
    return el instanceof HTMLElement || el instanceof SVGElement ? el.tabIndex : null;
  }
```

In `readStop`, in the object it returns for an element, replace:

```ts
      tabindex: null,
      textField: takesText(el),
      hiddenAttribute: false,
      fixed: false,
```

with:

```ts
      tabindex: tabindexOf(el),
      textField: takesText(el),
      hiddenAttribute: underHidden(el),
      fixed: pinned(el),
```

The object it returns for `<body>` keeps `null`, `false`, `false`.

- [ ] **Step 7: Add the per-stop rules and the order warning**

In `packages/a11y/src/checks/keyboard.ts`, replace the import from `../inpage.ts` with:

```ts
import { type Box, type Focused, restoreAfter, type StopRead } from "../inpage.ts";
```

In the `Walk` interface, add after `width: number;`:

```ts
  // The document's computed direction is right to left.
  rtl: boolean;
```

In `walkPage`, replace:

```ts
  const { x, y } = await page.evaluate(() => ({ x: scrollX, y: scrollY }));
  const walk: Walk = {
    stops: [],
    events: [],
    presses: 0,
    width: page.viewportSize()?.width ?? VIEWPORT.width,
  };
```

with:

```ts
  const { x, y, rtl } = await page.evaluate(() => ({
    x: scrollX,
    y: scrollY,
    rtl: getComputedStyle(document.documentElement).direction === "rtl",
  }));
  const walk: Walk = {
    stops: [],
    events: [],
    presses: 0,
    width: page.viewportSize()?.width ?? VIEWPORT.width,
    rtl,
  };
```

Replace the whole `walkFindings` function, from its comment `// The findings the walk itself shows` to its closing brace, with:

```ts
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
  const out = new Map<string, Finding>();
  const add = (rule: RuleId, target: string, message: string): void => {
    const key = `${rule} ${target}`;
    if (!out.has(key)) out.set(key, finding(rule, where, target, message));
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
      add(
        "keyboard/trap",
        first?.target ?? "body",
        cycle
          ? `Focus cycles through ${plural(event.at.length, "stop")} from this ${first?.role ?? "element"} on, and ${event.tried.join(", ")} all leave it there, so a keyboard user cannot get out. Let Escape close the component or let Tab move on past it.`
          : `Focus gets stuck on this ${first?.role ?? "element"}: it cancels the Tab key, and ${event.tried.join(", ")} all leave focus on it, so a keyboard user cannot get out. Let Tab move on, or let Escape or Shift+Tab leave it.`,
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
    if (
      stop.index > 0 &&
      !moved.has(stop.index) &&
      previous !== undefined &&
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
  return [...out.values()];
}
```

Replace `const WALK_RULES = ["keyboard/focus-dropped", "keyboard/trap"];` with:

```ts
const WALK_RULES = [
  "keyboard/focus-dropped",
  "keyboard/trap",
  "keyboard/positive-tabindex",
  "keyboard/invisible-stop",
  "keyboard/hidden-attribute",
  "keyboard/order",
];
```

- [ ] **Step 8: Run the keyboard tests to see them pass**

Run in `packages/a11y`: `npx biome check --write src/rules.ts src/inpage.ts src/checks/keyboard.ts e2e/keyboard.spec.ts test/keyboard.test.ts test/rules.test.ts` then `npm test` and `npm run test:e2e -- e2e/keyboard.spec.ts`
Expected: both pass. The e2e run is 41 tests. The focus-dropped and trap pages from Tasks 3 and 4 stay at exactly their own rule.

If a failing page reports a second rule, fix the page, not the check.

- [ ] **Step 9: Run every suite**

Run in `packages/a11y`: `npm run lint && npm run typecheck && npm test && npm run test:e2e && npm run test:a11y`
Expected: `npm test` is the previous count plus 9 (8 in `test/keyboard.test.ts`, 1 in `test/rules.test.ts`), all pass. `npm run test:e2e` is the previous count plus 12 (8 rule tests, 4 named ones). `npm run test:a11y` ends with the same `variants ok` count as before.

Then in the Ward root: `npm run lint && npm test`, both green with the same counts as before.

Run the invisible-character check from Global Constraints (this task touched `src/rules.ts` and `src/inpage.ts`) and expect no output.

- [ ] **Step 10: Commit**

```bash
git add packages/a11y/src/rules.ts packages/a11y/src/inpage.ts packages/a11y/src/checks/keyboard.ts packages/a11y/e2e/keyboard.spec.ts packages/a11y/test/keyboard.test.ts packages/a11y/test/rules.test.ts packages/a11y/fixtures/site/keyboard/positive-tabindex packages/a11y/fixtures/site/keyboard/invisible-stop packages/a11y/fixtures/site/keyboard/hidden-attribute packages/a11y/fixtures/site/keyboard/order
git commit -m "Add the per-stop keyboard rules: tabindex above 0, stops with no box, overridden hidden attributes, and the order warning read right to left on rtl pages"
```

---

### Task 6: The skip-link probe

`keyboard/skip-link`, a house rule: WCAG 2.4.1 is met by landmarks, and every page that gets this far has a `main`, so a broken skip link fails my rule and not the criterion (spec, Keyboard). The probe runs once per route, after the walk at 1280 px, in the primary theme only (calls 5 and 9), and `keyboardRules(ctx)` lists the rule only when `ctx.primary`, so a baseline entry for it is never stale in another theme.

What counts as a skip link: the first stop Tab reached from the top of the page (the first after the walk last started over, or else the first with index 1 or more; stop 0 is the focus at load), when it is an `<a>` whose `href` attribute is `#` and an id. `href="#"` is no target, and `#/about` or `#!/about` is a hash route, so neither is probed. When no element has that id (or that `name`, which HTML's fragment rules also accept), that is the finding: the spec row fails a link to a missing target. Otherwise the probe focuses the link with `el.focus()` (found by its serial id, stress test A2), presses Enter, lets one macrotask run, presses Tab, lets one more run, and reads where focus landed. It fails only when that element comes before the target in document order (`compareDocumentPosition`). On the target, inside it, after it, or on the page itself, it passes: a `main` with nothing focusable in it sends the next Tab to the first stop after it, which is correct (spec, Keyboard).

Probed (Probed while writing, p5): Enter on `#main` leaves `<body>` focused and the next Tab lands inside main; a click handler that cancels the link leaves the hash and focus alone, so the next Tab goes to the nav link before main. `history.replaceState` fires no `hashchange` and no `popstate` (p4b), so the probe puts the URL back with it, the scroll back with `scrollTo`, blurs the element it left focused and settles, all in `restoreAfter`. Enter itself fires `popstate` and `hashchange` once with `#main`. A hash router that only draws hashes starting with `#/` sees no route (Review Focus 3); one that reads every hash as a route still sees `#main` once, a known limit written into the code.

Enter may change more than the hash (stress test A4, adapted). A `#nav` link that opens a menu with `#nav:target` keeps it open after the restore: `history.replaceState` puts the URL back but does not reset `:target`, which follows only a fragment navigation (probed 14.12.2026). So the probe counts the tab stops before it and after its restore, and when they differ it sets `ctx.changedPage` and writes one line to the log: the route test then loads the route again before the next group (Task 4), and the route passes instead of failing as `suite/not-ready`. The probe sets `changedPage` only then, so a skip link that changes nothing keeps the late-load check as it was (the decision flagged against call 7 still holds for it).

A link can also leave the document: with `<base href="/">` (Angular's default), `#main` points at `/#main`, and Enter loads another page (probed: the evaluate right after Enter threw "Execution context was destroyed" in 5 of 5 runs while `page.url()` still showed the old URL; after the load the path was `/`). Before Enter the probe sets a mark on `window`. Right after Enter, and again in the restore, it checks that the mark is there and the path is the same. When it is not, the probe presses no Tab, writes no URL back (the old URL over the new page would hide where the route went), and reports `keyboard/skip-link` with "leaves the page"; the URL check after the group then names the navigation.

**Files:**
- Create, under `packages/a11y/fixtures/site/keyboard/skip-link/`: `fail.html`, `cancel.html`, `pass.html`, `router.html`, `target-menu.html`, `base.html`
- Modify: `packages/a11y/src/rules.ts` (the rule), `packages/a11y/src/checks/keyboard.ts` (`macrotask`, `stillOn`, `skipLinkFindings`, `keyboardRules`, `checkKeyboard`), `packages/a11y/fixtures/variants.mjs` (`skip-link-target-menu`)
- Test: `packages/a11y/test/keyboard.test.ts`, `packages/a11y/test/rules.test.ts`, `packages/a11y/e2e/keyboard.spec.ts`

**Interfaces:**
- Consumes: everything Task 5 produced; `restoreAfter`, `readPage`, `pageState`, `contextDestroyed`, `globalThis.__wardA11y.selector` and `globalThis.__wardA11y.byId` from `src/inpage.ts`; `settle` from `src/checks/layout.ts`; `CheckContext.changedPage` and the reload from Task 4.
- Produces, from `src/checks/keyboard.ts`: `skipLinkFindings(page: Page, walk: Walk, ctx: CheckContext): Promise<Finding[]>` (it takes `ctx`, not `where`, since it sets `ctx.changedPage`), which leaves the URL, the scroll position and focus as it found them on the document it started on, sets `ctx.changedPage` when the page's tab stops differ after its restore, and reports a link that leaves the document; `keyboardRules(ctx)` returns the six walk rules, and `keyboard/skip-link` after them when `ctx.primary`; `checkKeyboard` runs `skipLinkFindings` after the walk when `ctx.primary`.
- New rule id `keyboard/skip-link` (house). A finding's `target` is the link's.

- [ ] **Step 1: Add the rule and its unit test**

In `packages/a11y/src/rules.ts`, add the rule to `RULES` after `"keyboard/order"`:

```ts
  "keyboard/skip-link": { label: "house", title: "The skip link lands on its target" },
```

Append to `packages/a11y/test/rules.test.ts`:

```ts
test("keyboard/skip-link is a house rule that can be listed", () => {
  assert.equal(RULES["keyboard/skip-link"].label, "house");
  assert.equal(canBaseline("keyboard/skip-link"), true);
});
```

- [ ] **Step 2: Run the unit tests to see the meta-test fail**

Run in `packages/a11y`: `npm test`
Expected: FAIL in `test/meta.test.ts` with `keyboard/skip-link has no fail.html`. The new rules test passes.

- [ ] **Step 3: Write the fixture pages**

Every page hides its skip link off screen until it has focus, the usual pattern.

`packages/a11y/fixtures/site/keyboard/skip-link/fail.html` (the link points to `#main`, and main's id is `content`):

```html
<!doctype html>
<html lang="nb" data-theme="dark">
  <head>
    <meta charset="utf-8">
    <title>Skip link, fail</title>
    <style>
      .skip { position: absolute; left: -10000px; }
      .skip:focus { position: static; }
    </style>
  </head>
  <body>
    <a id="skip" class="skip" href="#main">Hopp til innhold</a>
    <nav><a href="/">Forside</a> <a href="/om">Om oss</a></nav>
    <main id="content">
      <h1>Innhold</h1>
      <p><a href="/kontakt">Kontakt</a></p>
    </main>
  </body>
</html>
```

`packages/a11y/fixtures/site/keyboard/skip-link/cancel.html` (the second failing case: a click handler cancels the link, so Enter moves nothing):

```html
<!doctype html>
<html lang="nb" data-theme="dark">
  <head>
    <meta charset="utf-8">
    <title>Skip link, canceled</title>
    <style>
      .skip { position: absolute; left: -10000px; }
      .skip:focus { position: static; }
    </style>
  </head>
  <body>
    <a id="skip" class="skip" href="#main">Hopp til innhold</a>
    <nav><a href="/">Forside</a> <a href="/om">Om oss</a></nav>
    <main id="main">
      <h1>Innhold</h1>
      <p><a href="/kontakt">Kontakt</a></p>
    </main>
    <script>
      // A click handler, as an analytics script or a router may add, that
      // cancels the link, so Enter moves nothing.
      document.querySelector("#skip").addEventListener("click", (event) => event.preventDefault());
    </script>
  </body>
</html>
```

`packages/a11y/fixtures/site/keyboard/skip-link/pass.html` (a working skip link, and a main tall enough that Enter and Tab scroll the page):

```html
<!doctype html>
<html lang="nb" data-theme="dark">
  <head>
    <meta charset="utf-8">
    <title>Skip link, pass</title>
    <style>
      .skip { position: absolute; left: -10000px; }
      .skip:focus { position: static; }
    </style>
  </head>
  <body>
    <a id="skip" class="skip" href="#main">Hopp til innhold</a>
    <nav><a href="/">Forside</a> <a href="/om">Om oss</a></nav>
    <main id="main">
      <h1>Innhold</h1>
      <p style="height: 1200px">Lang tekst.</p>
      <p><a href="/kontakt">Kontakt</a></p>
    </main>
  </body>
</html>
```

`packages/a11y/fixtures/site/keyboard/skip-link/router.html` (Review Focus 3: a hash router and a skip link to `#main`):

```html
<!doctype html>
<html lang="nb" data-theme="dark">
  <head>
    <meta charset="utf-8">
    <title>Skip link, hash router</title>
    <style>
      .skip { position: absolute; left: -10000px; }
      .skip:focus { position: static; }
    </style>
  </head>
  <body>
    <a id="skip" class="skip" href="#main">Hopp til innhold</a>
    <nav><a href="#/">Forside</a> <a href="#/om">Om oss</a></nav>
    <main id="main">
      <h1>Forside</h1>
      <p><a href="#/kontakt">Kontakt</a></p>
    </main>
    <script>
      // A tiny hash router: a hash that starts with #/ is a route, and the
      // router counts every time it draws one.
      globalThis.routed = 0;
      addEventListener("hashchange", () => {
        if (!location.hash.startsWith("#/")) return;
        globalThis.routed++;
        document.querySelector("main").innerHTML = "<h1>Om oss</h1>";
      });
    </script>
  </body>
</html>
```

`packages/a11y/fixtures/site/keyboard/skip-link/target-menu.html` (stress test A4: the first stop links to `#nav`, a menu that `:target` opens, so Enter adds two tab stops that the restore does not take away):

```html
<!doctype html>
<html lang="nb" data-theme="dark">
  <head>
    <meta charset="utf-8">
    <title>Skip link, a :target menu</title>
    <style>
      .skip { position: absolute; left: -10000px; }
      .skip:focus { position: static; }
      #nav { display: none; }
      #nav:target { display: block; }
    </style>
  </head>
  <body>
    <a id="skip" class="skip" href="#nav">Meny</a>
    <nav id="nav" aria-label="Meny"><a href="/">Forside</a> <a href="/om">Om oss</a></nav>
    <main>
      <h1>Innhold</h1>
      <p><a href="/kontakt">Kontakt</a></p>
    </main>
  </body>
</html>
```

`packages/a11y/fixtures/site/keyboard/skip-link/base.html` (stress test A4: a `<base href="/">`, so `#main` points at `/#main` and Enter leaves the page):

```html
<!doctype html>
<html lang="nb" data-theme="dark">
  <head>
    <meta charset="utf-8">
    <base href="/">
    <title>Skip link, a base element</title>
    <style>
      .skip { position: absolute; left: -10000px; }
      .skip:focus { position: static; }
    </style>
  </head>
  <body>
    <a id="skip" class="skip" href="#main">Hopp til innhold</a>
    <nav><a href="/">Forside</a> <a href="/om">Om oss</a></nav>
    <main id="main">
      <h1>Innhold</h1>
      <p><a href="/kontakt">Kontakt</a></p>
    </main>
  </body>
</html>
```

- [ ] **Step 4: Write the tests**

In `packages/a11y/test/keyboard.test.ts`, replace the test "the keyboard group's rules are the same in every theme" with:

```ts
test("the keyboard group runs the walk rules in every theme and the skip link in the primary one", () => {
  const walk = [
    "keyboard/focus-dropped",
    "keyboard/trap",
    "keyboard/positive-tabindex",
    "keyboard/invisible-stop",
    "keyboard/hidden-attribute",
    "keyboard/order",
  ];
  assert.deepEqual(keyboardRules(ctx(false)), walk);
  assert.deepEqual(keyboardRules(ctx(true)), [...walk, "keyboard/skip-link"]);
});
```

In `packages/a11y/e2e/keyboard.spec.ts`, add `"keyboard/skip-link",` as the last entry of `RULES_HERE`, and append:

```ts
test("a skip link whose Enter is canceled sends the next Tab to a stop before its target", async ({
  page,
}) => {
  const findings = await findingsOn(page, "/keyboard/skip-link/cancel");
  expect(findings.map((found) => [found.rule, found.target])).toEqual([
    ["keyboard/skip-link", "#skip"],
  ]);
  expect(findings[0]?.message).toContain(
    "the next Tab lands on body > nav > a:nth-of-type(1), which comes before #main",
  );
});

test("the skip-link probe puts back the URL, the scroll and focus, and a hash router draws no route", async ({
  page,
}) => {
  await open(page, "/keyboard/skip-link/router");
  expect(await checkKeyboard(page, ctx())).toEqual([]);
  expect(new URL(page.url()).hash).toBe("");
  expect(
    await page.evaluate(() => [
      Reflect.get(globalThis, "routed"),
      scrollY,
      document.activeElement === document.body,
    ]),
  ).toEqual([0, 0, true]);
  await assertOnRoute(page, "/keyboard/skip-link/router", "keyboard");
});

test("the skip-link probe puts the scroll back after Enter scrolled to the target", async ({
  page,
}) => {
  await open(page, "/keyboard/skip-link/pass");
  expect(await checkKeyboard(page, ctx())).toEqual([]);
  expect(await page.evaluate(() => [location.hash, scrollY])).toEqual(["", 0]);
});

test("the skip-link probe runs in the primary theme only", async ({ page }) => {
  await open(page, "/keyboard/skip-link/fail");
  expect(await checkKeyboard(page, { ...ctx(), primary: false })).toEqual([]);
});

// Stress test A4: replaceState puts the URL back but not :target, so the
// menu stays open. Compared with the count at the start, the route would fail
// as suite/not-ready; the group asks for a reload instead.
test("a skip link that opens a :target menu passes and marks the page changed", async ({
  page,
}) => {
  await page.goto("/keyboard/skip-link/target-menu");
  const stops = await waitUntilReady(page);
  await installPageHelpers(page);
  const context = ctx();
  expect(await checkKeyboard(page, context)).toEqual([]);
  expect(context.changedPage).toBe(true);
  expect(new URL(page.url()).hash).toBe("");
  expect((await readPage(page, pageState)).stops).toBe(stops + 2);
});

test("a skip link that leaves the page is a finding, and the URL check names where it went", async ({
  page,
}) => {
  const findings = await findingsOn(page, "/keyboard/skip-link/base");
  expect(findings.map((found) => [found.rule, found.target])).toEqual([
    ["keyboard/skip-link", "#skip"],
  ]);
  expect(findings[0]?.message).toMatch(/^This skip link leaves the page/);
  await expect(assertOnRoute(page, "/keyboard/skip-link/base", "keyboard")).rejects.toThrow(
    "ward-a11y: /keyboard/skip-link/base ended on / while the keyboard check ran.",
  );
});
```

- [ ] **Step 5: Run the new tests to see them fail**

Run in `packages/a11y`: `npm test`
Expected: FAIL in `test/keyboard.test.ts`: in the primary theme `keyboardRules` returns the six walk rules without `keyboard/skip-link`.

Run in `packages/a11y`: `npm run test:e2e -- e2e/keyboard.spec.ts`
Expected: FAIL. "keyboard/skip-link: the failing page fails with exactly this rule" gets `[]`, and so do the canceled-link and base-element tests; the `:target` menu test reads `changedPage` as `undefined`. The router, scroll and primary-only tests pass already, since nothing presses Enter yet.

- [ ] **Step 6: Write the probe**

In `packages/a11y/src/checks/keyboard.ts`, replace the import from `../inpage.ts` with:

```ts
import {
  type Box,
  contextDestroyed,
  type Focused,
  pageState,
  readPage,
  restoreAfter,
  type StopRead,
} from "../inpage.ts";
```

Right below `pressAndRead`, add:

```ts
// Lets one macrotask run in the page, so a handler that moves focus in a
// setTimeout(0) has run.
async function macrotask(page: Page): Promise<void> {
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 0)));
}
```

Right below `walkFindings`, add (write it with the Edit tool: it holds a regular expression):

```ts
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
      ({ mark, start }) =>
        new Promise<boolean>((resolve) => {
          setTimeout(
            () => resolve(Reflect.get(globalThis, mark) === true && location.pathname === start),
            0,
          );
        }),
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
// on Enter: a known limit.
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
    let id = href.slice(1);
    try {
      id = decodeURIComponent(id);
    } catch {
      // A stray % stays as it is.
    }
    const exists =
      document.getElementById(id) !== null || document.getElementsByName(id).length > 0;
    return { id, exists };
  }, first.id);
  if (link === null) return [];
  const id = oneLine(link.id);
  if (!link.exists) {
    return [
      finding(
        "keyboard/skip-link",
        where,
        first.target,
        `This skip link points to #${id}, and no element on the page has that id, so it goes nowhere. Give the main content id="${id}", or point the link at the id it has.`,
      ),
    ];
  }
  const stopsBefore = (await readPage(page, pageState)).stops;
  const before = await page.evaluate((mark) => {
    Reflect.set(globalThis, mark, true);
    return { url: location.href, path: location.pathname, x: scrollX, y: scrollY, mark };
  }, SKIP_MARK);
  const landed = await restoreAfter(
    async () => {
      await page.evaluate(
        (stopId) => (globalThis.__wardA11y.byId(stopId) as HTMLElement | null)?.focus(),
        first.id,
      );
      await page.keyboard.press("Enter");
      // A link that loaded another document: no Tab, nothing to read.
      if (!(await stillOn(page, before.path))) {
        return { left: true, before: false, target: "body" };
      }
      await page.keyboard.press("Tab");
      await macrotask(page);
      const at = await page.evaluate((name) => {
        const goal = document.getElementById(name) ?? document.getElementsByName(name)[0];
        const now = document.activeElement;
        // Focus on the page itself, on the target or around it, is not before it.
        if (!goal || !now || now === document.body || now.contains(goal)) {
          return { before: false, target: "body" };
        }
        const preceding =
          (goal.compareDocumentPosition(now) & Node.DOCUMENT_POSITION_PRECEDING) !== 0;
        return { before: preceding, target: globalThis.__wardA11y.selector(now) };
      }, link.id);
      return { left: false, ...at };
    },
    async () => {
      // On another document, writing the old URL back would hide where the
      // route went; the URL check after the group names it.
      if (!(await stillOn(page, before.path))) return;
      await page.evaluate(({ url, x, y, mark }) => {
        history.replaceState(history.state, "", url);
        Reflect.deleteProperty(globalThis, mark);
        (document.activeElement as HTMLElement | null)?.blur();
        scrollTo(x, y);
      }, before);
      await settle(page);
    },
  );
  const stopsAfter = (await readPage(page, pageState)).stops;
  if (stopsAfter !== stopsBefore) {
    ctx.changedPage = true;
    console.log(
      oneLine(
        `ward-a11y: on ${where}, Enter on the skip link ${first.target} changed the page's tab stops from ${stopsBefore} to ${stopsAfter}, so the route is loaded again before the next check.`,
      ),
    );
  }
  if (landed.left) {
    return [
      finding(
        "keyboard/skip-link",
        where,
        first.target,
        `This skip link leaves the page: Enter on it loaded another document instead of moving to #${id} on this one, so it skips nothing. A <base href> element turns "#${id}" into a link to another path; write the link as this page's path with the hash.`,
      ),
    ];
  }
  if (!landed.before) return [];
  return [
    finding(
      "keyboard/skip-link",
      where,
      first.target,
      `After Enter on this skip link, the next Tab lands on ${landed.target}, which comes before #${id}, so the link skips nothing. Check that no handler cancels the link and that its target is on the page when the link is used.`,
    ),
  ];
}
```

Replace `keyboardRules`:

```ts
// The rule ids the keyboard group runs in this theme.
export function keyboardRules(_ctx: CheckContext): readonly string[] {
  return WALK_RULES;
}
```

with:

```ts
// The rule ids the keyboard group runs in this theme. The skip-link probe
// runs in the primary theme only.
export function keyboardRules(ctx: CheckContext): readonly string[] {
  return ctx.primary ? [...WALK_RULES, "keyboard/skip-link"] : WALK_RULES;
}
```

Replace `checkKeyboard` and its comment with:

```ts
// The keyboard group: the walk at 1280 px, and in the primary theme the
// skip-link probe after it, on the page as the walk left it (its first stop
// is the first after a restart). It runs in every theme.
export async function checkKeyboard(page: Page, ctx: CheckContext): Promise<Finding[]> {
  const { walk, findings } = await walkPage(page, ctx.where);
  // Any key but Tab may have closed a dialog or moved a widget.
  if (walk.events.some((event) => event.kind !== "dropped")) ctx.changedPage = true;
  logJumps(walk, ctx.where);
  const skip = ctx.primary ? await skipLinkFindings(page, walk, ctx) : [];
  return [...findings, ...walkFindings(walk, ctx.where), ...skip];
}
```

- [ ] **Step 7: Run the keyboard tests to see them pass**

Run in `packages/a11y`: `npx biome check --write src/rules.ts src/checks/keyboard.ts e2e/keyboard.spec.ts test/keyboard.test.ts test/rules.test.ts` then `npm test` and `npm run test:e2e -- e2e/keyboard.spec.ts`
Expected: both pass. The e2e run is 49 tests. The `:target` menu test prints one line to the log: `ward-a11y: on /fixture, Enter on the skip link #skip changed the page's tab stops from 2 to 4, so the route is loaded again before the next check.`

If a failing page reports a second rule, fix the page, not the check.

- [ ] **Step 8: Add the consumer variant that must pass with a skip link that opens a menu**

The e2e test pins that the probe asks for a reload; this variant pins that the route passes on the real path (stress test A4).

In `packages/a11y/fixtures/variants.mjs`, add this page above `const day = (offset) =>`:

```js
// A skip link to a menu that #nav:target opens. Enter opens it, and putting
// the URL back with replaceState does not close it, so the page has two more
// tab stops after the probe: the route must pass, never fail as
// suite/not-ready.
const SKIP_TARGET_MENU = page({
  head: `${THEME}<style>.skip { position: absolute; left: -10000px; } .skip:focus { position: static; } #nav { display: none; } #nav:target { display: block; } a { display: inline-block; min-width: 44px; min-height: 44px; line-height: 44px; }</style>`,
  body: `<a class="skip" href="#nav">Meny</a>
    <nav id="nav" aria-label="Meny"><a href="/">Forside</a> <a href="/about">Om</a></nav>
    <main><h1>Om</h1><p><a href="/">Forside</a></p></main>`,
});
```

and add this entry as the last element of `VARIANTS`:

```js
  {
    name: "skip-link-target-menu",
    files: { "site/about/index.html": SKIP_TARGET_MENU },
    exit: 0,
    output: [/\b10 passed\b/],
    absent: [/suite\/not-ready/, /keyboard\//],
  },
```

Write both with the Edit tool: the entry holds regular expressions with backslashes.

Run in `packages/a11y`: `npx biome check --write fixtures/variants.mjs` then `npm run test:a11y -- skip-link-target-menu`
Expected: `ok   skip-link-target-menu`. To see it guard the count once, change `if (stopsAfter !== stopsBefore) {` in `skipLinkFindings` to `if (false) {`, run it again (expected: `FAIL skip-link-target-menu`, the output tail holding `suite/not-ready: /about had 2 tab stops when its checks started and 4 when they ended`), and put the line back.

- [ ] **Step 9: Run every suite**

Run in `packages/a11y`: `npm run lint && npm run typecheck && npm test && npm run test:e2e && npm run test:a11y`
Expected: `npm test` is the previous count plus 1 (`test/rules.test.ts`; the `keyboardRules` test was replaced, not added), all pass. `npm run test:e2e` is the previous count plus 8 (2 rule tests, 6 named ones). `npm run test:a11y` ends with the previous `variants ok` count plus 1 (`skip-link-target-menu`): the consumer's other first stops link to routes, not to `#id`, so no probe runs there.

Then in the Ward root: `npm run lint && npm test`, both green with the same counts as before.

Run the invisible-character check from Global Constraints (this task touched `src/rules.ts`) and expect no output.

- [ ] **Step 10: Commit**

```bash
git add packages/a11y/src/rules.ts packages/a11y/src/checks/keyboard.ts packages/a11y/e2e/keyboard.spec.ts packages/a11y/test/keyboard.test.ts packages/a11y/test/rules.test.ts packages/a11y/fixtures/site/keyboard/skip-link packages/a11y/fixtures/variants.mjs
git commit -m "Add the skip-link probe: Enter and one Tab must land on the target or after it, with the URL, the scroll and focus put back, no hash route drawn, a reload when the link changed the page, and a finding when it leaves the page"
```

---

### Task 7: The focus compare

The pixel compare at every stop of the walk at 1280 px, in every theme. With the stop focused, the compare captures a clip around it, blurs it, captures again, and gives it focus back with `preventScroll` and its selection as it was. pixelmatch counts the differing pixels at its default threshold in a clip with an 8 px margin, and with a 32 px margin when that count is 0. Under `CHANGED_MIN` (30) the stop is flagged: a text field (an input that takes text, a `textarea`, a `contenteditable` element) is `focus/caret-only`; anything else gets one more pair of whole-viewport captures, compared byte for byte, and is `focus/faint` when any pixel differs and `focus/not-visible` (WCAG 2.4.7) when none does. Captures are clips or the viewport, never `fullPage`; animations are stopped and the caret is hidden for each one.

This task installs the two new packages and reads them before anything runs them. `pngjs` ships no types, so a declaration file covers the one call the compare makes.

The walk can meet a stop twice (before and after a restart), and the hook then runs twice: the group keeps one finding per rule and element from the hooks, as `walkFindings` already does for its own.

Four things from the stress test (14.12.2026), each probed in Chromium (Probed while writing):

- **The element that holds focus, not its host (B1).** A component without `delegatesFocus` shows its host as `document.activeElement` while a button inside its open shadow root has focus. `host.blur()` blurs that button, but `host.focus()` gives focus to nothing, so every capture after the first pair compared `<body>` with `<body>` and a component whose ring sits 20 px out read as `focus/not-visible`. The compare blurs and refocuses `deepFocus()`, the focused element followed down through open shadow roots. The walk still counts the component as one stop on its host.
- **A selection nothing can collapse (B3).** Tab selects a filled `email` or `number` field's text, and there `selectionStart` is `null` and `setSelectionRange` throws. The highlight then counted as the focus style (1500 and 660 pixels in my probe). Such a field's content box, inside its border and padding, is left out of the count through pixelmatch 8's `ignoreMask`. An outline, a border, a shadow and the padding all lie outside it.
- **No blur for the page (B8).** While a pair runs, a capture listener on `window` stops `blur`, `focusout`, `focus` and `focusin`, so a check that draws "Fyll inn e-post" under a field on blur does not count as that field's focus style.
- **The margin that gave the count (B9).** A count taken at 32 px is reported "within 32 px", not "within 8 px".

**Files:**
- Create: `packages/a11y/src/checks/focus.ts`, `packages/a11y/src/pngjs.d.ts`, `packages/a11y/test/focus.test.ts`, `packages/a11y/e2e/focus.spec.ts`
- Create, under `packages/a11y/fixtures/site/focus/`: `not-visible/fail.html`, `not-visible/pass.html`, `not-visible/edge.html`, `not-visible/shadow.html`, `faint/fail.html`, `faint/far.html`, `faint/dot.html`, `faint/pass.html`, `caret-only/fail.html`, `caret-only/pass.html`
- Modify: `packages/a11y/package.json` and `packages/a11y/package-lock.json` (the two packages), `packages/a11y/src/rules.ts` (three rules), `packages/a11y/src/inpage.ts` (`deepFocus`), `packages/a11y/src/checks/keyboard.ts` (the hook in the walk, `keyboardRules`, one finding per element)
- Test: `packages/a11y/test/keyboard.test.ts`, `packages/a11y/test/rules.test.ts`

**Interfaces:**
- Consumes: `walkPage`, `StopHook`, `Stop` (with `role`, `textField`, `box`), `skipLinkFindings(page, walk, ctx)` and `checkKeyboard` from `src/checks/keyboard.ts` as Task 6 left them; `Box`, `restoreAfter` and `pageHelpers()` from `src/inpage.ts`; `VIEWPORT` and `Size` from `src/checks/layout.ts`; `finding` and `plural` from `src/rules.ts`.
- Produces, in `src/inpage.ts`: `PageHelpers.deepFocus(): Element | null`, `document.activeElement` followed down through every open shadow root's `activeElement` (a closed root stops at its host).
- Produces, from `src/checks/focus.ts`: `CHANGED_MIN = 30`, `MARGIN = 8`, `WIDE_MARGIN = 32`; `interface Hole { outer: Box; inner?: Box }`, a part of the page a count leaves out (every pixel inside `outer` and, with `inner`, outside it: a ring); `clipAround(box: Box, margin: number, viewport: Size): Box | null`; `maskOf(clip: Box, holes: readonly Hole[]): Uint8Array`, pixelmatch 8's `ignoreMask` for those holes; `changedPixels(page: Page, box: Box, margin: number, holes?: readonly Hole[]): Promise<number>`, which adds the content box of a filled field whose selection cannot be collapsed; `viewportChanged(page: Page): Promise<boolean>`; `compareHook(where: string): StopHook`. Both reads act on `deepFocus()` and leave it focused, with its selection and the scroll as they were, and the page sees no focus event of theirs.
- Produces, from `src/checks/keyboard.ts`: `checkKeyboard` runs the walk at 1280 px with `[compareHook(ctx.where)]` and keeps one hook finding per rule and element; `keyboardRules(ctx)` adds `focus/not-visible`, `focus/faint`, `focus/caret-only` in every theme.
- New rule ids: `focus/not-visible` (WCAG 2.4.7), `focus/faint` and `focus/caret-only` (house). `prepareCaptures` from the skeleton is not made (the contract under The tasks).

- [ ] **Step 1: Add the rules and their unit test**

In `packages/a11y/src/rules.ts`, add the three rules to `RULES` after `"keyboard/skip-link"`:

```ts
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
```

Append to `packages/a11y/test/rules.test.ts`:

```ts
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
```

- [ ] **Step 2: Install the two packages and read them before anything runs them**

Run in `packages/a11y`: `npm install --save-exact pixelmatch@8.0.0 pngjs@7.0.0`
Expected: `package.json` gains `"pixelmatch": "8.0.0"` and `"pngjs": "7.0.0"` under `dependencies`, and the lockfile has `pngjs` 7.0.0 once (pixelmatch asks for `^7.0.0`).

Read the installed copies, in `packages/a11y`:

```bash
grep -rnE "require\(['\"](node:)?(https?|net|tls|dgram|dns|http2|child_process|worker_threads)['\"]\)|from ['\"](node:)?(https?|net|tls|dgram|dns|http2|child_process)['\"]|\bfetch\(|XMLHttpRequest|WebSocket|process\.env" node_modules/pixelmatch node_modules/pngjs | grep -v "browser.js"
grep -nE "\"(pre|post)?install\"|\"prepare\"" node_modules/pixelmatch/package.json node_modules/pngjs/package.json
grep -rhoE "require\(['\"][^'\"]+['\"]\)" node_modules/pngjs/lib | sort -u | grep -v "require(\"\./"
grep -nE "^import" node_modules/pixelmatch/index.js node_modules/pixelmatch/bin/pixelmatch
```

Expected: the first two print nothing. The third prints the five Node modules `pngjs` uses: `require("assert")`, `require("buffer")`, `require("stream")`, `require("util")`, `require("zlib")`. The fourth prints only the three imports of `bin/pixelmatch` (`pngjs`, `fs`, `../index.js`); `index.js` imports nothing. If any of them prints anything else, stop here, uninstall both, and report it.

- [ ] **Step 3: Run the unit tests to see the meta-test fail**

Run in `packages/a11y`: `npm test`
Expected: FAIL in `test/meta.test.ts` with `focus/not-visible has no fail.html`. The new rules test passes.

- [ ] **Step 4: Write the fixture pages**

Each failing page fails with its rule in both passes the primary theme runs (Task 8 adds forced colors): `not-visible/fail.html` gives the button a ring in forced colors only, so it fails with one rule.

`packages/a11y/fixtures/site/focus/not-visible/fail.html` (a button whose focus style is taken away):

```html
<!doctype html>
<html lang="nb" data-theme="dark">
  <head>
    <meta charset="utf-8">
    <title>Not visible, fail</title>
    <style>
      #save:focus { outline: none; }
      /* Forced colors get a ring, so the page fails with one rule. */
      @media (forced-colors: active) {
        #save:focus-visible { outline: 2px solid; outline-offset: 2px; }
      }
    </style>
  </head>
  <body>
    <main>
      <h1>Lagre</h1>
      <p><button id="save" type="button">Lagre</button></p>
    </main>
  </body>
</html>
```

`packages/a11y/fixtures/site/focus/not-visible/pass.html` (a ring, and an underline that shows on focus: 98 pixels on ubuntu-latest):

```html
<!doctype html>
<html lang="nb" data-theme="dark">
  <head>
    <meta charset="utf-8">
    <title>Not visible, pass</title>
    <style>
      #save:focus-visible { outline: 2px solid #0b57d0; outline-offset: 2px; }
      #guide { text-decoration: none; }
      #guide:focus-visible { outline: none; text-decoration: underline; }
    </style>
  </head>
  <body>
    <main>
      <h1>Lagre</h1>
      <p><button id="save" type="button">Lagre</button></p>
      <p><a id="guide" href="/guide">Les veiledningen</a></p>
    </main>
  </body>
</html>
```

`packages/a11y/fixtures/site/focus/not-visible/edge.html` (Review Focus 5: a link in the top left corner, a row of links that scrolls sideways, and a button half outside a page that cannot scroll there):

```html
<!doctype html>
<html lang="nb" data-theme="dark">
  <head>
    <meta charset="utf-8">
    <title>Not visible, at the edge</title>
    <style>
      html { overflow-x: clip; }
      body { margin: 0; }
      a:focus-visible, button:focus-visible { outline: 2px solid #0b57d0; outline-offset: 2px; }
      #corner { position: absolute; top: 0; left: 0; }
      #row { overflow-x: auto; white-space: nowrap; margin-top: 60px; padding: 8px; }
      #row a { display: inline-block; width: 160px; }
      #half { position: absolute; top: 200px; right: -40px; width: 100px; }
    </style>
  </head>
  <body>
    <a id="corner" href="/">Forside</a>
    <main>
      <h1>Kanten</h1>
      <div id="row"></div>
      <button id="half" type="button">Halvveis</button>
    </main>
    <script>
      // A row of links wider than the page, which scrolls sideways, and a
      // button half outside the page, which cannot scroll there.
      const row = document.querySelector("#row");
      for (let n = 1; n <= 12; n++) row.insertAdjacentHTML("beforeend", `<a href="/${n}">Lenke ${n}</a>`);
    </script>
  </body>
</html>
```

`packages/a11y/fixtures/site/focus/not-visible/shadow.html` (stress test B1: a component with an open shadow root and no `delegatesFocus`, whose button has a ring 20 px out, past the 8 px margin):

```html
<!doctype html>
<html lang="nb" data-theme="dark">
  <head>
    <meta charset="utf-8">
    <title>Not visible, a shadow root</title>
    <style>
      body { background: #121212; color: #f0f0f0; }
      x-ring { display: inline-block; }
    </style>
  </head>
  <body>
    <main>
      <h1>Lagre</h1>
      <p style="padding: 40px"><x-ring id="ring"></x-ring></p>
    </main>
    <script>
      // The page sees the host as document.activeElement while the button
      // inside it has focus. host.focus() gives focus to nothing here.
      customElements.define(
        "x-ring",
        class extends HTMLElement {
          constructor() {
            super();
            const root = this.attachShadow({ mode: "open" });
            const style = document.createElement("style");
            style.textContent =
              "button:focus { outline: none; } button:focus-visible { outline: 2px solid #8ab4f8; outline-offset: 20px; }";
            const button = document.createElement("button");
            button.id = "inner";
            button.type = "button";
            button.textContent = "Lagre";
            root.append(style, button);
          }
        },
      );
    </script>
  </body>
</html>
```

`packages/a11y/fixtures/site/focus/faint/fail.html` (a 1 px ring a shade off the background: 0 at the default threshold, not 0 in the exact pair):

```html
<!doctype html>
<html lang="nb" data-theme="dark">
  <head>
    <meta charset="utf-8">
    <title>Faint, fail</title>
    <style>
      body { background: #121212; color: #f0f0f0; }
      /* A 1 px ring in a gray a shade off the background. */
      #save:focus-visible { outline: 1px solid #2a2a2a; outline-offset: 2px; }
    </style>
  </head>
  <body>
    <main>
      <h1>Lagre</h1>
      <p><button id="save" type="button">Lagre</button></p>
    </main>
  </body>
</html>
```

`packages/a11y/fixtures/site/focus/faint/far.html` (a clear ring 40 px out, past the wide margin):

```html
<!doctype html>
<html lang="nb" data-theme="dark">
  <head>
    <meta charset="utf-8">
    <title>Faint, far away</title>
    <style>
      /* A clear ring, 40 px away from the button. */
      #save:focus-visible { outline: 2px solid #0b57d0; outline-offset: 40px; }
    </style>
  </head>
  <body>
    <main>
      <h1>Lagre</h1>
      <p style="padding: 60px"><button id="save" type="button">Lagre</button></p>
    </main>
  </body>
</html>
```

`packages/a11y/fixtures/site/focus/faint/dot.html` (stress test B9: no ring, only a 4 px dot 16 px to the right, so the 8 px capture reads 0 and the 32 px capture a few pixels: 16 in my probe):

```html
<!doctype html>
<html lang="nb" data-theme="dark">
  <head>
    <meta charset="utf-8">
    <title>Faint, a dot</title>
    <style>
      body { background: #121212; color: #f0f0f0; }
      #save { position: relative; }
      #save:focus-visible { outline: none; }
      /* A 4 px dot 16 px to the right of the button: past the 8 px margin. */
      #save:focus-visible::after {
        content: "";
        position: absolute;
        left: calc(100% + 16px);
        top: 0;
        width: 4px;
        height: 4px;
        background: #8ab4f8;
      }
    </style>
  </head>
  <body>
    <main>
      <h1>Lagre</h1>
      <p><button id="save" type="button">Lagre</button></p>
    </main>
  </body>
</html>
```

`packages/a11y/fixtures/site/focus/faint/pass.html` (a 2 px ring, and one 20 px out that the wide margin sees):

```html
<!doctype html>
<html lang="nb" data-theme="dark">
  <head>
    <meta charset="utf-8">
    <title>Faint, pass</title>
    <style>
      body { background: #121212; color: #f0f0f0; }
      #save:focus-visible { outline: 2px solid #8ab4f8; outline-offset: 2px; }
      /* A ring 20 px out: the wide margin sees it. */
      #far:focus-visible { outline: 2px solid #8ab4f8; outline-offset: 20px; }
    </style>
  </head>
  <body>
    <main>
      <h1>Lagre</h1>
      <p><button id="save" type="button">Lagre</button></p>
      <p style="padding: 40px"><button id="far" type="button">Avbryt</button></p>
    </main>
  </body>
</html>
```

`packages/a11y/fixtures/site/focus/caret-only/fail.html` (four fields whose outline is taken away. Tab selects the text of the three filled ones, which the compare must not count: the text field's selection can be collapsed, the email and number fields' cannot (stress test B3). The last field draws an error line under itself on blur, which the compare must not count either (stress test B8); it comes last so the line moves no field after it):

```html
<!doctype html>
<html lang="nb" data-theme="dark">
  <head>
    <meta charset="utf-8">
    <title>Caret only, fail</title>
    <style>
      input:focus { outline: none; }
      .error { display: block; color: #f28b82; }
    </style>
  </head>
  <body>
    <main>
      <h1>Reise</h1>
      <p><label for="q">Sted</label> <input id="q" type="text" value="kart"></p>
      <p><label for="mail">E-post</label> <input id="mail" type="email" value="ola@example.no"></p>
      <p><label for="count">Antall</label> <input id="count" type="number" value="4242"></p>
      <p><label for="name">Navn</label> <input id="name" type="text" required></p>
    </main>
    <script>
      // Validate on blur, as a form library does once a field is touched.
      const field = document.querySelector("#name");
      field.addEventListener("blur", () => {
        if (field.value === "" && !field.nextElementSibling) {
          field.insertAdjacentHTML("afterend", '<span class="error">Fyll inn navn</span>');
        }
      });
    </script>
  </body>
</html>
```

`packages/a11y/fixtures/site/focus/caret-only/pass.html` (an input, a textarea and a contenteditable element with an outline):

```html
<!doctype html>
<html lang="nb" data-theme="dark">
  <head>
    <meta charset="utf-8">
    <title>Caret only, pass</title>
    <style>
      input:focus-visible, textarea:focus-visible, [contenteditable]:focus-visible {
        outline: 2px solid #0b57d0;
        outline-offset: 2px;
      }
    </style>
  </head>
  <body>
    <main>
      <h1>Skjema</h1>
      <p><label for="q">Søk</label> <input id="q" type="search" value="kart"></p>
      <p><label for="note">Notat</label> <textarea id="note">Tekst</textarea></p>
      <div id="draft" contenteditable="true" role="textbox" aria-label="Utkast">Utkast</div>
    </main>
  </body>
</html>
```

- [ ] **Step 5: Write the tests**

`packages/a11y/test/focus.test.ts`:

```ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { CHANGED_MIN, clipAround, MARGIN, maskOf, WIDE_MARGIN } from "../src/checks/focus.ts";

const VIEW = { width: 1280, height: 720 };

test("the compare's numbers are the ones measured on Linux", () => {
  assert.deepEqual([CHANGED_MIN, MARGIN, WIDE_MARGIN], [30, 8, 32]);
});

test("a clip is the box and its margin in whole pixels", () => {
  assert.deepEqual(clipAround({ x: 100.4, y: 50.6, width: 80, height: 20.2 }, 8, VIEW), {
    x: 92,
    y: 42,
    width: 97,
    height: 37,
  });
});

test("a clip at the edge of the viewport is cut to it", () => {
  // The top left corner, and a box that runs past the right and bottom edges.
  assert.deepEqual(clipAround({ x: 0, y: 0, width: 60, height: 20 }, 8, VIEW), {
    x: 0,
    y: 0,
    width: 68,
    height: 28,
  });
  assert.deepEqual(clipAround({ x: 1240, y: 700, width: 100, height: 40 }, 32, VIEW), {
    x: 1208,
    y: 668,
    width: 72,
    height: 52,
  });
});

test("a box wholly outside the viewport has no clip", () => {
  assert.equal(clipAround({ x: -10000, y: 10, width: 120, height: 20 }, 32, VIEW), null);
  assert.equal(clipAround({ x: 10, y: 900, width: 120, height: 20 }, 8, VIEW), null);
});

test("a mask is 1 inside a hole and 0 elsewhere, cut to the clip", () => {
  // A field's content box that runs past the clip's right edge.
  const clip = { x: 10, y: 10, width: 6, height: 4 };
  const mask = maskOf(clip, [{ outer: { x: 12, y: 11, width: 10, height: 2 } }]);
  const rows = [...Array(4).keys()].map((row) => [...mask.subarray(row * 6, row * 6 + 6)].join(""));
  assert.deepEqual(rows, ["000000", "001111", "001111", "000000"]);
  assert.equal(maskOf(clip, []).every((byte) => byte === 0), true);
});
```

In `packages/a11y/test/keyboard.test.ts`, replace the test "the keyboard group runs the walk rules in every theme and the skip link in the primary one" with:

```ts
test("the keyboard group runs the walk and the compare in every theme and the skip link in the primary one", () => {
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
  ];
  assert.deepEqual(keyboardRules(ctx(false)), every);
  assert.deepEqual(keyboardRules(ctx(true)), [...every, "keyboard/skip-link"]);
});
```

`packages/a11y/e2e/focus.spec.ts` (write it with the Write tool: it holds regular expressions):

```ts
import { expect, type Page, test } from "@playwright/test";
import { compareHook } from "../src/checks/focus.ts";
import { checkKeyboard, walkPage } from "../src/checks/keyboard.ts";
import type { CheckContext } from "../src/checks/types.ts";
import { installPageHelpers } from "../src/inpage.ts";
import type { Finding } from "../src/rules.ts";

const ctx = (): CheckContext => ({ where: "/fixture", lang: "nb", theme: "dark", primary: true });

async function open(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await installPageHelpers(page);
}

async function rulesOn(page: Page, path: string): Promise<string[]> {
  await open(page, path);
  return [...new Set((await checkKeyboard(page, ctx())).map((found) => found.rule))];
}

// The compare alone, on every stop of the page, as "rule target".
async function compared(page: Page): Promise<string[]> {
  const { findings } = await walkPage(page, "/fixture", [compareHook("/fixture")]);
  return findings.map((found: Finding) => `${found.rule} ${found.target}`);
}

const RULES_HERE = ["focus/not-visible", "focus/faint", "focus/caret-only"];

for (const rule of RULES_HERE) {
  test(`${rule}: the failing page fails with exactly this rule`, async ({ page }) => {
    expect(await rulesOn(page, `/${rule}/fail`)).toEqual([rule]);
  });

  test(`${rule}: the passing page is clean`, async ({ page }) => {
    expect(await rulesOn(page, `/${rule}/pass`)).toEqual([]);
  });
}

test("a button with no focus style is WCAG 2.4.7, named by its role", async ({ page }) => {
  await open(page, "/focus/not-visible/fail");
  const findings = await checkKeyboard(page, ctx());
  expect(findings.map((found) => [found.rule, found.label, found.criterion, found.target])).toEqual(
    [["focus/not-visible", "wcag", "2.4.7", "#save"]],
  );
  expect(findings[0]?.message).toMatch(
    /^This button changes nothing on the page when it takes focus/,
  );
});

test("a ring too faint for the threshold is focus/faint, because the exact compare sees it", async ({
  page,
}) => {
  await open(page, "/focus/faint/fail");
  const findings = await checkKeyboard(page, ctx());
  expect(findings.map((found) => [found.rule, found.label, found.target])).toEqual([
    ["focus/faint", "house", "#save"],
  ]);
  expect(findings[0]?.message).toContain("no change within 32 px of it stands out");
});

test("a ring 40 px away is focus/faint, and one 20 px away passes on the wide margin", async ({
  page,
}) => {
  await open(page, "/focus/faint/far");
  expect(await compared(page)).toEqual(["focus/faint #save"]);
  await open(page, "/focus/faint/pass");
  expect(await compared(page)).toEqual([]);
});

test("a textarea and a contenteditable with no focus style are caret-only, never not-visible", async ({
  page,
}) => {
  await open(page, "/focus/caret-only/fail");
  await page.evaluate(() => {
    document
      .querySelector("main")
      ?.insertAdjacentHTML(
        "beforeend",
        '<p><textarea id="note" aria-label="Notat" style="outline: none">Tekst</textarea></p><div id="draft" contenteditable="true" role="textbox" aria-label="Utkast" style="outline: none">Utkast</div>',
      );
  });
  expect(await compared(page)).toEqual([
    "focus/caret-only #q",
    "focus/caret-only #mail",
    "focus/caret-only #count",
    "focus/caret-only #name",
    "focus/caret-only #note",
    "focus/caret-only #draft",
  ]);
});

test("the compare puts back focus, the selection of a filled field and the scroll", async ({
  page,
}) => {
  await open(page, "/focus/caret-only/fail");
  const seen: unknown[] = [];
  await walkPage(page, "/fixture", [
    async (one, stop) => {
      const before = await one.evaluate(() => {
        const field = document.activeElement as HTMLInputElement;
        return [field.id, field.selectionStart, field.selectionEnd, scrollY];
      });
      const found = await compareHook("/fixture")(one, stop);
      const after = await one.evaluate(() => {
        const field = document.activeElement as HTMLInputElement;
        return [field.id, field.selectionStart, field.selectionEnd, scrollY];
      });
      seen.push(before, after);
      return found;
    },
  ]);
  // Tab selected the text field's text; the compare collapsed it and put it
  // back. The email and number fields have no selection to read.
  expect(seen).toEqual([
    ["q", 0, 4, 0],
    ["q", 0, 4, 0],
    ["mail", null, null, 0],
    ["mail", null, null, 0],
    ["count", null, null, 0],
    ["count", null, null, 0],
    ["name", 0, 0, 0],
    ["name", 0, 0, 0],
  ]);
});

test("an element at the edge of the viewport or partly outside it is compared in a clip cut to the viewport", async ({
  page,
}) => {
  await open(page, "/focus/not-visible/edge");
  const { walk, findings } = await walkPage(page, "/fixture", [compareHook("/fixture")]);
  expect(findings).toEqual([]);
  const half = walk.stops.find((stop) => stop.target === "#half");
  // The button runs past the right edge, and the page cannot scroll there.
  expect((half?.box?.x ?? 0) + (half?.box?.width ?? 0)).toBeGreaterThan(1280);
  expect(walk.stops.map((stop) => stop.target)).toContain("#corner");
});

test("a stop the walk meets twice is compared twice and reported once", async ({ page }) => {
  await open(page, "/focus/not-visible/fail");
  // A modal sheet after the button that cycles Tab and hides itself on
  // Escape, so the walk starts over from the top and meets the button again.
  // aria-modal makes it a modal: Escape to <body> restarts the walk only from
  // a set inside one (stress test A6).
  await page.evaluate(() => {
    document
      .querySelector("main")
      ?.insertAdjacentHTML(
        "beforeend",
        '<div id="sheet" role="dialog" aria-modal="true" aria-label="Valg"><button id="one" type="button">En</button> <button id="two" type="button">To</button></div>',
      );
    const sheet = document.querySelector<HTMLElement>("#sheet");
    const buttons = [...document.querySelectorAll<HTMLElement>("#sheet button")];
    sheet?.addEventListener("keydown", (event) => {
      if (!(event instanceof KeyboardEvent) || !sheet) return;
      if (event.key === "Escape") sheet.hidden = true;
      if (event.key !== "Tab") return;
      event.preventDefault();
      buttons.find((button) => button !== document.activeElement)?.focus();
    });
  });
  const findings = await checkKeyboard(page, ctx());
  expect(
    findings.filter((found) => found.rule === "focus/not-visible").map((f) => f.target),
  ).toEqual(["#save"]);
});

// Stress test B1: host.blur() blurs the inner button and host.focus() gives
// focus to nothing, so every capture after the first pair saw <body>.
test("inside an open shadow root the compare blurs and refocuses the focused element, not its host", async ({
  page,
}) => {
  await open(page, "/focus/not-visible/shadow");
  // The ring sits 20 px out: 0 pixels at 8 px and 620 at 32 px in my probe.
  expect(await compared(page)).toEqual([]);
  const after: unknown[] = [];
  await walkPage(page, "/fixture", [
    async (one, stop) => {
      const found = await compareHook("/fixture")(one, stop);
      after.push(
        await one.evaluate(() => [
          document.activeElement?.id ?? null,
          document.activeElement?.shadowRoot?.activeElement?.id ?? null,
        ]),
      );
      return found;
    },
  ]);
  expect(after).toEqual([["ring", "inner"]]);
});

// Stress test B3: an email or number field's selection cannot be collapsed,
// and its highlight changed 1500 and 660 pixels in my probe.
test("a filled email or number field is caret-only: its content box is left out of the count", async ({
  page,
}) => {
  await open(page, "/focus/caret-only/fail");
  expect(await compared(page)).toEqual([
    "focus/caret-only #q",
    "focus/caret-only #mail",
    "focus/caret-only #count",
    "focus/caret-only #name",
  ]);
});

// Stress test B8: the compare's blur would run the page's blur handler, and
// the error line it draws would count as the field's focus style.
test("the compare keeps blur and focus from the page: a field that draws an error line on blur adds nothing", async ({
  page,
}) => {
  await open(page, "/focus/caret-only/fail");
  const lines: number[] = [];
  await walkPage(page, "/fixture", [
    async (one, stop) => {
      const found = await compareHook("/fixture")(one, stop);
      if (stop.target === "#name") {
        lines.push(await one.evaluate(() => document.querySelectorAll(".error").length));
      }
      return found;
    },
  ]);
  // The next Tab blurs the field for real, so the line shows only after it.
  expect(lines).toEqual([0]);
});

// Stress test B9: the count came from the 32 px capture.
test("a count taken at the wide margin names that margin", async ({ page }) => {
  await open(page, "/focus/faint/dot");
  const { findings } = await walkPage(page, "/fixture", [compareHook("/fixture")]);
  expect(findings.map((found) => [found.rule, found.target])).toEqual([["focus/faint", "#save"]]);
  expect(findings[0]?.message).toMatch(
    /^When this button takes focus, only \d+ pixels? within 32 px of it changes?,/,
  );
});
```

- [ ] **Step 6: Run the new tests to see them fail**

Run in `packages/a11y`: `npm test`
Expected: FAIL. `test/focus.test.ts` cannot load `../src/checks/focus.ts`, and the `keyboardRules` test gets the walk rules without the three compare rules. The meta-test passes now (`faint/dot.html` and `not-visible/shadow.html` are extra pages; it asks only for `fail.html` and `pass.html`).

Run in `packages/a11y`: `npm run test:e2e -- e2e/focus.spec.ts`
Expected: FAIL. The spec errors with a module-not-found error for `../src/checks/focus.ts`.

- [ ] **Step 7: Declare the one pngjs call**

`packages/a11y/src/pngjs.d.ts`:

```ts
// pngjs ships no types. This is the one call the focus compare makes: a PNG
// from page.screenshot() read into its RGBA pixels.
declare module "pngjs" {
  export const PNG: {
    sync: {
      read(buffer: Buffer): { width: number; height: number; data: Buffer };
    };
  };
}
```

- [ ] **Step 8: Write the compare**

In `packages/a11y/src/inpage.ts`, add to `PageHelpers` after `byId(id: number): Element | null;`:

```ts
  deepFocus(): Element | null;
```

inside `pageHelpers()`, right below the closing brace of `function byId`, add:

```ts

  // The element that holds focus, followed down through every open shadow
  // root. A component without delegatesFocus shows its host as
  // document.activeElement while a button inside it has focus, and
  // host.blur() then host.focus() leaves <body> focused (probed 14.12.2026,
  // stress test B1). A closed root stops at its host.
  function deepFocus(): Element | null {
    let el = document.activeElement;
    while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
    return el;
  }
```

and add `deepFocus,` to the returned object after `byId,`.

`packages/a11y/src/checks/focus.ts` (write it with the Write tool):

```ts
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
```

`hold`, `blurHeld` and `release` run in the page, so each uses nothing from outside its own braces but the helpers on `globalThis.__wardA11y`; the key they share comes in as an argument. The box of the stop stays the host's inside a shadow root: it holds the focused element, so the clip does too.

- [ ] **Step 9: Run the compare at every stop**

In `packages/a11y/src/checks/keyboard.ts`, add the import after the import from `../rules.ts`:

```ts
import { compareHook } from "./focus.ts";
```

Replace `keyboardRules` and its comment:

```ts
// The rule ids the keyboard group runs in this theme. The skip-link probe
// runs in the primary theme only.
export function keyboardRules(ctx: CheckContext): readonly string[] {
  return ctx.primary ? [...WALK_RULES, "keyboard/skip-link"] : WALK_RULES;
}
```

with:

```ts
// The rules of the pixel compare at each stop of the walk at 1280 px.
const COMPARE_RULES = ["focus/not-visible", "focus/faint", "focus/caret-only"];

// The rule ids the keyboard group runs in this theme. The skip-link probe
// runs in the primary theme only.
export function keyboardRules(ctx: CheckContext): readonly string[] {
  const every = [...WALK_RULES, ...COMPARE_RULES];
  return ctx.primary ? [...every, "keyboard/skip-link"] : every;
}

// One finding per rule and element: a stop the walk met twice, before and
// after a restart, ran its hooks twice. The first finding is kept.
function oncePerElement(findings: Finding[]): Finding[] {
  const out = new Map<string, Finding>();
  for (const found of findings) {
    const key = `${found.rule} ${found.target}`;
    if (!out.has(key)) out.set(key, found);
  }
  return [...out.values()];
}
```

Replace `checkKeyboard` and its comment:

```ts
// The keyboard group: the walk at 1280 px, and in the primary theme the
// skip-link probe after it, on the page as the walk left it (its first stop
// is the first after a restart). It runs in every theme.
export async function checkKeyboard(page: Page, ctx: CheckContext): Promise<Finding[]> {
  const { walk, findings } = await walkPage(page, ctx.where);
  // Any key but Tab may have closed a dialog or moved a widget.
  if (walk.events.some((event) => event.kind !== "dropped")) ctx.changedPage = true;
  logJumps(walk, ctx.where);
  const skip = ctx.primary ? await skipLinkFindings(page, walk, ctx) : [];
  return [...findings, ...walkFindings(walk, ctx.where), ...skip];
}
```

with:

```ts
// The keyboard group: the walk at 1280 px with the pixel compare at each
// stop, and in the primary theme the skip-link probe after it, on the page as
// the walk left it (its first stop is the first after a restart). It runs in
// every theme.
export async function checkKeyboard(page: Page, ctx: CheckContext): Promise<Finding[]> {
  const { walk, findings } = await walkPage(page, ctx.where, [compareHook(ctx.where)]);
  // Any key but Tab may have closed a dialog or moved a widget.
  if (walk.events.some((event) => event.kind !== "dropped")) ctx.changedPage = true;
  logJumps(walk, ctx.where);
  const skip = ctx.primary ? await skipLinkFindings(page, walk, ctx) : [];
  return [...oncePerElement(findings), ...walkFindings(walk, ctx.where), ...skip];
}
```

- [ ] **Step 10: Run the focus tests to see them pass**

Run in `packages/a11y`: `npx biome check --write src/rules.ts src/inpage.ts src/pngjs.d.ts src/checks/focus.ts src/checks/keyboard.ts e2e/focus.spec.ts test/focus.test.ts test/keyboard.test.ts test/rules.test.ts` then `npm test` and `npm run test:e2e -- e2e/focus.spec.ts e2e/keyboard.spec.ts`
Expected: both pass. The focus spec is 17 tests. Every keyboard fixture page from Tasks 3 to 6 stays at exactly its own rule: Chromium's own ring changed 198 to 5099 pixels on their links, buttons and editors in my probe.

If a failing page reports a second rule, fix the page, not the check.

To see the four stress-test fixes guard their tests once, undo each in turn and run `npm run test:e2e -- e2e/focus.spec.ts` again, putting each back before the next:

- In `hold`, replace `globalThis.__wardA11y.deepFocus()` with `document.activeElement` (B1). Expected: the shadow-root test fails with `focus/not-visible #ring`, and `after` reads `["", null]` (focus on `<body>`).
- In `changedPixels`, replace `content === null ? holes : [...holes, { outer: content }]` with `holes` (B3). Expected: the email and number test lacks `#mail` and `#count`, and so does the textarea test.
- In `hold`, comment out the `for` line that adds the `quiet` listener (B8). Expected: the error-line test reads `[1]`, and `#name` drops out of the email and number test.
- In `compareHook`, replace `nearby(count, margin)` in the `focus/faint` message with `nearby(count, MARGIN)` (B9). Expected: the dot test fails on "within 8 px".

- [ ] **Step 11: Run every suite**

Run in `packages/a11y`: `npm run lint && npm run typecheck && npm test && npm run test:e2e && npm run test:a11y`
Expected: `npm test` is the previous count plus 6 (5 in `test/focus.test.ts`, 1 in `test/rules.test.ts`; the `keyboardRules` test was replaced), all pass. `npm run test:e2e` is the previous count plus 17 (6 rule tests, 11 named ones). `npm run test:a11y` ends with the same `variants ok` count as before: the consumer's links keep Chromium's ring, and its install now fetches the two packages.

Then in the Ward root: `npm run lint && npm test`, both green with the same counts as before.

Run the invisible-character check from Global Constraints (this task touched `src/rules.ts` and `src/inpage.ts`) and expect no output.

- [ ] **Step 12: Commit**

```bash
git add packages/a11y/package.json packages/a11y/package-lock.json packages/a11y/src/rules.ts packages/a11y/src/inpage.ts packages/a11y/src/pngjs.d.ts packages/a11y/src/checks/focus.ts packages/a11y/src/checks/keyboard.ts packages/a11y/e2e/focus.spec.ts packages/a11y/test/focus.test.ts packages/a11y/test/keyboard.test.ts packages/a11y/test/rules.test.ts packages/a11y/fixtures/site/focus
git commit -m "Add the focus compare at every stop: focus/not-visible from an exact viewport pair, focus/faint and focus/caret-only, on the element focused inside a shadow root, with the page's blur handlers held off, with pixelmatch 8.0.0 and pngjs 7.0.0 read before use"
```

---

### Task 8: Forced colors

`focus/forced-colors`, a house rule, in the primary theme only: a second walk at 1280 px with forced colors emulated, and the compare again at each stop. A ring made of `box-shadow` vanishes there (766 pixels on ubuntu-latest became 0), and so does a focus style made of a background change.

Three rules keep the pass honest, from the spike: every capture is a clip or the viewport, never `fullPage`; `emulateMedia` goes again before every capture; and a sentinel element with an author color (`rgb(1, 2, 3)`) is read before a capture is trusted. A tall `fullPage` screenshot drops forced colors while `matchMedia` still reports them, and the sentinel then reads its author color again.

The element's own border band is left out of the count (spec decision 7): a control repaints its border when a focus style changes its background, and that repaint is no indicator. The mask is exactly the band, since one pixel wider takes a link's underline with it. One exception, found writing this task: an element that draws an outline keeps its band, because Chromium paints its own ring on a button right over the border (207 pixels, all on the 2 px band). Without the exception every default button fails.

Forced colors override `caret-color`, so a text field changes 15 to 19 pixels there, all caret: under `CHANGED_MIN` a text field is `focus/caret-only` in forced colors too, never `focus/forced-colors`. A field that is caret-only in both passes is one finding whose message names both.

From the stress test (14.12.2026):

- **The page as it loads (A3, its forced-colors half).** When the first walk or the skip-link probe changed the page on purpose, the group calls `ctx.reload` before the forced-colors walk, so a cookie dialog the first walk closed with Escape is back and its buttons are compared in forced colors too. The consumer variant `modal-small-target` (Task 4) gains a close button whose only focus style is a box-shadow: it must be `focus/forced-colors` in the primary theme. A skip link whose Enter loaded another document leaves a page without the helpers: the group walks no further there, and the URL check after it names where the route went (A4).
- **The sentinel's own `forced-color-adjust` (B6).** The property is inherited, so on a page with `:root { forced-color-adjust: none }` the sentinel kept `rgb(1, 2, 3)` and every capture threw. The sentinel sets `forced-color-adjust: auto` on itself, and the page is judged as it paints: in my probe a box-shadow ring there kept its 482 pixels, and a button with `outline: none` changed 0. A test sets the sentinel's own value to `none` and expects the throw, so the guard has a red case.
- **The element that holds focus (B1).** The border widths, the outline and the band come from `deepFocus()`, and inside a shadow root the clip and the band follow that element's box, not its host's.
- **The margin that gave the count (B9)** reaches the forced-colors messages too.

**Files:**
- Create, under `packages/a11y/fixtures/site/focus/forced-colors/`: `fail.html`, `background.html`, `pass.html`
- Modify: `packages/a11y/src/rules.ts` (the rule), `packages/a11y/src/checks/focus.ts` (the sentinel, the forced captures, the band, `withForcedColors`, `forcedColorsHook`), `packages/a11y/src/checks/keyboard.ts` (the second walk, the reload before it, `mergePasses`, `keyboardRules`), `packages/a11y/fixtures/variants.mjs` (`modal-small-target`)
- Test: `packages/a11y/test/focus.test.ts`, `packages/a11y/test/keyboard.test.ts`, `packages/a11y/test/rules.test.ts`, `packages/a11y/e2e/focus.spec.ts`

**Interfaces:**
- Consumes: everything Task 7 produced (`Hole`, `maskOf`, `changedPixels` with holes, `deepFocus`); `settle` from `src/checks/layout.ts`; `restoreAfter` and `contextDestroyed` from `src/inpage.ts`; `CheckContext.changedPage` and `CheckContext.reload` (Task 4).
- Produces, from `src/checks/focus.ts`: `forcedColorsHeld(page: Page): Promise<boolean>` (adds the sentinel, with an inline `forced-color-adjust: auto`, when it is missing); `insideBand(box: Box, widths: [number, number, number, number]): Box` (widths top, right, bottom, left); the band is the hole `{ outer: box, inner: insideBand(box, widths) }` for `changedPixels`; `withForcedColors<T>(page: Page, run: () => Promise<T>): Promise<T>`, which emulates forced colors, settles, runs, and in a `finally` removes the sentinel, turns forced colors off and settles; `forcedColorsHook(where: string): StopHook`.
- Produces, from `src/checks/keyboard.ts`: in the primary theme `checkKeyboard` runs the walk again inside `withForcedColors` with `[forcedColorsHook(ctx.where)]` after the skip-link probe, and keeps only that walk's hook findings; before that walk it calls `ctx.reload` when `ctx.changedPage` is set, and it stops after the probe when the page no longer has the helpers; `keyboardRules(ctx)` adds `focus/forced-colors` in the primary theme.
- New rule id `focus/forced-colors` (house).

- [ ] **Step 1: Add the rule and its unit test**

In `packages/a11y/src/rules.ts`, add the rule to `RULES` after `"focus/caret-only"`:

```ts
  "focus/forced-colors": { label: "house", title: "Focus stays visible in forced colors" },
```

Append to `packages/a11y/test/rules.test.ts`:

```ts
test("focus/forced-colors is a house rule that can be listed", () => {
  assert.equal(RULES["focus/forced-colors"].label, "house");
  assert.equal(canBaseline("focus/forced-colors"), true);
});
```

- [ ] **Step 2: Run the unit tests to see the meta-test fail**

Run in `packages/a11y`: `npm test`
Expected: FAIL in `test/meta.test.ts` with `focus/forced-colors has no fail.html`.

- [ ] **Step 3: Write the fixture pages**

`packages/a11y/fixtures/site/focus/forced-colors/fail.html` (a ring of box-shadow: it passes the compare and vanishes in forced colors):

```html
<!doctype html>
<html lang="nb" data-theme="dark">
  <head>
    <meta charset="utf-8">
    <title>Forced colors, fail</title>
    <style>
      /* A ring made of box-shadow, which forced colors drop. */
      #save:focus-visible { outline: none; box-shadow: 0 0 0 3px #0b57d0; }
    </style>
  </head>
  <body>
    <main>
      <h1>Lagre</h1>
      <p><button id="save" type="button">Lagre</button></p>
    </main>
  </body>
</html>
```

`packages/a11y/fixtures/site/focus/forced-colors/background.html` (focus shown by the background alone):

```html
<!doctype html>
<html lang="nb" data-theme="dark">
  <head>
    <meta charset="utf-8">
    <title>Forced colors, a background change</title>
    <style>
      /* Focus shown by the background alone, which forced colors repaint. */
      #save:focus-visible { outline: none; background: #dbe7ff; }
    </style>
  </head>
  <body>
    <main>
      <h1>Lagre</h1>
      <p><button id="save" type="button">Lagre</button></p>
    </main>
  </body>
</html>
```

`packages/a11y/fixtures/site/focus/forced-colors/pass.html` (an outline, Chromium's own ring on a plain button, a text field with an outline, an underline, and a box-shadow ring over a transparent outline):

```html
<!doctype html>
<html lang="nb" data-theme="dark">
  <head>
    <meta charset="utf-8">
    <title>Forced colors, pass</title>
    <style>
      /* Outlines and underlines keep their shape in forced colors. #plain has
         Chromium's own ring, drawn over its border. */
      #save:focus-visible, #q:focus-visible { outline: 2px solid #0b57d0; outline-offset: 2px; }
      #guide { text-decoration: none; }
      #guide:focus-visible { outline: none; text-decoration: underline; }
      /* The common pattern: forced colors drop the box-shadow and paint the
         transparent outline in a system color. */
      #ring:focus-visible { outline: 2px solid transparent; outline-offset: 2px; box-shadow: 0 0 0 4px #0b57d0; }
    </style>
  </head>
  <body>
    <main>
      <h1>Lagre</h1>
      <p><button id="save" type="button">Lagre</button></p>
      <p><button id="plain" type="button">Avbryt</button></p>
      <p><label for="q">Søk</label> <input id="q" type="search"></p>
      <p><a id="guide" href="/guide">Les veiledningen</a></p>
      <p><button id="ring" type="button">Del</button></p>
    </main>
  </body>
</html>
```

- [ ] **Step 4: Write the tests**

In `packages/a11y/test/focus.test.ts`, replace the import from `../src/checks/focus.ts` with:

```ts
import {
  CHANGED_MIN,
  clipAround,
  insideBand,
  MARGIN,
  maskOf,
  WIDE_MARGIN,
} from "../src/checks/focus.ts";
```

and append:

```ts
test("the box inside the border band takes each border off, and 1 px where there is none", () => {
  // A button with a 2 px border, and a link with none.
  assert.deepEqual(insideBand({ x: 10, y: 20, width: 80, height: 30 }, [2, 2, 2, 2]), {
    x: 12,
    y: 22,
    width: 76,
    height: 26,
  });
  assert.deepEqual(insideBand({ x: 10.4, y: 20.6, width: 50, height: 18 }, [0, 0, 0, 0]), {
    x: 11,
    y: 22,
    width: 48,
    height: 16,
  });
});

test("the mask is exactly the border band: not the inside, and not one pixel outside", () => {
  const box = { x: 2, y: 2, width: 4, height: 4 };
  const clip = { x: 0, y: 0, width: 8, height: 8 };
  const mask = maskOf(clip, [{ outer: box, inner: insideBand(box, [1, 1, 1, 1]) }]);
  const rows = [...Array(8).keys()].map((row) => [...mask.subarray(row * 8, row * 8 + 8)].join(""));
  assert.deepEqual(rows, [
    "00000000",
    "00000000",
    "00111100",
    "00100100",
    "00100100",
    "00111100",
    "00000000",
    "00000000",
  ]);
});
```

In `packages/a11y/test/keyboard.test.ts`, replace the test "the keyboard group runs the walk and the compare in every theme and the skip link in the primary one" with:

```ts
test("the keyboard group runs the walk and the compare in every theme and the skip link and forced colors in the primary one", () => {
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
  ];
  assert.deepEqual(keyboardRules(ctx(false)), every);
  assert.deepEqual(keyboardRules(ctx(true)), [
    ...every,
    "keyboard/skip-link",
    "focus/forced-colors",
  ]);
});
```

In `packages/a11y/e2e/focus.spec.ts` (Write or Edit tool: it holds regular expressions), replace the import from `../src/checks/focus.ts` with:

```ts
import {
  changedPixels,
  compareHook,
  forcedColorsHeld,
  forcedColorsHook,
  insideBand,
  withForcedColors,
} from "../src/checks/focus.ts";
```

add this helper right above the comment `// The compare alone, on every stop of the page, as "rule target".`:

```ts
// The forced-colors compare alone, on every stop of the page.
async function comparedForced(page: Page): Promise<string[]> {
  const { findings } = await withForcedColors(page, () =>
    walkPage(page, "/fixture", [forcedColorsHook("/fixture")]),
  );
  return findings.map((found: Finding) => `${found.rule} ${found.target}`);
}

```

replace the `RULES_HERE` line with:

```ts
const RULES_HERE = ["focus/not-visible", "focus/faint", "focus/caret-only", "focus/forced-colors"];
```

and append:

```ts
test("a ring made of box-shadow passes the compare and vanishes in forced colors", async ({
  page,
}) => {
  await open(page, "/focus/forced-colors/fail");
  expect(await compared(page)).toEqual([]);
  const findings = await checkKeyboard(page, ctx());
  expect(findings.map((found) => [found.rule, found.label, found.target])).toEqual([
    ["focus/forced-colors", "house", "#save"],
  ]);
  expect(findings[0]?.message).toMatch(
    /^In forced colors, no change within 32 px of it stands out outside its own border when this button takes focus/,
  );
});

test("a background change shows only on the element's own border band, which is left out", async ({
  page,
}) => {
  await open(page, "/focus/forced-colors/background");
  expect(await comparedForced(page)).toEqual(["focus/forced-colors #save"]);
});

test("forced-colors checks run in the primary theme only", async ({ page }) => {
  await open(page, "/focus/forced-colors/fail");
  expect(await checkKeyboard(page, { ...ctx(), primary: false })).toEqual([]);
});

test("a text field in forced colors shows its caret, so it is caret-only there too, never forced-colors", async ({
  page,
}) => {
  await open(page, "/focus/caret-only/fail");
  await page.evaluate(() => {
    document
      .querySelector("main")
      ?.insertAdjacentHTML(
        "beforeend",
        '<p><textarea id="note" aria-label="Notat" style="outline: none">Tekst</textarea></p><div id="draft" contenteditable="true" role="textbox" aria-label="Utkast" style="outline: none">Utkast</div>',
      );
  });
  expect(await comparedForced(page)).toEqual([
    "focus/caret-only #q",
    "focus/caret-only #mail",
    "focus/caret-only #count",
    "focus/caret-only #name",
    "focus/caret-only #note",
    "focus/caret-only #draft",
  ]);
});

test("a field that is caret-only with and without forced colors is one finding that names both", async ({
  page,
}) => {
  await open(page, "/focus/caret-only/fail");
  const findings = await checkKeyboard(page, ctx());
  expect(findings.map((found) => [found.rule, found.target])).toEqual([
    ["focus/caret-only", "#q"],
    ["focus/caret-only", "#mail"],
    ["focus/caret-only", "#count"],
    ["focus/caret-only", "#name"],
  ]);
  for (const found of findings) {
    expect(found.message).toMatch(/^With the caret hidden, .* \(with and without forced colors\)$/);
  }
});

test("a tall fullPage screenshot drops forced colors, and the next capture puts them back first", async ({
  page,
}) => {
  await open(page, "/focus/forced-colors/pass");
  await page.evaluate(() => {
    document.body.style.minHeight = "3000px";
  });
  await withForcedColors(page, async () => {
    expect(await forcedColorsHeld(page)).toBe(true);
    await page.screenshot({ fullPage: true });
    // matchMedia still says active, and the page paints its own colors.
    expect(await page.evaluate(() => matchMedia("(forced-colors: active)").matches)).toBe(true);
    expect(await forcedColorsHeld(page)).toBe(false);
    await page.keyboard.press("Tab");
    await changedPixels(page, { x: 0, y: 0, width: 100, height: 40 }, 8);
    expect(await forcedColorsHeld(page)).toBe(true);
  });
});

test("withForcedColors turns forced colors off and takes the sentinel out, also when the run throws", async ({
  page,
}) => {
  await open(page, "/focus/forced-colors/pass");
  const failure = await withForcedColors(page, async () => {
    await forcedColorsHeld(page);
    throw new Error("boom");
  }).catch((error: Error) => error.message);
  expect(failure).toBe("boom");
  expect(
    await page.evaluate(() => [
      matchMedia("(forced-colors: active)").matches,
      document.getElementById("__ward-a11y-sentinel"),
    ]),
  ).toEqual([false, null]);
});

test("Chromium's own ring on a button lies on its border band, so an element that draws an outline keeps its band", async ({
  page,
}) => {
  await open(page, "/focus/forced-colors/pass");
  const counts = await withForcedColors(page, async () => {
    await page.focus("#plain");
    const box = await page.evaluate(() => {
      const rect = document.activeElement?.getBoundingClientRect();
      return {
        x: rect?.x ?? 0,
        y: rect?.y ?? 0,
        width: rect?.width ?? 0,
        height: rect?.height ?? 0,
      };
    });
    // The button's border is 2 px wide on every side.
    const band = { outer: box, inner: insideBand(box, [2, 2, 2, 2]) };
    return [await changedPixels(page, box, 8), await changedPixels(page, box, 8, [band])];
  });
  expect(counts[0]).toBeGreaterThanOrEqual(30);
  expect(counts[1]).toBe(0);
  expect(await comparedForced(page)).toEqual([]);
});

// Stress test B6: forced-color-adjust is inherited, so without its own value
// the sentinel kept rgb(1, 2, 3) on this page, and every capture threw.
test("a page that opts its root out of forced colors is judged as it paints, and no capture throws", async ({
  page,
}) => {
  await open(page, "/focus/forced-colors/fail");
  await page.evaluate(() => {
    document.head.insertAdjacentHTML(
      "beforeend",
      "<style>:root { forced-color-adjust: none; } #bare:focus { outline: none; }</style>",
    );
    document
      .querySelector("main")
      ?.insertAdjacentHTML("beforeend", '<p><button id="bare" type="button">Avbryt</button></p>');
  });
  // The opt-out keeps the box-shadow ring (482 pixels in my probe); a button
  // with no focus style changes nothing.
  expect(await comparedForced(page)).toEqual(["focus/forced-colors #bare"]);
});

test("a capture in forced colors throws when the sentinel shows they did not hold", async ({
  page,
}) => {
  await open(page, "/focus/forced-colors/pass");
  const failure = await withForcedColors(page, async () => {
    expect(await forcedColorsHeld(page)).toBe(true);
    await page.evaluate(() =>
      document
        .getElementById("__ward-a11y-sentinel")
        ?.style.setProperty("forced-color-adjust", "none"),
    );
    await page.keyboard.press("Tab");
    return changedPixels(page, { x: 0, y: 0, width: 100, height: 40 }, 8);
  }).catch((error: Error) => error.message);
  expect(failure).toMatch(/forced colors did not hold for a capture/);
});
```

- [ ] **Step 5: Run the new tests to see them fail**

Run in `packages/a11y`: `npm test`
Expected: FAIL. `test/focus.test.ts` cannot load: `../src/checks/focus.ts` does not provide an export named `insideBand`.

Run in `packages/a11y`: `npm run test:e2e -- e2e/focus.spec.ts`
Expected: FAIL. The spec errors on the missing exports `forcedColorsHeld`, `forcedColorsHook`, `insideBand` and `withForcedColors`.

- [ ] **Step 6: Capture in forced colors, and leave the band out**

In `packages/a11y/src/checks/focus.ts`, replace the import from `./layout.ts` with:

```ts
import { type Size, settle, VIEWPORT } from "./layout.ts";
```

Replace the head of `capture`, from its comment down to its first line:

```ts
// One capture of the clip, or of the viewport when there is no clip. Never
// fullPage. Animations are stopped and the caret is hidden for the capture.
async function capture(page: Page, clip?: Box): Promise<Pixels> {
  const shot = await page.screenshot({
```

with:

```ts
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
// would throw (stress test B6).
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
      sentinel.style.setProperty("forced-color-adjust", "auto");
      sentinel.style.setProperty("color", "rgb(1, 2, 3)");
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
```

Add right above the comment `// One byte per pixel of the clip, 1 in a hole and 0 elsewhere`:

```ts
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

```

`changedPixels` stays as Task 7 wrote it: the band is one more hole.

Append to the end of the file:

```ts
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
export function forcedColorsHook(where: string): StopHook {
  return async (page, stop) => {
    if (stop.kind !== "element" || stop.box === null) return [];
    const edges = await edgesOf(page);
    // Inside a shadow root the clip and the band follow the focused element.
    const box = edges.box ?? stop.box;
    const band = { outer: box, inner: insideBand(box, edges.widths) };
    const holes: Hole[] = edges.outline ? [] : [band];
    const near = await changedPixels(page, box, MARGIN, holes);
    const margin = near === 0 ? WIDE_MARGIN : MARGIN;
    const count = near === 0 ? await changedPixels(page, box, WIDE_MARGIN, holes) : near;
    if (count >= CHANGED_MIN) return [];
    if (stop.textField) {
      return [
        finding(
          "focus/caret-only",
          where,
          stop.target,
          `In forced colors, ${nearby(count, margin)} outside its border when this ${stop.role} takes focus, so the caret is all that shows it. Give it a :focus-visible outline, which forced colors keep.`,
        ),
      ];
    }
    return [
      finding(
        "focus/forced-colors",
        where,
        stop.target,
        `In forced colors, ${nearby(count, margin)} outside its own border when this ${stop.role} takes focus, so focus does not show in a high contrast theme. A box-shadow or a background change disappears there; add an outline, which forced colors keep.`,
      ),
    ];
  };
}
```

`edgesOf` reads the outline while the element has focus, so an outline that only `:focus-visible` sets counts.

- [ ] **Step 7: Walk again in forced colors**

In `packages/a11y/src/checks/keyboard.ts`, replace the import from `./focus.ts` with:

```ts
import { compareHook, forcedColorsHook, withForcedColors } from "./focus.ts";
```

Replace from `// The rule ids the keyboard group runs in this theme.` to the closing brace of `oncePerElement`:

```ts
// The rule ids the keyboard group runs in this theme. The skip-link probe
// runs in the primary theme only.
export function keyboardRules(ctx: CheckContext): readonly string[] {
  const every = [...WALK_RULES, ...COMPARE_RULES];
  return ctx.primary ? [...every, "keyboard/skip-link"] : every;
}

// One finding per rule and element: a stop the walk met twice, before and
// after a restart, ran its hooks twice. The first finding is kept.
function oncePerElement(findings: Finding[]): Finding[] {
  const out = new Map<string, Finding>();
  for (const found of findings) {
    const key = `${found.rule} ${found.target}`;
    if (!out.has(key)) out.set(key, found);
  }
  return [...out.values()];
}
```

with:

```ts
// The rule ids the keyboard group runs in this theme. The skip-link probe
// runs in the primary theme only.
export function keyboardRules(ctx: CheckContext): readonly string[] {
  const every = [...WALK_RULES, ...COMPARE_RULES];
  return ctx.primary ? [...every, "keyboard/skip-link", "focus/forced-colors"] : every;
}

const keyOf = (found: Finding): string => `${found.rule} ${found.target}`;

// One finding per rule and element: a stop the walk met twice, before and
// after a restart, ran its hooks twice. The first finding is kept.
function oncePerElement(findings: Finding[]): Finding[] {
  const out = new Map<string, Finding>();
  for (const found of findings) if (!out.has(keyOf(found))) out.set(keyOf(found), found);
  return [...out.values()];
}

// The findings of two passes over the page, one per rule and element. An
// element that fails a rule in both keeps the first pass's message, which
// ends naming both passes; one that fails it in the second pass alone ends
// naming that pass, when the message does not say it already.
function mergePasses(
  first: Finding[],
  second: Finding[],
  both: string,
  secondOnly = "",
): Finding[] {
  const out = new Map(first.map((found) => [keyOf(found), found]));
  for (const found of second) {
    const seen = out.get(keyOf(found));
    if (seen === undefined) {
      out.set(
        keyOf(found),
        secondOnly ? { ...found, message: `${found.message} ${secondOnly}` } : found,
      );
    } else if (!seen.message.endsWith(both)) {
      out.set(keyOf(found), { ...seen, message: `${seen.message} ${both}` });
    }
  }
  return [...out.values()];
}
```

Replace `checkKeyboard` and its comment:

```ts
// The keyboard group: the walk at 1280 px with the pixel compare at each
// stop, and in the primary theme the skip-link probe after it, on the page as
// the walk left it (its first stop is the first after a restart). It runs in
// every theme.
export async function checkKeyboard(page: Page, ctx: CheckContext): Promise<Finding[]> {
  const { walk, findings } = await walkPage(page, ctx.where, [compareHook(ctx.where)]);
  // Any key but Tab may have closed a dialog or moved a widget.
  if (walk.events.some((event) => event.kind !== "dropped")) ctx.changedPage = true;
  logJumps(walk, ctx.where);
  const skip = ctx.primary ? await skipLinkFindings(page, walk, ctx) : [];
  return [...oncePerElement(findings), ...walkFindings(walk, ctx.where), ...skip];
}
```

with:

```ts
// Whether a walk pressed a key other than Tab: an escape key, a jump or a
// restart may have closed a dialog or moved a widget.
function changedBy(walk: Walk): boolean {
  return walk.events.some((event) => event.kind !== "dropped");
}

// Marks the page changed when a walk changed it on purpose, so the route
// test loads the route again before the next walk or group.
function markChanged(walk: Walk, ctx: CheckContext): void {
  if (changedBy(walk)) ctx.changedPage = true;
}

// Loads the route again before a walk when the last walk or the skip-link
// probe changed the page on purpose, so every walk starts on the page as it
// loads: a cookie dialog the first walk closed is back for the next one
// (stress test A3). A test that calls the group directly sets no reload, and
// its walks go on from the page as it is.
async function freshPage(ctx: CheckContext): Promise<void> {
  if (ctx.changedPage) await ctx.reload?.();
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
// compare at each stop. In the primary theme, after it: the skip-link probe,
// and a second walk at 1280 px in forced colors with the forced-colors
// compare, on the route loaded again when the page changed, whose own walk
// findings repeat the first walk's and are left out.
export async function checkKeyboard(page: Page, ctx: CheckContext): Promise<Finding[]> {
  const { walk, findings } = await walkPage(page, ctx.where, [compareHook(ctx.where)]);
  markChanged(walk, ctx);
  logJumps(walk, ctx.where);
  const wide = [...oncePerElement(findings), ...walkFindings(walk, ctx.where)];
  if (!ctx.primary) return wide;
  const skip = await skipLinkFindings(page, walk, ctx);
  if (!(await stillHelped(page))) return [...wide, ...skip];
  await freshPage(ctx);
  const forced = await withForcedColors(page, () =>
    walkPage(page, ctx.where, [forcedColorsHook(ctx.where)]),
  );
  markChanged(forced.walk, ctx);
  return mergePasses(
    [...wide, ...skip],
    oncePerElement(forced.findings),
    "(with and without forced colors)",
  );
}
```

Task 6's test "a skip link that leaves the page is a finding, and the URL check names where it went" is the proof of `stillHelped`: without it the forced-colors walk runs on `/`, which has no helpers, and the test fails with an error from `walkPage`.

- [ ] **Step 8: Run the focus tests to see them pass**

Run in `packages/a11y`: `npx biome check --write src/rules.ts src/checks/focus.ts src/checks/keyboard.ts e2e/focus.spec.ts test/focus.test.ts test/keyboard.test.ts test/rules.test.ts` then `npm test` and `npm run test:e2e -- e2e/focus.spec.ts e2e/keyboard.spec.ts`
Expected: both pass. The focus spec is 29 tests.

To see the outline exception guard the Tasks 3 to 6 pages once, change `const holes: Hole[] = edges.outline ? [] : [band];` in `forcedColorsHook` to `const holes: Hole[] = [band];` and run `npm run test:e2e -- e2e/keyboard.spec.ts e2e/focus.spec.ts` again. Expected: failures, each an extra `focus/forced-colors` on a plain `<button>` that keeps Chromium's own ring: the passing forced-colors page, the "own ring" test, and in `e2e/keyboard.spec.ts` the tests that run `checkKeyboard` in the primary theme on a page holding such a button. No failure names another rule. Put the line back.

To see the sentinel's own value guard its test once, take the line `sentinel.style.setProperty("forced-color-adjust", "auto");` out of `forcedColorsHeld` and run `npm run test:e2e -- e2e/focus.spec.ts -g "opts its root out"`. Expected: FAIL with "forced colors did not hold for a capture". Put it back.

- [ ] **Step 9: Compare a dialog at load in forced colors on the real path**

The forced-colors half of stress test A3: the route test loads the route again before the forced-colors walk, so a cookie dialog the first walk closed is compared in forced colors too.

In `packages/a11y/fixtures/variants.mjs` (Edit tool), in `MODAL_SMALL_TARGET`, replace:

```js
      <button id="small" type="button" aria-label="Lukk" style="width: 20px; height: 20px; padding: 0">x</button>
    </div>
```

with:

```js
      <button id="small" type="button" aria-label="Lukk" style="width: 20px; height: 20px; padding: 0">x</button>
      <style>#small:focus-visible { outline: none; box-shadow: 0 0 0 3px #fff; }</style>
    </div>
```

replace the comment above it:

```js
// The same dialog with a 20 px close button (stress test A3). The walk
// closes the dialog, so only the reload lets layout measure the button: the
// route must fail with layout/target-44 on it.
```

with:

```js
// The same dialog with a 20 px close button whose only focus style is a
// box-shadow (stress test A3). The walk closes the dialog, so only the
// reloads let the forced-colors walk compare the button and layout measure
// it: the route must fail with focus/forced-colors and layout/target-44 on it.
```

and in the `modal-small-target` entry replace:

```js
    output: [/house rule {2}layout\/target-44 {2}#small/],
```

with:

```js
    output: [
      /house rule {2}layout\/target-44 {2}#small/,
      /house rule {2}focus\/forced-colors {2}#small/,
    ],
```

The box-shadow, white on the dialog's black, passes the compare without forced colors, so `focus/forced-colors` is the only focus finding on it, and only in the primary theme.

Run in `packages/a11y`: `npx biome check --write fixtures/variants.mjs` then `npm run test:a11y -- modal-small-target modal-at-load`
Expected: `2 variants ok`. To see the reload guard the forced-colors walk once, change `if (ctx.changedPage) await ctx.reload?.();` in `freshPage` to `if (false) await ctx.reload?.();` and run `npm run test:a11y -- modal-small-target` again. Expected: `FAIL modal-small-target`, with no `focus/forced-colors` line: the forced-colors walk ran on the page the first walk left, with the dialog gone. Put the line back.

- [ ] **Step 10: Run every suite**

Run in `packages/a11y`: `npm run lint && npm run typecheck && npm test && npm run test:e2e && npm run test:a11y`
Expected: `npm test` is the previous count plus 3 (2 in `test/focus.test.ts`, 1 in `test/rules.test.ts`), all pass. `npm run test:e2e` is the previous count plus 12 (2 rule tests, 10 named ones). `npm run test:a11y` ends with the same `variants ok` count as before.

Then in the Ward root: `npm run lint && npm test`, both green with the same counts as before.

Run the invisible-character check from Global Constraints and expect no output.

- [ ] **Step 11: Commit**

```bash
git add packages/a11y/src/rules.ts packages/a11y/src/checks/focus.ts packages/a11y/src/checks/keyboard.ts packages/a11y/e2e/focus.spec.ts packages/a11y/test/focus.test.ts packages/a11y/test/keyboard.test.ts packages/a11y/test/rules.test.ts packages/a11y/fixtures/site/focus/forced-colors packages/a11y/fixtures/variants.mjs
git commit -m "Add focus/forced-colors: a second walk on the route as it loads, with forced colors emulated before every capture, a sentinel that keeps its own forced-color-adjust read first, and the border band left out unless the element draws an outline"
```

---

### Task 9: Focus obscured

Fixed or sticky content over the focused element, read at nine points (its corners 1 px in, the midpoints of its edges, its center) with `elementFromPoint`, on every walk but the forced-colors one. A point is covered when what is on top there sits in a fixed or sticky box that does not hold the element itself. All nine points under content that hides what is beneath is `focus/obscured` (WCAG 2.4.11). Some of them, or all nine under a layer with no solid background color, is `focus/partly-obscured`, my house rule: 2.4.11 asks only that part of the element shows.

What hides, from the spike (its rule predicted 14 of 14 on ubuntu-latest, and the same 14 here): a solid background color or a background image on the way from the covering element up to its fixed or sticky box, with an opacity of 1 all along. A half-transparent color, a backdrop blur, a solid layer at opacity 0.6 and a transparent layer let the element show through. Since the stress test (B5) only a background color with alpha 1 earns the WCAG label: the spike's image was a solid-color gradient, and a fade such as `linear-gradient(transparent, #fff)` is an image too, which lets most of the element show. So all nine points under an image alone are `focus/partly-obscured`: still a failure, under the house label.

A hidden stop, the one `focus/obscured` reports, is not compared (Tasks 7 and 8 change here): the captures see the cover, so a link under a cookie banner read as `focus/not-visible`, a WCAG claim on a page that may meet 2.4.7. A stop covered in part is compared with each covering box left out of the count (stress test B4). Skipping it too would hide a real `focus/not-visible` behind a house rule a baseline entry can list. When such a stop is flagged it is `focus/faint`, never `focus/not-visible`, with a message that names the cover, since the indicator may lie under it; a text field stays `focus/caret-only`, which is a house rule too.

The read follows focus into an open shadow root (stress test B1): the nine points are the focused element's, and the hit test leaves out its host, since `elementFromPoint` returns the host for a point inside the root.

Review Focus 4, as this Chromium behaves (Probed while writing): a forward Tab walk scrolls each next stop up from the bottom of the viewport, so a sticky header never covers one, and a cookie banner at the bottom does. The failing page has a stop under a banner at load; the passing page is the same page with `scroll-padding-bottom`, which makes the browser scroll focus clear of it.

**Files:**
- Create, under `packages/a11y/fixtures/site/focus/`: `obscured/fail.html`, `obscured/pass.html`, `obscured/variants.html`, `obscured/shadow.html`, `partly-obscured/fail.html`, `partly-obscured/pass.html`
- Modify: `packages/a11y/src/rules.ts` (two rules), `packages/a11y/src/inpage.ts` (`Cover`, `coverOf`), `packages/a11y/src/checks/keyboard.ts` (`obscuredHook`, the hook in the walk, `keyboardRules`), `packages/a11y/src/checks/focus.ts` (`SAMPLES`, `hiddenBy`; no compare on a hidden stop, the cover left out on a partly covered one)
- Test: `packages/a11y/test/keyboard.test.ts`, `packages/a11y/test/rules.test.ts`, `packages/a11y/e2e/focus.spec.ts`

**Interfaces:**
- Consumes: everything Task 8 produced; `selector`, `boxOf`, `placed` and `deepFocus` inside `pageHelpers()`.
- Produces, in `src/inpage.ts`: `interface Cover { covered: number; opaque: boolean; by: string | null; areas: Box[] }` and `PageHelpers.coverOf(): Cover`, read for `deepFocus()`, with `document.activeElement` (the host inside a shadow root) as what the hit test leaves out. `by` is the `selector()` of the first fixed or sticky box that covers a point; `areas` are the boxes of the fixed or sticky boxes that cover a point, in whole pixels rounded outward; `opaque` is true when every covered point has a background color with alpha 1 on its chain up to the fixed or sticky box (an image alone does not count, stress test B5), and false when nothing is covered.
- Produces, from `src/checks/focus.ts`: `SAMPLES = 9`; `hiddenBy(cover: Cover): boolean`, all nine points covered and opaque; `compareHook` and `forcedColorsHook` return no finding for a hidden stop, and leave the cover's `areas` out of the count on a partly covered one, where `compareHook` reports a flagged stop that is not a text field as `focus/faint` naming the cover, never `focus/not-visible` (stress test B4).
- Produces, from `src/checks/keyboard.ts`: `obscuredHook(where: string): StopHook`; `checkKeyboard` runs the walk at 1280 px with `[compareHook, obscuredHook]`; `keyboardRules(ctx)` adds `focus/obscured` and `focus/partly-obscured` in every theme.
- New rule ids `focus/obscured` (WCAG 2.4.11) and `focus/partly-obscured` (house).

- [ ] **Step 1: Add the rules and their unit test**

In `packages/a11y/src/rules.ts`, add the two rules to `RULES` after `"focus/forced-colors"`:

```ts
  "focus/obscured": {
    label: "wcag",
    criterion: "2.4.11",
    title: "No focused element is hidden behind fixed or sticky content",
  },
  "focus/partly-obscured": {
    label: "house",
    title: "No focused element is partly covered by fixed or sticky content",
  },
```

Append to `packages/a11y/test/rules.test.ts`:

```ts
test("focus/obscured is WCAG 2.4.11 and focus/partly-obscured a house rule, both listable", () => {
  assert.equal(RULES["focus/obscured"].label, "wcag");
  assert.equal(RULES["focus/obscured"].criterion, "2.4.11");
  assert.equal(RULES["focus/partly-obscured"].label, "house");
  assert.equal(canBaseline("focus/obscured"), true);
  assert.equal(canBaseline("focus/partly-obscured"), true);
});
```

- [ ] **Step 2: Run the unit tests to see the meta-test fail**

Run in `packages/a11y`: `npm test`
Expected: FAIL in `test/meta.test.ts` with `focus/obscured has no fail.html`.

- [ ] **Step 3: Write the fixture pages**

The four rule pages are one page with a cookie banner fixed to the bottom, a link under it at load and one at the end of the page. They differ in the banner's background and in `scroll-padding-bottom`.

`packages/a11y/fixtures/site/focus/obscured/fail.html`:

```html
<!doctype html>
<html lang="nb" data-theme="dark">
  <head>
    <meta charset="utf-8">
    <title>Obscured, fail</title>
    <style>
      body { margin: 0; }
      h1 { margin: 0; height: 40px; }
      main { padding-bottom: 160px; }
      .gap { height: 600px; margin: 0; }
      #cookies { position: fixed; left: 0; right: 0; bottom: 0; height: 120px; padding: 16px; box-sizing: border-box; background: #d0d4dc; }
    </style>
  </head>
  <body>
    <main>
      <h1>Forside</h1>
      <p class="gap">Tekst.</p>
      <p><a id="first" href="/om">Om oss</a></p>
      <p class="gap">Mer tekst.</p>
      <p><a id="second" href="/kontakt">Kontakt</a></p>
    </main>
    <div id="cookies" role="region" aria-label="Informasjonskapsler">
      <button id="accept" type="button">Godta</button>
    </div>
  </body>
</html>
```

`packages/a11y/fixtures/site/focus/obscured/pass.html`:

```html
<!doctype html>
<html lang="nb" data-theme="dark">
  <head>
    <meta charset="utf-8">
    <title>Obscured, pass</title>
    <style>
      body { margin: 0; }
      h1 { margin: 0; height: 40px; }
      main { padding-bottom: 160px; }
      .gap { height: 600px; margin: 0; }
      #cookies { position: fixed; left: 0; right: 0; bottom: 0; height: 120px; padding: 16px; box-sizing: border-box; background: #d0d4dc; }
      /* Focus scrolls clear of the banner. */
      html { scroll-padding-bottom: 140px; }
    </style>
  </head>
  <body>
    <main>
      <h1>Forside</h1>
      <p class="gap">Tekst.</p>
      <p><a id="first" href="/om">Om oss</a></p>
      <p class="gap">Mer tekst.</p>
      <p><a id="second" href="/kontakt">Kontakt</a></p>
    </main>
    <div id="cookies" role="region" aria-label="Informasjonskapsler">
      <button id="accept" type="button">Godta</button>
    </div>
  </body>
</html>
```

`packages/a11y/fixtures/site/focus/partly-obscured/fail.html` (the banner is half transparent):

```html
<!doctype html>
<html lang="nb" data-theme="dark">
  <head>
    <meta charset="utf-8">
    <title>Partly obscured, fail</title>
    <style>
      body { margin: 0; }
      h1 { margin: 0; height: 40px; }
      main { padding-bottom: 160px; }
      .gap { height: 600px; margin: 0; }
      #cookies { position: fixed; left: 0; right: 0; bottom: 0; height: 120px; padding: 16px; box-sizing: border-box; background: rgba(208, 212, 220, 0.5); }
    </style>
  </head>
  <body>
    <main>
      <h1>Forside</h1>
      <p class="gap">Tekst.</p>
      <p><a id="first" href="/om">Om oss</a></p>
      <p class="gap">Mer tekst.</p>
      <p><a id="second" href="/kontakt">Kontakt</a></p>
    </main>
    <div id="cookies" role="region" aria-label="Informasjonskapsler">
      <button id="accept" type="button">Godta</button>
    </div>
  </body>
</html>
```

`packages/a11y/fixtures/site/focus/partly-obscured/pass.html`:

```html
<!doctype html>
<html lang="nb" data-theme="dark">
  <head>
    <meta charset="utf-8">
    <title>Partly obscured, pass</title>
    <style>
      body { margin: 0; }
      h1 { margin: 0; height: 40px; }
      main { padding-bottom: 160px; }
      .gap { height: 600px; margin: 0; }
      #cookies { position: fixed; left: 0; right: 0; bottom: 0; height: 120px; padding: 16px; box-sizing: border-box; background: rgba(208, 212, 220, 0.5); }
      /* Focus scrolls clear of the banner. */
      html { scroll-padding-bottom: 140px; }
    </style>
  </head>
  <body>
    <main>
      <h1>Forside</h1>
      <p class="gap">Tekst.</p>
      <p><a id="first" href="/om">Om oss</a></p>
      <p class="gap">Mer tekst.</p>
      <p><a id="second" href="/kontakt">Kontakt</a></p>
    </main>
    <div id="cookies" role="region" aria-label="Informasjonskapsler">
      <button id="accept" type="button">Godta</button>
    </div>
  </body>
</html>
```

`packages/a11y/fixtures/site/focus/obscured/shadow.html` (stress test B1: the failing page with the link under the banner swapped for the component of `not-visible/shadow.html`):

```html
<!doctype html>
<html lang="nb" data-theme="dark">
  <head>
    <meta charset="utf-8">
    <title>Obscured, a shadow root</title>
    <style>
      body { margin: 0; }
      h1 { margin: 0; height: 40px; }
      main { padding-bottom: 160px; }
      .gap { height: 600px; margin: 0; }
      x-ring { display: inline-block; }
      #cookies { position: fixed; left: 0; right: 0; bottom: 0; height: 120px; padding: 16px; box-sizing: border-box; background: #d0d4dc; }
    </style>
  </head>
  <body>
    <main>
      <h1>Forside</h1>
      <p class="gap">Tekst.</p>
      <p><x-ring id="ring"></x-ring></p>
      <p class="gap">Mer tekst.</p>
      <p><a id="second" href="/kontakt">Kontakt</a></p>
    </main>
    <div id="cookies" role="region" aria-label="Informasjonskapsler">
      <button id="accept" type="button">Godta</button>
    </div>
    <script>
      customElements.define(
        "x-ring",
        class extends HTMLElement {
          constructor() {
            super();
            const root = this.attachShadow({ mode: "open" });
            const style = document.createElement("style");
            style.textContent =
              "button:focus { outline: none; } button:focus-visible { outline: 2px solid #8ab4f8; outline-offset: 20px; }";
            const button = document.createElement("button");
            button.id = "inner";
            button.type = "button";
            button.textContent = "Om oss";
            root.append(style, button);
          }
        },
      );
    </script>
  </body>
</html>
```

`packages/a11y/fixtures/site/focus/obscured/variants.html` (the spike's seven covers and a fade under a sticky header and a fixed banner; a test sets `data-v` on the body):

```html
<!doctype html>
<html lang="nb" data-theme="dark">
  <head>
    <meta charset="utf-8">
    <title>Obscured, the kinds of cover</title>
    <style>
      body { margin: 0; }
      #sticky { position: sticky; top: 0; height: 100px; z-index: 2; }
      #fixed { position: fixed; left: 0; right: 0; bottom: 0; height: 120px; z-index: 2; }
      .cover { height: 100%; box-sizing: border-box; padding: 12px 24px; color: #111; }
      main { position: relative; height: 3000px; }
      #under-sticky { position: absolute; top: 340px; left: 200px; }
      #under-fixed { position: absolute; top: 950px; left: 200px; }
      /* The kinds of cover, as the spike measured them. */
      [data-v="solid"] .cover { background-color: #d0d4dc; }
      [data-v="see-through"] .cover { background-color: rgba(208, 212, 220, 0.5); }
      [data-v="image"] .cover { background-image: linear-gradient(#d0d4dc, #d0d4dc); }
      /* A fade over the bottom of the page: an image that lets most of it show. */
      [data-v="fade"] .cover { background-image: linear-gradient(transparent, #d0d4dc); }
      [data-v="blur"] .cover { backdrop-filter: blur(8px); }
      [data-v="faded"] .cover { background-color: #d0d4dc; opacity: 0.6; }
      [data-v="ancestor"] #sticky, [data-v="ancestor"] #fixed { background-color: #d0d4dc; }
    </style>
  </head>
  <body>
    <header id="sticky"><div class="cover">Toppen</div></header>
    <main>
      <h1>Dekning</h1>
      <button id="under-sticky" type="button">Under toppen</button>
      <button id="under-fixed" type="button">Under banneret</button>
    </main>
    <div id="fixed" role="region" aria-label="Informasjonskapsler"><div class="cover">Banner</div></div>
  </body>
</html>
```

- [ ] **Step 4: Write the tests**

In `packages/a11y/test/keyboard.test.ts`, replace the test "the keyboard group runs the walk and the compare in every theme and the skip link and forced colors in the primary one" with:

```ts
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
```

In `packages/a11y/e2e/focus.spec.ts` (Write or Edit tool), replace the import from `../src/checks/keyboard.ts` with:

```ts
import { checkKeyboard, obscuredHook, walkPage } from "../src/checks/keyboard.ts";
```

replace the `RULES_HERE` line with:

```ts
const RULES_HERE = [
  "focus/not-visible",
  "focus/faint",
  "focus/caret-only",
  "focus/forced-colors",
  "focus/obscured",
  "focus/partly-obscured",
];
```

and append:

```ts
test("a link under a solid cookie banner is WCAG 2.4.11, named with the banner, and the compare leaves it alone", async ({
  page,
}) => {
  await open(page, "/focus/obscured/fail");
  const findings = await checkKeyboard(page, ctx());
  expect(findings.map((found) => [found.rule, found.label, found.criterion, found.target])).toEqual(
    [["focus/obscured", "wcag", "2.4.11", "#first"]],
  );
  expect(findings[0]?.message).toMatch(
    /^This link is hidden behind #cookies, which is fixed or sticky, when it has focus: all 9 points/,
  );
});

test("a link under a see-through banner is the house rule", async ({ page }) => {
  await open(page, "/focus/partly-obscured/fail");
  const findings = await checkKeyboard(page, ctx());
  expect(findings.map((found) => [found.rule, found.label, found.target])).toEqual([
    ["focus/partly-obscured", "house", "#first"],
  ]);
  expect(findings[0]?.message).toContain("all 9 points of it are under a layer with no solid background color");
});

test("a solid bar over half a button is partly-obscured, with the points it covers", async ({
  page,
}) => {
  await open(page, "/focus/not-visible/pass");
  await page.evaluate(() => {
    const rect = document.querySelector("#save")?.getBoundingClientRect();
    if (!rect) return;
    const bar = document.createElement("div");
    bar.id = "bar";
    bar.style.cssText = `position: fixed; left: 0; right: 0; top: 0; height: ${rect.top + rect.height / 2 + 1}px; background: #000`;
    document.body.append(bar);
  });
  const { findings } = await walkPage(page, "/fixture", [obscuredHook("/fixture")]);
  expect(findings.map((found) => [found.rule, found.target])).toEqual([
    ["focus/partly-obscured", "#save"],
  ]);
  expect(findings[0]?.message).toContain("6 of 9 points of it are covered");
});

// Stress test B5: an image alone never earns the WCAG label, since a fade
// lets most of the element show.
test("the opaque rule: a background color with alpha 1 up to the fixed or sticky box, with nothing faded, and never an image alone", async ({
  page,
}) => {
  const kinds = ["solid", "see-through", "image", "fade", "blur", "faded", "ancestor", "clear"];
  const read: string[] = [];
  for (const kind of kinds) {
    for (const target of ["#under-sticky", "#under-fixed"]) {
      await open(page, "/focus/obscured/variants");
      const cover = await page.evaluate(
        ({ kind, target }) => {
          document.body.dataset.v = kind;
          scrollTo(0, 400);
          document.querySelector<HTMLElement>(target)?.focus({ preventScroll: true });
          return globalThis.__wardA11y.coverOf();
        },
        { kind, target },
      );
      read.push(`${kind} ${target} ${cover.covered} ${cover.opaque}`);
    }
  }
  expect(read).toEqual([
    "solid #under-sticky 9 true",
    "solid #under-fixed 9 true",
    "see-through #under-sticky 9 false",
    "see-through #under-fixed 9 false",
    "image #under-sticky 9 false",
    "image #under-fixed 9 false",
    "fade #under-sticky 9 false",
    "fade #under-fixed 9 false",
    "blur #under-sticky 9 false",
    "blur #under-fixed 9 false",
    "faded #under-sticky 9 false",
    "faded #under-fixed 9 false",
    "ancestor #under-sticky 9 true",
    "ancestor #under-fixed 9 true",
    "clear #under-sticky 9 false",
    "clear #under-fixed 9 false",
  ]);
});

test("a forward walk never leaves a stop under a sticky header: Chromium scrolls the next stop up from below", async ({
  page,
}) => {
  await open(page, "/focus/obscured/pass");
  await page.evaluate(() => {
    document.querySelector("#cookies")?.remove();
    document.body.insertAdjacentHTML(
      "afterbegin",
      '<header style="position: sticky; top: 0; height: 100px; background: #d0d4dc">Toppen</header>',
    );
    const main = document.querySelector("main");
    for (let n = 1; n <= 30; n++) {
      main?.insertAdjacentHTML(
        "beforeend",
        `<p style="margin: 0; height: 60px"><a href="/${n}">Lenke ${n}</a></p>`,
      );
    }
  });
  const { walk, findings } = await walkPage(page, "/fixture", [obscuredHook("/fixture")]);
  expect(walk.stops.length).toBe(32);
  expect(findings).toEqual([]);
});

// Stress test B1: the points are the inner button's, and the hit test leaves
// out the host, which elementFromPoint returns for a point inside the root.
test("a component whose focus sits inside an open shadow root is obscured under the banner, after the compare", async ({
  page,
}) => {
  await open(page, "/focus/obscured/shadow");
  const { findings } = await walkPage(page, "/fixture", [
    compareHook("/fixture"),
    obscuredHook("/fixture"),
  ]);
  expect(findings.map((found) => [found.rule, found.target])).toEqual([["focus/obscured", "#ring"]]);
});

// Stress test B4: a partly covered stop is compared with the cover left out,
// so a missing indicator stays a finding nobody can list away as a cover.
test("a button partly under a fixed chat button is compared outside it: focus/faint naming the cover, never not-visible", async ({
  page,
}) => {
  await open(page, "/focus/not-visible/fail");
  // A 60 x 60 chat button fixed over the top left corner of #save.
  await page.evaluate(() => {
    const rect = document.querySelector("#save")?.getBoundingClientRect();
    if (!rect) return;
    document.body.insertAdjacentHTML(
      "beforeend",
      `<button id="chat" type="button" aria-label="Chat" style="position: fixed; left: ${rect.left - 30}px; top: ${rect.top - 30}px; width: 60px; height: 60px">?</button>`,
    );
  });
  const { findings } = await walkPage(page, "/fixture", [
    compareHook("/fixture"),
    obscuredHook("/fixture"),
  ]);
  expect(findings.map((found) => [found.rule, found.target])).toEqual([
    ["focus/faint", "#save"],
    ["focus/partly-obscured", "#save"],
  ]);
  expect(findings[0]?.message).toMatch(/^When this button takes focus, .* outside #chat/);
});
```

- [ ] **Step 5: Run the new tests to see them fail**

Run in `packages/a11y`: `npm test`
Expected: FAIL in `test/keyboard.test.ts`: `keyboardRules` returns the list without the two obscured rules.

Run in `packages/a11y`: `npm run test:e2e -- e2e/focus.spec.ts`
Expected: FAIL. The spec errors on the missing export `obscuredHook`.

- [ ] **Step 6: Read the cover in the page**

In `packages/a11y/src/inpage.ts`, add right above `export interface PageHelpers {`:

```ts
// What fixed or sticky content covers of the focused element, read at nine
// sample points.
export interface Cover {
  // How many of the nine points it covers.
  covered: number;
  // Every covered point is under content that hides what is beneath it.
  opaque: boolean;
  // selector() of the first fixed or sticky box that covers a point.
  by: string | null;
  // The boxes of the fixed or sticky boxes that cover a point, in whole
  // pixels rounded outward: the compare leaves them out of its count.
  areas: Box[];
}

```

add to `PageHelpers` after `nextInDomOrder(after: number): number | null;`:

```ts
  coverOf(): Cover;
```

inside `pageHelpers()`, right above its `return {`, add (write it with the Edit tool: it holds a regular expression):

```ts
  // How much a computed color lets through: the alpha after a slash, the
  // fourth part of rgba(), 0 for transparent, and 1 for anything else.
  function alphaOf(color: string): number {
    if (color === "transparent") return 0;
    const slash = color.match(/\/\s*([\d.]+)(%?)\s*\)$/);
    if (slash) return Number(slash[1]) / (slash[2] ? 100 : 1);
    const parts = color.match(/^rgba\(([^)]*)\)$/)?.[1]?.split(",") ?? [];
    return parts.length === 4 ? Number(parts[3]) : 1;
  }

  // The fixed or sticky box an element sits in: itself or its nearest
  // ancestor with that position. Null when there is none.
  function pinnedBox(el: Element): Element | null {
    for (let up: Element | null = el; up; up = up.parentElement) {
      const { position } = getComputedStyle(up);
      if (position === "fixed" || position === "sticky") return up;
    }
    return null;
  }

  // Whether the content from a covering element up to its fixed or sticky
  // box hides what is under it: a background color with alpha 1 on the way,
  // and an opacity of 1 all along. A see-through color, a backdrop blur and
  // a faded layer let the element show through (spike M4: 14 of 14 predicted
  // on ubuntu-latest). A background image alone does not count: a fade such
  // as linear-gradient(transparent, #fff) lets most of the element show, so
  // the WCAG label would be a guess (stress test B5).
  function hides(hit: Element, box: Element): boolean {
    let solid = false;
    for (let up: Element | null = hit; up; up = up.parentElement) {
      const style = getComputedStyle(up);
      if (Number(style.opacity) < 1) return false;
      if (alphaOf(style.backgroundColor) === 1) solid = true;
      if (up === box) break;
    }
    return solid;
  }

  // The nine sample points of the focused element (its corners 1 px in, the
  // midpoints of its edges, its center) read with elementFromPoint. A point
  // is covered when what is on top there is fixed or sticky content outside
  // the element's own fixed or sticky box: a header, a banner, a chat button.
  // The points are the element deepFocus() finds; the hit test sees the page
  // as the document does, where a point inside a shadow root hits its host,
  // so document.activeElement is what must not count as a cover (stress test
  // B1). Content that ignores the pointer (pointer-events: none) is not seen:
  // a known limit.
  function coverOf(): Cover {
    const none: Cover = { covered: 0, opaque: false, by: null, areas: [] };
    const top = document.activeElement;
    const el = deepFocus();
    if (!top || !el || top === document.body) return none;
    const box = boxOf(el);
    if (!box) return none;
    const xs = [box.x + 1, box.x + box.width / 2, box.x + box.width - 1];
    const ys = [box.y + 1, box.y + box.height / 2, box.y + box.height - 1];
    let covered = 0;
    let opaque = true;
    const pins: Element[] = [];
    for (const y of ys) {
      for (const x of xs) {
        const hit = document.elementFromPoint(x, y);
        if (!hit || hit === top || top.contains(hit) || hit === placed(top)) continue;
        const pin = pinnedBox(hit);
        if (!pin || pin.contains(top)) continue;
        covered++;
        if (!pins.includes(pin)) pins.push(pin);
        if (!hides(hit, pin)) opaque = false;
      }
    }
    const first = pins[0];
    if (covered === 0 || first === undefined) return none;
    const areas = pins.map((pin) => {
      const rect = pin.getBoundingClientRect();
      const x = Math.floor(rect.left);
      const y = Math.floor(rect.top);
      return { x, y, width: Math.ceil(rect.right) - x, height: Math.ceil(rect.bottom) - y };
    });
    return { covered, opaque, by: selector(first), areas };
  }
```

and add `coverOf,` to the returned object after `nextInDomOrder,`.

- [ ] **Step 7: Report the cover, and compare only what shows**

In `packages/a11y/src/checks/focus.ts`, replace the import from `../inpage.ts` with:

```ts
import { type Box, type Cover, restoreAfter } from "../inpage.ts";
```

add right above the comment `// The pixel compare at each stop: focused against blurred`:

```ts
// The sample points of the obscured read.
export const SAMPLES = 9;

// What fixed or sticky content covers of the focused element now.
async function coverNow(page: Page): Promise<Cover> {
  return page.evaluate(() => globalThis.__wardA11y.coverOf());
}

// Whether the cover hides the element: all nine points under content that
// hides what is beneath, which focus/obscured reports as WCAG 2.4.11. The
// captures would see only the cover, so such a stop is not compared.
export function hiddenBy(cover: Cover): boolean {
  return cover.covered === SAMPLES && cover.opaque;
}

```

replace `compareHook` and its comment with:

```ts
// The pixel compare at each stop: focused against blurred, in a clip around
// the element, widened when nothing changed. Under CHANGED_MIN, a text field
// is focus/caret-only, and anything else is focus/faint when some pixel of
// the viewport changes and focus/not-visible when none does. A stop that
// fixed or sticky content hides is left to focus/obscured: the captures
// would see the cover. A stop it covers in part is compared with the cover
// left out of the count (stress test B4), and when flagged it is
// focus/faint, never focus/not-visible: its indicator may lie under the
// cover, and "nothing shows" would be a WCAG claim the compare cannot make.
export function compareHook(where: string): StopHook {
  return async (page, stop) => {
    if (stop.kind !== "element" || stop.box === null) return [];
    const cover = await coverNow(page);
    if (hiddenBy(cover)) return [];
    const holes = cover.areas.map((outer) => ({ outer }));
    const near = await changedPixels(page, stop.box, MARGIN, holes);
    const margin = near === 0 ? WIDE_MARGIN : MARGIN;
    const count = near === 0 ? await changedPixels(page, stop.box, WIDE_MARGIN, holes) : near;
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
    if (cover.covered > 0) {
      const by = cover.by ?? "fixed content";
      return [
        finding(
          "focus/faint",
          where,
          stop.target,
          `When this ${stop.role} takes focus, ${nearby(count, margin)} outside ${by}, which is fixed or sticky and covers part of it, so its focus indicator is too faint, too far away or under ${by}. Use an outline of at least 2 px in a color that stands out, close to the element, and keep ${by} clear of focus.`,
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
```

and in `forcedColorsHook`, replace:

```ts
    if (stop.kind !== "element" || stop.box === null) return [];
    const edges = await edgesOf(page);
```

with:

```ts
    if (stop.kind !== "element" || stop.box === null) return [];
    const cover = await coverNow(page);
    if (hiddenBy(cover)) return [];
    const edges = await edgesOf(page);
```

and:

```ts
    const holes: Hole[] = edges.outline ? [] : [band];
```

with:

```ts
    // Fixed or sticky content over part of it is left out too.
    const holes: Hole[] = cover.areas.map((outer) => ({ outer }));
    if (!edges.outline) holes.push(band);
```

In `packages/a11y/src/checks/keyboard.ts`, replace the import from `./focus.ts` with:

```ts
import {
  compareHook,
  forcedColorsHook,
  hiddenBy,
  SAMPLES,
  withForcedColors,
} from "./focus.ts";
```

and add right above the comment `// The first stop Tab reached from the top of the page`:

```ts
// Fixed or sticky content over the focused element, read at nine points.
// All nine under a background color with alpha 1 is WCAG 2.4.11. Some of
// them, or all nine under a layer with no solid background color, is my
// house rule: 2.4.11 only asks that part of the element shows, and 2.4.12 is
// my bar.
export function obscuredHook(where: string): StopHook {
  return async (page, stop) => {
    if (stop.kind !== "element" || stop.box === null) return [];
    const cover = await page.evaluate(() => globalThis.__wardA11y.coverOf());
    if (cover.covered === 0) return [];
    const by = cover.by ?? "fixed content";
    const fix = `Set scroll-padding on the page as tall as ${by}, so the browser scrolls focus clear of it, or keep ${by} out of the way.`;
    if (hiddenBy(cover)) {
      return [
        finding(
          "focus/obscured",
          where,
          stop.target,
          `This ${stop.role} is hidden behind ${by}, which is fixed or sticky, when it has focus: all ${SAMPLES} points of it are under a solid background, so nobody can see where focus is. ${fix}`,
        ),
      ];
    }
    const how =
      cover.covered === SAMPLES
        ? `all ${SAMPLES} points of it are under a layer with no solid background color, which may let it show through`
        : `${cover.covered} of ${SAMPLES} points of it are covered`;
    return [
      finding(
        "focus/partly-obscured",
        where,
        stop.target,
        `This ${stop.role} is partly covered by ${by}, which is fixed or sticky, when it has focus: ${how}. ${fix}`,
      ),
    ];
  };
}

```

Replace:

```ts
// The rules of the pixel compare at each stop of the walk at 1280 px.
const COMPARE_RULES = ["focus/not-visible", "focus/faint", "focus/caret-only"];
```

with:

```ts
// The rules of the pixel compare and the obscured read at each stop.
const COMPARE_RULES = ["focus/not-visible", "focus/faint", "focus/caret-only"];
const OBSCURED_RULES = ["focus/obscured", "focus/partly-obscured"];
```

In `keyboardRules`, replace:

```ts
  const every = [...WALK_RULES, ...COMPARE_RULES];
```

with:

```ts
  const every = [...WALK_RULES, ...COMPARE_RULES, ...OBSCURED_RULES];
```

Replace the head of `checkKeyboard`, from its comment to its first line:

```ts
// The keyboard group. In every theme: the walk at 1280 px with the pixel
// compare at each stop. In the primary theme, after it: the skip-link probe,
// and a second walk at 1280 px in forced colors with the forced-colors
// compare, on the route loaded again when the page changed, whose own walk
// findings repeat the first walk's and are left out.
export async function checkKeyboard(page: Page, ctx: CheckContext): Promise<Finding[]> {
  const { walk, findings } = await walkPage(page, ctx.where, [compareHook(ctx.where)]);
```

with:

```ts
// The keyboard group. In every theme: the walk at 1280 px with the pixel
// compare and the obscured read at each stop. In the primary theme, after
// it: the skip-link probe, and a second walk at 1280 px in forced colors with
// the forced-colors compare, on the route loaded again when the page
// changed, whose own walk findings repeat the first walk's and are left out.
export async function checkKeyboard(page: Page, ctx: CheckContext): Promise<Finding[]> {
  const { walk, findings } = await walkPage(page, ctx.where, [
    compareHook(ctx.where),
    obscuredHook(ctx.where),
  ]);
```

- [ ] **Step 8: Run the focus tests to see them pass**

Run in `packages/a11y`: `npx biome check --write src/rules.ts src/inpage.ts src/checks/focus.ts src/checks/keyboard.ts e2e/focus.spec.ts test/keyboard.test.ts test/rules.test.ts` then `npm test` and `npm run test:e2e -- e2e/focus.spec.ts e2e/keyboard.spec.ts`
Expected: both pass. The focus spec is 40 tests.

To see the stress-test fixes guard their tests once, undo each in turn and run `npm run test:e2e -- e2e/focus.spec.ts` again, putting each back before the next:

- Take `if (hiddenBy(cover)) return [];` out of `compareHook` (the compare skip). Expected: the cookie-banner test fails with `focus/faint` on `#first` beside `focus/obscured`: with the banner left out, nothing of the link is left to compare.
- In `compareHook`, replace `const holes = cover.areas.map((outer) => ({ outer }));` with `const holes: Hole[] = [];` and take out the `if (cover.covered > 0) { ... }` block (B4). Expected: the chat-button test fails with `focus/not-visible` on `#save` in place of `focus/faint`.
- In `hides`, change `if (alphaOf(style.backgroundColor) === 1) solid = true;` to `if (alphaOf(style.backgroundColor) === 1 || style.backgroundImage !== "none") solid = true;` (B5). Expected: the opaque-rule test reads `true` for `image` and `fade`.
- In `hold` (focus.ts), replace `globalThis.__wardA11y.deepFocus()` with `document.activeElement` and take `if (hiddenBy(cover)) return [];` out of `compareHook` (B1 with the compare first). Expected: the shadow-root test gets no `focus/obscured`: the compare left focus on `<body>`, and the obscured read after it found nothing.

- [ ] **Step 9: Run every suite**

Run in `packages/a11y`: `npm run lint && npm run typecheck && npm test && npm run test:e2e && npm run test:a11y`
Expected: `npm test` is the previous count plus 1 (`test/rules.test.ts`; the `keyboardRules` test was replaced), all pass. `npm run test:e2e` is the previous count plus 11 (4 rule tests, 7 named ones). `npm run test:a11y` ends with the same `variants ok` count as before.

Then in the Ward root: `npm run lint && npm test`, both green with the same counts as before.

Run the invisible-character check from Global Constraints (this task touched `src/rules.ts` and `src/inpage.ts`) and expect no output.

- [ ] **Step 10: Commit**

```bash
git add packages/a11y/src/rules.ts packages/a11y/src/inpage.ts packages/a11y/src/checks/focus.ts packages/a11y/src/checks/keyboard.ts packages/a11y/e2e/focus.spec.ts packages/a11y/test/keyboard.test.ts packages/a11y/test/rules.test.ts packages/a11y/fixtures/site/focus/obscured packages/a11y/fixtures/site/focus/partly-obscured
git commit -m "Add focus/obscured and focus/partly-obscured from nine elementFromPoint samples and the cover's background color, leave a hidden stop out of the pixel compare, and compare a partly covered one outside the cover"
```

---

### Task 10: The walk at 320 px, one finding across widths, the resize list, the settle chain

In the primary theme the keyboard group ends with a walk at 320 px (call 1): every walk rule and the obscured read, no pixel compare, inside `atViewport`, which puts back the size it found. A finding with the same rule and target at both widths is one finding whose message ends "(at 1280 px and at 320 px)"; one at 320 px only ends "(at 320 px)". The rules per theme need no change: Tasks 6 to 9 listed each rule in the theme where it runs.

Every walk starts on the page as it loads (stress test A3): before the walk at 320 px, as before the forced-colors walk (Task 8), the group calls `ctx.reload` when the page changed on purpose, so a cookie dialog the earlier walks closed is walked at 320 px too.

The keyboard group now resizes the page before layout does, so the route test keeps a list of resizes instead of one. `Check.resizes` holds the widths each group resizes to, and the route test records the tab stops around a group only in the primary theme, where both groups resize. `assertStillReady` names the first group whose count moved across its resize, with its widths, and names content that was still loading as the other cause, with the ready advice (the ward#79 Review item: the resize was blamed for a change a late fetch made). The consumer variant `resize-sticks` now blames the keyboard group at 320 px, which comes first.

The keyboard group counts the tab stops around its own resize and hands the pair to the route test in `ctx.resized` (stress test B7). Counted around the whole group, the pair would mix in what the walks changed on purpose, and a group that changed the page recorded no resize at all: on a site with a cookie dialog at load, every route lost the check that a menu comes back from its narrow form. The pair is recorded also when the group changed the page and the route is loaded again after it. When the walk at 320 px itself changed the page (an escape key closed the dialog again), its counts mix the two as well, so the group loads the route once more and counts around a resize to 320 px with no walk. That costs a load and two settles, only on such a page. The consumer variant `modal-resize-sticks` pins it: the dialog of `modal-at-load` over the header of `resize-sticks` must still name the keyboard group's resize.

A time budget stops the group with a cause (stress test B2, my call 14.12). The route test hands the group its start and its timeout in `ctx.budget`. Before the hooks of every stop, in every walk, `budgetHook` compares the time spent with the timeout less `TIME_MARGIN` (15 s, room for layout, forms and the report: Plan 2's slowest route test took 9.1 s on ubuntu-latest), and past it throws `suite/walk-limit` naming the route, the stops the walk reached and the seconds spent. A long page whose stops show no focus takes up to three capture pairs a stop in the first walk and two in the forced-colors one, and it would otherwise end in Playwright's "Test timeout of 120000ms exceeded", which names no cause. Task 11 measures such a page once on Linux.

The settle chain (Probed while writing): every step that puts the page back settled, even when the next step changed the page again and settled itself. The walks and the skip-link probe now put back focus and the scroll and leave the settle to the step after them: `withForcedColors` settles after it turns forced colors on and off, `atViewport` after each resize, and in a theme that is not primary the group settles once after its one walk. `checkLayout` goes from 320 px straight to 640 x 360 inside one `atViewport`. On four fixture pages the keyboard group went from 7 or 8 settles to 4 and layout from 6 to 5.

**Files:**
- Modify: `packages/a11y/src/checks/keyboard.ts` (`mergeWidths`, `TIME_MARGIN`, `budgetHook`, the walk at 320 px, the reload before it, the count around its resize, no settle in `walkPage` and `skipLinkFindings`), `packages/a11y/src/checks/types.ts` (`resized`, `budget`), `packages/a11y/src/checks/layout.ts` (one `atViewport` for 320 and 640 px), `packages/a11y/src/route.ts` (`Check.resizes`, `Resize`, `assertStillReady`, the loop, the budget), `packages/a11y/fixtures/variants.mjs` (`resize-sticks`, `modal-resize-sticks`)
- Test: `packages/a11y/test/keyboard.test.ts`, `packages/a11y/e2e/keyboard.spec.ts`, `packages/a11y/e2e/ready.spec.ts`

**Interfaces:**
- Consumes: everything Task 9 produced; `atViewport`, `NARROW`, `ZOOM` and `settle` from `src/checks/layout.ts`; `changedBy`, `markChanged`, `freshPage` and `stillHelped` in `src/checks/keyboard.ts` (Task 8); `readPage` and `pageState`, which `src/checks/keyboard.ts` imports since Task 6; `CheckContext.reload` and the route test's `load()` and `reload` (Task 4).
- Produces, in `src/checks/types.ts`: `CheckContext.resized?: { before: number; after: number }`, set by the keyboard group in the primary theme (stress test B7); `CheckContext.budget?: { started: number; timeout: number }`, set by the route test when the test has a timeout (stress test B2).
- Produces, from `src/checks/keyboard.ts`: `mergeWidths(wide: Finding[], narrow: Finding[]): Finding[]`; `TIME_MARGIN = 15_000`; `budgetHook(where: string, budget: { started: number; timeout: number }, now?: () => number): StopHook`, which throws `RunError("suite/walk-limit", ...)` once the time spent passes the timeout less `TIME_MARGIN`; `checkKeyboard` puts `budgetHook` first on every walk when `ctx.budget` is set, and in the primary theme runs, in this order, the walk at 1280 px with `[compareHook, obscuredHook]`, the skip-link probe, the forced-colors walk, and `atViewport(page, NARROW, ...)` with the walk and `[obscuredHook]`, each walk after the first on the route loaded again when the page changed; it sets `ctx.resized` from the tab stops around that resize and returns the merged findings with the page at the size it found. `walkPage` and `skipLinkFindings` do not settle.
- Produces, in `src/route.ts`: `Check.resizes?: readonly number[]`; `export interface Resize { group: string; widths: readonly number[]; before: number; after: number }`; `assertStillReady(page, stops, route, hasReady = false, resizes: readonly Resize[] = [])`; the keyboard entry `{ name: "keyboard", everyTheme: true, resizes: [NARROW.width], rules: keyboardRules, run: checkKeyboard }` and the layout entry with `resizes: [NARROW.width, ZOOM.width]`; a resize is recorded for each group that resized in the primary theme, from `ctx.resized` when the group set it and from the counts around the group otherwise, also when the group changed the page.
- New consumer variant `modal-resize-sticks`. No new rule id.

- [ ] **Step 1: Write the tests**

In `packages/a11y/test/keyboard.test.ts`, add `budgetHook`, `mergeWidths` and `TIME_MARGIN` to the names the import from `../src/checks/keyboard.ts` lists. Add them to the list Tasks 3 to 5 left there rather than replace it; Biome sorts them when Step 6 runs it. Add this import after the import from `../src/inpage.ts`:

```ts
import { finding, RunError } from "../src/rules.ts";
```

and append:

```ts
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
  await assert.rejects(budgetHook("/a", budget, () => last + 1)(null as never, stop(40)), (error) => {
    assert.ok(error instanceof RunError);
    assert.equal(error.rule, "suite/walk-limit");
    assert.match(
      error.message,
      /^suite\/walk-limit: \/a: the keyboard check had walked 40 stops in this pass after 105\.0 s/,
    );
    return true;
  });
});
```

Append to `packages/a11y/e2e/keyboard.spec.ts` (Write or Edit tool: it holds regular expressions):

```ts

test("a trap at 1280 px and at 320 px is one finding that names both widths", async ({ page }) => {
  await open(page, "/keyboard/trap/fail");
  const findings = await checkKeyboard(page, ctx());
  expect(findings.map((found) => [found.rule, found.target])).toEqual([
    ["keyboard/trap", "#editor"],
  ]);
  expect(findings[0]?.message).toMatch(/ \(at 1280 px and at 320 px\)$/);
});

test("fixed content that covers a stop at 320 px only is a finding that names that width", async ({
  page,
}) => {
  await open(page, "/focus/not-visible/pass");
  // A bar that shows on narrow screens only, over the top of the page.
  await page.evaluate(() => {
    document.head.insertAdjacentHTML(
      "beforeend",
      "<style>#bar { display: none; position: fixed; inset: 0 0 auto 0; height: 200px; background: #000; } @media (max-width: 767px) { #bar { display: block; } }</style>",
    );
    document.body.insertAdjacentHTML("beforeend", '<div id="bar">Meny</div>');
  });
  const findings = await checkKeyboard(page, ctx());
  expect(findings.map((found) => [found.rule, found.target])).toEqual([
    ["focus/obscured", "#save"],
    ["focus/obscured", "#guide"],
  ]);
  for (const found of findings) expect(found.message).toMatch(/ \(at 320 px\)$/);
  // The walk at 320 px runs in the primary theme only, and the size is back.
  expect(await checkKeyboard(page, { ...ctx(), primary: false })).toEqual([]);
  expect(page.viewportSize()).toEqual({ width: 1280, height: 720 });
});
```

In `packages/a11y/e2e/ready.spec.ts` (Write or Edit tool), replace the two tests "tab stops that change only across the layout resize name the resize, not the ready selector" and "tab stops that change only after the layout group keep the ready advice" with:

```ts
test("tab stops that change only across a resize name that group and its widths, and late content as the other cause", async ({
  page,
}) => {
  await page.goto("/");
  const stops = await waitUntilReady(page);
  await page.evaluate(() => {
    document.querySelector("main")?.insertAdjacentHTML("beforeend", '<a href="/">Sen lenke</a>');
  });
  const layout = { group: "layout", widths: [320, 640], before: stops, after: stops + 1 };
  const failure = await assertStillReady(page, stops, "/", false, [layout]).catch(
    (error: Error) => error,
  );
  expect((failure as Error).message).toMatch(
    /^suite\/not-ready: \/ had \d+ tab stops before the layout check resized it to 320 and 640 px and \d+ after it put the size back, so the page did not return to its tab stops\./,
  );
  expect((failure as Error).message).toMatch(
    /If content that was still loading landed meanwhile instead: Add a ready selector for this route/,
  );
  // A count that had already moved before the resize keeps the ready advice alone.
  await expect(
    assertStillReady(page, stops, "/", false, [{ ...layout, before: stops + 1, after: stops + 1 }]),
  ).rejects.toThrow(/when its checks started and \d+ when they ended/);
});

test("the first group whose count moved across its resize is the one named", async ({ page }) => {
  await page.goto("/");
  const stops = await waitUntilReady(page);
  await page.evaluate(() => {
    document.querySelector("main")?.insertAdjacentHTML("beforeend", '<a href="/">Sen lenke</a>');
  });
  const keyboard = { group: "keyboard", widths: [320], before: stops, after: stops + 1 };
  const layout = { group: "layout", widths: [320, 640], before: stops + 1, after: stops + 1 };
  await expect(assertStillReady(page, stops, "/", true, [keyboard, layout])).rejects.toThrow(
    /before the keyboard check resized it to 320 px and \d+ after it put the size back.*it needs a selector that appears later/,
  );
});

test("tab stops that change only after the layout group keep the ready advice", async ({
  page,
}) => {
  await page.goto("/");
  const stops = await waitUntilReady(page);
  // The count held across the resize, then moved before the last count.
  await page.evaluate(() => {
    document.querySelector("main")?.insertAdjacentHTML("beforeend", '<a href="/">Sen lenke</a>');
  });
  await expect(
    assertStillReady(page, stops, "/", false, [
      { group: "layout", widths: [320, 640], before: stops, after: stops },
    ]),
  ).rejects.toThrow(
    /had \d+ tab stops when its checks started and \d+ when they ended.*Add a ready selector/,
  );
});
```

In `packages/a11y/fixtures/variants.mjs` (Edit tool: it holds regular expressions), add this page right below `RESIZE_STICKS`:

```js
// The cookie dialog of MODAL_AT_LOAD over the header of RESIZE_STICKS
// (stress test B7). Every walk closes the dialog with Escape, so the route is
// loaded again after each one, and the keyboard group's own count around its
// resize must still name the header that stays in its narrow form.
const MODAL_RESIZE_STICKS = page({
  title: "Forside",
  head: `${THEME}<style>header a, header button { display: inline-block; min-width: 44px; min-height: 44px; }</style>`,
  body: `<header id="top"><a href="/">Forside</a> <a href="/about">Om</a> <a href="/en/">English</a></header>
    <div id="consent" role="dialog" aria-modal="true" aria-labelledby="consent-title" style="position: fixed; inset: auto 0 0 0; padding: 16px; background: #000; color: #fff">
      <p id="consent-title">Vi bruker informasjonskapsler.</p>
      <button type="button" style="min-width: 44px; min-height: 44px">Godta</button>
      <button type="button" style="min-width: 44px; min-height: 44px">Avvis</button>
    </div>
    <main><h1>Forside</h1><p>Tekst.</p></main>
    <script>
      matchMedia("(max-width: 767px)").addEventListener("change", (event) => {
        if (event.matches) document.querySelector("#top").innerHTML = '<button type="button">Meny</button>';
      });
      const consent = document.querySelector("#consent");
      const choices = [...consent.querySelectorAll("button")];
      choices[0].focus();
      consent.addEventListener("keydown", (event) => {
        if (event.key === "Escape") {
          consent.remove();
          return;
        }
        if (event.key !== "Tab") return;
        event.preventDefault();
        const at = choices.indexOf(document.activeElement);
        const step = event.shiftKey ? -1 : 1;
        choices[(at + step + choices.length) % choices.length].focus();
      });
    </script>`,
});
```

add this entry as the last element of `VARIANTS`:

```js
  {
    // 5 tab stops at load: the header's three links and the dialog's two
    // buttons. After the resize the header holds one button: 3.
    name: "modal-resize-sticks",
    files: { "site/index.html": MODAL_RESIZE_STICKS },
    exit: 1,
    output: [
      /suite\/not-ready: \/ had 5 tab stops before the keyboard check resized it to 320 px and 3 after it put the size back/,
    ],
    absent: [/when its checks started/, /before the layout check/, /keyboard\/trap/],
  },
```

replace the comment above `RESIZE_STICKS`:

```js
// A header that swaps its links for a menu button the first time the screen
// is narrow and never swaps back. The layout checks resize the page and put
// the size back, and the route ends with fewer tab stops than it started
// with. That is the resize, not a page that was still loading.
```

with:

```js
// A header that swaps its links for a menu button the first time the screen
// is narrow and never swaps back. The keyboard walk at 320 px is the first
// resize, and the route ends with fewer tab stops than it started with. That
// is the keyboard group's resize, not a page that was still loading.
```

and in the `resize-sticks` entry replace:

```js
      /suite\/not-ready: \/ had 3 tab stops before the package resized it to 320 and 640 px and 1 after it put the size back/,
    ],
    absent: [/Add a ready selector/],
```

with:

```js
      /suite\/not-ready: \/ had 3 tab stops before the keyboard check resized it to 320 px and 1 after it put the size back/,
    ],
    absent: [/when its checks started/, /before the layout check/],
```

- [ ] **Step 2: Run the new tests to see them fail**

Run in `packages/a11y`: `npm test`
Expected: FAIL. `test/keyboard.test.ts` cannot load: `../src/checks/keyboard.ts` does not provide an export named `budgetHook`, `mergeWidths` or `TIME_MARGIN` (whichever the import lists first).

Run in `packages/a11y`: `npm run test:e2e -- e2e/keyboard.spec.ts e2e/ready.spec.ts`
Expected: FAIL, 4 tests. In `e2e/keyboard.spec.ts` the trap's message has no "(at 1280 px and at 320 px)", and the bar that shows at 320 px only is never seen. In `e2e/ready.spec.ts` the old `assertStillReady` reads the list as no resize and gives the late-loading message, so both new resize tests fail; the test that keeps the ready advice passes already.

- [ ] **Step 3: Walk at 320 px, count around its resize, merge the widths, and keep to the time budget**

In `packages/a11y/src/checks/types.ts`, add right below `reload?: () => Promise<void>;`:

```ts
  // Set by the keyboard group in the primary theme: the tab stops right
  // before and right after its resize to 320 px, on a page no walk changed on
  // purpose in between. The route test names that resize with them, also
  // when the group changed the page and the route is loaded again after it
  // (stress test B7).
  resized?: { before: number; after: number };
  // Set by the route test when it has a timeout: when it started
  // (Date.now()) and the timeout in ms. The keyboard group stops with a cause
  // before that runs out (stress test B2).
  budget?: { started: number; timeout: number };
```

In `packages/a11y/src/checks/keyboard.ts`, replace the import from `./layout.ts` with:

```ts
import { atViewport, NARROW, settle, VIEWPORT } from "./layout.ts";
```

Add right above the comment `// Whether a walk pressed a key other than Tab`:

```ts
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
// reached and the seconds spent. A run error cannot be listed in the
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
        `${where}: the keyboard check had walked ${plural(stop.index, "stop")} in this pass after ${(spent / 1000).toFixed(1)} s, which leaves less than ${TIME_MARGIN / 1000} s of the ${budget.timeout / 1000} s test timeout for the checks after it, so it stopped here. A stop that shows no focus takes two or three more pairs of captures than one that does: give links and buttons a :focus-visible outline, or split a page this long.`,
      ),
    );
  };
}

// The tab stops of the page now.
async function stopsNow(page: Page): Promise<number> {
  return (await readPage(page, pageState)).stops;
}

// The tab stops right before and right after the resize to 320 px, from
// before, counted before the walk there, and the count now. When that walk
// changed the page on purpose (an escape key closed a dialog), the two mix
// its change with the resize's, so the route is loaded again and resized to
// 320 px and back once more with no walk (stress test B7). A test that calls
// the group directly sets no reload, and the resize runs on the page as it is.
async function resizeCounts(
  page: Page,
  ctx: CheckContext,
  narrow: Walk,
  before: number,
): Promise<{ before: number; after: number }> {
  if (!changedBy(narrow)) return { before, after: await stopsNow(page) };
  await ctx.reload?.();
  const again = await stopsNow(page);
  await atViewport(page, NARROW, async () => undefined);
  return { before: again, after: await stopsNow(page) };
}

```

Replace `checkKeyboard` and its comment:

```ts
// The keyboard group. In every theme: the walk at 1280 px with the pixel
// compare and the obscured read at each stop. In the primary theme, after
// it: the skip-link probe, and a second walk at 1280 px in forced colors with
// the forced-colors compare, on the route loaded again when the page
// changed, whose own walk findings repeat the first walk's and are left out.
export async function checkKeyboard(page: Page, ctx: CheckContext): Promise<Finding[]> {
  const { walk, findings } = await walkPage(page, ctx.where, [
    compareHook(ctx.where),
    obscuredHook(ctx.where),
  ]);
  markChanged(walk, ctx);
  logJumps(walk, ctx.where);
  const wide = [...oncePerElement(findings), ...walkFindings(walk, ctx.where)];
  if (!ctx.primary) return wide;
  const skip = await skipLinkFindings(page, walk, ctx);
  if (!(await stillHelped(page))) return [...wide, ...skip];
  await freshPage(ctx);
  const forced = await withForcedColors(page, () =>
    walkPage(page, ctx.where, [forcedColorsHook(ctx.where)]),
  );
  markChanged(forced.walk, ctx);
  return mergePasses(
    [...wide, ...skip],
    oncePerElement(forced.findings),
    "(with and without forced colors)",
  );
}
```

with:

```ts
// The keyboard group. In every theme: the walk at 1280 px with the pixel
// compare and the obscured read at each stop. In the primary theme, after
// it: the skip-link probe; a second walk at 1280 px in forced colors with the
// forced-colors compare, whose own walk findings repeat the first walk's and
// are left out; and a walk at 320 px with every walk rule and the obscured
// read, but no pixel compare, whose resize the group counts around itself
// for the route test. Each walk after the first starts on the route loaded
// again when the page changed on purpose, and with a budget every walk
// stops with a cause before the test runs out of time. The page is back at
// the size it had when this returns. It settles once per change of the
// page, not once per pass: withForcedColors() settles after it turns forced
// colors on and off, and atViewport() after each resize, so the walks and
// the skip-link probe put back focus and the scroll and leave the settle to
// the step after them.
export async function checkKeyboard(page: Page, ctx: CheckContext): Promise<Finding[]> {
  const guard = ctx.budget ? [budgetHook(ctx.where, ctx.budget)] : [];
  const { walk, findings } = await walkPage(page, ctx.where, [
    ...guard,
    compareHook(ctx.where),
    obscuredHook(ctx.where),
  ]);
  markChanged(walk, ctx);
  logJumps(walk, ctx.where);
  const wide = [...oncePerElement(findings), ...walkFindings(walk, ctx.where)];
  if (!ctx.primary) {
    // The one settle after the walk put back focus and the scroll.
    await settle(page);
    return wide;
  }
  const skip = await skipLinkFindings(page, walk, ctx);
  if (!(await stillHelped(page))) return [...wide, ...skip];
  await freshPage(ctx);
  const forced = await withForcedColors(page, () =>
    walkPage(page, ctx.where, [...guard, forcedColorsHook(ctx.where)]),
  );
  markChanged(forced.walk, ctx);
  await freshPage(ctx);
  const before = await stopsNow(page);
  const narrow = await atViewport(page, NARROW, () =>
    walkPage(page, ctx.where, [...guard, obscuredHook(ctx.where)]),
  );
  markChanged(narrow.walk, ctx);
  ctx.resized = await resizeCounts(page, ctx, narrow.walk, before);
  return mergeWidths(
    mergePasses(
      [...wide, ...skip],
      oncePerElement(forced.findings),
      "(with and without forced colors)",
    ),
    [...oncePerElement(narrow.findings), ...walkFindings(narrow.walk, ctx.where)],
  );
}
```

The budget hook comes first in each list, so a stop past the budget takes no capture. `resizeCounts` calls `ctx.reload`, which clears `ctx.changedPage`: the page it leaves is the route as it loads, resized and back, so the route test has no reason to load it again before layout.

- [ ] **Step 4: Settle once per change of the page**

In `packages/a11y/src/checks/keyboard.ts`, replace the comment above `walkPage`:

```ts
// Walks the page with the Tab key from where focus is now, or from the top
// when nothing has focus. Puts back the scroll position it found and leaves
// no element focused. Throws suite/walk-limit after WALK_LIMIT presses.
```

with:

```ts
// Walks the page with the Tab key from where focus is now, or from the top
// when nothing has focus. Puts back the scroll position it found and leaves
// no element focused. Throws suite/walk-limit after WALK_LIMIT presses. It
// does not settle: the keyboard group settles once after its last pass.
```

and in `walkPage`'s restore, remove the line `      await settle(page);` right after `        { left: x, top: y },` and `      );`.

In the comment above `skipLinkFindings`, replace:

```ts
// A hash router that reads every hash as a route still sees the #id once,
// on Enter: a known limit.
```

with:

```ts
// A hash router that reads every hash as a route still sees the #id once,
// on Enter: a known limit. It does not settle: the forced-colors walk comes
// next, after a reload when the page changed, and settles first.
```

and in its restore, remove the line `      await settle(page);` right after `      }, before);`.

In `packages/a11y/src/checks/layout.ts`, in `checkLayout`, replace:

```ts
  const narrow = await atViewport(page, NARROW, async () => ({
    facts: await page.evaluate(() => {
      const helpers = globalThis.__wardA11y;
      return { clips: helpers.clippedNow(), ...helpers.overflowRoots() };
    }),
    targets: await page.evaluate(measureTargets),
    overlaps: await page.evaluate(findOverlaps),
  }));
  const zoomed = await atViewport(page, ZOOM, read);
```

with:

```ts
  // From 320 px straight to 640 x 360 and back to the size the page had, so
  // the page settles at 1280 px once and not between the two reads.
  const { narrow, zoomed } = await atViewport(page, NARROW, async () => {
    const narrow = {
      facts: await page.evaluate(() => {
        const helpers = globalThis.__wardA11y;
        return { clips: helpers.clippedNow(), ...helpers.overflowRoots() };
      }),
      targets: await page.evaluate(measureTargets),
      overlaps: await page.evaluate(findOverlaps),
    };
    await page.setViewportSize(ZOOM);
    await settle(page);
    return { narrow, zoomed: await read() };
  });
```

- [ ] **Step 5: Keep a list of resizes in the route test**

In `packages/a11y/src/route.ts`, replace the import from `./checks/layout.ts` with:

```ts
import { checkLayout, NARROW, ZOOM } from "./checks/layout.ts";
```

In the `Check` interface, replace:

```ts
  // True for a group that resizes the page and puts the size back. The route
  // test counts its tab stops right before it, so a page that does not come
  // back from the resize is told apart from a page that was still loading.
  resizes?: boolean;
```

with:

```ts
  // The widths a group resizes the page to and puts the size back from, in
  // the primary theme (the only theme where either group resizes). The route
  // test counts its tab stops right before and after it, so a page that does
  // not come back from a resize is told apart from a page that was still
  // loading.
  resizes?: readonly number[];
```

In `CHECKS`, replace the keyboard and layout entries:

```ts
  { name: "keyboard", everyTheme: true, rules: keyboardRules, run: checkKeyboard },
  { name: "layout", everyTheme: false, resizes: true, run: checkLayout },
```

with:

```ts
  {
    name: "keyboard",
    everyTheme: true,
    resizes: [NARROW.width],
    rules: keyboardRules,
    run: checkKeyboard,
  },
  {
    name: "layout",
    everyTheme: false,
    resizes: [NARROW.width, ZOOM.width],
    run: checkLayout,
  },
```

Replace from the comment `// One Varde route showed 23 tab stops` down to the line before `assertStillReady`'s last `throw new RunError(`:

```ts
// One Varde route showed 23 tab stops when it hydrated and 118 once its data
// arrived, and two reads during that fetch both said 23. So the stops are
// counted once more when the checks are done. resize holds the counts right
// before and right after the layout checks resized the page and put it back:
// when the start still held before and the count moved across them, the
// change came with the resize, and a ready selector would not help. A change
// that first shows after them keeps the ready advice.
export async function assertStillReady(
  page: Page,
  stops: number,
  route: string,
  hasReady = false,
  resize?: { before: number; after: number },
): Promise<void> {
  const now = (await readPage(page, pageState)).stops;
  if (now === stops) return;
  if (resize !== undefined && resize.before === stops && resize.after !== resize.before) {
    throw new RunError(
      "suite/not-ready",
      `${oneLine(route)} had ${stops} tab stops before the package resized it to 320 and 640 px and ${resize.after} after it put the size back, so the page did not return to its tab stops. Check what the page changes on a resize and does not change back, such as a menu that stays in its narrow form.`,
    );
  }
  const advice = hasReady
    ? "The ready selector for this route appeared before the page finished changing, so it needs a selector that appears later."
    : "Add a ready selector for this route in playwright.a11y.config.ts.";
```

with:

```ts
// The tab stops right before and right after a group that resized the page
// and put the size back, with the widths it resized to.
export interface Resize {
  group: string;
  widths: readonly number[];
  before: number;
  after: number;
}

// One Varde route showed 23 tab stops when it hydrated and 118 once its data
// arrived, and two reads during that fetch both said 23. So the stops are
// counted once more when the checks are done. resizes holds the counts
// around each group that resized the page, in the order they ran. The first
// one whose count moved across it is named when the count still held at its
// start: the change came with that resize, or with content that was still
// loading and landed while it ran, and the message names both. A change that
// first shows outside every resize keeps the ready advice alone.
export async function assertStillReady(
  page: Page,
  stops: number,
  route: string,
  hasReady = false,
  resizes: readonly Resize[] = [],
): Promise<void> {
  const now = (await readPage(page, pageState)).stops;
  if (now === stops) return;
  const advice = hasReady
    ? "The ready selector for this route appeared before the page finished changing, so it needs a selector that appears later."
    : "Add a ready selector for this route in playwright.a11y.config.ts.";
  const moved = resizes.find((one) => one.after !== one.before);
  if (moved !== undefined && moved.before === stops) {
    throw new RunError(
      "suite/not-ready",
      `${oneLine(route)} had ${stops} tab stops before the ${moved.group} check resized it to ${moved.widths.join(" and ")} px and ${moved.after} after it put the size back, so the page did not return to its tab stops. Check what the page changes on a resize and does not change back, such as a menu that stays in its narrow form. If content that was still loading landed meanwhile instead: ${advice}`,
    );
  }
```

In `checkRoute`, replace:

```ts
  let resize: { before: number; after: number } | undefined;
```

with:

```ts
  const resized: Resize[] = [];
```

replace both calls `assertStillReady(page, stops, route, hasReady, resize)` with `assertStillReady(page, stops, route, hasReady, resized)`, replace:

```ts
      const before = check.resizes ? (await readPage(page, pageState)).stops : undefined;
```

with:

```ts
      const widths = meta.primary ? (check.resizes ?? []) : [];
      const before = widths.length > 0 ? (await readPage(page, pageState)).stops : undefined;
```

and replace:

```ts
      if (before !== undefined) resize = { before, after: (await readPage(page, pageState)).stops };
      if (ctx.changedPage) await reload();
```

with:

```ts
      // The tab stops around a group that resized the page. The keyboard
      // group counts around its own resize and hands the pair over, since
      // its walks may change the page on purpose (stress test B7); for
      // layout the counts around the whole group are the pair. The pair is
      // kept also when the group changed the page and the route is loaded
      // again below: a page that does not come back from the resize must
      // still be named.
      if (before !== undefined) {
        const pair = ctx.resized ?? { before, after: (await readPage(page, pageState)).stops };
        resized.push({ group: check.name, widths, ...pair });
      }
      if (ctx.changedPage) await reload();
```

and right below the new `const before = ...` line, add:

```ts
      ctx.resized = undefined;
```

At the top of `checkRoute`, right below `const options = getRunOptions();`, add:

```ts
  // When the route test started, for the keyboard group's time budget.
  const started = Date.now();
```

and replace the `ctx` line:

```ts
  const ctx: CheckContext = { where, lang, theme: meta.theme, primary: meta.primary, reload };
```

with:

```ts
  const ctx: CheckContext = {
    where,
    lang,
    theme: meta.theme,
    primary: meta.primary,
    reload,
    // The test's timeout less what the fixtures took before this line is
    // what the checks have; TIME_MARGIN covers both that and the groups
    // after the keyboard group.
    ...(testInfo.timeout > 0 ? { budget: { started, timeout: testInfo.timeout } } : {}),
  };
```

- [ ] **Step 6: Run the tests to see them pass**

Run in `packages/a11y`: `npx biome check --write src/route.ts src/checks/types.ts src/checks/keyboard.ts src/checks/layout.ts fixtures/variants.mjs e2e/keyboard.spec.ts e2e/ready.spec.ts test/keyboard.test.ts` then `npm test` and `npm run test:e2e`
Expected: both pass. The e2e run is faster than after Task 9 even with the three new tests (on Windows 42.2 s before, 36.0 s after).

Run: `npm run test:a11y -- resize-sticks responsive-header responsive-debounced modal-at-load modal-resize-sticks`
Expected: `5 variants ok`. `resize-sticks` names the keyboard check at 320 px; the two responsive headers come back from both resizes; `modal-at-load` passes, since its walk at 320 px closed the dialog and the group counted 3 and 3 around a resize with no walk; `modal-resize-sticks` names the keyboard check's resize with 5 and 3.

To see the second count guard `modal-resize-sticks` once, change `if (!changedBy(narrow))` in `resizeCounts` to `if (true)` and run `npm run test:a11y -- modal-resize-sticks` again. Expected: `FAIL modal-resize-sticks`, its output tail holding `had 5 tab stops before the keyboard check resized it to 320 px and 1 after it put the size back`: the walk's Escape closed the dialog between the two counts, so the pair blames the resize for two buttons it did not take. Put the line back.

- [ ] **Step 7: Run every suite**

Run in `packages/a11y`: `npm run lint && npm run typecheck && npm test && npm run test:e2e && npm run test:a11y`
Expected: `npm test` is the previous count plus 2 (`test/keyboard.test.ts`), all pass. `npm run test:e2e` is the previous count plus 3 (2 in `e2e/keyboard.spec.ts`; in `e2e/ready.spec.ts` two tests replaced by three). `npm run test:a11y` ends with the previous `variants ok` count plus 1 (`modal-resize-sticks`).

Then in the Ward root: `npm run lint && npm test`, both green with the same counts as before.

- [ ] **Step 8: Commit**

```bash
git add packages/a11y/src/route.ts packages/a11y/src/checks/types.ts packages/a11y/src/checks/keyboard.ts packages/a11y/src/checks/layout.ts packages/a11y/fixtures/variants.mjs packages/a11y/e2e/keyboard.spec.ts packages/a11y/e2e/ready.spec.ts packages/a11y/test/keyboard.test.ts
git commit -m "Walk at 320 px in the primary theme on the route as it loads, with one finding across both widths, count the tab stops around the keyboard group's own resize, stop the walks with a cause before the test times out, name the group and its widths when a resize moves the tab stops, and settle once per change of the page"
```

---

### Task 11: The consumer fixture, the Linux run, the spec lines

Tasks 3 to 10 built the keyboard group and wired it into every route test. This task proves it on the real path a repo runs (the packed tarball, `defineSuite`, the baseline compare, the exit code), measures the whole node job on `ubuntu-latest` against call 12, and brings the spec in line with what the spike measured and what I decided while writing this plan.

It also measures once the case the spike did not (stress test B2, my call 14.12): a page of 450 links with no focus style, every stop flagged, in the primary theme. Each such stop takes three capture pairs in the first walk and two in the forced-colors one, and the spike's Varde routes had no such page. A temporary consumer variant, `many-unstyled`, runs once on `ubuntu-latest` with the package config's `trace: "retain-on-failure"` (M5 ran without a trace) and is removed again; Ward's CI keeps no variant that long. Its slowest-test line over 100 s, or the budget guard ending it, means call 12 applies. The timing item leaves the spec's "Not proven yet" only after that run.

Probed 14.12.2026 on Windows with Playwright 1.65.2's headless shell: the consumer site's link, with no focus style of its own, changes 392 changed pixels (light) and 596 (dark) between the focused and the blurred capture in an 8 px clip, the same with `forcedColors: "active"`. That is far above `CHANGED_MIN`, so the consumer site is expected to stay clean under the keyboard group as it is.

**Files:**
- Modify: `packages/a11y/fixtures/variants.mjs` (three variants, the `WALK_LIMIT` import; `many-unstyled` for one run, removed again in Step 9)
- Modify: `packages/a11y/scripts/consumer.mjs` (each variant's slowest test on its result line)
- Modify: `packages/a11y/test/meta.test.ts` (the walk-limit guard)
- Modify, only if Step 1 goes red: `packages/a11y/fixtures/consumer/site/index.html`, `site/about/index.html`, `site/en/index.html`, `site/en/about.html`, and `THEME` in `packages/a11y/fixtures/variants.mjs`
- Modify: `docs/specs/2026-12-01-a11y-package-design.md` (the Limits paragraph, § Keyboard, § Not proven yet)

**Interfaces:**
- Consumes: `WALK_LIMIT` from `src/checks/keyboard.ts` (3); the `keyboard` entry in `CHECKS` (3, with the function form of `rules`; `resizes` from 10); `runCheck` passing a `RunError` through (3); the rule ids `keyboard/trap` (4), `focus/not-visible` (7), `focus/forced-colors` (8); `mergeWidths` and its "(at 1280 px and at 320 px)" message, and the time budget that ends a walk as `suite/walk-limit` (10); the `GUARDS` list in `test/meta.test.ts` as Tasks 1 and 3 left it.
- Produces: consumer variants `focus-not-visible`, `keyboard-trap` and `walk-limit`; one `GUARDS` entry for the walk-limit variant; a result line per variant that ends with its slowest test; one run of the temporary variant `many-unstyled` on `ubuntu-latest`, committed and reverted. No source change.

- [ ] **Step 1: Run the consumer fixture under the full keyboard group**

Run in `packages/a11y`: `npm run test:a11y`
Expected: every variant `ok`, the count equal to Task 10's. `clean` still ends with `10 passed` and `No findings.` in its summary: each consumer page has one link, and Chromium's own focus ring on it changes several hundred pixels (probe above).

If `clean` or another variant that must exit 0 goes red with `focus/not-visible`, `focus/faint` or `focus/forced-colors` on the consumer's links or buttons, the fix is a ring of my own, made with `outline`, which survives forced colors. Add this line after the theme `<script>` in the `<head>` of `fixtures/consumer/site/index.html`, `site/about/index.html`, `site/en/index.html` and `site/en/about.html`:

```html
    <style>a:focus-visible, button:focus-visible, input:focus-visible { outline: 2px solid; outline-offset: 2px; }</style>
```

and the same rule to `THEME` in `fixtures/variants.mjs`, which every variant page's head starts with:

```js
const THEME =
  '<script>document.documentElement.dataset.theme = localStorage.getItem("theme") ?? "dark";</script><style>a:focus-visible, button:focus-visible, input:focus-visible { outline: 2px solid; outline-offset: 2px; }</style>';
```

Run `npm run test:a11y` again and expect every variant `ok`. Any other red here is a defect in Tasks 3 to 10: stop and report it with the variant's output tail.

- [ ] **Step 2: Print each variant's slowest test**

`consumer.mjs` prints a variant's Playwright output only when the variant fails, so a green run in CI shows no route test durations. Task 11 needs them to check the 120 s timeout on Linux.

In `packages/a11y/scripts/consumer.mjs`, add this right above `function runVariant(` (Write or Edit tool: it holds a regular expression):

```js
// The slowest test in a run, read off the lines of Playwright's list
// reporter, so a CI log shows how close a route test came to its timeout.
const UNIT_SECONDS = { ms: 0.001, s: 1, m: 60 };
function slowestTest(output) {
  let top = null;
  for (const line of output.split("\n")) {
    // Playwright prints ok, x and - on Windows and ✓, ✘ and - on Linux.
    const found = line.match(/^\s+(?:ok|x|-|✓|✘)\s+\d+\s+(.+)\s\((\d+(?:\.\d+)?)(ms|s|m)\)\s*$/);
    if (!found) continue;
    const seconds = Number(found[2]) * UNIT_SECONDS[found[3]];
    if (!top || seconds > top.seconds) top = { title: found[1], seconds };
  }
  return top;
}
```

In `runVariant`, replace:

```js
  console.log(`${problems.length ? "FAIL" : "ok  "} ${variant.name}`);
```

with:

```js
  const top = slowestTest(output);
  const took = top ? `  (slowest test ${top.seconds.toFixed(1)} s: ${top.title})` : "";
  console.log(`${problems.length ? "FAIL" : "ok  "} ${variant.name}${took}`);
```

The line still starts with `ok` or `FAIL`, so nothing a child printed can start it. The regular expression holds on Linux (read in Playwright 1.65.2's list reporter, 14.12.2026): the mark is `✓` or `✘` there, `runVariant` sets `FORCE_COLOR: "0"` so no color codes wrap the mark or the duration, a piped run has no screen width so no line is cut, and a retry adds ` (retry #1)` before the duration, which the title group takes in.

Run in `packages/a11y`: `npx biome check --write scripts/consumer.mjs` then `npm run test:a11y -- clean build-missing`
Expected (shape checked on Plan 2's code, 14.12.2026): `ok   clean  (slowest test N s: [dark-nb] › e2e\a11y\suite.spec.ts:3:30 › a11y:nb /about)` with some route as the slowest (slashes as the platform prints them), and `ok   build-missing` with no suffix, since no test ran.

- [ ] **Step 3: Add the three keyboard variants and the guard**

In `packages/a11y/fixtures/variants.mjs`, add the import as the file's first statement, after the opening comment:

```js
import { WALK_LIMIT } from "../src/checks/keyboard.ts";
```

Add these constants after `RESIZE_STICKS`:

```js
// A button whose focus style is taken away and nothing put in its place.
const NO_FOCUS_STYLE = page({
  body: '<main><h1>Om</h1><p><button id="quiet" type="button" style="outline: none; min-width: 44px; min-height: 44px">Lagre</button></p></main>',
});

// A button that cancels Tab, Shift+Tab, Escape and the arrow keys: focus
// that reaches it never leaves.
const TRAP = page({
  body: `<main><h1>Om</h1><p><button id="trap" type="button" style="min-width: 44px; min-height: 44px">Fanget</button></p></main>
    <script>
      document.querySelector("#trap").addEventListener("keydown", (event) => {
        if (["Tab", "Escape", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.key)) event.preventDefault();
      });
    </script>`,
});

// One link more than the walk presses Tab, so the walk reaches its cap
// before it leaves the page.
const PAST_THE_CAP = page({
  body: `<main><h1>Om</h1><ul>${Array.from(
    { length: WALK_LIMIT + 1 },
    (_, index) =>
      `<li><a href="/" style="display: inline-block; min-width: 44px; min-height: 44px">Lenke ${index + 1}</a></li>`,
  ).join("")}</ul></main>`,
});
```

Add these entries as the last elements of `VARIANTS`:

```js
  {
    // The WCAG 2.4.7 failure through the whole path: the finding, the label
    // and the entry ready to paste. In the primary theme the same button
    // shows nothing in forced colors either.
    name: "focus-not-visible",
    files: { "site/about/index.html": NO_FOCUS_STYLE },
    exit: 1,
    output: [
      /\/about \(dark-nb\): 2 findings not in the baseline/,
      /\/about \(light-nb\): 1 finding not in the baseline/,
      /WCAG 2\.4\.7 {2}focus\/not-visible {2}#quiet/,
      /house rule {2}focus\/forced-colors {2}#quiet/,
      /"rule": "focus\/not-visible"/,
      /"target": "#quiet"/,
      /"reason": ""/,
    ],
    absent: [/focus\/faint/, /suite\/walk-limit/],
  },
  {
    // Stuck on one button, and no escape key moves focus out: a trap at
    // 1280 px and at 320 px is one finding that names both widths.
    name: "keyboard-trap",
    files: { "site/about/index.html": TRAP },
    exit: 1,
    output: [
      /\/about \(dark-nb\): 1 finding not in the baseline/,
      /\/about \(light-nb\): 1 finding not in the baseline/,
      /WCAG 2\.1\.2 {2}keyboard\/trap {2}#trap/,
      /at 1280 px and at 320 px/,
      /"rule": "keyboard\/trap"/,
    ],
    absent: [/suite\/walk-limit/, /keyboard\/focus-dropped/, /suite\/not-ready/],
  },
  {
    // A walk that reaches its cap is a run error: no finding, no entry to
    // paste. One theme, so the run holds one capped walk; its time is the
    // closest a variant Ward keeps comes to the 120 s timeout.
    name: "walk-limit",
    files: {
      "site/about/index.html": PAST_THE_CAP,
      "playwright.a11y.config.ts": config({ ...BASE, themes: ["dark"] }),
    },
    exit: 1,
    output: [/suite\/walk-limit/, /\b1 failed\b/, /\b5 passed\b/],
    absent: [/"reason": ""/, /not in the baseline/, /Test timeout of \d+ms exceeded/],
  },
```

`5 passed`: with one theme the run is the four route tests in `dark-nb` and `dark-en` plus the language scenario in each, and only `/about` in `dark-nb` fails.

Task 3 registered `"suite/walk-limit"` in `GUARDS` with its e2e test, so this guard gets its own name. Add this entry to `GUARDS` after `"a repeat that writes over another repeat's record"` (Task 1):

```ts
  "suite/walk-limit in a consumer run, with no entry to paste": [
    "fixtures/variants.mjs",
    'name: "walk-limit"',
  ],
```

- [ ] **Step 4: Run the new variants, and see one guard its rule**

Run in `packages/a11y`: `npx biome check --write fixtures/variants.mjs test/meta.test.ts` then `npm run test:a11y -- focus-not-visible keyboard-trap walk-limit`
Expected: `3 variants ok`. The `walk-limit` line names `/about` in `dark-nb` as its slowest test, under 120 s.

If `focus-not-visible` fails only on the `dark-nb` count or the `focus/forced-colors` line, read what Task 8 reports for a button with `outline: none` in forced colors and make the two patterns say that; the `focus/not-visible` patterns stay.

To see the variant guard its rule once, take `outline: none; ` out of `NO_FOCUS_STYLE` and run `npm run test:a11y -- focus-not-visible` again. Expected: `FAIL focus-not-visible`, `exit code 0, expected 1`, since Chromium's own ring is back. Put `outline: none; ` back.

- [ ] **Step 5: Run every suite and commit the variants**

Run in `packages/a11y`: `npm run lint && npm run typecheck && npm test && npm run test:e2e && npm run test:a11y`
Expected: `npm test` and `npm run test:e2e` with the same counts as after Task 10, all pass (the meta-test passes with the new guard). `npm run test:a11y` ends with Task 10's `variants ok` count plus 3.

Then in the Ward root: `npm run lint && npm test`, both green with the same counts.

```bash
git add packages/a11y/fixtures/variants.mjs packages/a11y/scripts/consumer.mjs packages/a11y/test/meta.test.ts
git commit -m "Add consumer variants for a focus style taken away, a keyboard trap and a walk past its cap, and print each variant's slowest test"
```

If Step 1 needed the ring, add the four consumer pages to that `git add` and end the message with ", and give the consumer site an outline focus ring".

- [ ] **Step 6: Add the one-time timing variant**

Stress test B2, my call 14.12: the slowest route test the spike measured passed every stop, and a page whose stops all show no focus costs more a stop. This variant runs once on Linux in Step 7 and goes again in Step 9.

In `packages/a11y/fixtures/variants.mjs` (Edit tool), add this page after `PAST_THE_CAP`:

```js
// One run only (stress test B2): 450 links with no focus style in the
// primary theme, each stop flagged and given three capture pairs in the
// first walk and two in the forced-colors one. Removed after the Linux run.
const MANY_UNSTYLED = page({
  head: `${THEME}<style>a:focus { outline: none; }</style>`,
  body: `<main><h1>Om</h1><ul>${Array.from(
    { length: 450 },
    (_, index) =>
      `<li><a href="/" style="display: inline-block; min-width: 44px; min-height: 44px">Lenke ${index + 1}</a></li>`,
  ).join("")}</ul></main>`,
});
```

and this entry as the last element of `VARIANTS`:

```js
  {
    // One theme, so the route test in dark-nb is the one to time.
    name: "many-unstyled",
    files: {
      "site/about/index.html": MANY_UNSTYLED,
      "playwright.a11y.config.ts": config({ ...BASE, themes: ["dark"] }),
    },
    exit: 1,
    output: [/WCAG 2\.4\.7 {2}focus\/not-visible/, /\b1 failed\b/],
    absent: [/Test timeout of \d+ms exceeded/, /suite\/walk-limit/],
  },
```

From M5's 68 ms a capture pair, 450 such stops project past 120 s, so expect the budget guard to end the route test near 105 s with `suite/walk-limit` and the variant to fail. That is the measurement, not a defect: run nothing locally, and commit it as it is.

```bash
git add packages/a11y/fixtures/variants.mjs
git commit -m "Add a one-time consumer variant that times 450 links with no focus style on Linux"
```

- [ ] **Step 7: Run Ward's gate on Linux and read the node job's time**

Ward's `push` trigger covers `main` only, so the branch run is started by hand after the push. `gh workflow run` returns before the run exists, so the next command polls for the run on `HEAD` every 5 s for up to 60 s (stress test B10) instead of reading the newest run once, which may be an older dispatch on the branch.

```bash
git push -u origin feat/a11y-keyboard
gh workflow run ward.yml --ref feat/a11y-keyboard
head=$(git rev-parse HEAD)
run=""
for try in 1 2 3 4 5 6 7 8 9 10 11 12; do
  run=$(gh run list --workflow ward.yml --branch feat/a11y-keyboard --event workflow_dispatch --limit 10 --json databaseId,headSha --jq ".[] | select(.headSha == \"$head\") | .databaseId" | head -n 1)
  [ -n "$run" ] && break
  node -e "setTimeout(() => {}, 5000)"
done
echo "run on $head: ${run:-none after 60 s}"
```

Expected: the push succeeds, and the last line prints the run's id. Call it `<run>`. If it prints `none after 60 s`, run the loop once more without the push and the `gh workflow run` line; a run that still does not show is a failure to report. Wait for it:

```bash
gh run watch <run> --exit-status
```

Expected: every job green, or every job green but `ward-a11y / node`, whose only failure is `FAIL many-unstyled` when the budget guard ended that variant (Step 6). Any other red is a defect: stop and report it with the job's log tail.

Read the node job's start and end:

```bash
gh run view <run> --json jobs --jq '.jobs[] | select(.name == "ward-a11y / node") | {databaseId, conclusion, startedAt, completedAt}'
node -e "const [a, b] = process.argv.slice(1).map(Date.parse); console.log(((b - a) / 60000).toFixed(1))" <startedAt> <completedAt>
```

Expected: the second command prints the job's minutes. It was 8 min 27 s before any walk (merge run 48858163697). The job holds every task of this plan, so this number is the projection call 12 means. It includes `many-unstyled`, so it reads high by that variant's time; call 12 takes it as read.

- [ ] **Step 8: Confirm the 120 s timeout held for every route test**

With the `databaseId` from Step 7 as `<job>`, save the job's log outside the repo (`$TEMP` in Git Bash on Windows), read it, and delete it:

```bash
gh run view --job <job> --log > "$TEMP/node-job.log"
grep -c "Test timeout of" "$TEMP/node-job.log"
grep -o "slowest test [0-9.]* s: .*)" "$TEMP/node-job.log" | sort -t' ' -k3,3 -g | tail -3
grep -oE "(ok  |FAIL) many-unstyled.*" "$TEMP/node-job.log"
grep -o "keyboard check had walked [0-9]* stops in this pass after [0-9.]* s" "$TEMP/node-job.log"
rm "$TEMP/node-job.log"
```

Expected: the first command prints `0`: no test in the job hit a timeout (`consumer.mjs` prints a variant's Playwright output only when it fails, so this reads the e2e run and any failed variant, `many-unstyled` included; a timeout inside a variant would also have turned the job red). The second prints the three slowest route tests across every consumer variant, slowest last: `many-unstyled` and `walk-limit` are both `[dark-nb] › ... › a11y:nb /about`. The third prints `many-unstyled`'s result line with its slowest test. The fourth prints the budget guard's words when it ended that route test, with the stops it reached, and nothing when it did not.

Write down three numbers for Step 9 and the spec: the node job's minutes, `many-unstyled`'s slowest test in seconds, and whether it ended with findings (`ok`) or by the budget guard (`FAIL`, with the stops it reached).

- [ ] **Step 9: Take the timing variant out, and stop here when the limits do not hold**

```bash
git revert --no-edit <the commit from Step 6>
```

Expected: one new commit that removes `MANY_UNSTYLED` and its entry, and `git diff HEAD~2 -- packages/a11y/fixtures/variants.mjs` prints nothing.

**Stop here when any of these holds:** the node job took more than 20.0 minutes; `many-unstyled` failed (the budget guard ended it); or any slowest test, `many-unstyled`'s included, was over 100 s. Push nothing more, and report to me: the node job's minutes against 20 of its 30, `many-unstyled`'s seconds and how it ended against 120 s, and the slowest other route test. Call 12: I decide, and the limits are not lowered to fit. A slower runner would cross the timeout before the cap.

- [ ] **Step 10: Bring the spec in line with the Linux numbers and my calls**

The spec lines follow the tasks as the stress test of 14.12.2026 left them: stop 0 only in an open modal (A1), the reload after a changed page (A3), the escape keys with Escape then Tab (A8), the skip link that leaves the page (A4), shadow roots (A10, B1), and the compare and obscured fixes (B2 to B9).

The numbers below come from "Measured on Linux" and from Step 8. Before pasting, check each against that section; if one differs, the section wins. Put `many-unstyled`'s slowest test from Step 8, in seconds with one decimal, where the text says `{{LINUX_MANY}}`.

In `docs/specs/2026-12-01-a11y-package-design.md`, replace:

```
**Limits.** The config sets a test timeout of 120 s per route, and a walk stops after 500 Tab
presses and fails as `suite/walk-limit`. Both numbers hold until the full run is measured on Linux
(see "Not proven yet"): Ward's node job has 30 minutes for the whole contract.
```

with:

```
**Limits.** The config sets a test timeout of 120 s per route, and a walk stops after 500 key
presses and fails as `suite/walk-limit`. Both hold on `ubuntu-latest` (4 vCPUs), measured on 12
Varde routes: the longest walk had 118 stops, the slowest keyboard group took 31.4 s with every walk,
compare and theme, so a route test stays near 41 s, and a walk that reaches the cap ends after
about 8 s (about 42 s if every press is a new stop with the compare). A page of 450 links with no
focus style, every stop a finding, took {{LINUX_MANY}} s in its route test with the trace on. The
keyboard group also stops with `suite/walk-limit` when less than 15 s of the test's timeout is left,
naming the stops and the seconds, so a page too long for one route test fails with a cause and not
a timeout. Plan 2's checks took 20.8 minutes for Varde's 301 routes in two themes on 2 workers, and
the keyboard group projects to about 22 more, so a site that size shards its run across CI jobs
(Plan 5). Ward's node job runs only its fixtures and stays inside its 30 minutes.
```

In § Keyboard, replace:

```
A real Tab walk from the top of the page to the end. The initial focus is recorded as stop 0, since
an open modal starts focused. One macrotask settles after each press, so a handler that moves focus
```

with:

```
A real Tab walk from the top of the page to the end. The initial focus is recorded as stop 0 only
when it is inside an open modal, which starts focused. Any other element that holds focus at load (a
heading a script focused, an `autofocus` field) is no stop: the walk starts from the top, so the
stops before it are met. One macrotask settles after each press, so a handler that moves focus
```

In § Keyboard, replace:

```
**Stuck or cycling is not yet a trap.** WCAG 2.1.2 allows a component that holds focus as long as a
standard key gets the user out, and its own example is a modal that cycles Tab and closes on
Escape. So the walk then tries Shift+Tab, Escape and the arrow keys. If one of them moves focus out
of the cycle, the walk goes on from there and nothing is reported. A page that opens with a modal
passes this way. Only when all of them fail is it `keyboard/trap`.
```

with:

```
**Stuck or cycling is not yet a trap.** WCAG 2.1.2 allows a component that holds focus as long as a
standard key gets the user out, and its own example is a modal that cycles Tab and closes on
Escape. So the walk then tries Shift+Tab, Escape, Escape then Tab (an editor that takes Tab lets go
of it right after Escape), and the arrow keys. If one of them moves focus out of the cycle, the walk
goes on from there and nothing is reported. Only when all of them fail is it `keyboard/trap`.

**A component only Shift+Tab leaves** is not a trap either, as WCAG 2.1.2 reads. Going on from
where Shift+Tab lands would walk the page backward, so the walk focuses the first focusable element
after the component in DOM order and goes on from there, and the stops after it are still checked.
The jump is written to the test's log.

**A modal that opens with the page.** Its focused element is stop 0. Any key that gets the walk out
of a set holding stop 0 starts the walk over from the top of the page, and so does Escape that
drops focus to `<body>` (with `hasFocus()` true) from a set inside an open modal. That is a
restart, not `keyboard/focus-dropped`. Escape that drops focus from any other set is
`keyboard/focus-dropped` on the set's first stop. Escape or an arrow key may change the page on
purpose (a dialog closes, a widget moves), so when the walk pressed anything but Tab, the route test
loads the route again before the next walk and the next group, and they see the page as it loads:
the forced-colors walk compares the dialog's buttons, and layout measures them. The keyboard group
counts the tab stops around its own resize to 320 px, on a page no walk changed in between, so a
menu that stays in its narrow form is still named.

**Which walk checks what.** In every theme the walk runs at 1280 px with the focus compare and the
obscured read at each stop. In the primary theme three more passes follow: the skip-link probe,
once; a second walk at 1280 px in forced colors with the forced-colors compare; and a walk at 320
px with the obscured read and no compare. The 320 px walk checks every walk rule but the pixel
compare: `keyboard/trap`, `keyboard/focus-dropped`, `keyboard/positive-tabindex`,
`keyboard/invisible-stop`, `keyboard/hidden-attribute`, `focus/obscured`, `focus/partly-obscured`
and `keyboard/order`. A finding with the same rule and target at both widths is one finding whose
message names both widths.
```

In the rule table of § Keyboard, replace the three rows:

```
| `keyboard/trap` | WCAG 2.1.2 | the walk is stuck or cycles, and Shift+Tab, Escape and the arrow keys all fail to move focus out |
```

```
| `focus/caret-only` | house rule | a text field shows no change besides the caret |
```

```
| `keyboard/order` | warning | a stop sits clearly above or before the previous one on screen |
```

with:

```
| `keyboard/trap` | WCAG 2.1.2 | the walk is stuck or cycles, and Shift+Tab, Escape, Escape then Tab and the arrow keys all fail to move focus out |
```

```
| `focus/caret-only` | house rule | a text field (an input that takes text, a `textarea` or a `contenteditable` element) shows no change besides the caret |
```

```
| `keyboard/order` | warning | a stop sits clearly above or before the previous one on screen, as defined under "Order" below |
```

Under "Why three of these are house rules and not WCAG", after the `focus/faint` bullet, add:

```

**The skip-link probe** runs once, after the walk at 1280 px in the primary theme, and only when the
first stop is a link whose `href` is `#id` and an element with that id exists. It presses Enter,
then Tab, then puts the hash back with `history.replaceState` and the scroll position back, so a
hash router never sees a navigation. A skip link whose Enter loads another document (a `<base
href>` turns `#main` into a link to another path) fails `keyboard/skip-link`, and the route fails
on its URL. `replaceState` does not reset `:target`, so when the tab stops differ after the probe
(a `#nav` link that opens a `:target` menu), the route test loads the route again before the next
check.

**Order.** A stop warns when its box lies wholly above the previous stop's box and does not start
to its right, or overlaps it vertically and lies wholly to its left. Both are mirrored when the
document's direction is `rtl`. A footer's next column, up and to the right, does not warn. Stop 0,
a stop with no box, a stop that is fixed or sticky or follows one that is, and the stop after a
jump, a restart or an escape key are skipped.
```

In the focus-compare list, replace:

```
- Settings that removed false results: animations disabled, caret hidden, the mouse never moved, the
  selection collapsed (Tab selects a filled input's text), `--disable-lcd-text`.
```

with:

```
- Settings that removed false results: animations disabled, caret hidden, the mouse never moved, the
  selection collapsed (Tab selects a filled input's text), `--disable-lcd-text`. A filled `email`
  or `number` field has a selection nothing can collapse, so its content box, inside the border and
  the padding, is left out of the count.
- The blur and the focus act on the element that holds focus, followed into open shadow roots: on a
  component without `delegatesFocus`, `host.focus()` gives focus to nothing. While a pair of
  captures runs, a capture listener on `window` keeps `blur`, `focusout`, `focus` and `focusin` from
  the page, so a check that draws an error line on blur is not taken for a focus style.
```

and replace:

```
- A stop is flagged under 30 changed pixels. Caret noise measured 16 to 19 and the faintest real
  indicator 120. The margin is 8 px and widens to 32 px when the count is 0, for rings with a large
  offset.
```

with:

```
- A stop is flagged under 30 changed pixels. Caret noise measured 16 to 19 and the faintest real
  indicator 120 on Windows. On `ubuntu-latest` the faintest real indicator changed 98 pixels (a
  link underline), and a text field with the caret hidden changed 0. Forced colors overrides
  `caret-color`, so there a text field changes 15 to 19 pixels, all caret. The margin is 8 px and
  widens to 32 px when the count is 0, for rings with a large offset.
```

and replace:

```
- A flagged stop gets one more pair of captures, of the whole viewport, compared exactly with no
  threshold. No differing pixel anywhere is `focus/not-visible`, the WCAG 2.4.7 failure. Any
  difference makes it `focus/faint`. The build fails either way. The second compare only decides
  which label is true.
```

with:

```
- A flagged stop gets one more pair of captures, of the whole viewport, compared exactly with no
  threshold. No differing pixel anywhere is `focus/not-visible`, the WCAG 2.4.7 failure. Any
  difference makes it `focus/faint`. The build fails either way. The second compare only decides
  which label is true. It can: on `ubuntu-latest`, 2,400 capture pairs of pages where nothing
  changed (600 of them whole-viewport on Varde) were identical pixel for pixel. A faint ring that
  pixelmatch's threshold reads as 0 still differs in the exact pair, so it is `focus/faint`.
- With the caret hidden, a text field (an input that takes text, a `textarea` or a
  `contenteditable` element) under the threshold is `focus/caret-only`, never `focus/not-visible`.
```

In the forced-colors paragraph, replace:

```
as active (spike). Pixels on the element's own border band are masked out before counting
(decision 7). A control whose only forced-colors focus style is its own border therefore fails; the
fix is an outline.
```

with:

```
as active (spike). Pixels on the element's own border band are masked out before counting
(decision 7) when the element draws no outline. Chromium's own ring on a default button sits on
the border band, so masking it always would fail every default-styled button. On `ubuntu-latest`,
in forced colors, a focus style made of a background change changed 446 pixels, all on the band,
and 0 outside it; `outline: none` and a box-shadow ring changed 0; a 2 px outline changed 532
outside the band. Widening the band by 1 px zeroes a link's underline, so the mask stays exact.
Forced colors also drops after a tall `fullPage` screenshot, which is why every capture is a clip
and the sentinel is read first. The sentinel sets `forced-color-adjust: auto` on itself: the
property is inherited, and on a page that opts its root out the sentinel would keep its author
color and every capture would be a run error. Such a page is judged as it paints. A control whose
only forced-colors focus style is its own border or background therefore fails; the fix is an
outline. The forced-colors compare is a second walk at 1280 px in the primary theme, on the route
loaded again when the first walk changed the page; the obscured read does not run in it.
```

In the focus-obscured paragraph, replace:

```
about content that hides the element, so the WCAG label needs an opaque background on the covering
element or one of its ancestors up to the fixed or sticky box. The walk runs on the page as it
loads, so everything it meets is content the user did not open: a cookie banner over a focused
element fails.
```

with:

```
about content that hides the element, so the WCAG label needs a background color with alpha 1 on
the covering element or one of its ancestors up to the fixed or sticky box. A background image
alone does not earn it: a fade such as `linear-gradient(transparent, #fff)` lets most of the
element show, so all nine points under an image are `focus/partly-obscured`. On `ubuntu-latest` a
button under a solid fixed bar read 9 of 9 samples covered with an opaque cover, and under a
see-through bar 9 of 9 with no opaque cover. The walk runs on the page as it loads, so everything it
meets is content the user did not open: a cookie banner over a focused element fails. The read runs
on the walks at 1280 px and at 320 px, on the element that holds focus inside an open shadow root.
A stop `focus/obscured` reports is not pixel compared, since the captures would see only the
cover, and its own indicator gets no verdict until the cover moves. A stop covered in part is
compared with the covering boxes left out of the count; when it is flagged it is `focus/faint`,
never `focus/not-visible`, since its indicator may lie under the cover.
```

In § Docs, in the "What ward-a11y does not test" item, replace:

```
- "What ward-a11y does not test": iframes; closed declarative shadow roots; controls that work only
```

with:

```
- "What ward-a11y does not test": iframes; closed declarative shadow roots; inside a shadow root,
  open or closed, the keyboard walk counts one stop on its host, so the parts of a component are not
  walked one by one (the focus compare and the obscured read act on the element focused inside an
  open root); a trap or an order problem that only a `@media (forced-colors: active)` rule creates,
  since the forced-colors walk reports its compare alone and leaves the walk rules to the first walk;
  controls that work only
```

and in the status-table item, replace:

```
  only what I remembered to leave out cannot back the claim that the package says what it does
  not test.
```

with:

```
  only what I remembered to leave out cannot back the claim that the package says what it does
  not test. The keyboard rules' rows say that focus inside a shadow root counts as one stop on its
  host.
```

In § Not proven yet, remove these five items, which the pre-plan run on `ubuntu-latest`, Step 7's run and this plan proved and whose values now stand in § Keyboard and the Limits paragraph (the timing item goes only because Step 9 did not stop: `many-unstyled` ended with findings under 100 s):

```
- Everything measured in the spikes on Linux, where CI runs. The pixel thresholds were measured on
  Windows.
- How long the full run takes on Varde on `ubuntu-latest`, in minutes, against the 30 minutes
  Ward's node job has for the whole contract. The 120 s test timeout and the 500-press cap are set
  from that number.
- That two viewport captures of a page where nothing changed are identical pixel for pixel. The
  `focus/not-visible` label rests on it. If they are not, a stop with no indicator is reported as
  `focus/faint`: still a failure, under the weaker label, and never a false WCAG claim.
- Telling an opaque covering layer from a see-through one by its computed background.
```

```
- Border-band masking in the forced-colors compare, and its threshold.
```

The section then starts with "The plan proves these with a failing test first, before anything is built on them." and its first item is "The recorder's handling of shadow roots, and that the log survives the poll loop under load." Nothing else in it changes.

Check the edit:

Run in the Ward root: `grep -n "{{LINUX" docs/specs/2026-12-01-a11y-package-design.md; LC_ALL=C.UTF-8 grep -cP "\x{2014}" docs/specs/2026-12-01-a11y-package-design.md`
Expected: the first command prints nothing (`{{LINUX_MANY}}` holds Step 8's number); the second prints `0` (no em dash, matched by its escape).

Run: `npm run lint && npm test`
Expected: green with the same counts (the root lint skips `*.md`, and nothing in `packages/a11y` changed).

- [ ] **Step 11: Commit and push the spec**

```bash
git add docs/specs/2026-12-01-a11y-package-design.md
git commit -m "Bring the spec's keyboard section, the limits and Not proven yet in line with the Linux measurements and the Plan 3 calls"
git push
```

Expected: the push succeeds, with Step 9's revert and this commit on top of the measured run. The pull request comes after the whole-branch review, not in this task.


> Stress-tested 2026-12-14 (skill 963c211): 15 applied, 2 adapted, 3 decided by me.
