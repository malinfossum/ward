# Ward: the accessibility package

**Status:** design, approved in brainstorm 01.12.2026, stress-tested 01.12.2026 · **Date:** 01.12.2026

This replaces the "Accessibility module" section of `2026-09-25-ci-standard-design.md`, along with
that spec's rollout step 4 and its Guidepup risk. That section described a package that never
shipped, and research and six spikes since then changed how most of it should work. The older spec
now points here. Its version table is a dated record and keeps its Guidepup row.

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
   guess. A report never presents a house rule as a WCAG failure. A rule carries the `WCAG` label
   only when a page that conforms to the criterion cannot trip it. Where my check is stricter, or
   cannot tell whether an exception in the criterion applies, it is a house rule and its help text
   names the criterion. I checked every label against its Understanding page on w3.org on
   01.12.2026. Five rules moved to house rule and seven got a narrower condition as a result.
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

- TypeScript source, built to ESM with type declarations at publish. ESM only. The build is `tsc`
  alone, with no bundler, so no dependency's code is ever copied into the package.
- `package.json` sets `"license": "MIT"` and `"files": ["dist"]`, and the folder holds its own copy
  of Ward's `LICENSE`. npm packs from the package folder, so without these the tarball has no
  license and takes every file in the folder that nothing ignores.
- `@playwright/test` is a peer dependency and the only one. Two copies of Playwright fail every test
  file ("two different versions"; spike), so the package must never bring its own. The range is
  `>=1.65.0 <2`, so a new Playwright never waits for a package release. The package records the
  Playwright minor its fixture suite last passed on and prints a warning annotation when a repo
  runs a newer one. Ward's Dependabot block for the package bumps its own Playwright within a
  week, so the fixture suite meets each new Chromium and goes red if a check breaks on it.
  It is also an exact dev dependency of the package itself: Ward's node contract installs the
  browser only when it finds `@playwright/test` among a folder's dependencies or dev dependencies.
- `@axe-core/playwright` and `axe-core` are dependencies pinned to an exact version, so every repo
  on one package version runs one axe version. An axe upgrade is a package release.
  `@axe-core/playwright` asks for `axe-core ~4.14.1` itself and a repo that still has its own axe
  can hoist a newer patch, so the package hands its pinned source to the scan as `axeSource` and
  fails the run when `testEngine.version` in the result is not the pin.
- `pixelmatch` and `pngjs` are direct dependencies for the focus compare, pinned to an exact version
  too, because they decide the pixel counts.
- Licenses, read from the npm registry for the versions below: `axe-core` and
  `@axe-core/playwright` are MPL-2.0, `pixelmatch` is ISC, `pngjs` is MIT and `@playwright/test`
  is Apache-2.0. MPL-2.0 is file-level copyleft. It allows an MIT package to depend on it as long as
  axe's files are not copied in, which the `tsc`-only build guarantees. The README names axe and its
  license.
- The package is checked by Ward's own gate: a fourth caller job in `ward.yml`, `ward-a11y`, runs
  `ci.yml` with `node: packages/a11y` and `a11y: strict`. Its scripts follow the node contract:
  `lint`, `typecheck`, `test` (unit tests on Node's test runner), `build`, `test:e2e` (the fixture
  suite in Playwright, which always fails hard) and `test:a11y` (the consumer fixture, see "Testing
  the package").
- Ward's root lint is `biome ci .` over everything, so the root `biome.json` excludes `packages/`
  and the package lints itself through its own `lint` script. Ward's `.gitignore` gets
  `dist/`, `a11y-results/` and `a11y-report/`.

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

Two dev dependencies, `@malinfossum/ward-a11y` and `@playwright/test` (the peer, which the repo
must list itself for the gate to install the browser), four files, one script and three ignore
lines. The four files:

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

- `languages` maps a language code to its routes. The code is the primary language of
  `<html lang>`: a route listed under `nb` accepts `nb` and `nb-NO`. A repo that keeps the language
  in `localStorage` instead of the URL adds `storage`:
  `en: { routes: ["/"], storage: { lang: "en" } }`.
- `themes` lists the themes. The package writes each to `localStorage` before load and stops the
  test with a clear error if `<html data-theme>` does not follow.
- `build` is the folder of the production build. Every `.html` page in it must be listed as a route
  in some language, or the run fails: a new page cannot ship unchecked. `about/index.html` and
  `about.html` both map to `/about`, a trailing slash is ignored, and `404.html` is a page like any
  other and is listed. A page whose last segment is 404 (`404.html`, `en/404.html`) is exempt from the `notFound` check, because it renders the
  not-found view by design, and it may answer 404 as well as 200; it still gets every other check.
  Routes that exist only in the client router have no file, so listing those
  is on me.
- A route must answer 200 and stay on its own URL. A preview server that falls back to
  `index.html` answers 200 for a mistyped route too, so `notFound` (optional) names a selector that
  only the not-found view renders, and a listed route that renders it fails as `suite/not-found`.
- `ready` (optional, per route or for all) names a selector that marks the page as loaded. Without
  it the package waits until `main` has content and the number of tab stops is the same in two
  reads 500 ms apart, for at most 15 s. One Varde route showed 23 tab stops when it hydrated and 118
  once its data arrived (spike), and two reads during that fetch would both have said 23. So the
  tab stops are counted once more when the route test ends, and a different number fails as
  `suite/not-ready` with the instruction to add `ready` for that route.
- The package fills in the rest: Chromium only, as the headless shell that Ward's gate installs
  (so the config never sets `channel`), `npm run preview` on the production build with
  `reuseExistingServer: false`, reduced motion set explicitly (my own PC reports it by default,
  which would hide the difference), `--disable-lcd-text`, and its own output folders `a11y-results/`
  and `a11y-report/`. When `CI` is set it also sets `forbidOnly` and no retries, so a `test.only`
  fails the run and a flaky check cannot pass on a second try.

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

The script is `"test:a11y": "playwright test -c playwright.a11y.config.ts"`.

The ignore lines: `a11y-results/` and `a11y-report/` go in `.gitignore`, and the repo's functional
Playwright config ignores `e2e/a11y/`, or `test:e2e` runs the scenarios a second time. The `a11y`
fixture throws with that instruction when it runs under a config `defineA11yConfig()` did not make.

A repo that already has its own `axe-core` or `@axe-core/playwright` removes them when it moves its
scans to `test:a11y`.

## Page-level checks

Each theme and language pair is a Playwright project, and each route is one test in it. A route test
runs every check, collects the findings, compares them with the baseline and fails once at the end
with the full list. It never stops at the first finding.

**Preconditions.** A route that renders no `main` with content fails as `structure/main` and its
other checks are skipped, because a blank page would pass them all.

**Failures of the run itself.** `suite/not-found`, `suite/not-ready` and `suite/walk-limit` mean the
run could not check the page properly. They are errors, not findings, and cannot be listed in the
baseline.

**Order inside a route test:** motion, structure, axe, keyboard, layout, forms. Motion goes first
because a screenshot with animations disabled changes what `getAnimations()` returns (spike).

**Limits.** The config sets a test timeout of 120 s per route, and a walk stops after 500 key
presses and fails as `suite/walk-limit`. Both hold on `ubuntu-latest` (4 vCPUs), measured on 12
Varde routes: the longest walk had 118 stops, the slowest keyboard group took 31.4 s with every walk,
compare and theme, so a route test stays near 41 s. On Ward's own fixture, a route test whose walk
reaches the cap (501 links with a focus style, one theme) took 59.7 s. The keyboard group also stops
with `suite/walk-limit` when less than 15 s of the test's timeout is left, naming the stops, the last
of them and the seconds, so a page too long for one route test fails with a cause and not a timeout. A page of 450
links with no focus style, every stop a finding, met that guard after 325 stops at 105.0 s, and its
route test took 108.0 s with the trace on. So a route with more than about 300 stops and no focus
style gets `suite/walk-limit` before it gets its `focus/not-visible` findings. The fix is the same
focus style. Plan 2's checks took 20.8 minutes for Varde's 301 routes in two themes on 2 workers, and
the keyboard group projects to about 22 more, so a site that size shards its run across CI jobs
(Plan 5). Ward's node job runs only its fixtures: it took 18 minutes on `ubuntu-latest` with the
450-link page and the scenario variants in it, inside its 30 minutes.

**No full cross product.** The first theme in the list is the primary one.

| Check group | Primary theme | Other themes |
|---|---|---|
| axe | every route | every route |
| keyboard walk and focus compare at 1280 px | every route | every route |
| focus compare in forced colors | every route | no |
| keyboard walk at 320 px, no compare | every route | no |
| layout at 320 px and 1280 px | every route | no |
| structure, motion, forms | every route | no |
| scenarios | every scenario, in every language | no |

### axe

- Rules tagged `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa` or `wcag22aa` fail, labeled `WCAG` with the
  rule's criterion. All five tags are named because `wcag22aa` alone runs one rule.
- Rules tagged `best-practice` are warnings. Three are switched off there because my own structure
  checks cover them: `heading-order`, `landmark-one-main`, `page-has-heading-one`.
- Three WCAG rules are switched off for the same reason: `document-title` (covered by
  `structure/title-empty`), `html-has-lang` and `html-lang-valid` (covered by `structure/lang`).
- `incomplete` results are listed as "needs a manual look". They never fail and are never dropped.
- axe's `target-size` stays at its 24 px default. It passes on size or spacing, so raising it to 44
  would not test my 44 px rule.

### Keyboard

A real Tab walk from the top of the page to the end. The initial focus is recorded as stop 0 only
when it is inside an open modal, which starts focused. Any other element that holds focus at load (a
heading a script focused, an `autofocus` field) is no stop: the walk starts from the top, so the
stops before it are met. To start from the top, the walk focuses a throwaway element at the start of
`body` and removes it. Elements with a positive `tabindex` come first, as in the browser: when the
page has one, the throwaway has `tabindex="1"` and stays until Tab has left it. One macrotask
settles after each press, so a handler that moves focus in a `setTimeout(0)` is seen. A handler
that waits longer is not, and that is in the "does not test" list.

How the walk ends (spike): `<body>` focused with `document.hasFocus()` false means the walk left the
page and is complete. `<body>` with `hasFocus()` true means focus was dropped. The same element twice
with the Tab press `defaultPrevented` means stuck. A stop revisited before the end means a cycle.

**Stuck or cycling is not yet a trap.** WCAG 2.1.2 allows a component that holds focus as long as a
standard key gets the user out, and its own example is a modal that cycles Tab and closes on
Escape. So the walk then tries Shift+Tab, Escape, Escape then Tab (an editor that takes Tab lets go
of it right after Escape), and the arrow keys. If one of them moves focus out of the cycle, the walk
goes on from there and nothing is reported. Only when all of them fail is it `keyboard/trap`.

**A component only Shift+Tab leaves** is not a trap either, as WCAG 2.1.2 reads. Going on from
where Shift+Tab lands would walk the page backward, so the walk focuses the first focusable element
after the component in DOM order that takes focus and goes on from there, and the stops after it are
still checked. An `inert` element is passed over, and so is one that leaves focus where it was or
sends it back to a stop the walk has met, such as the sentinel after a widget. One that lets go of
focus as it arrives is `keyboard/focus-dropped`, as it is under Tab, and the jump goes on to the
next. The jump is written to the test's log.

**A modal that opens with the page.** Its focused element is stop 0. Any key that gets the walk out
of a set holding stop 0 starts the walk over from the top of the page, and so does Escape that
drops focus to `<body>` (with `hasFocus()` true) from a set inside an open modal. That is a
restart, not `keyboard/focus-dropped`. Escape that drops focus from any other set is
`keyboard/focus-dropped` on the set's first stop. Tab can also leave the page from inside the
modal. With a native modal (`showModal()`) still open, the page behind it is inert, so the walk
presses Escape, and starts over if that closed it. With no native modal open, a walk that began at
stop 0 and has not started over yet does so once, with no key pressed: an `aria-modal` that traps
nothing, last in the source, would otherwise end the walk with the page never met.

**Every walk starts on a new load.** The route is loaded again before each walk, always, so no walk
sees what the groups or the walk before it did: the forced-colors walk compares the buttons of a
dialog the first walk closed. Before a page is left, its URL and its tab stops must be what they
were when it loaded, unless a group changed it, so a new load does not hide a redirect or late
content. In the primary theme the last load is left open until it is 5 s old before its tab stops
are counted for the last time, since no load lives longer than a walk or a few groups. Known limit:
content that lands later than that passes unseen on a page the walks are done with sooner, and such
a route needs a `ready` selector. The storage goes back to what the first load started with: cookies, `localStorage` and
IndexedDB, and `sessionStorage` through an empty document of the same origin before the route
opens. No script does that on the route itself, where it would run again when a page sends its
first visit back to itself.

Escape or an arrow key may change the page on purpose (a dialog closes, a widget moves), so when the
walk pressed anything but Tab or started over, the route is also loaded again before the next group,
and layout measures the dialog's buttons. Tab alone can change the page too: a button hides itself on
focus, or a list loads more links as Tab comes near. So the tab stops are counted before and after
every walk, and a count that differs counts as a change. Content that was still loading looks the
same, so the first time it happens the page has to come back with the count the group started with,
and still have it with no key pressed once it is 3 s older than it was when the walk saw the change.
If it does not, the route fails as `suite/not-ready`. When the test's timeout leaves no time for that
wait, the route stops with `suite/walk-limit`, which says so. Known limit: content that lands later
than a change Tab made passes unseen. The keyboard group counts the tab stops around its own resize
to 320 px, on a page no walk changed in between, so a menu that stays in its narrow form is still
named.

**Which walk checks what.** In every theme the walk runs at 1280 px with the focus compare and the
obscured read at each stop. In the primary theme three more passes follow: the skip-link probe,
once; a second walk at 1280 px in forced colors with the forced-colors compare; and a walk at 320
px with the obscured read and no compare. The 320 px walk checks every walk rule but the pixel
compare: `keyboard/trap`, `keyboard/focus-dropped`, `keyboard/positive-tabindex`,
`keyboard/invisible-stop`, `keyboard/hidden-attribute`, `focus/obscured`, `focus/partly-obscured`
and `keyboard/order`. A finding with the same rule and target at both widths is one finding whose
message names both widths.

**Iframes.** While focus is inside an iframe, the page's active element stays the `<iframe>` on
every press. The walk counts that as one stop and keeps pressing until focus leaves the frame. What
is inside is not checked (see "does not test"), and a frame that never lets go ends in
`suite/walk-limit`.

| Rule | Label | Fails when |
|---|---|---|
| `keyboard/trap` | WCAG 2.1.2 | the walk is stuck or cycles, and Shift+Tab, Escape, Escape then Tab and the arrow keys all fail to move focus out |
| `keyboard/focus-dropped` | house rule | focus lands on `<body>` in the middle of the walk |
| `keyboard/positive-tabindex` | house rule | a stop has `tabindex` above 0 |
| `keyboard/invisible-stop` | house rule | the focused element renders no box |
| `keyboard/hidden-attribute` | house rule | the focused element or an ancestor has `hidden`, overridden by an author `display` rule |
| `keyboard/skip-link` | house rule | the first stop links to an in-page target that is missing, or the Tab after Enter lands on a stop before the target |
| `focus/not-visible` | WCAG 2.4.7 | no pixel of the viewport differs between the blurred and the focused capture, with the page's own handlers run (not a text field) |
| `focus/faint` | house rule | something changes, but under the pixel threshold or only farther than 32 px from the element, or a stop covered in part, under the threshold |
| `focus/caret-only` | house rule | a text field (an input that takes text, a `textarea` or a `contenteditable` element) shows no change besides the caret |
| `focus/forced-colors` | house rule | no visible change in forced colors, the element's own border left out when it draws no outline |
| `focus/obscured` | WCAG 2.4.11 | fixed or sticky content with a background color with alpha 1 covers every sample point of the focused element |
| `focus/partly-obscured` | house rule | it covers some sample points, or covers all of them with a see-through layer (my bar is 2.4.12) |
| `keyboard/order` | warning | a stop sits clearly above or before the previous one on screen, as defined under "Order" below |

Why three of these are house rules and not WCAG:

- **`keyboard/invisible-stop`.** WCAG 2.4.7 is met when anything on screen shows the focus, such as
  a border on the parent. A stop with no box of its own can pass it. I still want every stop to
  have a box.
- **`keyboard/skip-link`.** WCAG 2.4.1 asks for one way past repeated blocks, and landmarks or
  headings count. Every page that gets this far has a `main`, so a broken skip link fails my rule
  and not the criterion. The condition is "before the target" because a `main` with nothing
  focusable in it sends the next Tab to the first stop after it, which is correct.
- **`focus/faint`.** WCAG 2.4.7 sets no size, distance or contrast for the indicator. A faint ring
  is a 1.4.11 question, which a pixel count cannot settle.

**The skip-link probe** runs once, after the walk at 1280 px in the primary theme, and only when the
first stop is a link whose `href` is `#id` and an element with that id exists. A link to an id no
element has fails without a key press, except `#top` in any case, which HTML reads as the top of the
page. The probe presses Enter,
then Tab, then puts the hash back with `history.replaceState` and the scroll position back, so a
hash router never sees a navigation. A skip link that a `<base href>` points at another path fails
`keyboard/skip-link` before Enter is pressed. One whose handler loads another document on Enter
fails the route on its URL. `replaceState` does not reset `:target`, so when the tab stops differ after the probe
(a `#nav` link that opens a `:target` menu), the route test loads the route again before the next
check.

**Order.** A stop warns when its box lies wholly above the previous stop's box and does not start
to its right, or overlaps it vertically and lies wholly to its left. Both are mirrored when the
document's direction is `rtl`. A footer's next column, up and to the right, does not warn. Stop 0,
a stop with no box, a stop that is fixed or sticky or follows one that is, a stop that has a
`tabindex` above 0 or follows one that does (`keyboard/positive-tabindex` reports that cause), and
the stop after a jump, a restart or an escape key are skipped.

**The focus compare** (spike: 732 tab stops on Varde, three runs, the same 4 flags each time, all one
real defect):

- A stop is read up to two times. The first read: press Tab, capture, `el.blur()`, capture,
  `el.focus({ preventScroll: true })`. Scroll position was unchanged on all 732 stops. A count of 30
  changed pixels or more passes the stop, and the page's own handlers never ran.
- Captures are `page.screenshot({ clip })` around the element with a margin. `locator.screenshot()`
  saw 0 pixels of a 2 px outline.
- Settings that removed false results: animations disabled, caret hidden, the mouse never moved, the
  selection collapsed (Tab selects a filled input's text), `--disable-lcd-text`. A filled `email`
  or `number` field has a selection nothing can collapse, so its content box, inside the border and
  the padding, is left out of the count.
- The blur and the focus act on the element that holds focus, followed into open shadow roots: on a
  component without `delegatesFocus`, `host.focus()` gives focus to nothing. During the first read,
  a capture listener on `window` keeps `blur`, `focusout`, `focus` and `focusin` from the page, so
  nothing a handler draws counts there.
- The second read runs only when the first count is under 30, and lets the page's handlers run,
  since a ring that a script adds on focus and removes on blur (the way React delegates `onFocus`
  and `onBlur`) stays on through the first one. Its order is: blur, one macrotask, capture blurred,
  `el.focus({ preventScroll: true })`, one macrotask, capture focused. Its count decides. Blurred
  comes first on purpose: an error line that a page draws on blur is then in both captures and is
  not taken for a focus style. A selection that a handler made on focus is collapsed before the
  focused capture. After the blur nothing should hold focus. When something does before
  `el.focus()` (a dialog that gives focus back, a handler that sends it to a neighbor), or when
  focus does not come back to the same element (the page removed it or moved focus), the pair is no
  evidence: the stop gets no finding, one line in the test's log names the route and the element,
  and the route is loaded again before the next walk or check. The known cost: a control with no
  focus style inside a dialog that gives focus back gets the log line and no finding.
- A stop is flagged when the deciding count is under 30 changed pixels. Caret noise measured 16 to 19 and the faintest real
  indicator 120 on Windows. On `ubuntu-latest` the faintest real indicator changed 98 pixels (a
  link underline), and a text field with the caret hidden changed 0. Forced colors overrides
  `caret-color`, so there a text field changes 15 to 19 pixels, all caret. The margin is 8 px in the
  first read and 32 px in the second, for rings with a large offset and for a ring on the label of a
  hidden checkbox, of which 8 px may show a sliver.
- Before a stop's box is read, the running transitions and animations of the element and of all it
  sits in are ended. A skip link that slides in is still off screen when Tab's read runs, and the
  capture ends its transition, so the link would lie outside the clip.
- Stop 0 is not compared when Tab cannot reach it: a dialog that focuses its own container, with
  `tabindex="-1"`, or a `<dialog>` that took focus itself. Nobody operates the container, so WCAG
  2.4.7 asks no focus style of it. An editor or a component with a shadow root counts as reachable
  with no `tabindex`, though Chromium gives both a `tabIndex` of -1.
- Nothing is compared against a stored image. Both captures come from the same run on the same
  machine, so font rendering on the CI runner cannot break it.
- A ring under roughly 1.3:1 contrast reads as no change at the compare threshold and fails as
  `focus/faint`. Underline-only passes.
- A flagged stop gets one more pair of captures, of the whole viewport, in the second read's order
  and compared exactly with no threshold. No differing pixel anywhere is `focus/not-visible`, the WCAG 2.4.7 failure. Any
  difference makes it `focus/faint`. The build fails either way. The second compare only decides
  which label is true. It can: on `ubuntu-latest`, 2,400 capture pairs of pages where nothing
  changed (600 of them whole-viewport on Varde) were identical pixel for pixel. A faint ring that
  pixelmatch's threshold reads as 0 still differs in the exact pair, so it is `focus/faint`.
- With the caret hidden, a text field (an input that takes text, a `textarea` or a
  `contenteditable` element) under the threshold is `focus/caret-only`, never `focus/not-visible`.

**Forced colors.** The compare runs once more with `forcedColors: "active"`. A ring made only of
`box-shadow` vanishes there (1432 changed pixels became 0 in the spike). Three rules keep the pass
honest: captures use `page.screenshot({ clip })` only; `emulateMedia` is applied again before every
capture; a sentinel element's computed system color is checked before a capture is trusted. A tall
screenshot silently drops forced colors for every later capture while `matchMedia` still reports it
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
outline. The forced-colors compare is a second walk at 1280 px in the primary theme; the obscured
read does not run in it.

**Focus obscured.** Nine sample points per focused element (center, corners, edge midpoints) read
with `elementFromPoint`. Testing the center alone fails elements that are partly covered, which AA
allows. `elementFromPoint` returns a transparent layer the same as a solid one, and WCAG 2.4.11 is
about content that hides the element, so the WCAG label needs a background color with alpha 1 on
the covering element or one of its ancestors up to the fixed or sticky box, on an element whose own
box holds the point. A pseudo-element hit-tests as its owner, so a fade drawn below a sticky header
would otherwise count the header's color. Open shadow roots are followed, both to what is on top at
a point and up from it, so a banner that a web component draws inside its own root counts. A closed
root is not seen. A background image
alone does not earn it: a fade such as `linear-gradient(transparent, #fff)` lets most of the
element show, so all nine points under an image are `focus/partly-obscured`. On `ubuntu-latest` a
button under a solid fixed bar read 9 of 9 samples covered with an opaque cover, and under a
see-through bar 9 of 9 with no opaque cover. The walk runs on the page as it loads, so everything it
meets is content the user did not open: a cookie banner over a focused element fails. The read runs
on the walks at 1280 px and at 320 px, on the element that holds focus inside an open shadow root.
A stop covered at all nine points, by an opaque cover (`focus/obscured`) or a see-through one
(`focus/partly-obscured`), is not pixel compared, since the captures would see only the cover, and
its own indicator gets no verdict until the cover moves. A stop covered in part is
compared with the covering boxes left out of the count; when it is flagged it is `focus/faint`,
never `focus/not-visible`, since its indicator may lie under the cover.

### Layout

| Rule | Label | Fails when |
|---|---|---|
| `layout/reflow` | WCAG 1.4.10 | at 320 px, content outside the excepted kinds makes the page scroll sideways, passes the viewport's right edge, or is clipped; a clip counts only when it is new at 320 px compared with 1280 px |
| `layout/reflow-excepted` | warning | the same, caused only by excepted content |
| `layout/text-spacing` | WCAG 1.4.12 | content that was not clipped before is clipped with the WCAG text-spacing override applied |
| `layout/target-44` | house rule | a standalone target is under 44 × 44 px at 320 px or at 1280 px, measured on the element the pointer hits; links in running text are exempt |
| `layout/zoom-200` | warning | content is clipped at a 640 × 360 viewport with `deviceScaleFactor: 2` (there is no real zoom API) |
| `layout/text-overlap` | warning | two text boxes overlap |

`scrollWidth <= clientWidth` alone misses content cut off by `overflow-x: hidden`, so reflow and
text spacing share a clipping detector. It has an allowlist for content that is clipped on purpose:
visually hidden text, `text-overflow: ellipsis`, line clamp.

**Excepted kinds.** WCAG 1.4.10 excepts content that needs two dimensions. The package treats
these as excepted: a data `table` (not the text around it), `img`, `svg`, `video`, `canvas`, `pre`,
an element with `role="toolbar"`, and the panels of a horizontal scroller when each panel fits
320 px. A clipping (`overflow: hidden`) carousel counts as such a scroller when one panel shows
whole, no content straddles the edge, and a carousel signal is present: full-width panels, scroll
snapping, or an `aria-roledescription` naming a carousel or slide. A finding inside one is the warning, because the package cannot judge whether that table
or image really needs its width.

**Text spacing compares before and after.** The criterion is about content lost by setting the
spacing. The detector runs once without the override and once with it, and only what is newly
clipped fails. That includes text that starts to end in an ellipsis under the override, which the
allowlist would otherwise let through.

**Targets at two widths.** My CSS is mobile-first, so a control can be 44 px at 1280 px and 32 px at
320 px, where a finger uses it. `audit()` in a scenario measures at the viewport the scenario is
in.

### Structure and language

| Rule | Label | Fails when |
|---|---|---|
| `structure/main` | house rule | the page has no `main` with content |
| `structure/lang` | WCAG 3.1.1 | `<html lang>` is missing, or its primary language is not the one the route is listed under |
| `structure/title-empty` | WCAG 2.4.2 | the title is missing, empty or only whitespace |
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
| `forms/autocomplete` | house rule | an `email`, `tel` or `password` input has no `autocomplete` attribute, or one that is empty or `on` |
| `forms/paste-blocked` | house rule | a password field cancels a paste |

Both sit close to a criterion without matching it, so the help text names it. WCAG 1.3.5 covers
only fields about the user, and the package cannot know whose email a field asks for. A field for
someone else's data sets `autocomplete="off"`, which passes: that is how I tell the check the field
is not about the user. WCAG 3.3.8 fails a paste block only on a sign-in step with no other method,
and my standard is passkeys first, so a second method normally exists. I want paste to work on
every password field anyway.

## Scenarios

States a page load cannot reach get short hand-written tests. They import `test` from the package and
use one fixture, `a11y`. Each helper takes the action as a function, so the
package knows exactly when to start watching.

```ts
import { test } from "@malinfossum/ward-a11y";

const save = { nb: "Lagre filter", en: "Save filter" };

test("saving a filter announces the result", async ({ page, a11y }) => {
  await page.goto(a11y.route({ nb: "/sok", en: "/en/search" }));
  await a11y.expectAnnouncement({ nb: "Filter lagret", en: "Filter saved" }, async () => {
    await page.getByRole("button", { name: save[a11y.lang] }).click();
  });
});
```

**Scenarios run in every language.** Each theme and language pair is a project, and Playwright runs
a spec file in every project. Scenarios run in the primary theme only, once per language, because
my rule is that every message exists in every language the app ships. `a11y.lang` is the project's
language. `a11y.route()` and `expectAnnouncement` take one value per language, and a configured
language with no value fails the scenario with an error that names the language. A repo with one
language may pass a plain string. For a repo that keeps the language in storage, the fixture sets
it before the scenario's first load, as the route tests do.

| Helper | Checks |
|---|---|
| `audit(scope?)` | the axe pass and the 44 px target check on the page as it is now, without a reload; `scope` is a selector or a locator for one element |
| `auditDialog(open, options?)` | focus moves into the modal dialog; the axe pass scoped to the dialog element; Tab and Shift+Tab stay inside for a full cycle each; Escape closes it; focus returns to the element that opened it |
| `expectAnnouncement(text, action, options?)` | the action announces `text`, see the rules below |
| `expectNoAnnouncement(action)` | nothing is announced; a change that is not a status message (content the user expanded, a toggled state) needs no announcement |
| `expectRouteChange(action, options?)` | the URL changes and focus lands on the new page's `h1`, never on a container |
| `expectFormErrors(submit, options?)` | each invalid field is marked and tied to a text, and focus lands on an error summary that links to each field |

`options.timeout` is how long a helper waits for the result, 5 s by default.

**A finding fails the scenario at its end.** A helper never throws on a finding. The scenario goes
on, and after its last line the package holds every finding against the baseline and fails once with
the full list, so a `try` around a helper hides nothing. An element that fails one rule twice in one
scenario is one finding with both messages. A helper that was not awaited, or whose own error the
scenario caught, fails the scenario too.

Every helper fails with `focus/on-body` (house rule) when focus ends on `<body>` and an element had
it before: at the start of the step or during it, and for `audit()` at any time since the page
loaded. Focus that was on `<body>` all along, as on a page that just loaded, is not lost. When a
route change, a closed dialog or a refused form leaves focus on `<body>`, that is the one finding.
Those three read focus again 500 ms after it was right, since a page that loads its data anew may
draw the element again and lose it.

**Route changes.** Focus has to move: an `h1` that had focus before the change and kept it, as when
a router reuses the node, fails `route/focus`. When the action loads a new document, the browser announces the page and starts
at its top, so only the URL is checked and the log says that focus was not judged. A URL that never
changes is an error in the scenario and not a finding, and so is a dialog that never opens or a
form with no field in error.

**Dialogs.** The helper is for modal dialogs: `<dialog open>`, `role="dialog"` or
`role="alertdialog"`, the one that was not open before. The opener is the last element outside the
dialog that had focus, so the scenario opens it with a click or a key. Focus that goes on to the
browser's own controls and comes back into the dialog has not escaped, which is how a native modal
behaves. Focus gets 100 ms to be fetched back by a focus library. Escape is pressed where focus was
when the dialog opened, since on another control it may close a tooltip first.

**Fields with an error** are those with `aria-invalid`, those the browser calls `:invalid` in the
form that was submitted, and those the summary links to. The form is the one of the last press or
`submit` event. When that press was outside every form, or its form is gone from view as with a dialog
that closed, an `invalid` event after it may still name one. One that comes as the press takes focus
from a field does not, unless the page delays that check until after the click: then it looks like
an answer to the press. For a field that is drawn anew by the submit, or that comes with a new page, only marks and links tell: it
may have lost its value, as a password does, and that is no error. A group of radio buttons is one
field. A native field that a library keeps hidden behind its own control is judged as that control.
A link to a box around several fields links them all and does not say which one is wrong. A link
to the main part of the page is a skip link and points at no field. So is one to a box that holds a
whole form, when the box has more than one field or when the link leads from outside the box to where
the focus is. A link to a box with a whole form and one field counts only when that field has an
error by its own mark or by the browser's word, since it may as well be a way to the search. So the
helper does not see that such a field lacks its mark. Two skip links still pass for a summary: one to
a box around fields in no form, and one to a form whose one field is wrong while the focus is outside
it, both only when the block with the focus holds the link.

**Tied to a text.** A field is tied when `aria-describedby` or `aria-errormessage` points at a text a
person can see. Whether that text is a hint or the error is not told apart, since the two look the
same in the page. So a field that is tied to its hint alone passes.

An error text may also stand in the label, `aria-labelledby` included. The helper notes the whole
label of every field once, when it starts, numbers aside (a counter goes from "0 of 20" to "2 of
20"). After the submit a label counts as the error text when no field had that whole label then. In
doubt the helper says nothing, since a false alarm stops a repo that is right. So it does not see a
missing error text when a label changed in another way, or when the field was new or hidden at the
start. One case goes the other way: a label that held the error text from the start looks like any
plain label, so a second submit with the same error in it is reported.

The dialog scan is scoped to the dialog because axe's page-level rules fire on the inert background.
The dialog rules (`dialog/focus-in`, `dialog/focus-escapes`, `dialog/escape`, `dialog/focus-return`)
and `route/focus` are house rules, after the ARIA Authoring Practices patterns. `dialog/focus-return`
is stricter than the pattern, which lets focus go elsewhere when the opener is gone or the workflow
continues somewhere else. Such a dialog gets a baseline entry or a scenario of its own.

Every rule in `expectFormErrors` is a house rule: an error with no text tied to its field
(`forms/error-unlinked`), a missing `aria-invalid` (`forms/error-unmarked`) and an error summary that
is missing, has no focus or lacks a link to a field (`forms/error-summary`). WCAG 3.3.1 asks
only that the error is identified and described in text. The tie between field and error is my
rule, and its help text names 3.3.1, 1.3.1 and 4.1.2.

### What `expectAnnouncement` decides

| Rule | Label | Fails when |
|---|---|---|
| `announce/missing` | WCAG 4.1.3 | the action brings the text to the open page, focus does not move to it, and it is never announced |
| `announce/silent` | house rule | the text is not announced, and WCAG does not settle it: it shows nowhere, it was there before the action, it came with a new page or a new view of a client router, it is in the element that has focus or a part of what that says, or something else was announced |
| `announce/repeated` | house rule | it is announced more than once (a clear followed by a write counts as one) |
| `announce/region-late` | house rule | the region did not exist before the action started |
| `announce/region-prefilled` | house rule | the region was there before the action, and was not empty before its first change |
| `announce/region-hidden` | house rule | the region was hidden when it changed, or was replaced by a new node |
| `announce/rich-content` | house rule | the region holds a focusable or interactive element |
| `announce/too-long` | house rule | the text is over 150 characters |
| `announce/assertive` | house rule | it is assertive and the scenario did not pass `{ assertive: true }` |
| `announce/alert-injected` | warning | a `role="alert"` was inserted already filled (most screen readers do read that) |
| `announce/aria-extras` | warning | the region uses `aria-atomic`, `aria-busy` or `aria-relevant` |
| `announce/alert-plus-live` | warning | `role="alert"` together with `aria-live` (read twice by VoiceOver on iOS) |
| `announce/partial` | warning | the text is the full text of a region that is not atomic, and only a part of it was added |

`expectNoAnnouncement` fails with `announce/unexpected` (house rule).

WCAG 4.1.3 does not ask a page to create status messages. It asks that a status message the page
shows is also exposed to assistive technology, and it leaves out a message that takes the focus. So
`announce/missing` carries the WCAG label only when the text is visible and unannounced. An action
with no visible and no announced result breaks my own rule that every action has an audible
result, and that is `announce/silent`. A message counts as moved to when focus moved
to an element that says it, or that it names or describes, or into a dialog that says it. It has to
be the whole text of the element or of one line in it: focus on "Not saved" does not say "saved". A button
that was clicked and changed its own words does not count, and neither does a container of more than
300 characters.

The one-region caps and the 150 characters are my rules, with no WCAG source. `role="alertdialog"` is
not a live region here, so its buttons do not trip `announce/rich-content`.

## The recorder

An init script, added to the browser context before any page script runs, so it sees the first
inline script.

**What counts as a live region:** `role="status"`, `role="alert"`, `role="log"`, `<output>`, and
`aria-live="polite"` or `"assertive"`. An explicit `aria-live` decides the politeness over the role.

**What it records.** One entry per region per mutation batch: time, politeness, the region's full
text, the text that was added, and these flags: the region existed when the window started, it was
empty before its first message, it was hidden before or after the change, it took the place of a
region that was removed, it was inserted already filled. A clear
and a write in the same tick are one batch and one entry. A batch that leaves the region empty is a
clear and is not an announcement.

**What the design settles:**

- **`aria-relevant`.** Only the default behavior is modeled: additions and text changes announce,
  removals do not. A region that sets `aria-relevant` gets the warning and is judged by the default.
- **The text.** `expectAnnouncement` matches the region's full text after the change, whole and with
  its white space collapsed. It is the text a screen reader gets: hidden parts left out, images by
  their `alt`, a space between blocks. A change in a hidden part is no announcement. In a region that is not atomic the added part matches too,
  since that is what is read there: the second toast in a stack is only that toast. When the
  scenario expects the full text and only a part was added, the finding is the `announce/partial`
  warning. Clear, then write once, makes the two equal.
- **Attribute changes.** A class or style change is an announcement only when it shows text in the
  region that was hidden, wherever the change was made. The observer also watches `role` and `aria-live`, to know the
  politeness at the moment of the change.
- **Regions in regions.** A change belongs to the nearest region around it. A filled region put
  into a region that was there (a toast with its own `role="alert"` in a live container) is one
  change in the outer one. A container that comes in or shows together with a filled region inside it
  says only its own words. `aria-live="off"` inside a region silences what it holds.
- **Hidden.** A region counts as hidden when it or an ancestor has `display: none`,
  `visibility: hidden`, `hidden`, `inert` or `aria-hidden="true"`, and when a modal `<dialog>` is
  open and the region is outside it, since the rest of the page is then inert. A region that shows
  again with text it had before a modal opened announces nothing. Visually hidden text that stays
  in the accessibility tree is not hidden.
- **Shadow DOM.** The init script wraps `attachShadow`, so every shadow root made by script gets an
  observer, open or closed. Open declarative roots are found by a walk at `DOMContentLoaded` and in HTML that
  is added later. Closed declarative roots are not seen. Every root also gets a focus listener, since
  the window hears no focus that moves between two elements of one root. Focus is followed into closed
  roots too, so a dialog or a form in one is checked. axe does not read what a closed root holds.
- **Iframes.** The main frame only in v1. Iframes go in the "not tested" list.
- **`ariaNotify()`.** The init script wraps it on `Element` and `Document` and records the text and
  priority. `expectAnnouncement` passes on either channel.

**Reading it.** The test side polls the page every 50 ms and keeps the log in the test process.
Reading once right after a click missed a 150 ms async handler 10 times out of 10; polling caught it
10 of 10 (spike). `expectAnnouncement` waits up to 5 s for the first match, the same as
Playwright's own `expect`, and `options.timeout` changes it. The window stays open
for 500 ms after the first match or the end of the action, whichever is later, to catch a repeat.
`expectNoAnnouncement` watches until the action's function has returned and then for 500 ms more. A save that answers later than that has to be awaited
inside the action (for example with `page.waitForResponse`), and the docs say so, because a watch
that ends before the result arrives passes for the wrong reason. A full page load starts a fresh
log at `DOMContentLoaded`, and `ariaNotify()` calls are recorded from the first inline script on. What
the new page holds at load is judged by `structure/live-regions`. The recorder is in the page before
a `beforeEach` hook loads it. It is not in route tests. A region existed before the action when it
was there at the first click or key, since a page may still be rendering when the helper starts. In a
new document it did when the page had loaded.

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
in every theme and, for a scenario, in every language. A scenario's title does not start with `/`,
and no two scenarios share one, also not across files and `describe` blocks: either fails the run.

The run fails on:

- a `WCAG` or `house rule` finding with no entry;
- an entry that matches no finding (the defect is fixed, so the entry goes);
- an entry that matches more than one finding in the same project;
- an entry past its `expires` date;
- an entry with an empty `reason`, an `issue` that is not an issue URL, or no `expires`;
- an `expires` more than 90 days ahead;
- a file that is not valid JSON, or two entries with the same `where`, `rule` and `target`.

One entry covers one element. The package writes a `target` that matches exactly one element on
its page, so a new defect cannot hide under an entry written for another element.

An entry is valid through its `expires` date in UTC, which is the clock CI runs on. From 14 days
before that date the run prints a warning annotation for the entry. Without it the first sign is
every pull request in the repo going red on the same morning, a Dependabot bump or an unrelated
fix included. The `baseline` functions take today's date as an argument, so the tests can set it.

Rule ids are part of the contract: every entry in every repo names one. A renamed rule id is a
major version.

Warnings cannot be listed. Nothing writes the file for me and CI never writes it. A failed run prints
each new finding as an entry ready to paste, with `reason`, `issue` and `expires` empty, so a finding
cannot be waved through without the three answers.

`target` is matched as an exact string. When an element moves, its old entry goes stale and the
finding shows up as new. That is the cost of not guessing which element is "the same".

Checks that need the whole run (stale entries, duplicate titles, coverage) run once after the last
test, and only when the run was complete: every project, no filter on the command line.

**Coverage.** The whole-run check compares the route tests that ran with every route in every
project from the config, and fails on one that is missing or skipped. The page-level checks all
hang on the three lines of `e2e/a11y/suite.spec.ts`. Without this check, an emptied or deleted
suite file leaves a green run that tested no route.

**In CI an incomplete run fails.** When `CI` is set, a filtered run (`--grep`, `--project`, a
single file) is an error. On my own machine a filtered run is how I work on one route, and there
the whole-run checks are skipped with a line that says so. The config lists no scenarios, so a
filter that drops only scenarios is read off the command line: `--grep`, `--grep-invert`,
`--project`, `--shard`, `--last-failed`, `--only-changed`, a test list or a file. An entry for a
scenario that skipped itself is stale unless it matched before the skip, and in CI a scenario that
skipped itself in any repeat fails the run. One declared with `test.skip("title", ...)`, `test.fixme()` or in a
`describe.skip` never starts, so it leaves no record and Ward cannot see it. A scenario marked with
`test.fail()` or run again by a retry fails the run, as a route test does.

## Runs in parts

A site whose run does not fit in one 30 minute job sets `a11y-parts` in its Ward caller, up to 8. The `node` job runs everything but `test:a11y`, each part builds the site and runs its share on a machine of its own, and a last job merges the records and runs the checks that need the whole run: coverage, duplicate titles and stale baseline entries. `ward / gate` waits for all of it.

- A part is set by `WARD_A11Y_SHARD` (`2/4`), never by `--shard`, which is still a filter and still an error in CI.
- A part reports its own findings and leaves the whole-run checks to `ward-a11y-merge`.
- A part that left no records fails the merge, which names it.
- A test that failed in its part fails the merge too, so a pipeline that reads only the merge is not green on findings. A test that leaves no record, or fails after its status is written (an `afterAll` hook, a page that will not close), is seen only in its own part, so every part must pass as well.
- The merge holds the run to the rules of CI on any machine: a missing route or a filter is an error, never a note.
- A baseline file with an error, such as an expired entry, fails the merge too. Each part's setup refuses one, but the merge can run days later.
- A green merge removes the records, so they cannot stand in for a lost part of the next run. A red one keeps them.

## Reporting

- **Terminal:** findings grouped by route, each with its label, rule, element and fix link.
- **Pull request:** a job summary table (route, label, rule, count) and one annotation per rule.
- **Artifact:** the Playwright HTML report, the trace and the element captures.

The reporter ships in the package and is set by `defineA11yConfig()`. Passing `--reporter` on the
command line replaces it, so nothing that decides pass or fail lives in the reporter.

A finding's `target`, `message` and announcement text come from the page under test, which a pull
request controls. In an annotation, a line break followed by `::` would start a new workflow
command, so the reporter escapes `%`, carriage return and line feed in annotation text (and `:` and
`,` in annotation properties), the way `tools/node-contract.mjs` already does. In the summary table
it escapes `|`, backticks and `<`.

Artifacts on a public repo can be downloaded by anyone signed in to GitHub. Scenarios use test data
only, and the docs say so.

## Changes to Ward's core

- `ci.yml`, node job: one `actions/upload-artifact` step after the contract, when `a11y` is not
  `off` and the job was not canceled. The job's steps run at the repo root, so it uploads
  `<node>/a11y-report/` and `<node>/a11y-results/`, where `<node>` is the caller's `node` input. It
  ignores missing files and keeps them 14 days.
- `tools/drift.mjs`: `a11y-baseline.json`, `playwright.a11y.config.*` and
  `e2e/a11y/suite.spec.ts` join the guarded list, so a pull request that edits what the package
  checks gets the warning.
- `templates/dependabot.yml`: an `a11y` group ahead of `npm-minor-patch`, holding the package,
  `@playwright/test`, `playwright` and `playwright-core`, with majors included so they move together. The existing policy merges a
  green dev-dependency major after the 21-day cooldown and holds a red one. The template's opening
  comment calls Ward's own pins "the one exception" to "majors are never grouped". This group is a
  second exception, and the comment is updated to say so.
- `ward.yml` and Ward's ruleset, in this order: the `ward-a11y` caller job is merged; then
  `ward-a11y / gate` is added to the required checks on Ward's `main`; only then does Ward's own
  `dependabot.yml` get an npm block for `packages/a11y`. Auto-merge looks at whether `ward / gate`
  is required, so before the second step a Playwright or axe bump that breaks the fixture suite
  would merge with the package's own gate red.
- Ward's root `biome.json` and `.gitignore`, as described under "Where the code lives".
- The `a11y` input keeps `off`, `warn` and `strict`. A repo that installs the package runs `strict`:
  the baseline file is what softens a known finding. In `warn` any failure of `test:a11y` is only a
  warning, a crashed suite or a config error included, so `warn` stays only for repos that still
  run their own axe script, until the rollout plan moves them.
- Nothing else in the gate changes: `tools/node-contract.mjs` already builds before the browser
  steps and installs the Chromium headless shell once.

## Release

- **Version numbers** are the package's own. `0.x` until the v1 bar above is met. From `1.0.0`: a
  check that can fail a clean repo is a major, a renamed rule id is a major, a new warning is a
  minor, a fix is a patch. An axe upgrade that adds a rule under the five tags is therefore a
  major. Dependabot would propose it as a minor, so a unit test holds the list of axe rule ids
  under those tags and goes red when a bump changes it. That bump then waits for me.
- **The scope and the name.** I already publish `@malinfossum/munin` under the scope, and
  `@malinfossum/ward-a11y` was free on npm on 01.12.2026. Before the first publish I check that 2FA
  is on for the account.
- **First version:** `npm publish` from my machine, approved by my 2FA prompt. It carries no
  provenance, which a local publish cannot have. A publish cannot be taken back in practice, so it
  runs from a clean checkout of the release commit (`git status --porcelain` prints nothing), and I
  read the file list from `npm pack --dry-run` before I answer the 2FA prompt.
- **Right after:** I create the trusted publisher on npmjs.com (owner, repository, workflow file
  name, and the environment `npm-stage`) with direct publish unticked, so the workflow can only
  stage. A configuration that is never used expires after 48 hours, so the first workflow run
  follows inside that window. I also switch the package to "Require two-factor authentication and
  disallow tokens".
- **Later versions:** `.github/workflows/publish-a11y.yml`, with `workflow_dispatch` as its only
  trigger, no cache, no stored token and no `pull_request_target`. It has three jobs, so no
  dependency's code runs where the npm identity can be requested, and no test tool runs where the
  tarball is made:
  - `contract` has no `id-token`. It installs and runs the same checks as `ward-a11y / gate`.
  - `pack` has no `id-token` either. It installs without install scripts, builds, runs `npm pack`,
    prints the tarball's SHASUM, hands its sha512 on as a job output and uploads the `.tgz`.
    TypeScript is the only dependency it runs.
  - `stage` has `id-token: write` and nothing else to run: no checkout and no install. It
    downloads the `.tgz`, stops unless its sha512 is the one from `pack`, and calls
    `npm stage publish` on it with `--ignore-scripts`. It runs in
    the GitHub environment `npm-stage`, which only `main` may deploy to. npm's trusted publisher
    does not check the branch and `workflow_dispatch` runs the file from any branch, so the
    environment is what holds "on `main` only". The job fails when npm is older than 11.15.0, the
    first version with staging.
- **Approving.** The version is public only after I approve it with 2FA on npmjs.com. Before I do, I
  compare the SHASUM on the staged version with the one the `pack` job printed, which shows that npm
  holds the tarball that job made, and I read the file list of the staged version. The 2FA prompt by
  itself says nothing about what is in the tarball. Provenance is automatic for a public repo and
  package.
- **Fallback:** the local publish from the first step, with the same clean checkout and file list.
  A pending staged version is rejected first, because it blocks its version number.

## Testing the package

- Every check has a fixture page that must fail with exactly its rule and a clean one that must
  pass. A meta-test reads the rule list and fails when a rule lacks either page.
- axe's own rules cannot each have a page. Three fixtures prove the wiring instead: a tagged rule
  fails as `WCAG` with its criterion, a `best-practice` rule warns, and an `incomplete` result is
  listed.
- The guards outside the rule list each get a case that must go red, and the meta-test reads this
  list too: the theme not following; an unlisted `.html` page; `suite/not-found`;
  `suite/not-ready`; `suite/walk-limit`; a second axe version; the fixture under a foreign config;
  the `structure/main` precondition skipping the other checks; each baseline failure; and the
  whole-run checks (a missing route test, a skipped one, a filtered run with `CI` set, a
  `test.only` with `CI` set).
- Unit tests for baseline matching, expiry in UTC, the 14-day warning and the 90-day limit, all
  with the date passed in. Unit tests for the report output, including a message of
  `"x\n::error::spoofed"` and a target holding `|`: one annotation and an intact table.
- **The consumer fixture.** `packages/a11y/fixtures/consumer/` is a small site with the four files
  a repo adds. It installs the package from the `npm pack` tarball, never from source. The
  package's `test:a11y` script runs it three ways and checks the exit code: clean is 0; one seeded
  defect is 1 and prints the entry ready to paste; a stale baseline entry is 1. The fixture suite
  calls the checks directly and a check never throws on a finding, so without this the real path
  (`defineSuite`, the baseline compare, the exit code, the reporter, the `exports` map, the type
  declarations) is first run in Varde. It also makes Ward's own gate take the `a11y: strict` path
  and the artifact upload on every pull request.
- A pack test runs `npm pack --dry-run --json` and fails on any path outside `dist/`, `README.md`,
  `LICENSE` and `package.json`, and when `package.json` does not say MIT.
- `tools/workflows.test.mjs` gets one case: `id-token: write` appears in `publish-a11y.yml` only,
  on the `stage` job only, and that workflow's only trigger is `workflow_dispatch`.
- The recorder's fixtures cover each flag and each design point above: same-tick clear and write, a
  late write, a region inserted filled, a hidden region, a replaced node, a shadow root, an
  `ariaNotify()` call.
- Varde and the `web-react-ts` scaffold run `strict` before `1.0.0`. Two things are already known:
  Varde's landing search field fails `focus/caret-only` until it gets a ring, and the scaffold's axe
  scans move from `test:e2e` to `test:a11y`.

## Docs

- The package README, which is also the npm page: setup, the config, the helpers, the labels. It
  names axe and its MPL-2.0 license and has one line for contributors: contributions are licensed
  under MIT.
- A status table with one row for each of the 55 WCAG 2.2 A and AA criteria and one for each of
  the package's own rules, marked automated, partly automated, manual or not tested. It is built
  from one data file, and a test fails when a criterion or a rule id has no row. A list that names
  only what I remembered to leave out cannot back the claim that the package says what it does
  not test. The keyboard rules' rows say that focus inside a shadow root counts as one stop on its
  host.
- "What ward-a11y does not test": iframes; a second page or a popup a scenario opens; closed declarative shadow roots; what axe would find in a closed shadow root, and whether a wrapper around a slot in one is visually hidden; inside a shadow root,
  open or closed, the keyboard walk counts one stop on its host, so the parts of a component are not
  walked one by one (the focus compare and the obscured read act on the element focused inside an
  open root); a trap or an order problem that only a `@media (forced-colors: active)` rule creates,
  since the forced-colors walk reports its compare alone and leaves the walk rules to the first walk;
  fixed or sticky content that covers a stop in forced colors alone, since the obscured read does not
  run in that walk;
  controls that work only
  with a pointer; whether focus order is logical; focus moved by a handler that waits longer than a
  `setTimeout(0)`; non-text contrast, the contrast of the focus ring included; a field with no
  focus style of its own that draws an error on blur and clears it on focus, which passes the focus
  compare; content that covers a focused element while ignoring the pointer
  (`pointer-events: none`), or from inside a closed shadow root; color as the only
  signal; whether alt text says the right thing; drag without a single-pointer alternative;
  single-key shortcuts; selected states in forced colors; repeated entry; time limits; the language
  switch while the page is open (`structure/lang` reads the attribute at load); routes in the
  client router that I forgot to list; error suggestion quality; real zoom and real Windows
  contrast themes; canvas and script-driven animation; Firefox and WebKit; and WCAG 4.1.1 Parsing.
- On 4.1.1: WCAG 2.2 removed it, and the Norwegian regulation still lists it, because it points to
  WCAG 2.0 for private sites and WCAG 2.1 for public ones. W3C's note on WCAG 2.1 now says the
  criterion "should be considered as always satisfied for any content using HTML or XML". The
  README links both, with the date I read them: uutilsynet.no's page on
  4.1.1 in the regulation and its page on newer WCAG versions (read 28.12.2026), and `w3.org/TR/WCAG21/#parsing`.
- A manual checklist for those, with NVDA.
- Named follow-ups: the real screen reader spike, the WPF spec, the rollout plan.
- Ward's README node row is updated when the package ships.

## Versions

Checked on npm 30.11.2026 and again 03.12.2026, when the plan pinned them.

| Package | Version |
|---|---|
| `@playwright/test` | 1.65.2 |
| `axe-core` · `@axe-core/playwright` | 4.14.1 |
| `pixelmatch` | 8.0.0 |
| `pngjs` | 7.0.0 |

The spikes ran on Playwright 1.65.1 with Chromium 159 headless, Node 26, on Windows. The numbers
measured on `ubuntu-latest` come from run 49273628962, on Playwright 1.65.2, and from the package's
own runs after it.

`pngjs` 7.0.0 is from 20.02.2023 and still the latest version, which is past my three-year mark
for a dependency. I accept it: `pixelmatch` 8.0.0 depends on it anyway, and it only decodes
screenshots the package took itself.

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
- **A warning for bare `aria-live`.** The older spec warned where `role="status"`, `role="alert"` or
  `<output>` would fit. The research did not back the preference: `<output>` is silent in Narrator
  with Edge, and MDN recommends `role="status"` together with `aria-live="polite"`.
- **An error announced in a live region, as part of `expectFormErrors`.** The helper checks the
  marking, the tie and where focus lands. A scenario that wants the announcement too wraps the
  submit in `expectAnnouncement`.
- **`<html lang>` after a language switch on an open page.** The older spec had it.
  `structure/lang` checks every language at load. The switch itself is in the "does not test" list
  and on the manual checklist.
- **A `forms/error-missing` rule for WCAG 3.3.1.** "No error text anywhere names the field" needs
  the package to guess which text is about which field.
- **A config option for a non-standard exit key.** WCAG 2.1.2 allows a component that tells the
  user its own exit key. v1 reports such a component as `keyboard/trap`, and the option comes when
  a repo needs it.

## Not proven yet

The plan proves these with a failing test first, before anything is built on them.

- How the whole-run checks fail the run on Playwright 1.65.1: global teardown first, a last project
  that depends on the others as the fallback.
- The package's type declarations checked from a consumer, and the HTML report with the attachments.
- Trusted publishing for a package in a subfolder. The docs give one rule (`repository.url` must
  match exactly) and no example. An open npm issue (npm/cli#9969) reports the tokenless route
  failing on repositories created after 15.07.2026; Ward was created 25.09.2026. The fallback is
  the local publish.
- Three things about staging that the npm docs do not state: that `npm stage publish` takes a
  tarball path the way `npm publish` does; that a staged publish counts as the first use that keeps
  a new trusted publisher from expiring; and that a pending staged version blocks its version
  number.
- That none of the five dependencies sends usage data at run time. The registry shows no install
  script on any of them at the listed versions. Read on 28.12.2026 in the pinned versions, by
  searching the sources: `@axe-core/playwright`, `pixelmatch` and `pngjs` make no network calls.
  `axe-core` has one request, for a stylesheet the page under test already links. Playwright 1.65.2
  has one match for telemetry, analytics or `sendBeacon`, among the Firefox preferences that turn
  Firefox's own reporting off.

> Stress-tested 2026-12-01 (skill 963c211): 30 applied, 6 adapted, 2 decided by me.
