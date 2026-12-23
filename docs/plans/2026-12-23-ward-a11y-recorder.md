# Ward a11y package, Plan 4 of 5: the recorder and the scenario helpers

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Execution:** decided at my review. The code has already run (see "This code has run"), so the recommendation is superpowers:executing-plans in one session, with one fresh whole-branch review at the end, and not a new implementer and reviewer per task.

**Goal:** a repo can write a short scenario for a state a page load cannot reach (a dialog, a form error, a saved filter, a route change), and the package checks that state, records what a screen reader would be told, and holds the findings against the same baseline as the route tests.

**Architecture:** an init script records every live-region change and every `ariaNotify()` call in the page (`src/recorder.ts`). The test side reads that log every 50 ms while an action runs. Six helpers sit on top of it, one file each under `src/checks/`, and return findings the way the page checks do. `src/scenario.ts` collects them, and the package's own `test` fails the scenario once, after its last line. The whole-run checks learn what a scenario is, so a stale entry and a CI filter that drops only scenarios both fail.

**Tech Stack:** TypeScript 6.0.3 built by `tsc` alone to ESM, Node 26, `node:test`, `@playwright/test` 1.65.2 (peer `>=1.65.0 <2`), `axe-core` and `@axe-core/playwright` 4.14.1, Biome 2.6.9. Nothing new is installed.

**Spec:** `docs/specs/2026-12-01-a11y-package-design.md`. Read § Scenarios, § The recorder and § The baseline file before Task 1. Plans 1 to 3 are built and merged (ward#78, ward#79, ward#87 at `8c571c6`).

## The five plans

| Plan | Holds |
|---|---|
| 1 | package skeleton, rule list, baseline, report text, config, route tests, structure checks, whole-run checks, reporter, consumer fixture, Ward's gate (merged, ward#78) |
| 2 | axe, motion, forms, layout (merged, ward#79) |
| 3 | keyboard walk, focus compare, forced colors, focus obscured, `suite/walk-limit` (merged, ward#87) |
| **4, this one** | the recorder and the scenario helpers |
| 5 | README, status table, manual checklist, first publish, `publish-a11y.yml`, Dependabot groups, Varde and the `web-react-ts` scaffold in `strict`, `1.0.0` |

## This code has run

I built the whole plan as a prototype before writing it down, in a scratch copy of the package at `8c571c6`. Then I cut it into one commit per task and ran each task on its own commit. The code blocks below are generated from those commits, and a script that follows this plan from a clean checkout gives the same files, byte for byte. The numbers in the "Expected" lines are read off those runs, on Windows.

So the work left is to apply it, watch each test fail first, and review it. A block that does not work as written is news: stop and find out why before changing it.

**Take the files out of the plan with this script, do not retype them.** Save it as `.superpowers/take.mjs` (git-ignored) and run it from the Ward root. It writes the new files and applies the patches of one step:

````js
// Writes a task's files out of the plan: node take.mjs <plan> <task> <step>
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const [plan, task, step] = process.argv.slice(2);
const text = readFileSync(plan, "utf8").replaceAll("\r\n", "\n");
const part = text.split(/^### Task /m).find((one) => one.startsWith(`${task}:`)) ?? "";
const steps = part.split(/^- \[ \] \*\*Step /m).slice(1);
const body = steps.find((one) => one.startsWith(`${step}:`)) ?? "";
const blocks = [...body.matchAll(/^(New file|Patch) `([^`]+)`:\n\n````\w*\n([\s\S]*?)^````$/gm)];
if (blocks.length === 0) throw new Error(`Task ${task}, step ${step} holds no file.`);
for (const [, kind, path, content] of blocks) {
  if (kind === "New file") {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content);
  } else {
    const args = ["apply", "--ignore-whitespace", "--whitespace=nowarn", "-"];
    const done = spawnSync("git", args, { input: content, encoding: "utf8" });
    if (done.status !== 0) throw new Error(`${path}: ${done.stderr}`);
  }
  console.log(`${kind === "Patch" ? "patched" : "wrote"} ${path}`);
}
````

Usage: `node .superpowers/take.mjs docs/plans/2026-12-23-ward-a11y-recorder.md <task> <step>`

## Global Constraints

Copied from the spec:

- "An init script, added to the browser context before any page script runs, so it sees the first inline script."
- "One entry per region per mutation batch." "A clear and a write in the same tick are one batch and one entry. A batch that leaves the region empty is a clear and is not an announcement."
- "The test side polls the page every 50 ms and keeps the log in the test process." "`expectAnnouncement` waits up to 5 s for the first match ... and `options.timeout` changes it."
- "`expectNoAnnouncement` watches until the action's function has returned and then for 500 ms more."
- "Scenarios run in the primary theme only, once per language." "a configured language with no value fails the scenario with an error that names the language."
- "Each helper takes the action as a function, so the package knows exactly when to start watching."
- "`announce/missing` carries the WCAG label only when the text is visible and unannounced." "A rule carries the `WCAG` label only when a page that conforms to the criterion cannot trip it."
- "The dialog scan is scoped to the dialog because axe's page-level rules fire on the inert background."
- "`where` is a route, or the scenario's test title for a scenario finding. An entry covers its finding in every theme and, for a scenario, in every language."
- "When `CI` is set, a filtered run (`--grep`, `--project`, a single file) is an error."
- "`checks/*`: one file per check group; each returns findings and never throws on a finding."
- "Every check has a fixture page that must fail with exactly its rule and a clean one that must pass."

Mine, for every task (unchanged from Plan 3):

- No em dashes anywhere: code, comments, docs, commit messages, the PR body. US spelling. First person in docs and comments ("my rule"), never "the user".
- Commits are authored as the repo's configured git user. Never a `Co-Authored-By` trailer or any AI attribution. Stage explicit paths only, never `git add -A` or `git commit -a`. Commit after every task.
- Work happens on branch `feat/a11y-recorder`, cut from `main` at `8c571c6`. Never switch branches inside a task.
- `packages/a11y/package.json` keeps `"private": true`. Nothing is published, tagged, released, installed or merged here.
- Erasable TypeScript only, and relative imports end in `.ts`. Scripts start processes as argument arrays, never shell strings.
- A function that runs inside the page is sent as text, so it uses nothing from outside its own braces. Every target string comes from the page helpers' `selector()`.
- Text from the page under test never reaches the terminal, an annotation or the summary with a line break in it.
- Files hold backslashes and regular expressions, which the Bash tool damages in heredocs and `sed`. The script above or the Write and Edit tools are the only ways in.
- At the end of every task, in `packages/a11y`: `npm run lint`, `npm run typecheck`, `npm test` and `npm run test:e2e` are green. In the Ward root: `npm run lint` and `npm test` are green. Tasks 1, 7 and 8 also run the variants they name.

## The node job's 30 minutes

`ward-a11y / node` took 23 min 2 s of its 30 minutes in main's run 51414395209 (23.12.2026), up from 21 min 50 s on ward#87 two hours earlier. The e2e suite was 4.2 minutes of that and the 47 consumer variants 18.0. Thirty of the variants took about 27 s each, because each ran all 8 route tests (two themes, two languages, two routes) to prove one thing about one page.

Task 1 puts 22 of them on one theme, one language and two routes. I project about 5 minutes saved on CI, and about 2 or 3 added by this plan (7 variants of 4 to 15 s, 118 e2e tests of about a second), so the job should end between 20 and 21 minutes. That is a projection and not a measurement: all I have measured is my own machine, where the finished plan's 54 variants took 10.0 minutes. Task 9 measures it. The variants keep their one job, so no workflow or ruleset changes.

## Review Focus

Each line is an input the spec implies but does not spell out as a test, with the behavior a reasonable person expects, most likely first.

1. **A toast library that stacks messages** in one polite container (the way react-toastify and sonner do), so the container holds "Saved Deleted" when the second toast comes. Expected: `expectAnnouncement("Deleted")` passes, since that is the part a screen reader reads. Pinned in Task 3, with plain toasts (call 18).
2. **A status region that still holds an old message when a modal opens and closes.** Expected: closing the modal is no announcement, so `expectNoAnnouncement` passes. Pinned in Task 2.
3. **A focus trap that fetches focus back a moment after Tab** (focus libraries use timers and sentinels). Expected: no `dialog/focus-escapes`. Pinned in Task 5.
4. **A validation answer that comes after the submit returned**, with a hint already tied to the field. Expected: the helper waits, and the hint does not count as the error text. Pinned in Task 6.
5. **A scenario that wraps a helper in `try`, or forgets `await`.** Expected: it still fails, with a message that says which helper. Pinned in Task 7.

## Reference facts (verified 23.12.2026)

- `main` is at `8c571c6`. On it: unit 215, e2e 315, 47 variants.
- Playwright 1.65.2's `FullConfig` has `argv` ("snapshot of `process.argv` captured in the runner process") and `shard`. The global teardown gets it. It has no list of tests, so a dropped scenario can only be seen from the command line.
- Playwright runs `beforeEach` hooks before it sets up the fixtures only the test asks for. An auto fixture is set up before both. So the recorder goes in with the auto fixture `wardA11yGuard`, and a hook that loads the page is recorded.
- `testInfo.testId` is different for each `--repeat-each` run of one test. `testInfo.titlePath` is not. The existing variant `repeat-each` caught me using the first.
- `ariaNotify()` exists on `Element` and `Document` in the Chromium that Playwright 1.65.2 installs. TypeScript 6.0.3's DOM types do not have it.
- `rulesOf(group)` in `src/route.ts` lists every rule id that starts with `<group>/`, so the new `forms/error-*` ids would count as run by the forms group of a route test. Task 6 takes them out.

## My calls while writing (tell me on review)

1. **The node job stays one job, and the small variants pay for this plan.** If Task 9 measures more than 26 minutes, the task stops and asks instead of moving anything.
2. **A finding fails the scenario at its end, not in the helper.** The scenario goes on, so one run shows every finding, and a `try` around a helper hides nothing.
3. **`expectAnnouncement` matches the whole text, not a part of it.** "Lagret" does not match "Ikke lagret". When a longer message holds the text, the finding says what was announced, and it is my rule, never WCAG.
4. **In a region that is not atomic, the added part matches too.** The spec matched the full text only, which fails every second toast in a stack.
5. **`announce/missing` is narrower than the spec wrote it.** It needs text the action brought to the page that was already open, with nothing at all announced. Text that was there before, that came with a new document, that sits in the element with focus, or that was announced in other words is `announce/silent`: a page can conform to 4.1.3 and still do that.
6. **A message that takes the focus passes,** also when the focused element is described or labeled by it, or focus came into a dialog that says it. A clicked button that changes its own words does not, and neither does a container over 300 characters.
7. **`focus/on-body` needs an element that had focus.** As the spec reads, `audit()` right after a page load would always fail.
8. **`expectRouteChange` judges focus only when the page stays the same document,** and the page's heading is its `h1`. A full load passes with a line in the log.
9. **`auditDialog` also goes round with Shift+Tab.** The spec says Tab. A trap that only works forward is a common bug, and the second round costs milliseconds.
10. **`auditDialog` runs axe before the keys,** which may open a list or move a slider in the dialog. It needs an opener: a dialog that a script opened with nothing focused is an error.
11. **Three ids for the form rules.** The spec names `forms/error-unlinked` and describes two more. They are `forms/error-unmarked` and `forms/error-summary`.
12. **A region outside an open modal dialog counts as hidden,** since the browser makes it inert. A toast behind a dialog is a real and common miss.
13. **A class change that shows hidden text inside a region is an announcement.** The spec said never. The text comes into the accessibility tree then, and if I ignored it I would call visible text unannounced under a WCAG label. I have not heard it in NVDA, so it goes on Plan 5's manual checklist.
14. **Two scenarios with one title fail the run,** and so do a title that starts with `/`, `test.fail()` and a retry. A baseline entry for a scenario that skipped itself is stale.
15. **The filter check reads the command line.** An option I do not know that takes a value makes the run count as filtered. That fails CI with its name, and never passes in silence.
16. **The recorder is not in route tests.** They have no use for it, and their timing stays as measured.
17. **The summary table's first column says "Route or scenario",** and annotations count the two apart.
18. **A toast that takes focus fails `announce/rich-content`,** as the spec's rule reads. Sonner puts `tabindex="0"` on every toast, so a repo with sonner needs a baseline entry or another toast. None of my repos uses it in a scenario yet. The other answer is to let a focusable toast with only text pass.
19. **A scenario that skips itself fails CI.** My rule is that every message exists in every language, and a skipped route test fails too. A declared `test.skip("title", ...)` leaves no record, so Ward cannot see it.

## Stress test (23.12.2026)

A fresh reviewer read the plan, the spec and the code, and ran nothing. 18 findings, all of them real. Every fix is in the code blocks below with a test that proves it, and I ran the new specs four times over with no failure. I also broke the finished code in 22 places, one at a time, to see the tests fail. Three breaks went unseen at first; two tests and one fix in the recorder came out of that.

| Finding | What the plan does now | Task |
|---|---|---|
| 🔴 `expectFormErrors` crashed on every page a server renders with the errors | the state before the submit is plain text by field id or name, so it holds for a new page and a redrawn field | 6 |
| 🟠 a field's own label counted as its error text | a label counts only when it changed on the submit | 6 |
| 🟠 a message in the dialog a user is already in counted as "focus moved to it" | the dialog counts only when focus came in from outside | 3 |
| 🟠 WCAG label although the status was announced in other words | that is `announce/silent`, my rule | 3 |
| 🟠 text shown by an ancestor's class, a `data-*` attribute or a style sheet was missed | each region's exposed text is compared part by part, also at every poll | 2 |
| 🟠 hiding or removing the middle of a region read as a message | the same compare: only parts that came into view count | 2 |
| 🟠 a wrapper around the dialog (MUI) was taken for the opener | an element that holds the dialog is never the opener | 5 |
| 🟠 one Escape may close a tooltip and the dialog got the blame | Escape is pressed where focus was when the dialog opened (adapted: a second Escape would let a blocked native dialog pass) | 5 |
| 🟠 `audit()` measured in the middle of an animation | it waits for the page to settle | 4 |
| 🟠 `expectRouteChange` passed on an `h1` that had focus all along | focus has to move to it | 4 |
| 🟠 a region that mounts just before the first click was called late | what was there at the first click or key counts as there | 2 |
| 🟠 text that came filled with a new page was judged as a message | it is left to `structure/live-regions`, as the spec says | 2 |
| 🟡 sonner's toasts are focusable, so `announce/rich-content` fails them | `tabindex="-1"` no longer counts; a toast with `tabindex="0"` still fails, call 18 | 3 |
| 🟡 words joined over a `<br>` or two blocks | a line break is a space; the compare with the page leaves white space out (adapted) | 2 |
| 🟡 with two modal dialogs, the wrong one could count as the top one | the one opened last does | 2 |
| 🟡 a scenario that skips itself in one language left CI green | an error in CI and a note on my machine, call 19 | 8 |
| 🟡 a caught helper error dropped the findings before it | the failure holds both | 7 |
| 🟡 "replaced by a new node" said of unrelated regions | only for the same task, id or parent | 2 |

**Considered and rejected** by the reviewer, each with its cite: findings that fail at the end and not in the helper (call 2); toasts behind a modal count as hidden (call 12); MUI's Alert and Radix's Toast fail my house rules (spec § What `expectAnnouncement` decides); an entry for a dialog whose opener is gone (spec § Scenarios); unknown command line options count as a filter (call 15).

## File map

Everything is under `packages/a11y/` unless the path starts elsewhere.

| Path | Task | What |
|---|---|---|
| `fixtures/variants.mjs` | 1, 7, 8 | `small()`, then seven scenario variants |
| `src/recorder.ts` (new) | 2 | the in-page recorder, `installRecorder`, the poll loop `watch` |
| `src/inpage.ts` | 2 | `helpersSource`, so the init script and the page checks install the same helpers |
| `src/checks/announce.ts` (new) | 3 | `expectAnnouncement`, `expectNoAnnouncement`, what an announcement means |
| `src/checks/focusEnd.ts` (new) | 3 | `focus/on-body` |
| `src/checks/audit.ts`, `src/checks/routeChange.ts` (new) | 4 | `audit`, `expectRouteChange` |
| `src/checks/layout.ts` | 4 | `undersizedTargets` takes a scope, `targetFindings` any number of sizes |
| `src/checks/dialog.ts` (new) | 5 | `auditDialog` |
| `src/checks/formErrors.ts` (new) | 6 | `expectFormErrors` |
| `src/rules.ts` | 3 to 6 | 23 new rules, `SCENARIO_RULES` |
| `src/route.ts` | 6 | a route test does not claim the scenario rules |
| `src/scenario.ts` (new), `src/fixture.ts`, `src/index.ts` | 7 | the `A11y` helpers, the collector, the run record |
| `src/options.ts`, `src/guard.ts`, `src/records.ts`, `src/report.ts` | 7 | a scenario is told from a route test, in the record and in the report |
| `src/filter.ts` (new), `src/wholeRun.ts`, `src/globalTeardown.ts` | 8 | stale scenario entries, filters, shared titles, `test.fail()` |
| `e2e/scenario.ts` (new) | 2 | the fixture suite's own way to open a page with the recorder in it |
| `e2e/{recorder,announce,steps,dialog,form-errors}.spec.ts` (new) | 2 to 6 | the fixture suite |
| `fixtures/site/recorder.html`, `fixtures/site/{announce,dialog,route}/**`, `fixtures/site/focus/on-body/**`, `fixtures/site/forms/error-*/**` | 2 to 6 | a failing and a passing page per rule |
| `fixtures/consumer/e2e/a11y/types.check.ts` | 7 | the helpers' types, checked from an installed package |
| `docs/specs/2026-12-01-a11y-package-design.md` | 9 | the calls above, in the spec's own words |

## The tasks

| Task | Deliverable |
|---|---|
| 1 | Room in the node job: 22 variants on a small config |
| 2 | The recorder and the poll loop |
| 3 | Announcements: 14 `announce/*` rules and `focus/on-body` |
| 4 | `audit()` and `expectRouteChange()` |
| 5 | `auditDialog()` |
| 6 | `expectFormErrors()` |
| 7 | The `a11y` fixture: helpers, collector, baseline, run record, report |
| 8 | The whole-run checks for scenarios |
| 9 | The spec, the full suites, the Linux run |

---

### Task 1: Room in the node job

**Files:**
- Modify: `packages/a11y/fixtures/variants.mjs`

**Interfaces:**
- Produces: `small(variant)` in `fixtures/variants.mjs`. It wraps a variant so it runs one theme (`dark`), one language (`nb`) and two routes, and drops `site/en`. A variant's own `files` still win. A clean small run has 3 tests: two routes and the consumer's `lang.spec.ts`.

A variant stays on the full config when it is about themes, languages, projects or coverage: `clean`, `seeded-defect`, `known-finding`, `axe-defect`, `axe-known`, `duplicate-title`, `storage-language`, `filtered-*`, `suite-emptied`, `suite-skipped`, `suite-one-test`, `not-found`, `keyboard-trap`, `focus-not-visible`, `scenario-mjs`.

- [ ] **Step 1: Wrap the variants and state their new counts**

Patch `packages/a11y/fixtures/variants.mjs`:

````diff
diff --git a/packages/a11y/fixtures/variants.mjs b/packages/a11y/fixtures/variants.mjs
index a39289f..381577c 100644
--- a/packages/a11y/fixtures/variants.mjs
+++ b/packages/a11y/fixtures/variants.mjs
@@ -320,6 +320,23 @@ const suite = (call) =>
 defineSuite((title, body) => ${call}(title, body));
 `;
 
+// One theme, one language and two routes. A variant that proves one thing
+// about one page needs no more, and every route test it leaves out is about
+// four seconds of the node job. The others keep the consumer's own config,
+// with two themes and two languages, since that is what they are about.
+const small = ({ files, remove = [], ...variant }) => ({
+  ...variant,
+  remove: ["site/en", ...remove],
+  files: {
+    "playwright.a11y.config.ts": config({
+      build: "site",
+      themes: ["dark"],
+      languages: { nb: { routes: ["/", "/about"] } },
+    }),
+    ...files,
+  },
+});
+
 export const VARIANTS = [
   { name: "clean", exit: 0, output: [/\b10 passed\b/], summary: [/No findings\./] },
   {
@@ -392,7 +409,7 @@ export const VARIANTS = [
     output: [/\b10 passed\b/],
     summary: [/No new findings\. 1 is listed in the baseline\./],
   },
-  {
+  small({
     // The defect is fixed and the entry stayed: axe's rules count as run, so
     // the entry is stale and not "skipped".
     name: "axe-stale",
@@ -401,8 +418,8 @@ export const VARIANTS = [
     },
     exit: 1,
     output: [/\/about axe\/image-alt body > main > img matches no finding/],
-  },
-  {
+  }),
+  small({
     // A best-practice rule warns and never fails the run.
     name: "axe-warning",
     files: {
@@ -411,10 +428,10 @@ export const VARIANTS = [
       }),
     },
     exit: 0,
-    output: [/\b10 passed\b/],
+    output: [/\b3 passed\b/],
     summary: [/\| \/about \| warning \| axe\/region \| 1 \|/],
-  },
-  {
+  }),
+  small({
     // A password field that blocks paste and shows a toast with a close
     // button. The button is a new tab stop: the route must fail with the
     // finding, never as suite/not-ready, which cannot be listed.
@@ -436,13 +453,13 @@ export const VARIANTS = [
       /house rule {2}forms\/paste-blocked {2}#password/,
     ],
     absent: [/suite\/not-ready/],
-  },
-  {
+  }),
+  small({
     name: "theme-ignored",
     files: { "site/index.html": page({ title: "Forside", head: "" }) },
     exit: 1,
     output: [/<html data-theme> is null/, /localStorage/],
-  },
+  }),
   {
     name: "not-found",
     files: {
@@ -472,7 +489,7 @@ export const VARIANTS = [
     exit: 1,
     output: [/defineA11yConfig\(\) did not make/],
   },
-  {
+  small({
     name: "main-missing",
     files: {
       "site/about/index.html": page({ body: "<div><h1>Om</h1><h3>Hopper over h2</h3></div>" }),
@@ -480,7 +497,7 @@ export const VARIANTS = [
     exit: 1,
     output: [/house rule {2}structure\/main {2}main/],
     absent: [/structure\/heading-order/],
-  },
+  }),
   {
     name: "storage-language",
     remove: ["site/en"],
@@ -505,7 +522,7 @@ test("the about page says which language it is in", async ({ page, a11y }) => {
     exit: 0,
     output: [/\b10 passed\b/],
   },
-  {
+  small({
     name: "client-redirect",
     // A client router that sends /about on to / after the load. The route
     // fails with the package's own words, never Playwright's context error.
@@ -517,7 +534,7 @@ test("the about page says which language it is in", async ({ page, a11y }) => {
     exit: 1,
     output: [/ward-a11y: \/about ended on \/\. A listed route must stay on its own URL\./],
     absent: [/Execution context was destroyed/],
-  },
+  }),
   {
     name: "scenario-mjs",
     // A scenario in a .mjs file runs like one in .spec.ts: once per language
@@ -533,7 +550,7 @@ test("a scenario in a .mjs file runs", async ({ a11y }) => {
     exit: 0,
     output: [/\b12 passed\b/],
   },
-  {
+  small({
     name: "stale-entry",
     files: { "a11y-baseline.json": baseline() },
     env: { GITHUB_ACTIONS: "true" },
@@ -543,7 +560,7 @@ test("a scenario in a .mjs file runs", async ({ a11y }) => {
       /\/about structure\/heading-order body > main > h3 matches no finding/,
       /^::error::The baseline entry/m,
     ],
-  },
+  }),
   {
     name: "expired-entry",
     files: { "a11y-baseline.json": baseline({ expires: day(-1) }) },
@@ -601,7 +618,7 @@ test("a scenario in a .mjs file runs", async ({ a11y }) => {
     exit: 0,
     output: [/whole-run checks skipped/, /2 of 8 route tests ran/],
   },
-  {
+  small({
     // The closure catches what the route test throws. The seeded defect makes
     // /about in dark-nb throw, and its test still passes.
     name: "suite-swallows",
@@ -622,12 +639,12 @@ defineSuite((title, body) =>
     },
     exit: 1,
     output: [
-      /\b10 passed\b/,
+      /\b3 passed\b/,
       /1 route test passed while the route threw or was still running/,
       /The first is \/about in dark-nb\./,
     ],
-  },
-  {
+  }),
+  small({
     // Playwright's own test, not the package's: nothing sees the route tests' status.
     name: "suite-plain-test",
     files: {
@@ -638,9 +655,9 @@ defineSuite((title, body) => test(title, body));
 `,
     },
     exit: 1,
-    output: [/\b10 passed\b/, /8 route tests ran outside the package's test/],
-  },
-  {
+    output: [/\b3 passed\b/, /2 route tests ran outside the package's test/],
+  }),
+  small({
     // The failing route is marked as expected to fail, so Playwright counts
     // its failure as a pass.
     name: "suite-test-fail",
@@ -658,12 +675,12 @@ defineSuite((title, body) =>
     },
     exit: 1,
     output: [
-      /\b10 passed\b/,
+      /\b3 passed\b/,
       /1 route test ran marked as expected to fail/,
       /The first is \/about in dark-nb\./,
     ],
-  },
-  {
+  }),
+  small({
     // The route's error turns into a skip, and a skip fails nothing.
     name: "suite-skip-on-error",
     files: {
@@ -683,7 +700,7 @@ defineSuite((title, body) =>
       /1 route test skipped itself after it started/,
       /The first is \/about in dark-nb\./,
     ],
-  },
+  }),
   {
     // The body is called and never awaited: every test is over before its
     // route has loaded, so it passes with its record still unfinished.
@@ -730,9 +747,9 @@ test("every route", async ({ page }, testInfo) => {
     exit: 1,
     output: [/one test ran \/ and then \/about\./, /Each route needs its own test/],
   },
-  {
+  small({
     // A retry stands in for a route that fails now and then: /about fails on
-    // the first try only, in both nb projects, and passes on the second.
+    // the first try only and passes on the second.
     name: "suite-retries",
     files: {
       "e2e/a11y/suite.spec.ts": `import { defineSuite, test } from "@malinfossum/ward-a11y";
@@ -749,21 +766,21 @@ defineSuite((title, body) =>
     },
     exit: 1,
     output: [
-      /\b2 flaky\b/,
-      /2 route tests ran again after a failure/,
+      /\b1 flaky\b/,
+      /1 route test ran again after a failure/,
       /The first is \/about in dark-nb\./,
     ],
-  },
-  {
+  }),
+  small({
     // Every route test twice, as --repeat-each 2 runs it. Each repeat keeps
     // its own record, and the whole-run checks read a route once.
     name: "repeat-each",
     args: ["--repeat-each", "2"],
     env: { CI: "1" },
     exit: 0,
-    output: [/\b20 passed\b/],
+    output: [/\b6 passed\b/],
     absent: [/structure\/title-duplicate/, /whole-run checks/, /route tests? passed while/],
-  },
+  }),
   {
     // Two repeats of one route, one after the other in one worker: the
     // first throws and the suite file swallows it, the second passes. With
@@ -819,21 +836,21 @@ defineSuite((title, body) =>
     ],
     absent: [/ENOENT/, /\d+ passed/],
   },
-  {
+  small({
     name: "responsive-header",
     files: { "site/index.html": RESPONSIVE },
     exit: 0,
-    output: [/\b10 passed\b/],
+    output: [/\b3 passed\b/],
     absent: [/suite\/not-ready/],
-  },
-  {
+  }),
+  small({
     name: "responsive-debounced",
     files: { "site/index.html": RESPONSIVE_DEBOUNCED },
     exit: 0,
-    output: [/\b10 passed\b/],
+    output: [/\b3 passed\b/],
     absent: [/suite\/not-ready/, /layout\/reflow/, /layout\/target-44/],
-  },
-  {
+  }),
+  small({
     name: "resize-sticks",
     files: { "site/index.html": RESIZE_STICKS },
     exit: 1,
@@ -841,8 +858,8 @@ defineSuite((title, body) =>
       /suite\/not-ready: \/ had 3 tab stops before the keyboard check resized it to 320 px and 1 after it put the size back/,
     ],
     absent: [/when its checks started/, /before the layout check/],
-  },
-  {
+  }),
+  small({
     name: "redirect-during-walk",
     files: { "site/about/index.html": REDIRECT_ON_KEY },
     exit: 1,
@@ -850,15 +867,15 @@ defineSuite((title, body) =>
       /ward-a11y: \/about ended on \/ while the keyboard check ran\. A listed route must stay on its own URL\./,
     ],
     absent: [/Execution context was destroyed/],
-  },
-  {
+  }),
+  small({
     name: "modal-at-load",
     files: { "site/about/index.html": MODAL_AT_LOAD },
     exit: 0,
-    output: [/\b10 passed\b/],
+    output: [/\b3 passed\b/],
     absent: [/suite\/not-ready/, /keyboard\//],
-  },
-  {
+  }),
+  small({
     name: "modal-small-target",
     files: { "site/about/index.html": MODAL_SMALL_TARGET },
     exit: 1,
@@ -867,22 +884,22 @@ defineSuite((title, body) =>
       /house rule {2}focus\/forced-colors {2}#small/,
     ],
     absent: [/suite\/not-ready/, /keyboard\//],
-  },
-  {
+  }),
+  small({
     name: "modal-remembered",
     files: { "site/about/index.html": MODAL_REMEMBERED },
     exit: 1,
     output: [/house rule {2}layout\/target-44 {2}#close/],
     absent: [/suite\/not-ready/, /keyboard\//],
-  },
-  {
+  }),
+  small({
     name: "skip-link-target-menu",
     files: { "site/about/index.html": SKIP_TARGET_MENU },
     exit: 0,
-    output: [/\b10 passed\b/],
+    output: [/\b3 passed\b/],
     absent: [/suite\/not-ready/, /keyboard\//],
-  },
-  {
+  }),
+  small({
     // 5 tab stops at load: the header's three links and the dialog's two
     // buttons. After the resize the header holds one button: 3.
     name: "modal-resize-sticks",
@@ -892,7 +909,7 @@ defineSuite((title, body) =>
       /suite\/not-ready: \/ had 5 tab stops before the keyboard check resized it to 320 px and 3 after it put the size back/,
     ],
     absent: [/when its checks started/, /before the layout check/, /keyboard\/trap/],
-  },
+  }),
   {
     // The WCAG 2.4.7 failure through the whole path: the finding, the label
     // and the entry ready to paste. In the primary theme the same button
````

- [ ] **Step 2: Run the wrapped variants**

Run in `packages/a11y`:

```bash
npm run test:a11y -- axe-stale axe-warning paste-toast theme-ignored main-missing client-redirect stale-entry suite-swallows suite-plain-test suite-test-fail suite-skip-on-error
npm run test:a11y -- suite-retries repeat-each responsive-header responsive-debounced resize-sticks redirect-during-walk modal-at-load modal-small-target modal-remembered skip-link-target-menu modal-resize-sticks
```

One after the other, since every variant serves on port 4173. Expected: `11 variants ok`, twice, in two to three minutes each. Each variant still fails for its own reason: its `output` patterns name the defect, and those did not change.

- [ ] **Step 3: Commit**

```bash
git add packages/a11y/fixtures/variants.mjs
git commit -m "Run the single-purpose variants on one theme, one language and two routes"
```

---

### Task 2: The recorder and the poll loop

**Files:**
- Create: `packages/a11y/src/recorder.ts`, `packages/a11y/e2e/scenario.ts`, `packages/a11y/e2e/recorder.spec.ts`, `packages/a11y/fixtures/site/recorder.html`
- Modify: `packages/a11y/src/inpage.ts`

**Interfaces:**
- Consumes: `selector`, `deepFocus`, `visuallyHidden`, `offScreen`, `hostOf` from the page helpers; `contextDestroyed`.
- Produces, from `src/inpage.ts`: `helpersSource: string`, the script that installs the page helpers once.
- Produces, from `src/recorder.ts`:
  - `installRecorder(context: BrowserContext): Promise<void>`, before the first load.
  - `interface Mark { doc: string; seq: number }`, `setMark(page): Promise<Mark>`, `reloadedSince(page, mark): Promise<boolean>`, `focusNow(page, mark): Promise<FocusNow>` with `target`, `onBody`, `lost`, `onHeading`, `moved`.
  - `watch(page, action: () => unknown, { text?, patience }): Promise<Watched>` with `mark`, `log: Heard[]`, `reloaded`, `shownBefore`, `shown`.
  - `says(one: Announcement, text: string): boolean`, `poll<T>(timeout, ask: () => Promise<T | null>): Promise<T | null>`, `QUIET_MS = 500`, `PATIENCE_MS = 5000`, `POLL_MS = 50`.
  - In the page, `globalThis.__wardA11yRecorder: PageRecorder` with `doc`, `mark`, `since`, `shows`, `focusSays`, `focusNow`, `focusedSince`, `find`, `holds`.
- Produces, from `e2e/scenario.ts`: `ctx`, `open(page, path)`, `press(page, selector)`, `names(findings)`.

How it works, in five points:

- **One clock.** The page counts up by one for each batch of changes, each `ariaNotify()` call and each focus event. A helper notes the clock when it starts, so two helpers can be nested and neither clears the other's log.
- **A batch is one task of the page.** A `MutationObserver` hands over all changes of a task together, so a clear and a write in one tick are one entry.
- **The nearest region speaks.** A change belongs to the closest live region above it, across shadow roots. `aria-live="off"` in between silences it.
- **A new document is a new recorder.** The poll loop sees another `doc`, keeps what it has and goes on from the new log's start.
- **The start is the first click or key.** A region that was there then existed before the action, also when it mounted after the helper started.

- [ ] **Step 1: Write the failing tests**

New file `packages/a11y/e2e/recorder.spec.ts`:

````ts
import { expect, type Page, test } from "@playwright/test";
import type { Heard } from "../src/recorder.ts";
import { QUIET_MS, watch } from "../src/recorder.ts";
import { open } from "./scenario.ts";

// Runs a script in the page as the action and returns what was heard.
async function heard(page: Page, script: string, before?: string): Promise<Heard[]> {
  await open(page, "/recorder");
  if (before) await page.evaluate(before);
  const { log } = await watch(page, () => page.evaluate(script), { patience: QUIET_MS });
  return log;
}
const texts = (log: Heard[]): string[] => log.map((one) => `${one.target}: ${one.text}`);

test("a clear and a write in one tick are one entry, and a clear alone is none", async ({
  page,
}) => {
  const log = await heard(
    page,
    `{ const el = document.querySelector("#polite"); el.textContent = "A"; el.textContent = ""; el.textContent = "B"; setTimeout(() => { el.textContent = ""; }, 50); }`,
  );
  expect(texts(log)).toEqual(["#polite: B"]);
  expect(log[0]).toMatchObject({ existed: true, prefilled: false, hidden: false, exposed: true });
});

test("the same text written again is a second entry", async ({ page }) => {
  const write = `document.querySelector("#polite").textContent = "A"`;
  const log = await heard(page, `{ ${write}; setTimeout(() => { ${write}; }, 100); }`);
  expect(texts(log)).toEqual(["#polite: A", "#polite: A"]);
});

test("a write 300 ms after the action returned is heard", async ({ page }) => {
  const log = await heard(
    page,
    `setTimeout(() => { document.querySelector("#polite").textContent = "Sent"; }, 300), undefined`,
  );
  expect(texts(log)).toEqual(["#polite: Sent"]);
});

test("a class, a style and a removal inside a filled region are no entry", async ({ page }) => {
  const log = await heard(
    page,
    `{ const el = document.querySelector("#polite"); el.className = "x"; el.style.color = "red"; el.lastElementChild.remove(); }`,
    `document.querySelector("#polite").innerHTML = "<b>A</b><i>B</i>"`,
  );
  expect(texts(log)).toEqual([]);
});

test("text a class change shows inside a region is an entry", async ({ page }) => {
  const log = await heard(
    page,
    `document.querySelector("#polite b").hidden = false`,
    `document.querySelector("#polite").innerHTML = "<b hidden>Vist</b>"`,
  );
  expect(texts(log)).toEqual(["#polite: Vist"]);
});

test("text an ancestor's class, a data attribute or a style sheet shows is an entry", async ({
  page,
}) => {
  const region = `document.querySelector("#polite").innerHTML = "<b class=msg>Vist</b>"; document.head.insertAdjacentHTML("beforeend", "<style>.msg { display: none } .saved .msg, [data-state=on] .msg { display: inline }</style>")`;
  for (const show of [
    `document.body.className = "saved"`,
    `document.body.dataset.state = "on"`,
    `document.head.lastElementChild.remove()`,
  ]) {
    expect(texts(await heard(page, `${show}; undefined`, region)), show).toEqual(["#polite: Vist"]);
  }
});

test("hiding or removing a part in the middle of a region is no entry", async ({ page }) => {
  const three = `document.querySelector("#polite").innerHTML = "<b>A</b> <b>B</b> <b>C</b>"`;
  const second = `document.querySelector("#polite b:nth-of-type(2)")`;
  expect(texts(await heard(page, `${second}.hidden = true`, three))).toEqual([]);
  const remove = `{ ${second}.remove(); document.querySelector("#polite b").style.top = "1px"; }`;
  expect(texts(await heard(page, remove, three))).toEqual([]);
});

test("a region whose wrapper is drawn anew is a replacement", async ({ page }) => {
  const box = `<section><div role="status"></div></section>`;
  const log = await heard(
    page,
    `document.querySelector("section").outerHTML = '<section id="new"><div role="status">Ny</div></section>'`,
    `document.body.insertAdjacentHTML("beforeend", '${box}')`,
  );
  expect(log.map((one) => [one.target, one.replaced])).toEqual([["#new > div", true]]);
});

test("a filled region that left does not make a later, unrelated one a replacement", async ({
  page,
}) => {
  const log = await heard(
    page,
    `document.querySelector("main").insertAdjacentHTML("beforeend", '<div id="other" role="status">Ny</div>')`,
    `document.querySelector("#polite").textContent = "Gammel"; setTimeout(() => document.querySelector("#polite").remove(), 0); undefined`,
  );
  expect(log.map((one) => [one.target, one.existed, one.replaced])).toEqual([
    ["#other", false, false],
  ]);
});

test("of two open modals, the one opened last is the one that is read", async ({ page }) => {
  const log = await heard(
    page,
    `document.querySelector("#in").textContent = "Slettet"`,
    `document.body.insertAdjacentHTML("beforeend", '<dialog id="top"><p id="in" role="status"></p></dialog><dialog id="under">Under</dialog>'); document.querySelector("#under").showModal(); document.querySelector("#top").showModal()`,
  );
  expect(log.map((one) => [one.target, one.hidden])).toEqual([["#in", false]]);
});

test("a line break and two blocks part the words, in what is heard and what is seen", async ({
  page,
}) => {
  const log = await heard(
    page,
    `document.querySelector("#polite").innerHTML = "Lagret<br>12 treff"`,
  );
  expect(log.map((one) => one.text)).toEqual(["Lagret 12 treff"]);
  await page.evaluate(() => {
    document.body.insertAdjacentHTML("beforeend", "<div><p>Sendt</p><p>i dag</p></div>");
  });
  expect(await page.evaluate(() => globalThis.__wardA11yRecorder.shows("Sendt i dag"))).toBe(true);
});

test("a region that mounts before the first click was there when the action began", async ({
  page,
}) => {
  await open(page, "/recorder");
  await page.evaluate(() => {
    setTimeout(() => {
      document.body.insertAdjacentHTML(
        "beforeend",
        `<p id="lazy" role="status"></p><button onclick="document.querySelector('#lazy').textContent = 'Klar'">Lagre</button>`,
      );
    }, 300);
  });
  const { log } = await watch(page, () => page.getByRole("button").click(), { patience: QUIET_MS });
  expect(log.map((one) => [one.target, one.existed])).toEqual([["#lazy", true]]);
});

test("open, closed and declared shadow roots are heard, and named by their host", async ({
  page,
}) => {
  const log = await heard(
    page,
    `openRegion.textContent = "A"; closedRegion.textContent = "B"; document.querySelector("#declared").shadowRoot.querySelector("div").textContent = "C"; undefined`,
  );
  expect(texts(log).sort()).toEqual([
    "#closed-host >>> div: B",
    "#declared >>> #inner: C",
    "#open-host >>> div: A",
  ]);
  expect(log.every((one) => one.existed)).toBe(true);
});

test("a shadow root made during the action is heard", async ({ page }) => {
  const log = await heard(
    page,
    `{ const host = document.createElement("div"); host.id = "late"; document.body.append(host); const root = host.attachShadow({ mode: "closed" }); root.innerHTML = '<p role="status"></p>'; setTimeout(() => { root.firstChild.textContent = "D"; }, 100); }`,
  );
  expect(texts(log)).toEqual(["#late >>> p: D"]);
  expect(log[0]?.existed).toBe(false);
});

test("an open shadow root that arrives in later HTML is heard", async ({ page }) => {
  const log = await heard(
    page,
    `document.querySelector("#late div").shadowRoot.querySelector("p").textContent = "E"; undefined`,
    `{ const box = document.createElement("div"); box.id = "late"; document.body.append(box); box.setHTMLUnsafe('<div><template shadowrootmode="open"><p role="status"></p></template></div>'); }`,
  );
  expect(texts(log)).toEqual(["#late > div >>> p: E"]);
});

test("a region added and filled in one tick is one entry that came in filled", async ({ page }) => {
  const log = await heard(
    page,
    `{ const el = document.createElement("div"); el.id = "new"; el.setAttribute("role", "status"); document.body.append(el); el.append("F"); }`,
  );
  expect(texts(log)).toEqual(["#new: F"]);
  expect(log[0]).toMatchObject({ inserted: true, existed: false, replaced: false });
});

test("one region that left is replaced by one new region, not by two", async ({ page }) => {
  const add = (id: string) =>
    `document.body.insertAdjacentHTML("beforeend", '<div id="${id}" role="status">G</div>');`;
  const log = await heard(
    page,
    `document.querySelector("#polite").remove(); ${add("one")} ${add("two")} undefined`,
  );
  expect(log.map((one) => [one.target, one.replaced])).toEqual([
    ["#one", true],
    ["#two", false],
  ]);
});

test("a region an app mounts while a new page still loads came with that page", async ({
  page,
}) => {
  await page.route("**/slow.png", async (route) => {
    await new Promise((done) => setTimeout(done, 300));
    await route.fulfill({ status: 404 });
  });
  await page.route("**/app", (route) =>
    route.fulfill({
      contentType: "text/html; charset=utf-8",
      body: `<!doctype html><title>App</title><main><h1>App</h1><img src="/slow.png" alt=""></main><script>
        document.addEventListener("DOMContentLoaded", () => setTimeout(() => {
          document.body.insertAdjacentHTML("beforeend", '<div id="app" role="status"></div><div id="flash" role="status">Velkommen</div>');
        }, 50));</script>`,
    }),
  );
  await open(page, "/recorder");
  const { log } = await watch(
    page,
    async () => {
      await page.goto("/app");
      await page.evaluate(`document.querySelector("#app").textContent = "Klar"`);
    },
    { patience: QUIET_MS },
  );
  // What came filled with the page is no message.
  expect(texts(log)).toEqual(["#app: Klar"]);
  expect(log[0]?.existed).toBe(true);
});

test("aria-live=off inside a region is silent, and an alert in a toast container is one entry", async ({
  page,
}) => {
  const log = await heard(
    page,
    `document.querySelector("#quiet").textContent = "Stille"; document.querySelector("#toasts").insertAdjacentHTML("beforeend", '<div role="alert">Lagret</div>'); undefined`,
  );
  expect(texts(log)).toEqual(["#toasts: Lagret"]);
  expect(log[0]?.existed).toBe(true);
});

test("the text is what a screen reader gets: blocks apart, icons out, images by their alt", async ({
  page,
}) => {
  const log = await heard(
    page,
    `document.querySelector("#polite").innerHTML = '<p>Lagret</p><p><span aria-hidden="true">✓</span>12 <img alt="treff" src="data:,"></p><p hidden>Nei</p>'; undefined`,
  );
  expect(log.map((one) => one.text)).toEqual(["Lagret 12 treff"]);
});

test("ariaNotify() is recorded from the first inline script on, with its priority", async ({
  page,
}) => {
  await open(page, "/recorder");
  const first = await page.evaluate(() => globalThis.__wardA11yRecorder.since(0).log);
  expect(first.map((one) => one.text)).toEqual(["Fra første skript"]);
  const { log } = await watch(
    page,
    () => page.evaluate(`document.querySelector("h1").ariaNotify("Nå", { priority: "high" })`),
    { patience: QUIET_MS },
  );
  expect(log).toHaveLength(1);
  expect(log[0]).toMatchObject({ channel: "notify", politeness: "assertive", text: "Nå" });
});

test("the log keeps what came before a page load, and starts again after it", async ({ page }) => {
  await open(page, "/recorder");
  const { log, reloaded } = await watch(
    page,
    async () => {
      await page.evaluate(`document.querySelector("#polite").textContent = "Før"`);
      await page.waitForTimeout(150);
      await page.goto("/recorder?ny");
      await page.evaluate(`document.querySelector("#polite").textContent = "Etter"`);
    },
    { patience: QUIET_MS },
  );
  expect(reloaded).toBe(true);
  expect(texts(log)).toEqual(["#polite: Før", "document: Fra første skript", "#polite: Etter"]);
  expect(log.at(-1)?.existed).toBe(true);
});

test("nothing is lost while the page is busy and writes 40 messages", async ({ page }) => {
  const log = await heard(
    page,
    `(async () => { const el = document.querySelector("#polite"); for (let n = 0; n < 40; n++) { el.textContent = "m" + n; const until = performance.now() + 20; while (performance.now() < until); await new Promise((done) => setTimeout(done)); } })()`,
  );
  expect(log.map((one) => one.text)).toEqual(Array.from({ length: 40 }, (_, n) => `m${n}`));
});

test("the action's own error is the one that is thrown", async ({ page }) => {
  await open(page, "/recorder");
  const fail = watch(
    page,
    () => {
      throw new Error("Knappen finnes ikke");
    },
    { patience: QUIET_MS },
  );
  await expect(fail).rejects.toThrow("Knappen finnes ikke");
});

test("a helper before the first load says so", async ({ page }) => {
  await expect(watch(page, () => undefined, { patience: 0 })).rejects.toThrow(
    /no page is open yet/,
  );
});

test("a strict Content-Security-Policy does not stop the recorder", async ({ page }) => {
  await open(page, "/axe/csp.html");
  const { log } = await watch(page, () => page.evaluate(`document.ariaNotify("Hei")`), {
    patience: 0,
  });
  expect(log.map((one) => one.text)).toEqual(["Hei"]);
});

test("a modal that closes gives back a message that was there, and that is no entry", async ({
  page,
}) => {
  await open(page, "/recorder");
  await page.evaluate(() => {
    document.body.insertAdjacentHTML("beforeend", "<dialog>Dialog</dialog>");
    const polite = document.querySelector("#polite");
    if (polite) polite.textContent = "Før";
  });
  const { log } = await watch(
    page,
    () =>
      page.evaluate(async () => {
        const dialog = document.querySelector("dialog");
        dialog?.showModal();
        await new Promise((done) => setTimeout(done, 50));
        dialog?.close();
      }),
    { patience: QUIET_MS },
  );
  expect(texts(log)).toEqual([]);
});

test("a message written behind a modal is an entry that says it was hidden", async ({ page }) => {
  const log = await heard(
    page,
    `(async () => { const dialog = document.querySelector("dialog"); dialog.showModal(); document.querySelector("#polite").textContent = "Bak"; await new Promise((done) => setTimeout(done, 50)); dialog.close(); })()`,
    `document.body.insertAdjacentHTML("beforeend", "<dialog>Dialog</dialog>")`,
  );
  expect(log.map((one) => [one.text, one.hidden, one.exposed])).toEqual([
    ["Bak", true, false],
    ["Bak", true, true],
  ]);
});
````

New file `packages/a11y/e2e/scenario.ts`:

````ts
import type { Page } from "@playwright/test";
import type { CheckContext } from "../src/checks/types.ts";
import { installRecorder } from "../src/recorder.ts";

export const ctx: CheckContext = { where: "scenario", lang: "nb", theme: "dark", primary: true };

// Opens a fixture page the way the package's own test does: the recorder is
// in the context before the first load.
export async function open(page: Page, path: string): Promise<void> {
  await installRecorder(page.context());
  await page.goto(path);
}

export const press = (page: Page, selector: string) => (): Promise<void> =>
  page.locator(selector).click();

export const names = (findings: { rule: string; target: string }[]): string[] =>
  findings.map((found) => `${found.rule} ${found.target}`);
````

New file `packages/a11y/fixtures/site/recorder.html`:

````html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>Opptaker</title>
  </head>
  <body>
    <main><h1>Opptaker</h1></main>
    <div id="polite" role="status"></div>
    <div id="live" aria-live="polite"></div>
    <div id="off" role="status"><div id="quiet" aria-live="off"></div></div>
    <div id="toasts" aria-live="polite"></div>
    <div id="open-host"></div>
    <div id="closed-host"></div>
    <div id="declared"><template shadowrootmode="open"><div id="inner" role="status"></div></template></div>
    <iframe title="Ramme" srcdoc="<div role='status'></div>"></iframe>
    <script>
      // Runs before DOMContentLoaded, as a first inline script does.
      document.ariaNotify("Fra første skript");
      const root = (host, mode) => {
        const shadow = document.querySelector(host).attachShadow({ mode });
        shadow.innerHTML = '<div role="status"></div>';
        return shadow.querySelector("div");
      };
      window.openRegion = root("#open-host", "open");
      window.closedRegion = root("#closed-host", "closed");
    </script>
  </body>
</html>
````

- [ ] **Step 2: Run them to see them fail**

Run in `packages/a11y`: `npx playwright test recorder`
Expected: FAIL before any test runs, `Cannot find module` for `src/recorder.ts`.

- [ ] **Step 3: Write the recorder**

Patch `packages/a11y/src/inpage.ts`:

````diff
diff --git a/packages/a11y/src/inpage.ts b/packages/a11y/src/inpage.ts
index ed0bb0c..c6785bb 100644
--- a/packages/a11y/src/inpage.ts
+++ b/packages/a11y/src/inpage.ts
@@ -1203,12 +1203,16 @@ function pageHelpers(): PageHelpers {
   };
 }
 
+// Installs the helpers in the document it runs in, once. The recorder's init
+// script starts with it too.
+export const helpersSource = `globalThis.__wardA11y ??= (${pageHelpers.toString()})()`;
+
 // Evaluating a string goes through the debugger, not a script element, so a
 // strict Content-Security-Policy on the page does not block it. Through
 // readPage, so a client redirect that lands meanwhile installs them on the
 // page it landed on.
 export async function installPageHelpers(page: Page): Promise<void> {
-  await readPage(page, `globalThis.__wardA11y ??= (${pageHelpers.toString()})(), undefined`);
+  await readPage(page, `${helpersSource}, undefined`);
 }
 
 // Whether the page rendered a main with content, and how many elements could
````

New file `packages/a11y/src/recorder.ts`:

````ts
import { setTimeout as sleep } from "node:timers/promises";
import type { BrowserContext, Page } from "@playwright/test";
import { contextDestroyed, helpersSource } from "./inpage.ts";

// One announcement: a change in a live region that a screen reader would be
// told about, or a call to ariaNotify().
export interface Announcement {
  // The page's own clock: it goes up by one for every batch of changes, every
  // ariaNotify() call and every focus event.
  seq: number;
  channel: "region" | "notify";
  politeness: "polite" | "assertive";
  // selector() of the region, or of the element ariaNotify() was called on.
  target: string;
  // The region's whole text after the change, as a screen reader gets it.
  text: string;
  // The part the change added.
  added: string;
  // When the region appeared, 0 for one that came with the page.
  born: number;
  // The region held text before the first announcement it ever made.
  prefilled: boolean;
  // The region was hidden before or after the change.
  hidden: boolean;
  // The region is exposed after the change, so something can be read.
  exposed: boolean;
  // The region came into the page with its text already in it.
  inserted: boolean;
  // The region is a new node in the place of one that was removed.
  replaced: boolean;
  // role="alert", whatever aria-live says.
  alert: boolean;
  // Which of aria-atomic, aria-busy, aria-relevant and aria-live it sets.
  attributes: string[];
  atomic: boolean;
  // It holds something that takes focus.
  interactive: boolean;
}

// Where focus is, against a mark set earlier.
export interface FocusNow {
  // selector() of the focused element, "body" when nothing has focus.
  target: string;
  onBody: boolean;
  // Focus is on <body>, and an element had it at the mark or after it.
  lost: boolean;
  // An h1, or a heading with aria-level="1", has focus.
  onHeading: boolean;
  // Focus moved to where it is now after the mark.
  moved: boolean;
}

export interface PageRecorder {
  // Tells one document from the next: a page load starts a new recorder.
  doc: string;
  mark(): number;
  // What was announced after a mark; the clock at the page's load event, or
  // now while the page still loads; and the clock when a person's first click
  // or key after the mark came, or null.
  since(after: number): { loaded: number; began: number | null; log: Announcement[] };
  // Whether a person can see this text on the page now.
  shows(text: string): boolean;
  // Whether focus after the mark gives a person this text. "says": focus
  // moved to it, or into a dialog that holds it. "holds": it is in what has
  // focus, and nothing makes a screen reader read it: the button that was
  // clicked and changed its own words, or a container as large as a page.
  focusSays(after: number, text: string): "says" | "holds" | "no";
  focusNow(after: number): FocusNow;
  // The elements that had focus at the mark or got it later, oldest first.
  focusedSince(after: number): Element[];
  // Every element that matches, inside shadow roots too.
  find(selector: string): Element[];
  // Whether inner is outer or sits inside it, across shadow roots.
  holds(outer: Element, inner: Element | null): boolean;
}

declare global {
  var __wardA11yRecorder: PageRecorder;
}

// Runs inside the page, before any script of its own. It is sent as text, so
// it must not use anything from outside its own braces, except the page
// helpers, which the same init script installs first.
function pageRecorder(): PageRecorder {
  const { selector, deepFocus, visuallyHidden, offScreen, hostOf } = globalThis.__wardA11y;
  type Politeness = "polite" | "assertive";
  interface Region {
    born: number;
    replaced: boolean;
    politeness: Politeness;
    // It had text when it came with the page or became a region.
    startedFilled: boolean;
    // It came into the page as a filled node.
    inserted: boolean;
    announced: number;
    text: string;
    // Not drawn at all, or drawn and kept from a screen reader.
    gone: boolean;
    muted: boolean;
    // The text it had when it was last exposed.
    exposedText: string;
    // The text nodes and images in it that are not hidden.
    parts: Set<Node>;
    id: string;
    parent: Element | null;
  }

  const doc = `${performance.timeOrigin} ${Math.random()}`;
  let seq = 0;
  // The clock at the load event, null until then.
  let loaded: number | null = null;
  let ready = false;
  const log: Announcement[] = [];
  const regions = new Map<Element, Region>();
  // Regions that left the page and that no new one has taken the place of.
  let left: { seq: number; politeness: Politeness; id: string; parent: Element | null }[] = [];
  // Open modal dialogs, the one opened last at the end.
  let modals: Element[] = [];

  // --- The page as it is drawn, across shadow roots ---

  // Every root a script attached, closed ones too. A closed root in the HTML
  // itself (declarative) is in neither place and is not seen.
  const roots = new WeakMap<Element, ShadowRoot>();
  const rootOf = (el: Element): ShadowRoot | null => roots.get(el) ?? el.shadowRoot;

  function flatParent(node: Node): Element | null {
    const slot = node instanceof Element || node instanceof Text ? node.assignedSlot : null;
    if (slot) return slot;
    const up = node.parentNode;
    if (up instanceof ShadowRoot) return up.host;
    return up instanceof Element ? up : null;
  }

  function childrenOf(el: Element): Node[] {
    const root = rootOf(el);
    if (root) return [...root.childNodes];
    if (el instanceof HTMLSlotElement) {
      const assigned = el.assignedNodes({ flatten: true });
      if (assigned.length > 0) return assigned;
    }
    return [...el.childNodes];
  }

  // The element, what it holds and what is in every shadow root on the way.
  function everything(from: Element | Document | ShadowRoot): Element[] {
    const out: Element[] = from instanceof Element ? [from] : [];
    if (from instanceof Element) {
      const root = rootOf(from);
      if (root) out.push(...everything(root));
    }
    for (const el of from.querySelectorAll("*")) {
      out.push(el);
      const root = rootOf(el);
      if (root) out.push(...everything(root));
    }
    return out;
  }

  function holds(outer: Element, inner: Element | null): boolean {
    for (let up = inner; up; up = flatParent(up)) if (up === outer) return true;
    return false;
  }

  // selector() reads the document. An element inside a shadow root is named
  // by its host and its own path in the root.
  function nameOf(el: Element): string {
    const root = el.getRootNode();
    if (!(root instanceof ShadowRoot)) return selector(el);
    const path: string[] = [];
    for (let node: Element | null = el; node; node = node.parentElement) {
      if (node.id !== "") {
        path.unshift(`#${CSS.escape(node.id)}`);
        break;
      }
      const name = node.localName;
      const twins = [...(node.parentNode?.children ?? [])].filter((x) => x.localName === name);
      path.unshift(twins.length > 1 ? `${name}:nth-of-type(${twins.indexOf(node) + 1})` : name);
    }
    return `${selector(hostOf(el))} >>> ${path.join(" > ")}`;
  }

  // --- Live regions ---

  // An explicit aria-live decides over the role. Null: no live region. "off":
  // one that says nothing, and takes what is inside it out of an outer region.
  function liveOf(el: Element): Politeness | "off" | null {
    const explicit = (el.getAttribute("aria-live") ?? "").trim().toLowerCase();
    if (explicit === "polite" || explicit === "assertive" || explicit === "off") return explicit;
    switch (roleOf(el)) {
      case "alert":
        return "assertive";
      case "status":
      case "log":
        return "polite";
      case "timer":
      case "marquee":
        return "off";
      default:
        return null;
    }
  }
  function roleOf(el: Element): string {
    const role = (el.getAttribute("role") ?? "").trim().toLowerCase().split(/\s+/)[0] ?? "";
    return role === "" && el.localName === "output" ? "status" : role;
  }

  // The live region a node speaks through: itself or the nearest one above.
  function regionOf(node: Node | null): Element | null {
    for (let up = node instanceof Element ? node : node && flatParent(node); up; ) {
      const live = liveOf(up);
      if (live !== null) return live === "off" ? null : up;
      up = flatParent(up);
    }
    return null;
  }

  // What keeps a region from a screen reader. gone: display: none on it or
  // above it, or visibility: hidden. muted: aria-hidden or inert on it or
  // above it, or an open modal <dialog> it is not in, which makes the rest of
  // the page inert.
  function hiding(el: Element): { gone: boolean; muted: boolean } {
    let gone = getComputedStyle(el).visibility !== "visible";
    let muted = false;
    for (let up: Element | null = el; up; up = flatParent(up)) {
      if (up.matches('[aria-hidden="true"], [inert]')) muted = true;
      if (getComputedStyle(up).display === "none") gone = true;
    }
    const modal = modals.findLast((one) => one.isConnected && one.matches(":modal"));
    return { gone, muted: muted || (modal !== undefined && !holds(modal, el)) };
  }

  // The text a screen reader gets from a node: nothing that is hidden inside
  // it, the alt text of an image, and a space where a block starts or ends.
  // seen is false for a region under visibility: hidden, which its children
  // inherit: its text is read all the same, and the hidden flag tells.
  function spoken(node: Node, seen = true): string {
    if (node instanceof Text) return node.data;
    if (!(node instanceof Element)) return "";
    if (node.matches('[aria-hidden="true"], [inert], script, style, template')) return "";
    const { display, visibility } = getComputedStyle(node);
    if (display === "none" || (seen && visibility !== "visible")) return "";
    if (node instanceof HTMLImageElement) return ` ${node.alt} `;
    if (node instanceof HTMLBRElement) return " ";
    const inner = childrenOf(node)
      .map((child) => spoken(child, seen))
      .join("");
    return /^(?:inline|contents)/.test(display) ? inner : ` ${inner} `;
  }
  const tidy = (text: string): string => text.replace(/\s+/g, " ").trim();
  function textOf(region: Element): string {
    const seen = getComputedStyle(region).visibility === "visible";
    return tidy(
      childrenOf(region)
        .map((child) => spoken(child, seen))
        .join(""),
    );
  }

  // The text nodes and images a screen reader gets from a region, by the same
  // rules as spoken(). A node that is here now and was not before, and was
  // not written, was shown.
  function partsOf(region: Element): Set<Node> {
    const seen = getComputedStyle(region).visibility === "visible";
    const out = new Set<Node>();
    const collect = (node: Node): void => {
      if (spoken(node, seen).trim() === "") return;
      // A region inside this one speaks for itself.
      if (node instanceof Element && liveOf(node) !== null) return;
      if (node instanceof Element && !(node instanceof HTMLImageElement)) {
        childrenOf(node).forEach(collect);
      } else out.add(node);
    };
    childrenOf(region).forEach(collect);
    return out;
  }

  const INTERACTIVE =
    'a[href], button, input:not([type="hidden"]), select, textarea, summary, iframe, [tabindex]:not([tabindex="-1"]), [contenteditable=""], [contenteditable="true"]';

  function record(el: Element, region: Region, added: string, wasHidden: boolean): void {
    const explicit = el.getAttribute("aria-atomic");
    const role = roleOf(el);
    log.push({
      seq,
      channel: "region",
      politeness: region.politeness,
      target: nameOf(el),
      text: region.text,
      added,
      born: region.born,
      prefilled: region.startedFilled && region.announced === 0,
      hidden: wasHidden || region.gone || region.muted,
      exposed: !region.gone && !region.muted,
      inserted: region.inserted && region.announced === 0,
      replaced: region.replaced,
      alert: role === "alert",
      attributes: ["aria-atomic", "aria-busy", "aria-relevant", "aria-live"].filter((name) =>
        el.hasAttribute(name),
      ),
      // status and alert are atomic unless aria-atomic says otherwise.
      atomic: explicit === null ? role === "status" || role === "alert" : explicit === "true",
      interactive: everything(el).some((inner) => inner !== el && inner.matches(INTERACTIVE)),
    });
    region.announced++;
  }

  function register(el: Element, inserted: boolean): Region | null {
    const live = liveOf(el);
    if (live === null || live === "off") return null;
    const text = textOf(el);
    const parent = flatParent(el);
    // A new node takes the place of one that left in the same task, or one
    // that had its id or its parent. Any other new region is just new.
    const place = left.find(
      (one) =>
        one.politeness === live &&
        (one.seq === seq || (el.id !== "" && one.id === el.id) || one.parent === parent),
    );
    left = left.filter((one) => one !== place);
    const region: Region = {
      born: ready ? seq : 0,
      replaced: place !== undefined,
      id: el.id,
      parent,
      parts: partsOf(el),
      politeness: live,
      startedFilled: !inserted && text !== "",
      inserted: inserted && text !== "",
      announced: 0,
      text,
      ...hiding(el),
      exposedText: "",
    };
    if (!region.gone && !region.muted) region.exposedText = text;
    regions.set(el, region);
    return region;
  }

  // One batch of changes: everything the page did in one task, so a clear and
  // a write in the same tick arrive together and make one announcement.
  function batch(records: MutationRecord[]): void {
    if (!ready) return;
    seq++;
    for (const [el, region] of regions) {
      const live = liveOf(el);
      if (el.isConnected && live !== null && live !== "off") {
        region.politeness = live;
        continue;
      }
      regions.delete(el);
      const { politeness, id, parent } = region;
      if (!el.isConnected && !region.inserted) left.push({ seq, politeness, id, parent });
    }
    for (const { target, attributeName } of records) {
      if (attributeName !== "open" || !(target instanceof HTMLDialogElement)) continue;
      modals = modals.filter((one) => one !== target);
      if (target.open) modals.push(target);
    }

    // What was written, as the topmost nodes, by the region that says it.
    const written = new Map<Element, Set<Node>>();
    const write = (region: Element | null, node: Node): void => {
      if (region) written.set(region, (written.get(region) ?? new Set()).add(node));
    };
    const fresh = new Set<Element>();
    for (const change of records) {
      if (!change.target.isConnected) continue;
      if (change.type === "attributes") {
        const el = change.target as Element;
        const named = change.attributeName === "role" || change.attributeName === "aria-live";
        if (named && !regions.has(el)) register(el, false);
        continue;
      }
      if (change.type === "characterData") {
        write(regionOf(change.target), change.target);
        continue;
      }
      for (const node of change.addedNodes) {
        if (!node.isConnected) continue;
        const outer = regionOf(flatParent(node));
        // A region put inside a region that was there is a change in the
        // outer one, the way a toast container works.
        const known = outer !== null && regions.has(outer) && !fresh.has(outer);
        if (known) write(outer, node);
        if (!(node instanceof Element)) {
          if (!known) write(outer, node);
          continue;
        }
        for (const el of everything(node)) {
          adopt(el);
          if (regions.has(el)) continue;
          const region = register(el, true);
          if (!region) continue;
          fresh.add(el);
          if (known) region.inserted = false;
          else if (region.inserted) record(el, region, region.text, false);
        }
      }
    }

    for (const [el, region] of regions) {
      if (fresh.has(el)) continue;
      const before = { ...region };
      region.text = textOf(el);
      Object.assign(region, hiding(el));
      const exposed = !region.gone && !region.muted;
      if (exposed) region.exposedText = region.text;
      region.parts = partsOf(el);
      const wrote = [...(written.get(el) ?? [])];
      // Shown by a class, an attribute or a style sheet, wherever it changed.
      const shown = [...region.parts].filter((node) => !before.parts.has(node));
      const nodes = [...new Set([...wrote, ...shown])].filter(
        (node, _, all) => !all.some((other) => other !== node && other.contains(node)),
      );
      nodes.sort((a, b) =>
        a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1,
      );
      const seen = getComputedStyle(el).visibility === "visible";
      const added = tidy(nodes.map((node) => spoken(node, seen)).join(" "));
      if (region.text === "") continue;
      const wasHidden = before.gone || before.muted;
      if (added !== "") {
        record(el, region, added, wasHidden);
      } else if (exposed && (before.gone || (wasHidden && region.text !== before.exposedText))) {
        // It was filled while hidden, or it always was, and shows now. A
        // modal that closes gives back a text that was there before it
        // opened, and that is no message.
        record(el, region, region.text, true);
      }
    }
  }

  const observer = new MutationObserver(batch);
  const watch = (root: Document | ShadowRoot): void =>
    observer.observe(root, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: [
        "role",
        "aria-live",
        "aria-hidden",
        "inert",
        "hidden",
        "style",
        "class",
        "open",
      ],
    });

  // An open root that came in HTML and not through attachShadow().
  const adopt = (el: Element): void => {
    if (!el.shadowRoot || roots.has(el)) return;
    roots.set(el, el.shadowRoot);
    watch(el.shadowRoot);
  };
  const attachShadow = Element.prototype.attachShadow;
  Element.prototype.attachShadow = function (this: Element, init: ShadowRootInit): ShadowRoot {
    const root = attachShadow.call(this, init);
    roots.set(this, root);
    watch(root);
    return root;
  };

  // What the parser wrote is not an announcement, so the log starts when the
  // document is parsed. An open root in the HTML itself is found here.
  const start = (): void => {
    if (ready) return;
    for (const el of everything(document)) {
      adopt(el);
      if (el.matches("dialog:modal")) modals.push(el);
      register(el, false);
    }
    ready = true;
    watch(document);
  };
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start, { capture: true, once: true });
  } else {
    start();
  }
  // Regions an app mounts while the page loads came with the page.
  addEventListener(
    "load",
    () => {
      loaded = seq;
    },
    { once: true },
  );

  // ariaNotify() speaks with no live region. It runs first, so a call the
  // browser refuses is not recorded.
  for (const proto of [Element.prototype, Document.prototype]) {
    const original: unknown = Reflect.get(proto, "ariaNotify");
    if (typeof original !== "function") continue;
    Reflect.set(
      proto,
      "ariaNotify",
      function (this: Element | Document, text: string, options?: { priority?: string }) {
        original.call(this, text, options);
        seq++;
        const said = tidy(String(text));
        log.push({
          seq,
          channel: "notify",
          politeness: options?.priority === "high" ? "assertive" : "polite",
          target: this instanceof Element ? nameOf(this) : "document",
          text: said,
          added: said,
          born: 0,
          prefilled: false,
          hidden: false,
          exposed: true,
          inserted: false,
          replaced: false,
          alert: false,
          attributes: [],
          atomic: true,
          interactive: false,
        });
      },
    );
  }

  // --- Focus ---

  // held: it had focus already when a mark was set. clicked: the pointer put
  // focus there, on what the person pressed.
  const focused: { seq: number; el: Element; held: boolean; clicked: boolean }[] = [];
  // The clock at each click and key press of a person, or of the test.
  const inputs: number[] = [];
  let pressed: EventTarget[] = [];
  for (const type of ["pointerdown", "keydown"]) {
    addEventListener(
      type,
      (event) => {
        if (!event.isTrusted) return;
        inputs.push(seq);
        pressed = type === "pointerdown" ? event.composedPath() : [];
      },
      true,
    );
  }
  // The browser moves focus while the button is down. Focus a click handler
  // moves comes after it is up.
  addEventListener(
    "mouseup",
    () => {
      pressed = [];
    },
    true,
  );
  // What had focus at each mark, by the mark's clock.
  const marks = new Map<number, Element | null>();
  addEventListener(
    "focus",
    (event) => {
      const [el] = event.composedPath();
      if (!(el instanceof Element)) return;
      focused.push({ seq: ++seq, el, held: false, clicked: pressed.includes(el) });
    },
    true,
  );
  const focusedNow = (): Element | null => {
    const el = deepFocus();
    return el === document.body || el === document.documentElement ? null : el;
  };

  function mark(): number {
    batch(observer.takeRecords());
    const at = seq;
    const el = focusedNow();
    marks.set(at, el);
    if (el) focused.push({ seq: ++seq, el, held: true, clicked: false });
    return at;
  }

  const focusedSince = (after: number): Element[] =>
    focused.filter((one) => one.seq > after).map((one) => one.el);

  function focusNow(after: number): FocusNow {
    const el = focusedNow();
    return {
      target: el ? nameOf(el) : "body",
      onBody: el === null,
      lost: el === null && focusedSince(after).length > 0,
      onHeading: el?.matches('h1:not([role]), [role="heading"][aria-level="1"]') ?? false,
      moved: focused.some((one) => one.seq > after && !one.held && one.el === el),
    };
  }

  // --- Text on the page ---

  // The smallest elements whose text holds the words, and whether one of them
  // can be seen: rendered, painted, not visually hidden and not off screen.
  // White space is left out of the compare: two blocks have none between them
  // in the text of the page, and a person sees a line break.
  const bare = (text: string): string => text.replace(/\s+/g, "");
  function shows(text: string): boolean {
    const words = bare(text);
    const has = (el: Element): boolean => bare(contentOf(el)).includes(words);
    const visible = (el: Element): boolean =>
      el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
      !visuallyHidden(el) &&
      !offScreen(el);
    const search = (el: Element): boolean => {
      const inner = childrenOf(el).filter((node): node is Element => node instanceof Element);
      const holding = inner.filter(has);
      return holding.length > 0 ? holding.some(search) : visible(el);
    };
    return document.body !== null && has(document.body) && search(document.body);
  }
  // textContent, with what the shadow roots inside hold.
  function contentOf(node: Node): string {
    if (node instanceof Text) return node.data;
    if (!(node instanceof Element) || node.matches("script, style, template")) return "";
    return childrenOf(node).map(contentOf).join("");
  }

  // More than this many characters is a page or a section, and not a message.
  const MESSAGE = 300;
  function focusSays(after: number, text: string): "says" | "holds" | "no" {
    const el = focusedNow();
    if (!el) return "no";
    const before = marks.get(after) ?? null;
    const move = focused.findLast((one) => one.seq > after && !one.held && one.el === el);
    // A dialog reads its name and text when focus comes into it from outside.
    const dialog = el.closest('dialog, [role="dialog"], [role="alertdialog"]');
    const entered = move && dialog && !holds(dialog, before) && !move.clicked;
    if (entered && textOf(dialog).includes(text)) return "says";
    // What names or describes an element is read with it, also when hidden.
    const ids = ["aria-labelledby", "aria-describedby", "aria-errormessage"].flatMap((name) =>
      (el.getAttribute(name) ?? "").split(/\s+/),
    );
    const named = [
      el.getAttribute("aria-label") ?? "",
      ...ids.map((id) => (id === "" ? "" : (document.getElementById(id)?.textContent ?? ""))),
    ];
    const own = textOf(el);
    if (![own, ...named.map(tidy)].some((one) => one.includes(text))) return "no";
    return move && !move.clicked && own.length <= MESSAGE ? "says" : "holds";
  }

  return {
    doc,
    mark,
    since: (after) => {
      // A change no observed attribute shows, such as data-state or a style
      // sheet, is found by reading the regions again.
      batch(observer.takeRecords());
      return {
        loaded: loaded ?? seq,
        began: inputs.find((at) => at >= after) ?? null,
        log: log.filter((one) => one.seq > after),
      };
    },
    shows,
    focusSays,
    focusNow,
    focusedSince,
    find: (css) => everything(document).filter((el) => el.matches(css)),
    holds,
  };
}

// Goes into every document the context opens, before any script of the page:
// the helpers first, since the recorder names regions with their selector().
// The main frame only: what an iframe announces is not tested.
export async function installRecorder(context: BrowserContext): Promise<void> {
  await context.addInitScript(
    `if (globalThis === globalThis.top) { ${helpersSource}; globalThis.__wardA11yRecorder ??= (${pageRecorder.toString()})(); }`,
  );
}

// Where a helper started: the document it started in and the page's clock.
export interface Mark {
  doc: string;
  seq: number;
}

export async function setMark(page: Page): Promise<Mark> {
  const mark = await page.evaluate(() => {
    const recorder = globalThis.__wardA11yRecorder as PageRecorder | undefined;
    return recorder ? { doc: recorder.doc, seq: recorder.mark() } : null;
  });
  if (mark) return mark;
  throw new Error(
    "ward-a11y: no page is open yet. Load one before the helper: await page.goto(a11y.route(...)).",
  );
}

// True when the page is another document than the one the mark was set in.
export async function reloadedSince(page: Page, mark: Mark): Promise<boolean> {
  await page.waitForLoadState("domcontentloaded");
  return page.evaluate((doc) => globalThis.__wardA11yRecorder.doc !== doc, mark.doc);
}

export const focusNow = (page: Page, mark: Mark): Promise<FocusNow> =>
  page.evaluate((after) => globalThis.__wardA11yRecorder.focusNow(after), mark.seq);

export const POLL_MS = 50;
// How long the watch goes on after a match, or after the action when nothing
// is expected.
export const QUIET_MS = 500;
// The same as Playwright's own expect.
export const PATIENCE_MS = 5000;

// Asks every 50 ms until the answer is not null, or gives null when the time
// is up. It always asks once. An answer that a page load cut off is asked for
// again.
export async function poll<T>(timeout: number, ask: () => Promise<T | null>): Promise<T | null> {
  const deadline = Date.now() + timeout;
  for (;;) {
    try {
      const answer = await ask();
      if (answer !== null) return answer;
    } catch (error) {
      if (!contextDestroyed(error)) throw error;
    }
    if (Date.now() >= deadline) return null;
    await sleep(POLL_MS);
  }
}

// Whether an announcement says this text: the region's whole text, or in a
// region that is not atomic the part that was added, which is what a screen
// reader reads there. A second toast in a stack is only the added part.
export const says = (one: Announcement, text: string): boolean =>
  one.text === text || (!one.atomic && one.added === text);

export interface Heard extends Announcement {
  // The region was in the page when the watch started.
  existed: boolean;
}

export interface Watched {
  mark: Mark;
  log: Heard[];
  // The action loaded a new document.
  reloaded: boolean;
  // The text could be seen on the page before the action, and after it.
  shownBefore: boolean;
  shown: boolean;
}

// Runs the action and reads the page's log every 50 ms while it runs and
// after it, so nothing that comes late or goes away is missed. With a text,
// it ends 500 ms after the later of the first match and the end of the
// action, or when nothing matched for `patience` ms after the action. With no
// text it ends `patience` ms after the action.
export async function watch(
  page: Page,
  action: () => unknown,
  { text, patience }: { text?: string; patience: number },
): Promise<Watched> {
  const mark = await setMark(page);
  const out: Watched = { mark, log: [], reloaded: false, shownBefore: false, shown: false };
  const read = (after: number) =>
    page.evaluate(
      ({ from, words }) => {
        const recorder = globalThis.__wardA11yRecorder;
        const shows = words !== null && recorder.shows(words);
        return { doc: recorder.doc, ...recorder.since(from), shows };
      },
      { from: after, words: out.shown ? null : (text ?? null) },
    );
  out.shownBefore = (await read(mark.seq)).shows;

  let ended = Number.POSITIVE_INFINITY;
  let failure: { error: unknown } | undefined;
  // It never rejects, so an error from the action is thrown once, below.
  const running = (async () => action())().then(
    () => {
      ended = Date.now();
    },
    (error: unknown) => {
      failure = { error };
    },
  );

  let doc = mark.doc;
  // The last clock value read, what was heard in this document, and what the
  // documents before it left behind.
  let cursor = mark.seq;
  let log: Announcement[] = [];
  const earlier: Heard[] = [];
  let began: number | null = null;
  let start = mark.seq;
  // A region counts as there before the action when it was there at the first
  // click or key: a page may still be rendering when the helper starts, and
  // the click waits for it. In a new document it counts when the page had
  // loaded, and a region that came filled before that came with the page.
  const settled = (): Heard[] => [
    ...earlier,
    ...log
      .filter((one) => !(out.reloaded && one.inserted && one.seq <= start))
      .map((one) => ({ ...one, existed: one.born <= start })),
  ];
  let matched = Number.POSITIVE_INFINITY;
  for (;;) {
    try {
      const got = await read(cursor);
      if (got.doc !== doc) {
        // The new document's log is read from its start on the next turn.
        earlier.push(...settled());
        log = [];
        doc = got.doc;
        out.reloaded = true;
        cursor = 0;
        continue;
      }
      began ??= got.began;
      start = out.reloaded ? got.loaded : (began ?? mark.seq);
      for (const one of got.log) {
        cursor = Math.max(cursor, one.seq);
        log.push(one);
      }
      if (text !== undefined && settled().some((one) => says(one, text))) {
        matched = Math.min(matched, Date.now());
      }
      out.shown ||= got.shows;
    } catch (error) {
      if (!contextDestroyed(error)) {
        await Promise.race([running, sleep(POLL_MS)]);
        throw failure ? failure.error : error;
      }
    }
    if (failure) throw failure.error;
    const until = Number.isFinite(matched) ? Math.max(matched, ended) + QUIET_MS : ended + patience;
    if (Date.now() >= until) return { ...out, log: settled() };
    await sleep(POLL_MS);
  }
}
````

- [ ] **Step 4: Run them to see them pass**

Run in `packages/a11y`: `npx playwright test recorder && npm run lint && npm run typecheck && npm test`
Expected: `28 passed`, then lint and types clean, unit 215.

- [ ] **Step 5: Commit**

```bash
git add packages/a11y/src/recorder.ts packages/a11y/src/inpage.ts packages/a11y/e2e/scenario.ts packages/a11y/e2e/recorder.spec.ts packages/a11y/fixtures/site/recorder.html
git commit -m "Record live regions and ariaNotify() from the first script on"
```

---

### Task 3: Announcements and focus on the body

**Files:**
- Create: `packages/a11y/src/checks/announce.ts`, `packages/a11y/src/checks/focusEnd.ts`, `packages/a11y/test/announce.test.ts`, `packages/a11y/e2e/announce.spec.ts`, the pages under `packages/a11y/fixtures/site/announce/` and `packages/a11y/fixtures/site/focus/on-body/`
- Modify: `packages/a11y/src/rules.ts`, `packages/a11y/test/keyboard.test.ts`

**Interfaces:**
- Consumes: `watch`, `says`, `focusNow`, `Heard`, `Watched`, `Mark`, `PATIENCE_MS`, `QUIET_MS` from Task 2.
- Produces, from `src/checks/announce.ts`: `interface AnnouncementOptions { assertive?: boolean; timeout?: number }`, `expectAnnouncement(page, ctx, expected: string, action, options?): Promise<Finding[]>`, `expectNoAnnouncement(page, ctx, action): Promise<Finding[]>`, and the pure `announcementFindings(outcome, text, where, options?)` and `unexpectedFindings(log, where)`.
- Produces, from `src/checks/focusEnd.ts`: `onBody(where, when): Finding`, `focusLost(page, where, mark): Promise<Finding[]>`.
- Produces, from `src/rules.ts`: the `announce/*` rules, `focus/on-body`, and `SCENARIO_RULES`, the ids only a scenario reports. Tasks 4 to 6 add ids, and the list picks them up by itself.

One cause gives one finding. An alert that comes in filled is `announce/alert-injected` and not also late. A region that was replaced is `announce/region-hidden` and not also late. A hidden region does not count next to one that was heard.

- [ ] **Step 1: Write the failing tests**

New file `packages/a11y/test/announce.test.ts`:

````ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { announcementFindings, type Outcome, unexpectedFindings } from "../src/checks/announce.ts";
import type { Heard } from "../src/recorder.ts";

const heard = (over: Partial<Heard> = {}): Heard => ({
  seq: 1,
  channel: "region",
  politeness: "polite",
  target: "#status",
  text: "Lagret",
  added: "Lagret",
  born: 0,
  prefilled: false,
  hidden: false,
  exposed: true,
  inserted: false,
  replaced: false,
  alert: false,
  attributes: [],
  atomic: true,
  interactive: false,
  existed: true,
  ...over,
});
const outcome = (over: Partial<Outcome> = {}): Outcome => ({
  log: [],
  reloaded: false,
  shown: false,
  shownBefore: false,
  focus: "no",
  ...over,
});
const rules = (over: Partial<Outcome>, text = "Lagret"): string[] =>
  announcementFindings(outcome(over), text, "saves").map((found) => `${found.label} ${found.rule}`);

test("announce/missing is the WCAG label only for text the action brought to an open page", () => {
  assert.deepEqual(rules({ shown: true }), ["wcag announce/missing"]);
  assert.deepEqual(rules({ shown: true, shownBefore: true }), ["house announce/silent"]);
  assert.deepEqual(rules({ shown: true, reloaded: true }), ["house announce/silent"]);
  assert.deepEqual(rules({}), ["house announce/silent"]);
  // Something was read out in other words, or the text is in what has focus:
  // a page can conform to 4.1.3 and do that.
  const other = [heard({ text: "Filteret ble lagret" })];
  assert.deepEqual(rules({ shown: true, log: other }), ["house announce/silent"]);
  assert.deepEqual(rules({ shown: true, focus: "holds" }), ["house announce/silent"]);
});

test("a message that takes the focus needs no announcement", () => {
  assert.deepEqual(rules({ shown: true, focus: "says" }), []);
});

test("a message that was announced with more in it is never the WCAG label", () => {
  const log = [heard({ text: "Lagret. 12 treff" })];
  assert.deepEqual(rules({ log, shown: true }), ["house announce/silent"]);
});

test("a hidden region does not count next to one that is heard", () => {
  const hidden = heard({ target: "#old", hidden: true, exposed: false });
  assert.deepEqual(rules({ log: [hidden, heard()] }), []);
  assert.deepEqual(rules({ log: [hidden] }), ["house announce/region-hidden"]);
});

test("a region and ariaNotify() with the same text are two announcements", () => {
  const log = [heard(), heard({ channel: "notify", target: "document" })];
  const [found] = announcementFindings(outcome({ log }), "Lagret", "saves");
  assert.equal(found?.rule, "announce/repeated");
  assert.match(found?.message ?? "", /2 times, by #status and document/);
});

test("one cause is one finding: an injected alert is not late, and a replaced region is not late", () => {
  const born = { existed: false, born: 3 };
  assert.deepEqual(rules({ log: [heard({ ...born, alert: true, inserted: true })] }), [
    "warning announce/alert-injected",
  ]);
  assert.deepEqual(rules({ log: [heard({ ...born, replaced: true })] }), [
    "house announce/region-hidden",
  ]);
  assert.deepEqual(rules({ log: [heard(born)] }), ["house announce/region-late"]);
});

test("150 characters pass and 151 fail, counted as a person counts them", () => {
  const long = (count: number) => {
    const text = "🙂".repeat(count);
    return rules({ log: [heard({ text, added: text })] }, text);
  };
  assert.deepEqual(long(150), []);
  assert.deepEqual(long(151), ["house announce/too-long"]);
});

test("a message holds the page's text on one line", () => {
  const log = [heard({ text: "x\n::error::spoofed" })];
  const [silent] = announcementFindings(outcome({ log }), "Lagret", "saves");
  const [unexpected] = unexpectedFindings(log, "saves");
  for (const found of [silent, unexpected]) {
    assert.ok(found);
    assert.doesNotMatch(found.message, /\n/);
  }
});

test("announce/unexpected is one finding per region, and leaves out what stayed hidden", () => {
  const found = unexpectedFindings(
    [heard(), heard({ text: "Igjen" }), heard({ target: "#x", exposed: false })],
    "opens",
  );
  assert.deepEqual(
    found.map((one) => one.target),
    ["#status"],
  );
  assert.match(found[0]?.message ?? "", /2 announcements .*"Lagret", "Igjen"/);
});
````

Patch `packages/a11y/test/keyboard.test.ts`:

````diff
diff --git a/packages/a11y/test/keyboard.test.ts b/packages/a11y/test/keyboard.test.ts
index 033ee1d..0f2093d 100644
--- a/packages/a11y/test/keyboard.test.ts
+++ b/packages/a11y/test/keyboard.test.ts
@@ -14,7 +14,7 @@ import {
 } from "../src/checks/keyboard.ts";
 import type { CheckContext } from "../src/checks/types.ts";
 import type { Box } from "../src/inpage.ts";
-import { finding, RULES, RunError } from "../src/rules.ts";
+import { finding, RULES, RunError, SCENARIO_RULES } from "../src/rules.ts";
 
 const box = (x: number, y: number, width = 100, height = 20): Box => ({ x, y, width, height });
 
@@ -152,7 +152,9 @@ test("the keyboard group runs the walk, the compare and the obscured read in eve
 });
 
 test("the keyboard group runs every keyboard and focus rule there is in the primary theme", () => {
-  const all = Object.keys(RULES).filter((rule) => /^(keyboard|focus)\//.test(rule));
+  const all = Object.keys(RULES).filter(
+    (rule) => /^(keyboard|focus)\//.test(rule) && !SCENARIO_RULES.includes(rule),
+  );
   assert.deepEqual([...keyboardRules(ctx(true))].sort(), all.sort());
 });
 
````

New file `packages/a11y/e2e/announce.spec.ts`:

````ts
import { expect, test } from "@playwright/test";
import {
  type AnnouncementOptions,
  expectAnnouncement,
  expectNoAnnouncement,
} from "../src/checks/announce.ts";
import { ctx, names, open, press } from "./scenario.ts";

const soon: AnnouncementOptions = { timeout: 600 };
const loud: AnnouncementOptions = { ...soon, assertive: true };
interface Page {
  rule: string;
  page: string;
  text?: string;
  options?: AnnouncementOptions;
  target?: string;
}
const go = "#go";

// Each page fails with exactly its rule, on the element the finding names.
const FAIL: Page[] = [
  { rule: "announce/missing", page: "fail", target: "body" },
  { rule: "announce/missing", page: "in-dialog", target: "body" },
  { rule: "announce/silent", page: "fail", target: "body" },
  { rule: "announce/silent", page: "button-text", text: "Kopiert", target: "body" },
  { rule: "announce/silent", page: "container", target: "body" },
  { rule: "announce/repeated", page: "fail" },
  { rule: "announce/region-late", page: "fail", target: "body > div" },
  { rule: "announce/region-late", page: "filled", target: "body > div" },
  { rule: "announce/region-prefilled", page: "fail" },
  { rule: "announce/region-hidden", page: "fail" },
  { rule: "announce/region-hidden", page: "stays" },
  { rule: "announce/region-hidden", page: "replaced", target: "#box > div" },
  { rule: "announce/rich-content", page: "fail", text: "Lagret Angre" },
  { rule: "announce/too-long", page: "fail", text: "a".repeat(151) },
  { rule: "announce/assertive", page: "fail" },
  { rule: "announce/alert-injected", page: "fail", options: loud, target: "#alert" },
  { rule: "announce/aria-extras", page: "fail" },
  { rule: "announce/alert-plus-live", page: "fail", options: loud },
  { rule: "announce/partial", page: "fail", text: "Filter lagret" },
];
for (const { rule, page: name, text = "Lagret", options = soon, target = "#status" } of FAIL) {
  test(`${rule}/${name} fails with exactly that rule`, async ({ page }) => {
    await open(page, `/${rule}/${name}`);
    const found = await expectAnnouncement(page, ctx, text, press(page, go), options);
    expect(names(found)).toEqual([`${rule} ${target}`]);
  });
}

const PASS: Page[] = [
  { rule: "announce/missing", page: "pass" },
  { rule: "announce/missing", page: "focus" },
  { rule: "announce/missing", page: "opens-dialog" },
  { rule: "announce/silent", page: "pass" },
  { rule: "announce/repeated", page: "pass" },
  { rule: "announce/region-late", page: "pass" },
  { rule: "announce/region-prefilled", page: "pass" },
  { rule: "announce/region-hidden", page: "pass" },
  { rule: "announce/rich-content", page: "pass" },
  { rule: "announce/too-long", page: "pass", text: "a".repeat(150) },
  { rule: "announce/assertive", page: "pass" },
  { rule: "announce/assertive", page: "fail", options: loud },
  { rule: "announce/alert-injected", page: "pass", options: loud },
  { rule: "announce/aria-extras", page: "pass" },
  { rule: "announce/alert-plus-live", page: "pass", options: loud },
  { rule: "announce/partial", page: "pass", text: "Filter lagret" },
];
for (const { rule, page: name, text = "Lagret", options = soon } of PASS) {
  const how = options.assertive ? " as an assertive message" : "";
  test(`${rule}/${name} passes${how}`, async ({ page }) => {
    await open(page, `/${rule}/${name}`);
    expect(await expectAnnouncement(page, ctx, text, press(page, go), options)).toEqual([]);
  });
}

test("a message in the dialog a user is in already is not moved to by Tab", async ({ page }) => {
  await open(page, "/announce/missing/in-dialog");
  const byKey = async (): Promise<void> => {
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
  };
  const found = await expectAnnouncement(page, ctx, "Lagret", byKey, soon);
  expect(names(found)).toEqual(["announce/missing body"]);
});

test("a region outside an open modal dialog is hidden", async ({ page }) => {
  await open(page, "/announce/region-hidden/modal");
  await page.locator("#open").click();
  const found = await expectAnnouncement(page, ctx, "Lagret", press(page, go), soon);
  expect(names(found)).toEqual(["announce/region-hidden #status"]);
});

test("a longer message is my rule and never the WCAG label", async ({ page }) => {
  await open(page, "/announce/silent/longer");
  const [found] = await expectAnnouncement(page, ctx, "Lagret", press(page, go), soon);
  expect(found).toMatchObject({ rule: "announce/silent", label: "house", target: "#status" });
  expect(found?.message).toContain('"Lagret. 12 treff" was announced');
});

test("text only a screen reader could find is not text the page shows", async ({ page }) => {
  await open(page, "/announce/missing/fail");
  await page.addStyleTag({ content: "#note { position: absolute; clip-path: inset(50%); }" });
  const found = await expectAnnouncement(page, ctx, "Lagret", press(page, go), soon);
  expect(names(found)).toEqual(["announce/silent body"]);
});

test("text that comes with a new page is my rule and never the WCAG label", async ({ page }) => {
  await open(page, "/announce/missing/reload");
  const [found] = await expectAnnouncement(page, ctx, "Lagret", press(page, go), soon);
  expect(found).toMatchObject({ rule: "announce/silent", label: "house" });
  expect(found?.message).toContain("loaded a new page");
});

test("the second message in a region is judged as a first one is not", async ({ page }) => {
  await open(page, "/announce/missing/pass");
  expect(await expectAnnouncement(page, ctx, "Lagret", press(page, go), soon)).toEqual([]);
  const second = () =>
    page.evaluate(() => {
      const status = document.querySelector("#status");
      if (status) status.textContent = "Slettet";
    });
  expect(await expectAnnouncement(page, ctx, "Slettet", second, soon)).toEqual([]);
});

test("the second toast in a stack is what a screen reader reads there: the added part", async ({
  page,
}) => {
  await open(page, "/recorder");
  const toast = (text: string) => () =>
    page.evaluate((words) => {
      const item = document.createElement("p");
      item.textContent = words;
      document.querySelector("#toasts")?.append(item);
    }, text);
  expect(await expectAnnouncement(page, ctx, "Lagret", toast("Lagret"), soon)).toEqual([]);
  expect(await expectAnnouncement(page, ctx, "Slettet", toast("Slettet"), soon)).toEqual([]);
});

test("announce/unexpected fails on a message from an action that needs none", async ({ page }) => {
  await open(page, "/announce/unexpected/fail");
  const found = await expectNoAnnouncement(page, ctx, press(page, go));
  expect(names(found)).toEqual(["announce/unexpected #status"]);
  expect(found[0]?.rule).toBe("announce/unexpected");
  expect(found[0]?.message).toContain('"Åpnet"');
});

test("announce/unexpected passes a toggle, a class change and a cleared region", async ({
  page,
}) => {
  await open(page, "/announce/unexpected/pass");
  await expect(page.locator("#status")).toHaveText("Lastet");
  expect(await expectNoAnnouncement(page, ctx, press(page, go))).toEqual([]);
});

test("focus/on-body fails when the button with focus removes itself", async ({ page }) => {
  await open(page, "/focus/on-body/fail");
  const found = await expectAnnouncement(page, ctx, "Slettet", press(page, go), soon);
  expect(names(found)).toEqual(["focus/on-body body"]);
  expect(found[0]?.rule).toBe("focus/on-body");
});

test("focus/on-body passes when focus moves on, and when nothing ever had it", async ({ page }) => {
  await open(page, "/focus/on-body/pass");
  expect(await expectNoAnnouncement(page, ctx, () => undefined)).toEqual([]);
  expect(await expectAnnouncement(page, ctx, "Slettet", press(page, go), soon)).toEqual([]);
});
````

New file `packages/a11y/fixtures/site/announce/alert-injected/fail.html`:

````html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>Filter</title>
  </head>
  <body>
    <main><h1>Filter</h1><button id="go" type="button">Lagre</button></main>
    <script>
      document.querySelector("#go").addEventListener("click", () => {
        document.body.insertAdjacentHTML("beforeend", '<div id="alert" role="alert">Lagret</div>');
      });
    </script>
  </body>
</html>
````

New file `packages/a11y/fixtures/site/announce/alert-injected/pass.html`:

````html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>Filter</title>
  </head>
  <body>
    <main><h1>Filter</h1><button id="go" type="button">Lagre</button></main>
    <div id="status" role="alert"></div>
    <script>
      const status = document.querySelector("#status");
      document.querySelector("#go").addEventListener("click", () => {
        status.textContent = "Lagret";
      });
    </script>
  </body>
</html>
````

New file `packages/a11y/fixtures/site/announce/alert-plus-live/fail.html`:

````html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>Filter</title>
  </head>
  <body>
    <main><h1>Filter</h1><button id="go" type="button">Lagre</button></main>
    <div id="status" role="alert" aria-live="assertive"></div>
    <script>
      const status = document.querySelector("#status");
      document.querySelector("#go").addEventListener("click", () => {
        status.textContent = "Lagret";
      });
    </script>
  </body>
</html>
````

New file `packages/a11y/fixtures/site/announce/alert-plus-live/pass.html`:

````html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>Filter</title>
  </head>
  <body>
    <main><h1>Filter</h1><button id="go" type="button">Lagre</button></main>
    <div id="status" role="alert"></div>
    <script>
      const status = document.querySelector("#status");
      document.querySelector("#go").addEventListener("click", () => {
        status.textContent = "Lagret";
      });
    </script>
  </body>
</html>
````

New file `packages/a11y/fixtures/site/announce/aria-extras/fail.html`:

````html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>Filter</title>
  </head>
  <body>
    <main><h1>Filter</h1><button id="go" type="button">Lagre</button></main>
    <div id="status" role="status" aria-atomic="true"></div>
    <script>
      const status = document.querySelector("#status");
      document.querySelector("#go").addEventListener("click", () => {
        status.textContent = "Lagret";
      });
    </script>
  </body>
</html>
````

New file `packages/a11y/fixtures/site/announce/aria-extras/pass.html`:

````html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>Filter</title>
  </head>
  <body>
    <main><h1>Filter</h1><button id="go" type="button">Lagre</button></main>
    <output id="status"></output>
    <script>
      const status = document.querySelector("#status");
      document.querySelector("#go").addEventListener("click", () => {
        status.textContent = "Lagret";
      });
    </script>
  </body>
</html>
````

New file `packages/a11y/fixtures/site/announce/assertive/fail.html`:

````html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>Filter</title>
  </head>
  <body>
    <main><h1>Filter</h1><button id="go" type="button">Lagre</button></main>
    <div id="status" aria-live="assertive"></div>
    <script>
      const status = document.querySelector("#status");
      document.querySelector("#go").addEventListener("click", () => {
        status.textContent = "Lagret";
      });
    </script>
  </body>
</html>
````

New file `packages/a11y/fixtures/site/announce/assertive/pass.html`:

````html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>Filter</title>
  </head>
  <body>
    <main><h1>Filter</h1><button id="go" type="button">Lagre</button></main>
    <div id="status" aria-live="polite"></div>
    <script>
      const status = document.querySelector("#status");
      document.querySelector("#go").addEventListener("click", () => {
        status.textContent = "Lagret";
      });
    </script>
  </body>
</html>
````

New file `packages/a11y/fixtures/site/announce/missing/fail.html`:

````html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>Filter</title>
  </head>
  <body>
    <main><h1>Filter</h1><button id="go" type="button">Lagre</button></main>
    <p id="note"></p>
    <script>
      document.querySelector("#go").addEventListener("click", () => {
        document.querySelector("#note").textContent = "Lagret";
      });
    </script>
  </body>
</html>
````

New file `packages/a11y/fixtures/site/announce/missing/focus.html`:

````html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>Filter</title>
  </head>
  <body>
    <main><h1>Filter</h1><button id="go" type="button">Lagre</button></main>
    <p id="note" tabindex="-1"></p>
    <script>
      document.querySelector("#go").addEventListener("click", () => {
        const note = document.querySelector("#note");
        note.textContent = "Lagret";
        note.focus();
      });
    </script>
  </body>
</html>
````

New file `packages/a11y/fixtures/site/announce/missing/in-dialog.html`:

````html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>Filter</title>
  </head>
  <body>
    <main><h1>Filter</h1><button type="button">Åpne</button></main>
    <dialog aria-label="Lagre filter"><input aria-label="Navn"> <button id="go" type="button">Lagre</button><p id="note"></p></dialog>
    <script>
      document.querySelector("dialog").showModal();
      document.querySelector("#go").addEventListener("click", () => {
        document.querySelector("#note").textContent = "Lagret";
      });
    </script>
  </body>
</html>
````

New file `packages/a11y/fixtures/site/announce/missing/opens-dialog.html`:

````html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>Filter</title>
  </head>
  <body>
    <main><h1>Filter</h1><button id="go" type="button">Lagre</button></main>
    <dialog aria-label="Kvittering"><p>Lagret</p><button type="button">OK</button></dialog>
    <script>
      document.querySelector("#go").addEventListener("click", () => {
        document.querySelector("dialog").showModal();
      });
    </script>
  </body>
</html>
````

New file `packages/a11y/fixtures/site/announce/missing/pass.html`:

````html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>Filter</title>
  </head>
  <body>
    <main><h1>Filter</h1><button id="go" type="button">Lagre</button></main>
    <div id="status" role="status"></div>
    <script>
      const status = document.querySelector("#status");
      document.querySelector("#go").addEventListener("click", () => {
        status.textContent = "Lagret";
      });
    </script>
  </body>
</html>
````

New file `packages/a11y/fixtures/site/announce/missing/reload.html`:

````html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>Filter</title>
  </head>
  <body>
    <main><h1>Filter</h1><p id="note"></p><button id="go" type="button">Lagre</button></main>
    <script>
      if (location.search !== "") document.querySelector("#note").textContent = "Lagret";
      document.querySelector("#go").addEventListener("click", () => {
        location.search = "?lagret";
      });
    </script>
  </body>
</html>
````

New file `packages/a11y/fixtures/site/announce/partial/fail.html`:

````html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>Filter</title>
  </head>
  <body>
    <main><h1>Filter</h1><button id="go" type="button">Lagre</button></main>
    <div id="status" aria-live="polite"></div>
    <script>
      const status = document.querySelector("#status");
      document.querySelector("#go").addEventListener("click", () => {
        status.append("Filter ");
        setTimeout(() => status.append("lagret"), 50);
      });
    </script>
  </body>
</html>
````

New file `packages/a11y/fixtures/site/announce/partial/pass.html`:

````html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>Filter</title>
  </head>
  <body>
    <main><h1>Filter</h1><button id="go" type="button">Lagre</button></main>
    <div id="status" aria-live="polite"></div>
    <script>
      const status = document.querySelector("#status");
      document.querySelector("#go").addEventListener("click", () => {
        status.textContent = "Lagrer";
        setTimeout(() => {
          status.textContent = "";
          status.textContent = "Filter lagret";
        }, 50);
      });
    </script>
  </body>
</html>
````

New file `packages/a11y/fixtures/site/announce/region-hidden/fail.html`:

````html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>Filter</title>
  </head>
  <body>
    <main><h1>Filter</h1><button id="go" type="button">Lagre</button></main>
    <div id="status" role="status" hidden></div>
    <script>
      const status = document.querySelector("#status");
      document.querySelector("#go").addEventListener("click", () => {
        status.textContent = "Lagret";
        status.hidden = false;
      });
    </script>
  </body>
</html>
````

New file `packages/a11y/fixtures/site/announce/region-hidden/modal.html`:

````html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>Filter</title>
  </head>
  <body>
    <main><h1>Filter</h1><button id="open" type="button">Åpne</button></main>
    <dialog aria-label="Lagre filter"><button id="go" type="button">Lagre</button></dialog>
    <div id="status" role="status"></div>
    <script>
      document.querySelector("#open").addEventListener("click", () => {
        document.querySelector("dialog").showModal();
      });
      document.querySelector("#go").addEventListener("click", () => {
        document.querySelector("#status").textContent = "Lagret";
      });
    </script>
  </body>
</html>
````

New file `packages/a11y/fixtures/site/announce/region-hidden/pass.html`:

````html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>Filter</title>
    <style>.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }</style>
  </head>
  <body>
    <main><h1>Filter</h1><button id="go" type="button">Lagre</button></main>
    <div id="status" role="status" class="sr-only"></div>
    <script>
      const status = document.querySelector("#status");
      document.querySelector("#go").addEventListener("click", () => {
        status.textContent = "Lagret";
      });
    </script>
  </body>
</html>
````

New file `packages/a11y/fixtures/site/announce/region-hidden/replaced.html`:

````html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>Filter</title>
  </head>
  <body>
    <main><h1>Filter</h1><button id="go" type="button">Lagre</button></main>
    <div id="box"><div role="status"></div></div>
    <script>
      const status = document.querySelector("#status");
      document.querySelector("#go").addEventListener("click", () => {
        document.querySelector("#box").innerHTML = '<div role="status">Lagret</div>';
      });
    </script>
  </body>
</html>
````

New file `packages/a11y/fixtures/site/announce/region-hidden/stays.html`:

````html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>Filter</title>
  </head>
  <body>
    <main><h1>Filter</h1><button id="go" type="button">Lagre</button></main>
    <div aria-hidden="true"><div id="status" role="status"></div></div>
    <script>
      const status = document.querySelector("#status");
      document.querySelector("#go").addEventListener("click", () => {
        status.textContent = "Lagret";
      });
    </script>
  </body>
</html>
````

New file `packages/a11y/fixtures/site/announce/region-late/fail.html`:

````html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>Filter</title>
  </head>
  <body>
    <main><h1>Filter</h1><button id="go" type="button">Lagre</button></main>
    <script>
      const status = document.querySelector("#status");
      document.querySelector("#go").addEventListener("click", () => {
        const region = document.createElement("div");
        region.setAttribute("role", "status");
        document.body.append(region);
        setTimeout(() => {
          region.textContent = "Lagret";
        }, 100);
      });
    </script>
  </body>
</html>
````

New file `packages/a11y/fixtures/site/announce/region-late/filled.html`:

````html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>Filter</title>
  </head>
  <body>
    <main><h1>Filter</h1><button id="go" type="button">Lagre</button></main>
    <script>
      const status = document.querySelector("#status");
      document.querySelector("#go").addEventListener("click", () => {
        document.body.insertAdjacentHTML("beforeend", '<div role="status">Lagret</div>');
      });
    </script>
  </body>
</html>
````

New file `packages/a11y/fixtures/site/announce/region-late/pass.html`:

````html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>Filter</title>
  </head>
  <body>
    <main><h1>Filter</h1><button id="go" type="button">Lagre</button></main>
    <div id="status" role="status"></div>
    <script>
      const status = document.querySelector("#status");
      document.querySelector("#go").addEventListener("click", () => {
        setTimeout(() => {
          status.textContent = "Lagret";
        }, 150);
      });
    </script>
  </body>
</html>
````

New file `packages/a11y/fixtures/site/announce/region-prefilled/fail.html`:

````html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>Filter</title>
  </head>
  <body>
    <main><h1>Filter</h1><button id="go" type="button">Lagre</button></main>
    <div id="status" role="status">Ikke lagret</div>
    <script>
      const status = document.querySelector("#status");
      document.querySelector("#go").addEventListener("click", () => {
        status.textContent = "Lagret";
      });
    </script>
  </body>
</html>
````

New file `packages/a11y/fixtures/site/announce/region-prefilled/pass.html`:

````html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>Filter</title>
  </head>
  <body>
    <main><h1>Filter</h1><button id="go" type="button">Lagre</button></main>
    <div id="status" role="status">
    </div>
    <script>
      const status = document.querySelector("#status");
      document.querySelector("#go").addEventListener("click", () => {
        status.textContent = "Lagret";
      });
    </script>
  </body>
</html>
````

New file `packages/a11y/fixtures/site/announce/repeated/fail.html`:

````html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>Filter</title>
  </head>
  <body>
    <main><h1>Filter</h1><button id="go" type="button">Lagre</button></main>
    <div id="status" role="status"></div>
    <script>
      const status = document.querySelector("#status");
      document.querySelector("#go").addEventListener("click", () => {
        status.textContent = "Lagret";
        setTimeout(() => {
          status.textContent = "Lagret";
        }, 200);
      });
    </script>
  </body>
</html>
````

New file `packages/a11y/fixtures/site/announce/repeated/pass.html`:

````html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>Filter</title>
  </head>
  <body>
    <main><h1>Filter</h1><button id="go" type="button">Lagre</button></main>
    <div id="status" role="status"></div>
    <script>
      const status = document.querySelector("#status");
      document.querySelector("#go").addEventListener("click", () => {
        status.textContent = "Lagret";
        status.textContent = "";
        status.textContent = "Lagret";
        setTimeout(() => {
          status.textContent = "";
        }, 100);
      });
    </script>
  </body>
</html>
````

New file `packages/a11y/fixtures/site/announce/rich-content/fail.html`:

````html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>Filter</title>
  </head>
  <body>
    <main><h1>Filter</h1><button id="go" type="button">Lagre</button></main>
    <div id="status" role="status"></div>
    <script>
      const status = document.querySelector("#status");
      document.querySelector("#go").addEventListener("click", () => {
        status.innerHTML = 'Lagret <button type="button">Angre</button>';
      });
    </script>
  </body>
</html>
````

New file `packages/a11y/fixtures/site/announce/rich-content/pass.html`:

````html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>Filter</title>
  </head>
  <body>
    <main><h1>Filter</h1><button id="go" type="button">Lagre</button></main>
    <div id="status" role="status"></div>
    <script>
      const status = document.querySelector("#status");
      document.querySelector("#go").addEventListener("click", () => {
        status.innerHTML = '<strong>Lagret</strong><span aria-hidden="true"> ✓</span>';
      });
    </script>
  </body>
</html>
````

New file `packages/a11y/fixtures/site/announce/silent/button-text.html`:

````html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>Filter</title>
  </head>
  <body>
    <main><h1>Filter</h1><button id="go" type="button">Kopier</button></main>
    <script>
      const go = document.querySelector("#go");
      go.addEventListener("click", () => {
        go.textContent = "Kopiert";
      });
    </script>
  </body>
</html>
````

New file `packages/a11y/fixtures/site/announce/silent/container.html`:

````html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>Filter</title>
  </head>
  <body>
    <main tabindex="-1"><h1>Filter</h1><button id="go" type="button">Lagre</button><p id="note"></p><p>Mer tekst om filteret. Mer tekst om filteret. Mer tekst om filteret. Mer tekst om filteret. Mer tekst om filteret. Mer tekst om filteret. Mer tekst om filteret. Mer tekst om filteret. Mer tekst om filteret. Mer tekst om filteret. Mer tekst om filteret. Mer tekst om filteret. Mer tekst om filteret. Mer tekst om filteret. Mer tekst om filteret. Mer tekst om filteret. </p></main>
    <script>
      document.querySelector("#go").addEventListener("click", () => {
        document.querySelector("#note").textContent = "Lagret";
        document.querySelector("main").focus();
      });
    </script>
  </body>
</html>
````

New file `packages/a11y/fixtures/site/announce/silent/fail.html`:

````html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>Filter</title>
  </head>
  <body>
    <main><h1>Filter</h1><button id="go" type="button">Lagre</button></main>
    <div id="status" role="status"></div>
    <script>
      document.querySelector("#go").addEventListener("click", () => {
        document.title = "Lagret";
      });
    </script>
  </body>
</html>
````

New file `packages/a11y/fixtures/site/announce/silent/longer.html`:

````html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>Filter</title>
  </head>
  <body>
    <main><h1>Filter</h1><button id="go" type="button">Lagre</button></main>
    <div id="status" role="status"></div>
    <script>
      const status = document.querySelector("#status");
      document.querySelector("#go").addEventListener("click", () => {
        status.textContent = "Lagret. 12 treff";
      });
    </script>
  </body>
</html>
````

New file `packages/a11y/fixtures/site/announce/silent/pass.html`:

````html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>Filter</title>
  </head>
  <body>
    <main><h1>Filter</h1><button id="go" type="button">Lagre</button></main>
    <div id="status" role="status"></div>
    <script>
      document.querySelector("#go").addEventListener("click", () => {
        document.querySelector("#go").ariaNotify("Lagret");
      });
    </script>
  </body>
</html>
````

New file `packages/a11y/fixtures/site/announce/too-long/fail.html`:

````html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>Filter</title>
  </head>
  <body>
    <main><h1>Filter</h1><button id="go" type="button">Lagre</button></main>
    <div id="status" role="status"></div>
    <script>
      const status = document.querySelector("#status");
      document.querySelector("#go").addEventListener("click", () => {
        status.textContent = "a".repeat(151);
      });
    </script>
  </body>
</html>
````

New file `packages/a11y/fixtures/site/announce/too-long/pass.html`:

````html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>Filter</title>
  </head>
  <body>
    <main><h1>Filter</h1><button id="go" type="button">Lagre</button></main>
    <div id="status" role="status"></div>
    <script>
      const status = document.querySelector("#status");
      document.querySelector("#go").addEventListener("click", () => {
        status.textContent = "a".repeat(150);
      });
    </script>
  </body>
</html>
````

New file `packages/a11y/fixtures/site/announce/unexpected/fail.html`:

````html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>Filter</title>
  </head>
  <body>
    <main><h1>Filter</h1><button id="go" type="button">Lagre</button></main>
    <div id="status" role="status"></div>
    <script>
      const status = document.querySelector("#status");
      document.querySelector("#go").addEventListener("click", () => {
        status.textContent = "Åpnet";
      });
    </script>
  </body>
</html>
````

New file `packages/a11y/fixtures/site/announce/unexpected/pass.html`:

````html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>Filter</title>
  </head>
  <body>
    <main><h1>Filter</h1><button id="go" type="button" aria-expanded="false">Vis mer</button><p id="more" hidden>Mer tekst.</p></main>
    <div id="status" role="status"></div>
    <script>
      const go = document.querySelector("#go");
      const status = document.querySelector("#status");
      addEventListener("load", () => {
        setTimeout(() => {
          status.textContent = "Lastet";
        }, 0);
      });
      // A class on a filled region is no announcement, and neither is clearing it.
      go.addEventListener("click", () => {
        go.setAttribute("aria-expanded", "true");
        document.querySelector("#more").hidden = false;
        status.className = "seen";
        setTimeout(() => {
          status.textContent = "";
        }, 50);
      });
    </script>
  </body>
</html>
````

New file `packages/a11y/fixtures/site/focus/on-body/fail.html`:

````html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>Filter</title>
  </head>
  <body>
    <main><h1>Filter</h1><button id="go" type="button">Slett</button></main>
    <div id="status" role="status"></div>
    <script>
      const go = document.querySelector("#go");
      go.addEventListener("click", () => {
        go.remove();
        document.querySelector("#status").textContent = "Slettet";
      });
    </script>
  </body>
</html>
````

New file `packages/a11y/fixtures/site/focus/on-body/pass.html`:

````html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>Filter</title>
  </head>
  <body>
    <main><h1 tabindex="-1">Filter</h1><button id="go" type="button">Slett</button></main>
    <div id="status" role="status"></div>
    <script>
      const go = document.querySelector("#go");
      go.addEventListener("click", () => {
        document.querySelector("h1").focus();
        go.remove();
        document.querySelector("#status").textContent = "Slettet";
      });
    </script>
  </body>
</html>
````

- [ ] **Step 2: Run them to see them fail**

Run in `packages/a11y`: `npx playwright test announce; npm test`
Expected: both FAIL on a module that is not there, `src/checks/announce.ts`. `test/keyboard.test.ts` fails on the missing export `SCENARIO_RULES`, and the meta-test on fixture folders with no rule.

- [ ] **Step 3: Write the rules and the checks**

New file `packages/a11y/src/checks/announce.ts`:

````ts
import type { Page } from "@playwright/test";
import { type Heard, PATIENCE_MS, QUIET_MS, says, type Watched, watch } from "../recorder.ts";
import { type Finding, finding, oneLine, plural, type RuleId } from "../rules.ts";
import { focusLost } from "./focusEnd.ts";
import type { CheckContext } from "./types.ts";

export interface AnnouncementOptions {
  // The message must interrupt: role="alert" or aria-live="assertive" is meant.
  assertive?: boolean;
  // How long to wait for the message after the action, in ms.
  timeout?: number;
}

// My own limit, with no WCAG source: a message is one short sentence.
const LONGEST = 150;

export const tidy = (text: string): string => text.replace(/\s+/g, " ").trim();
// A quote in a message: the page's text on one line, cut where it gets long.
const quote = (text: string): string => {
  const line = oneLine(text);
  return `"${line.length > LONGEST + 10 ? `${line.slice(0, LONGEST)}...` : line}"`;
};

export interface Outcome extends Pick<Watched, "log" | "reloaded" | "shown" | "shownBefore"> {
  // Whether focus gives a person the text (PageRecorder.focusSays).
  focus: "says" | "holds" | "no";
}

// Pure: what one watched action means for the text the scenario expects.
export function announcementFindings(
  outcome: Outcome,
  text: string,
  where: string,
  { assertive = false }: AnnouncementOptions = {},
): Finding[] {
  const matches = outcome.log.filter((one) => says(one, text));
  if (matches.length === 0) return unannounced(outcome, text, where);

  // A change in a region nobody can hear does not count next to one that is heard.
  const heard = matches.filter((one) => one.exposed);
  const judged = heard.length > 0 ? heard : matches;
  const out = new Map<string, Finding>();
  const add = (rule: RuleId, target: string, message: string): void => {
    const key = `${rule}\n${target}`;
    if (!out.has(key)) out.set(key, finding(rule, where, target, message));
  };

  const [first] = judged;
  if (heard.length > 1 && first) {
    const places = [...new Set(heard.map((one) => one.target))];
    add(
      "announce/repeated",
      first.target,
      `${quote(text)} was announced ${heard.length} times, by ${places.join(" and ")}.`,
    );
  }
  if (first && [...text].length > LONGEST) {
    add(
      "announce/too-long",
      first.target,
      `The message is ${[...text].length} characters. A message is at most ${LONGEST}.`,
    );
  }
  for (const one of judged) {
    if (one.politeness === "assertive" && !assertive) {
      add(
        "announce/assertive",
        one.target,
        `${quote(text)} interrupts what is being read. Make it polite, or pass { assertive: true } when it must interrupt.`,
      );
    }
    if (one.channel === "region") regionFindings(one, text, add);
  }
  return [...out.values()];
}

function regionFindings(
  one: Heard,
  text: string,
  add: (rule: RuleId, target: string, message: string) => void,
): void {
  // One cause, one finding: an alert that came in filled did not exist before
  // either, and a replaced region is a new node.
  if (one.alert && one.inserted) {
    add(
      "announce/alert-injected",
      one.target,
      "This alert came into the page with its text already in it. Most screen readers read that, and an empty region that was there from the start is safer.",
    );
  } else if (!one.existed && one.replaced) {
    add(
      "announce/region-hidden",
      one.target,
      "The live region was replaced by a new node, and a screen reader listens to the old one. Keep one node and change the text in it.",
    );
  } else if (!one.existed) {
    add(
      "announce/region-late",
      one.target,
      "The live region did not exist before the action, so many screen readers say nothing. Render it empty from the start.",
    );
  }
  if (one.hidden) {
    add(
      "announce/region-hidden",
      one.target,
      "The live region was hidden (display: none, visibility, inert, aria-hidden, or outside an open modal dialog) when its text changed. Keep it exposed and change only the text.",
    );
  }
  if (one.prefilled) {
    add(
      "announce/region-prefilled",
      one.target,
      "The live region already held text before its first message. It must be empty when the page loads.",
    );
  }
  if (one.interactive) {
    add(
      "announce/rich-content",
      one.target,
      "The live region holds something that takes focus. A screen reader reads it as flat text, so move the control out.",
    );
  }
  const extras = one.attributes.filter((name) => name !== "aria-live");
  if (extras.length > 0) {
    add(
      "announce/aria-extras",
      one.target,
      `The live region sets ${extras.join(" and ")}, which screen readers support unevenly. It is judged by the default behavior.`,
    );
  }
  if (one.alert && one.attributes.includes("aria-live")) {
    add(
      "announce/alert-plus-live",
      one.target,
      'role="alert" together with aria-live is read twice by VoiceOver on iOS. Keep the role alone.',
    );
  }
  if (!one.atomic && one.added !== text) {
    add(
      "announce/partial",
      one.target,
      `The change added ${quote(one.added)}, and the region is not atomic, so a screen reader may read only that. Clear the region and write the whole message once, or use role="status".`,
    );
  }
}

// No announcement matched. WCAG 4.1.3 is about a status message the page
// shows: text that came with the action, in the same document, with focus
// elsewhere. Everything else is my own rule that an action is heard.
function unannounced(outcome: Outcome, text: string, where: string): Finding[] {
  if (outcome.focus === "says") return [];
  const others = [...new Set(outcome.log.map((one) => one.text))].map(quote);
  const near = outcome.log.find((one) => one.text.includes(text));
  if (near) {
    return [
      finding(
        "announce/silent",
        where,
        near.target,
        `${quote(near.text)} was announced, and the scenario expects ${quote(text)}. Write the whole message in the scenario.`,
      ),
    ];
  }
  const heard = others.length > 0 ? ` It announced ${others.join(", ")}.` : "";
  if (outcome.shown && outcome.reloaded) {
    return [
      finding(
        "announce/silent",
        where,
        "body",
        `The action loaded a new page that shows ${quote(text)}, and text that comes with a page is not announced. Move focus to the message.${heard}`,
      ),
    ];
  }
  // Something was read out, in other words, so the status may be exposed.
  const other = outcome.log.some((one) => one.exposed);
  if (outcome.shown && !outcome.shownBefore && !other && outcome.focus === "no") {
    return [
      finding(
        "announce/missing",
        where,
        "body",
        `The page shows ${quote(text)} after the action, and no live region or ariaNotify() call announced it.${heard}`,
      ),
    ];
  }
  const seen =
    outcome.focus === "holds"
      ? "is in the element that has focus, which a screen reader does not read again"
      : outcome.shownBefore
        ? "was on the page before the action"
        : outcome.shown
          ? "shows on the page"
          : "is not on the page";
  return [
    finding(
      "announce/silent",
      where,
      "body",
      `${quote(text)} was not announced, and it ${seen}.${heard}`,
    ),
  ];
}

// Pure: every announcement during an action that should make none, one
// finding per region.
export function unexpectedFindings(log: readonly Heard[], where: string): Finding[] {
  const byTarget = new Map<string, Heard[]>();
  for (const one of log.filter((entry) => entry.exposed)) {
    byTarget.set(one.target, [...(byTarget.get(one.target) ?? []), one]);
  }
  return [...byTarget].map(([target, all]) =>
    finding(
      "announce/unexpected",
      where,
      target,
      `${plural(all.length, "announcement")} came from an action that should make none: ${all.map((one) => quote(one.text)).join(", ")}.`,
    ),
  );
}

export async function expectAnnouncement(
  page: Page,
  ctx: CheckContext,
  expected: string,
  action: () => unknown,
  options: AnnouncementOptions = {},
): Promise<Finding[]> {
  const text = tidy(expected);
  if (text === "")
    throw new Error("ward-a11y: a11y.expectAnnouncement() needs the text to expect.");
  const seen = await watch(page, action, { text, patience: options.timeout ?? PATIENCE_MS });
  const focus = await page.evaluate(
    ([after, words]) => globalThis.__wardA11yRecorder.focusSays(after, words),
    [seen.mark.seq, text] as const,
  );
  return [
    ...announcementFindings({ ...seen, focus }, text, ctx.where, options),
    ...(seen.reloaded ? [] : await focusLost(page, ctx.where, seen.mark)),
  ];
}

export async function expectNoAnnouncement(
  page: Page,
  ctx: CheckContext,
  action: () => unknown,
): Promise<Finding[]> {
  const seen = await watch(page, action, { patience: QUIET_MS });
  return [
    ...unexpectedFindings(seen.log, ctx.where),
    ...(seen.reloaded ? [] : await focusLost(page, ctx.where, seen.mark)),
  ];
}
````

New file `packages/a11y/src/checks/focusEnd.ts`:

````ts
import type { Page } from "@playwright/test";
import { focusNow, type Mark } from "../recorder.ts";
import { type Finding, finding } from "../rules.ts";

export const onBody = (where: string, when: string): Finding =>
  finding(
    "focus/on-body",
    where,
    "body",
    `Focus was on <body> ${when}, so a keyboard user starts again from the top of the page.`,
  );

// The finding every helper ends with when an element had focus and the page
// lost it: a button that removes itself, a menu that closes under it. Focus
// that was on <body> all along is not lost, as on a page that just loaded.
export async function focusLost(page: Page, where: string, mark: Mark): Promise<Finding[]> {
  const focus = await focusNow(page, mark);
  return focus.lost ? [onBody(where, "when the step ended")] : [];
}
````

Patch `packages/a11y/src/rules.ts`:

````diff
diff --git a/packages/a11y/src/rules.ts b/packages/a11y/src/rules.ts
index 163f993..bf39331 100644
--- a/packages/a11y/src/rules.ts
+++ b/packages/a11y/src/rules.ts
@@ -101,6 +101,49 @@ export const RULES = {
     label: "house",
     title: "No focused element is partly covered by fixed or sticky content",
   },
+  "focus/on-body": { label: "house", title: "Focus is on an element when a scenario step ends" },
+  "announce/missing": {
+    label: "wcag",
+    criterion: "4.1.3",
+    title: "A status message the page shows is announced",
+  },
+  "announce/silent": { label: "house", title: "Every action has an audible result" },
+  "announce/unexpected": {
+    label: "house",
+    title: "Nothing is announced that is no status message",
+  },
+  "announce/repeated": { label: "house", title: "A message is announced once" },
+  "announce/region-late": { label: "house", title: "A live region is there before it is used" },
+  "announce/region-prefilled": {
+    label: "house",
+    title: "A live region is empty before its first message",
+  },
+  "announce/region-hidden": {
+    label: "house",
+    title: "A live region is exposed, and the same node, when its message comes",
+  },
+  "announce/rich-content": { label: "house", title: "A live region holds text only" },
+  "announce/too-long": { label: "house", title: "A message is at most 150 characters" },
+  "announce/assertive": {
+    label: "house",
+    title: "Only a message that must interrupt is assertive",
+  },
+  "announce/alert-injected": {
+    label: "warning",
+    title: "An alert comes into the page with its text already in it",
+  },
+  "announce/aria-extras": {
+    label: "warning",
+    title: "A live region uses aria-atomic, aria-busy or aria-relevant",
+  },
+  "announce/alert-plus-live": {
+    label: "warning",
+    title: 'role="alert" and aria-live sit on one element',
+  },
+  "announce/partial": {
+    label: "warning",
+    title: "A screen reader may read only the part of the message that changed",
+  },
 } as const satisfies Record<string, RuleDef>;
 
 export type RuleId = keyof typeof RULES;
@@ -167,3 +210,12 @@ export function oneLine(text: string): string {
 // Rules that need every route, so they are decided after the run and not by
 // one route test.
 export const WHOLE_RUN_RULES: readonly string[] = ["structure/title-duplicate"];
+
+// Rules only a scenario's helpers report. A route test never runs them, so a
+// baseline entry that lists one on a route covers nothing.
+export const SCENARIO_RULES: readonly string[] = Object.keys(RULES).filter(
+  (rule) =>
+    /^(?:announce|dialog|route)\//.test(rule) ||
+    rule.startsWith("forms/error-") ||
+    rule === "focus/on-body",
+);
````

- [ ] **Step 4: Run them to see them pass**

Run in `packages/a11y`: `npx playwright test announce && npm run lint && npm run typecheck && npm test`
Expected: `46 passed`, then lint and types clean, unit 224 (215 + 9).

- [ ] **Step 5: Commit**

```bash
git add packages/a11y/src/checks/announce.ts packages/a11y/src/checks/focusEnd.ts packages/a11y/src/rules.ts packages/a11y/test/announce.test.ts packages/a11y/test/keyboard.test.ts packages/a11y/e2e/announce.spec.ts packages/a11y/fixtures/site/announce packages/a11y/fixtures/site/focus/on-body
git commit -m "Judge what an action announces, and focus that ends on the body"
```

---

### Task 4: `audit()` and `expectRouteChange()`

**Files:**
- Create: `packages/a11y/src/checks/audit.ts`, `packages/a11y/src/checks/routeChange.ts`, `packages/a11y/e2e/steps.spec.ts`, the pages under `packages/a11y/fixtures/site/route/focus/`
- Modify: `packages/a11y/src/checks/layout.ts`, `packages/a11y/src/rules.ts`, `packages/a11y/test/layout.test.ts`

**Interfaces:**
- Consumes: `checkAxe(page, ctx, { include })`, `undersizedTargets(page)`, `settle(page)`, `focusLost`, `onBody`, `setMark`, `focusNow`, `poll`, `reloadedSince`, `PATIENCE_MS`.
- Produces: `audit(page, ctx, scope?: string | Locator): Promise<Finding[]>`; `interface WaitOptions { timeout?: number }` and `expectRouteChange(page, ctx, action, options?): Promise<Finding[]>` from `src/checks/routeChange.ts`; the rule `route/focus`.
- Changes: `undersizedTargets(page, scope?: string)` keeps only targets inside the element the selector finds. `targetFindings(where, sizes: Array<[size: string, Target[]]>)` takes any number of sizes, so `audit()` names the width it measured at.

- [ ] **Step 1: Write the failing tests**

Patch `packages/a11y/test/layout.test.ts`:

````diff
diff --git a/packages/a11y/test/layout.test.ts b/packages/a11y/test/layout.test.ts
index 8518e81..0187a52 100644
--- a/packages/a11y/test/layout.test.ts
+++ b/packages/a11y/test/layout.test.ts
@@ -118,11 +118,10 @@ test("content that only starts to scroll under the override is not lost", () =>
 });
 
 test("a target too small at both widths is one finding that names both sizes", () => {
-  const findings = targetFindings(
-    "/",
-    [{ target: "#add", width: 32, height: 32 }],
-    [{ target: "#add", width: 32, height: 32 }],
-  );
+  const findings = targetFindings("/", [
+    ["320 px", [{ target: "#add", width: 32, height: 32 }]],
+    ["1280 px", [{ target: "#add", width: 32, height: 32 }]],
+  ]);
   assert.deepEqual(
     findings.map((found) => [found.rule, found.label, found.target]),
     [["layout/target-44", "house", "#add"]],
@@ -134,16 +133,20 @@ test("a target too small at both widths is one finding that names both sizes", (
 });
 
 test("a target too small at 320 px only names 320 px only", () => {
-  const findings = targetFindings("/", [{ target: "#grow", width: 32, height: 32 }], []);
+  const findings = targetFindings("/", [["320 px", [{ target: "#grow", width: 32, height: 32 }]]]);
   assert.equal(findings.length, 1);
   assert.match(findings[0]?.message ?? "", /at 320 px\./);
   assert.doesNotMatch(findings[0]?.message ?? "", /1280/);
 });
 
 test("a target size is given to one decimal, so a 43.6 px button never reads as 44 px", () => {
-  const findings = targetFindings("/", [{ target: "#almost", width: 43.6, height: 43.62 }], []);
+  const findings = targetFindings("/", [
+    ["320 px", [{ target: "#almost", width: 43.6, height: 43.62 }]],
+  ]);
   assert.match(findings[0]?.message ?? "", /It measures 43\.6 × 43\.6 px at 320 px\./);
-  const close = targetFindings("/", [{ target: "#almost", width: 43.96, height: 120 }], []);
+  const close = targetFindings("/", [
+    ["320 px", [{ target: "#almost", width: 43.96, height: 120 }]],
+  ]);
   assert.match(close[0]?.message ?? "", /It measures 43\.9 × 120 px at 320 px\./);
 });
 
````

New file `packages/a11y/e2e/steps.spec.ts`:

````ts
import { expect, test } from "@playwright/test";
import { audit } from "../src/checks/audit.ts";
import { expectRouteChange } from "../src/checks/routeChange.ts";
import { ctx, names, open, press } from "./scenario.ts";

const soon = { timeout: 600 };

test("route/focus fails when focus lands on a container", async ({ page }) => {
  await open(page, "/route/focus/fail");
  const found = await expectRouteChange(page, ctx, press(page, "a"), soon);
  expect(names(found)).toEqual(["route/focus body > main"]);
  expect(found[0]?.rule).toBe("route/focus");
});

test("route/focus passes when focus lands on the new h1 a moment later", async ({ page }) => {
  await open(page, "/route/focus/pass");
  expect(await expectRouteChange(page, ctx, press(page, "a"), soon)).toEqual([]);
});

test("route/focus fails when the h1 that had focus is only given a new text", async ({ page }) => {
  await open(page, "/route/focus/kept");
  await page.locator("h1").focus();
  const found = await expectRouteChange(page, ctx, () => page.keyboard.press("Enter"), soon);
  expect(names(found)).toEqual(["route/focus body > main > h1"]);
  expect(found[0]?.message).toContain("kept it");
});

test("a full page load is not judged, and the log says so", async ({ page }) => {
  await open(page, "/route/focus/pass");
  const lines: string[] = [];
  const log = console.log;
  console.log = (line: string) => lines.push(line);
  try {
    const found = await expectRouteChange(page, ctx, () => page.goto("/route/focus/load"), soon);
    expect(found).toEqual([]);
  } finally {
    console.log = log;
  }
  expect(lines.join("\n")).toContain("loaded a new page, so its focus was not judged");
});

test("a URL that never changes is an error", async ({ page }) => {
  await open(page, "/route/focus/pass");
  await expect(expectRouteChange(page, ctx, () => undefined, soon)).rejects.toThrow(
    /the URL is still/,
  );
});

test("audit() runs axe and the 44 px targets on the page as it is, or on one element", async ({
  page,
}) => {
  await open(page, "/layout/target-44/fail");
  const all = await audit(page, ctx);
  const small = all.filter((one) => one.rule === "layout/target-44");
  expect(all.some((one) => one.rule === "axe/target-size")).toBe(true);
  expect(small[0]?.message).toContain("px at 1280 px");
  expect(await audit(page, ctx, "h1")).toEqual([]);
  const target = small[0]?.target ?? "";
  const scoped = await audit(page, ctx, page.locator(target));
  expect(scoped.map((one) => one.target)).toContain(target);
  expect(scoped.every((one) => one.target.startsWith(target))).toBe(true);
});

test("audit() waits for a panel that fades and grows in", async ({ page }) => {
  await open(page, "/focus/on-body/pass");
  await page.evaluate(() => {
    document.head.insertAdjacentHTML(
      "beforeend",
      "<style>@keyframes in { from { opacity: 0.1; transform: scale(0.2); } } #go { min-width: 44px; min-height: 44px; animation: in 400ms; }</style>",
    );
  });
  expect(await audit(page, ctx)).toEqual([]);
});

test("audit() reports focus the page lost since it loaded, and not a page nobody touched", async ({
  page,
}) => {
  await open(page, "/focus/on-body/fail");
  expect(names(await audit(page, ctx, "h1"))).toEqual([]);
  await page.locator("#go").click();
  expect(names(await audit(page, ctx, "h1"))).toEqual(["focus/on-body body"]);
});

test("audit() with a scope that matches nothing is an error", async ({ page }) => {
  await open(page, "/focus/on-body/fail");
  page.setDefaultTimeout(300);
  await expect(audit(page, ctx, "#nothing")).rejects.toThrow(/Timeout/);
});
````

New file `packages/a11y/fixtures/site/route/focus/fail.html`:

````html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>Filter</title>
  </head>
  <body>
    <nav><a href="/about">Om</a></nav>
    <main tabindex="-1"><h1>Forside</h1></main>
    <script>
      const show = (path) => {
        document.querySelector("main").innerHTML = '<h1 tabindex="-1">Om</h1><p>Tekst.</p>';
        history.pushState(null, "", path);
        document.querySelector("main").focus();
      };
      document.querySelector("a").addEventListener("click", (event) => {
        event.preventDefault();
        show("#om");
      });
    </script>
  </body>
</html>
````

New file `packages/a11y/fixtures/site/route/focus/kept.html`:

````html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>Filter</title>
  </head>
  <body>
    <main><h1 tabindex="-1">Forside</h1></main>
    <script>
      const h1 = document.querySelector("h1");
      h1.addEventListener("keydown", () => {
        history.pushState(null, "", "#om");
        h1.textContent = "Om";
        h1.focus();
      });
    </script>
  </body>
</html>
````

New file `packages/a11y/fixtures/site/route/focus/load.html`:

````html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>Filter</title>
  </head>
  <body>
    <nav><a href="/">Forside</a></nav>
    <main><h1>Om</h1></main>
  </body>
</html>
````

New file `packages/a11y/fixtures/site/route/focus/pass.html`:

````html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>Filter</title>
  </head>
  <body>
    <nav><a href="/about">Om</a></nav>
    <main tabindex="-1"><h1>Forside</h1></main>
    <script>
      const show = (path) => {
        document.querySelector("main").innerHTML = '<h1 tabindex="-1">Om</h1><p>Tekst.</p>';
        history.pushState(null, "", path);
        setTimeout(() => document.querySelector("h1").focus(), 100);
      };
      document.querySelector("a").addEventListener("click", (event) => {
        event.preventDefault();
        show("#om");
      });
    </script>
  </body>
</html>
````

- [ ] **Step 2: Run them to see them fail**

Run in `packages/a11y`: `npx playwright test steps; npm test`
Expected: the spec FAILS on the missing `src/checks/audit.ts`. Three tests in `test/layout.test.ts` FAIL, since `targetFindings` still takes two lists, and the meta-test on a folder with no rule.

- [ ] **Step 3: Write the two helpers**

New file `packages/a11y/src/checks/audit.ts`:

````ts
import type { Locator, Page } from "@playwright/test";
import { installPageHelpers } from "../inpage.ts";
import type { Finding } from "../rules.ts";
import { checkAxe } from "./axe.ts";
import { focusLost } from "./focusEnd.ts";
import { settle, targetFindings, undersizedTargets, VIEWPORT } from "./layout.ts";
import type { CheckContext } from "./types.ts";

// The page as it is now, with no reload: the axe pass and my 44 px targets,
// on the whole page or on the one element the scope finds. axe and the target
// read both take the element's own selector, so the two look at the same part.
export async function audit(
  page: Page,
  ctx: CheckContext,
  scope?: string | Locator,
): Promise<Finding[]> {
  await installPageHelpers(page);
  let include: string | undefined;
  if (scope !== undefined) {
    const found = typeof scope === "string" ? page.locator(scope) : scope;
    // A strict locator: no match or two is Playwright's own error.
    include = await found.evaluate((el) => {
      if (el.getRootNode() instanceof ShadowRoot) return "";
      return globalThis.__wardA11y.selector(el);
    });
    if (include === "") {
      throw new Error(
        "ward-a11y: the scope of a11y.audit() is inside a shadow root. Use the element that holds the root.",
      );
    }
  }
  // Straight after a click a panel may still fade or grow.
  await settle(page);
  const targets = await undersizedTargets(page, include);
  const { width } = page.viewportSize() ?? VIEWPORT;
  // seq 0 is before the first focus, so focus lost at any time since the page
  // loaded counts.
  const mark = { doc: "", seq: 0 };
  return [
    ...(await checkAxe(page, ctx, include === undefined ? {} : { include })),
    ...targetFindings(ctx.where, [[`${width} px`, targets]]),
    ...(await focusLost(page, ctx.where, mark)),
  ];
}
````

Patch `packages/a11y/src/checks/layout.ts`:

````diff
diff --git a/packages/a11y/src/checks/layout.ts b/packages/a11y/src/checks/layout.ts
index 0aef793..c11e5b1 100644
--- a/packages/a11y/src/checks/layout.ts
+++ b/packages/a11y/src/checks/layout.ts
@@ -382,11 +382,21 @@ function findOverlaps(): Overlap[] {
   return [...found.values()];
 }
 
-// The targets under 44 x 44 px at the size the page is now. Plan 4's
-// audit() measures a scenario's state with it.
-export async function undersizedTargets(page: Page): Promise<Target[]> {
+// The targets under 44 x 44 px at the size the page is now: audit() measures
+// a scenario's state with it.
+// With a scope, only the targets in the one element it selects.
+export async function undersizedTargets(page: Page, scope?: string): Promise<Target[]> {
   await installPageHelpers(page);
-  return page.evaluate(measureTargets);
+  const targets = await page.evaluate(measureTargets);
+  if (scope === undefined) return targets;
+  const inside = await page.evaluate(
+    ([css, found]) => {
+      const root = document.querySelector(css);
+      return found.map((target) => root?.contains(document.querySelector(target)) ?? false);
+    },
+    [scope, targets.map((one) => one.target)] as const,
+  );
+  return targets.filter((_, index) => inside[index]);
 }
 
 // What two widths found, by element, in the order the widths are given.
@@ -413,19 +423,15 @@ const px = (value: number): string => {
   return String(value < 44 - 0.01 ? Math.min(shown, 43.9) : shown);
 };
 
-export function targetFindings(where: string, narrow: Target[], wide: Target[]): Finding[] {
-  return perElement([
-    ["320 px", narrow],
-    ["1280 px", wide],
-  ]).map(({ target, seen }) => {
-    const sizes = seen.map(
-      ([width, size]) => `${px(size.width)} × ${px(size.height)} px at ${width}`,
-    );
+// One finding per element, whatever number of sizes it was measured at.
+export function targetFindings(where: string, sizes: Array<[size: string, Target[]]>): Finding[] {
+  return perElement(sizes).map(({ target, seen }) => {
+    const measured = seen.map(([at, size]) => `${px(size.width)} × ${px(size.height)} px at ${at}`);
     return finding(
       "layout/target-44",
       where,
       target,
-      `It measures ${sizes.join(" and ")}. A standalone target is at least 44 × 44 px.`,
+      `It measures ${measured.join(" and ")}. A standalone target is at least 44 × 44 px.`,
     );
   });
 }
@@ -483,7 +489,10 @@ export async function checkLayout(page: Page, ctx: CheckContext): Promise<Findin
   return [
     ...reflowFindings(ctx.where, narrow.facts),
     ...spacingFindings(ctx.where, spaced),
-    ...targetFindings(ctx.where, narrow.targets, wideTargets),
+    ...targetFindings(ctx.where, [
+      ["320 px", narrow.targets],
+      ["1280 px", wideTargets],
+    ]),
     ...zoomFindings(ctx.where, zoomed),
     ...overlapFindings(ctx.where, narrow.overlaps, wideOverlaps),
   ];
````

New file `packages/a11y/src/checks/routeChange.ts`:

````ts
import type { Page } from "@playwright/test";
import { focusNow, PATIENCE_MS, poll, reloadedSince, setMark } from "../recorder.ts";
import { type Finding, finding, oneLine } from "../rules.ts";
import { onBody } from "./focusEnd.ts";
import type { CheckContext } from "./types.ts";

export interface WaitOptions {
  // How long to wait for the result after the action, in ms.
  timeout?: number;
}

// A client router changes the URL and the page without a load, so nothing
// tells a screen reader unless focus moves. The heading names the new page; a
// container would be read from its first word to its last.
export async function expectRouteChange(
  page: Page,
  ctx: CheckContext,
  action: () => unknown,
  { timeout = PATIENCE_MS }: WaitOptions = {},
): Promise<Finding[]> {
  const mark = await setMark(page);
  const before = page.url();
  await action();
  const moved = await poll(timeout, async () => (page.url() === before ? null : true));
  if (moved === null) {
    throw new Error(
      `ward-a11y: a11y.expectRouteChange() waited ${timeout / 1000} s and the URL is still ${oneLine(before)}.`,
    );
  }
  // A full page load is announced by the browser, and focus starts at the top.
  if (await reloadedSince(page, mark)) {
    console.log(
      `ward-a11y: the route change in "${oneLine(ctx.where)}" loaded a new page, so its focus was not judged.`,
    );
    return [];
  }
  // An h1 that had focus all along says nothing new: a router may keep the
  // node and change only its text.
  const landed = await poll(timeout, async () => {
    const { onHeading, moved: came } = await focusNow(page, mark);
    return onHeading && came ? true : null;
  });
  if (landed) return [];
  const focus = await focusNow(page, mark);
  if (focus.onBody) return [onBody(ctx.where, "after the route change")];
  const why = focus.onHeading
    ? "The h1 had focus before the route change and kept it, so nothing reads the new page's heading. Render a new h1 for each route and focus it."
    : 'After the route change, focus is here and not on the new page\'s h1. Give the h1 tabindex="-1" and focus it when the route changes.';
  return [finding("route/focus", ctx.where, focus.target, why)];
}
````

Patch `packages/a11y/src/rules.ts`:

````diff
diff --git a/packages/a11y/src/rules.ts b/packages/a11y/src/rules.ts
index bf39331..0f3a5fb 100644
--- a/packages/a11y/src/rules.ts
+++ b/packages/a11y/src/rules.ts
@@ -102,6 +102,7 @@ export const RULES = {
     title: "No focused element is partly covered by fixed or sticky content",
   },
   "focus/on-body": { label: "house", title: "Focus is on an element when a scenario step ends" },
+  "route/focus": { label: "house", title: "A route change moves focus to the new page's heading" },
   "announce/missing": {
     label: "wcag",
     criterion: "4.1.3",
````

- [ ] **Step 4: Run them to see them pass**

Run in `packages/a11y`: `npx playwright test steps layout && npm run lint && npm run typecheck && npm test`
Expected: the 9 new tests and every layout test pass, unit 224.

- [ ] **Step 5: Commit**

```bash
git add packages/a11y/src/checks/audit.ts packages/a11y/src/checks/routeChange.ts packages/a11y/src/checks/layout.ts packages/a11y/src/rules.ts packages/a11y/test/layout.test.ts packages/a11y/e2e/steps.spec.ts packages/a11y/fixtures/site/route
git commit -m "Audit a state as it is, and check where a route change puts focus"
```

---

### Task 5: `auditDialog()`

**Files:**
- Create: `packages/a11y/src/checks/dialog.ts`, `packages/a11y/e2e/dialog.spec.ts`, the pages under `packages/a11y/fixtures/site/dialog/`
- Modify: `packages/a11y/src/rules.ts`

**Interfaces:**
- Consumes: `WaitOptions`, `checkAxe`, `settle`, `WALK_LIMIT`, `nextFrames`, `onBody`, and `setMark`, `focusNow`, `poll`, `reloadedSince` from the recorder.
- Produces: `auditDialog(page, ctx, open: () => unknown, options?: WaitOptions): Promise<Finding[]>`; the rules `dialog/focus-in`, `dialog/focus-escapes`, `dialog/escape`, `dialog/focus-return`.

The order inside: open, focus in (1 s), axe on the dialog, Tab for a full round, Shift+Tab for a full round, focus back to where it was on open, Escape (2 s to close, exit animation included), focus back (1 s). When focus never got in, the two rounds are skipped, since Tab from outside says nothing about the dialog.

- [ ] **Step 1: Write the failing tests**

New file `packages/a11y/e2e/dialog.spec.ts`:

````ts
import { expect, test } from "@playwright/test";
import { auditDialog } from "../src/checks/dialog.ts";
import { ctx, names, open, press } from "./scenario.ts";

const soon = { timeout: 600 };
const button = "#open";

// The rule a page is for, the page, and what auditDialog() finds on it.
const PAGES: [rule: string, page: string, found: string[]][] = [
  ["dialog/focus-in", "fail", ["dialog/focus-in #dialog"]],
  // The library focused a box around the dialog, which reads no name.
  ["dialog/focus-in", "wrapper", ["dialog/focus-in #dialog"]],
  ["dialog/focus-escapes", "fail", ["dialog/focus-escapes #dialog"]],
  ["dialog/focus-escapes", "backward", ["dialog/focus-escapes #dialog"]],
  ["dialog/focus-escapes", "date", ["dialog/focus-escapes #dialog"]],
  ["dialog/escape", "fail", ["dialog/escape #dialog"]],
  ["dialog/focus-return", "fail", ["dialog/focus-return #dialog"]],
  ["dialog/focus-return", "gone", ["focus/on-body body"]],
  ["dialog/focus-in", "pass", []],
  ["dialog/focus-escapes", "pass", []],
  ["dialog/focus-escapes", "fetched", []],
  ["dialog/focus-escapes", "one-button", []],
  ["dialog/escape", "tooltip", []],
  ["dialog/escape", "pass", []],
  ["dialog/focus-return", "pass", []],
];
for (const [rule, name, expected] of PAGES) {
  test(`${rule}/${name} gives ${expected.join(", ") || "nothing"}`, async ({ page }) => {
    await open(page, `/${rule}/${name}`);
    expect(names(await auditDialog(page, ctx, press(page, button), soon))).toEqual(expected);
  });
}

test("a key opens the dialog as well as a click", async ({ page }) => {
  await open(page, "/dialog/escape/pass");
  await page.locator(button).focus();
  expect(await auditDialog(page, ctx, () => page.keyboard.press("Enter"), soon)).toEqual([]);
  await expect(page.locator(button)).toBeFocused();
});

test("Shift+Tab out of a dialog is named in the message", async ({ page }) => {
  await open(page, "/dialog/focus-escapes/backward");
  const [found] = await auditDialog(page, ctx, press(page, button), soon);
  expect(found?.message).toContain("Shift+Tab moved focus out of the open dialog, to #other");
});

test("axe reads the dialog and nothing behind it", async ({ page }) => {
  await open(page, "/dialog/focus-in/no-name");
  const found = await auditDialog(page, ctx, press(page, button), soon);
  // The page behind has a button with no name too.
  expect(names(found)).toEqual(["axe/button-name #first"]);
});

test("a dialog that never opens is an error and no finding", async ({ page }) => {
  await open(page, "/dialog/escape/pass");
  await expect(auditDialog(page, ctx, press(page, "#other"), soon)).rejects.toThrow(
    /no dialog opened/,
  );
});

test("a dialog a script opened has no opener, which is an error", async ({ page }) => {
  await open(page, "/dialog/escape/pass");
  const script = () => page.evaluate(() => document.querySelector("dialog")?.showModal());
  await expect(auditDialog(page, ctx, script, soon)).rejects.toThrow(/saw no element with focus/);
});

test("an action that loads a new page is an error", async ({ page }) => {
  await open(page, "/dialog/escape/pass");
  const load = () => page.goto("/dialog/escape/fail");
  await expect(auditDialog(page, ctx, load, soon)).rejects.toThrow(/opened a new page/);
});
````

New file `packages/a11y/fixtures/site/dialog/escape/fail.html`:

````html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>Filter</title>
    <style>button { min-width: 44px; min-height: 44px; }</style>
  </head>
  <body>
    <main><h1>Filter</h1><button id="open" type="button">Åpne</button> <button id="other" type="button">Annet</button></main>
    <dialog id="dialog" aria-label="Lagre filter"><button type="button">Lagre</button> <button type="button">Avbryt</button></dialog>
    <script>
      const dialog = document.querySelector("#dialog");
      document.querySelector("#open").addEventListener("click", () => dialog.showModal());
      dialog.addEventListener("cancel", (event) => event.preventDefault());
    </script>
  </body>
</html>
````

New file `packages/a11y/fixtures/site/dialog/escape/pass.html`:

````html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>Filter</title>
    <style>button { min-width: 44px; min-height: 44px; }</style>
  </head>
  <body>
    <main><h1>Filter</h1><button id="open" type="button">Åpne</button> <button id="other" type="button">Annet</button></main>
    <dialog id="dialog" aria-label="Lagre filter"><button type="button">Lagre</button> <button type="button">Avbryt</button></dialog>
    <script>
      const dialog = document.querySelector("#dialog");
      document.querySelector("#open").addEventListener("click", () => dialog.showModal());
    </script>
  </body>
</html>
````

New file `packages/a11y/fixtures/site/dialog/escape/tooltip.html`:

````html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>Filter</title>
    <style>button { min-width: 44px; min-height: 44px; }</style>
  </head>
  <body>
    <main><h1>Filter</h1><button id="open" type="button">Åpne</button> <button id="other" type="button">Annet</button></main>
    <div id="dialog" role="dialog" aria-modal="true" aria-label="Lagre filter" hidden><button id="first" type="button">Lagre</button> <button id="last" type="button">Avbryt</button> <span id="tip" role="tooltip" hidden>Lukker uten å lagre</span></div>
    <p><a href="#open">Etter dialogen</a></p>
    <script>
      const dialog = document.querySelector("#dialog");
      const opener = document.querySelector("#open");
      const first = document.querySelector("#first");
      const last = document.querySelector("#last");
      opener.addEventListener("click", () => {
        dialog.hidden = false;
        first.focus();
      });
      document.addEventListener("keydown", (event) => {
        if (event.key !== "Escape" || dialog.hidden) return;
        if (!tip.hidden) {
          tip.hidden = true;
          return;
        }
        dialog.hidden = true;
        opener.focus();
      });
      dialog.addEventListener("keydown", (event) => {
        if (event.key !== "Tab") return;
        const [from, to] = event.shiftKey ? [first, last] : [last, first];
        if (document.activeElement !== from) return;
        event.preventDefault();
        to.focus();
      });
      const tip = document.querySelector("#tip");
      last.addEventListener("focus", () => {
        tip.hidden = false;
      });
      last.addEventListener("blur", () => {
        tip.hidden = true;
      });
    </script>
  </body>
</html>
````

New file `packages/a11y/fixtures/site/dialog/focus-escapes/backward.html`:

````html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>Filter</title>
    <style>button { min-width: 44px; min-height: 44px; }</style>
  </head>
  <body>
    <main><h1>Filter</h1><button id="open" type="button">Åpne</button> <button id="other" type="button">Annet</button></main>
    <div id="dialog" role="dialog" aria-modal="true" aria-label="Lagre filter" hidden><button id="first" type="button">Lagre</button> <button id="last" type="button">Avbryt</button></div>
    <p><a href="#open">Etter dialogen</a></p>
    <script>
      const dialog = document.querySelector("#dialog");
      const opener = document.querySelector("#open");
      const first = document.querySelector("#first");
      const last = document.querySelector("#last");
      opener.addEventListener("click", () => {
        dialog.hidden = false;
        first.focus();
      });
      document.addEventListener("keydown", (event) => {
        if (event.key !== "Escape" || dialog.hidden) return;
        dialog.hidden = true;
        opener.focus();
      });
      dialog.addEventListener("keydown", (event) => {
        if (event.key !== "Tab") return;
        if (event.shiftKey || document.activeElement !== last) return;
        event.preventDefault();
        first.focus();
      });
    </script>
  </body>
</html>
````

New file `packages/a11y/fixtures/site/dialog/focus-escapes/date.html`:

````html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>Filter</title>
    <style>button { min-width: 44px; min-height: 44px; }</style>
  </head>
  <body>
    <main><h1>Filter</h1><button id="open" type="button">Åpne</button> <button id="other" type="button">Annet</button></main>
    <div id="dialog" role="dialog" aria-modal="true" aria-label="Lagre filter" hidden><button id="first" type="button">Lagre</button> <label>Dato <input id="last" type="date"></label></div>
    <p><a href="#open">Etter dialogen</a></p>
    <script>
      const dialog = document.querySelector("#dialog");
      const opener = document.querySelector("#open");
      const first = document.querySelector("#first");
      const last = document.querySelector("#last");
      opener.addEventListener("click", () => {
        dialog.hidden = false;
        last.focus();
      });
      document.addEventListener("keydown", (event) => {
        if (event.key !== "Escape" || dialog.hidden) return;
        dialog.hidden = true;
        opener.focus();
      });
    </script>
  </body>
</html>
````

New file `packages/a11y/fixtures/site/dialog/focus-escapes/fail.html`:

````html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>Filter</title>
    <style>button { min-width: 44px; min-height: 44px; }</style>
  </head>
  <body>
    <main><h1>Filter</h1><button id="open" type="button">Åpne</button> <button id="other" type="button">Annet</button></main>
    <div id="dialog" role="dialog" aria-modal="true" aria-label="Lagre filter" hidden><button id="first" type="button">Lagre</button> <button id="last" type="button">Avbryt</button></div>
    <p><a href="#open">Etter dialogen</a></p>
    <script>
      const dialog = document.querySelector("#dialog");
      const opener = document.querySelector("#open");
      const first = document.querySelector("#first");
      const last = document.querySelector("#last");
      opener.addEventListener("click", () => {
        dialog.hidden = false;
        first.focus();
      });
      document.addEventListener("keydown", (event) => {
        if (event.key !== "Escape" || dialog.hidden) return;
        dialog.hidden = true;
        opener.focus();
      });
    </script>
  </body>
</html>
````

New file `packages/a11y/fixtures/site/dialog/focus-escapes/fetched.html`:

````html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>Filter</title>
    <style>button { min-width: 44px; min-height: 44px; }</style>
  </head>
  <body>
    <main><h1>Filter</h1><button id="open" type="button">Åpne</button> <button id="other" type="button">Annet</button></main>
    <div id="dialog" role="dialog" aria-modal="true" aria-label="Lagre filter" hidden><button id="first" type="button">Lagre</button> <button id="last" type="button">Avbryt</button></div>
    <p><a href="#open">Etter dialogen</a></p>
    <script>
      const dialog = document.querySelector("#dialog");
      const opener = document.querySelector("#open");
      const first = document.querySelector("#first");
      const last = document.querySelector("#last");
      opener.addEventListener("click", () => {
        dialog.hidden = false;
        first.focus();
      });
      document.addEventListener("keydown", (event) => {
        if (event.key !== "Escape" || dialog.hidden) return;
        dialog.hidden = true;
        opener.focus();
      });
      document.addEventListener("focusin", (event) => {
        if (!dialog.hidden && !dialog.contains(event.target)) setTimeout(() => first.focus(), 30);
      });
    </script>
  </body>
</html>
````

New file `packages/a11y/fixtures/site/dialog/focus-escapes/one-button.html`:

````html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>Filter</title>
    <style>button { min-width: 44px; min-height: 44px; }</style>
  </head>
  <body>
    <main><h1>Filter</h1><button id="open" type="button">Åpne</button> <button id="other" type="button">Annet</button></main>
    <dialog id="dialog" aria-label="Lagre filter"><label>Dato <input type="datetime-local"></label></dialog>
    <script>
      const dialog = document.querySelector("#dialog");
      document.querySelector("#open").addEventListener("click", () => dialog.showModal());
    </script>
  </body>
</html>
````

New file `packages/a11y/fixtures/site/dialog/focus-escapes/pass.html`:

````html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>Filter</title>
    <style>button { min-width: 44px; min-height: 44px; }</style>
  </head>
  <body>
    <main><h1>Filter</h1><button id="open" type="button">Åpne</button> <button id="other" type="button">Annet</button></main>
    <div id="dialog" role="dialog" aria-modal="true" aria-label="Lagre filter" hidden><button id="first" type="button">Lagre</button> <button id="last" type="button">Avbryt</button></div>
    <p><a href="#open">Etter dialogen</a></p>
    <script>
      const dialog = document.querySelector("#dialog");
      const opener = document.querySelector("#open");
      const first = document.querySelector("#first");
      const last = document.querySelector("#last");
      opener.addEventListener("click", () => {
        dialog.hidden = false;
        first.focus();
      });
      document.addEventListener("keydown", (event) => {
        if (event.key !== "Escape" || dialog.hidden) return;
        dialog.hidden = true;
        opener.focus();
      });
      dialog.addEventListener("keydown", (event) => {
        if (event.key !== "Tab") return;
        const [from, to] = event.shiftKey ? [first, last] : [last, first];
        if (document.activeElement !== from) return;
        event.preventDefault();
        to.focus();
      });
    </script>
  </body>
</html>
````

New file `packages/a11y/fixtures/site/dialog/focus-in/fail.html`:

````html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>Filter</title>
    <style>button { min-width: 44px; min-height: 44px; }</style>
  </head>
  <body>
    <main><h1>Filter</h1><button id="open" type="button">Åpne</button> <button id="other" type="button">Annet</button></main>
    <div id="dialog" role="dialog" aria-modal="true" aria-label="Lagre filter" hidden><button id="first" type="button">Lagre</button> <button id="last" type="button">Avbryt</button></div>
    <p><a href="#open">Etter dialogen</a></p>
    <script>
      const dialog = document.querySelector("#dialog");
      const opener = document.querySelector("#open");
      const first = document.querySelector("#first");
      const last = document.querySelector("#last");
      opener.addEventListener("click", () => {
        dialog.hidden = false;
      });
      document.addEventListener("keydown", (event) => {
        if (event.key !== "Escape" || dialog.hidden) return;
        dialog.hidden = true;
        opener.focus();
      });
    </script>
  </body>
</html>
````

New file `packages/a11y/fixtures/site/dialog/focus-in/no-name.html`:

````html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>Filter</title>
    <style>button { min-width: 44px; min-height: 44px; }</style>
  </head>
  <body>
    <main><h1>Filter</h1><button id="open" type="button">Åpne</button> <button id="other" type="button">Annet</button><button type="button"></button></main>
    <div id="dialog" role="dialog" aria-modal="true" aria-label="Lagre filter" hidden><button id="first" type="button"></button> <button id="last" type="button">Avbryt</button></div>
    <p><a href="#open">Etter dialogen</a></p>
    <script>
      const dialog = document.querySelector("#dialog");
      const opener = document.querySelector("#open");
      const first = document.querySelector("#first");
      const last = document.querySelector("#last");
      opener.addEventListener("click", () => {
        dialog.hidden = false;
        first.focus();
      });
      document.addEventListener("keydown", (event) => {
        if (event.key !== "Escape" || dialog.hidden) return;
        dialog.hidden = true;
        opener.focus();
      });
      dialog.addEventListener("keydown", (event) => {
        if (event.key !== "Tab") return;
        const [from, to] = event.shiftKey ? [first, last] : [last, first];
        if (document.activeElement !== from) return;
        event.preventDefault();
        to.focus();
      });
    </script>
  </body>
</html>
````

New file `packages/a11y/fixtures/site/dialog/focus-in/pass.html`:

````html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>Filter</title>
    <style>button { min-width: 44px; min-height: 44px; }</style>
  </head>
  <body>
    <main><h1>Filter</h1><button id="open" type="button">Åpne</button> <button id="other" type="button">Annet</button></main>
    <div id="dialog" role="dialog" aria-modal="true" aria-label="Lagre filter" hidden><button id="first" type="button">Lagre</button> <button id="last" type="button">Avbryt</button></div>
    <p><a href="#open">Etter dialogen</a></p>
    <script>
      const dialog = document.querySelector("#dialog");
      const opener = document.querySelector("#open");
      const first = document.querySelector("#first");
      const last = document.querySelector("#last");
      opener.addEventListener("click", () => {
        dialog.hidden = false;
        setTimeout(() => first.focus(), 100);
      });
      document.addEventListener("keydown", (event) => {
        if (event.key !== "Escape" || dialog.hidden) return;
        dialog.hidden = true;
        opener.focus();
      });
      dialog.addEventListener("keydown", (event) => {
        if (event.key !== "Tab") return;
        const [from, to] = event.shiftKey ? [first, last] : [last, first];
        if (document.activeElement !== from) return;
        event.preventDefault();
        to.focus();
      });
    </script>
  </body>
</html>
````

New file `packages/a11y/fixtures/site/dialog/focus-in/wrapper.html`:

````html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>Filter</title>
    <style>button { min-width: 44px; min-height: 44px; }</style>
  </head>
  <body>
    <main><h1>Filter</h1><button id="open" type="button">Åpne</button> <button id="other" type="button">Annet</button></main>
    <div id="box" tabindex="-1"><div id="dialog" role="dialog" aria-modal="true" aria-label="Lagre filter" hidden><button id="first" type="button">Lagre</button> <button id="last" type="button">Avbryt</button></div></div>
    <p><a href="#open">Etter dialogen</a></p>
    <script>
      const dialog = document.querySelector("#dialog");
      const opener = document.querySelector("#open");
      const first = document.querySelector("#first");
      const last = document.querySelector("#last");
      opener.addEventListener("click", () => {
        dialog.hidden = false;
        document.querySelector("#box").focus();
      });
      document.addEventListener("keydown", (event) => {
        if (event.key !== "Escape" || dialog.hidden) return;
        dialog.hidden = true;
        opener.focus();
      });
      dialog.addEventListener("keydown", (event) => {
        if (event.key !== "Tab") return;
        const [from, to] = event.shiftKey ? [first, last] : [last, first];
        if (document.activeElement !== from) return;
        event.preventDefault();
        to.focus();
      });
    </script>
  </body>
</html>
````

New file `packages/a11y/fixtures/site/dialog/focus-return/fail.html`:

````html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>Filter</title>
    <style>button { min-width: 44px; min-height: 44px; }</style>
  </head>
  <body>
    <main><h1>Filter</h1><button id="open" type="button">Åpne</button> <button id="other" type="button">Annet</button></main>
    <dialog id="dialog" aria-label="Lagre filter"><button type="button">Lagre</button> <button type="button">Avbryt</button></dialog>
    <script>
      const dialog = document.querySelector("#dialog");
      document.querySelector("#open").addEventListener("click", () => dialog.showModal());
      dialog.addEventListener("close", () => document.querySelector("#other").focus());
    </script>
  </body>
</html>
````

New file `packages/a11y/fixtures/site/dialog/focus-return/gone.html`:

````html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>Filter</title>
    <style>button { min-width: 44px; min-height: 44px; }</style>
  </head>
  <body>
    <main><h1>Filter</h1><button id="open" type="button">Åpne</button> <button id="other" type="button">Annet</button></main>
    <dialog id="dialog" aria-label="Lagre filter"><button type="button">Lagre</button> <button type="button">Avbryt</button></dialog>
    <script>
      const dialog = document.querySelector("#dialog");
      document.querySelector("#open").addEventListener("click", () => dialog.showModal());
      dialog.addEventListener("close", () => document.querySelector("#open").remove());
    </script>
  </body>
</html>
````

New file `packages/a11y/fixtures/site/dialog/focus-return/pass.html`:

````html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>Filter</title>
    <style>button { min-width: 44px; min-height: 44px; }</style>
  </head>
  <body>
    <main><h1>Filter</h1><button id="open" type="button">Åpne</button> <button id="other" type="button">Annet</button></main>
    <dialog id="dialog" aria-label="Lagre filter"><button type="button">Lagre</button> <button type="button">Avbryt</button></dialog>
    <script>
      const dialog = document.querySelector("#dialog");
      document.querySelector("#open").addEventListener("click", () => dialog.showModal());
    </script>
  </body>
</html>
````

- [ ] **Step 2: Run them to see them fail**

Run in `packages/a11y`: `npx playwright test dialog`
Expected: FAIL on the missing `src/checks/dialog.ts`.

- [ ] **Step 3: Write the helper**

New file `packages/a11y/src/checks/dialog.ts`:

````ts
import type { JSHandle, Page } from "@playwright/test";
import { nextFrames } from "../inpage.ts";
import { focusNow, type Mark, PATIENCE_MS, poll, reloadedSince, setMark } from "../recorder.ts";
import { type Finding, finding, oneLine, RunError } from "../rules.ts";
import { checkAxe } from "./axe.ts";
import { onBody } from "./focusEnd.ts";
import { WALK_LIMIT } from "./keyboard.ts";
import { settle } from "./layout.ts";
import type { WaitOptions } from "./routeChange.ts";
import type { CheckContext } from "./types.ts";

// How long focus gets to move into an open dialog, and back out of a closed one.
const FOCUS_MS = 1000;
// How long a dialog gets to close after Escape, its exit animation included.
const CLOSE_MS = 2000;
// How many keys in a row one control may hold focus with: a date and time
// field has a part per unit. An iframe may hold it up to WALK_LIMIT.
const HELD = 10;

// How long focus outside the dialog may stay there before it counts as out.
const FETCH_MS = 100;

const DIALOGS = 'dialog[open], [role="dialog"], [role="alertdialog"]';

interface Spot {
  // inside: the dialog holds focus. outside: another element does. body:
  // nothing does. left: focus went on to the browser's own controls.
  place: "inside" | "outside" | "body" | "left";
  id: number;
  target: string;
  frame: boolean;
  prevented: boolean;
}

// Where focus is, one macrotask after the last key.
const spotOf = (page: Page, dialog: JSHandle<Element>): Promise<Spot> =>
  page.evaluate(async (box) => {
    await new Promise((done) => setTimeout(done, 0));
    const helpers = globalThis.__wardA11y;
    const stop = helpers.readStop();
    const inside = globalThis.__wardA11yRecorder.holds(box, helpers.deepFocus());
    const outside = stop.kind !== "body";
    return {
      place: inside ? "inside" : outside ? "outside" : stop.hasFocus ? "body" : "left",
      id: stop.id,
      target: stop.target,
      frame: stop.kind === "frame",
      prevented: helpers.keyPrevented(),
    };
  }, dialog);

const isOpen = (page: Page, dialog: JSHandle<Element>): Promise<boolean> =>
  page.evaluate(
    ([box, css]) =>
      box.isConnected && box.matches(css) && box.checkVisibility({ visibilityProperty: true }),
    [dialog, DIALOGS] as const,
  );

// Presses one key until a stop comes round again, and returns where focus got
// out, or null when it stayed. Focus that goes to the browser's own controls
// and comes back into the dialog has not got out: a modal <dialog> does that.
async function cycle(page: Page, dialog: JSHandle<Element>, key: string): Promise<Spot | null> {
  const seen = new Set<number>();
  let last = 0;
  let held = 0;
  let away = 0;
  for (let presses = 0; presses < WALK_LIMIT; presses++) {
    await page.keyboard.press(key);
    let now = await spotOf(page, dialog);
    if (now.place === "left") {
      if (++away > 2) return null;
      continue;
    }
    away = 0;
    if (now.place !== "inside") {
      // A focus library may fetch focus back a moment later than the key. The
      // element it fetches focus to is then the stop.
      const back = await poll(FETCH_MS, async () => {
        const later = await spotOf(page, dialog);
        return later.place === "inside" ? later : null;
      });
      if (!back) return now;
      now = back;
    }
    if (now.id === last) {
      held++;
      if (now.prevented || (!now.frame && held >= HELD)) return null;
      continue;
    }
    if (seen.has(now.id)) return null;
    seen.add(now.id);
    last = now.id;
    held = 0;
  }
  throw new RunError(
    "suite/walk-limit",
    `${key} was pressed ${WALK_LIMIT} times in a dialog and focus never came round. An iframe in it may hold the focus.`,
  );
}

interface Opened {
  dialog: JSHandle<Element>;
  // selector() of the dialog.
  target: string;
}

// The dialog the action opened: one that was not open before, the one that
// holds focus when there are more, or else the last in the document.
async function openedDialog(
  page: Page,
  before: JSHandle<Set<Element>>,
  timeout: number,
): Promise<Opened | null> {
  return poll(timeout, async () => {
    const handle = await page.evaluateHandle(
      ([old, css]) => {
        const recorder = globalThis.__wardA11yRecorder;
        const fresh = recorder
          .find(css)
          .filter((el) => !old.has(el) && el.checkVisibility({ visibilityProperty: true }));
        const focus = globalThis.__wardA11y.deepFocus();
        return fresh.findLast((el) => recorder.holds(el, focus)) ?? fresh.at(-1) ?? null;
      },
      [before, DIALOGS] as const,
    );
    const dialog = handle.asElement();
    if (dialog === null) return null;
    const target = await dialog.evaluate((el) =>
      el.getRootNode() instanceof ShadowRoot
        ? globalThis.__wardA11y.selector(globalThis.__wardA11y.hostOf(el as Element))
        : globalThis.__wardA11y.selector(el as Element),
    );
    return { dialog: dialog as JSHandle<Element>, target };
  });
}

// For a modal dialog: the rest of the page is out of reach while it is open.
// Opens it, checks that focus moves in, runs axe on the dialog alone, presses
// Tab and Shift+Tab for a full round each, closes it with Escape and checks
// that focus is back on the element that opened it.
export async function auditDialog(
  page: Page,
  ctx: CheckContext,
  open: () => unknown,
  { timeout = PATIENCE_MS }: WaitOptions = {},
): Promise<Finding[]> {
  const mark = await setMark(page);
  const before = await page.evaluateHandle(
    (css) => new Set(globalThis.__wardA11yRecorder.find(css).filter((el) => el.checkVisibility())),
    DIALOGS,
  );
  await open();
  if (await reloadedSince(page, mark)) {
    throw new Error(
      "ward-a11y: a11y.auditDialog() opened a new page and not a dialog. Go to the page first, and open the dialog in the helper.",
    );
  }
  const opened = await openedDialog(page, before, timeout);
  if (opened === null) {
    throw new Error(
      `ward-a11y: a11y.auditDialog() waited ${timeout / 1000} s and no dialog opened: no new <dialog open>, role="dialog" or role="alertdialog" on the page.`,
    );
  }
  const { dialog, target } = opened;
  const out: Finding[] = [];
  const add = (rule: Parameters<typeof finding>[0], message: string): void => {
    out.push(finding(rule, ctx.where, target, message));
  };

  const entered = await poll(FOCUS_MS, async () =>
    (await spotOf(page, dialog)).place === "inside" ? true : null,
  );
  const opener = await openerOf(page, mark, dialog);
  if (opener === null) {
    throw new Error(
      "ward-a11y: a11y.auditDialog() saw no element with focus before the dialog opened, so nothing can get it back. Open the dialog with a click or a key on the control that opens it.",
    );
  }
  await settle(page);
  if (!entered) {
    const { target: at } = await focusNow(page, mark);
    add("dialog/focus-in", `The dialog opened and focus stayed on ${at}. Move it into the dialog.`);
  }
  // Before the keys, which may open a list or move a slider in the dialog.
  out.push(...(await checkAxe(page, ctx, { include: target })));

  // Tab from outside would walk the page and say nothing about the dialog.
  const start = await page.evaluateHandle(() => globalThis.__wardA11y.deepFocus());
  if (entered) {
    for (const key of ["Tab", "Shift+Tab"]) {
      const out = await cycle(page, dialog, key);
      if (out === null) continue;
      const to = out.place === "body" ? "the page itself" : out.target;
      add(
        "dialog/focus-escapes",
        `${key} moved focus out of the open dialog, to ${to}. Keep it inside until the dialog closes, as <dialog> with showModal() does.`,
      );
      break;
    }
    // Escape is pressed where focus was when the dialog opened. On another
    // control it may close a tooltip or a list that came with the focus.
    await start.evaluate((el) => (el as HTMLElement | null)?.focus({ preventScroll: true }));
  }

  if (!(await isOpen(page, dialog))) {
    throw new Error(
      `ward-a11y: the dialog ${oneLine(target)} closed while Tab moved through it, so Escape and the way back were not checked.`,
    );
  }
  await page.keyboard.press("Escape");
  const closed = await poll(CLOSE_MS, async () => ((await isOpen(page, dialog)) ? null : true));
  if (!closed) {
    add("dialog/escape", "Escape does not close the dialog.");
    return out;
  }
  await nextFrames(page);
  const back = await poll(FOCUS_MS, () =>
    page.evaluate((el) => (globalThis.__wardA11y.deepFocus() === el ? true : null), opener.el),
  );
  if (back) return out;
  const { onBody: lost, target: at } = await focusNow(page, mark);
  if (lost) {
    out.push(onBody(ctx.where, `after the dialog ${target} closed`));
  } else {
    add(
      "dialog/focus-return",
      `The dialog closed and focus went to ${at}, not back to ${opener.target}, which opened it.`,
    );
  }
  return out;
}

// The last element that had focus outside the dialog since the helper started:
// the button that was clicked, or the one a key was pressed on.
async function openerOf(
  page: Page,
  mark: Mark,
  dialog: JSHandle<Element>,
): Promise<{ el: JSHandle<Element>; target: string } | null> {
  const handle = await page.evaluateHandle(
    ([box, after]) => {
      const recorder = globalThis.__wardA11yRecorder;
      return (
        recorder.focusedSince(after).findLast(
          // Some libraries first focus a wrapper around the dialog.
          (el) => !recorder.holds(box, el) && !recorder.holds(el, box),
        ) ?? null
      );
    },
    [dialog, mark.seq] as const,
  );
  const el = handle.asElement() as JSHandle<Element> | null;
  if (el === null) return null;
  return { el, target: await el.evaluate((node) => globalThis.__wardA11y.selector(node)) };
}
````

Patch `packages/a11y/src/rules.ts`:

````diff
diff --git a/packages/a11y/src/rules.ts b/packages/a11y/src/rules.ts
index 0f3a5fb..49b196b 100644
--- a/packages/a11y/src/rules.ts
+++ b/packages/a11y/src/rules.ts
@@ -102,6 +102,13 @@ export const RULES = {
     title: "No focused element is partly covered by fixed or sticky content",
   },
   "focus/on-body": { label: "house", title: "Focus is on an element when a scenario step ends" },
+  "dialog/focus-in": { label: "house", title: "Focus moves into a dialog that opens" },
+  "dialog/focus-escapes": { label: "house", title: "Tab stays inside an open dialog" },
+  "dialog/escape": { label: "house", title: "Escape closes a dialog" },
+  "dialog/focus-return": {
+    label: "house",
+    title: "Focus returns to the element that opened the dialog",
+  },
   "route/focus": { label: "house", title: "A route change moves focus to the new page's heading" },
   "announce/missing": {
     label: "wcag",
````

- [ ] **Step 4: Run them to see them pass**

Run in `packages/a11y`: `npx playwright test dialog && npm run lint && npm run typecheck && npm test`
Expected: `21 passed`, unit 224.

- [ ] **Step 5: Commit**

```bash
git add packages/a11y/src/checks/dialog.ts packages/a11y/src/rules.ts packages/a11y/e2e/dialog.spec.ts packages/a11y/fixtures/site/dialog
git commit -m "Audit a modal dialog: focus in, Tab both ways, axe, Escape and focus back"
```

---

### Task 6: `expectFormErrors()`

**Files:**
- Create: `packages/a11y/src/checks/formErrors.ts`, `packages/a11y/e2e/form-errors.spec.ts`, the pages under `packages/a11y/fixtures/site/forms/error-summary/`, `error-unlinked/` and `error-unmarked/`
- Modify: `packages/a11y/src/rules.ts`, `packages/a11y/src/route.ts`

**Interfaces:**
- Consumes: `WaitOptions`, `onBody`, and `setMark`, `focusNow`, `poll`, `reloadedSince` from the recorder. `SCENARIO_RULES` in `src/route.ts`.
- Produces: `expectFormErrors(page, ctx, submit: () => unknown, options?: WaitOptions): Promise<Finding[]>`; the rules `forms/error-unmarked`, `forms/error-unlinked`, `forms/error-summary`.

- [ ] **Step 1: Write the failing tests**

New file `packages/a11y/e2e/form-errors.spec.ts`:

````ts
import { expect, test } from "@playwright/test";
import { expectAnnouncement } from "../src/checks/announce.ts";
import { expectFormErrors } from "../src/checks/formErrors.ts";
import type { Finding } from "../src/rules.ts";
import { ctx, names, open, press } from "./scenario.ts";

const soon = { timeout: 600 };

const FORMS: [rule: string, page: string, found: string[]][] = [
  [
    "forms/error-unmarked",
    "fail",
    ["forms/error-unmarked #email", "forms/error-unmarked #how-mail"],
  ],
  ["forms/error-unlinked", "fail", ["forms/error-unlinked #email"]],
  ["forms/error-summary", "fail", ["forms/error-summary #how-mail"]],
  ["forms/error-summary", "first-field", ["forms/error-summary #email"]],
  [
    "forms/error-summary",
    "native",
    [
      "forms/error-unmarked #email",
      "forms/error-unlinked #email",
      "forms/error-unmarked #how-mail",
      "forms/error-unlinked #how-mail",
      "forms/error-summary #email",
    ],
  ],
  ["forms/error-unmarked", "pass", []],
  ["forms/error-unlinked", "pass", []],
  ["forms/error-summary", "pass", []],
];
for (const [rule, name, expected] of FORMS) {
  test(`${rule}/${name} gives ${expected.join(", ") || "nothing"}`, async ({ page }) => {
    await open(page, `/${rule}/${name}`);
    expect(names(await expectFormErrors(page, ctx, press(page, "#go"), soon))).toEqual(expected);
  });
}

test("a hint that was there before the submit is not the error text", async ({ page }) => {
  await open(page, "/forms/error-unlinked/fail");
  const [found] = await expectFormErrors(page, ctx, press(page, "#go"), soon);
  expect(found?.message).toContain("the same as before the submit");
});

// A server that renders the errors answers the submit with a new page.
const answered = (tie: string) => `<!doctype html><html lang="nb"><title>Kontakt</title><main>
  <h1>Kontakt</h1><div tabindex="-1" autofocus><a href="#email">Skriv inn e-post</a></div>
  <form method="post"><label for="email">E-post</label> <input id="email" aria-invalid="true" ${tie}>
  <p id="error">Skriv inn e-post</p><button>Send</button></form></main>`;
for (const [tie, expected] of [
  [`aria-describedby="error"`, []],
  ["", ["forms/error-unlinked #email"]],
] as const) {
  test(`a new page from the server with ${tie || "no tie"} is judged the same way`, async ({
    page,
  }) => {
    await page.route("**/kontakt", (route) => {
      const post = route.request().method() === "POST";
      const form = `<!doctype html><main><form method="post"><label for="email">E-post</label> <input id="email"><button id="go">Send</button></form></main>`;
      return route.fulfill({
        contentType: "text/html; charset=utf-8",
        body: post ? answered(tie) : form,
      });
    });
    await open(page, "/kontakt");
    expect(names(await expectFormErrors(page, ctx, press(page, "#go"), soon))).toEqual(expected);
  });
}

test("a label is no error text, for a new field and on a second submit", async ({ page }) => {
  await open(page, "/forms/error-unmarked/pass");
  await page.evaluate(() => {
    // The page draws the field again on submit, with a mark and no tie.
    document.querySelector("form")?.addEventListener("submit", () => {
      setTimeout(() => {
        const field = document.querySelector("#email");
        const next = field?.cloneNode() as Element;
        next.removeAttribute("aria-describedby");
        next.setAttribute("aria-invalid", "true");
        field?.replaceWith(next);
      }, 50);
    });
  });
  for (let submit = 1; submit <= 2; submit++) {
    const found = await expectFormErrors(page, ctx, press(page, "#go"), soon);
    expect(names(found), `submit ${submit}`).toContain("forms/error-unlinked #email");
  }
});

test("a form with nothing wrong in it is an error", async ({ page }) => {
  await open(page, "/forms/error-unmarked/pass");
  await page.locator("#email").fill("navn@eksempel.no");
  await page.locator("#how-mail").check();
  const quiet = () => page.evaluate(() => document.querySelector("h1")?.append("!"));
  await expect(expectFormErrors(page, ctx, quiet, soon)).rejects.toThrow(/no field has an error/);
});

test("helpers nest: the submit is judged and its message heard", async ({ page }) => {
  await open(page, "/forms/error-summary/pass");
  let inner: Finding[] = [];
  const outer = await expectFormErrors(
    page,
    ctx,
    async () => {
      inner = await expectAnnouncement(page, ctx, "Skjemaet har feil", press(page, "#go"), soon);
    },
    soon,
  );
  // Focus moves to the summary's heading, which says the text.
  expect([...outer, ...inner]).toEqual([]);
});
````

New file `packages/a11y/fixtures/site/forms/error-summary/fail.html`:

````html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>Kontakt</title>
  </head>
  <body>
    <main>
      <h1>Kontakt</h1>
      <form novalidate>
        <div id="summary" tabindex="-1" hidden><h2>Skjemaet har feil</h2><ul><li><a href="#email">Skriv inn e-post</a></li></ul></div>
        <p><label for="email">E-post</label> <input id="email" type="email" autocomplete="email" required aria-describedby="email-hint email-error"> <span id="email-hint">Som navn@eksempel.no</span> <span id="email-error"></span></p>
        <fieldset aria-describedby="how-error"><legend>Hvordan skal jeg svare?</legend>
          <label><input id="how-mail" type="radio" name="how" required> E-post</label>
          <label><input type="radio" name="how"> Telefon</label>
          <span id="how-error"></span></fieldset>
        <button id="go" type="submit">Send</button>
      </form>
    </main>
    <script>
      document.querySelector("form").addEventListener("submit", (event) => {
        event.preventDefault();
        setTimeout(() => {
          document.querySelector("#email-error").textContent = "Skriv inn e-post";
          document.querySelector("#how-error").textContent = "Velg hvordan";
          document.querySelector("#email").setAttribute("aria-invalid", "true");
          document.querySelector("#how-mail").setAttribute("aria-invalid", "true");
          const summary = document.querySelector("#summary");
          summary.hidden = false;
          summary.focus();
        }, 100);
      });
    </script>
  </body>
</html>
````

New file `packages/a11y/fixtures/site/forms/error-summary/first-field.html`:

````html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>Kontakt</title>
  </head>
  <body>
    <main>
      <h1>Kontakt</h1>
      <form novalidate>
        <div id="summary" tabindex="-1" hidden><h2>Skjemaet har feil</h2><ul><li><a href="#email">Skriv inn e-post</a></li><li><a href="#how-mail">Velg hvordan</a></li></ul></div>
        <p><label for="email">E-post</label> <input id="email" type="email" autocomplete="email" required aria-describedby="email-hint email-error"> <span id="email-hint">Som navn@eksempel.no</span> <span id="email-error"></span></p>
        <fieldset aria-describedby="how-error"><legend>Hvordan skal jeg svare?</legend>
          <label><input id="how-mail" type="radio" name="how" required> E-post</label>
          <label><input type="radio" name="how"> Telefon</label>
          <span id="how-error"></span></fieldset>
        <button id="go" type="submit">Send</button>
      </form>
    </main>
    <script>
      document.querySelector("form").addEventListener("submit", (event) => {
        event.preventDefault();
        setTimeout(() => {
          document.querySelector("#email-error").textContent = "Skriv inn e-post";
          document.querySelector("#how-error").textContent = "Velg hvordan";
          document.querySelector("#email").setAttribute("aria-invalid", "true");
          document.querySelector("#how-mail").setAttribute("aria-invalid", "true");
          const summary = document.querySelector("#summary");
          summary.hidden = false;
          document.querySelector("#email").focus();
        }, 100);
      });
    </script>
  </body>
</html>
````

New file `packages/a11y/fixtures/site/forms/error-summary/native.html`:

````html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>Kontakt</title>
  </head>
  <body>
    <main>
      <h1>Kontakt</h1>
      <form>
        <div id="summary" tabindex="-1" hidden><h2>Skjemaet har feil</h2><ul><li><a href="#email">Skriv inn e-post</a></li></ul></div>
        <p><label for="email">E-post</label> <input id="email" type="email" autocomplete="email" required aria-describedby="email-hint"> <span id="email-hint">Som navn@eksempel.no</span> <span id="email-error"></span></p>
        <fieldset aria-describedby="how-error"><legend>Hvordan skal jeg svare?</legend>
          <label><input id="how-mail" type="radio" name="how" required> E-post</label>
          <label><input type="radio" name="how"> Telefon</label>
          <span id="how-error"></span></fieldset>
        <button id="go" type="submit">Send</button>
      </form>
    </main>
  </body>
</html>
````

New file `packages/a11y/fixtures/site/forms/error-summary/pass.html`:

````html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>Kontakt</title>
  </head>
  <body>
    <main>
      <h1>Kontakt</h1>
      <form novalidate>
        <div id="summary" tabindex="-1" hidden><h2>Skjemaet har feil</h2><ul><li><a href="#email">Skriv inn e-post</a></li><li><a href="#how-mail">Velg hvordan</a></li></ul></div>
        <p><label for="email">E-post</label> <input id="email" type="email" autocomplete="email" required aria-describedby="email-hint email-error"> <span id="email-hint">Som navn@eksempel.no</span> <span id="email-error"></span></p>
        <fieldset aria-describedby="how-error"><legend>Hvordan skal jeg svare?</legend>
          <label><input id="how-mail" type="radio" name="how" required> E-post</label>
          <label><input type="radio" name="how"> Telefon</label>
          <span id="how-error"></span></fieldset>
        <button id="go" type="submit">Send</button>
      </form>
    </main>
    <script>
      document.querySelector("form").addEventListener("submit", (event) => {
        event.preventDefault();
        setTimeout(() => {
          document.querySelector("#email-error").textContent = "Skriv inn e-post";
          document.querySelector("#how-error").textContent = "Velg hvordan";
          document.querySelector("#email").setAttribute("aria-invalid", "true");
          document.querySelector("#how-mail").setAttribute("aria-invalid", "true");
          const summary = document.querySelector("#summary");
          summary.hidden = false;
          summary.querySelector("h2").tabIndex = -1;
          summary.querySelector("h2").focus();
        }, 100);
      });
    </script>
  </body>
</html>
````

New file `packages/a11y/fixtures/site/forms/error-unlinked/fail.html`:

````html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>Kontakt</title>
  </head>
  <body>
    <main>
      <h1>Kontakt</h1>
      <form novalidate>
        <div id="summary" tabindex="-1" hidden><h2>Skjemaet har feil</h2><ul><li><a href="#email">Skriv inn e-post</a></li><li><a href="#how-mail">Velg hvordan</a></li></ul></div>
        <p><label for="email">E-post</label> <input id="email" type="email" autocomplete="email" required aria-describedby="email-hint"> <span id="email-hint">Som navn@eksempel.no</span> <span id="email-error"></span></p>
        <fieldset aria-describedby="how-error"><legend>Hvordan skal jeg svare?</legend>
          <label><input id="how-mail" type="radio" name="how" required> E-post</label>
          <label><input type="radio" name="how"> Telefon</label>
          <span id="how-error"></span></fieldset>
        <button id="go" type="submit">Send</button>
      </form>
    </main>
    <script>
      document.querySelector("form").addEventListener("submit", (event) => {
        event.preventDefault();
        setTimeout(() => {
          document.querySelector("#email-error").textContent = "Skriv inn e-post";
          document.querySelector("#how-error").textContent = "Velg hvordan";
          document.querySelector("#email").setAttribute("aria-invalid", "true");
          document.querySelector("#how-mail").setAttribute("aria-invalid", "true");
          const summary = document.querySelector("#summary");
          summary.hidden = false;
          summary.focus();
        }, 100);
      });
    </script>
  </body>
</html>
````

New file `packages/a11y/fixtures/site/forms/error-unlinked/pass.html`:

````html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>Kontakt</title>
  </head>
  <body>
    <main>
      <h1>Kontakt</h1>
      <form novalidate>
        <div id="summary" tabindex="-1" hidden><h2>Skjemaet har feil</h2><ul><li><a href="#email">Skriv inn e-post</a></li><li><a href="#how-mail">Velg hvordan</a></li></ul></div>
        <p><label for="email">E-post</label> <input id="email" type="email" autocomplete="email" required aria-describedby="email-hint email-error"> <span id="email-hint">Som navn@eksempel.no</span> <span id="email-error"></span></p>
        <fieldset aria-describedby="how-error"><legend>Hvordan skal jeg svare?</legend>
          <label><input id="how-mail" type="radio" name="how" required> E-post</label>
          <label><input type="radio" name="how"> Telefon</label>
          <span id="how-error"></span></fieldset>
        <button id="go" type="submit">Send</button>
      </form>
    </main>
    <script>
      document.querySelector("form").addEventListener("submit", (event) => {
        event.preventDefault();
        setTimeout(() => {
          document.querySelector("#email-error").textContent = "Skriv inn e-post";
          document.querySelector("#how-error").textContent = "Velg hvordan";
          document.querySelector("#email").setAttribute("aria-invalid", "true");
          document.querySelector("#how-mail").setAttribute("aria-invalid", "true");
          const summary = document.querySelector("#summary");
          summary.hidden = false;
          summary.querySelector("a").focus();
        }, 100);
      });
    </script>
  </body>
</html>
````

New file `packages/a11y/fixtures/site/forms/error-unmarked/fail.html`:

````html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>Kontakt</title>
  </head>
  <body>
    <main>
      <h1>Kontakt</h1>
      <form novalidate>
        <div id="summary" tabindex="-1" hidden><h2>Skjemaet har feil</h2><ul><li><a href="#email">Skriv inn e-post</a></li><li><a href="#how-mail">Velg hvordan</a></li></ul></div>
        <p><label for="email">E-post</label> <input id="email" type="email" autocomplete="email" required aria-describedby="email-hint email-error"> <span id="email-hint">Som navn@eksempel.no</span> <span id="email-error"></span></p>
        <fieldset aria-describedby="how-error"><legend>Hvordan skal jeg svare?</legend>
          <label><input id="how-mail" type="radio" name="how" required> E-post</label>
          <label><input type="radio" name="how"> Telefon</label>
          <span id="how-error"></span></fieldset>
        <button id="go" type="submit">Send</button>
      </form>
    </main>
    <script>
      document.querySelector("form").addEventListener("submit", (event) => {
        event.preventDefault();
        setTimeout(() => {
          document.querySelector("#email-error").textContent = "Skriv inn e-post";
          document.querySelector("#how-error").textContent = "Velg hvordan";
          const summary = document.querySelector("#summary");
          summary.hidden = false;
          summary.focus();
        }, 100);
      });
    </script>
  </body>
</html>
````

New file `packages/a11y/fixtures/site/forms/error-unmarked/pass.html`:

````html
<!doctype html>
<html lang="nb">
  <head>
    <meta charset="utf-8">
    <title>Kontakt</title>
  </head>
  <body>
    <main>
      <h1>Kontakt</h1>
      <form novalidate>
        <div id="summary" tabindex="-1" hidden><h2>Skjemaet har feil</h2><ul><li><a href="#email">Skriv inn e-post</a></li><li><a href="#how-mail">Velg hvordan</a></li></ul></div>
        <p><label for="email">E-post</label> <input id="email" type="email" autocomplete="email" required aria-describedby="email-hint email-error"> <span id="email-hint">Som navn@eksempel.no</span> <span id="email-error"></span></p>
        <fieldset aria-describedby="how-error"><legend>Hvordan skal jeg svare?</legend>
          <label><input id="how-mail" type="radio" name="how" required> E-post</label>
          <label><input type="radio" name="how"> Telefon</label>
          <span id="how-error"></span></fieldset>
        <button id="go" type="submit">Send</button>
      </form>
      <form><label>Nyhetsbrev <input type="email" autocomplete="email" required></label></form>
    </main>
    <script>
      document.querySelector("form").addEventListener("submit", (event) => {
        event.preventDefault();
        setTimeout(() => {
          document.querySelector("#email-error").textContent = "Skriv inn e-post";
          document.querySelector("#how-error").textContent = "Velg hvordan";
          document.querySelector("#email").setAttribute("aria-invalid", "true");
          document.querySelector("#how-mail").setAttribute("aria-invalid", "true");
          const summary = document.querySelector("#summary");
          summary.hidden = false;
          summary.focus();
        }, 100);
      });
    </script>
  </body>
</html>
````

- [ ] **Step 2: Run them to see them fail**

Run in `packages/a11y`: `npx playwright test form-errors`
Expected: FAIL on the missing `src/checks/formErrors.ts`.

- [ ] **Step 3: Write the helper**

New file `packages/a11y/src/checks/formErrors.ts`:

````ts
import type { Page } from "@playwright/test";
import { focusNow, PATIENCE_MS, poll, reloadedSince, setMark } from "../recorder.ts";
import { type Finding, finding } from "../rules.ts";
import { onBody } from "./focusEnd.ts";
import type { WaitOptions } from "./routeChange.ts";
import type { CheckContext } from "./types.ts";

// One field with an error, as the page is after the submit. A group of radio
// buttons is one field, named by its first button.
interface BadField {
  target: string;
  // aria-invalid is on it, or on the group it belongs to.
  marked: boolean;
  // What it is tied to by aria-describedby, aria-errormessage or its label.
  tied: "error" | "hint" | "nothing";
  // The error summary links to it.
  linked: boolean;
}

interface FormState {
  fields: BadField[];
  // The element with focus sits in a block that links to a field with an error.
  onSummary: boolean;
}

// What each field was tied to before the submit, by the field's id or name:
// plain text and no elements, so it holds for a field the page renders anew
// and for a new page a server answers with.
type Before = Record<string, { described: string; label: string; marked: boolean }>;

// Runs inside the page, before the submit with `old` null and after it with
// what the first run collected. One function, because a function that runs in
// the page can use nothing from outside.
function readForm([after, old]: readonly [number, Before | null]): {
  before: Before;
  state: FormState;
} {
  const { selector, deepFocus, rendered } = globalThis.__wardA11y;
  const recorder = globalThis.__wardA11yRecorder;
  type Field = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
  const all = recorder.find("input, select, textarea, [aria-invalid]");
  const tidy = (text: string | null | undefined): string =>
    (text ?? "").replace(/\s+/g, " ").trim();

  const group = (el: Element): Element[] => {
    if (!(el instanceof HTMLInputElement) || el.type !== "radio" || el.name === "") return [el];
    return all.filter(
      (other) =>
        other instanceof HTMLInputElement &&
        other.type === "radio" &&
        other.name === el.name &&
        other.form === el.form,
    );
  };
  // The field, its group and what holds the group: a mark on any of them is
  // a mark on the field.
  const parts = (el: Element): Element[] => {
    const members = group(el);
    const holder =
      members.length > 1 ? el.closest('fieldset, [role="radiogroup"], [role="group"]') : null;
    return holder ? [...members, holder] : members;
  };
  const marked = (el: Element): boolean =>
    parts(el).some((one) => !["", "false", null].includes(one.getAttribute("aria-invalid")));
  const shownText = (el: Element | null): string =>
    el?.checkVisibility({ visibilityProperty: true }) ? tidy(el.textContent) : "";
  const join = (texts: string[]): string => tidy([...new Set(texts)].join(" "));
  const described = (el: Element): string =>
    join(
      parts(el).flatMap((one) =>
        ["aria-describedby", "aria-errormessage", "aria-labelledby"].flatMap((name) =>
          (one.getAttribute(name) ?? "")
            .split(/\s+/)
            .filter((id) => id !== "")
            .map((id) => shownText(document.getElementById(id))),
        ),
      ),
    );
  const label = (el: Element): string =>
    join(parts(el).flatMap((one) => [...((one as Field).labels ?? [])].map(shownText)));
  const keyOf = (el: Element): string =>
    el.id !== "" ? `#${el.id}` : ((el as Field).name ?? "") || selector(el);

  const before: Before = {};
  for (const el of all) {
    before[keyOf(el)] = { described: described(el), label: label(el), marked: marked(el) };
  }
  const state: FormState = { fields: [], onSummary: false };
  if (old === null) return { before, state };

  // The form that was submitted: the last thing with focus that belongs to
  // one. Unknown when the page is a new one, and then only marks and links tell.
  const form =
    recorder
      .focusedSince(after)
      .map((el) => (el as Field).form ?? null)
      .findLast((one) => one !== null) ?? null;

  // In-page links, and the field each one leads to.
  const leadsTo = (link: Element, field: Element): boolean => {
    const { hash, pathname } = link as HTMLAnchorElement;
    if (hash.length < 2 || pathname !== location.pathname) return false;
    const target = document.getElementById(decodeURIComponent(hash.slice(1)));
    if (!target) return false;
    const label = target instanceof HTMLLabelElement ? target.control : null;
    return parts(field).some((one) => one === target || one === label || target.contains(one));
  };
  const focus = deepFocus();
  // The summary is the nearest block around the focus that links to a field.
  // With focus on one of its links, the search starts at the list around it.
  const summaryLinks = (): Element[] => {
    for (
      let up = focus?.closest("a")?.closest("ul, ol, div, section") ?? focus;
      up && !up.matches("form, fieldset, main, body, html, [role='dialog'], dialog");
      up = up.parentElement
    ) {
      const links = [...up.querySelectorAll("a[href]")];
      if (links.some((link) => all.some((field) => leadsTo(link, field)))) return links;
    }
    return [];
  };
  const links = summaryLinks();

  const seen = new Set<Element>();
  for (const el of all) {
    const [first = el] = group(el);
    if (seen.has(first)) continue;
    const invalid =
      marked(first) ||
      (form !== null && (first as Field).form === form && first.matches(":invalid")) ||
      links.some((link) => leadsTo(link, first));
    if (!invalid || !rendered(first)) continue;
    seen.add(first);
    const was = old[keyOf(first)];
    const text = described(first);
    // An error text inside the label counts when the label changed. The plain
    // label of a field ties it to nothing.
    const fresh =
      (text !== "" && (was === undefined || was.marked || text !== was.described)) ||
      (was !== undefined && label(first) !== was.label);
    state.fields.push({
      target: selector(first),
      marked: marked(first),
      tied: fresh ? "error" : text === "" ? "nothing" : "hint",
      linked: links.some((link) => leadsTo(link, first)),
    });
  }
  state.onSummary = links.length > 0;
  return { before, state };
}

// Submits a form that has errors in it and checks that each field with an
// error is marked, tied to its error text and linked from a summary that has
// focus. A field counts as wrong when it has aria-invalid, when the browser
// says so (:invalid, in the form that was submitted) or when the summary
// links to it.
export async function expectFormErrors(
  page: Page,
  ctx: CheckContext,
  submit: () => unknown,
  { timeout = PATIENCE_MS }: WaitOptions = {},
): Promise<Finding[]> {
  const mark = await setMark(page);
  const { before } = await page.evaluate(readForm, [mark.seq, null] as const);
  await submit();
  const read = async (): Promise<FormState> => {
    // In a new page every focus counts, since the mark was set in the old one.
    const after = (await reloadedSince(page, mark)) ? 0 : mark.seq;
    return (await page.evaluate(readForm, [after, before] as const)).state;
  };

  const good = await poll(timeout, async () => {
    const { fields, onSummary } = await read();
    const fine = fields.every((one) => one.marked && one.tied === "error" && one.linked);
    return onSummary && fields.length > 0 && fine ? true : null;
  });
  if (good) return [];

  const { fields, onSummary } = await read();
  if (fields.length === 0) {
    throw new Error(
      `ward-a11y: a11y.expectFormErrors() waited ${timeout / 1000} s and no field has an error. Submit the form with a value that is refused.`,
    );
  }
  const out: Finding[] = [];
  for (const { target, marked, tied, linked } of fields) {
    if (!marked) {
      out.push(
        finding(
          "forms/error-unmarked",
          ctx.where,
          target,
          'This field has an error and no aria-invalid="true", so a screen reader does not say it is wrong.',
        ),
      );
    }
    if (tied !== "error") {
      const why =
        tied === "hint"
          ? "The text it is tied to is the same as before the submit, so it is a hint and not the error."
          : "Nothing ties it to a text.";
      out.push(
        finding(
          "forms/error-unlinked",
          ctx.where,
          target,
          `This field has an error. ${why} Point aria-describedby at the error text (WCAG 3.3.1, 1.3.1 and 4.1.2).`,
        ),
      );
    }
    if (onSummary && !linked) {
      out.push(
        finding(
          "forms/error-summary",
          ctx.where,
          target,
          "The error summary has no link to this field.",
        ),
      );
    }
  }
  if (!onSummary) {
    const focus = await focusNow(page, mark);
    out.push(
      focus.onBody
        ? onBody(ctx.where, "after the form was refused")
        : finding(
            "forms/error-summary",
            ctx.where,
            focus.target,
            "Focus is here after the form was refused, and not on an error summary with a link to each field.",
          ),
    );
  }
  return out;
}
````

Patch `packages/a11y/src/route.ts`:

````diff
diff --git a/packages/a11y/src/route.ts b/packages/a11y/src/route.ts
index 32f48b0..488b98e 100644
--- a/packages/a11y/src/route.ts
+++ b/packages/a11y/src/route.ts
@@ -15,7 +15,14 @@ import { getRunOptions, metaOf, readyAdvice, readyFor, storageFor } from "./opti
 import { isNotFoundPage, normalizeRoute, routeOfUrl, sameWhere } from "./paths.ts";
 import { readBaselineText, updateRecord, writeRecord } from "./records.ts";
 import { ATTACHMENT, describeEntry, failureMessage, type RouteReport } from "./report.ts";
-import { type Finding, oneLine, RULES, RunError, WHOLE_RUN_RULES } from "./rules.ts";
+import {
+  type Finding,
+  oneLine,
+  RULES,
+  RunError,
+  SCENARIO_RULES,
+  WHOLE_RUN_RULES,
+} from "./rules.ts";
 
 export interface Check {
   name: string;
@@ -162,7 +169,10 @@ export async function showsNotFound(page: Page, selector: string): Promise<boole
 // The rule ids a check group owns, by the group's name.
 const rulesOf = (group: string): string[] =>
   Object.keys(RULES).filter(
-    (rule) => rule.startsWith(`${group}/`) && !WHOLE_RUN_RULES.includes(rule),
+    (rule) =>
+      rule.startsWith(`${group}/`) &&
+      !WHOLE_RUN_RULES.includes(rule) &&
+      !SCENARIO_RULES.includes(rule),
   );
 
 // The rule ids a group ran in this theme.
````

Patch `packages/a11y/src/rules.ts`:

````diff
diff --git a/packages/a11y/src/rules.ts b/packages/a11y/src/rules.ts
index 49b196b..b28a5d9 100644
--- a/packages/a11y/src/rules.ts
+++ b/packages/a11y/src/rules.ts
@@ -110,6 +110,15 @@ export const RULES = {
     title: "Focus returns to the element that opened the dialog",
   },
   "route/focus": { label: "house", title: "A route change moves focus to the new page's heading" },
+  "forms/error-unmarked": { label: "house", title: "A field with an error has aria-invalid" },
+  "forms/error-unlinked": {
+    label: "house",
+    title: "A field with an error is tied to its error text",
+  },
+  "forms/error-summary": {
+    label: "house",
+    title: "Focus lands on an error summary that links to each field with an error",
+  },
   "announce/missing": {
     label: "wcag",
     criterion: "4.1.3",
````

- [ ] **Step 4: Run them to see them pass**

Run in `packages/a11y`: `npx playwright test form && npm run lint && npm run typecheck && npm test`
Expected: the 14 new tests and every test in `forms.spec.ts` pass, unit 224.

- [ ] **Step 5: Commit**

```bash
git add packages/a11y/src/checks/formErrors.ts packages/a11y/src/rules.ts packages/a11y/src/route.ts packages/a11y/e2e/form-errors.spec.ts packages/a11y/fixtures/site/forms/error-summary packages/a11y/fixtures/site/forms/error-unlinked packages/a11y/fixtures/site/forms/error-unmarked
git commit -m "Check that a refused form marks, ties and links each field with an error"
```

---

### Task 7: The `a11y` fixture

**Files:**
- Create: `packages/a11y/src/scenario.ts`, `packages/a11y/test/scenario.test.ts`
- Modify: `packages/a11y/src/{fixture,index,options,guard,records,report}.ts`, `packages/a11y/test/{report,meta}.test.ts`, `packages/a11y/fixtures/variants.mjs`, `packages/a11y/fixtures/consumer/e2e/a11y/types.check.ts`

**Interfaces:**
- Consumes: the six helpers from Tasks 3 to 6, `installRecorder`, `matchFindings`, `checkBaseline`, `writeRecord`, `updateRecord`, `failureMessage`, `ATTACHMENT`.
- Produces, exported from the package: `A11y` with `audit`, `auditDialog`, `expectAnnouncement`, `expectNoAnnouncement`, `expectRouteChange` and `expectFormErrors`, and the types `Action`, `PerLanguage`, `AnnouncementOptions`, `WaitOptions`.
- Produces, for Task 8: `RunRecord.scenario?: string` and `RecordAt.scenario?: string`, the scenario's file and full title, missing for a route test. A scenario's record has `finished: true` only when its body passed. `isRouteTitle(title): boolean` in `src/options.ts`.

The auto fixture `wardA11yGuard` now hands a `Scenario` to the `a11y` fixture. It installs the recorder and writes a started record before the first hook runs, and it compares the findings after the last line of the test. A test cannot catch an error from a fixture, so that is where the scenario fails.

- [ ] **Step 1: Write the failing tests**

Patch `packages/a11y/test/meta.test.ts`:

````diff
diff --git a/packages/a11y/test/meta.test.ts b/packages/a11y/test/meta.test.ts
index ce3449a..e15ae6c 100644
--- a/packages/a11y/test/meta.test.ts
+++ b/packages/a11y/test/meta.test.ts
@@ -146,6 +146,14 @@ const GUARDS: Record<string, [file: string, text: string]> = {
     "fixtures/variants.mjs",
     'name: "walk-limit"',
   ],
+  "a scenario finding the test itself swallows": [
+    "fixtures/variants.mjs",
+    'name: "scenario-finding"',
+  ],
+  "a helper nobody awaits, a missing language, a title like a route, no page yet": [
+    "fixtures/variants.mjs",
+    'name: "scenario-errors"',
+  ],
   "a page name or build folder with a line break": [
     "test/global-setup.test.ts",
     "a page name with a line break",
````

Patch `packages/a11y/test/report.test.ts`:

````diff
diff --git a/packages/a11y/test/report.test.ts b/packages/a11y/test/report.test.ts
index c95bf2d..539218c 100644
--- a/packages/a11y/test/report.test.ts
+++ b/packages/a11y/test/report.test.ts
@@ -272,3 +272,19 @@ test("a run red only from a double match never says No findings or No new findin
   const spoofed = summaryTable([report({ doubled: ["a\n::error::x"] })]);
   assert.doesNotMatch(spoofed, startsACommand);
 });
+
+test("an annotation counts scenarios apart from routes", () => {
+  const at = (where: string): RouteReport => ({
+    project: "dark-nb",
+    where,
+    failing: [finding("announce/repeated", where, "#status", "Twice.")],
+    known: [],
+    warnings: [],
+    doubled: [],
+  });
+  assert.match(annotations([at("saves")])[0] ?? "", /1 finding in 1 scenario\./);
+  assert.match(
+    annotations([at("saves"), at("/")])[0] ?? "",
+    /2 findings on 1 route and in 1 scenario\./,
+  );
+});
````

New file `packages/a11y/test/scenario.test.ts`:

````ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { entryKey } from "../src/baseline.ts";
import { isRouteTitle, routeTitle } from "../src/options.ts";
import { finding } from "../src/rules.ts";
import { mergeFindings } from "../src/scenario.ts";

test("one element that fails one rule twice is one finding with both messages", () => {
  const one = (message: string, target = "#status") =>
    finding("announce/assertive", "saves", target, message);
  const merged = mergeFindings([one("First."), one("Second."), one("First."), one("Other.", "#x")]);
  assert.deepEqual(
    merged.map((found) => [found.target, found.message]),
    [
      ["#status", "First. And later: Second."],
      ["#x", "Other."],
    ],
  );
  assert.equal(new Set(merged.map(entryKey)).size, merged.length);
});

test("a route test is told by its marker, and a scenario may talk about one", () => {
  assert.equal(isRouteTitle(routeTitle("nb", "/")), true);
  assert.equal(isRouteTitle("opens a11y:nb /about"), false);
  assert.equal(isRouteTitle("saving a filter announces the result"), false);
});
````

Patch `packages/a11y/fixtures/consumer/e2e/a11y/types.check.ts`:

````diff
diff --git a/packages/a11y/fixtures/consumer/e2e/a11y/types.check.ts b/packages/a11y/fixtures/consumer/e2e/a11y/types.check.ts
index 2d0d9f0..8ea98e6 100644
--- a/packages/a11y/fixtures/consumer/e2e/a11y/types.check.ts
+++ b/packages/a11y/fixtures/consumer/e2e/a11y/types.check.ts
@@ -6,4 +6,8 @@ defineA11yConfig({ build: 1, themes: ["dark"], languages: { nb: { routes: ["/"]
 test.skip("types only", ({ a11y }) => {
   // @ts-expect-error a route is text, or one text per language
   a11y.route(5);
+  // @ts-expect-error a message is text, or one text per language
+  a11y.expectAnnouncement(5, () => undefined);
+  // @ts-expect-error a helper takes the action as a function, so it knows when to start
+  a11y.expectNoAnnouncement(Promise.resolve());
 });
````

Patch `packages/a11y/fixtures/variants.mjs`:

````diff
diff --git a/packages/a11y/fixtures/variants.mjs b/packages/a11y/fixtures/variants.mjs
index 381577c..5e47580 100644
--- a/packages/a11y/fixtures/variants.mjs
+++ b/packages/a11y/fixtures/variants.mjs
@@ -320,6 +320,68 @@ const suite = (call) =>
 defineSuite((title, body) => ${call}(title, body));
 `;
 
+// The scenario variants run on one small page in one theme, so they add
+// seconds and not minutes: its button saves, its link opens a dialog.
+const STEPS = (lang, title, saved) =>
+  page({
+    lang,
+    title,
+    head: `${THEME}<style>button, a { display: inline-block; min-width: 44px; min-height: 44px; }</style>`,
+    body: `<main><h1 tabindex="-1">${title}</h1><button id="save" type="button">OK</button> <button id="open" type="button">Dialog</button> <a href="#next">Next</a></main>
+    <dialog aria-label="${title}"><button type="button">OK</button></dialog>
+    <script>
+      const by = (css) => document.querySelector(css);
+      by("#save").addEventListener("click", () => { by('[role="status"]').textContent = "${saved}"; });
+      by("#open").addEventListener("click", () => by("dialog").showModal());
+      by("a").addEventListener("click", () => setTimeout(() => by("h1").focus(), 50));
+    </script>`,
+  });
+
+const SCENARIO = {
+  remove: ["site/about", "site/en/about.html", "e2e/a11y/lang.spec.ts"],
+  files: {
+    "site/index.html": STEPS("nb", "Forside", "Lagret"),
+    "site/en/index.html": STEPS("en", "Front page", "Saved"),
+    "playwright.a11y.config.ts": config({
+      build: "site",
+      themes: ["dark"],
+      languages: { nb: { routes: ["/"] }, en: { routes: ["/en/"] } },
+    }),
+  },
+};
+
+const scenarios = (body) => `import { test } from "@malinfossum/ward-a11y";
+
+const home = { nb: "/", en: "/en/" };
+const saved = { nb: "Lagret", en: "Saved" };
+${body}`;
+
+const SAVES = scenarios(`
+test("saving announces the result", async ({ page, a11y }) => {
+  await page.goto(a11y.route(home));
+  await a11y.expectAnnouncement(saved, () => page.locator("#save").click());
+});
+`);
+
+// Says it twice, and the scenario swallows whatever the helper throws.
+const TWICE = scenarios(`
+test("saving announces the result", async ({ page, a11y }) => {
+  await page.goto(a11y.route(home));
+  try {
+    await a11y.expectAnnouncement(saved, async () => {
+      await page.locator("#save").click();
+      await page.waitForTimeout(100);
+      await page.locator("#save").click();
+    });
+  } catch {}
+});
+`);
+const TWICE_ENTRY = {
+  where: "saving announces the result",
+  rule: "announce/repeated",
+  target: "body > div",
+};
+
 // One theme, one language and two routes. A variant that proves one thing
 // about one page needs no more, and every route test it leaves out is about
 // four seconds of the node job. The others keep the consumer's own config,
@@ -956,4 +1018,103 @@ defineSuite((title, body) =>
     output: [/suite\/walk-limit/, /\b1 failed\b/, /\b5 passed\b/],
     absent: [/"reason": ""/, /not in the baseline/, /Test timeout of \d+ms exceeded/],
   },
+  {
+    // Every helper on a page that does it right, in both languages, with the
+    // page loaded by a hook, before the test itself has begun.
+    name: "scenario-clean",
+    ...SCENARIO,
+    files: {
+      ...SCENARIO.files,
+      "e2e/a11y/steps.spec.ts": scenarios(`
+test.beforeEach(async ({ page, a11y }) => {
+  await page.goto(a11y.route(home));
+});
+
+test("every helper passes", async ({ page, a11y }) => {
+  await a11y.audit();
+  await a11y.audit("main");
+  await a11y.expectAnnouncement(saved, () => page.locator("#save").click());
+  await a11y.expectNoAnnouncement(() => page.keyboard.press("Tab"));
+  await a11y.auditDialog(() => page.locator("#open").click());
+  await a11y.expectRouteChange(() => page.getByRole("link").click());
+});
+`),
+    },
+    env: { CI: "1" },
+    exit: 0,
+    output: [/\b4 passed\b/],
+    summary: [/No findings\./],
+  },
+  {
+    // The finding fails the test after its last line, so a try around the
+    // helper hides nothing.
+    name: "scenario-finding",
+    ...SCENARIO,
+    files: { ...SCENARIO.files, "e2e/a11y/steps.spec.ts": TWICE },
+    args: ["steps.spec.ts", "--project", "dark-nb"],
+    env: { GITHUB_ACTIONS: "true" },
+    exit: 1,
+    output: [
+      /saving announces the result \(dark-nb\): 1 finding not in the baseline/,
+      /house rule {2}announce\/repeated {2}body > div/,
+      /"where": "saving announces the result"/,
+      /^::error title=ward-a11y announce\/repeated::house rule: 1 finding in 1 scenario\./m,
+    ],
+    summary: [/\| saving announces the result \| house rule \| announce\/repeated \| 1 \|/],
+  },
+  {
+    // One entry covers the scenario in both languages.
+    name: "scenario-known",
+    ...SCENARIO,
+    files: {
+      ...SCENARIO.files,
+      "e2e/a11y/steps.spec.ts": TWICE,
+      "a11y-baseline.json": baseline(TWICE_ENTRY),
+    },
+    exit: 0,
+    output: [/\b4 passed\b/, /1 known finding, listed in the baseline/],
+  },
+  {
+    // What a scenario can get wrong about the package, one test each.
+    name: "scenario-errors",
+    ...SCENARIO,
+    files: {
+      ...SCENARIO.files,
+      "e2e/a11y/steps.spec.ts": scenarios(`
+test("a helper nobody awaits", async ({ page, a11y }) => {
+  await page.goto(a11y.route(home));
+  a11y.expectAnnouncement(saved, () => page.locator("#save").click());
+});
+
+test("a language with no text", async ({ page, a11y }) => {
+  await page.goto(a11y.route(home));
+  await a11y.expectAnnouncement({ en: "Saved" }, () => page.locator("#save").click());
+});
+
+test("/ as a title", async () => {});
+
+test("an error the scenario catches", async ({ page, a11y }) => {
+  await page.goto(a11y.route(home));
+  await a11y.expectNoAnnouncement(() => page.locator("#save").click());
+  await a11y.auditDialog(() => page.locator("#save").click(), { timeout: 200 }).catch(() => {});
+});
+
+test("no page yet", async ({ a11y }) => {
+  await a11y.expectNoAnnouncement(() => undefined);
+});
+`),
+    },
+    args: ["steps.spec.ts", "--project", "dark-nb"],
+    exit: 1,
+    output: [
+      /\b5 failed\b/,
+      /a11y\.auditDialog\(\) failed: .*no dialog opened.* The scenario caught that error/,
+      // What an earlier step found is still in the list.
+      /house rule {2}announce\/unexpected {2}body > div/,
+      /a11y\.expectAnnouncement\(\) was still running when the scenario ended/,
+      /a11y\.expectAnnouncement\(\) has no value for the language "nb"/,
+      /the scenario title \/ as a title starts with \//,
+      /no page is open yet/,
+    ],
+  },
 ];
````

- [ ] **Step 2: Run them to see them fail**

Run in `packages/a11y`: `npm test; npm run test:a11y -- scenario-finding`
Expected: `test/scenario.test.ts` FAILS on the missing `src/scenario.ts`, and the new test in `test/report.test.ts` on "1 finding on 1 route". The variant FAILS: its scenario passes, because the `try` around the helper swallows the call to a function that is not there yet.

- [ ] **Step 3: Write the collector and wire the fixture**

Patch `packages/a11y/src/fixture.ts`:

````diff
diff --git a/packages/a11y/src/fixture.ts b/packages/a11y/src/fixture.ts
index a09cc16..b90e32c 100644
--- a/packages/a11y/src/fixture.ts
+++ b/packages/a11y/src/fixture.ts
@@ -1,33 +1,34 @@
 import { test as base } from "@playwright/test";
 import { enterGuard, guardError, leaveGuard } from "./guard.ts";
-import { getRunOptions, metaOf, perLanguage, storageFor } from "./options.ts";
+import { getRunOptions, metaOf, storageFor } from "./options.ts";
+import { installRecorder } from "./recorder.ts";
 import { updateRecord } from "./records.ts";
 import { addStorage } from "./route.ts";
-
-export interface A11y {
-  // The language and the theme of the project this test runs in.
-  readonly lang: string;
-  readonly theme: string;
-  // Picks this language's route from one value per language.
-  route(perLanguage: string | Record<string, string>): string;
-}
+import { type A11y, Scenario, scenarioHelpers } from "./scenario.ts";
 
 // The guard runs for every test under defineA11yConfig(), whether the test
 // asks for a11y or not. It writes the theme and the language before the first
 // load, and when the test was a route test it writes the final status, the
 // expected status and the retry into the route's run record, so the teardown
-// can tell a route test whose failure the suite file hid. Both fixtures throw
-// under a config defineA11yConfig() did not make: the repo's functional
-// Playwright config must ignore e2e/a11y/.
-// biome-ignore lint/suspicious/noConfusingVoidType: Playwright types a fixture with no value as void, so use() takes no argument
-export const test = base.extend<{ a11y: A11y; wardA11yGuard: void }>({
+// can tell a route test whose failure the suite file hid. Every other test is
+// a scenario: the recorder goes in before its first load, also when a
+// beforeEach hook loads the page, and the guard fails it at the end with what
+// its helpers found. A test cannot catch that. Both fixtures throw under a
+// config defineA11yConfig() did not make: the repo's functional Playwright
+// config must ignore e2e/a11y/.
+export const test = base.extend<{ a11y: A11y; wardA11yGuard: Scenario }>({
   wardA11yGuard: [
     async ({ page }, use, testInfo) => {
       const options = getRunOptions();
       const meta = metaOf(testInfo.project);
       await addStorage(page, storageFor(options, meta.theme, meta.lang));
+      const scenario = new Scenario(testInfo, meta.lang);
+      if (scenario.active) {
+        await installRecorder(page.context());
+        scenario.start();
+      }
       enterGuard(testInfo.testId);
-      await use();
+      await use(scenario);
       const misuse = guardError(testInfo.testId);
       const at = leaveGuard(testInfo.testId);
       if (at) {
@@ -37,22 +38,17 @@ export const test = base.extend<{ a11y: A11y; wardA11yGuard: void }>({
           retry: testInfo.retry,
         });
       }
+      const failure = scenario.active ? await scenario.finish(testInfo) : undefined;
       // A test that ran a second route fails, also when the suite file
       // caught the error.
       if (misuse) throw new Error(misuse);
+      if (failure) throw new Error(failure);
     },
     { auto: true },
   ],
-  // biome-ignore lint/correctness/noEmptyPattern: Playwright reads what a fixture needs from this pattern, and a11y needs no other fixture
-  a11y: async ({}, use, testInfo) => {
-    const options = getRunOptions();
+  a11y: async ({ page, wardA11yGuard }, use, testInfo) => {
     const meta = metaOf(testInfo.project);
-    await use({
-      lang: meta.lang,
-      theme: meta.theme,
-      route: (value) =>
-        perLanguage(value, meta.lang, Object.keys(options.languages), "a11y.route()"),
-    });
+    await use(scenarioHelpers(page, wardA11yGuard, getRunOptions(), meta, testInfo.title));
   },
 });
 
````

Patch `packages/a11y/src/guard.ts`:

````diff
diff --git a/packages/a11y/src/guard.ts b/packages/a11y/src/guard.ts
index 6d9ac71..364230e 100644
--- a/packages/a11y/src/guard.ts
+++ b/packages/a11y/src/guard.ts
@@ -10,6 +10,9 @@ export interface RecordAt {
   where: string;
   // testInfo.repeatEachIndex: each repeat of a route test has its own record.
   repeat: number;
+  // The file and full title of a scenario, so two that share a title keep a
+  // record each. Missing for a route test.
+  scenario?: string;
 }
 
 let guarded: string | undefined;
````

Patch `packages/a11y/src/index.ts`:

````diff
diff --git a/packages/a11y/src/index.ts b/packages/a11y/src/index.ts
index a0b0cf4..ac8cec4 100644
--- a/packages/a11y/src/index.ts
+++ b/packages/a11y/src/index.ts
@@ -1,6 +1,9 @@
+export type { AnnouncementOptions } from "./checks/announce.ts";
+export type { WaitOptions } from "./checks/routeChange.ts";
 export { defineA11yConfig } from "./config.ts";
-export { type A11y, expect, test } from "./fixture.ts";
+export { expect, test } from "./fixture.ts";
 export type { A11yOptions, LanguageOptions } from "./options.ts";
 export type { Finding } from "./rules.ts";
+export type { A11y, Action, PerLanguage } from "./scenario.ts";
 export { defineSuite, type Register, type RouteBody } from "./suite.ts";
 export { testedPlaywright } from "./version.ts";
````

Patch `packages/a11y/src/options.ts`:

````diff
diff --git a/packages/a11y/src/options.ts b/packages/a11y/src/options.ts
index 8de1d6d..b0d78c9 100644
--- a/packages/a11y/src/options.ts
+++ b/packages/a11y/src/options.ts
@@ -103,6 +103,9 @@ export const projectName = (theme: string, lang: string): string => `${theme}-${
 // filter reads, so a scenario must never start its title with it.
 export const routeTitle = (lang: string, route: string): string => `a11y:${lang} ${route}`;
 
+// Whether a test is a route test, by the marker defineSuite() gives it.
+export const isRouteTitle = (title: string): boolean => /^a11y:\S+ \//.test(title);
+
 const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
 
 // Matches the route tests of every language but this one. Playwright tests it
````

Patch `packages/a11y/src/records.ts`:

````diff
diff --git a/packages/a11y/src/records.ts b/packages/a11y/src/records.ts
index e27a6ff..ea9999a 100644
--- a/packages/a11y/src/records.ts
+++ b/packages/a11y/src/records.ts
@@ -35,6 +35,8 @@ export interface RunRecord extends RouteReport {
   // unless the command line set --repeat-each. Each repeat keeps its own
   // record, so a later repeat never writes over what an earlier one found.
   repeat: number;
+  // The file and full title when this is a scenario. Missing for a route test.
+  scenario?: string;
 }
 
 const recordsDir = (configDir: string): string => join(configDir, "a11y-results", ".run");
@@ -52,9 +54,13 @@ function ifExists<T>(read: () => T): T | null {
 
 // A hash, because a scenario's title can hold what a file name cannot. The
 // repeat is part of it: --repeat-each runs a route more than once in one
-// project, and one file would keep only the repeat that wrote last.
-function recordFile({ configDir, project, where, repeat }: RecordAt): string {
-  const name = createHash("sha256").update(`${project}\n${where}\n${repeat}`).digest("hex");
+// project, and one file would keep only the repeat that wrote last. So is a
+// scenario's full title: two scenarios may share the last part, which the teardown
+// reports.
+function recordFile({ configDir, project, where, repeat, scenario = "" }: RecordAt): string {
+  const name = createHash("sha256")
+    .update(`${project}\n${where}\n${repeat}\n${scenario}`)
+    .digest("hex");
   return join(recordsDir(configDir), `${name.slice(0, 32)}.json`);
 }
 
@@ -63,7 +69,7 @@ export function writeRecord(configDir: string, record: RunRecord): void {
   writeFileSync(recordFile({ configDir, ...record }), JSON.stringify(record));
 }
 
-// Changes some fields of a record already written. A route that wrote no
+// Changes some fields of a record already written. A test that wrote no
 // record never started, so there is nothing to change.
 export function updateRecord(at: RecordAt, change: Partial<RunRecord>): void {
   const file = recordFile(at);
````

Patch `packages/a11y/src/report.ts`:

````diff
diff --git a/packages/a11y/src/report.ts b/packages/a11y/src/report.ts
index 86b3a76..4f597be 100644
--- a/packages/a11y/src/report.ts
+++ b/packages/a11y/src/report.ts
@@ -180,7 +180,7 @@ export function summaryTable(reports: RouteReport[]): string {
   return [
     "### ward-a11y",
     "",
-    "| Route | Label | Rule | Count |",
+    "| Route or scenario | Label | Rule | Count |",
     "|---|---|---|---|",
     ...sorted.map(
       (row) =>
@@ -191,6 +191,17 @@ export function summaryTable(reports: RouteReport[]): string {
   ].join("\n");
 }
 
+// "on 2 routes", "in 1 scenario" or both: a where that starts with a slash is
+// a route.
+function placesOf(wheres: ReadonlySet<string>): string {
+  const routes = [...wheres].filter((where) => where.startsWith("/")).length;
+  const scenarios = wheres.size - routes;
+  return [
+    ...(routes > 0 ? [`on ${plural(routes, "route")}`] : []),
+    ...(scenarios > 0 ? [`in ${plural(scenarios, "scenario")}`] : []),
+  ].join(" and ");
+}
+
 // One annotation per rule, so a pull request shows ten rules and not three
 // hundred elements.
 export function annotations(reports: RouteReport[]): string[] {
@@ -205,7 +216,7 @@ export function annotations(reports: RouteReport[]): string[] {
   }
   return [...rules.values()].map(({ first, keys, routes }) => {
     const kind = first.label === "warning" ? "warning" : "error";
-    const text = `${labelText(first)}: ${plural(keys.size, "finding")} on ${plural(routes.size, "route")}. First: ${first.where} ${first.target}: ${first.message} Fix: ${first.help}`;
+    const text = `${labelText(first)}: ${plural(keys.size, "finding")} ${placesOf(routes)}. First: ${first.where} ${first.target}: ${first.message} Fix: ${first.help}`;
     return `::${kind} title=${escapeProperty(`ward-a11y ${first.rule}`)}::${escapeData(oneLine(text))}`;
   });
 }
````

New file `packages/a11y/src/scenario.ts`:

````ts
import { dirname } from "node:path";
import type { Locator, Page, TestInfo } from "@playwright/test";
import { checkBaseline, matchFindings, utcDay } from "./baseline.ts";
import {
  type AnnouncementOptions,
  expectAnnouncement,
  expectNoAnnouncement,
} from "./checks/announce.ts";
import { audit } from "./checks/audit.ts";
import { auditDialog } from "./checks/dialog.ts";
import { expectFormErrors } from "./checks/formErrors.ts";
import { expectRouteChange, type WaitOptions } from "./checks/routeChange.ts";
import type { CheckContext } from "./checks/types.ts";
import type { RecordAt } from "./guard.ts";
import { type A11yOptions, isRouteTitle, type ProjectMeta, perLanguage } from "./options.ts";
import { readBaselineText, updateRecord, writeRecord } from "./records.ts";
import { ATTACHMENT, describeEntry, failureMessage, type RouteReport } from "./report.ts";
import { type Finding, oneLine } from "./rules.ts";

export type PerLanguage = string | Record<string, string>;
// What a helper runs and watches: a click, a key press, a fill and a submit.
export type Action = () => unknown;

export interface A11y {
  // The language and the theme of the project this test runs in.
  readonly lang: string;
  readonly theme: string;
  // Picks this language's route from one value per language.
  route(perLanguage: PerLanguage): string;
  // axe and the 44 px targets on the page as it is now, or on one element of it.
  audit(scope?: string | Locator): Promise<void>;
  // Opens a modal dialog and checks focus in, Tab, axe, Escape and focus back.
  auditDialog(open: Action, options?: WaitOptions): Promise<void>;
  // The action announces exactly this text, once.
  expectAnnouncement(
    text: PerLanguage,
    action: Action,
    options?: AnnouncementOptions,
  ): Promise<void>;
  // Nothing is announced until 500 ms after the action.
  expectNoAnnouncement(action: Action): Promise<void>;
  // The URL changes and focus lands on the new page's h1.
  expectRouteChange(action: Action, options?: WaitOptions): Promise<void>;
  // The submit is refused, and each field with an error says so.
  expectFormErrors(submit: Action, options?: WaitOptions): Promise<void>;
}

// One finding per element and rule, as in a route test: one baseline entry
// covers one element. A scenario may look at the same element in two states,
// and then the finding keeps both messages.
export function mergeFindings(findings: readonly Finding[]): Finding[] {
  const byKey = new Map<string, Finding>();
  for (const found of findings) {
    const key = `${found.rule}\n${found.target}`;
    const seen = byKey.get(key);
    if (seen === undefined) byKey.set(key, found);
    else if (!seen.message.includes(found.message)) {
      byKey.set(key, { ...seen, message: `${seen.message} And later: ${found.message}` });
    }
  }
  return [...byKey.values()];
}

// Holds what the helpers of one scenario find. A helper never throws on a
// finding: the scenario goes on, and it fails once at the end with the full
// list, held against the baseline as a route test's list is.
export class Scenario {
  readonly #findings: Finding[] = [];
  readonly #running: string[] = [];
  #threw: string | undefined;
  readonly #at: RecordAt;
  readonly #lang: string;
  // False for a route test, which has no scenario of its own.
  readonly #active: boolean;

  constructor(testInfo: TestInfo, lang: string) {
    this.#lang = lang;
    this.#active = !isRouteTitle(testInfo.title);
    this.#at = {
      configDir: dirname(testInfo.config.configFile ?? ""),
      project: testInfo.project.name,
      where: testInfo.title,
      repeat: testInfo.repeatEachIndex,
      // The file, the describe blocks and the title. testId will not do: each
      // --repeat-each run has its own.
      scenario: testInfo.titlePath.join("\n"),
    };
  }

  get active(): boolean {
    return this.#active;
  }

  // Leaves a record before the test's first line runs, so the teardown can
  // tell a scenario that failed from one that never ran.
  start(): void {
    // A baseline entry's where is a route when it starts with a slash.
    if (this.#at.where.startsWith("/")) {
      throw new Error(
        `ward-a11y: the scenario title ${oneLine(this.#at.where)} starts with /, which the baseline reads as a route. Start it with a word.`,
      );
    }
    this.#write(this.#report([]), [], false);
  }

  async run(name: string, helper: () => Promise<Finding[]>): Promise<void> {
    if (!this.#active) {
      throw new Error(
        `ward-a11y: a11y.${name}() ran in a route test. Write a scenario of its own: a test in another file under e2e/a11y/.`,
      );
    }
    this.#running.push(name);
    try {
      this.#findings.push(...(await helper()));
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error);
      this.#threw ??= `a11y.${name}() failed: ${oneLine(text).replace(/^ward-a11y: /, "")}`;
      throw error;
    } finally {
      // One that is still here when the test ends was not awaited.
      this.#running.splice(this.#running.indexOf(name), 1);
    }
  }

  // Compares, writes the record and hangs the report on the test. Returns
  // what the test must fail with, if anything.
  async finish(testInfo: TestInfo): Promise<string | undefined> {
    const passed = testInfo.status === "passed";
    const [name] = this.#running;
    // A test that passed with a helper that did not come to its end checked
    // less than it says.
    const problem = name
      ? `a11y.${name}() was still running when the scenario ended, so what it found is lost. Put await in front of it.`
      : this.#threw &&
        `${this.#threw} The scenario caught that error, so the step was not checked.`;
    const { entries } = checkBaseline(readBaselineText(this.#at.configDir), utcDay(new Date()));
    const mine = entries.filter((entry) => entry.where === this.#at.where);
    const findings = mergeFindings(this.#findings);
    const { unlisted, known, multi, matched } = matchFindings(findings, mine);
    const report: RouteReport = {
      ...this.#report(unlisted),
      known,
      warnings: findings.filter((found) => found.label === "warning"),
      doubled: multi.map(describeEntry),
    };
    this.#write(report, matched, passed);
    await testInfo.attach(ATTACHMENT, {
      body: JSON.stringify(report),
      contentType: "application/json",
    });
    const reasons = [
      ...(passed && problem ? [`ward-a11y: ${problem}`] : []),
      ...(unlisted.length > 0 ? [failureMessage(report, multi)] : []),
    ];
    this.#status(testInfo, reasons.length > 0 ? "failed" : testInfo.status);
    return reasons.length > 0 ? reasons.join("\n\n") : undefined;
  }

  #report(failing: Finding[]): RouteReport {
    const { project, where } = this.#at;
    return { project, where, failing, known: [], warnings: [], doubled: [] };
  }

  #write(report: RouteReport, matched: string[], finished: boolean): void {
    const { configDir, repeat, scenario } = this.#at;
    writeRecord(configDir, {
      ...report,
      lang: this.#lang,
      title: "",
      matched,
      ran: [],
      finished,
      guarded: true,
      threw: false,
      repeat,
      ...(scenario ? { scenario } : {}),
    });
  }

  #status(testInfo: TestInfo, status: string | undefined): void {
    updateRecord(this.#at, {
      ...(status ? { status } : {}),
      expectedStatus: testInfo.expectedStatus,
      retry: testInfo.retry,
    });
  }
}

export function scenarioHelpers(
  page: Page,
  scenario: Scenario,
  options: A11yOptions,
  meta: ProjectMeta,
  where: string,
): A11y {
  const { lang, theme } = meta;
  const ctx: CheckContext = { where, lang, theme, primary: true };
  const mine = (value: PerLanguage, what: string): string =>
    perLanguage(value, lang, Object.keys(options.languages), what);
  return {
    lang,
    theme,
    route: (value) => mine(value, "a11y.route()"),
    audit: (scope) => scenario.run("audit", () => audit(page, ctx, scope)),
    auditDialog: (open, wait) =>
      scenario.run("auditDialog", () => auditDialog(page, ctx, open, wait)),
    expectAnnouncement: (text, action, wait) =>
      scenario.run("expectAnnouncement", async () =>
        expectAnnouncement(page, ctx, mine(text, "a11y.expectAnnouncement()"), action, wait),
      ),
    expectNoAnnouncement: (action) =>
      scenario.run("expectNoAnnouncement", () => expectNoAnnouncement(page, ctx, action)),
    expectRouteChange: (action, wait) =>
      scenario.run("expectRouteChange", () => expectRouteChange(page, ctx, action, wait)),
    expectFormErrors: (submit, wait) =>
      scenario.run("expectFormErrors", () => expectFormErrors(page, ctx, submit, wait)),
  };
}
````

- [ ] **Step 4: Run them to see them pass**

Run in `packages/a11y`: `npm run lint && npm run typecheck && npm test && npm run test:a11y -- scenario-clean scenario-finding scenario-known scenario-errors scenario-mjs repeat-each foreign-config`
Expected: unit 227 (224 + 3), `7 variants ok`.

- [ ] **Step 5: Commit**

```bash
git add packages/a11y/src/scenario.ts packages/a11y/src/fixture.ts packages/a11y/src/index.ts packages/a11y/src/options.ts packages/a11y/src/guard.ts packages/a11y/src/records.ts packages/a11y/src/report.ts packages/a11y/test/scenario.test.ts packages/a11y/test/report.test.ts packages/a11y/test/meta.test.ts packages/a11y/fixtures/variants.mjs packages/a11y/fixtures/consumer/e2e/a11y/types.check.ts
git commit -m "Give scenarios the helpers, and hold what they find against the baseline"
```

---

### Task 8: The whole-run checks for scenarios

**Files:**
- Create: `packages/a11y/src/filter.ts`, `packages/a11y/test/filter.test.ts`
- Modify: `packages/a11y/src/wholeRun.ts`, `packages/a11y/src/globalTeardown.ts`, `packages/a11y/test/{whole-run,meta}.test.ts`, `packages/a11y/fixtures/variants.mjs`

**Interfaces:**
- Consumes: `RunRecord.scenario` from Task 7, `SCENARIO_RULES` from Task 3, `FullConfig.argv` from Playwright.
- Produces: `filtersIn(argv: readonly string[]): string[]`; `WholeRunInput.filters?: string[]`.

What the teardown decides after this task:

| Case | In CI | On my machine |
|---|---|---|
| a route test is missing | error, as before | note, checks skipped, as before |
| every route ran, and a filter was on the command line | error that names the option | note, checks skipped |
| an entry for a scenario that finished and did not match it | error | error |
| an entry for a scenario that did not run, or skipped itself | error, "No scenario with that title ran" | error |
| a scenario that skipped itself | error | note |
| a scenario that failed on its own | note, checks skipped, the run is red already | the same |
| `test.fail()`, a retry, two scenarios with one title | error, filtered or not | error, filtered or not |

- [ ] **Step 1: Write the failing tests**

New file `packages/a11y/test/filter.test.ts`:

````ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { filtersIn } from "../src/filter.ts";

const run = (...args: string[]): string[] =>
  filtersIn(["node", "cli.js", "test", "-c", "playwright.a11y.config.ts", ...args]);

test("the package's own script and options that drop no test are no filter", () => {
  assert.deepEqual(run(), []);
  assert.deepEqual(run("--workers", "4", "--reporter=line", "--repeat-each", "2", "--quiet"), []);
  assert.deepEqual(run("--trace", "on", "-j", "2", "--debug", "--headed"), []);
});

test("every option that can drop a test is named, with its value left out", () => {
  assert.deepEqual(run("--grep", "lagrer"), ["--grep"]);
  assert.deepEqual(run("--grep=lagrer"), ["--grep"]);
  assert.deepEqual(run("-g", "lagrer"), ["-g"]);
  assert.deepEqual(run("-glagrer"), ["-g"]);
  assert.deepEqual(run("-G", "lagrer", "--project", "dark-nb"), ["-G", "--project"]);
  assert.deepEqual(run("--shard", "1/2", "--last-failed"), ["--shard", "--last-failed"]);
});

test("a file on the command line is a filter", () => {
  assert.deepEqual(run("e2e/a11y/suite.spec.ts"), ["e2e/a11y/suite.spec.ts"]);
  assert.deepEqual(run("--quiet", "dialog"), ["dialog"]);
  assert.deepEqual(run("--only-changed", "main"), ["--only-changed"]);
});
````

Patch `packages/a11y/test/meta.test.ts`:

````diff
diff --git a/packages/a11y/test/meta.test.ts b/packages/a11y/test/meta.test.ts
index e15ae6c..b170afd 100644
--- a/packages/a11y/test/meta.test.ts
+++ b/packages/a11y/test/meta.test.ts
@@ -150,10 +150,19 @@ const GUARDS: Record<string, [file: string, text: string]> = {
     "fixtures/variants.mjs",
     'name: "scenario-finding"',
   ],
+  "an entry for a scenario that is gone": ["fixtures/variants.mjs", 'name: "scenario-stale"'],
+  "a CI filter that drops only scenarios": [
+    "fixtures/variants.mjs",
+    'name: "scenario-filtered-ci"',
+  ],
   "a helper nobody awaits, a missing language, a title like a route, no page yet": [
     "fixtures/variants.mjs",
     'name: "scenario-errors"',
   ],
+  "a scenario told to fail, and two with one title": [
+    "fixtures/variants.mjs",
+    'name: "scenario-test-fail"',
+  ],
   "a page name or build folder with a line break": [
     "test/global-setup.test.ts",
     "a page name with a line break",
````

Patch `packages/a11y/test/whole-run.test.ts`:

````diff
diff --git a/packages/a11y/test/whole-run.test.ts b/packages/a11y/test/whole-run.test.ts
index 88b2185..3513d4a 100644
--- a/packages/a11y/test/whole-run.test.ts
+++ b/packages/a11y/test/whole-run.test.ts
@@ -361,3 +361,96 @@ test("the guard reads every repeat: a swallowed error in one repeat fails the ru
   assert.match(errors[0] ?? "", /1 route test passed while the route threw or was still running/);
   assert.match(errors[0] ?? "", /The first is \/about in dark-nb\./);
 });
+
+const scenario = (over: Partial<RunRecord> = {}): RunRecord =>
+  record({
+    where: "saves a filter",
+    title: "",
+    ran: [],
+    scenario: "id-1",
+    status: "passed",
+    ...over,
+  });
+const listed = entry({ where: "saves a filter", rule: "announce/repeated", target: "#status" });
+const withScenario = (...runs: RunRecord[]): Parameters<typeof wholeRun>[0] => ({
+  expected,
+  records: [...complete, ...runs],
+  entries: [listed],
+  ci: true,
+});
+
+test("an entry a scenario matched in one language covers the other languages", () => {
+  const input = withScenario(
+    scenario({ matched: [entryKey(listed)] }),
+    scenario({ project: "dark-en", scenario: "id-2" }),
+  );
+  assert.deepEqual(wholeRun(input), { errors: [], notes: [] });
+});
+
+test("an entry its scenario no longer matches is stale, whatever helpers ran", () => {
+  const { errors } = wholeRun(withScenario(scenario()));
+  assert.equal(errors.length, 1);
+  assert.match(
+    errors[0] ?? "",
+    /saves a filter announce\/repeated #status matches no finding\. The defect is fixed/,
+  );
+});
+
+const asleep = scenario({ status: "skipped", finished: false });
+
+test("an entry for a scenario that was renamed or skipped itself is stale and says so", () => {
+  for (const runs of [[], [asleep]]) {
+    const { errors } = wholeRun({ ...withScenario(...runs), ci: false });
+    assert.equal(errors.length, 1);
+    assert.match(errors[0] ?? "", /No scenario with that title ran/);
+  }
+});
+
+test("a scenario that skips itself fails CI and is a note on my machine", () => {
+  const input = { ...withScenario(asleep), entries: [] };
+  assert.match(
+    wholeRun(input).errors[0] ?? "",
+    /1 scenario skipped itself\. The first is saves a filter in dark-nb\. In CI every scenario runs/,
+  );
+  const local = wholeRun({ ...input, ci: false });
+  assert.deepEqual(local.errors, []);
+  assert.match(local.notes[0] ?? "", /1 scenario skipped itself/);
+});
+
+test("a scenario's rule listed on a route covers nothing and is stale", () => {
+  const wrong = entry({ where: "/about", rule: "dialog/escape", target: "#dialog" });
+  // What a route test says it ran holds no scenario rule.
+  const records = complete.map((run) => ({ ...run, ran: ["structure/main"] }));
+  const { errors } = wholeRun({ expected, records, entries: [wrong], ci: true });
+  assert.match(errors[0] ?? "", /\/about dialog\/escape #dialog matches no finding/);
+});
+
+test("a filter that dropped no route fails in CI and skips the checks on my machine", () => {
+  const input = { ...withScenario(), filters: ["--grep-invert", "x\n::error::y"] };
+  const { errors } = wholeRun(input);
+  assert.equal(errors.length, 1);
+  assert.match(errors[0] ?? "", /This run was filtered \(--grep-invert x ::error::y\)/);
+  const local = wholeRun({ ...input, ci: false });
+  assert.deepEqual(local.errors, []);
+  assert.match(local.notes[0] ?? "", /was filtered/);
+});
+
+test("a scenario that failed on its own stops the whole-run checks and is named as one", () => {
+  const { errors, notes } = wholeRun(withScenario(scenario({ finished: false, status: "failed" })));
+  assert.deepEqual(errors, []);
+  assert.match(notes[0] ?? "", /because 1 scenario did not finish/);
+});
+
+test("a scenario told to fail, run twice or named as another fails the run", () => {
+  assert.match(
+    guardErrors([scenario({ expectedStatus: "failed", status: "failed" })])[0] ?? "",
+    /1 scenario ran marked as expected to fail/,
+  );
+  assert.match(guardErrors([scenario({ retry: 1 })])[0] ?? "", /1 scenario ran again/);
+  const twins = guardErrors([scenario(), scenario({ scenario: "id-2" })]);
+  assert.equal(twins.length, 1);
+  assert.match(twins[0] ?? "", /Two scenarios have the title "saves a filter"/);
+  // The same scenario in two languages, or repeated, is one scenario.
+  const same = [scenario(), scenario({ repeat: 1 }), scenario({ project: "dark-en" })];
+  assert.deepEqual(guardErrors(same), []);
+});
````

Patch `packages/a11y/fixtures/variants.mjs`:

````diff
diff --git a/packages/a11y/fixtures/variants.mjs b/packages/a11y/fixtures/variants.mjs
index 5e47580..446d630 100644
--- a/packages/a11y/fixtures/variants.mjs
+++ b/packages/a11y/fixtures/variants.mjs
@@ -1074,6 +1074,30 @@ test("every helper passes", async ({ page, a11y }) => {
     exit: 0,
     output: [/\b4 passed\b/, /1 known finding, listed in the baseline/],
   },
+  {
+    // The scenario was renamed, and the entry kept its old title.
+    name: "scenario-stale",
+    ...SCENARIO,
+    files: {
+      ...SCENARIO.files,
+      "e2e/a11y/steps.spec.ts": SAVES,
+      "a11y-baseline.json": baseline({ ...TWICE_ENTRY, where: "saving a filter" }),
+    },
+    exit: 1,
+    output: [
+      /saving a filter announce\/repeated body > div matches no finding\. No scenario with that title ran/,
+    ],
+  },
+  {
+    // Every route runs, and the filter drops the one scenario.
+    name: "scenario-filtered-ci",
+    ...SCENARIO,
+    files: { ...SCENARIO.files, "e2e/a11y/steps.spec.ts": SAVES },
+    args: ["--grep-invert", "saving"],
+    env: { CI: "1" },
+    exit: 1,
+    output: [/\b2 passed\b/, /This run was filtered \(--grep-invert\)/],
+  },
   {
     // What a scenario can get wrong about the package, one test each.
     name: "scenario-errors",
@@ -1117,4 +1141,22 @@ test("no page yet", async ({ a11y }) => {
       /no page is open yet/,
     ],
   },
+  {
+    // test.fail() turns a finding into a pass, and two scenarios with one
+    // title would share a baseline entry.
+    name: "scenario-test-fail",
+    ...SCENARIO,
+    files: {
+      ...SCENARIO.files,
+      "e2e/a11y/steps.spec.ts": TWICE.replace("test(", "test.fail("),
+      "e2e/a11y/twin.spec.ts": SAVES,
+    },
+    args: ["steps.spec.ts", "twin.spec.ts", "--project", "dark-nb"],
+    exit: 1,
+    output: [
+      /\b2 passed\b/,
+      /1 scenario ran marked as expected to fail/,
+      /Two scenarios have the title "saving announces the result"/,
+    ],
+  },
 ];
````

- [ ] **Step 2: Run them to see them fail**

Run in `packages/a11y`: `npm test; npm run test:a11y -- scenario-stale scenario-filtered-ci scenario-test-fail`
Expected: `test/filter.test.ts` FAILS on the missing `src/filter.ts` and seven of the eight new tests in `test/whole-run.test.ts` FAIL. All three variants FAIL: the renamed scenario's entry is reported without "No scenario with that title ran", the filtered run ends with exit code 0, and `test.fail()` is reported as a route test with no word about the shared title.

- [ ] **Step 3: Write the filter reader and the checks**

New file `packages/a11y/src/filter.ts`:

````ts
// What on Playwright's command line can leave a test out of the run. The
// teardown knows every route from the config and no scenario, so a filter that
// drops only scenarios shows here and nowhere else.

const FILTERS = [
  "-g",
  "--grep",
  "-G",
  "--grep-invert",
  "--project",
  "--shard",
  "--last-failed",
  "--only-changed",
  "--test-list",
  "--test-list-invert",
];
// Options that take a value, from "playwright test --help" (1.65.2), so the
// value is not read as a file filter. An option missing here makes a run count
// as filtered, which fails CI with its name and never passes in silence.
const WITH_VALUE = [
  "-c",
  "--config",
  "-j",
  "--workers",
  "-u",
  "--update-snapshots",
  "--add-reporter",
  "--browser",
  "--debug",
  "--global-timeout",
  "--last-failed-file",
  "--max-failures",
  "--output",
  "--repeat-each",
  "--reporter",
  "--retries",
  "--run-agents",
  "--shuffle",
  "--timeout",
  "--trace",
  "--tsconfig",
  "--ui-host",
  "--ui-port",
  "--update-source-method",
];

// The options and file filters that narrowed the run, as they were written.
// argv is the runner's process.argv, from Playwright's FullConfig.
export function filtersIn(argv: readonly string[]): string[] {
  const args = argv.slice(argv.indexOf("test") + 1);
  const found: string[] = [];
  for (let index = 0; index < args.length; index++) {
    const arg = args[index] ?? "";
    if (!arg.startsWith("-") || arg === "-") {
      found.push(arg);
      continue;
    }
    // --grep=x and -gx carry their value with them.
    const name = arg.startsWith("--") ? (arg.split("=")[0] ?? "") : arg.slice(0, 2);
    const carries = arg !== name;
    const next = args[index + 1];
    const filter = FILTERS.includes(name);
    if (filter) found.push(name);
    if ((filter || WITH_VALUE.includes(name)) && !carries && next && !next.startsWith("-")) index++;
  }
  return [...new Set(found)];
}
````

Patch `packages/a11y/src/globalTeardown.ts`:

````diff
diff --git a/packages/a11y/src/globalTeardown.ts b/packages/a11y/src/globalTeardown.ts
index 4c8ac66..3adc2db 100644
--- a/packages/a11y/src/globalTeardown.ts
+++ b/packages/a11y/src/globalTeardown.ts
@@ -1,6 +1,7 @@
 import { dirname } from "node:path";
 import type { FullConfig } from "@playwright/test";
 import { checkBaseline, utcDay } from "./baseline.ts";
+import { filtersIn } from "./filter.ts";
 import { expectedRoutes, getRunOptions, isCI } from "./options.ts";
 import { readBaselineText, readRecords, wasRefused } from "./records.ts";
 import { annotate } from "./report.ts";
@@ -18,6 +19,7 @@ export default async function globalTeardown(config: FullConfig): Promise<void>
     records: readRecords(configDir),
     entries,
     ci: isCI(),
+    filters: filtersIn(config.argv),
   });
   for (const note of notes) console.log(note);
   if (process.env.GITHUB_ACTIONS) {
````

Patch `packages/a11y/src/wholeRun.ts`:

````diff
diff --git a/packages/a11y/src/wholeRun.ts b/packages/a11y/src/wholeRun.ts
index 13a4601..23c9d2f 100644
--- a/packages/a11y/src/wholeRun.ts
+++ b/packages/a11y/src/wholeRun.ts
@@ -3,7 +3,7 @@ import type { ExpectedRoute } from "./options.ts";
 import { sameWhere } from "./paths.ts";
 import type { RunRecord } from "./records.ts";
 import { labelText, plural } from "./report.ts";
-import { type Finding, finding, oneLine, WHOLE_RUN_RULES } from "./rules.ts";
+import { type Finding, finding, oneLine, SCENARIO_RULES, WHOLE_RUN_RULES } from "./rules.ts";
 
 export interface WholeRunInput {
   // Every route in every project, from the config.
@@ -11,6 +11,8 @@ export interface WholeRunInput {
   records: RunRecord[];
   entries: BaselineEntry[];
   ci: boolean;
+  // The command line options and files that narrowed the run (filtersIn).
+  filters?: string[];
 }
 
 // Two routes that share a title, across languages too. One page is one
@@ -53,14 +55,17 @@ const firstOf = (runs: RunRecord[]): string => {
   return `${oneLine(first?.where ?? "")} in ${oneLine(first?.project ?? "")}`;
 };
 
+const isScenario = (run: RunRecord): boolean => run.scenario !== undefined;
+
 const SUITE_LINE = "defineSuite((title, body) => test(title, body));";
 
 // What the suite file did to the route tests, one line per kind. These hold
 // whether or not the run was complete: a suite file that hides failures is
 // wrong on a filtered run on my machine too. A record with no status makes no
 // claim, because a worker that died wrote none.
-export function guardErrors(records: RunRecord[]): string[] {
+export function guardErrors(all: RunRecord[]): string[] {
   const errors: string[] = [];
+  const records = all.filter((run) => !isScenario(run));
   const report = (runs: RunRecord[], what: string, fix: string): void => {
     if (runs.length > 0) {
       errors.push(
@@ -107,6 +112,38 @@ export function guardErrors(records: RunRecord[]): string[] {
     "passed while the route threw or was still running, so something in e2e/a11y/suite.spec.ts catches the error or does not await the route.",
     oneLineSuite,
   );
+  return [...errors, ...scenarioErrors(all.filter(isScenario))];
+}
+
+// The same for scenarios. A scenario cannot catch what its helpers find: the
+// guard fails it after its last line. What is left is a test told to fail, a
+// second try, and two tests one baseline entry could not tell apart.
+function scenarioErrors(runs: RunRecord[]): string[] {
+  const errors: string[] = [];
+  const failing = runs.filter((run) => run.expectedStatus === "failed");
+  if (failing.length > 0) {
+    errors.push(
+      `${plural(failing.length, "scenario")} ran marked as expected to fail, so what it found counted as a pass. The first is ${firstOf(failing)}. Take test.fail() out and list the finding in a11y-baseline.json with a reason and an expiry date.`,
+    );
+  }
+  const again = runs.filter((run) => (run.retry ?? 0) > 0);
+  if (again.length > 0) {
+    errors.push(
+      `${plural(again.length, "scenario")} ran again after a failure, so one that fails only now and then would pass. The first is ${firstOf(again)}. No retries in e2e/a11y/ and no --retries on the command line.`,
+    );
+  }
+  const ids = new Map<string, Set<string>>();
+  for (const run of runs) {
+    const key = `${run.project}\n${run.where}`;
+    ids.set(key, (ids.get(key) ?? new Set()).add(run.scenario ?? ""));
+  }
+  const shared = runs.filter((run) => (ids.get(`${run.project}\n${run.where}`)?.size ?? 0) > 1);
+  const titles = [...new Set(shared.map((run) => oneLine(run.where)))].sort();
+  for (const title of titles) {
+    errors.push(
+      `Two scenarios have the title "${title}", and a baseline entry finds a scenario by its title. Give each its own, also when they sit in different files or describe blocks.`,
+    );
+  }
   return errors;
 }
 
@@ -146,10 +183,13 @@ export function wholeRun(input: WholeRunInput): { errors: string[]; notes: strin
   return { errors: [...guardErrors(input.records), ...rest.errors], notes: rest.notes };
 }
 
-function afterRun({ expected, records, entries, ci }: WholeRunInput): {
+function afterRun({ expected, records: all, entries, ci, filters = [] }: WholeRunInput): {
   errors: string[];
   notes: string[];
 } {
+  // A scenario that skipped itself checked nothing, so it did not run.
+  const asleep = all.filter((run) => isScenario(run) && run.status === "skipped");
+  const records = all.filter((run) => !asleep.includes(run));
   const started = new Set(records.map((run) => `${run.project}\n${run.where}`));
   const missing = expected.filter((route) => !started.has(`${route.project}\n${route.where}`));
   if (missing.length > 0) {
@@ -167,13 +207,39 @@ function afterRun({ expected, records, entries, ci }: WholeRunInput): {
     };
   }
 
+  // Every route ran, and a filter can still have dropped a scenario.
+  if (filters.length > 0) {
+    const what = filters.map(oneLine).join(" ");
+    if (!ci) {
+      const note = `ward-a11y: whole-run checks skipped, because this run was filtered (${what}).`;
+      return { errors: [], notes: [note] };
+    }
+    return {
+      errors: [
+        `This run was filtered (${what}), so a scenario may have been left out. In CI every scenario runs: no --grep, --project, --shard or file filter.`,
+      ],
+      notes: [],
+    };
+  }
+
   const unfinished = records.filter((run) => !run.finished);
   if (unfinished.length > 0) {
-    const note = `ward-a11y: whole-run checks skipped, because ${plural(unfinished.length, "route test")} did not finish. Their own errors are above.`;
+    const kinds = [
+      [unfinished.filter((run) => !isScenario(run)).length, "route test"],
+      [unfinished.filter(isScenario).length, "scenario"],
+    ] as const;
+    const what = kinds.filter(([count]) => count > 0).map(([count, kind]) => plural(count, kind));
+    const note = `ward-a11y: whole-run checks skipped, because ${what.join(" and ")} did not finish. Their own errors are above.`;
     return { errors: [], notes: [note] };
   }
 
   const errors: string[] = [];
+  const notes: string[] = [];
+  if (asleep.length > 0) {
+    const what = `${plural(asleep.length, "scenario")} skipped itself. The first is ${firstOf(asleep)}.`;
+    if (ci) errors.push(`${what} In CI every scenario runs in every language.`);
+    else notes.push(`ward-a11y: ${what}`);
+  }
   const matched = new Set(records.flatMap((run) => run.matched));
   const unlisted: Finding[] = [];
   for (const found of duplicateTitles(records)) {
@@ -190,9 +256,13 @@ function afterRun({ expected, records, entries, ci }: WholeRunInput): {
   // An entry for a rule that never ran on its route is not stale: the route
   // had no main, so its other checks were skipped. Whole-run rules are decided
   // above and stay as they are.
-  // An entry for a route nobody ran stays checkable: its route is gone.
+  // An entry for a route nobody ran stays checkable: its route is gone. So
+  // does every entry for a scenario: one that finished ran all its helpers,
+  // and a helper that is gone takes its entry with it. A scenario's rule on a
+  // route covers nothing at all.
   const skipped = (entry: BaselineEntry): boolean => {
-    if (WHOLE_RUN_RULES.includes(entry.rule)) return false;
+    if (!entry.where.startsWith("/")) return false;
+    if ([...WHOLE_RUN_RULES, ...SCENARIO_RULES].includes(entry.rule)) return false;
     const runs = records.filter((run) => sameWhere(run.where, entry.where));
     return runs.length > 0 && !runs.some((run) => run.ran.includes(entry.rule));
   };
@@ -200,8 +270,12 @@ function afterRun({ expected, records, entries, ci }: WholeRunInput): {
     entries.filter((entry) => !skipped(entry)),
     matched,
   )) {
+    const ran = entry.where.startsWith("/") || records.some((run) => run.where === entry.where);
+    const why = ran
+      ? "The defect is fixed, so the entry goes."
+      : "No scenario with that title ran: it was renamed, removed or skipped.";
     errors.push(
-      `The baseline entry ${oneLine(`${entry.where} ${entry.rule} ${entry.target}`)} matches no finding. The defect is fixed, so the entry goes.`,
+      `The baseline entry ${oneLine(`${entry.where} ${entry.rule} ${entry.target}`)} matches no finding. ${why}`,
     );
   }
   if (unlisted.length > 0) {
@@ -209,5 +283,5 @@ function afterRun({ expected, records, entries, ci }: WholeRunInput): {
       `To accept a finding for now, paste its entry into a11y-baseline.json and fill in reason, issue and expires:\n${pasteReady(unlisted)}`,
     );
   }
-  return { errors, notes: [] };
+  return { errors, notes };
 }
````

- [ ] **Step 4: Run them to see them pass**

Run in `packages/a11y`: `npm run lint && npm run typecheck && npm test && npm run test:a11y -- scenario-clean scenario-stale scenario-filtered-ci scenario-test-fail filtered-ci filtered-local`
Expected: unit 238 (227 + 11), `6 variants ok`.

- [ ] **Step 5: Commit**

```bash
git add packages/a11y/src/filter.ts packages/a11y/src/wholeRun.ts packages/a11y/src/globalTeardown.ts packages/a11y/test/filter.test.ts packages/a11y/test/whole-run.test.ts packages/a11y/test/meta.test.ts packages/a11y/fixtures/variants.mjs
git commit -m "Fail a run that left a scenario out, and an entry no scenario matches"
```

---

### Task 9: The spec, the full suites and the Linux run

**Files:**
- Modify: `docs/specs/2026-12-01-a11y-package-design.md`

- [ ] **Step 1: Bring the spec in line with what was built**

Patch `docs/specs/2026-12-01-a11y-package-design.md`:

````diff
diff --git a/docs/specs/2026-12-01-a11y-package-design.md b/docs/specs/2026-12-01-a11y-package-design.md
index 9d9f390..24c4c44 100644
--- a/docs/specs/2026-12-01-a11y-package-design.md
+++ b/docs/specs/2026-12-01-a11y-package-design.md
@@ -581,14 +581,43 @@ it before the scenario's first load, as the route tests do.
 
 | Helper | Checks |
 |---|---|
-| `audit(scope?)` | the axe pass and the 44 px target check on the page as it is now, without a reload |
-| `auditDialog(open)` | focus moves into the dialog; Tab stays inside for a full cycle; the axe pass scoped to the dialog element; Escape closes it; focus returns to the element that opened it |
+| `audit(scope?)` | the axe pass and the 44 px target check on the page as it is now, without a reload; `scope` is a selector or a locator for one element |
+| `auditDialog(open, options?)` | focus moves into the modal dialog; the axe pass scoped to the dialog element; Tab and Shift+Tab stay inside for a full cycle each; Escape closes it; focus returns to the element that opened it |
 | `expectAnnouncement(text, action, options?)` | the action announces `text`, see the rules below |
 | `expectNoAnnouncement(action)` | nothing is announced; a change that is not a status message (content the user expanded, a toggled state) needs no announcement |
-| `expectRouteChange(action)` | the URL changes and focus lands on the new page's heading, never on a container |
-| `expectFormErrors(submit)` | each invalid field is marked and tied to its error text, and focus lands on an error summary that links to each field |
-
-Every helper fails with `focus/on-body` (house rule) when focus ends on `<body>`.
+| `expectRouteChange(action, options?)` | the URL changes and focus lands on the new page's `h1`, never on a container |
+| `expectFormErrors(submit, options?)` | each invalid field is marked and tied to its error text, and focus lands on an error summary that links to each field |
+
+`options.timeout` is how long a helper waits for the result, 5 s by default.
+
+**A finding fails the scenario at its end.** A helper never throws on a finding. The scenario goes
+on, and after its last line the package holds every finding against the baseline and fails once with
+the full list, so a `try` around a helper hides nothing. An element that fails one rule twice in one
+scenario is one finding with both messages. A helper that was not awaited, or whose own error the
+scenario caught, fails the scenario too.
+
+Every helper fails with `focus/on-body` (house rule) when focus ends on `<body>` and an element had
+it before: at the start of the step or during it, and for `audit()` at any time since the page
+loaded. Focus that was on `<body>` all along, as on a page that just loaded, is not lost. When a
+route change, a closed dialog or a refused form leaves focus on `<body>`, that is the one finding.
+
+**Route changes.** Focus has to move: an `h1` that had focus before the change and kept it, as when
+a router reuses the node, fails `route/focus`. When the action loads a new document, the browser announces the page and starts
+at its top, so only the URL is checked and the log says that focus was not judged. A URL that never
+changes is an error in the scenario and not a finding, and so is a dialog that never opens or a
+form with no field in error.
+
+**Dialogs.** The helper is for modal dialogs: `<dialog open>`, `role="dialog"` or
+`role="alertdialog"`, the one that was not open before. The opener is the last element outside the
+dialog that had focus, so the scenario opens it with a click or a key. Focus that goes on to the
+browser's own controls and comes back into the dialog has not escaped, which is how a native modal
+behaves. Focus gets 100 ms to be fetched back by a focus library. Escape is pressed where focus was
+when the dialog opened, since on another control it may close a tooltip first.
+
+**Fields with an error** are those with `aria-invalid`, those the browser calls `:invalid` in the
+form that was submitted, and those the summary links to. A group of radio buttons is one field. A
+description that says the same as before the submit is a hint and not the error text, and a label
+counts only when the submit changed it.
 
 The dialog scan is scoped to the dialog because axe's page-level rules fire on the inert background.
 The dialog rules (`dialog/focus-in`, `dialog/focus-escapes`, `dialog/escape`, `dialog/focus-return`)
@@ -597,7 +626,8 @@ is stricter than the pattern, which lets focus go elsewhere when the opener is g
 continues somewhere else. Such a dialog gets a baseline entry or a scenario of its own.
 
 Every rule in `expectFormErrors` is a house rule: an error with no text tied to its field
-(`forms/error-unlinked`), a missing `aria-invalid` and a missing error summary. WCAG 3.3.1 asks
+(`forms/error-unlinked`), a missing `aria-invalid` (`forms/error-unmarked`) and an error summary that
+is missing, has no focus or lacks a link to a field (`forms/error-summary`). WCAG 3.3.1 asks
 only that the error is identified and described in text. The tie between field and error is my
 rule, and its help text names 3.3.1, 1.3.1 and 4.1.2.
 
@@ -605,8 +635,8 @@ rule, and its help text names 3.3.1, 1.3.1 and 4.1.2.
 
 | Rule | Label | Fails when |
 |---|---|---|
-| `announce/missing` | WCAG 4.1.3 | the text shows on the page after the action, focus does not move to it, and it is never announced |
-| `announce/silent` | house rule | the text neither shows on the page nor is announced |
+| `announce/missing` | WCAG 4.1.3 | the action brings the text to the open page, focus does not move to it, and it is never announced |
+| `announce/silent` | house rule | the text is not announced, and WCAG does not settle it: it shows nowhere, it was there before the action, it came with a new page, it is in the element that has focus, or something else was announced |
 | `announce/repeated` | house rule | it is announced more than once (a clear followed by a write counts as one) |
 | `announce/region-late` | house rule | the region did not exist before the action started |
 | `announce/region-prefilled` | house rule | the region was not empty before its first change |
@@ -617,7 +647,7 @@ rule, and its help text names 3.3.1, 1.3.1 and 4.1.2.
 | `announce/alert-injected` | warning | a `role="alert"` was inserted already filled (most screen readers do read that) |
 | `announce/aria-extras` | warning | the region uses `aria-atomic`, `aria-busy` or `aria-relevant` |
 | `announce/alert-plus-live` | warning | `role="alert"` together with `aria-live` (read twice by VoiceOver on iOS) |
-| `announce/partial` | warning | the region is not atomic and the changed part differs from its full text |
+| `announce/partial` | warning | the text is the full text of a region that is not atomic, and only a part of it was added |
 
 `expectNoAnnouncement` fails with `announce/unexpected` (house rule).
 
@@ -625,7 +655,10 @@ WCAG 4.1.3 does not ask a page to create status messages. It asks that a status
 shows is also exposed to assistive technology, and it leaves out a message that takes the focus. So
 `announce/missing` carries the WCAG label only when the text is visible and unannounced. An action
 with no visible and no announced result breaks my own rule that every action has an audible
-result, and that is `announce/silent`.
+result, and that is `announce/silent`. A message counts as moved to when focus moved
+to an element that says it, or that it names or describes, or into a dialog that holds it. A button
+that was clicked and changed its own words does not count, and neither does a container of more than
+300 characters.
 
 The one-region caps and the 150 characters are my rules, with no WCAG source. `role="alertdialog"` is
 not a live region here, so its buttons do not trip `announce/rich-content`.
@@ -639,27 +672,36 @@ inline script.
 `aria-live="polite"` or `"assertive"`. An explicit `aria-live` decides the politeness over the role.
 
 **What it records.** One entry per region per mutation batch: time, politeness, the region's full
-text, the text that was added, and five flags: the region existed when the window started, it was
-empty before the change, it was hidden at the change, it was created inside the window, it was
-inserted already filled. A clear and a write in the same tick are one batch and one entry. A batch
-that leaves the region empty is a clear and is not an announcement.
+text, the text that was added, and these flags: the region existed when the window started, it was
+empty before its first message, it was hidden before or after the change, it took the place of a
+region that was removed, it was inserted already filled. A clear
+and a write in the same tick are one batch and one entry. A batch that leaves the region empty is a
+clear and is not an announcement.
 
 **What the design settles:**
 
 - **`aria-relevant`.** Only the default behavior is modeled: additions and text changes announce,
   removals do not. A region that sets `aria-relevant` gets the warning and is judged by the default.
-- **Text that is not atomic.** `expectAnnouncement` matches the region's full text after the change.
-  When the region is not atomic and the added part differs from the full text, the finding is the
-  `announce/partial` warning: a screen reader may read only the part that changed. Clear, then write
-  once, makes the two equal.
-- **Attribute changes.** A class or style change inside a region is never an announcement. The
-  observer does watch `role` and `aria-live`, to know the politeness at the moment of the change.
+- **The text.** `expectAnnouncement` matches the region's full text after the change, whole and with
+  its white space collapsed. It is the text a screen reader gets: hidden parts left out, images by
+  their `alt`, a space between blocks. In a region that is not atomic the added part matches too,
+  since that is what is read there: the second toast in a stack is only that toast. When the
+  scenario expects the full text and only a part was added, the finding is the `announce/partial`
+  warning. Clear, then write once, makes the two equal.
+- **Attribute changes.** A class or style change is an announcement only when it shows text in the
+  region that was hidden, wherever the change was made. The observer also watches `role` and `aria-live`, to know the
+  politeness at the moment of the change.
+- **Regions in regions.** A change belongs to the nearest region around it. A filled region put
+  into a region that was there (a toast with its own `role="alert"` in a live container) is one
+  change in the outer one. `aria-live="off"` inside a region silences what it holds.
 - **Hidden.** A region counts as hidden when it or an ancestor has `display: none`,
-  `visibility: hidden`, `hidden`, `inert` or `aria-hidden="true"`. Visually hidden text that stays
+  `visibility: hidden`, `hidden`, `inert` or `aria-hidden="true"`, and when a modal `<dialog>` is
+  open and the region is outside it, since the rest of the page is then inert. A region that shows
+  again with text it had before a modal opened announces nothing. Visually hidden text that stays
   in the accessibility tree is not hidden.
 - **Shadow DOM.** The init script wraps `attachShadow`, so every shadow root made by script gets an
-  observer, open or closed. Open declarative roots are found by a walk at `DOMContentLoaded`. Closed
-  declarative roots are not seen.
+  observer, open or closed. Open declarative roots are found by a walk at `DOMContentLoaded` and in HTML that
+  is added later. Closed declarative roots are not seen.
 - **Iframes.** The main frame only in v1. Iframes go in the "not tested" list.
 - **`ariaNotify()`.** The init script wraps it on `Element` and `Document` and records the text and
   priority. `expectAnnouncement` passes on either channel.
@@ -667,12 +709,16 @@ that leaves the region empty is a clear and is not an announcement.
 **Reading it.** The test side polls the page every 50 ms and keeps the log in the test process.
 Reading once right after a click missed a 150 ms async handler 10 times out of 10; polling caught it
 10 of 10 (spike). `expectAnnouncement` waits up to 5 s for the first match, the same as
-Playwright's own `expect`, and `options.timeout` changes it. After the first match the window stays
-open another 500 ms to catch a repeat. `expectNoAnnouncement` watches until the action's function
-has returned and then for 500 ms more. A save that answers later than that has to be awaited
+Playwright's own `expect`, and `options.timeout` changes it. The window stays open
+for 500 ms after the first match or the end of the action, whichever is later, to catch a repeat.
+`expectNoAnnouncement` watches until the action's function has returned and then for 500 ms more. A save that answers later than that has to be awaited
 inside the action (for example with `page.waitForResponse`), and the docs say so, because a watch
 that ends before the result arrives passes for the wrong reason. A full page load starts a fresh
-log; what the new page holds at load is judged by `structure/live-regions`.
+log at `DOMContentLoaded`, and `ariaNotify()` calls are recorded from the first inline script on. What
+the new page holds at load is judged by `structure/live-regions`. The recorder is in the page before
+a `beforeEach` hook loads it. It is not in route tests. A region existed before the action when it
+was there at the first click or key, since a page may still be rendering when the helper starts. In a
+new document it did when the page had loaded.
 
 It checks that the page does what a screen reader needs. It does not check what a screen reader
 says: ordering, interruption and wording still need NVDA and a person.
@@ -697,7 +743,8 @@ says: ordering, interruption and wording still need NVDA and a person.
 ```
 
 `where` is a route, or the scenario's test title for a scenario finding. An entry covers its finding
-in every theme and, for a scenario, in every language.
+in every theme and, for a scenario, in every language. A scenario's title does not start with `/`,
+and no two scenarios share one, also not across files and `describe` blocks: either fails the run.
 
 The run fails on:
 
@@ -737,7 +784,12 @@ suite file leaves a green run that tested no route.
 
 **In CI an incomplete run fails.** When `CI` is set, a filtered run (`--grep`, `--project`, a
 single file) is an error. On my own machine a filtered run is how I work on one route, and there
-the whole-run checks are skipped with a line that says so.
+the whole-run checks are skipped with a line that says so. The config lists no scenarios, so a
+filter that drops only scenarios is read off the command line: `--grep`, `--grep-invert`,
+`--project`, `--shard`, `--last-failed`, `--only-changed`, a test list or a file. An entry for a
+scenario that skipped itself is stale, since nothing checked it, and in CI a scenario that skipped
+itself fails the run. A scenario marked with
+`test.fail()` or run again by a retry fails the run, as a route test does.
 
 ## Reporting
 
@@ -867,7 +919,7 @@ only, and the docs say so.
   only what I remembered to leave out cannot back the claim that the package says what it does
   not test. The keyboard rules' rows say that focus inside a shadow root counts as one stop on its
   host.
-- "What ward-a11y does not test": iframes; closed declarative shadow roots; inside a shadow root,
+- "What ward-a11y does not test": iframes; a second page or a popup a scenario opens; closed declarative shadow roots; inside a shadow root,
   open or closed, the keyboard walk counts one stop on its host, so the parts of a component are not
   walked one by one (the focus compare and the obscured read act on the element focused inside an
   open root); a trap or an order problem that only a `@media (forced-colors: active)` rule creates,
@@ -943,7 +995,6 @@ screenshots the package took itself.
 
 The plan proves these with a failing test first, before anything is built on them.
 
-- The recorder's handling of shadow roots, and that the log survives the poll loop under load.
 - How the whole-run checks fail the run on Playwright 1.65.1: global teardown first, a last project
   that depends on the others as the fallback.
 - The package's type declarations checked from a consumer, and the HTML report with the attachments.
````

Run in the Ward root: `LC_ALL=C.UTF-8 grep -cP "\x{2014}" docs/specs/2026-12-01-a11y-package-design.md`
Expected: `0` (no em dash).

- [ ] **Step 2: Commit the spec**

```bash
git add docs/specs/2026-12-01-a11y-package-design.md
git commit -m "Bring the spec's scenarios and recorder in line with what was built"
```

- [ ] **Step 3: Run every suite**

In `packages/a11y`: `npm run lint && npm run typecheck && npm test && npm run test:e2e && npm run test:a11y`
In the Ward root: `npm run lint && npm test && npm run test:fixtures`
Expected: unit 238, e2e `433 passed` (315 + 118), `54 variants ok` in about 10 minutes, and the root suites as they were on `main`.

- [ ] **Step 4: Push and measure on Linux**

```bash
git push -u origin feat/a11y-recorder
gh workflow run ward.yml --ref feat/a11y-recorder
```

`ward.yml` runs on a push to `main` only, so the branch needs the second line. Read the run's `ward-a11y / node` job when it is done: its length, and the variant lines.

Expected: green, between 20 and 21 minutes. **Over 26 minutes: stop and ask me.** The next step would be to give the variants a job of their own, and that means a new required check in Ward's ruleset, which is mine to change.

- [ ] **Step 5: Write the number down**

In the spec's Limits paragraph, replace the sentence that starts "Ward's node job runs only its fixtures: it took 16.5 minutes" with the measured one, in the same words: the minutes, `ubuntu-latest`, "with the 450-link page and the scenario variants in it, inside its 30 minutes". Commit it alone:

```bash
git add docs/specs/2026-12-01-a11y-package-design.md
git commit -m "Record what the node job takes with the scenario variants in it"
git push
```

The pull request comes after the whole-branch review, not in this task.

## What Plan 4 leaves for Plan 5

- The README documents the six helpers. It says that a save which answers later than 500 ms after the action must be awaited inside it (`page.waitForResponse`), or `expectNoAnnouncement` passes for the wrong reason, and that scenarios use test data only, since the artifacts are public.
- The rules page (`docs/rules.md`, which every finding links to) gets a section for each of the 23 new ids.
- The status table gets their rows. WCAG 4.1.3 is partly automated: the recorder checks the DOM contract and not the speech.
- Varde is sharded (Plan 3, call 13), and each shard now also counts as a filtered run. Plan 5 needs a way to merge the shards' run records before the whole-run checks. Until then `--shard` fails in CI, as it already did for the missing routes.
- Still open from Plan 3: the capture loop's speed-ups, in their own pull request with an ubuntu run.

> Stress-tested 2026-12-23 (skill 31fda08): 16 applied, 2 adapted, 0 decided by me. Calls 18 and 19 came out of it and wait for my review.
