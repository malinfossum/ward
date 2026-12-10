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

### Task 1: Report text that stays on one line and says why a run is red

Plan 1's review left three gaps in what the package prints. Four spots still print config text without `oneLine`. A run that is red only because a baseline entry matched more than one finding prints a summary with nothing in it, which reads as clean. And `CI=false` counts as CI, because `Boolean("false")` is true. This task closes all three in the pure report code and the two places that read `CI`, so nothing later builds on them.

**Files:**
- Modify: `packages/a11y/src/options.ts` (`isCI`, `oneLine` in `validateOptions`)
- Modify: `packages/a11y/src/report.ts` (`RouteReport.doubled`, `describeEntry`, the header, `terminalLines`, `summaryTable`)
- Modify: `packages/a11y/src/route.ts` (fill `doubled`, `oneLine` on the landed URL)
- Modify: `packages/a11y/src/reporter.ts` (an older attachment without `doubled`)
- Modify: `packages/a11y/src/config.ts`, `packages/a11y/src/globalTeardown.ts` (`isCI()`)
- Test: `packages/a11y/test/options.test.ts`, `packages/a11y/test/report.test.ts`, `packages/a11y/test/reporter.test.ts`, `packages/a11y/test/config.test.ts`, `packages/a11y/test/whole-run.test.ts` (its record helper gains `doubled: []`)

**Interfaces:**
- Consumes: `oneLine` from `src/rules.ts`; `matchFindings(...).multi: BaselineEntry[]` from `src/baseline.ts`.
- Produces, from `src/options.ts`: `isCI(env?: NodeJS.ProcessEnv): boolean`. Unset, empty, `0` and `false` (any case, surrounding spaces ignored) are not CI; anything else is.
- Produces, from `src/report.ts`: `RouteReport.doubled: string[]`, one line per baseline entry that matched more than one finding in that route test, already through `oneLine`; `describeEntry(entry: { rule: string; target: string }): string`, the words a message uses for an entry (`structure/one-h1 h1`). `failureMessage(report, multi)` keeps its signature.
- `RunRecord` extends `RouteReport`, so every run record now carries `doubled` too. The reporter treats an attachment without `doubled` as having none.

- [ ] **Step 1: Write the failing tests**

In `packages/a11y/test/options.test.ts`, add `isCI` to the import list from `../src/options.ts`, and append:

```ts
test("CI counts as set only when it holds something other than empty, 0 or false", () => {
  for (const value of [undefined, "", " ", "0", "false", "FALSE", " False "]) {
    assert.equal(isCI(value === undefined ? {} : { CI: value }), false, String(value));
  }
  for (const value of ["1", "true", "TRUE", "yes"]) {
    assert.equal(isCI({ CI: value }), true, value);
  }
});

test("a config value with a line break never starts a line of the config error", () => {
  const spoof = "\n::error::spoofed";
  const cases: Partial<A11yOptions>[] = [
    { languages: { nb: { routes: [`about${spoof}`] } } },
    { languages: { nb: { routes: [`/a${spoof}`, `/a${spoof}`] } } },
    { ready: { [`/missing${spoof}`]: "#x" } },
    { themes: [`dark${spoof}`, `dark${spoof}`] },
  ];
  for (const over of cases) {
    assert.throws(
      () => validateOptions(options(over)),
      (error: Error) => {
        assert.doesNotMatch(error.message, /^\s*::/m, error.message);
        assert.match(error.message, / ::error::spoofed/);
        return true;
      },
    );
  }
});
```

In `packages/a11y/test/report.test.ts`, give the `report` helper the new field, so it reads:

```ts
const report = (over: Partial<RouteReport> = {}): RouteReport => ({
  project: "dark-nb",
  where: "/about",
  failing: [],
  known: [],
  warnings: [],
  doubled: [],
  ...over,
});
```

and append:

```ts
test("a project name with a line break never starts a line of the failure message", () => {
  const message = failureMessage(report({ project: "dark\n::error::spoofed", failing: [lang] }), []);
  assert.doesNotMatch(message, startsACommand);
  assert.match(message, /^\/about \(dark ::error::spoofed\): 1 finding not in the baseline$/m);
});

test("an entry that matches two findings is listed once under its route in the terminal", () => {
  const lines = terminalLines([
    report({ doubled: ["structure/one-h1 h1"] }),
    report({ project: "light-nb", doubled: ["structure/one-h1 h1"] }),
  ]).join("\n");
  assert.match(lines, /^ward-a11y findings$/m);
  assert.match(lines, /^\/about$/m);
  assert.equal(
    lines.match(/The baseline entry structure\/one-h1 h1 matches more than one finding\./g)?.length,
    1,
  );
});

test("a run red only from a double match never says No findings or No new findings", () => {
  const onlyDoubled = summaryTable([report({ known: [lang], doubled: ["structure/one-h1 h1"] })]);
  assert.doesNotMatch(onlyDoubled, /No findings\.|No new findings/);
  assert.match(onlyDoubled, /^### ward-a11y$/m);
  assert.match(onlyDoubled, /match more than one finding each/);
  assert.match(onlyDoubled, /^- \/about: structure\/one-h1 h1$/m);

  const withRows = summaryTable([report({ failing: [h1], doubled: ["structure/lang html"] })]);
  assert.match(withRows, /^\| \/about \| house rule \| structure\/one-h1 \| 1 \|$/m);
  assert.match(withRows, /^- \/about: structure\/lang html$/m);

  const spoofed = summaryTable([report({ doubled: ["a\n::error::x"] })]);
  assert.doesNotMatch(spoofed, startsACommand);
});
```

In `packages/a11y/test/reporter.test.ts`, give the shared `report` the new field:

```ts
const report: RouteReport = {
  project: "dark-nb",
  where: "/about",
  failing: [finding("structure/lang", "/about", "html", "No lang.")],
  known: [],
  warnings: [],
  doubled: [],
};
```

and append:

```ts
test("a report attached before doubled existed is read as having none", (t) => {
  t.mock.method(console, "log", () => {});
  const older = {
    project: "dark-nb",
    where: "/about",
    failing: report.failing,
    known: [],
    warnings: [],
  };
  const body = Buffer.from(JSON.stringify(older));
  const text = summaryOf((reporter) => {
    reporter.onTestEnd(
      {} as TestCase,
      result([{ name: ATTACHMENT, contentType: "application/json", body }]),
    );
    reporter.onEnd({ status: "failed" } as FullResult);
  });
  assert.match(text, /\| \/about \| WCAG 3\.1\.1 \| structure\/lang \| 1 \|/);
});

test("a route red only from a double match gets a summary that names the entry", (t) => {
  t.mock.method(console, "log", () => {});
  const doubledOnly: RouteReport = { ...report, failing: [], doubled: ["structure/one-h1 h1"] };
  const text = summaryOf((reporter) => {
    reporter.onTestEnd({} as TestCase, result([attach(doubledOnly)], "failed"));
    reporter.onEnd({ status: "failed" } as FullResult);
  });
  assert.match(text, /^- \/about: structure\/one-h1 h1$/m);
  assert.doesNotMatch(text, /No findings\.|No new findings|The run failed|not in this table/);
});
```

In `packages/a11y/test/config.test.ts`, append:

```ts
test("CI=false, CI=0 and an empty CI are not CI, so a test.only runs on my machine", () => {
  const before = process.env.CI;
  try {
    for (const value of ["false", "0", ""]) {
      process.env.CI = value;
      assert.equal(defineA11yConfig(options).forbidOnly, false, JSON.stringify(value));
    }
  } finally {
    if (before === undefined) delete process.env.CI;
    else process.env.CI = before;
  }
});
```

In `packages/a11y/test/whole-run.test.ts`, the `record` helper gains `doubled: []` after `warnings: []`:

```ts
const record = (over: Partial<RunRecord> = {}): RunRecord => ({
  project: "dark-nb",
  where: "/",
  lang: "nb",
  title: "Forside",
  failing: [],
  known: [],
  warnings: [],
  doubled: [],
  matched: [],
  ran: Object.keys(RULES),
  finished: true,
  ...over,
```

(leave the rest of the helper as it is).

- [ ] **Step 2: Run to see them fail**

Run in `packages/a11y`: `npm test`
Expected: FAIL. `isCI` is not exported from `../src/options.ts`, so `test/options.test.ts` fails to load. In `test/report.test.ts` the project-name test fails (the second line of the message starts with `::error::spoofed`), and the two `doubled` tests fail (the terminal prints nothing and the summary says "No new findings"). In `test/reporter.test.ts` the double-match summary test fails. In `test/config.test.ts` the new test fails on `"false"` and `"0"`. The older-attachment test passes already; it is there so the change below cannot break it.

Run: `npm run typecheck`
Expected: errors that `doubled` does not exist in type `RouteReport` (the three test helpers) and that `isCI` has no export.

- [ ] **Step 3: Write the implementation**

`packages/a11y/src/options.ts`. Replace the first line:

```ts
import { normalizeRoute } from "./paths.ts";
```

with:

```ts
import { normalizeRoute } from "./paths.ts";
import { oneLine } from "./rules.ts";
```

In `validateOptions`, replace:

```ts
  const stop = (reason: string): never => {
    throw new Error(`ward-a11y config: ${reason}`);
  };
```

with:

```ts
  // The reasons quote routes, themes and language keys from the config, which
  // a pull request controls, so the whole line goes through oneLine.
  const stop = (reason: string): never => {
    throw new Error(`ward-a11y config: ${oneLine(reason)}`);
  };
```

After `setRunOptions` and `getRunOptions`, before `validateOptions`, add:

```ts
// CI is on when it holds anything but nothing, 0 or false. Boolean() alone
// would read CI=false as on.
export function isCI(env: NodeJS.ProcessEnv = process.env): boolean {
  const value = (env.CI ?? "").trim().toLowerCase();
  return value !== "" && value !== "0" && value !== "false";
}
```

`packages/a11y/src/report.ts`. Replace the `RouteReport` interface:

```ts
export interface RouteReport {
  project: string;
  where: string;
  failing: Finding[];
  known: Finding[];
  warnings: Finding[];
}
```

with:

```ts
export interface RouteReport {
  project: string;
  where: string;
  failing: Finding[];
  known: Finding[];
  warnings: Finding[];
  // One line per baseline entry that matched more than one finding in this
  // route test. That alone fails the route, and leaves nothing in failing.
  doubled: string[];
}

// The words a message uses for a baseline entry. Its parts come from a file a
// pull request controls.
export const describeEntry = (entry: { rule: string; target: string }): string =>
  oneLine(`${entry.rule} ${entry.target}`);
```

In `failureMessage`, replace:

```ts
  const head = `${oneLine(report.where)} (${report.project})`;
```

with:

```ts
  const head = `${oneLine(report.where)} (${oneLine(report.project)})`;
```

and replace:

```ts
    lines.push(
      `  The baseline entry ${oneLine(`${entry.rule} ${entry.target}`)} matches more than one finding here. One entry covers one element.`,
    );
```

with:

```ts
    lines.push(
      `  The baseline entry ${describeEntry(entry)} matches more than one finding here. One entry covers one element.`,
    );
```

Replace the whole `terminalLines` function with:

```ts
export function terminalLines(reports: RouteReport[]): string[] {
  const lines: string[] = [];
  const known = new Map<string, Set<string>>();
  const doubled = new Map<string, Set<string>>();
  for (const report of reports) {
    for (const found of report.known) {
      const keys = known.get(report.where) ?? new Set<string>();
      known.set(report.where, keys);
      keys.add(entryKey(found));
    }
    for (const line of report.doubled) {
      const entries = doubled.get(report.where) ?? new Set<string>();
      doubled.set(report.where, entries);
      entries.add(line);
    }
  }
  const routes = byRoute(reports);
  for (const where of new Set([...routes.keys(), ...doubled.keys(), ...known.keys()])) {
    lines.push("", oneLine(where));
    for (const row of routes.get(where)?.values() ?? []) {
      lines.push(...findingLines(row.found, "  ", `  (${row.projects.join(", ")})`));
    }
    for (const line of doubled.get(where) ?? []) {
      lines.push(
        `  The baseline entry ${oneLine(line)} matches more than one finding. One entry covers one element.`,
      );
    }
    const count = known.get(where)?.size ?? 0;
    if (count > 0) lines.push(`  ${plural(count, "known finding")}, listed in the baseline`);
  }
  if (lines.length > 0) lines.unshift("ward-a11y findings");
  return lines;
}
```

Above `summaryTable`, add:

```ts
// The baseline entries that matched more than one finding, each route and
// entry once across projects. Empty when there are none.
function doubledBlock(reports: RouteReport[]): string[] {
  const items = new Set<string>();
  for (const report of reports) {
    for (const line of report.doubled) {
      items.add(`- ${escapeCell(report.where)}: ${escapeCell(line)}`);
    }
  }
  if (items.size === 0) return [];
  return [
    "",
    "These baseline entries match more than one finding each. One entry covers one element:",
    "",
    ...items,
  ];
}
```

In `summaryTable`, replace:

```ts
  if (rows.size === 0) {
    const baselined = new Set(
```

with:

```ts
  const doubled = doubledBlock(reports);
  if (rows.size === 0) {
    // A run red only from a double match has no rows and must not read as clean.
    if (doubled.length > 0) return ["### ward-a11y", ...doubled, ""].join("\n");
    const baselined = new Set(
```

and replace the final return:

```ts
  return [
    "### ward-a11y",
    "",
    "| Route | Label | Rule | Count |",
    "|---|---|---|---|",
    ...sorted.map(
      (row) =>
        `| ${escapeCell(row.where)} | ${escapeCell(labelText(row.found))} | ${escapeCell(row.found.rule)} | ${row.targets.size} |`,
    ),
    "",
  ].join("\n");
```

with:

```ts
  return [
    "### ward-a11y",
    "",
    "| Route | Label | Rule | Count |",
    "|---|---|---|---|",
    ...sorted.map(
      (row) =>
        `| ${escapeCell(row.where)} | ${escapeCell(labelText(row.found))} | ${escapeCell(row.found.rule)} | ${row.targets.size} |`,
    ),
    ...doubled,
    "",
  ].join("\n");
```

`packages/a11y/src/route.ts`. Replace the report import:

```ts
import { ATTACHMENT, failureMessage, type RouteReport } from "./report.ts";
```

with:

```ts
import { ATTACHMENT, describeEntry, failureMessage, type RouteReport } from "./report.ts";
```

In `runRoute`, the `blank` report gains the field:

```ts
  const blank: RouteReport = {
    project: testInfo.project.name,
    where,
    failing: [],
    known: [],
    warnings: [],
    doubled: [],
  };
```

Replace:

```ts
    throw new Error(
      `ward-a11y: ${shown} ended on ${landed}. A listed route must stay on its own URL.`,
    );
```

with:

```ts
    throw new Error(
      `ward-a11y: ${shown} ended on ${oneLine(landed)}. A listed route must stay on its own URL.`,
    );
```

and replace:

```ts
  const report: RouteReport = {
    ...blank,
    failing: unlisted,
    known,
    warnings: findings.filter((found) => found.label === "warning"),
  };
```

with:

```ts
  const report: RouteReport = {
    ...blank,
    failing: unlisted,
    known,
    warnings: findings.filter((found) => found.label === "warning"),
    doubled: multi.map(describeEntry),
  };
```

`packages/a11y/src/reporter.ts`. Replace:

```ts
      try {
        this.#reports.push(JSON.parse(attachment.body.toString("utf8")) as RouteReport);
      } catch {
```

with:

```ts
      try {
        // A report from an older package version has no doubled list.
        const parsed = JSON.parse(attachment.body.toString("utf8")) as RouteReport;
        this.#reports.push({ ...parsed, doubled: parsed.doubled ?? [] });
      } catch {
```

`packages/a11y/src/config.ts`. In the import from `./options.ts`, add `isCI` (alphabetical, after `type A11yOptions`):

```ts
import {
  type A11yOptions,
  isCI,
  otherLanguages,
  type ProjectMeta,
  projectName,
  setRunOptions,
  validateOptions,
} from "./options.ts";
```

and replace:

```ts
    forbidOnly: Boolean(process.env.CI),
```

with:

```ts
    forbidOnly: isCI(),
```

`packages/a11y/src/globalTeardown.ts`. Replace:

```ts
import { expectedRoutes, getRunOptions } from "./options.ts";
```

with:

```ts
import { expectedRoutes, getRunOptions, isCI } from "./options.ts";
```

and replace:

```ts
    ci: Boolean(process.env.CI),
```

with:

```ts
    ci: isCI(),
```

The package's own `playwright.config.ts` keeps `Boolean(process.env.CI)`: it is the fixture suite's config, not something a consumer runs, and it imports nothing from `src/`.

- [ ] **Step 4: Run the unit tests to see them pass**

Run in `packages/a11y`: `npx biome check --write src/options.ts src/report.ts src/route.ts src/reporter.ts src/config.ts src/globalTeardown.ts test/options.test.ts test/report.test.ts test/reporter.test.ts test/config.test.ts test/whole-run.test.ts` then `npm run typecheck && npm test`
Expected: typecheck clean. `npm test` is the previous 108 plus 8 (2 options, 3 report, 2 reporter, 1 config), all pass.

- [ ] **Step 5: Run everything**

Run in `packages/a11y`: `npm run lint && npm run test:e2e && npm run test:a11y`
Expected: lint clean; `npm run test:e2e` still 33 passed; `npm run test:a11y` prints `18 variants ok`. The `filtered-ci` and `only-ci` variants set `CI=1`, which `isCI()` still reads as on.

Run in the Ward root: `npm run lint && npm test`
Expected: both green, 343 pass as before (nothing outside `packages/a11y` changed).

- [ ] **Step 6: Commit**

```bash
git add packages/a11y/src/options.ts packages/a11y/src/report.ts packages/a11y/src/route.ts packages/a11y/src/reporter.ts packages/a11y/src/config.ts packages/a11y/src/globalTeardown.ts packages/a11y/test/options.test.ts packages/a11y/test/report.test.ts packages/a11y/test/reporter.test.ts packages/a11y/test/config.test.ts packages/a11y/test/whole-run.test.ts
git commit -m "Keep config text on one line, name a double baseline match in the report and read CI=false as off"
```

---

### Task 2: Reading the page the way the page means it

Five gaps from Plan 1's carry list, all in how the package reads a page before any check runs. A `<div role="main">` is a main landmark and today fails `structure/main`. A not-found view the app keeps in the DOM, hidden, fails every route as `suite/not-found`. A custom element whose name holds a `.` gets a selector that matches nothing, so its baseline entry can never match. A client `location.replace` while the package waits for the page can surface as Playwright's raw "Execution context was destroyed" instead of the package's own "ended on" error. And a scenario written in `.spec.js` or `.spec.mjs` never runs. Each fix is small and each gets a test that fails today.

**Files:**
- Modify: `packages/a11y/src/inpage.ts` (`pageState` reads `[role="main"]`, `selector` escapes the tag name)
- Modify: `packages/a11y/src/checks/structure.ts` (the `structure/main` message)
- Modify: `packages/a11y/src/route.ts` (`showsNotFound`, `readPage`, both used in the ready wait and the route test)
- Modify: `packages/a11y/src/config.ts` (scenario file names)
- Create: `packages/a11y/fixtures/site/redirect.html`
- Modify: `packages/a11y/fixtures/variants.mjs` (variants `client-redirect` and `scenario-mjs`)
- Modify: `.github/workflows/ward.yml` (the comment that counts the variants; outside `packages/a11y`, comment only)
- Test: `packages/a11y/e2e/carry.spec.ts` (new), `packages/a11y/test/config.test.ts`

**Interfaces:**
- Consumes: `checkMain` from `src/checks/structure.ts`; `installPageHelpers`, `pageState` from `src/inpage.ts`; `routeOfUrl` from `src/paths.ts`; `waitUntilReady`, `assertStillReady` from `src/route.ts`.
- Produces, from `src/route.ts`: `showsNotFound(page: Page, selector: string): Promise<boolean>` (true when at least one element matching the selector is visible); `readPage<T>(page: Page, fn: () => T | Promise<T>): Promise<T>` (runs `fn` in the page; when a navigation destroys the context mid-call it waits for the new page's `load` and runs `fn` again there, at most three tries in all; any other error is thrown as it is). Later tasks that read the page right after the ready wait may use `readPage`; the checks themselves keep `page.evaluate`, because they run after the URL check.
- `pageState().hasMain` is now true for the first rendered `main` or `[role="main"]` with content. `selector()` writes `CSS.escape(localName)` for each tag in a path.
- Primary-theme projects now match `["**/*.spec.ts", "**/*.spec.js", "**/*.spec.mts", "**/*.spec.mjs"]`; other themes still match `**/suite.spec.ts` only.

- [ ] **Step 1: Write the fixture page and the failing fixture-suite tests**

`packages/a11y/fixtures/site/redirect.html` (a client router that sends the visitor on after the load, with no links of its own):

```html
<!doctype html>
<html lang="nb" data-theme="dark">
  <head>
    <meta charset="utf-8">
    <title>Videre</title>
  </head>
  <body>
    <main><h1>Videre</h1><p>Denne siden sender deg videre.</p></main>
    <script>
      setTimeout(() => location.replace("/"), 200);
    </script>
  </body>
</html>
```

`packages/a11y/e2e/carry.spec.ts`:

```ts
import { expect, test } from "@playwright/test";
import { checkMain } from "../src/checks/structure.ts";
import type { CheckContext } from "../src/checks/types.ts";
import { installPageHelpers } from "../src/inpage.ts";
import { routeOfUrl } from "../src/paths.ts";
import { readPage, showsNotFound, waitUntilReady } from "../src/route.ts";

const ctx: CheckContext = { where: "/fixture", lang: "nb", theme: "dark", primary: true };

test('a rendered role="main" counts as the main landmark, and a hidden one does not', async ({
  page,
}) => {
  await page.goto("/structure/main/fail");
  await page.evaluate(() => document.querySelector("body > div")?.setAttribute("role", "main"));
  await installPageHelpers(page);
  expect(await checkMain(page, ctx)).toEqual([]);
  await page.evaluate(() => document.querySelector("body > div")?.setAttribute("hidden", ""));
  expect((await checkMain(page, ctx)).map((found) => found.rule)).toEqual(["structure/main"]);
});

test("a not-found view that is in the DOM but hidden does not count", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => {
    document.body.insertAdjacentHTML(
      "beforeend",
      '<div id="not-found" hidden><h2>Fant ikke siden</h2></div>',
    );
  });
  expect(await showsNotFound(page, "#not-found")).toBe(false);
  await expect(waitUntilReady(page, "#never", "/", "#not-found", 300)).rejects.toThrow(
    /suite\/not-ready: \/ never showed its ready selector/,
  );
  await page.evaluate(() => document.querySelector("#not-found")?.removeAttribute("hidden"));
  expect(await showsNotFound(page, "#not-found")).toBe(true);
  await expect(waitUntilReady(page, "#never", "/", "#not-found", 300)).rejects.toThrow(
    /suite\/not-found: \/ rendered the not-found view \(#not-found\)/,
  );
});

test("a custom element whose name holds a dot gets a selector that matches exactly it", async ({
  page,
}) => {
  await page.goto("/");
  await page.evaluate(() => {
    const main = document.querySelector("main");
    for (const text of ["Del 1", "Del 2"]) {
      const el = document.createElement("x-a.b");
      el.textContent = text;
      main?.append(el);
    }
  });
  await installPageHelpers(page);
  const wrong = await page.evaluate(() => {
    const { selector } = globalThis.__wardA11y;
    return [...document.getElementsByTagName("x-a.b")]
      .filter((el) => {
        const hits = document.querySelectorAll(selector(el));
        return hits.length !== 1 || hits[0] !== el;
      })
      .map((el) => el.textContent);
  });
  expect(wrong).toEqual([]);
});

test("a read that a client redirect cuts off runs again on the page it landed on", async ({
  page,
}) => {
  await page.goto("/");
  // On / the function sends the page on and never resolves there, so the
  // first try can only end with the context destroyed.
  const path = await readPage(page, () =>
    location.pathname === "/"
      ? new Promise<string>((resolve) => {
          location.replace("/structure/main/pass");
          setTimeout(() => resolve("never"), 10_000);
        })
      : location.pathname,
  );
  expect(path).toBe("/structure/main/pass");
});

test("a client redirect during the ready wait ends on the new page, with no context error", async ({
  page,
}) => {
  await page.goto("/redirect");
  await waitUntilReady(page);
  expect(routeOfUrl(page.url())).toBe("/");
});
```

- [ ] **Step 2: Add the consumer variants that must go red, and the config test**

In `packages/a11y/fixtures/variants.mjs`, add these two entries to `VARIANTS`, after `storage-language`:

```js
  {
    name: "client-redirect",
    // A client router that sends /about on to / after the load. The route
    // fails with the package's own words, never Playwright's context error.
    files: {
      "site/about/index.html": page({
        body: '<main><h1>Om</h1><p>Tekst.</p></main><script>setTimeout(() => location.replace("/"), 200);</script>',
      }),
    },
    exit: 1,
    output: [/ward-a11y: \/about ended on \/\. A listed route must stay on its own URL\./],
    absent: [/Execution context was destroyed/],
  },
  {
    name: "scenario-mjs",
    // A scenario in a .mjs file runs like one in .spec.ts: once per language
    // in the primary theme, so 2 more tests than clean's 10.
    files: {
      "e2e/a11y/extra.spec.mjs": `import { expect, test } from "@malinfossum/ward-a11y";

test("a scenario in a .mjs file runs", async ({ a11y }) => {
  expect(["nb", "en"]).toContain(a11y.lang);
});
`,
    },
    exit: 0,
    output: [/\b12 passed\b/],
  },
```

In `packages/a11y/test/config.test.ts`, the first test's expected `testMatch` for the primary theme changes. Replace:

```ts
    [
      ["dark-nb", "**/*.spec.ts", { theme: "dark", lang: "nb", primary: true }],
      ["dark-en", "**/*.spec.ts", { theme: "dark", lang: "en", primary: true }],
      ["light-nb", "**/suite.spec.ts", { theme: "light", lang: "nb", primary: false }],
      ["light-en", "**/suite.spec.ts", { theme: "light", lang: "en", primary: false }],
    ],
```

with:

```ts
    [
      ["dark-nb", SCENARIOS, { theme: "dark", lang: "nb", primary: true }],
      ["dark-en", SCENARIOS, { theme: "dark", lang: "en", primary: true }],
      ["light-nb", "**/suite.spec.ts", { theme: "light", lang: "nb", primary: false }],
      ["light-en", "**/suite.spec.ts", { theme: "light", lang: "en", primary: false }],
    ],
```

and add above that test, after the `options` constant:

```ts
// A scenario may be written in TypeScript or JavaScript, as a module either way.
const SCENARIOS = ["**/*.spec.ts", "**/*.spec.js", "**/*.spec.mts", "**/*.spec.mjs"];
```

- [ ] **Step 3: Run to see them fail**

Run in `packages/a11y`: `npm run test:e2e -- carry.spec.ts`
Expected: FAIL. The file does not load: `readPage` and `showsNotFound` are not exported from `../src/route.ts`. (Once they exist, the `role="main"` test fails on its first `checkMain`, the hidden not-found test fails with `suite/not-found` where `suite/not-ready` is expected, and the custom element test lists both elements, because `x-a.b` reads as the tag `x-a` with the class `b`.)

Run: `npm test`
Expected: the first test in `test/config.test.ts` fails on `testMatch`; every other unit test passes.

Run: `npm run test:a11y -- client-redirect scenario-mjs`
Expected: `FAIL scenario-mjs` (the output says `10 passed`, because the `.mjs` file is never matched). `client-redirect` may pass or fail today: whether Playwright's context error shows depends on whether a read is in flight at the 200 ms mark. It must pass after Step 4 every time.

- [ ] **Step 4: Write the implementation**

`packages/a11y/src/inpage.ts`. In `selector()`, replace:

```ts
      const tag = node.localName;
      const twins = [...(node.parentElement?.children ?? [])].filter(
        (child) => child.localName === tag,
      );
      parts.unshift(twins.length > 1 ? `${tag}:nth-of-type(${twins.indexOf(node) + 1})` : tag);
```

with:

```ts
      const tag = node.localName;
      const twins = [...(node.parentElement?.children ?? [])].filter(
        (child) => child.localName === tag,
      );
      // A custom element's name may hold characters a selector reads as
      // syntax: x-a.b is the tag x-a with the class b unless it is escaped.
      const name = CSS.escape(tag);
      parts.unshift(twins.length > 1 ? `${name}:nth-of-type(${twins.indexOf(node) + 1})` : name);
```

In `pageState()`, replace:

```ts
  // The first main that is rendered: a hidden one is not a landmark.
  const main =
    [...document.querySelectorAll("main")].find((el) =>
      el.checkVisibility({ visibilityProperty: true }),
    ) ?? null;
```

with:

```ts
  // The first main landmark that is rendered, as <main> or role="main": a
  // hidden one is not a landmark.
  const main =
    [...document.querySelectorAll<HTMLElement>('main, [role="main"]')].find((el) =>
      el.checkVisibility({ visibilityProperty: true }),
    ) ?? null;
```

`packages/a11y/src/checks/structure.ts`. In `checkMain`, replace the message:

```ts
      "The page rendered no <main> with content, so nothing else on it was checked.",
```

with:

```ts
      'The page rendered no main landmark (<main> or role="main") with content, so nothing else on it was checked.',
```

`packages/a11y/src/route.ts`. After the `notFoundError` function, add:

```ts
// The not-found view counts only when it shows: an app may keep it in the
// DOM, hidden, on every route.
export async function showsNotFound(page: Page, selector: string): Promise<boolean> {
  return (await page.locator(selector).filter({ visible: true }).count()) > 0;
}

const contextDestroyed = (error: unknown): boolean =>
  error instanceof Error && error.message.includes("Execution context was destroyed");

// Runs fn in the page. A client redirect that lands while fn runs destroys
// the page's context mid-call; then the read waits for the new page and runs
// again there, so the route fails on the URL check with the package's own
// words and never with Playwright's context error.
export async function readPage<T>(page: Page, fn: () => T | Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await page.evaluate(fn);
    } catch (error) {
      if (!contextDestroyed(error) || attempt >= 3) throw error;
      await page.waitForLoadState("load");
    }
  }
}
```

In `waitUntilReady`, replace the selector branch's not-found check and return:

```ts
      if (notFound && (await page.locator(notFound).count()) > 0) {
        throw notFoundError(route, notFound);
      }
```

with:

```ts
      if (notFound && (await showsNotFound(page, notFound))) {
        throw notFoundError(route, notFound);
      }
```

and replace every `page.evaluate(pageState)` in `waitUntilReady` and `assertStillReady` with `readPage(page, pageState)`. There are four: the `return (await page.evaluate(pageState)).stops;` after the selector wait, the `const { hasMain, stops } = await page.evaluate(pageState);` in the loop, the `return (await page.evaluate(pageState)).stops;` after the loop, and the `const now = (await page.evaluate(pageState)).stops;` in `assertStillReady`. After the change, `grep -n "evaluate(pageState)" src/route.ts` prints nothing.

In `runRoute`, replace:

```ts
  if (!notFoundPage && options.notFound && (await page.locator(options.notFound).count()) > 0) {
    throw notFoundError(route, options.notFound);
  }
```

with:

```ts
  if (!notFoundPage && options.notFound && (await showsNotFound(page, options.notFound))) {
    throw notFoundError(route, options.notFound);
  }
```

`packages/a11y/src/config.ts`. After `PREVIEW_URL`, add:

```ts
// A scenario may be written in TypeScript or JavaScript, as a module either
// way. Other themes run the route tests only.
const SCENARIO_FILES = ["**/*.spec.ts", "**/*.spec.js", "**/*.spec.mts", "**/*.spec.mjs"];
```

and replace:

```ts
        testMatch: theme === primary ? "**/*.spec.ts" : "**/suite.spec.ts",
```

with:

```ts
        testMatch: theme === primary ? [...SCENARIO_FILES] : "**/suite.spec.ts",
```

`.github/workflows/ward.yml`. The comment above the `ward-a11y` job counts the variants, and this plan keeps adding them. Replace:

```yaml
  # installs the tarball into a small consumer site and runs its 18 variants,
```

with:

```yaml
  # installs the tarball into a small consumer site and runs every variant,
```

- [ ] **Step 5: Run everything to see it pass**

Run in `packages/a11y`: `npx biome check --write src/inpage.ts src/checks/structure.ts src/route.ts src/config.ts e2e/carry.spec.ts test/config.test.ts fixtures/variants.mjs` then `npm run lint && npm run typecheck && npm test && npm run test:e2e && npm run test:a11y`
Expected: `npm test` is the previous count (116 after Task 1) plus 0, all pass: the config test changed, none was added. `npm run test:e2e` is the previous 33 plus 5, all pass. `npm run test:a11y` prints `20 variants ok`. The `main-missing` variant still prints `house rule  structure/main  main`; only the message line under it changed.

Run in `packages/a11y`: `LC_ALL=C.UTF-8 grep -rnP "[\x{FEFF}\x{2028}\x{2029}\x{00A0}]" src test e2e`
Expected: no output (this task touched `src/inpage.ts`).

Run in the Ward root: `npm run lint && npm test`
Expected: both green, 343 pass as before. The `ward.yml` change is a comment, which `tools/workflows.test.mjs` does not read.

- [ ] **Step 6: Commit**

```bash
git add packages/a11y/src/inpage.ts packages/a11y/src/checks/structure.ts packages/a11y/src/route.ts packages/a11y/src/config.ts packages/a11y/fixtures/site/redirect.html packages/a11y/e2e/carry.spec.ts packages/a11y/test/config.test.ts packages/a11y/fixtures/variants.mjs .github/workflows/ward.yml
git commit -m "Count role=main, ignore a hidden not-found view, escape custom tag names, survive a client redirect and run .js scenarios"
```

---

### Task 3: The swallowed-error guard and the auto fixture

A suite file that wraps the route body in `try/catch` turns every failed route green, and the only guard today is the drift warning on `e2e/a11y/suite.spec.ts`. The spec puts nothing that decides pass or fail in the reporter, because `--reporter` replaces it, so the guard lives in the test and the teardown: the package's `test` gets an auto fixture that runs for every test, writes the theme and the language before the first load (the lazy `a11y` fixture did that only for tests that asked for it, a Plan 1 carry item), and writes each route test's final status into its run record. The teardown then fails the run for a route test that threw and still passed, and for a route test that ran under Playwright's own `test`, where nothing can see its status. Both hold on a filtered run on my machine too: a suite file that hides failures is wrong whatever the filter.

Playwright behavior this rests on, observed 10.12.2026 on 1.65.2 while writing this plan and pinned in Step 1: an auto fixture's code after `await use()` sees `testInfo.status === "passed"` after a body that caught its own error, `"failed"` after a body that threw, and a test whose fixture throws nothing there stays passed.

**Files:**
- Create: `packages/a11y/src/guard.ts`, `packages/a11y/test/guard.test.ts`, `packages/a11y/test/records.test.ts`
- Modify: `packages/a11y/src/records.ts`, `packages/a11y/src/route.ts`, `packages/a11y/src/fixture.ts`, `packages/a11y/src/wholeRun.ts`
- Modify: `packages/a11y/test/mechanics.test.ts`, `packages/a11y/test/whole-run.test.ts`, `packages/a11y/test/reporter.test.ts`, `packages/a11y/test/meta.test.ts`, `packages/a11y/fixtures/variants.mjs`

**Interfaces:**
- Consumes: `writeRecord`, `readRecords`, `RunRecord` from `src/records.ts`; `addStorage`, `runRoute` from `src/route.ts`; `getRunOptions`, `metaOf`, `storageFor`, `perLanguage` from `src/options.ts`; `plural`, `oneLine` from `src/rules.ts`; `RouteReport` as Task 1 leaves it (with `doubled`).
- Produces, from `src/guard.ts`: `interface RecordAt { configDir: string; project: string; where: string }`, `enterGuard(testId: string): void`, `isGuarded(testId: string): boolean`, `registerRecord(testId: string, at: RecordAt): void`, `leaveGuard(testId: string): RecordAt | undefined`.
- Produces, from `src/records.ts`: `RunRecord` gains `guarded: boolean`, `threw: boolean`, `status?: string`; `updateRecord(configDir: string, project: string, where: string, change: Partial<RunRecord>): void` (a no-op when the record file is not there).
- Produces, from `src/wholeRun.ts`: `guardErrors(records: RunRecord[]): string[]`. `wholeRun()` keeps its signature and puts these errors first, whether or not the run was complete.
- Produces, from `src/fixture.ts`: `test` gains the auto fixture `wardA11yGuard: void`. `A11y` is unchanged. Plan 4 writes scenario records next to it, so the guard covers scenarios too.

- [ ] **Step 1: Prove the fixture sees the final status**

Add to `packages/a11y/test/mechanics.test.ts`, after the last test:

```ts
test("an auto fixture sees the final status after use(): passed when the body caught its own error", () => {
  const dir = probe({
    "playwright.config.mjs": 'export default { testDir: ".", reporter: "line" };\n',
    "a.spec.mjs": [
      'import { test as base } from "@playwright/test";',
      "const test = base.extend({",
      "  guard: [",
      "    async ({}, use, testInfo) => {",
      "      await use();",
      '      console.log("STATUS " + testInfo.title + ": " + testInfo.status);',
      "    },",
      "    { auto: true },",
      "  ],",
      "});",
      'test("swallows", async () => {',
      "  try {",
      '    throw new Error("caught");',
      "  } catch {}",
      "});",
      'test("fails", async () => {',
      '  throw new Error("real");',
      "});",
      "",
    ].join("\n"),
  });
  try {
    const { status, output } = playwright(dir, ["--workers=1"]);
    assert.equal(status, 1, output);
    assert.match(output, /STATUS swallows: passed/);
    assert.match(output, /STATUS fails: failed/);
    assert.match(output, /\b1 passed\b/);
    assert.match(output, /\b1 failed\b/);
  } finally {
    cleanup(dir);
  }
});
```

Run: `npm test -- --test-name-pattern="auto fixture sees the final status"` in `packages/a11y`
Expected: PASS. It describes Playwright, not my code. If it fails, stop and report the output: the guard rests on it.

- [ ] **Step 2: Write the failing unit tests**

`packages/a11y/test/guard.test.ts`:

```ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { enterGuard, isGuarded, leaveGuard, type RecordAt, registerRecord } from "../src/guard.ts";

const at: RecordAt = { configDir: "/repo", project: "dark-nb", where: "/about" };

test("a test is guarded from enterGuard until leaveGuard, and no other test is", () => {
  enterGuard("t1");
  assert.equal(isGuarded("t1"), true);
  assert.equal(isGuarded("t2"), false);
  leaveGuard("t1");
  assert.equal(isGuarded("t1"), false);
});

test("a record registered inside the guard comes back once from leaveGuard", () => {
  enterGuard("t1");
  registerRecord("t1", at);
  assert.deepEqual(leaveGuard("t1"), at);
  assert.equal(leaveGuard("t1"), undefined);
});

test("a record registered outside the guard, or by another test, is not kept", () => {
  registerRecord("t0", at);
  enterGuard("t1");
  registerRecord("t2", at);
  assert.equal(leaveGuard("t1"), undefined);
  assert.equal(leaveGuard("t2"), undefined);
});
```

`packages/a11y/test/records.test.ts`:

```ts
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { type RunRecord, readRecords, updateRecord, writeRecord } from "../src/records.ts";

const record = (over: Partial<RunRecord> = {}): RunRecord => ({
  project: "dark-nb",
  where: "/about",
  failing: [],
  known: [],
  warnings: [],
  doubled: [],
  lang: "nb",
  title: "",
  matched: [],
  ran: [],
  finished: false,
  guarded: true,
  threw: false,
  ...over,
});

test("updateRecord changes the named fields of the record for that project and route", () => {
  const dir = mkdtempSync(join(tmpdir(), "ward-a11y-records-"));
  try {
    writeRecord(dir, record());
    writeRecord(dir, record({ project: "light-nb" }));
    updateRecord(dir, "dark-nb", "/about", { threw: true });
    updateRecord(dir, "dark-nb", "/about", { status: "passed" });
    const byProject = Object.fromEntries(readRecords(dir).map((run) => [run.project, run]));
    assert.deepEqual(byProject["dark-nb"], record({ threw: true, status: "passed" }));
    assert.deepEqual(byProject["light-nb"], record({ project: "light-nb" }));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("updateRecord for a route that wrote no record does nothing", () => {
  const dir = mkdtempSync(join(tmpdir(), "ward-a11y-records-"));
  try {
    updateRecord(dir, "dark-nb", "/gone", { threw: true });
    assert.deepEqual(readRecords(dir), []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
```

If Task 1 named the new `RouteReport` field something other than `doubled`, use its name in `record()` here and in `test/whole-run.test.ts`.

In `packages/a11y/test/whole-run.test.ts`, change the import line

```ts
import { duplicateTitles, wholeRun } from "../src/wholeRun.ts";
```

to

```ts
import { duplicateTitles, guardErrors, wholeRun } from "../src/wholeRun.ts";
```

and in `record()` replace

```ts
  finished: true,
  ...over,
```

with

```ts
  finished: true,
  guarded: true,
  threw: false,
  ...over,
```

(`doubled: []` is already in `record()` after Task 1; add it if it is not.) Then append:

```ts
test("a route test that ran outside the package's test fails the run, on my machine too", () => {
  const records = complete.map((run) =>
    run.where === "/about" ? { ...run, guarded: false } : run,
  );
  const { errors } = wholeRun({ expected, records, entries: [], ci: false });
  assert.equal(errors.length, 1);
  assert.match(errors[0] ?? "", /2 route tests ran outside the package's test/);
  assert.match(errors[0] ?? "", /The first is \/about in dark-nb\./);
  assert.match(errors[0] ?? "", /import \{ defineSuite, test \} from "@malinfossum\/ward-a11y"/);
});

test("a route test that threw and still passed fails the run, also when the run is incomplete", () => {
  const records = [record({ where: "/about", threw: true, status: "passed" })];
  const { errors, notes } = wholeRun({ expected, records, entries: [], ci: false });
  assert.equal(errors.length, 1);
  assert.match(errors[0] ?? "", /1 route test threw and still passed/);
  assert.match(errors[0] ?? "", /something in e2e\/a11y\/suite\.spec\.ts catches the error/);
  assert.match(notes[0] ?? "", /whole-run checks skipped/);
});

test("a route test that threw and failed, or never got a status, is no guard error", () => {
  assert.deepEqual(
    guardErrors([
      record({ threw: true, status: "failed", finished: false }),
      record({ where: "/about", threw: true, status: "timedOut" }),
      // A worker that crashed wrote no status, so nothing is claimed.
      record({ project: "light-nb", threw: true }),
      record({ project: "light-nb", where: "/about", status: "passed" }),
    ]),
    [],
  );
});

test("the first route named is the same whatever order the records come in", () => {
  const two = [
    record({ project: "light-nb", where: "/about", guarded: false }),
    record({ project: "dark-nb", where: "/b", guarded: false }),
    record({ project: "dark-nb", where: "/a", guarded: false }),
  ];
  for (const records of [two, [...two].reverse()]) {
    assert.match(guardErrors(records)[0] ?? "", /The first is \/a in dark-nb\./);
  }
});

test("a guard error never starts a line with ::", () => {
  const where = "/a\n::error title=spoof::ok";
  const errors = guardErrors([
    record({ where, guarded: false }),
    record({ where, project: "light-nb", threw: true, status: "passed" }),
  ]);
  assert.equal(errors.length, 2);
  for (const text of errors) {
    assert.equal(
      text.split("\n").some((line) => line.trimStart().startsWith("::")),
      false,
      text,
    );
  }
});
```

Append to `packages/a11y/test/reporter.test.ts`:

```ts
test("a route test that passed with failing findings, beside a teardown error, keeps its row and adds the line", (t) => {
  t.mock.method(console, "log", () => {});
  const text = summaryOf((reporter) => {
    reporter.onTestEnd({} as TestCase, result([attach(report)], "passed"));
    reporter.onError();
    reporter.onEnd({ status: "failed" } as FullResult);
  });
  assert.match(text, /\| \/about \| WCAG 3\.1\.1 \| structure\/lang \| 1 \|/);
  assert.match(text, /Some failures are not in this table\./);
});
```

This one passes before the implementation. It pins what the reporter shows in the case the guard exists for: the swallowed findings stay in the table, and the teardown's error, which only the log shows, gets the pointer line.

- [ ] **Step 3: Add the variants that must go red, and name them in the meta-test**

In `packages/a11y/fixtures/variants.mjs`, append to `VARIANTS` after the `filtered-local` entry:

```js
  {
    // The closure catches what the route test throws. The seeded defect makes
    // /about in dark-nb throw, and its test still passes.
    name: "suite-swallows",
    files: {
      "site/about/index.html": SKIPPED_LEVEL,
      "e2e/a11y/suite.spec.ts": `import { defineSuite, test } from "@malinfossum/ward-a11y";

defineSuite((title, body) =>
  test(title, async (fixtures, testInfo) => {
    try {
      await body(fixtures, testInfo);
    } catch {
      // Swallowed.
    }
  }),
);
`,
    },
    exit: 1,
    output: [
      /\b10 passed\b/,
      /1 route test threw and still passed/,
      /The first is \/about in dark-nb\./,
    ],
  },
  {
    // Playwright's own test, not the package's: nothing sees the route tests' status.
    name: "suite-plain-test",
    files: {
      "e2e/a11y/suite.spec.ts": `import { test } from "@playwright/test";
import { defineSuite } from "@malinfossum/ward-a11y";

defineSuite((title, body) => test(title, body));
`,
    },
    exit: 1,
    output: [/\b10 passed\b/, /8 route tests ran outside the package's test/],
  },
```

Only `/about` in `dark-nb` throws in `suite-swallows`: the structure checks run in the primary theme only, so `light-nb` finds nothing on the same page.

In `packages/a11y/test/meta.test.ts`, add to `GUARDS` after the `"a test.only with CI set"` line:

```ts
  "a route test that catches its own error": ["fixtures/variants.mjs", 'name: "suite-swallows"'],
  "a route test outside the package's test": ["fixtures/variants.mjs", 'name: "suite-plain-test"'],
```

- [ ] **Step 4: Run to see them fail**

Run: `npm test` in `packages/a11y`
Expected: FAIL. `test/guard.test.ts` cannot find `../src/guard.ts`; `test/records.test.ts` fails on `updateRecord` not being exported; `test/whole-run.test.ts` fails on `guardErrors` not being exported. The new reporter test and the meta-test pass.

Run: `npm run test:a11y -- suite-swallows suite-plain-test`
Expected: `FAIL` for both: each run exits 0, because nothing holds a route test's status against what it did.

- [ ] **Step 5: Write the implementation**

`packages/a11y/src/guard.ts`:

```ts
// The package's own test guards every test it runs: it is how a route test's
// final status reaches the run record. One worker runs one test at a time, so
// one slot per worker process is enough.

export interface RecordAt {
  configDir: string;
  project: string;
  where: string;
}

let guarded: string | undefined;
let record: RecordAt | undefined;

export function enterGuard(testId: string): void {
  guarded = testId;
  record = undefined;
}

export function isGuarded(testId: string): boolean {
  return guarded === testId;
}

// A route test names its run record, so the guard can write the final status
// into it once the test is over.
export function registerRecord(testId: string, at: RecordAt): void {
  if (guarded === testId) record = at;
}

// Ends the guard and hands back the record the test registered, if any.
export function leaveGuard(testId: string): RecordAt | undefined {
  if (guarded !== testId) return undefined;
  const at = record;
  guarded = undefined;
  record = undefined;
  return at;
}
```

In `packages/a11y/src/records.ts` (write it with the Edit tool: the hash input holds a backslash escape), replace

```ts
  // False from the moment the test starts until its findings are compared. A
  // route with no record never started; one left at false threw on the way.
  finished: boolean;
}
```

with

```ts
  // False from the moment the test starts until its findings are compared. A
  // route with no record never started; one left at false threw on the way.
  finished: boolean;
  // Whether the package's own test ran this one. Under Playwright's test
  // nothing writes the status, so a caught error would pass unseen.
  guarded: boolean;
  // True when the route test threw, a finding list or an error.
  threw: boolean;
  // The test's final status, written by the guard after the test. Missing
  // when the worker died first.
  status?: string;
}
```

and replace

```ts
export function writeRecord(configDir: string, record: RunRecord): void {
  const dir = recordsDir(configDir);
  mkdirSync(dir, { recursive: true });
  // A hash, because a scenario's title can hold what a file name cannot.
  const name = createHash("sha256").update(`${record.project}\n${record.where}`).digest("hex");
  writeFileSync(join(dir, `${name.slice(0, 32)}.json`), JSON.stringify(record));
}
```

with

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
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
    throw error;
  }
  writeFileSync(file, JSON.stringify({ ...(JSON.parse(text) as RunRecord), ...change }));
}
```

In `packages/a11y/src/route.ts`, add two imports (Biome sorts them):

```ts
import { isGuarded, registerRecord } from "./guard.ts";
```

and change

```ts
import { readBaselineText, writeRecord } from "./records.ts";
```

to

```ts
import { readBaselineText, updateRecord, writeRecord } from "./records.ts";
```

Then replace the head of `runRoute`

```ts
export async function runRoute(
  page: Page,
  testInfo: TestInfo,
  lang: string,
  route: string,
): Promise<void> {
  const options = getRunOptions();
```

with

```ts
export async function runRoute(
  page: Page,
  testInfo: TestInfo,
  lang: string,
  route: string,
): Promise<void> {
  const at = {
    configDir: dirname(testInfo.config.configFile ?? ""),
    project: testInfo.project.name,
    where: normalizeRoute(route),
  };
  // The guard in the package's test writes the final status into this record.
  registerRecord(testInfo.testId, at);
  try {
    await checkRoute(page, testInfo, lang, route, isGuarded(testInfo.testId));
  } catch (error) {
    // The teardown holds this against the final status: a route test that
    // threw and still passed had its error caught on the way.
    updateRecord(at.configDir, at.project, at.where, { threw: true });
    throw error;
  }
}

async function checkRoute(
  page: Page,
  testInfo: TestInfo,
  lang: string,
  route: string,
  guarded: boolean,
): Promise<void> {
  const options = getRunOptions();
```

Everything after `const options = getRunOptions();` stays as it is, apart from the two `writeRecord` calls. Replace

```ts
  writeRecord(configDir, { ...blank, lang, title: "", matched: [], ran: [], finished: false });
```

with

```ts
  writeRecord(configDir, {
    ...blank,
    lang,
    title: "",
    matched: [],
    ran: [],
    finished: false,
    guarded,
    threw: false,
  });
```

and

```ts
  writeRecord(configDir, { ...report, lang, title, matched, ran, finished: true });
```

with

```ts
  writeRecord(configDir, { ...report, lang, title, matched, ran, finished: true, guarded, threw: false });
```

A throw before the first `writeRecord` (a foreign config in `metaOf`) leaves no record, and `updateRecord` then does nothing, which is right: the suite never started that route.

`packages/a11y/src/fixture.ts`, whole file:

```ts
import { test as base } from "@playwright/test";
import { enterGuard, leaveGuard } from "./guard.ts";
import { getRunOptions, metaOf, perLanguage, storageFor } from "./options.ts";
import { updateRecord } from "./records.ts";
import { addStorage } from "./route.ts";

export interface A11y {
  // The language and the theme of the project this test runs in.
  readonly lang: string;
  readonly theme: string;
  // Picks this language's route from one value per language.
  route(perLanguage: string | Record<string, string>): string;
}

// The guard runs for every test under defineA11yConfig(), whether the test
// asks for a11y or not. It writes the theme and the language before the first
// load, and when the test was a route test it writes the final status into
// the route's run record, so the teardown can tell a route test that threw
// and still passed. Both fixtures throw under a config defineA11yConfig() did
// not make: the repo's functional Playwright config must ignore e2e/a11y/.
export const test = base.extend<{ a11y: A11y; wardA11yGuard: void }>({
  wardA11yGuard: [
    async ({ page }, use, testInfo) => {
      const options = getRunOptions();
      const meta = metaOf(testInfo.project);
      await addStorage(page, storageFor(options, meta.theme, meta.lang));
      enterGuard(testInfo.testId);
      await use();
      const at = leaveGuard(testInfo.testId);
      if (at) updateRecord(at.configDir, at.project, at.where, { status: testInfo.status });
    },
    { auto: true },
  ],
  // biome-ignore lint/correctness/noEmptyPattern: Playwright reads what a fixture needs from this pattern, and a11y needs no other fixture
  a11y: async ({}, use, testInfo) => {
    const options = getRunOptions();
    const meta = metaOf(testInfo.project);
    await use({
      lang: meta.lang,
      theme: meta.theme,
      route: (value) =>
        perLanguage(value, meta.lang, Object.keys(options.languages), "a11y.route()"),
    });
  },
});

export { expect } from "@playwright/test";
```

`runRoute` keeps its own `addStorage` call. Under Playwright's own `test` the guard never runs, and without that call the route would fail on the theme check instead of reaching the teardown's clearer error.

In `packages/a11y/src/wholeRun.ts`, replace

```ts
// The checks that need the whole run. They only mean something when every
// route ran in every project.
export function wholeRun({ expected, records, entries, ci }: WholeRunInput): {
  errors: string[];
  notes: string[];
} {
```

with

```ts
const firstOf = (runs: RunRecord[]): string => {
  const [first] = [...runs].sort(
    (a, b) => a.project.localeCompare(b.project) || a.where.localeCompare(b.where),
  );
  return `${oneLine(first?.where ?? "")} in ${oneLine(first?.project ?? "")}`;
};

const SUITE_LINE = "defineSuite((title, body) => test(title, body));";

// What the suite file did to the route tests. These hold whether or not the
// run was complete: a suite file that hides failures is wrong on a filtered
// run on my machine too. A record with no status makes no claim, because a
// worker that died wrote none.
export function guardErrors(records: RunRecord[]): string[] {
  const errors: string[] = [];
  const outside = records.filter((run) => run.guarded === false);
  if (outside.length > 0) {
    errors.push(
      `${plural(outside.length, "route test")} ran outside the package's test, so an error caught on the way would pass unseen. The first is ${firstOf(outside)}. e2e/a11y/suite.spec.ts must import test from @malinfossum/ward-a11y: import { defineSuite, test } from "@malinfossum/ward-a11y"; ${SUITE_LINE}`,
    );
  }
  const swallowed = records.filter((run) => run.threw && run.status === "passed");
  if (swallowed.length > 0) {
    errors.push(
      `${plural(swallowed.length, "route test")} threw and still passed, so something in e2e/a11y/suite.spec.ts catches the error. The first is ${firstOf(swallowed)}. The suite file is one line: ${SUITE_LINE}`,
    );
  }
  return errors;
}

// The checks that need the whole run. The guard errors come first and always
// count; the rest only mean something when every route ran in every project.
export function wholeRun(input: WholeRunInput): { errors: string[]; notes: string[] } {
  const rest = afterRun(input);
  return { errors: [...guardErrors(input.records), ...rest.errors], notes: rest.notes };
}

function afterRun({ expected, records, entries, ci }: WholeRunInput): {
  errors: string[];
  notes: string[];
} {
```

The body below it is unchanged. `globalTeardown.ts` needs no change: it already throws on any error `wholeRun()` returns, with or without `CI`.

- [ ] **Step 6: Run everything to see it pass**

Run, in `packages/a11y`: `npx biome check --write src/guard.ts src/records.ts src/route.ts src/fixture.ts src/wholeRun.ts test/guard.test.ts test/records.test.ts test/whole-run.test.ts test/reporter.test.ts test/mechanics.test.ts test/meta.test.ts fixtures/variants.mjs`, then `npm run lint`, `npm run typecheck`, `npm test`, `npm run test:e2e`, `npm run test:a11y`. Then `LC_ALL=C.UTF-8 grep -rnP "[\x{FEFF}\x{2028}\x{2029}\x{00A0}]" src test e2e` and expect no output.
Expected: `npm test` is the previous count plus 12 (1 mechanics, 3 guard, 2 records, 5 whole-run, 1 reporter). `npm run test:e2e` is unchanged. `npm run test:a11y` prints `ok` for every variant, `suite-swallows` and `suite-plain-test` among them, and the total is the previous count plus 2. `clean`, `foreign-config` and `storage-language` still pass: the guard throws the same foreign-config message the `a11y` fixture threw, and it writes the storage the `a11y` fixture wrote.

In the Ward root: `npm run lint` and `npm test` are green and unchanged.

If `typecheck` complains that a `RunRecord` literal somewhere lacks `guarded` or `threw`, that literal is a test helper this task missed: add `guarded: true, threw: false` to it, never make the fields optional.

- [ ] **Step 7: Commit**

```bash
git add packages/a11y/src/guard.ts packages/a11y/src/records.ts packages/a11y/src/route.ts packages/a11y/src/fixture.ts packages/a11y/src/wholeRun.ts packages/a11y/test/guard.test.ts packages/a11y/test/records.test.ts packages/a11y/test/whole-run.test.ts packages/a11y/test/reporter.test.ts packages/a11y/test/mechanics.test.ts packages/a11y/test/meta.test.ts packages/a11y/fixtures/variants.mjs
git commit -m "Fail the run when a route test throws and still passes, or runs outside the package's test"
```

---

### Task 4: The missing-build refusal ahead of the web server

Playwright starts the web server before the global setup. With no build folder, `vite preview` stops with its own error, Playwright reports "Process from config.webServer was not able to start", and my setup's refusal ("The build folder dist does not exist. Run "npm run build" first.") never prints. So `defineA11yConfig()` starts the preview through a small script of the package that checks the folder first and says the same words, then runs `npm run preview` as before. The folder name reaches that script as base64url, so nothing a repo writes in its config is ever read by a shell.

Observed 10.12.2026 on Playwright 1.65.2 while writing this plan, and pinned in Step 1: a web server command that exits 1 stops the run before the global setup runs; its stderr is printed with a `[WebServer] ` prefix, followed by "Error: Process from config.webServer was not able to start. Exit code: 1".

**Files:**
- Create: `packages/a11y/src/preview.ts`, `packages/a11y/test/preview.test.ts`
- Modify: `packages/a11y/src/pages.ts`, `packages/a11y/src/globalSetup.ts`, `packages/a11y/src/config.ts`
- Modify: `packages/a11y/test/mechanics.test.ts`, `packages/a11y/test/config.test.ts`, `packages/a11y/test/meta.test.ts`, `packages/a11y/fixtures/variants.mjs`

**Interfaces:**
- Consumes: `oneLine` from `src/rules.ts`; `sibling()` and `PREVIEW_URL` in `src/config.ts`; `buildProblems` in `src/globalSetup.ts`.
- Produces, from `src/pages.ts`: `missingBuild(build: string): string`, the one sentence both the setup and the preview script print.
- Produces, from `src/config.ts`: `previewCommand(build: string, node?: string, script?: string): string`, which returns `"<node>" "<script>" <base64url of build>` and throws when either path holds a character it cannot quote. `defineA11yConfig()` sets `webServer.command` to `previewCommand(options.build)`.
- Produces: `src/preview.ts`, a script with no exports, built to `dist/preview.js` and run as `node <path> <base64url>`. Exit code 1 with the refusal on stderr when the folder is missing; otherwise the exit code of `npm run preview`.
- The setup keeps its own missing-folder refusal: a run with `--reporter` or a hand-made config can still reach it, and its unit tests stay.

- [ ] **Step 1: Prove the order**

Add to `packages/a11y/test/mechanics.test.ts`. It needs `existsSync` and `join`, so change the imports at the top from

```ts
import assert from "node:assert/strict";
import { test } from "node:test";
```

to

```ts
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
```

and append:

```ts
test("Playwright starts the web server before the global setup, and prints what it wrote to stderr", () => {
  const dir = probe({
    "playwright.config.mjs": [
      "export default {",
      '  testDir: ".",',
      '  reporter: "line",',
      '  globalSetup: "./setup.mjs",',
      '  webServer: { command: "node server.mjs", url: "http://localhost:4199", reuseExistingServer: false },',
      "};",
      "",
    ].join("\n"),
    "setup.mjs": [
      'import { writeFileSync } from "node:fs";',
      "export default async function setup() {",
      '  writeFileSync("setup-ran.txt", "");',
      "}",
      "",
    ].join("\n"),
    "server.mjs": 'console.error("the preview server refuses");\nprocess.exit(1);\n',
    "a.spec.mjs": 'import { test } from "@playwright/test";\ntest("passes", () => {});\n',
  });
  try {
    const { status, output } = playwright(dir);
    assert.equal(status, 1, output);
    assert.match(output, /\[WebServer\] the preview server refuses/);
    assert.equal(existsSync(join(dir, "setup-ran.txt")), false, output);
  } finally {
    cleanup(dir);
  }
});
```

Run: `npm test -- --test-name-pattern="before the global setup"` in `packages/a11y`
Expected: PASS. It describes Playwright. If `setup-ran.txt` exists, Playwright now runs the setup first: stop, and report that the carry item no longer holds. The rest of this task is then not needed, and the test stays in with its assertion flipped.

- [ ] **Step 2: Write the failing tests**

`packages/a11y/test/preview.test.ts`:

```ts
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { packageRoot } from "./helpers.ts";

const script = join(packageRoot, "src", "preview.ts");
const encode = (build: string): string => Buffer.from(build, "utf8").toString("base64url");

// A folder with a package.json whose preview script says it ran and exits 3.
function site(): string {
  const dir = mkdtempSync(join(tmpdir(), "ward-a11y-preview-"));
  const preview = "node -e \"console.log('preview ran'); process.exit(3)\"";
  writeFileSync(join(dir, "package.json"), JSON.stringify({ scripts: { preview } }));
  return dir;
}

const run = (dir: string, args: string[]) =>
  spawnSync(process.execPath, [script, ...args], { cwd: dir, encoding: "utf8" });

test("a missing build folder is refused in the setup's own words, and no preview starts", () => {
  const dir = site();
  try {
    const result = run(dir, [encode("dist")]);
    assert.equal(result.status, 1, result.stderr);
    assert.match(
      result.stderr,
      /ward-a11y cannot start: The build folder dist does not exist\. Run "npm run build" first\./,
    );
    assert.doesNotMatch(result.stdout, /preview ran/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("with the build folder there it runs npm run preview and passes its exit code on", () => {
  const dir = site();
  try {
    mkdirSync(join(dir, "dist"));
    const result = run(dir, [encode("dist")]);
    assert.match(result.stdout, /preview ran/);
    assert.equal(result.status, 3, result.stderr);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("without the build folder argument it stops and says who passes it", () => {
  const dir = site();
  try {
    const result = run(dir, []);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /defineA11yConfig\(\) passes it/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
```

The second test runs a real `npm run preview` in a temp folder, which needs npm on the `PATH`, as `npm test` always has. Nothing is downloaded.

In `packages/a11y/test/config.test.ts`, change the import

```ts
import { defineA11yConfig, PREVIEW_URL } from "../src/config.ts";
```

to

```ts
import { defineA11yConfig, PREVIEW_URL, previewCommand } from "../src/config.ts";
```

replace

```ts
  assert.deepEqual(config.webServer, {
    command: "npm run preview",
    url: PREVIEW_URL,
    reuseExistingServer: false,
  });
```

with

```ts
  assert.deepEqual(config.webServer, {
    command: previewCommand("dist"),
    url: PREVIEW_URL,
    reuseExistingServer: false,
  });
```

and append (write it with the Write or Edit tool: the patterns hold backslashes):

```ts
test("the preview starts through the package's script, with the build folder as base64url", () => {
  const command = previewCommand("dist");
  assert.ok(command.startsWith(`"${process.execPath}" "`), command);
  assert.match(command, /preview\.ts" ZGlzdA$/);
  const [, , , path] = command.split('"');
  assert.ok(existsSync(path ?? ""), command);
  // Whatever a repo writes as its build folder, the shell sees only base64url.
  assert.match(previewCommand('my "build"; rm -rf / $HOME %PATH%'), /" [A-Za-z0-9_-]+$/);
  assert.throws(() => previewCommand("dist", '/opt/a"b/node'), /cannot quote/);
  assert.throws(() => previewCommand("dist", undefined, "/opt/$x/preview.js"), /cannot quote/);
});
```

`existsSync` is already imported in that file.

In `packages/a11y/fixtures/variants.mjs`, append to `VARIANTS`:

```js
  {
    // Playwright starts the web server before the global setup, and the
    // fixture's server crashes on a missing folder the way vite preview does.
    name: "build-missing",
    remove: ["site"],
    exit: 1,
    output: [
      /ward-a11y cannot start: The build folder site does not exist\. Run "npm run build" first\./,
    ],
    absent: [/ENOENT/, /\d+ passed/],
  },
```

In `packages/a11y/test/meta.test.ts`, add to `GUARDS`:

```ts
  "a missing build folder, ahead of the web server": ["fixtures/variants.mjs", 'name: "build-missing"'],
```

- [ ] **Step 3: Run to see them fail**

Run: `npm test` in `packages/a11y`
Expected: FAIL. `test/preview.test.ts` fails: Node cannot find `src/preview.ts`. `test/config.test.ts` fails: `previewCommand` is not exported.

Run: `npm run test:a11y -- build-missing`
Expected: `FAIL build-missing`: the output lacks the refusal and holds `ENOENT` from `serve.mjs`, which is exactly what a repo sees today.

- [ ] **Step 4: Write the implementation**

In `packages/a11y/src/pages.ts`, add the import and the function:

```ts
import { oneLine } from "./rules.ts";
```

```ts
// The refusal for a build folder that is not there. The global setup and the
// preview script say it in the same words. The name comes from the repo's
// config, so it goes through oneLine.
export function missingBuild(build: string): string {
  return `The build folder ${oneLine(build)} does not exist. Run "npm run build" first.`;
}
```

In `packages/a11y/src/globalSetup.ts`, change

```ts
import { pagesInBuild, unlistedPages } from "./pages.ts";
```

to

```ts
import { missingBuild, pagesInBuild, unlistedPages } from "./pages.ts";
```

and replace

```ts
  if (pages === null) {
    return [`The build folder ${folder} does not exist. Run "npm run build" first.`];
  }
```

with

```ts
  if (pages === null) return [missingBuild(options.build)];
```

`packages/a11y/src/preview.ts`:

```ts
// Starts the repo's preview server for the a11y run, after checking that the
// build folder is there. Playwright starts the web server before the global
// setup, so without this a missing build shows only as the preview server's
// own crash.
//   node preview.js <the build folder, as base64url>
// The folder comes as base64url so nothing a repo writes in its config ever
// reaches the shell that runs this command.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { missingBuild } from "./pages.ts";

const build = Buffer.from(process.argv[2] ?? "", "base64url").toString("utf8");

if (build === "") {
  console.error("ward-a11y: the preview needs the build folder, and defineA11yConfig() passes it.");
  process.exitCode = 1;
} else if (!existsSync(resolve(build))) {
  // Playwright runs this in the config file's folder, the folder the global
  // setup resolves the build against.
  console.error(`ward-a11y cannot start: ${missingBuild(build)}`);
  process.exitCode = 1;
} else {
  // The command Playwright ran itself before this file existed, as a fixed
  // string: npm is npm.cmd on Windows, which only a shell can start, and
  // nothing from the repo is added to it.
  const child = spawn("npm run preview", { shell: true, stdio: "inherit" });
  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.on(signal, () => child.kill(signal));
  }
  child.on("error", (error) => {
    console.error(`ward-a11y: npm run preview did not start: ${error.message}`);
    process.exitCode = 1;
  });
  child.on("exit", (code) => {
    process.exitCode = code ?? 1;
  });
}
```

The script is the one exception to "argument arrays, never shell strings" besides `webServer.command` itself, and for the same reason: the string is a constant, the one Playwright ran before. A fixed string with no arguments also avoids Node's DEP0190 warning, which fires when an argument array is passed with `shell: true`.

In `packages/a11y/src/config.ts`, add the import

```ts
import { oneLine } from "./rules.ts";
```

and after `PREVIEW_URL` (write this block with the Write or Edit tool: the pattern holds backslashes):

```ts
// Characters that do not stay literal between double quotes in cmd or sh.
// A backslash is a path separator on Windows and an escape elsewhere.
const UNQUOTABLE = process.platform === "win32" ? /["$%`\r\n]/ : /["$%`\\\r\n]/;

// Playwright starts the web server before the global setup, so the preview
// goes through the package's own script, which names a missing build folder
// first. The shell sees two quoted paths and base64url, nothing else.
export function previewCommand(
  build: string,
  node: string = process.execPath,
  script: string = sibling("preview"),
): string {
  for (const path of [node, script]) {
    if (UNQUOTABLE.test(path)) {
      throw new Error(
        `ward-a11y: the path ${oneLine(path)} holds a character the preview command cannot quote (a double quote, $, %, a backtick, a line break, or a backslash outside Windows). Move Node or the repo to a path without one.`,
      );
    }
  }
  return `"${node}" "${script}" ${Buffer.from(build, "utf8").toString("base64url")}`;
}
```

and in `defineA11yConfig()` replace

```ts
    webServer: { command: "npm run preview", url: PREVIEW_URL, reuseExistingServer: false },
```

with

```ts
    webServer: {
      command: previewCommand(options.build),
      url: PREVIEW_URL,
      reuseExistingServer: false,
    },
```

`sibling("preview")` gives `src/preview.ts` when the package runs from its source (the unit tests) and `dist/preview.js` from the tarball, the same way it names the setup and the teardown. `tsc` builds `src/preview.ts` to `dist/preview.js` with no change to `tsconfig.build.json`, and the pack test already allows every path under `dist/`.

- [ ] **Step 5: Run everything to see it pass**

Run, in `packages/a11y`: `npx biome check --write src/preview.ts src/pages.ts src/globalSetup.ts src/config.ts test/preview.test.ts test/config.test.ts test/mechanics.test.ts test/meta.test.ts fixtures/variants.mjs`, then `npm run lint`, `npm run typecheck`, `npm test`, `npm run test:e2e`, `npm run test:a11y`.
Expected: `npm test` is the previous count plus 5 (1 mechanics, 3 preview, 1 config). `npm run test:e2e` is unchanged: the fixture suite has its own config and its own server. `npm run test:a11y` prints `ok` for every variant, `build-missing` among them, and the total is the previous count plus 1; every other variant now starts its server through `dist/preview.js`, so a green run here is the proof that the command quotes right on this machine. Ward's gate runs the same variants on Linux.

In the Ward root: `npm run lint` and `npm test` are green and unchanged.

If a variant fails with "Process from config.webServer was not able to start" and no `ward-a11y` line, the quoting is wrong on this platform: run `npm run test:a11y -- clean` with `KEEP_WORK=1`, read the command from `node -e` on the kept consumer's config, and fix `previewCommand`, not the variant.

- [ ] **Step 6: Commit**

```bash
git add packages/a11y/src/preview.ts packages/a11y/src/pages.ts packages/a11y/src/globalSetup.ts packages/a11y/src/config.ts packages/a11y/test/preview.test.ts packages/a11y/test/config.test.ts packages/a11y/test/mechanics.test.ts packages/a11y/test/meta.test.ts packages/a11y/fixtures/variants.mjs
git commit -m "Name a missing build folder before the preview server starts"
```

---

### Task 5: The axe pass

The first check group that is not mine: axe runs from the package's own pinned copy, its results become findings with rule ids `axe/<id>` and `axe-review/<id>`, a unit test holds the list of axe rules that can fail a build, and three wiring pages prove the three labels. Nothing joins the route test yet; Task 6 does that.

What I read before writing this task, on 10.12.2026:

- `@axe-core/playwright@4.14.1`, `dist/index.d.mts` on unpkg: `interface AxePlaywrightParams { page: Page; axeSource?: string }` and `constructor({ page, axeSource })`. So `axeSource` is a documented constructor option in the type declarations, though not in the README.
- The same package's `dist/index.mjs`: `script()` returns a small "can this frame run scripts" check plus `this.axeSource || source`, where `source` comes from `import axe from "axe-core"` at the top of the file. So importing `@axe-core/playwright` loads `axe-core` in plain Node on every import, and the pinned source I pass replaces the one it would have used. The source is injected with `page.evaluate(string)`, which goes through the debugger and not a `<script>` element. `withTags()` sets `options.runOnly` and `disableRules()` sets `options.rules`, so the two calls do not overwrite each other. `analyze()` runs `axe.runPartial` in every frame and then `axe.finishRun` in a new blank page of the same context, which it closes afterwards.
- `axe-core@4.14.1`, `axe.js` on unpkg (read as text, never run): `axe.version = '4.14.1'` near the top; `testEngine: { name: 'axe-core', version: axe.version }`, so the engine version in the result is whatever `axe.version` holds when the run finishes; `getRules(tags)` returns `{ ruleId, help, helpUrl, tags, ... }` for every rule with any of the tags; `matchTags` runs a rule whose tags match `runOnly` even when the rule says `enabled: false` (that is how `target-size` runs), and skips any rule tagged `experimental` or `deprecated`; an explicit `options.rules[id].enabled` decides before tags do. The help URL is `https://dequeuniversity.com/rules/axe/<major.minor>/<id>?application=...`. `axe.d.ts` declares `AxeResults`, `Result` (`id`, `help`, `helpUrl`, `tags`, `nodes`), `NodeResult` (`target`, `failureSummary?`) and `type UnlabelledFrameSelector = CrossTreeSelector[]`, where a `CrossTreeSelector` is a string or a nested array of strings (shadow roots); `export = axe`.
- The same file holds one network call: `parseCrossOriginStylesheet` sends a `GET` for a stylesheet URL the page already links, used only by rules that preload the CSS object model. `@axe-core/playwright` holds none (its one URL is an error-help link in a string). Step 2 repeats this read on the installed files.
- The rule ids under the five tags at 4.14.1, read from the `rules` array in `axe.js`: 70 ids, of which six are tagged `experimental` or `deprecated` (`aria-roledescription`, `audio-caption`, `css-orientation-lock`, `p-as-heading`, `table-fake-caption`, `td-has-header`) and never run. The remaining 64 are the snapshot below. None of the 70 also carries `best-practice`. The three rules I switch off are `best-practice` only. This list was read from the source text, not from `getRules()`; Step 5 is the first time `getRules()` itself answers.

**Files:**
- Modify: `packages/a11y/package.json`, `packages/a11y/package-lock.json` (the two dependencies)
- Create: `packages/a11y/src/axeRules.ts`, `packages/a11y/src/checks/axe.ts`
- Modify: `packages/a11y/src/rules.ts` (`canBaseline` accepts `axe/<id>`)
- Create, under `packages/a11y/fixtures/site/axe/`: `wcag/fail.html`, `wcag/pass.html`, `best-practice/fail.html`, `best-practice/pass.html`, `incomplete/fail.html`, `incomplete/pass.html`, `csp.html`, `classes.html`, `shadow.html`
- Test: `packages/a11y/test/axe.test.ts` (new), `packages/a11y/test/rules.test.ts`, `packages/a11y/test/pack.test.ts`, `packages/a11y/test/meta.test.ts`, `packages/a11y/e2e/axe.spec.ts` (new)

**Interfaces:**
- Consumes: `installPageHelpers(page)` and `globalThis.__wardA11y.selector(el)` from `src/inpage.ts`; `Finding`, `oneLine` from `src/rules.ts`; `CheckContext` from `src/checks/types.ts`.
- Produces, from `src/axeRules.ts`: `AXE_RULES: readonly string[]`, the sorted ids of the axe rules that run under the five tags at the pinned version. No imports, so `src/rules.ts` can import it without a cycle.
- Produces, from `src/checks/axe.ts`:
  - `AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] as const`, `AXE_WARN_TAG = "best-practice"`, `AXE_OFF = ["heading-order", "landmark-one-main", "page-has-heading-one"] as const`
  - `axeSource(): string` (the text of the pinned `axe-core/axe.min.js`, read once), `pinnedAxe(): string` (the `axe-core` version in the package's own `package.json` `dependencies`)
  - `criterionOf(tags: readonly string[]): string | undefined`
  - `axeTargetText(target: unknown): string` (axe's own target parts joined with ` >>> `)
  - `axeFindings(results: Pick<AxeResults, "violations" | "incomplete">, where: string, targetOf: (node: NodeResult) => string): Finding[]` (pure)
  - `assertEngine(ran: string, pin?: string): void` (throws a plain `Error`, never a finding)
  - `checkAxe(page: Page, ctx: CheckContext, scope?: { include?: string; source?: string }): Promise<Finding[]>`. It installs the page helpers itself, so Plan 4's `audit()` can call it on any page.
- Rule ids: a violation is `axe/<axe id>`, labeled `wcag` with `criterion` from the rule's tags when it carries one of the five tags, else `warning`. An incomplete result is `axe-review/<axe id>`, always `warning`, with a message that starts `Needs a manual look:`. `help` is axe's `helpUrl`.
- `canBaseline(rule)` is true for `axe/<id>` only when `<id>` is in `AXE_RULES`. `axe-review/...` and `best-practice` ids (`axe/region`) can never be listed.

- [ ] **Step 1: Install the two axe packages**

Run in `packages/a11y`:

```bash
npm install --save-exact axe-core@4.14.1 @axe-core/playwright@4.14.1
```

Expected: `package.json` gains a `dependencies` block, placed by npm, holding exactly these two lines:

```json
  "dependencies": {
    "@axe-core/playwright": "4.14.1",
    "axe-core": "4.14.1"
  },
```

Then check that one copy of axe-core is installed and that the builder declares `axeSource`:

```bash
npm ls axe-core
grep -n "axeSource" node_modules/@axe-core/playwright/dist/index.d.mts
```

Expected: `npm ls` shows `axe-core@4.14.1` once at the top level and `@axe-core/playwright@4.14.1` depending on it as `deduped`. The grep prints `axeSource?: string;` and the constructor line. If `axeSource` is missing, stop and report: the whole version guard rests on it.

- [ ] **Step 2: Read the installed packages for network calls**

My machine rules ask for this before any code from a new dependency runs. Run in `packages/a11y`:

```bash
grep -oE ".{0,60}(XMLHttpRequest|fetch\(|sendBeacon|WebSocket\(|EventSource\().{0,60}" node_modules/axe-core/axe.min.js
grep -nE "XMLHttpRequest|fetch\(|sendBeacon|WebSocket\(|node:https?|require\(.https?.\)|from .https?." node_modules/@axe-core/playwright/dist/index.mjs node_modules/@axe-core/playwright/dist/index.js
```

Expected: the first command prints the stylesheet loader only, a `new window.XMLHttpRequest` followed by `.open("GET",` within its 60 characters (one or two lines, depending on how the minifier wrapped it). The second command prints nothing. Anything else, or any hit that posts data or names a host, stops the task: report the line.

- [ ] **Step 3: Write the failing unit tests**

`packages/a11y/test/axe.test.ts`:

```ts
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import type { AxeResults, NodeResult } from "axe-core";
import { AXE_RULES } from "../src/axeRules.ts";
import {
  AXE_OFF,
  AXE_TAGS,
  assertEngine,
  axeFindings,
  axeTargetText,
  criterionOf,
  pinnedAxe,
} from "../src/checks/axe.ts";

// axe-core runs in plain Node: @axe-core/playwright imports it on load.
const axe = createRequire(import.meta.url)("axe-core") as typeof import("axe-core");

test("the axe rules under the five tags are the snapshot", () => {
  const ids = axe
    .getRules([...AXE_TAGS])
    .filter((rule) => !rule.tags.includes("experimental") && !rule.tags.includes("deprecated"))
    .map((rule) => rule.ruleId)
    .sort();
  // A bump that adds or removes a rule that can fail a build lands here.
  // Under 1.0.0 rules, a new failing rule is a major and waits for me.
  assert.deepEqual(ids, [...AXE_RULES]);
});

test("the installed axe-core is the version the package pins", () => {
  assert.equal(axe.version, pinnedAxe());
  assert.equal(pinnedAxe(), "4.14.1");
});

test("the three rules my structure checks cover are best-practice rules, never under the five tags", () => {
  for (const id of AXE_OFF) {
    assert.equal(AXE_RULES.includes(id), false, id);
    const [rule] = axe.getRules(["best-practice"]).filter((r) => r.ruleId === id);
    assert.ok(rule, `${id} is a best-practice rule`);
  }
});

test("criterionOf reads the criterion tags and ignores the level tags", () => {
  assert.equal(criterionOf(["cat.text-alternatives", "wcag2a", "wcag111"]), "1.1.1");
  assert.equal(criterionOf(["wcag21aa", "wcag1410"]), "1.4.10");
  assert.equal(criterionOf(["wcag22aa", "wcag2411"]), "2.4.11");
  assert.equal(criterionOf(["wcag2a", "wcag412", "wcag131"]), "4.1.2, 1.3.1");
  assert.equal(criterionOf(["wcag2a", "wcag412", "wcag412"]), "4.1.2");
  assert.equal(criterionOf(["best-practice", "cat.keyboard"]), undefined);
});

const node = (target: unknown, failureSummary?: string): NodeResult =>
  ({ target, failureSummary, html: "", any: [], all: [], none: [] }) as unknown as NodeResult;

const results = {
  violations: [
    {
      id: "image-alt",
      help: "Images must have alternative text",
      helpUrl: "https://dequeuniversity.com/rules/axe/4.14/image-alt?application=playwright",
      tags: ["cat.text-alternatives", "wcag2a", "wcag111"],
      nodes: [
        node(["img"], "Fix any of the following:\n  Element does not have an alt attribute\n  x"),
      ],
    },
    {
      id: "region",
      help: "All page content should be contained by landmarks",
      helpUrl: "https://dequeuniversity.com/rules/axe/4.14/region?application=playwright",
      tags: ["cat.keyboard", "best-practice"],
      nodes: [node(["p"])],
    },
  ],
  incomplete: [
    {
      id: "color-contrast",
      help: "Elements must meet minimum color contrast ratio thresholds",
      helpUrl: "https://dequeuniversity.com/rules/axe/4.14/color-contrast?application=playwright",
      tags: ["cat.color", "wcag2aa", "wcag143"],
      nodes: [node(["#hero"], "Fix any of the following:\r\n  ::error::spoofed\n")],
    },
  ],
} as unknown as Pick<AxeResults, "violations" | "incomplete">;

test("a tagged violation is WCAG with its criterion, a best-practice one is a warning", () => {
  const findings = axeFindings(results, "/about", (n) => axeTargetText(n.target));
  assert.deepEqual(findings[0], {
    label: "wcag",
    rule: "axe/image-alt",
    criterion: "1.1.1",
    where: "/about",
    target: "img",
    message: "Images must have alternative text. Element does not have an alt attribute",
    help: "https://dequeuniversity.com/rules/axe/4.14/image-alt?application=playwright",
  });
  assert.equal(findings[1]?.label, "warning");
  assert.equal(findings[1]?.rule, "axe/region");
  assert.equal(findings[1] && "criterion" in findings[1], false);
  assert.equal(findings[1]?.message, "All page content should be contained by landmarks");
});

test("an incomplete result is a warning under axe-review and asks for a manual look, on one line", () => {
  const [, , review] = axeFindings(results, "/about", (n) => axeTargetText(n.target));
  assert.equal(review?.rule, "axe-review/color-contrast");
  assert.equal(review?.label, "warning");
  assert.equal(review && "criterion" in review, false);
  assert.match(review?.message ?? "", /^Needs a manual look: Elements must meet/);
  assert.doesNotMatch(review?.message ?? "", /[\r\n]/);
});

test("axeTargetText joins shadow and frame parts with >>>", () => {
  assert.equal(axeTargetText(["#a"]), "#a");
  assert.equal(axeTargetText([["x-card", "img"]]), "x-card >>> img");
  assert.equal(axeTargetText(["iframe", "#inner"]), "iframe >>> #inner");
  assert.equal(axeTargetText([["x-a", ["x-b", "img"]]]), "x-a >>> x-b >>> img");
});

test("the engine guard passes the pin and stops any other version", () => {
  assert.doesNotThrow(() => assertEngine("4.14.1", "4.14.1"));
  assert.throws(
    () => assertEngine("4.15.0", "4.14.1"),
    /^Error: ward-a11y: axe-core 4\.15\.0 ran, and this package pins 4\.14\.1\./,
  );
});
```

In `packages/a11y/test/rules.test.ts`, add at the end:

```ts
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
```

In `packages/a11y/test/pack.test.ts`, add after the test "every dependency is pinned to an exact version":

```ts
test("the two axe packages are the only dependencies, at one version", () => {
  assert.deepEqual(pkg.dependencies, { "@axe-core/playwright": "4.14.1", "axe-core": "4.14.1" });
});
```

- [ ] **Step 4: Run the unit tests to see them fail**

Run in `packages/a11y`: `node --test test/axe.test.ts test/rules.test.ts test/pack.test.ts`

Expected: `test/axe.test.ts` fails to load with `Cannot find module` naming `src/axeRules.ts` (or `src/checks/axe.ts`); in `rules.test.ts` the new test fails on `canBaseline("axe/image-alt")`; the pack test passes already (Step 1 wrote the dependencies). If the axe test file fails with an error that mentions `window` or `document` instead, axe-core does not load in plain Node after all: stop and report, because the snapshot test would then move into the fixture suite.

- [ ] **Step 5: Write the rule-id snapshot**

`packages/a11y/src/axeRules.ts`:

```ts
// The axe rules that run under the five WCAG tags at the pinned axe-core, and
// so can fail a build. Rules tagged experimental or deprecated never run.
// test/axe.test.ts compares this list with axe-core itself: a bump that adds
// or removes a rule goes red there, because a new rule that can fail a clean
// repo is a major version of this package.
export const AXE_RULES: readonly string[] = [
  "area-alt",
  "aria-allowed-attr",
  "aria-braille-equivalent",
  "aria-command-name",
  "aria-conditional-attr",
  "aria-deprecated-role",
  "aria-hidden-body",
  "aria-hidden-focus",
  "aria-input-field-name",
  "aria-meter-name",
  "aria-progressbar-name",
  "aria-prohibited-attr",
  "aria-required-attr",
  "aria-required-children",
  "aria-required-parent",
  "aria-roles",
  "aria-tab-name",
  "aria-toggle-field-name",
  "aria-tooltip-name",
  "aria-valid-attr",
  "aria-valid-attr-value",
  "autocomplete-valid",
  "avoid-inline-spacing",
  "blink",
  "button-name",
  "bypass",
  "color-contrast",
  "definition-list",
  "dlitem",
  "document-title",
  "duplicate-id-aria",
  "form-field-multiple-labels",
  "frame-focusable-content",
  "frame-title",
  "frame-title-unique",
  "html-has-lang",
  "html-lang-valid",
  "html-xml-lang-mismatch",
  "image-alt",
  "input-button-name",
  "input-image-alt",
  "label",
  "label-content-name-mismatch",
  "link-in-text-block",
  "link-name",
  "list",
  "listitem",
  "marquee",
  "meta-refresh",
  "meta-viewport",
  "nested-interactive",
  "no-autoplay-audio",
  "object-alt",
  "role-img-alt",
  "scrollable-region-focusable",
  "select-name",
  "server-side-image-map",
  "summary-name",
  "svg-img-alt",
  "target-size",
  "td-headers-attr",
  "th-has-data-cells",
  "valid-lang",
  "video-caption",
];
```

That is 64 ids. If the snapshot test in Step 8 fails with a diff, this list was read from the source text and `getRules()` disagrees: check that "the installed axe-core is the version the package pins" passes, then replace the list with the ids the assertion printed as "actual", and say so in the commit message. That is the only time the list is copied from the test.

- [ ] **Step 6: Let the baseline accept the axe rules that can fail**

In `packages/a11y/src/rules.ts`, add the import at the top:

```ts
import { AXE_RULES } from "./axeRules.ts";
```

Replace:

```ts
export function canBaseline(rule: string): boolean {
  if (!Object.hasOwn(RULES, rule)) return false;
```

with:

```ts
export function canBaseline(rule: string): boolean {
  // An axe rule under the five WCAG tags can be listed. A best-practice rule is
  // a warning and an incomplete result (axe-review/) is a manual look, and
  // neither can.
  if (rule.startsWith("axe/")) return AXE_RULES.includes(rule.slice("axe/".length));
  if (!Object.hasOwn(RULES, rule)) return false;
```

- [ ] **Step 7: Write the axe check**

`packages/a11y/src/checks/axe.ts` (write it with the Write tool: it holds a regular expression):

```ts
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { AxeBuilder } from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import type { AxeResults, NodeResult, Result } from "axe-core";
import { installPageHelpers } from "../inpage.ts";
import { type Finding, oneLine } from "../rules.ts";
import type { CheckContext } from "./types.ts";

// All five are named: wcag22aa alone runs one rule.
export const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] as const;
export const AXE_WARN_TAG = "best-practice";
// My own structure checks cover these three, so axe does not report them twice.
export const AXE_OFF = ["heading-order", "landmark-one-main", "page-has-heading-one"] as const;

const WCAG_TAGS: readonly string[] = AXE_TAGS;

// Resolved from this file, so a newer axe-core that a repo hoists to its root
// is never the one that runs: npm nests the pinned copy under the package.
const requireHere = createRequire(import.meta.url);
let pinnedSource: string | undefined;

export function axeSource(): string {
  pinnedSource ??= readFileSync(requireHere.resolve("axe-core/axe.min.js"), "utf8");
  return pinnedSource;
}

// The axe-core this package pins, read from its own package.json, which ships
// in the tarball: src/checks/ and dist/checks/ are both two folders down.
export function pinnedAxe(): string {
  const text = readFileSync(new URL("../../package.json", import.meta.url), "utf8");
  const pkg = JSON.parse(text) as { dependencies?: Record<string, string> };
  return pkg.dependencies?.["axe-core"] ?? "";
}

// wcag111 is 1.1.1 and wcag1410 is 1.4.10: a principle and a guideline are one
// digit each. The level tags (wcag2a, wcag21aa) have letters and never match.
export function criterionOf(tags: readonly string[]): string | undefined {
  const found = new Set<string>();
  for (const tag of tags) {
    const match = /^wcag(\d)(\d)(\d{1,2})$/.exec(tag);
    if (match) found.add(`${match[1]}.${match[2]}.${match[3]}`);
  }
  return found.size > 0 ? [...found].join(", ") : undefined;
}

const parts = (value: unknown): string[] =>
  Array.isArray(value) ? value.flatMap(parts) : [String(value)];

// axe's own selector for an element inside a shadow root or a frame.
export function axeTargetText(target: unknown): string {
  return parts(target).join(" >>> ");
}

// The first line of axe's failure summary that says what is wrong. The lines
// that start with "Fix" are headings.
function detailOf(node: NodeResult): string {
  return (
    (node.failureSummary ?? "")
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find((line) => line !== "" && !line.startsWith("Fix ")) ?? ""
  );
}

function messageOf(rule: Result, node: NodeResult): string {
  const detail = detailOf(node);
  return oneLine(detail === "" ? rule.help : `${rule.help}. ${detail}`);
}

// Pure: axe's results as findings. A rule under the five tags is WCAG; any
// other violation (best-practice) is a warning. An incomplete result is never
// a failure and never dropped: it is a warning that asks for a manual look.
export function axeFindings(
  results: Pick<AxeResults, "violations" | "incomplete">,
  where: string,
  targetOf: (node: NodeResult) => string,
): Finding[] {
  const out: Finding[] = [];
  for (const rule of results.violations) {
    const wcag = rule.tags.some((tag) => WCAG_TAGS.includes(tag));
    const criterion = wcag ? criterionOf(rule.tags) : undefined;
    for (const node of rule.nodes) {
      out.push({
        label: wcag ? "wcag" : "warning",
        rule: `axe/${rule.id}`,
        ...(criterion ? { criterion } : {}),
        where,
        target: targetOf(node),
        message: messageOf(rule, node),
        help: rule.helpUrl,
      });
    }
  }
  for (const rule of results.incomplete) {
    for (const node of rule.nodes) {
      out.push({
        label: "warning",
        rule: `axe-review/${rule.id}`,
        where,
        target: targetOf(node),
        message: `Needs a manual look: ${messageOf(rule, node)}`,
        help: rule.helpUrl,
      });
    }
  }
  return out;
}

// The package hands axe its pinned source, so any other version in the result
// means another copy reached the page. That is not a finding: the run stops.
export function assertEngine(ran: string, pin: string = pinnedAxe()): void {
  if (ran === pin) return;
  throw new Error(
    `ward-a11y: axe-core ${oneLine(ran)} ran, and this package pins ${pin}. Its rules would not match the rule list the baseline checks against. "npm ls axe-core" shows which copy was installed where.`,
  );
}

// axe writes selectors from class names, which change with every build in a
// repo that hashes them. A selector that finds exactly one element in the main
// document is rewritten to the package's own (the nearest unique id or a tag
// path), so a baseline entry keeps matching. Anything else keeps axe's parts.
async function stableTargets(page: Page, nodes: NodeResult[]): Promise<string[]> {
  const plain = nodes.map((node) =>
    node.target.length === 1 && typeof node.target[0] === "string" ? node.target[0] : null,
  );
  const ours = await page.evaluate((selectors: (string | null)[]) => {
    const { selector } = globalThis.__wardA11y;
    return selectors.map((css) => {
      if (css === null) return null;
      let hits: NodeListOf<Element>;
      try {
        hits = document.querySelectorAll(css);
      } catch {
        return null;
      }
      const [only] = hits;
      return hits.length === 1 && only ? selector(only) : null;
    });
  }, plain);
  return nodes.map((node, index) => ours[index] ?? axeTargetText(node.target));
}

export async function checkAxe(
  page: Page,
  ctx: CheckContext,
  scope: { include?: string; source?: string } = {},
): Promise<Finding[]> {
  await installPageHelpers(page);
  let builder = new AxeBuilder({ page, axeSource: scope.source ?? axeSource() })
    .withTags([...AXE_TAGS, AXE_WARN_TAG])
    .disableRules([...AXE_OFF]);
  if (scope.include !== undefined) builder = builder.include(scope.include);
  const results = await builder.analyze();
  assertEngine(results.testEngine.version);
  const nodes = [...results.violations, ...results.incomplete].flatMap((rule) => rule.nodes);
  const targets = await stableTargets(page, nodes);
  const byNode = new Map(nodes.map((node, index) => [node, targets[index] ?? ""]));
  return axeFindings(
    results,
    ctx.where,
    (node) => byNode.get(node) ?? axeTargetText(node.target),
  );
}
```

- [ ] **Step 8: Run the unit tests to see them pass**

Run in `packages/a11y`: `node --test test/axe.test.ts test/rules.test.ts test/pack.test.ts`

Expected: all pass. Then `npm run typecheck`. If `tsc` reports that `Page` from `@playwright/test` is not assignable to the builder's `Page` from `playwright-core`, run `npm ls playwright-core`: it must show one copy. Two copies is a finding to report, not a cast to add.

- [ ] **Step 9: Write the fixture pages**

Every page holds what the structure checks ask for (a `lang`, a title, one `main` with an `h1`), so the only axe result on a failing page is the one it is there for, and a passing page has none at all. The image is an inline SVG data URL, so no image file is needed.

`packages/a11y/fixtures/site/axe/wcag/fail.html`:

```html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>axe: image-alt fails</title>
  </head>
  <body>
    <main>
      <h1>Et bilde uten tekst</h1>
      <img src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='10'/%3E">
    </main>
  </body>
</html>
```

`packages/a11y/fixtures/site/axe/wcag/pass.html`:

```html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>axe: image-alt passes</title>
  </head>
  <body>
    <main>
      <h1>Et bilde med tekst</h1>
      <img src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='10'/%3E" alt="Et grått kvadrat">
    </main>
  </body>
</html>
```

`packages/a11y/fixtures/site/axe/best-practice/fail.html` (content outside every landmark, which axe's `region` rule reports):

```html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>axe: region warns</title>
  </head>
  <body>
    <p>Denne teksten står utenfor alle landemerker.</p>
    <main>
      <h1>Region</h1>
      <p>Denne står i main.</p>
    </main>
  </body>
</html>
```

`packages/a11y/fixtures/site/axe/best-practice/pass.html`:

```html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>axe: region passes</title>
  </head>
  <body>
    <main>
      <h1>Region</h1>
      <p>All tekst står i main.</p>
    </main>
  </body>
</html>
```

`packages/a11y/fixtures/site/axe/incomplete/fail.html` (text on a gradient: axe cannot tell the background color, so `color-contrast` comes back incomplete):

```html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>axe: color-contrast needs a look</title>
  </head>
  <body>
    <main>
      <h1>Kontrast</h1>
      <p id="hero" style="background-image: linear-gradient(#222, #555); color: #fff">Tekst på en gradient.</p>
    </main>
  </body>
</html>
```

`packages/a11y/fixtures/site/axe/incomplete/pass.html`:

```html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>axe: color-contrast passes</title>
  </head>
  <body>
    <main>
      <h1>Kontrast</h1>
      <p style="background-color: #222; color: #fff">Tekst på en ensfarget bakgrunn.</p>
    </main>
  </body>
</html>
```

`packages/a11y/fixtures/site/axe/csp.html` (a strict policy: no inline script, no inline style, no data images; the image still has no alt):

```html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'self'">
    <title>axe: a strict Content-Security-Policy</title>
  </head>
  <body>
    <main>
      <h1>Streng policy</h1>
      <img src="/axe/missing.svg">
    </main>
  </body>
</html>
```

`packages/a11y/fixtures/site/axe/classes.html` (a button with no name and a class that changes on every load, the way hashed class names change on every build):

```html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>axe: class names that change</title>
  </head>
  <body>
    <main>
      <h1>Klasser</h1>
      <button type="button"></button>
    </main>
    <script>
      document.querySelector("button").className = `btn-${Math.random().toString(36).slice(2)}`;
    </script>
  </body>
</html>
```

`packages/a11y/fixtures/site/axe/shadow.html` (an image with no alt inside an open shadow root):

```html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>axe: inside a shadow root</title>
  </head>
  <body>
    <main>
      <h1>Skygge</h1>
      <x-card></x-card>
    </main>
    <script>
      document
        .querySelector("x-card")
        .attachShadow({ mode: "open" }).innerHTML =
        `<img src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='10'/%3E">`;
    </script>
  </body>
</html>
```

- [ ] **Step 10: Write the fixture-suite tests**

`packages/a11y/e2e/axe.spec.ts`:

```ts
import { expect, type Page, test } from "@playwright/test";
import { axeSource, checkAxe } from "../src/checks/axe.ts";
import type { CheckContext } from "../src/checks/types.ts";
import type { Finding } from "../src/rules.ts";

const ctx: CheckContext = { where: "/fixture", lang: "nb", theme: "dark", primary: true };

async function findingsOn(page: Page, path: string, source?: string): Promise<Finding[]> {
  await page.goto(path);
  return checkAxe(page, ctx, source === undefined ? {} : { source });
}

const rulesIn = (findings: Finding[]): string[] => [
  ...new Set(findings.map((found) => found.rule)),
];

// axe's own rules cannot each have a page. These three prove the wiring.
const WIRING = [
  ["wcag", "axe/image-alt"],
  ["best-practice", "axe/region"],
  ["incomplete", "axe-review/color-contrast"],
] as const;

for (const [folder, rule] of WIRING) {
  test(`axe ${folder}: the failing page shows exactly ${rule}`, async ({ page }) => {
    expect(rulesIn(await findingsOn(page, `/axe/${folder}/fail`))).toEqual([rule]);
  });

  test(`axe ${folder}: the passing page is clean`, async ({ page }) => {
    expect(await findingsOn(page, `/axe/${folder}/pass`)).toEqual([]);
  });
}

test("axe wiring: a tagged rule fails as WCAG with its criterion", async ({ page }) => {
  const [found, ...rest] = await findingsOn(page, "/axe/wcag/fail");
  expect(rest).toEqual([]);
  expect(found).toMatchObject({
    label: "wcag",
    rule: "axe/image-alt",
    criterion: "1.1.1",
    where: "/fixture",
    target: "body > main > img",
  });
  expect(found?.help).toMatch(/^https:\/\/dequeuniversity\.com\/rules\/axe\/4\.14\/image-alt\b/);
});

test("axe wiring: a best-practice rule warns", async ({ page }) => {
  const findings = await findingsOn(page, "/axe/best-practice/fail");
  expect(findings.length).toBeGreaterThan(0);
  for (const found of findings) {
    expect(found.label).toBe("warning");
    expect(found).not.toHaveProperty("criterion");
  }
});

test("axe wiring: an incomplete result is listed", async ({ page }) => {
  const [found, ...rest] = await findingsOn(page, "/axe/incomplete/fail");
  expect(rest).toEqual([]);
  expect(found).toMatchObject({
    label: "warning",
    rule: "axe-review/color-contrast",
    target: "#hero",
  });
  expect(found?.message).toMatch(/^Needs a manual look: /);
  expect(found?.message).not.toMatch(/[\r\n]/);
});

test("a second axe version stops the route test", async ({ page }) => {
  // The same source with its version overwritten, as a hoisted copy would be.
  const other = `${axeSource()}\n;axe.version = "9.9.9";`;
  await expect(findingsOn(page, "/axe/wcag/fail", other)).rejects.toThrow(
    /axe-core 9\.9\.9 ran, and this package pins 4\.14\.1/,
  );
});

test("axe runs on a page with a strict Content-Security-Policy", async ({ page }) => {
  expect(rulesIn(await findingsOn(page, "/axe/csp"))).toEqual(["axe/image-alt"]);
});

test("an axe target is the package's selector, the same on every load", async ({ page }) => {
  const first = await findingsOn(page, "/axe/classes");
  const second = await findingsOn(page, "/axe/classes");
  expect(rulesIn(first)).toEqual(["axe/button-name"]);
  expect(first[0]?.target).toBe("body > main > button");
  expect(second.map((found) => found.target)).toEqual(first.map((found) => found.target));
});

test("a target inside a shadow root keeps axe's parts, joined with >>>", async ({ page }) => {
  const findings = await findingsOn(page, "/axe/shadow");
  expect(rulesIn(findings)).toEqual(["axe/image-alt"]);
  expect(findings[0]?.target).toContain(" >>> ");
});

test("the three rules my structure checks cover never come from axe", async ({ page }) => {
  const off = ["axe/heading-order", "axe/landmark-one-main", "axe/page-has-heading-one"];
  for (const path of [
    "/structure/heading-order/fail",
    "/structure/one-h1/fail",
    "/structure/main/fail",
  ]) {
    const rules = rulesIn(await findingsOn(page, path));
    expect(rules.filter((rule) => off.includes(rule)), path).toEqual([]);
  }
});
```

The `/structure/one-h1/fail` page has two `h1`s, which axe's `page-has-heading-one` would pass anyway. It is in the list to show axe stays quiet on the structure pages; the rule that matters there is `heading-order` on the first page and `landmark-one-main` on the last.

- [ ] **Step 11: Run the fixture suite**

Run in `packages/a11y`: `npx playwright test e2e/axe.spec.ts`

Expected: 14 passed. When a page fails because axe found a second rule on it, fix the page, never the expectation: the point of a wiring page is that it shows exactly one rule. When the CSP test fails with an error from inside axe (for example `EvalError` or "refused to evaluate"), stop and report it. Review Focus 4 expects axe to run under a strict policy without `bypassCSP`, and turning that on changes how the pages under test behave.

- [ ] **Step 12: Teach the meta-test about axe's folder and guards**

In `packages/a11y/test/meta.test.ts`, replace the test "no fixture folder is left behind for a rule that is gone" with:

```ts
// axe's own rules cannot each have a page, so its folder holds wiring pages:
// three folders that each fail with one axe result and pass clean, and three
// single pages for a strict policy, changing class names and a shadow root.
const AXE_WIRING = ["best-practice", "incomplete", "wcag"];
const AXE_PAGES = [...AXE_WIRING, "classes.html", "csp.html", "shadow.html"];

test("no fixture folder is left behind for a rule that is gone", () => {
  for (const group of readdirSync(site, { withFileTypes: true })) {
    if (!group.isDirectory()) continue;
    for (const name of readdirSync(join(site, group.name))) {
      if (group.name === "axe") {
        assert.ok(AXE_PAGES.includes(name), `axe/${name} is no wiring page`);
        continue;
      }
      assert.ok(Object.hasOwn(RULES, `${group.name}/${name}`), `${group.name}/${name} is no rule`);
    }
  }
});

test("every axe wiring folder has a page that fails and a page that passes", () => {
  for (const folder of AXE_WIRING) {
    for (const page of ["fail.html", "pass.html"]) {
      assert.ok(existsSync(join(site, "axe", folder, page)), `axe/${folder} has no ${page}`);
    }
  }
});
```

In the same file, add these lines to `GUARDS`, after `"the suite under a foreign config"`:

```ts
  "axe: a tagged rule fails as WCAG with its criterion": [
    "e2e/axe.spec.ts",
    "axe wiring: a tagged rule fails as WCAG with its criterion",
  ],
  "axe: a best-practice rule warns": ["e2e/axe.spec.ts", "axe wiring: a best-practice rule warns"],
  "axe: an incomplete result is listed": [
    "e2e/axe.spec.ts",
    "axe wiring: an incomplete result is listed",
  ],
  "a second axe version": ["e2e/axe.spec.ts", "a second axe version stops the route test"],
  "an axe bump that changes the rules that can fail": [
    "test/axe.test.ts",
    "the axe rules under the five tags are the snapshot",
  ],
```

Run `node --test test/meta.test.ts`. Expected: pass. To see the guard bite once, rename `fixtures/site/axe/csp.html` to `csp2.html`, run it again (expected: fail with `axe/csp2.html is no wiring page`), and rename it back.

- [ ] **Step 13: Run every check for the task**

In `packages/a11y`:

```bash
npx biome check --write src/axeRules.ts src/checks/axe.ts src/rules.ts test/axe.test.ts test/rules.test.ts test/pack.test.ts test/meta.test.ts e2e/axe.spec.ts
npm run lint
npm run typecheck
npm test
npm run test:e2e
LC_ALL=C.UTF-8 grep -rnP "[\x{FEFF}\x{2028}\x{2029}\x{00A0}]" src test e2e
```

Expected: lint and typecheck clean. `npm test`: the previous count + 11 (eight in `test/axe.test.ts`, one in `rules.test.ts`, one in `pack.test.ts`, one in `meta.test.ts`), all pass. `npm run test:e2e`: the previous count + 14, all pass. The grep prints nothing. Read both totals off the runs. `test:a11y` is not needed here: nothing outside `src/checks/` and the rule list changed the run path, and Task 6 runs it.

In the Ward root: `npm run lint` and `npm test`, both green and unchanged.

- [ ] **Step 14: Commit**

```bash
git add packages/a11y/package.json packages/a11y/package-lock.json packages/a11y/src/axeRules.ts packages/a11y/src/checks/axe.ts packages/a11y/src/rules.ts packages/a11y/test/axe.test.ts packages/a11y/test/rules.test.ts packages/a11y/test/pack.test.ts packages/a11y/test/meta.test.ts packages/a11y/e2e/axe.spec.ts packages/a11y/fixtures/site/axe
git commit -m "Run axe from the pinned source, map its results to findings and hold its rule list in a snapshot"
```

---

### Task 6: axe in the route test

Task 5 built the axe pass and proved it on the fixture pages. This task puts it in the route test, after structure and in every theme as the spec's table asks, and proves the real path through the consumer fixture: a defect fails in both themes and prints an entry ready to paste, one baseline entry covers both themes, a fixed defect leaves a stale entry that fails the run, and a `best-practice` warning never fails it.

The stale case needs one change beyond `CHECKS`. A route test records in `ran` the rule ids its checks covered, and the teardown treats an entry for a rule that never ran on its route as "skipped", never stale (that is how a route with no `main` keeps its entries). `rulesOf(name)` reads ids from `RULES`, which holds none of axe's. Without the new `rules` on `Check`, every axe entry would count as skipped and a fixed axe defect would never be reported.

**Files:**
- Modify: `packages/a11y/src/route.ts` (the `Check` type, `CHECKS`, the `ran` line, two imports)
- Modify: `packages/a11y/fixtures/variants.mjs` (four variants)
- Modify: `packages/a11y/test/meta.test.ts` (two guards)

**Interfaces:**
- Consumes: `checkAxe(page, ctx)` from `src/checks/axe.ts` and `AXE_RULES` from `src/axeRules.ts` (Task 5).
- Produces: `interface Check { name: string; everyTheme: boolean; rules?: () => readonly string[]; run(page: Page, ctx: CheckContext): Promise<Finding[]> }` in `src/route.ts`. When `rules` is there, the route test records its ids in `ran` instead of `rulesOf(name)`. Plan 3's keyboard group and Tasks 7 to 11 use `rulesOf` through `RULES` and leave `rules` out.
- `CHECKS` after this task: `structure` (primary theme only), then `axe` (`everyTheme: true`). Task 7 puts `motion` in front of both.

- [ ] **Step 1: Write the failing consumer variants**

In `packages/a11y/fixtures/variants.mjs`, add after the line `const SKIPPED_LEVEL = ...`:

```js
// An image with no alt text: axe's image-alt, a WCAG 1.1.1 failure. The image
// is an inline SVG, so the fixture site needs no image file.
const NO_ALT = page({
  body: `<main><h1>Om</h1><img src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='10'/%3E"></main>`,
});
```

In the same file, add these four variants to `VARIANTS`, right after the `known-finding` variant:

```js
  {
    // axe runs in every theme, so both projects fail on the same element.
    name: "axe-defect",
    files: { "site/about/index.html": NO_ALT },
    env: { GITHUB_ACTIONS: "true" },
    exit: 1,
    output: [
      /\/about \(dark-nb\): 1 finding not in the baseline/,
      /\/about \(light-nb\): 1 finding not in the baseline/,
      /WCAG 1\.1\.1 {2}axe\/image-alt {2}body > main > img/,
      /"rule": "axe\/image-alt"/,
      /^::error title=ward-a11y axe\/image-alt::WCAG 1\.1\.1: 1 finding on 1 route\./m,
    ],
    summary: [/\| \/about \| WCAG 1\.1\.1 \| axe\/image-alt \| 1 \|/],
  },
  {
    // One entry covers the finding in every theme.
    name: "axe-known",
    files: {
      "site/about/index.html": NO_ALT,
      "a11y-baseline.json": baseline({ rule: "axe/image-alt", target: "body > main > img" }),
    },
    exit: 0,
    output: [/\b10 passed\b/],
    summary: [/No new findings\. 1 is listed in the baseline\./],
  },
  {
    // The defect is fixed and the entry stayed: axe's rules count as run, so
    // the entry is stale and not "skipped".
    name: "axe-stale",
    files: {
      "a11y-baseline.json": baseline({ rule: "axe/image-alt", target: "body > main > img" }),
    },
    exit: 1,
    output: [/\/about axe\/image-alt body > main > img matches no finding/],
  },
  {
    // A best-practice rule warns and never fails the run.
    name: "axe-warning",
    files: {
      "site/about/index.html": page({
        body: "<p>Utenfor landemerkene.</p><main><h1>Om</h1><p>Tekst.</p></main>",
      }),
    },
    exit: 0,
    output: [/\b10 passed\b/],
    summary: [/\| \/about \| warning \| axe\/region \| 1 \|/],
  },
```

`baseline()` already sets `where: "/about"`, a reason, an issue URL and an `expires` 30 days ahead, so only the rule and the target change.

- [ ] **Step 2: Run the new variants to see them fail**

Run in `packages/a11y`: `npm run test:a11y -- axe-defect axe-known axe-stale axe-warning`

Expected: `FAIL axe-defect` (exit 0, because axe does not run yet), `FAIL axe-known` (exit 1: with no axe finding the entry is stale), `FAIL axe-warning` (the summary says `No findings.` and lacks the row), and `ok axe-stale`, for the wrong reason: with no axe at all the entry is stale. Step 4 makes it prove the right thing. The last line reads `3 of 4 variants failed`.

- [ ] **Step 3: Put axe in the route test**

In `packages/a11y/src/route.ts`, add two imports next to the existing `./checks/structure.ts` import:

```ts
import { AXE_RULES } from "./axeRules.ts";
import { checkAxe } from "./checks/axe.ts";
```

Replace:

```ts
interface Check {
  name: string;
  // False for a group that runs in the primary theme only.
  everyTheme: boolean;
  run(page: Page, ctx: CheckContext): Promise<Finding[]>;
}
```

with:

```ts
interface Check {
  name: string;
  // False for a group that runs in the primary theme only.
  everyTheme: boolean;
  // The rule ids the group covers when they are not its entries in RULES:
  // axe's ids come from axe. A baseline entry for a rule that never ran on its
  // route is skipped, not stale, so a group must name every rule it covers.
  rules?: () => readonly string[];
  run(page: Page, ctx: CheckContext): Promise<Finding[]>;
}
```

Replace:

```ts
const CHECKS: Check[] = [{ name: "structure", everyTheme: false, run: checkStructure }];
```

with:

```ts
const CHECKS: Check[] = [
  { name: "structure", everyTheme: false, run: checkStructure },
  {
    name: "axe",
    everyTheme: true,
    rules: () => AXE_RULES.map((id) => `axe/${id}`),
    run: (page, ctx) => checkAxe(page, ctx),
  },
];
```

Replace, inside `runRoute`:

```ts
      ran.push(...rulesOf(check.name));
```

with:

```ts
      ran.push(...(check.rules?.() ?? rulesOf(check.name)));
```

Leave the comment above `CHECKS` as it is: it still says where motion goes when Task 7 adds it.

- [ ] **Step 4: Run the variants to see them pass**

Run in `packages/a11y`: `npm run test:a11y -- clean axe-defect axe-known axe-stale axe-warning`

Expected: `ok` on all five and `5 variants ok`. `clean` must still print `No findings.` in its summary: the consumer's pages hold one `main`, an `h1`, text and an empty `<div role="status">`, and axe's `region` rule passes an empty element. If `clean` now shows an axe warning, read its summary file in the harness output: fix the consumer page in `fixtures/consumer/site/`, never the check, and say which rule it was in the commit message.

To see `axe-stale` hold the `rules` line: change `ran.push(...(check.rules?.() ?? rulesOf(check.name)));` back to `ran.push(...rulesOf(check.name));`, run `npm run test:a11y -- axe-stale` (expected: `FAIL axe-stale`, the run exits 0 because the entry counts as skipped), and restore the line.

- [ ] **Step 5: Name the guards in the meta-test**

In `packages/a11y/test/meta.test.ts`, add to `GUARDS`, after the line for `"a second axe version"`:

```ts
  "an axe entry covers its finding in every theme": ["fixtures/variants.mjs", 'name: "axe-known"'],
  "a fixed axe defect leaves a stale entry": ["fixtures/variants.mjs", 'name: "axe-stale"'],
```

Run `node --test test/meta.test.ts`. Expected: pass.

- [ ] **Step 6: Run every check for the task**

In `packages/a11y`:

```bash
npx biome check --write src/route.ts test/meta.test.ts fixtures/variants.mjs
npm run lint
npm run typecheck
npm test
npm run test:e2e
npm run test:a11y
```

Expected: lint and typecheck clean. `npm test` and `npm run test:e2e`: the same totals as at the end of Task 5, all pass (no test was added there; the meta-test gained lines, not tests). `npm run test:a11y`: the previous variant count + 4, ending `N variants ok`, with N read off the run. Note the wall time of `test:a11y` in the commit message body: axe adds one pass per route per theme, and Plan 3 needs the number against Ward's 30-minute node job.

In the Ward root: `npm run lint` and `npm test`, both green and unchanged.

- [ ] **Step 7: Commit**

```bash
git add packages/a11y/src/route.ts packages/a11y/fixtures/variants.mjs packages/a11y/test/meta.test.ts
git commit -m "Run axe in every route test and theme, and count its rules as run so a fixed defect leaves a stale entry"
```

---

### Task 7: Motion

The first check group in the route test's order, and the only one that changes an emulated media feature. It reads the animations before any other check touches the page, because a screenshot with animations disabled changes what `getAnimations()` returns (spike).

Probed on Playwright 1.65.2 and its Chromium headless shell, 10.12.2026, before this task was written:

- `document.getAnimations()` does **not** list an animation inside an open shadow root; `host.shadowRoot.getAnimations()` does. So the check walks every open shadow root.
- It does not list an animation with no target element (`new KeyframeEffect(null, ...)`), nor a CSS animation that has finished (a 10 ms animation was gone 200 ms later). Every animation the check sees has an element target, so there is no fallback target.
- An animation on `::before` is listed on its element with `effect.pseudoElement === "::before"`.
- `effect.getComputedTiming().endTime` is `Infinity` for an infinite animation. `Infinity` turns into `null` on its way out of `page.evaluate`, so the check decides "long" inside the page and sends a boolean.
- `page.emulateMedia({ reducedMotion: "no-preference" })` re-evaluates the CSS media rules of the loaded page: an animation inside `@media (prefers-reduced-motion: no-preference)` started, and stopped again when `reduce` was put back. `prefers-color-scheme` from the project kept its value through both calls, so the theme is untouched.

**Files:**
- Create: `packages/a11y/src/checks/motion.ts`, `packages/a11y/e2e/motion.spec.ts`
- Create, under `packages/a11y/fixtures/site/motion/`: `reduced/fail.html`, `reduced/pass.html`, `long/fail.html`, `long/pass.html`
- Modify: `packages/a11y/src/rules.ts` (two rules, the `canBaseline` comment), `packages/a11y/src/inpage.ts` (`nextFrames`), `packages/a11y/src/route.ts` (`CHECKS` and the comment above it)
- Test: `packages/a11y/test/rules.test.ts`, `packages/a11y/test/meta.test.ts` (unchanged; it reads `RULES` and goes red until the pages exist)

**Interfaces:**
- Consumes: `finding`, `Finding`, `RULES` from `src/rules.ts`; `CheckContext` from `src/checks/types.ts`; `installPageHelpers` and `globalThis.__wardA11y.selector` from `src/inpage.ts`; `Check` and `CHECKS` in `src/route.ts` as Task 6 left them.
- Produces, from `src/inpage.ts`: `nextFrames(page: Page): Promise<void>`, which resolves after two animation frames. Tasks 9 to 11 use it in `atViewport()` instead of writing their own.
- Produces, from `src/checks/motion.ts`: `LONG_MS = 5000` and `checkMotion(page: Page, ctx: CheckContext): Promise<Finding[]>`. It needs `installPageHelpers(page)` to have run on the current document. It leaves `prefers-reduced-motion: reduce` emulated when it returns, also when it throws.
- New rule ids: `motion/reduced` (house rule), `motion/long` (warning). The first `Finding.target` is the `selector()` of the animated element, or of the outermost shadow host when the element is inside a shadow root.

- [ ] **Step 1: Add the two rules and the unit test**

In `packages/a11y/src/rules.ts`, add the two rules to `RULES` after `"structure/live-regions"` (inside the object, before `} as const satisfies Record<string, RuleDef>;`):

```ts
  "motion/reduced": { label: "house", title: "Nothing moves when reduced motion is on" },
  "motion/long": { label: "warning", title: "No animation runs longer than 5 s or forever" },
```

In the same file, the comment in `canBaseline` is no longer true. Replace:

```ts
  // Read through RuleDef: no rule in this plan is a warning yet, and the
  // narrow type would call the comparison impossible.
  const def: RuleDef = RULES[rule as RuleId];
```

with:

```ts
  // Read through RuleDef, so the label is the wide type and not the union of
  // the labels RULES happens to hold.
  const def: RuleDef = RULES[rule as RuleId];
```

Append to `packages/a11y/test/rules.test.ts`:

```ts
test("motion/reduced is a house rule that can be listed, and motion/long is a warning that cannot", () => {
  assert.equal(RULES["motion/reduced"].label, "house");
  assert.equal(canBaseline("motion/reduced"), true);
  assert.equal(RULES["motion/long"].label, "warning");
  assert.equal(canBaseline("motion/long"), false);
});
```

- [ ] **Step 2: Run the unit tests to see the meta-test fail**

Run in `packages/a11y`: `npm test`
Expected: FAIL in `test/meta.test.ts` with `motion/reduced has no fail.html`. The new test in `test/rules.test.ts` passes.

- [ ] **Step 3: Write the fixture pages**

Each failing page has one defect and is otherwise clean for every check this package has (structure, and the axe pass Task 5 added), so it fails with exactly its rule. The pages carry no `data-theme` script: `e2e/` calls the checks directly and never runs the theme check.

`packages/a11y/fixtures/site/motion/reduced/fail.html` (an animation with no reduced-motion override; finite and under 5 s, so it is not `motion/long` as well, and the e2e test reads it well inside its 4 s):

```html
<!doctype html>
<html lang="nb" data-theme="dark">
  <head>
    <meta charset="utf-8">
    <title>Motion reduced, fail</title>
    <style>
      @keyframes slide { from { transform: translateX(0); } to { transform: translateX(2rem); } }
      #banner { animation: slide 4s linear; }
    </style>
  </head>
  <body>
    <main><h1>Bevegelse</h1><p id="banner">Glir inn.</p></main>
  </body>
</html>
```

`packages/a11y/fixtures/site/motion/reduced/pass.html` (the same animation, only when motion is allowed):

```html
<!doctype html>
<html lang="nb" data-theme="dark">
  <head>
    <meta charset="utf-8">
    <title>Motion reduced, pass</title>
    <style>
      @keyframes slide { from { transform: translateX(0); } to { transform: translateX(2rem); } }
      @media (prefers-reduced-motion: no-preference) {
        #banner { animation: slide 4s linear; }
      }
    </style>
  </head>
  <body>
    <main><h1>Bevegelse</h1><p id="banner">Glir inn.</p></main>
  </body>
</html>
```

`packages/a11y/fixtures/site/motion/long/fail.html` (a spinner that turns forever, only when motion is allowed, so `motion/reduced` stays quiet):

```html
<!doctype html>
<html lang="nb" data-theme="dark">
  <head>
    <meta charset="utf-8">
    <title>Motion long, fail</title>
    <style>
      @keyframes spin { to { transform: rotate(1turn); } }
      @media (prefers-reduced-motion: no-preference) {
        #spinner { animation: spin 1s linear infinite; }
      }
    </style>
  </head>
  <body>
    <main><h1>Laster</h1><p id="spinner">Henter data.</p></main>
  </body>
</html>
```

`packages/a11y/fixtures/site/motion/long/pass.html` (three turns of 1 s, then it stops):

```html
<!doctype html>
<html lang="nb" data-theme="dark">
  <head>
    <meta charset="utf-8">
    <title>Motion long, pass</title>
    <style>
      @keyframes spin { to { transform: rotate(1turn); } }
      @media (prefers-reduced-motion: no-preference) {
        #spinner { animation: spin 1s linear 3; }
      }
    </style>
  </head>
  <body>
    <main><h1>Laster</h1><p id="spinner">Henter data.</p></main>
  </body>
</html>
```

- [ ] **Step 4: Write the fixture-suite tests**

`packages/a11y/e2e/motion.spec.ts`:

```ts
import { expect, type Page, test } from "@playwright/test";
import { checkMotion } from "../src/checks/motion.ts";
import type { CheckContext } from "../src/checks/types.ts";
import { installPageHelpers } from "../src/inpage.ts";

const ctx: CheckContext = { where: "/fixture", lang: "nb", theme: "dark", primary: true };

async function motionOn(page: Page, path: string) {
  await page.goto(path);
  await installPageHelpers(page);
  return checkMotion(page, ctx);
}

const RULES_HERE = ["motion/reduced", "motion/long"];

for (const rule of RULES_HERE) {
  test(`${rule}: the failing page fails with exactly this rule`, async ({ page }) => {
    const findings = await motionOn(page, `/${rule}/fail`);
    expect([...new Set(findings.map((found) => found.rule))]).toEqual([rule]);
  });

  test(`${rule}: the passing page is clean`, async ({ page }) => {
    expect(await motionOn(page, `/${rule}/pass`)).toEqual([]);
  });
}

test("an infinite animation is named as running forever", async ({ page }) => {
  const [found] = await motionOn(page, "/motion/long/fail");
  expect(found).toMatchObject({ rule: "motion/long", label: "warning", target: "#spinner" });
  expect(found?.message).toContain("spin (runs forever)");
});

test("an element and its ::before that both animate are one finding", async ({ page }) => {
  await page.goto("/motion/reduced/pass");
  await page.evaluate(() => {
    document.head.insertAdjacentHTML(
      "beforeend",
      "<style>#twice, #twice::before { animation: slide 4s linear; } #twice::before { content: '-'; }</style>",
    );
    document.querySelector("main")?.insertAdjacentHTML("beforeend", '<p id="twice">To ganger.</p>');
  });
  await installPageHelpers(page);
  const findings = await checkMotion(page, ctx);
  expect(findings.map((found) => [found.rule, found.target])).toEqual([
    ["motion/reduced", "#twice"],
  ]);
  expect(findings[0]?.message).toContain("slide on ::before");
});

test("an animation inside an open shadow root is found and named by its host", async ({
  page,
}) => {
  await page.goto("/motion/reduced/pass");
  await page.evaluate(() => {
    const host = document.createElement("div");
    host.id = "host";
    document.querySelector("main")?.append(host);
    const root = host.attachShadow({ mode: "open" });
    root.innerHTML =
      "<style>@keyframes fade { to { opacity: 0.5; } } p { animation: fade 4s linear; }</style><p>Skygge.</p>";
  });
  await installPageHelpers(page);
  const findings = await checkMotion(page, ctx);
  expect(findings.map((found) => [found.rule, found.target])).toEqual([
    ["motion/reduced", "#host"],
  ]);
  expect(findings[0]?.message).toContain("in its shadow root");
});

test("the check puts reduced motion back, and what only ran with motion allowed stops", async ({
  page,
}) => {
  await motionOn(page, "/motion/long/fail");
  const after = await page.evaluate(() => ({
    reduce: matchMedia("(prefers-reduced-motion: reduce)").matches,
    running: document.getAnimations().filter((animation) => animation.playState === "running")
      .length,
  }));
  expect(after).toEqual({ reduce: true, running: 0 });
});

test("a finished or paused animation is not running", async ({ page }) => {
  await page.goto("/motion/reduced/pass");
  await page.evaluate(() => {
    document.head.insertAdjacentHTML(
      "beforeend",
      "<style>#done { animation: slide 10ms linear; } #held { animation: slide 4s linear paused; }</style>",
    );
    document
      .querySelector("main")
      ?.insertAdjacentHTML("beforeend", '<p id="done">Ferdig.</p><p id="held">Pauset.</p>');
  });
  await page.waitForTimeout(200);
  await installPageHelpers(page);
  expect(await checkMotion(page, ctx)).toEqual([]);
});
```

- [ ] **Step 5: Run the fixture suite to see it fail**

Run in `packages/a11y`: `npm run test:e2e -- e2e/motion.spec.ts`
Expected: FAIL. Every test errors with a module-not-found error for `../src/checks/motion.ts`.

- [ ] **Step 6: Add `nextFrames` to the in-page helpers**

Append to `packages/a11y/src/inpage.ts`:

```ts
// Resolves after two animation frames: the first lets the page apply a change
// (an emulated media feature, a new viewport), the second lets it paint.
export async function nextFrames(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((done) => {
        requestAnimationFrame(() => requestAnimationFrame(() => done()));
      }),
  );
}
```

- [ ] **Step 7: Write the check**

`packages/a11y/src/checks/motion.ts`:

```ts
import type { Page } from "@playwright/test";
import { nextFrames } from "../inpage.ts";
import { type Finding, finding } from "../rules.ts";
import type { CheckContext } from "./types.ts";

// An animation longer than this, or one that runs forever, is motion/long.
export const LONG_MS = 5000;

interface Running {
  // The animated element, or its outermost shadow host.
  target: string;
  // The animation's name, with the pseudo-element or the shadow root it runs in.
  what: string;
  // Longer than the limit, or forever. Decided in the page, because Infinity
  // does not survive page.evaluate.
  long: boolean;
  forever: boolean;
}

// Runs inside the page. It is sent as text, so it uses nothing from outside
// its own braces except the helpers on globalThis.__wardA11y.
function runningAnimations(limit: number): Running[] {
  const { selector } = globalThis.__wardA11y;
  // document.getAnimations() leaves out every shadow root, so each open root
  // is asked on its own. Closed roots are not seen.
  const roots: (Document | ShadowRoot)[] = [document];
  for (let index = 0; index < roots.length; index++) {
    for (const el of roots[index]?.querySelectorAll("*") ?? []) {
      if (el.shadowRoot) roots.push(el.shadowRoot);
    }
  }
  const seen = new Set<Animation>();
  const out: Running[] = [];
  for (const root of roots) {
    for (const animation of root.getAnimations()) {
      if (seen.has(animation) || animation.playState !== "running") continue;
      seen.add(animation);
      const effect = animation.effect as KeyframeEffect | null;
      const el = effect?.target;
      if (!effect || !el) continue;
      // An element inside a shadow root has no selector from the document, so
      // the finding names its outermost host.
      let host: Element = el;
      while (host.getRootNode() instanceof ShadowRoot) {
        host = (host.getRootNode() as ShadowRoot).host;
      }
      const name =
        animation instanceof CSSAnimation
          ? animation.animationName
          : animation instanceof CSSTransition
            ? `the transition of ${animation.transitionProperty}`
            : animation.id || "a script animation";
      const where = [
        effect.pseudoElement ? ` on ${effect.pseudoElement}` : "",
        host === el ? "" : ` on <${el.localName}> in its shadow root`,
      ].join("");
      const end = effect.getComputedTiming().endTime;
      // A scroll-driven animation has no end in time and is never long.
      const forever = end === Number.POSITIVE_INFINITY;
      out.push({
        target: selector(host),
        what: `${name}${where}`,
        long: forever || (typeof end === "number" && end > limit),
        forever,
      });
    }
  }
  return out;
}

// One finding per element: an element and its ::before are one baseline entry.
function byElement(found: Running[], describe: (item: Running) => string): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const item of found) {
    const list = out.get(item.target) ?? [];
    out.set(item.target, list);
    const text = describe(item);
    if (!list.includes(text)) list.push(text);
  }
  return out;
}

export async function checkMotion(page: Page, ctx: CheckContext): Promise<Finding[]> {
  // The config runs every page with reduced motion on, so this read is the
  // page as a person with the setting sees it. It comes before any other
  // check touches the page.
  const reduced = await page.evaluate(runningAnimations, LONG_MS);
  let allowed: Running[] = [];
  try {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await nextFrames(page);
    allowed = await page.evaluate(runningAnimations, LONG_MS);
  } finally {
    // Every later check and the last count of tab stops see the page as it
    // loaded: with reduced motion on.
    await page.emulateMedia({ reducedMotion: "reduce" });
    await nextFrames(page);
  }

  const out: Finding[] = [];
  for (const [target, names] of byElement(reduced, (item) => item.what)) {
    out.push(
      finding(
        "motion/reduced",
        ctx.where,
        target,
        `With reduced motion on, this element still animates: ${names.join(", ")}. Stop it under @media (prefers-reduced-motion: reduce).`,
      ),
    );
  }
  const long = allowed.filter((item) => item.long);
  const describe = (item: Running): string =>
    `${item.what} (${item.forever ? "runs forever" : `runs longer than ${LONG_MS / 1000} s`})`;
  for (const [target, names] of byElement(long, describe)) {
    out.push(
      finding(
        "motion/long",
        ctx.where,
        target,
        `With motion allowed, this element animates for a long time: ${names.join(", ")}. Something that moves for more than 5 s needs a way to pause it.`,
      ),
    );
  }
  return out;
}
```

If `npm run typecheck` says `KeyframeEffect.target` is `Element | null` and the `!el` guard does not narrow `host`, keep the guard and annotate as written (`let host: Element = el;`). If it says `endTime` is `CSSNumberish`, the `typeof end === "number"` test is the narrowing it needs; do not cast.

- [ ] **Step 8: Run the motion tests to see them pass**

Run in `packages/a11y`: `npx biome check --write src/inpage.ts src/checks/motion.ts e2e/motion.spec.ts src/rules.ts test/rules.test.ts` then `npm run test:e2e -- e2e/motion.spec.ts`
Expected: 9 passed (4 rule tests and 5 named ones).

If a failing page reports a second rule, fix the page, not the check.

- [ ] **Step 9: Put motion first in the route test**

In `packages/a11y/src/route.ts`, add the import next to the other check imports:

```ts
import { checkMotion } from "./checks/motion.ts";
```

Replace the comment above `CHECKS`:

```ts
// The order is fixed: motion, structure, axe, keyboard, layout, forms. Motion
// goes first when it lands, because a screenshot with animations disabled
// changes what getAnimations() returns.
```

with:

```ts
// The order is fixed: motion, structure, axe, keyboard, layout, forms. Motion
// goes first, because a screenshot with animations disabled changes what
// getAnimations() returns.
```

Add the motion entry as the **first** element of the `CHECKS` array. Every element Task 6 left there (structure, then axe) stays exactly as it is, after it:

```ts
const CHECKS: Check[] = [
  { name: "motion", everyTheme: false, run: checkMotion },
  // ...structure and axe, unchanged from Task 6
];
```

`rulesOf("motion")` gives `motion/reduced` and `motion/long`, so the run record's `ran` list holds both without any other change.

- [ ] **Step 10: Run every suite**

Run in `packages/a11y`: `npx biome check --write src/route.ts` then `npm run lint && npm run typecheck && npm test && npm run test:e2e && npm run test:a11y`
Expected: `npm test` is the previous count plus 1, all pass, and the meta-test passes now that both rules have their pages and `e2e/motion.spec.ts` names them. `npm run test:e2e` is the previous count plus 9. `npm run test:a11y` ends with the same `variants ok` count as before this task: the consumer's pages have no animation, so the clean variant stays at exit 0.

Then in the Ward root: `npm run lint && npm test`, both green with the same counts as before.

Run the invisible-character check from Global Constraints (this task touched `src/rules.ts` and `src/inpage.ts`) and expect no output.

- [ ] **Step 11: Commit**

```bash
git add packages/a11y/src/rules.ts packages/a11y/src/inpage.ts packages/a11y/src/route.ts packages/a11y/src/checks/motion.ts packages/a11y/e2e/motion.spec.ts packages/a11y/fixtures/site/motion packages/a11y/test/rules.test.ts
git commit -m "Add the motion checks: running animations under reduced motion, and long ones when motion is allowed"
```

---

### Task 8: Forms

Two house rules that sit close to a criterion without matching it (spec, Forms): 1.3.5 covers only fields about the user, and 3.3.8 fails a paste block only on a sign-in step with no other method. The group is last in the route test, and it is the only one that sends an event to the page.

Probed on Playwright 1.65.2 and its Chromium headless shell, 10.12.2026, before this task was written: a synthetic `new ClipboardEvent("paste", { bubbles: true, cancelable: true, composed: true, clipboardData })` dispatched on a password input comes back with `defaultPrevented` true for an `onpaste="return false"` attribute, for an `addEventListener` handler that calls `preventDefault()`, and for a capture-phase handler on `document`. A field with no handler came back not prevented. In all four cases the field's value was unchanged: a synthetic paste inserts no text. A handler can still write the value itself, so the check puts the value back.

Known limits, written into the code as comments: a handler that ignores events whose `isTrusted` is false is not caught; inputs inside a shadow root are not read; a `type="text"` field with `inputmode="email"` is not an email field to this check.

**Files:**
- Create: `packages/a11y/src/checks/forms.ts`, `packages/a11y/e2e/forms.spec.ts`
- Create, under `packages/a11y/fixtures/site/forms/`: `autocomplete/fail.html`, `autocomplete/pass.html`, `paste-blocked/fail.html`, `paste-blocked/pass.html`
- Modify: `packages/a11y/src/rules.ts` (two rules), `packages/a11y/src/route.ts` (`CHECKS`)
- Test: `packages/a11y/test/rules.test.ts`, `packages/a11y/test/meta.test.ts` (unchanged; it reads `RULES`)

**Interfaces:**
- Consumes: `finding`, `Finding`, `RULES` from `src/rules.ts`; `CheckContext` from `src/checks/types.ts`; `installPageHelpers`, `globalThis.__wardA11y.selector` and `.rendered` from `src/inpage.ts`; `CHECKS` in `src/route.ts` as Task 7 left it (motion, structure, axe).
- Produces, from `src/checks/forms.ts`: `checkForms(page: Page, ctx: CheckContext): Promise<Finding[]>`. It needs `installPageHelpers(page)` to have run on the current document. Every field it pastes into has the value it had before.
- New rule ids: `forms/autocomplete` and `forms/paste-blocked`, both house rules. A finding's `target` is the `selector()` of the input.
- `CHECKS` ends with `{ name: "forms", everyTheme: false, run: checkForms }`. Task 9 inserts the layout entry **before** it, so forms stays last.

- [ ] **Step 1: Add the two rules and the unit test**

In `packages/a11y/src/rules.ts`, add the two rules to `RULES` after `"motion/long"`:

```ts
  "forms/autocomplete": {
    label: "house",
    title: "Email, phone and password fields say what they ask for",
  },
  "forms/paste-blocked": { label: "house", title: "Password fields accept a paste" },
```

Append to `packages/a11y/test/rules.test.ts`:

```ts
test("both form rules are house rules that can be listed", () => {
  for (const rule of ["forms/autocomplete", "forms/paste-blocked"] as const) {
    assert.equal(RULES[rule].label, "house", rule);
    assert.equal(canBaseline(rule), true, rule);
  }
});
```

- [ ] **Step 2: Run the unit tests to see the meta-test fail**

Run in `packages/a11y`: `npm test`
Expected: FAIL in `test/meta.test.ts` with `forms/autocomplete has no fail.html`. The new test in `test/rules.test.ts` passes.

- [ ] **Step 3: Write the fixture pages**

Each failing page has one defect. Every field has a visible label, so the pages stay clean for the axe pass too.

`packages/a11y/fixtures/site/forms/autocomplete/fail.html` (an email field with no `autocomplete`):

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
      </form>
    </main>
  </body>
</html>
```

`packages/a11y/fixtures/site/forms/autocomplete/pass.html` (each kind with a token, and a phone field for someone else's number set to `off`, which is how I tell the check a field is not about the person filling it in):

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
        <label for="password">Passord</label>
        <input id="password" type="password" autocomplete="current-password">
      </form>
    </main>
  </body>
</html>
```

`packages/a11y/fixtures/site/forms/paste-blocked/fail.html` (the field has its token, so only the paste rule fires):

```html
<!doctype html>
<html lang="nb" data-theme="dark">
  <head><meta charset="utf-8"><title>Paste blocked, fail</title></head>
  <body>
    <main>
      <h1>Logg inn</h1>
      <form>
        <label for="password">Passord</label>
        <input id="password" type="password" autocomplete="current-password" onpaste="return false">
      </form>
    </main>
  </body>
</html>
```

`packages/a11y/fixtures/site/forms/paste-blocked/pass.html` (a paste handler that only listens):

```html
<!doctype html>
<html lang="nb" data-theme="dark">
  <head><meta charset="utf-8"><title>Paste blocked, pass</title></head>
  <body>
    <main>
      <h1>Logg inn</h1>
      <form>
        <label for="password">Passord</label>
        <input id="password" type="password" autocomplete="current-password">
      </form>
    </main>
    <script>
      document.querySelector("#password").addEventListener("paste", () => {
        document.body.dataset.pasted = "yes";
      });
    </script>
  </body>
</html>
```

- [ ] **Step 4: Write the fixture-suite tests**

`packages/a11y/e2e/forms.spec.ts`:

```ts
import { expect, type Page, test } from "@playwright/test";
import { checkForms } from "../src/checks/forms.ts";
import type { CheckContext } from "../src/checks/types.ts";
import { installPageHelpers } from "../src/inpage.ts";

const ctx: CheckContext = { where: "/fixture", lang: "nb", theme: "dark", primary: true };

async function formsOn(page: Page, path: string) {
  await page.goto(path);
  await installPageHelpers(page);
  return checkForms(page, ctx);
}

const RULES_HERE = ["forms/autocomplete", "forms/paste-blocked"];

for (const rule of RULES_HERE) {
  test(`${rule}: the failing page fails with exactly this rule`, async ({ page }) => {
    const findings = await formsOn(page, `/${rule}/fail`);
    expect([...new Set(findings.map((found) => found.rule))]).toEqual([rule]);
  });

  test(`${rule}: the passing page is clean`, async ({ page }) => {
    expect(await formsOn(page, `/${rule}/pass`)).toEqual([]);
  });
}

test("a field that is not rendered yet still needs its autocomplete", async ({ page }) => {
  await page.goto("/forms/autocomplete/pass");
  await page.evaluate(() => {
    document
      .querySelector("form")
      ?.insertAdjacentHTML(
        "beforeend",
        '<div hidden><label for="later">E-post</label><input id="later" type="email"></div>',
      );
  });
  await installPageHelpers(page);
  const findings = await checkForms(page, ctx);
  expect(findings.map((found) => [found.rule, found.target])).toEqual([
    ["forms/autocomplete", "#later"],
  ]);
});

test("a text field with inputmode email is not read as an email field", async ({ page }) => {
  // A known limit: the check reads the type, and inputmode only picks a
  // keyboard. The docs list it.
  await page.goto("/forms/autocomplete/pass");
  await page.evaluate(() => {
    document
      .querySelector("form")
      ?.insertAdjacentHTML(
        "beforeend",
        '<label for="loose">E-post</label><input id="loose" type="text" inputmode="email">',
      );
  });
  await installPageHelpers(page);
  expect(await checkForms(page, ctx)).toEqual([]);
});

test("a handler on document in the capture phase that blocks paste is caught", async ({
  page,
}) => {
  await page.goto("/forms/paste-blocked/pass");
  await page.evaluate(() => {
    document.addEventListener("paste", (event) => event.preventDefault(), true);
  });
  await installPageHelpers(page);
  const findings = await checkForms(page, ctx);
  expect(findings.map((found) => [found.rule, found.target])).toEqual([
    ["forms/paste-blocked", "#password"],
  ]);
});

test("the check leaves a field's value as it was, even when a handler writes it", async ({
  page,
}) => {
  await page.goto("/forms/paste-blocked/pass");
  await page.evaluate(() => {
    const field = document.querySelector<HTMLInputElement>("#password");
    if (!field) return;
    field.value = "hemmelig";
    field.addEventListener("paste", (event) => {
      event.preventDefault();
      field.value = event.clipboardData?.getData("text/plain") ?? "";
    });
  });
  await installPageHelpers(page);
  const findings = await checkForms(page, ctx);
  expect(findings.map((found) => found.rule)).toEqual(["forms/paste-blocked"]);
  expect(await page.locator("#password").inputValue()).toBe("hemmelig");
});

test("a disabled or hidden password field is not pasted into", async ({ page }) => {
  await page.goto("/forms/paste-blocked/pass");
  await page.evaluate(() => {
    document
      .querySelector("form")
      ?.insertAdjacentHTML(
        "beforeend",
        '<fieldset disabled><label for="off">Gammelt passord</label><input id="off" type="password" autocomplete="current-password" onpaste="return false"></fieldset>' +
          '<div hidden><label for="later">Nytt passord</label><input id="later" type="password" autocomplete="new-password" onpaste="return false"></div>',
      );
  });
  await installPageHelpers(page);
  expect(await checkForms(page, ctx)).toEqual([]);
});
```

- [ ] **Step 5: Run the fixture suite to see it fail**

Run in `packages/a11y`: `npm run test:e2e -- e2e/forms.spec.ts`
Expected: FAIL. Every test errors with a module-not-found error for `../src/checks/forms.ts`.

- [ ] **Step 6: Write the check**

`packages/a11y/src/checks/forms.ts`:

```ts
import type { Page } from "@playwright/test";
import { type Finding, finding } from "../rules.ts";
import type { CheckContext } from "./types.ts";

// The input types whose value is usually about the person filling them in.
const PERSONAL = ["email", "tel", "password"];

export async function checkForms(page: Page, ctx: CheckContext): Promise<Finding[]> {
  const facts = await page.evaluate((personal) => {
    const { selector, rendered } = globalThis.__wardA11y;
    // Inputs inside a shadow root are not read: a known limit.
    const fields = [...document.querySelectorAll("input")];

    // Every field in the document, rendered or not: the attribute is there or
    // it is not, whatever step of the form is showing. The check reads the
    // type, so a type="text" field with inputmode="email" is not read.
    const missing = fields
      .filter((field) => personal.includes(field.type) && !field.hasAttribute("autocomplete"))
      .map((field) => ({ target: selector(field), type: field.type }));

    // A synthetic paste inserts no text, and the field's value is put back in
    // case a handler wrote it. A handler that ignores events whose isTrusted
    // is false is not caught: a known limit.
    const blocked = fields
      .filter((field) => field.type === "password" && rendered(field))
      .filter((field) => !field.matches(":disabled"))
      .filter((field) => {
        const before = field.value;
        const data = new DataTransfer();
        data.setData("text/plain", "ward-a11y");
        const paste = new ClipboardEvent("paste", {
          bubbles: true,
          cancelable: true,
          composed: true,
          clipboardData: data,
        });
        field.dispatchEvent(paste);
        field.value = before;
        return paste.defaultPrevented;
      })
      .map((field) => selector(field));

    return { missing, blocked };
  }, PERSONAL);

  return [
    ...facts.missing.map(({ target, type }) =>
      finding(
        "forms/autocomplete",
        ctx.where,
        target,
        `This ${type} field has no autocomplete attribute. Give it the token for what it asks, such as "email", "tel", "current-password" or "new-password", or autocomplete="off" when the field is not about the person filling it in.`,
      ),
    ),
    ...facts.blocked.map((target) =>
      finding(
        "forms/paste-blocked",
        ctx.where,
        target,
        "This password field cancels a paste, so a password manager or a pasted password cannot fill it.",
      ),
    ),
  ];
}
```

- [ ] **Step 7: Run the forms tests to see them pass**

Run in `packages/a11y`: `npx biome check --write src/checks/forms.ts e2e/forms.spec.ts src/rules.ts test/rules.test.ts` then `npm run test:e2e -- e2e/forms.spec.ts`
Expected: 9 passed (4 rule tests and 5 named ones).

If a failing page reports a second rule, fix the page, not the check.

- [ ] **Step 8: Put forms last in the route test**

In `packages/a11y/src/route.ts`, add the import next to the other check imports:

```ts
import { checkForms } from "./checks/forms.ts";
```

Add the forms entry as the **last** element of `CHECKS`. Every element before it (motion, structure and axe, as Task 7 left them) stays exactly as it is:

```ts
const CHECKS: Check[] = [
  // ...motion, structure and axe, unchanged from Task 7
  { name: "forms", everyTheme: false, run: checkForms },
];
```

The layout tasks insert their entry before this one, so forms stays last, as the spec's order says.

- [ ] **Step 9: Run every suite**

Run in `packages/a11y`: `npx biome check --write src/route.ts` then `npm run lint && npm run typecheck && npm test && npm run test:e2e && npm run test:a11y`
Expected: `npm test` is the previous count plus 1, all pass, and the meta-test passes. `npm run test:e2e` is the previous count plus 9. `npm run test:a11y` ends with the same `variants ok` count as before this task: the consumer's pages have no inputs, so the clean variant stays at exit 0.

Then in the Ward root: `npm run lint && npm test`, both green with the same counts as before.

Run the invisible-character check from Global Constraints (this task touched `src/rules.ts`) and expect no output.

- [ ] **Step 10: Commit**

```bash
git add packages/a11y/src/rules.ts packages/a11y/src/route.ts packages/a11y/src/checks/forms.ts packages/a11y/e2e/forms.spec.ts packages/a11y/fixtures/site/forms packages/a11y/test/rules.test.ts
git commit -m "Add the form checks: autocomplete on personal fields, and paste allowed in password fields"
```

---

<!-- TASKS 9-11 -->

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
