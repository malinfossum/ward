# Ward: the accessibility package

**Status:** design, approved in brainstorm 01.12.2026, not stress-tested yet · **Date:** 01.12.2026

This replaces the "Accessibility module" section of `2026-09-25-ci-standard-design.md`. That section
described a package that never shipped, and research and six spikes since then changed how most of
it should work.

## Why

Accessibility is a value I show publicly, and today Ward only runs whatever `test:a11y` script a repo
happens to have. Each repo carries its own axe scan, and axe alone is thin: axe-core 4.14.1 has a rule
for 21 of the 55 WCAG 2.2 A and AA criteria, and each of those rules covers only part of its
criterion. It has no rule for keyboard traps, visible focus, reflow, or status messages.

`@malinfossum/ward-a11y` is one package that every web repo of mine installs. It runs the same
page-level checks on every route from one config file, gives short helpers for the states a page
load cannot reach, and fails the gate on anything not written down in a baseline file with a reason
and an expiry date.

Automated checks still catch a minority of accessibility defects. The package says what it does not
test, and a manual pass with NVDA stays on every release checklist.

## What v1 is

- **Web only.** WPF gets its own spec and plan afterwards.
- **Built for my repos.** It is public and documented, with no configuration for other people's
  conventions. The theme is the `theme` key in `localStorage` and the `data-theme` attribute on
  `<html>`, because that is how my design system does it.
- **Done when:** the package is published; every check has a fixture page that fails and one that
  passes; Varde and the `web-react-ts` scaffold run it in `strict` through `ward / gate`; the README
  ships the status table and the manual checklist.
- **Not in v1:** the rollout to my other repos (its own plan), `apply.mjs` writing the consumer
  files, the weekly audit listing baseline entries, a real screen reader in CI, WPF.

## Decisions

1. **The package owns the suite; the repo owns a config and its scenarios.** One config file drives
   every page-level check with no test code in the repo. A new check reaches every repo through a
   version bump. Rejected: helpers only (coverage drifts and every new check means editing every
   repo) and a crawler (it cannot reach a dialog or a form error).
2. **Three labels on every finding.** `WCAG` fails the build and names the criterion. `house rule`
   fails the build and says it is my rule. `warning` never fails and is used where a check has to
   guess. A report never presents a house rule as a WCAG failure.
3. **A baseline file, and `strict` from day one.** Known findings live in `a11y-baseline.json` with a
   reason, an issue and an expiry date. Anything unlisted fails. Rejected: a long `warn` phase, where
   new defects hide among old ones.
4. **My own observer records announcements.** The Guidepup virtual screen reader loads and runs, but
   its log cannot decide my rules (spike, 01.12.2026): a region injected already filled logs
   nothing, a hidden region logs like a visible one, clear-then-write logs the phrase twice, and
   `ariaNotify()` calls are not recorded. An observer of about 55 lines gave every flag the rules
   need. This reverses the earlier decision to use Guidepup.
5. **Visible focus is measured in pixels.** A computed-style diff passes a focus style that changes
   nothing on screen (`outline-color` with no outline). The check compares two captures of each tab
   stop, focused and blurred.
6. **A caret alone is not visible focus on a text field. House rule.** WCAG accepts the caret: the
   Understanding page for 2.4.7 gives "a vertical bar is displayed in the field" as an example. I
   ask for more, because a 1 px blinking bar is easy to miss when tabbing fast.
7. **In forced colors, Chromium's recolor of an element's own border is not a focus indicator.
   House rule.** A button whose only focus style was a background change kept 460 changed pixels in
   forced colors, all of it the browser recoloring the 1 px border, at 1.39:1 in light and 1.46:1
   in dark, painted unevenly between runs. A 2 px outline changed 1408 pixels in the same test.
8. **Published on npm under my scope.** Dependabot then bumps it for free in every repo. The first
   version goes out with `npm publish` and 2FA from my machine. Every later version is staged from
   a hand-started workflow and becomes public only when I approve it with 2FA. Rejected: staging the
   first version too (a new package gets a public `0.0.0-stage` placeholder before I approve
   anything), GitHub Packages (every consumer needs a token), a tarball on a GitHub release
   (Dependabot does not bump it, so every bump would wait for me).
9. **A real screen reader in CI is a follow-up.** A spike after v1 decides whether a weekly NVDA job
   is built. The package's own recorder checks the DOM contract of a live region, and the docs say
   that it is not speech.

## Where the code lives

`packages/a11y/` in Ward, with its own `package.json` and lockfile. It is not an npm workspace:
Ward's root keeps its single dev dependency, and the root `npm test` stays offline and browser-free.

- TypeScript source, built to ESM with type declarations at publish. ESM only.
- `@playwright/test` is a peer dependency and the only one. Two copies of Playwright fail every test
  file ("two different versions"; spike), so the package must never bring its own.
- `@axe-core/playwright` and `axe-core` are dependencies pinned to an exact version, so every repo
  on one package version runs one axe version. An axe upgrade is a package release.
  `pixelmatch` and `pngjs` are direct dependencies for the focus compare.
- The package is checked by Ward's own gate: a second caller job in `ward.yml` runs `ci.yml` with
  `node: packages/a11y`. Its scripts follow the node contract: `lint`, `typecheck`, `test` (unit
  tests on Node's test runner), `build`, and `test:e2e` (the fixture suite in Playwright, which
  always fails hard).

Units inside the package, each with one job:

| Unit | Does |
|---|---|
| `config` | `defineA11yConfig()`: turns my options into a Playwright config |
| `suite` | `defineSuite()`: registers one test per route |
| `fixture` | the `test` export with the `a11y` fixture and its helpers |
| `checks/*` | one file per check group; each returns findings and never throws on a finding |
| `recorder` | the in-page observer and the reader on the test side |
| `baseline` | pure functions: validate the file, match findings to entries, find stale and expired entries |
| `reporter` | terminal output, job summary, annotations |

A finding is one shape everywhere: `label` (`wcag`, `house`, `warning`), `rule` (an id such as
`focus/not-visible`), `criterion` (for `wcag`), `where` (the route or the scenario name), `target`
(a selector), `message`, and `help` (a link to the fix).

## What a repo adds

A dev dependency on `@malinfossum/ward-a11y`, and four things:

**`playwright.a11y.config.ts`**

```ts
import { defineA11yConfig } from "@malinfossum/ward-a11y";

export default defineA11yConfig({
  build: "dist",
  themes: ["dark", "light"],
  languages: {
    nb: { routes: ["/", "/about"] },
    en: { routes: ["/en/", "/en/about"] },
  },
});
```

- `languages` maps a language code to its routes. The code is what `<html lang>` must say. A repo
  that keeps the language in `localStorage` instead of the URL adds `storage`:
  `en: { routes: ["/"], storage: { lang: "en" } }`.
- `themes` lists the themes. The package writes each to `localStorage` before load and stops the
  test with a clear error if `<html data-theme>` does not follow.
- `build` is the folder of the production build. Every `.html` page in it must be listed as a route
  in some language, or the run fails: a new page cannot ship unchecked. Routes that exist only in
  the client router have no file, so listing those is on me.
- `ready` (optional, per route or for all) names a selector that marks the page as loaded. Without
  it the package waits until `main` has content and the number of tab stops is the same in two
  reads. One Varde route showed 23 tab stops when it hydrated and 118 once its data arrived (spike),
  so no check runs before the page is ready.
- The package fills in the rest: Chromium only, `npm run preview` on the production build with
  `reuseExistingServer: false`, reduced motion set explicitly (my own PC reports it by default,
  which would hide the difference), `--disable-lcd-text`, and its own output folders `a11y-results/`
  and `a11y-report/`.

**`e2e/a11y/suite.spec.ts`**

```ts
import { defineSuite, test } from "@malinfossum/ward-a11y";

defineSuite((title, body) => test(title, body));
```

The closure is there for a reason. Tests registered from inside the package get the package file
as their location, so `playwright test e2e/a11y/suite.spec.ts` finds nothing and CI annotations point
into `node_modules` (spike). Calling `test` in the repo's own file fixes both.

**`e2e/a11y/*.spec.ts`**: hand-written scenarios, see "Scenarios".

**`a11y-baseline.json`** in the repo root, see "The baseline file".

The script is `"test:a11y": "playwright test -c playwright.a11y.config.ts"`. The repo's functional
Playwright config must ignore `e2e/a11y/`, or `test:e2e` runs the scenarios a second time. The `a11y`
fixture throws with that instruction when it runs under a config `defineA11yConfig()` did not make.

## Page-level checks

Each theme and language pair is a Playwright project, and each route is one test in it. A route test
runs every check, collects the findings, compares them with the baseline and fails once at the end
with the full list. It never stops at the first finding.

**Preconditions.** A route that renders no `main` with content fails as `structure/main` and its
other checks are skipped, because a blank page would pass them all.

**Order inside a route test:** motion, structure, axe, keyboard, layout. Motion goes first because a
screenshot with animations disabled changes what `getAnimations()` returns (spike).

**No full cross product.** The first theme in the list is the primary one.

| Check group | Primary theme | Other themes |
|---|---|---|
| axe | every route | every route |
| keyboard walk and focus compare at 1280 px | every route | every route |
| focus compare in forced colors | every route | no |
| keyboard walk at 320 px, no compare | every route | no |
| layout, structure, motion, forms | every route | no |

### axe

- Rules tagged `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa` or `wcag22aa` fail, labeled `WCAG` with the
  rule's criterion. All five tags are named because `wcag22aa` alone runs one rule.
- Rules tagged `best-practice` are warnings. Three are switched off there because my own structure
  checks cover them: `heading-order`, `landmark-one-main`, `page-has-heading-one`.
- `incomplete` results are listed as "needs a manual look". They never fail and are never dropped.
- axe's `target-size` stays at its 24 px default. It passes on size or spacing, so raising it to 44
  would not test my 44 px rule.

### Keyboard

A real Tab walk from the top of the page to the end. The initial focus is recorded as stop 0, since
an open modal starts focused. One macrotask settles after each press, so a handler that moves focus
on a timer is seen.

How the walk ends (spike): `<body>` focused with `document.hasFocus()` false means the walk left the
page and is complete. `<body>` with `hasFocus()` true means focus was dropped. The same element twice
with the Tab press `defaultPrevented` means stuck. A stop revisited before the end means a trap.

| Rule | Label | Fails when |
|---|---|---|
| `keyboard/trap` | WCAG 2.1.2 | the walk is stuck or revisits a stop before the end |
| `keyboard/focus-dropped` | house rule | focus lands on `<body>` in the middle of the walk |
| `keyboard/positive-tabindex` | house rule | a stop has `tabindex` above 0 |
| `keyboard/invisible-stop` | WCAG 2.4.7 | the focused element renders no box |
| `keyboard/hidden-attribute` | house rule | the focused element or an ancestor has `hidden`, overridden by an author `display` rule |
| `keyboard/skip-link` | WCAG 2.4.1 | the first stop links to an in-page target that is missing, or the Tab after Enter does not land inside the target |
| `focus/not-visible` | WCAG 2.4.7 | the focus compare finds no visible change (not a text field) |
| `focus/caret-only` | house rule | a text field shows no change besides the caret |
| `focus/forced-colors` | house rule | no visible change in forced colors, the element's own border left out |
| `focus/obscured` | WCAG 2.4.11 | fixed or sticky content covers every sample point of the focused element |
| `focus/partly-obscured` | house rule | it covers some sample points (my bar is 2.4.12) |
| `keyboard/order` | warning | a stop sits clearly above or before the previous one on screen |

**The focus compare** (spike: 732 tab stops on Varde, three runs, the same 4 flags each time, all one
real defect):

- Press Tab, capture, `el.blur()`, capture, `el.focus({ preventScroll: true })`. Scroll position was
  unchanged on all 732 stops.
- Captures are `page.screenshot({ clip })` around the element with a margin. `locator.screenshot()`
  saw 0 pixels of a 2 px outline.
- Settings that removed false results: animations disabled, caret hidden, the mouse never moved, the
  selection collapsed (Tab selects a filled input's text), `--disable-lcd-text`.
- A stop is flagged under 30 changed pixels. Caret noise measured 16 to 19 and the faintest real
  indicator 120. The margin is 8 px and widens to 32 px when the count is 0, for rings with a large
  offset.
- Nothing is compared against a stored image. Both captures come from the same run on the same
  machine, so font rendering on the CI runner cannot break it.
- A ring under roughly 1.3:1 contrast reads as no change and fails. Underline-only passes.

**Forced colors.** The compare runs once more with `forcedColors: "active"`. A ring made only of
`box-shadow` vanishes there (1432 changed pixels became 0 in the spike). Three rules keep the pass
honest: captures use `page.screenshot({ clip })` only; `emulateMedia` is applied again before every
capture; a sentinel element's computed system color is checked before a capture is trusted. A tall
screenshot silently drops forced colors for every later capture while `matchMedia` still reports it
as active (spike). Pixels on the element's own border band are masked out before counting
(decision 7). A control whose only forced-colors focus style is its own border therefore fails; the
fix is an outline.

**Focus obscured.** Nine sample points per focused element (center, corners, edge midpoints) read
with `elementFromPoint`. Testing the center alone fails elements that are partly covered, which AA
allows.

### Layout

| Rule | Label | Fails when |
|---|---|---|
| `layout/reflow` | WCAG 1.4.10 | at 320 px the page scrolls sideways, an element's right edge passes the viewport, or content is clipped |
| `layout/text-spacing` | WCAG 1.4.12 | content is clipped with the WCAG text-spacing override applied |
| `layout/target-44` | house rule | a standalone target is under 44 × 44 px, measured on the element the pointer hits; links in running text are exempt |
| `layout/zoom-200` | warning | content is clipped at a 640 × 360 viewport with `deviceScaleFactor: 2` (there is no real zoom API) |
| `layout/text-overlap` | warning | two text boxes overlap |

`scrollWidth <= clientWidth` alone misses content cut off by `overflow-x: hidden`, so reflow and
text spacing share a clipping detector. It has an allowlist for content that is clipped on purpose:
visually hidden text, `text-overflow: ellipsis`, line clamp.

### Structure and language

| Rule | Label | Fails when |
|---|---|---|
| `structure/main` | house rule | the page has no `main` with content |
| `structure/lang` | WCAG 3.1.1 | `<html lang>` is not the language the route is listed under |
| `structure/title-empty` | WCAG 2.4.2 | the title is empty |
| `structure/title-duplicate` | house rule | two routes in the run share a title, across languages too |
| `structure/one-h1` | house rule | the page has no `h1` or more than one |
| `structure/heading-order` | house rule | a heading level is skipped |
| `structure/live-regions` | house rule | more than one status region or more than one alert region at load, or a region that is not empty at load |

`<output>` counts as the page's status region. It is allowed, and the docs recommend
`role="status"` instead, because screen reader support for `<output>` is uneven.

### Motion

| Rule | Label | Fails when |
|---|---|---|
| `motion/reduced` | house rule | any animation is running with reduced motion on |
| `motion/long` | warning | with motion allowed, an animation runs longer than 5 s or forever |

`document.getAnimations()` plus every shadow root's, filtered on `playState === "running"`. Chromium
stops nothing by itself under reduced motion; only an author rule removes an animation (spike). WCAG
2.3.3 is narrower than my rule: a fade is not motion there. My repos already switch fades off.

### Forms

Automatic on any page with a form.

| Rule | Label | Fails when |
|---|---|---|
| `forms/autocomplete` | WCAG 1.3.5 | an `email`, `tel` or `password` input has no `autocomplete` token |
| `forms/paste-blocked` | WCAG 3.3.8 | a password field cancels a paste |

## Scenarios

States a page load cannot reach get short hand-written tests. They import `test` from the package and
use one fixture, `a11y`. Each helper takes the action as a function, so the
package knows exactly when to start watching.

```ts
import { test } from "@malinfossum/ward-a11y";

test("saving a filter announces the result", async ({ page, a11y }) => {
  await page.goto("/search");
  await a11y.expectAnnouncement("Filter saved", async () => {
    await page.getByRole("button", { name: "Save filter" }).click();
  });
});
```

| Helper | Checks |
|---|---|
| `audit(scope?)` | the axe pass and the 44 px target check on the page as it is now, without a reload |
| `auditDialog(open)` | focus moves into the dialog; Tab stays inside for a full cycle; the axe pass scoped to the dialog element; Escape closes it; focus returns to the element that opened it |
| `expectAnnouncement(text, action, options?)` | the action announces `text`, see the rules below |
| `expectNoAnnouncement(action)` | nothing is announced; a change the user caused and can see needs no announcement |
| `expectRouteChange(action)` | the URL changes and focus lands on the new page's heading, never on a container |
| `expectFormErrors(submit)` | each invalid field is marked and tied to its error text, and focus lands on an error summary that links to each field |

Every helper fails with `focus/on-body` (house rule) when focus ends on `<body>`.

The dialog scan is scoped to the dialog because axe's page-level rules fire on the inert background.
The dialog rules (`dialog/focus-in`, `dialog/focus-escapes`, `dialog/escape`, `dialog/focus-return`)
and `route/focus` are house rules, after the ARIA Authoring Practices patterns. In
`expectFormErrors`, an error with no text tied to its field is `forms/error-unlinked` (WCAG 3.3.1);
a missing `aria-invalid` and a missing error summary are house rules.

### What `expectAnnouncement` decides

| Rule | Label | Fails when |
|---|---|---|
| `announce/missing` | WCAG 4.1.3 | the text is never announced |
| `announce/repeated` | house rule | it is announced more than once (a clear followed by a write counts as one) |
| `announce/region-late` | house rule | the region did not exist before the action started |
| `announce/region-prefilled` | house rule | the region was not empty before its first change |
| `announce/region-hidden` | house rule | the region was hidden when it changed, or was replaced by a new node |
| `announce/rich-content` | house rule | the region holds a focusable or interactive element |
| `announce/too-long` | house rule | the text is over 150 characters |
| `announce/assertive` | house rule | it is assertive and the scenario did not pass `{ assertive: true }` |
| `announce/alert-injected` | warning | a `role="alert"` was inserted already filled (most screen readers do read that) |
| `announce/aria-extras` | warning | the region uses `aria-atomic`, `aria-busy` or `aria-relevant` |
| `announce/alert-plus-live` | warning | `role="alert"` together with `aria-live` (read twice by VoiceOver on iOS) |
| `announce/partial` | warning | the region is not atomic and the changed part differs from its full text |

`expectNoAnnouncement` fails with `announce/unexpected` (house rule).

The one-region caps and the 150 characters are my rules, with no WCAG source. `role="alertdialog"` is
not a live region here, so its buttons do not trip `announce/rich-content`.

## The recorder

An init script, added to the browser context before any page script runs, so it sees the first
inline script.

**What counts as a live region:** `role="status"`, `role="alert"`, `role="log"`, `<output>`, and
`aria-live="polite"` or `"assertive"`. An explicit `aria-live` decides the politeness over the role.

**What it records.** One entry per region per mutation batch: time, politeness, the region's full
text, the text that was added, and five flags: the region existed when the window started, it was
empty before the change, it was hidden at the change, it was created inside the window, it was
inserted already filled. A clear and a write in the same tick are one batch and one entry. A batch
that leaves the region empty is a clear and is not an announcement.

**What the design settles:**

- **`aria-relevant`.** Only the default behavior is modeled: additions and text changes announce,
  removals do not. A region that sets `aria-relevant` gets the warning and is judged by the default.
- **Text that is not atomic.** `expectAnnouncement` matches the region's full text after the change.
  When the region is not atomic and the added part differs from the full text, the finding is the
  `announce/partial` warning: a screen reader may read only the part that changed. Clear, then write
  once, makes the two equal.
- **Attribute changes.** A class or style change inside a region is never an announcement. The
  observer does watch `role` and `aria-live`, to know the politeness at the moment of the change.
- **Hidden.** A region counts as hidden when it or an ancestor has `display: none`,
  `visibility: hidden`, `hidden`, `inert` or `aria-hidden="true"`. Visually hidden text that stays
  in the accessibility tree is not hidden.
- **Shadow DOM.** The init script wraps `attachShadow`, so every shadow root made by script gets an
  observer, open or closed. Open declarative roots are found by a walk at `DOMContentLoaded`. Closed
  declarative roots are not seen.
- **Iframes.** The main frame only in v1. Iframes go in the "not tested" list.
- **`ariaNotify()`.** The init script wraps it on `Element` and `Document` and records the text and
  priority. `expectAnnouncement` passes on either channel.

**Reading it.** The test side polls the page every 50 ms and keeps the log in the test process.
Reading once right after a click missed a 150 ms async handler 10 times out of 10; polling caught it
10 of 10 (spike). After the first match the window stays open another 500 ms to catch a repeat.
`expectNoAnnouncement` watches for the same 500 ms. A full page load starts a fresh log; what the new
page holds at load is judged by `structure/live-regions`.

It checks that the page does what a screen reader needs. It does not check what a screen reader
says: ordering, interruption and wording still need NVDA and a person.

## The baseline file

`a11y-baseline.json` in the repo root. No file means no entries.

```json
{
  "entries": [
    {
      "where": "/search",
      "rule": "layout/target-44",
      "target": "#filter-reset",
      "reason": "Comes from the map widget, replaced in the search redesign",
      "issue": "https://github.com/malinfossum/example/issues/12",
      "expires": "2027-02-15"
    }
  ]
}
```

`where` is a route, or the scenario's test title for a scenario finding. An entry covers its finding
in every theme.

The run fails on:

- a `WCAG` or `house rule` finding with no entry;
- an entry that matches no finding (the defect is fixed, so the entry goes);
- an entry past its `expires` date;
- an entry missing `reason`, `issue` or `expires`;
- an `expires` more than 90 days ahead.

Warnings cannot be listed. Nothing writes the file for me and CI never writes it. A failed run prints
each new finding as an entry ready to paste, with `reason`, `issue` and `expires` empty, so a finding
cannot be waved through without the three answers.

`target` is matched as an exact string. When an element moves, its old entry goes stale and the
finding shows up as new. That is the cost of not guessing which element is "the same".

Checks that need the whole run (stale entries, duplicate titles) run once after the last test, and
only when the run was complete: every project, no filter on the command line.

## Reporting

- **Terminal:** findings grouped by route, each with its label, rule, element and fix link.
- **Pull request:** a job summary table (route, label, rule, count) and one annotation per rule.
- **Artifact:** the Playwright HTML report, the trace and the element captures.

The reporter ships in the package and is set by `defineA11yConfig()`. Passing `--reporter` on the
command line replaces it, so nothing that decides pass or fail lives in the reporter.

Artifacts on a public repo can be downloaded by anyone signed in to GitHub. Scenarios use test data
only, and the docs say so.

## Changes to Ward's core

- `ci.yml`, node job: one `actions/upload-artifact` step after the contract, when `a11y` is not
  `off` and the job was not cancelled. It uploads `a11y-report/` and `a11y-results/`, ignores missing
  files and keeps them 14 days.
- `tools/drift.mjs`: `a11y-baseline.json` and `playwright.a11y.config.*` join the guarded list, so a
  pull request that edits what the package checks gets the warning.
- `templates/dependabot.yml`: an `a11y` group ahead of `npm-minor-patch`, holding the package and
  `@playwright/test`, with majors included so the two move together. The existing policy merges a
  green dev-dependency major after the 21-day cooldown and holds a red one.
- `ward.yml`: the second caller job for `packages/a11y`. Ward's own `dependabot.yml` gets an npm
  block for that folder.
- The `a11y` input keeps `off`, `warn` and `strict`. New repos go straight to `strict`.
- Nothing else in the gate changes: `ci.yml` already builds before the browser steps and installs
  Chromium once.

## Release

- **Version numbers** are the package's own. `0.x` until the v1 bar above is met. From `1.0.0`: a
  check that can fail a clean repo is a major, a new warning is a minor, a fix is a patch.
- **First version:** `npm publish` from my machine, approved by my 2FA prompt. It carries no
  provenance, which a local publish cannot have.
- **Right after:** I create the trusted publisher on npmjs.com (owner, repository, workflow file
  name) with direct publish unticked, so the workflow can only stage. A configuration that is never
  used expires after 48 hours, so the first workflow run follows inside that window.
- **Later versions:** `.github/workflows/publish-a11y.yml`, started by hand, on `main` only, with
  `id-token: write`, no cache, no stored token and no `pull_request_target`. It installs, builds,
  runs the tests and calls `npm stage publish`. The version is public only after I approve it with
  2FA on npmjs.com. Provenance is automatic for a public repo and package.
- **Fallback:** the local publish from the first step. A pending staged version is rejected first,
  because it blocks its version number.

## Testing the package

- Every check has a fixture page that must fail with exactly its rule and a clean one that must
  pass. A meta-test reads the rule list and fails when a rule lacks either page.
- Unit tests for baseline matching, expiry and the 90-day limit, and for the report output.
- The recorder's fixtures cover each flag and each design point above: same-tick clear and write, a
  late write, a region inserted filled, a hidden region, a replaced node, a shadow root, an
  `ariaNotify()` call.
- Varde and the `web-react-ts` scaffold run `strict` before `1.0.0`. Two things are already known:
  Varde's landing search field fails `focus/caret-only` until it gets a ring, and the scaffold's axe
  scans move from `test:e2e` to `test:a11y`.

## Docs

- The package README, which is also the npm page: setup, the config, the helpers, the labels.
- A status table with every check as automated, manual or not tested.
- "What ward-a11y does not test": iframes; closed declarative shadow roots; controls that work only
  with a pointer; whether focus order is logical; error suggestion quality; real zoom and real
  Windows contrast themes; canvas and script-driven animation; Firefox and WebKit; and WCAG 4.1.1
  Parsing, which WCAG 2.2 dropped and Norwegian rules still require.
- A manual checklist for those, with NVDA.
- Named follow-ups: the real screen reader spike, the WPF spec, the rollout plan.
- Ward's README node row is updated when the package ships.

## Versions

Checked on npm 30.11.2026. The plan checks them again before it pins anything.

| Package | Version |
|---|---|
| `@playwright/test` | 1.65.1 |
| `axe-core` · `@axe-core/playwright` | 4.14.1 |
| `pixelmatch` | 8.0.0 |
| `pngjs` | 7.0.0 |

The spikes ran on Playwright 1.65.1 with Chromium 159 headless, Node 26, on Windows.

## Left out of v1, and why

- **"Expected tab stop never reached"** and **`tabbable`.** Predicting tab stops from the DOM
  disagreed with the real walk on radio groups, iframes, shadow roots, scrollable regions and date
  inputs (spike), so it needs an exception list before it can fail a build. The walk alone finds
  every keyboard rule above.
- **A second rule engine.** IBM's checker sends telemetry on install, QualWeb needs Puppeteer,
  HTML_CodeSniffer is unmaintained and Lighthouse is axe.
- **SARIF upload.** Code scanning wants line numbers axe cannot give.
- **Custom matchers.** The fixture covers it.
- **Language-of-parts detection.** Too unreliable on short Bokmål, Nynorsk and Danish strings.

## Not proven yet

The plan proves these with a failing test first, before anything is built on them.

- Everything measured in the spikes on Linux, where CI runs. The pixel thresholds were measured on
  Windows.
- The recorder's handling of shadow roots, and that the log survives the poll loop under load.
- Border-band masking in the forced-colors compare, and its threshold.
- How the whole-run checks fail the run on Playwright 1.65.1: global teardown first, a last project
  that depends on the others as the fallback.
- The package's type declarations checked from a consumer, and the HTML report with the attachments.
- Trusted publishing for a package in a subfolder. The docs give one rule (`repository.url` must
  match exactly) and no example. An open npm issue (npm/cli#9969) reports the tokenless route
  failing on repositories created after 15.07.2026; Ward was created 25.09.2026. The fallback is
  the local publish.
- The WCAG criterion on each rule is my reading. The stress test checks every one against its
  Understanding page before the plan locks the labels.
