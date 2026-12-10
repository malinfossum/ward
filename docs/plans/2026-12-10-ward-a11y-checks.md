# Ward a11y package, Plan 2 of 5: axe, motion, forms and layout

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Execution:** subagent-driven (locked for Ward). A fresh implementer per task, a fresh reviewer per task, then one whole-branch review before the pull request.

**Goal:** the route test closes the gaps Plan 1 left, refuses a suite file that swallows its own errors, and runs four more check groups (axe, motion, forms, layout), each with fixture pages that fail with exactly their rule and pass clean.

**Architecture:** each check group is one file in `src/checks/` that returns findings and never throws on one, and joins `CHECKS` in `src/route.ts` in the spec's order (motion, structure, axe, then layout and forms; Plan 3 puts the keyboard walk between axe and layout). axe runs from the package's pinned source and maps its results onto the finding shape with rule ids `axe/<id>`. Layout measures at 320 px, 640 × 360 and 1280 px on the same page and puts the viewport, the media and the style sheets back before the route test reads its tab stops a last time. A test-scoped auto fixture in the package's `test` writes the theme and language for every test and records each route test's final status, so the teardown can tell a test that threw and passed anyway.

**Tech Stack:** TypeScript 6.0.3 built by `tsc` alone to ESM, Node 26, `node:test`, `@playwright/test` 1.65.2 (peer `>=1.65.0 <2`), `axe-core` 4.14.1 and `@axe-core/playwright` 4.14.1 (new, exact), Biome 2.6.9.

**Spec:** `docs/specs/2026-12-01-a11y-package-design.md` (approved and stress-tested 01.12.2026). Read the sections axe, Motion, Forms, Layout, The baseline file and Testing the package before Task 1. Plan 1 (`docs/plans/2026-12-03-ward-a11y-core.md`) is built and merged (ward#78); its "What Plan 1 leaves for the later plans" section is the starting point here.

## The five plans

| Plan | Holds | State |
|---|---|---|
| 1 | package skeleton, rule list, baseline, report text, config, route tests, structure checks, whole-run checks, reporter, consumer fixture, Ward's gate | merged, ward#78 (`588766c`) |
| **2, this one** | Plan 1's carry list, the swallowed-error guard, axe (pinned source, version guard, rule-id snapshot), motion, forms, layout | |
| 3 | keyboard walk, focus compare, forced colors, focus obscured, `suite/walk-limit`; the Linux measurements come first | |
| 4 | the recorder and the scenario helpers | |
| 5 | README, status table, manual checklist, first publish, `publish-a11y.yml`, the Dependabot `a11y` group, Ward's own Dependabot block, Varde and the `web-react-ts` scaffold in `strict`, `1.0.0` | |

## Global Constraints

Copied from the spec:

- "`@axe-core/playwright` and `axe-core` are dependencies pinned to an exact version, so every repo on one package version runs one axe version." "the package hands its pinned source to the scan as `axeSource` and fails the run when `testEngine.version` in the result is not the pin."
- "Rules tagged `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa` or `wcag22aa` fail, labeled `WCAG` with the rule's criterion." "Rules tagged `best-practice` are warnings. Three are switched off there because my own structure checks cover them: `heading-order`, `landmark-one-main`, `page-has-heading-one`." "`incomplete` results are listed as "needs a manual look". They never fail and are never dropped." "axe's `target-size` stays at its 24 px default."
- "a unit test holds the list of axe rule ids under those tags and goes red when a bump changes it."
- "Order inside a route test: motion, structure, axe, keyboard, layout, forms. Motion goes first because a screenshot with animations disabled changes what `getAnimations()` returns."
- The table "No full cross product": axe runs in every theme; structure, motion, forms and layout in the primary theme only.
- "A route test runs every check, collects the findings, compares them with the baseline and fails once at the end with the full list. It never stops at the first finding."
- "A finding is one shape everywhere: `label` (`wcag`, `house`, `warning`), `rule`, `criterion` (for `wcag`), `where`, `target`, `message`, and `help`." "`checks/*`: one file per check group; each returns findings and never throws on a finding."
- "A rule carries the `WCAG` label only when a page that conforms to the criterion cannot trip it."
- "One entry covers one element. The package writes a `target` that matches exactly one element on its page." "`target` is matched as an exact string."
- "Warnings cannot be listed."
- "Every check has a fixture page that must fail with exactly its rule and a clean one that must pass. A meta-test reads the rule list and fails when a rule lacks either page." "axe's own rules cannot each have a page. Three fixtures prove the wiring instead: a tagged rule fails as `WCAG` with its criterion, a `best-practice` rule warns, and an `incomplete` result is listed." The guard list includes "a second axe version".
- "Passing `--reporter` on the command line replaces it, so nothing that decides pass or fail lives in the reporter."
- "The build is `tsc` alone, with no bundler, so no dependency's code is ever copied into the package."

Mine, for every task (unchanged from Plan 1 unless marked new):

- No em dashes anywhere: code, comments, docs, commit messages, the PR body. Rewrite the sentence instead. US spelling. First person in docs and comments ("my rule"), never "the user".
- Commits are authored as the repo's configured git user. Never a `Co-Authored-By` trailer or any AI attribution. Stage explicit paths only, never `git add -A` or `git commit -a`. Commit after every task.
- **New:** work happens on branch `feat/a11y-checks`, cut from `main` at `588766c`. This plan is committed on it first. Never switch branches inside a task.
- `packages/a11y/package.json` keeps `"private": true`. Nothing is published, tagged, released or merged here.
- Every dependency is pinned to an exact version. Install nothing this plan does not name.
- The package's source is erasable TypeScript only (no `enum`, no parameter properties, no namespaces), and relative imports end in `.ts`.
- Scripts start processes as argument arrays, never shell strings. A failing script sets `process.exitCode = 1`. The one exception is Playwright's `webServer.command`, which Playwright runs through a shell; Task 4 says what may go into it.
- The Bash tool collapses a doubled backslash and eats backticks in heredocs, `node -e` and `sed` replacements. Write every file that holds a regular expression or a backslash with the Write or Edit tool.
- An invisible character is written as its escape, never as the character itself. After any task that touches `src/rules.ts`, `src/baseline.ts`, `src/inpage.ts` or a test that holds such a character, run `LC_ALL=C.UTF-8 grep -rnP "[\x{FEFF}\x{2028}\x{2029}\x{00A0}]" packages/a11y/src packages/a11y/test packages/a11y/e2e` and expect no output. Without `LC_ALL=C.UTF-8`, Git Bash's grep exits 2 with "character value too large", which reads like "no output".
- Biome formats at 100 columns. After writing code, run `npx biome check --write <the files you touched>` in `packages/a11y`, then `npm run lint` there.
- At the end of every task, in `packages/a11y`: `npm run lint`, `npm run typecheck`, `npm test` and `npm run test:e2e` are green, and `npm run test:a11y` is green for every task that touches `src/` outside `src/checks/`. In the Ward root: `npm run lint` and `npm test` are green. Test totals are stated as "previous count + N" and read off the run, never invented.
- Text that comes from the page under test (a selector, a title, an axe message, a target) never reaches the terminal, an annotation or the summary with a line break in it.
- **New:** a function that runs inside the page is sent as text, so it uses nothing from outside its own braces. The shared in-page helpers live in `pageHelpers()` in `src/inpage.ts` and are reached as `globalThis.__wardA11y`.
- **New:** a check that changes the page (viewport, emulated media, style sheets) puts it back before it returns, in a `finally`, and waits two animation frames after putting it back. The route test reads its tab stops one last time after every check, and a page left at 320 px counts different stops.
- **New:** one finding per element per rule in a route test. When a check sees the same element fail twice (two widths, an element and its `::before`), it reports it once and names both in the message. Two findings with the same `where`, `rule` and `target` make a baseline entry match more than one finding, which fails the run.

## What this plan installs

My review of this plan is the yes for these, and nothing else is installed:

- In `packages/a11y`, as `dependencies` (exact): `axe-core` 4.14.1 and `@axe-core/playwright` 4.14.1. Both MPL-2.0; neither has an install script at that version (read 10.12.2026 from the registry: `@axe-core/playwright` lists `test`, `build`, `prepare` and lint scripts only, none of them an install hook, and `axe-core`'s scripts are all build and test scripts). `@axe-core/playwright` depends on `axe-core ~4.14.1` and peers on `playwright-core >= 1.0.0`, which `@playwright/test` already brings.
- Task 5 reads both installed packages for network calls before anything runs them, as my machine rules ask. Plan 5 still does the full read of all five dependencies before the first install in a consumer repo.

## Review Focus

Each line is an input the spec implies but does not spell out as a test, with the behavior a reasonable person expects, most likely first. The test that pins it is in the named task.

1. **A page whose class names change on every build** (CSS modules, Tailwind JIT hashes) with an axe finding on a classed element. Expected: the same `target` on every build, so a baseline entry keeps matching. axe writes class-based selectors, so the package rewrites each axe target through its own `selector()` (an id or a tag path). Pinned in Task 5.
2. **One element that fails one rule twice in a route test**: a 32 px button at both 320 px and 1280 px, or an element and its `::before` both animating. Expected: one finding that names both, so one baseline entry covers it and the run never fails with "matches more than one finding". Pinned in Task 7 (motion) and Task 11 (targets).
3. **Visually hidden content**: a skip link that is 1 × 1 px until it takes focus, and `.sr-only` text. Expected: neither is a `layout/target-44` finding, and neither counts as clipped content for reflow, text spacing or zoom. Pinned in Task 9 (the detector) and Task 11 (targets).
4. **A page with a strict Content-Security-Policy** (`<meta http-equiv="Content-Security-Policy" content="default-src 'self'">`, no inline style, no inline script). Expected: axe still runs from the pinned source and the text-spacing override still applies, because both go through the debugger and the CSS object model, never a `<script>` or `<style>` element. Pinned in Task 5 (axe) and Task 10 (text spacing).
5. **A responsive page that re-renders on resize** (a header that swaps its links for a menu button below 768 px). Expected: after the layout checks the page is back at 1280 × 720 with the same tab stops, so the route does not fail as `suite/not-ready` because of the package's own resizing. Pinned in Task 11 (the consumer variant `responsive-header`).

## Reference facts (verified 10.12.2026)

- `main` is at `588766c` (ward#78 merged). Package: 108 unit tests, 33 fixture-suite tests, `18 variants ok`. Root `npm test`: 343 pass. `ward-a11y / gate` is a required check on `main`.
- npm, read today: `axe-core` 4.14.1 (24.11.2026, canaries only since), `@axe-core/playwright` 4.14.1, `@playwright/test` 1.65.2 (1.66.0 is in beta, not released). Local Node 26.12.1.
- `@axe-core/playwright`'s README documents `new AxeBuilder({ page })`, `withTags(string | string[])`, `disableRules(string | string[])`, `include(selector)`, `exclude(selector)` and `analyze()`. It does **not** document an `axeSource` option on the Playwright builder (the WebdriverJS builder documents it as a second argument). Task 5 Step 1 reads `node_modules/@axe-core/playwright/dist/index.d.mts` after the install and stops if `axeSource` is not a constructor option.
- Playwright docs (1.65): `testInfo.status` is "available after the test has finished in `test.afterEach()` hook and fixtures"; automatic test fixtures are set up before and torn down after every test, and a fixture written as `[fn, { auto: true }]` runs without being listed. `locator.filter({ visible: true })` exists since 1.51. `webServer.cwd` defaults to the config file's folder, and `webServer.stderr` is piped by default. The docs do not say whether `webServer` starts before `globalSetup`; Task 4 proves it.
- From the spikes (spec, research memory): Chromium stops no animation by itself under reduced motion; `document.getAnimations()` misses shadow roots, which need `shadowRoot.getAnimations()`; a screenshot with `animations: "disabled"` changes what `getAnimations()` returns.

## My calls while writing (tell me on review)

1. **axe rule ids are `axe/<axe id>`**, for example `axe/image-alt`. An `incomplete` result gets `axe-review/<axe id>` with the `warning` label and a message that starts "Needs a manual look:". Two prefixes, because the reporter makes one annotation per rule id, and a violation and a review of the same axe rule must not share one. `canBaseline` accepts `axe/<id>` only for ids in the snapshot of rules under the five tags.
2. **axe targets go through my `selector()`**: the package resolves axe's selector in the page and writes the nearest unique id or the tag path, as every other check does. A target that crosses a shadow root or an iframe keeps axe's own parts, joined with ` >>> `.
3. **An axe finding's `help` is axe's own `helpUrl`** (dequeuniversity.com). My `docs/rules.md` (Plan 5) covers my own rules only.
4. **The swallowed-error guard lives in the test and the teardown, not the reporter.** The memory note said "reporter-side check", and the spec says nothing that decides pass or fail may live in the reporter. A test-scoped auto fixture records each route test's final status in its run record, and the teardown fails the run for a route test that threw and passed, or that ran outside the package's `test`.
5. **The `a11y` fixture's storage moves into that auto fixture**, so every test under the config starts in its theme and language whether it asks for `a11y` or not (Plan 1 carry item).
6. **`layout/zoom-200` resizes the same page to 640 × 360 and does not open a second context with `deviceScaleFactor: 2`.** The device scale factor changes no CSS layout: a 640 px wide viewport lays out the same at either factor, apart from `resolution` media queries and `srcset` picks. A second context means a second page load and a second ready wait per route, inside a 120 s budget that Plan 3's walk has not been measured against yet. This deviates from the spec's wording; I'd rather say so than pay for it silently.
7. **`layout/target-44` measures the control or its label, whichever is larger.** "The element the pointer hits" in the spec reads to me as the thing that activates the control, and a click on a `<label>` activates its input. A checkbox of 16 px inside a 44 px label passes.
8. **`layout/text-spacing` runs at 1280 px only**, the width every other check uses. Reflow already covers 320 px, and the two at once would double-report one narrow column.
9. **`forms/autocomplete` reads every `email`, `tel` and `password` input in the document, rendered or not**, on every page, not only on pages with a `<form>`. My React pages often have inputs with no form element, and an attribute is there or it is not, whether the step is showing.
10. **The missing-build refusal runs inside the web server command**: `defineA11yConfig()` starts `npm run preview` through a small script of the package that checks the build folder first. Only if Task 4 proves that Playwright starts the web server before the global setup.

## File map

Everything is under `packages/a11y/` unless the path starts elsewhere.

| Path | Task | What |
|---|---|---|
| `src/options.ts` | 1, 2 | `oneLine` on route errors, `isCI()` |
| `src/report.ts`, `src/route.ts`, `src/globalTeardown.ts`, `src/config.ts` | 1, 2, 3, 5 | the carry fixes; `CHECKS` gains each group |
| `src/inpage.ts` | 2, 9 | `[role="main"]`, escaped tag names; the clipping detector |
| `src/guard.ts`, `src/fixture.ts`, `src/records.ts`, `src/wholeRun.ts` | 3 | the auto fixture, the record fields, the teardown errors |
| `src/preview.ts` | 4 | checks the build folder, then runs `npm run preview` |
| `src/checks/axe.ts`, `src/axeRules.ts` | 5, 6 | the axe pass and the rule-id snapshot |
| `src/checks/motion.ts` | 7 | `motion/reduced`, `motion/long` |
| `src/checks/forms.ts` | 8 | `forms/autocomplete`, `forms/paste-blocked` |
| `src/checks/layout.ts` | 9, 10, 11 | reflow, text spacing, targets, zoom, overlap |
| `src/rules.ts` | 5 to 11 | the new rules, `canBaseline` for axe ids |
| `test/*.test.ts` | every task | unit tests next to Plan 1's |
| `e2e/axe.spec.ts`, `e2e/motion.spec.ts`, `e2e/forms.spec.ts`, `e2e/layout.spec.ts`, `e2e/carry.spec.ts` | 2, 5, 7 to 11 | the fixture suite |
| `fixtures/site/axe/**`, `fixtures/site/motion/**`, `fixtures/site/forms/**`, `fixtures/site/layout/**` | 5, 7 to 11 | one failing and one passing page per rule; three wiring pages for axe |
| `fixtures/variants.mjs`, `fixtures/consumer/**` | 1, 3, 4, 6, 11 | new consumer variants |
| `test/meta.test.ts` | 3 to 11 | new rules, new guards, the axe wiring cases |

## The tasks

| Task | Deliverable |
|---|---|
| 1 | Report text: the four `oneLine` gaps, a run that is red only from a double match says so, `CI=false` is not CI |
| 2 | Reading the page: `role="main"`, a hidden not-found view, escaped custom tag names, a client redirect during the ready wait, scenario files beyond `.spec.ts` |
| 3 | The swallowed-error guard and the auto fixture |
| 4 | The missing-build refusal ahead of the web server |
| 5 | The axe pass: install, pinned source, version guard, rule-id snapshot, wiring pages |
| 6 | axe in the route test, in every theme, through the consumer fixture |
| 7 | Motion |
| 8 | Forms |
| 9 | Layout: the clipping detector and reflow at 320 px |
| 10 | Layout: text spacing |
| 11 | Layout: targets, zoom and text overlap; the responsive consumer variant |

Each task's interfaces are in its own **Interfaces** block. Names a later task relies on:

- `isCI(env?: NodeJS.ProcessEnv): boolean` in `src/options.ts` (Task 1). Unset, empty, `0` and `false` (any case) are not CI.
- `RouteReport.doubled: string[]` in `src/report.ts` (Task 1): one line per baseline entry that matched more than one finding, already through `oneLine`.
- `RunRecord.guarded: boolean`, `RunRecord.threw: boolean`, `RunRecord.status?: string` in `src/records.ts` (Task 3).
- `Check` in `src/route.ts` gains `rules?: () => readonly string[]`, the rule ids the group ran, used instead of `rulesOf(name)` when present (Task 6).
- `PageHelpers` in `src/inpage.ts` gains `visuallyHidden(el: Element): boolean` and `clippedNow(): Clip[]` with `interface Clip { target: string; axis: "x" | "y"; kind: "hidden" | "scroll" | "ellipsis" | "clamp"; excepted: boolean }` (Task 9).
- `src/checks/layout.ts` exports `VIEWPORT = { width: 1280, height: 720 }`, `NARROW = { width: 320, height: 720 }`, `ZOOM = { width: 640, height: 360 }`, `atViewport<T>(page, size, fn: () => Promise<T>): Promise<T>` (resizes, waits two frames, runs, puts 1280 × 720 back in a `finally`) and `undersizedTargets(page: Page): Promise<Array<{ target: string; width: number; height: number }>>` at the current viewport, which Plan 4's `audit()` reuses (Tasks 9 and 11).
- `checkAxe(page: Page, ctx: CheckContext, scope?: { include?: string; source?: string }): Promise<Finding[]>` in `src/checks/axe.ts` (Task 5), which Plan 4's `audit()` and `auditDialog()` reuse with `include`.

---

<!-- TASKS -->

---

## The pull request (my go)

Nothing below is a task for an implementer.

1. Before the SDD workspace is deleted, every `Ruling:` line in its ledger is copied into the PR body's "Rulings" section. Plan 1 lost its ledger by deleting the workspace first.
2. A whole-branch review by a fresh reviewer against the spec and this plan.
3. `/code-review xhigh` on the branch diff. The change touches CI behavior (the gate runs the package's suite), so the level is `xhigh`.
4. A pull request from `feat/a11y-checks` to `main`, merged with a merge commit, never squashed.
5. No Ward release: nothing outside `packages/a11y/` changes in this plan, unless a task says so.

## What Plan 2 leaves for the later plans

- `CHECKS` holds motion, structure, axe, layout and forms. Plan 3 puts `keyboard` between axe and layout, with `everyTheme: true` for the walk and the compare at 1280 px, and adds `suite/walk-limit` to `RUN_ERRORS`.
- `atViewport()` and `NARROW` are there for Plan 3's walk at 320 px.
- `checkAxe(page, ctx, { include })` and `undersizedTargets(page)` are there for Plan 4's `audit()` and `auditDialog()`.
- The auto fixture writes storage and the guard for every test. Plan 4 adds the scenario's run record next to it, so the stale-entry check and the guard cover scenarios too.
- `helpFor()` still links to `packages/a11y/docs/rules.md`, which Plan 5 writes with a heading for every rule id in `RULES`. axe findings link to axe's own pages.
- The `incomplete` results are listed as warnings in every route test. If the list is long on Varde, Plan 5 decides whether the summary folds them into one line per rule.
- The telemetry read of all five dependencies stays in Plan 5, before the first install in a consumer repo. Task 5 read the two axe packages only.
