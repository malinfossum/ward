# Ward a11y

Accessibility checks for a website, as one Playwright suite: `@malinfossum/ward-a11y`.

It opens every route in every theme and language and runs axe, a keyboard walk and checks for focus, reflow, text spacing, target size, motion and structure. Short scenarios cover what a page load cannot reach: dialogs, forms, route changes and status messages.

I built it for my own repos, so its house rules are stricter than WCAG. A green run does not mean that a site meets WCAG. The [coverage table](https://github.com/malinfossum/ward/blob/main/packages/a11y/docs/coverage.md) says what is checked, criterion by criterion, and what is not.

---

## Quick start

You need Node 24 or newer, a production build in a folder, and a `preview` script that serves it on port 4173, as `vite preview` does. The site is served from the root: a base path such as `/repo/` on GitHub Pages does not work yet.

```bash
npm install --save-dev @malinfossum/ward-a11y @playwright/test
npx playwright install --only-shell chromium
```

`playwright.a11y.config.ts`:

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

`e2e/a11y/suite.spec.ts`:

```ts
import { defineSuite, test } from "@malinfossum/ward-a11y";

defineSuite((title, body) => test(title, body));
```

The script in `package.json`:

```json
"test:a11y": "playwright test -c playwright.a11y.config.ts"
```

Then:

1. Add `a11y-results/` and `a11y-report/` to `.gitignore`.
2. Add `testIgnore: "**/a11y/**"` to your other Playwright config, if you have one.
3. Run `npm run build` and `npm run test:a11y`.

---

## Config

| Option | What it is |
| --- | --- |
| `build` | The folder of the production build. Every `.html` page in it must be a listed route, or the run fails, a verification file from a search engine included. |
| `themes` | The themes. Each is written to `localStorage` under `theme` before the page loads, and `<html data-theme>` must follow. The first one is the primary theme. |
| `languages` | The routes of each language, without `?` or `#`, by its code: `nb` accepts `<html lang="nb">` and `nb-NO`. |
| `languages.*.storage` | Keys for `localStorage`, for a site that keeps its language there: `en: { routes: ["/"], storage: { lang: "en" } }`. |
| `ready` | Optional. A selector that shows when the page has loaded, for all routes or per route. |
| `notFound` | Optional. A selector that only the not-found view renders. A listed route that shows it fails. |

A route has 120 s. Nothing is retried. With `CI` set, a filtered run fails, since it checked only a part.

A long run can be split across machines. In a repo that uses Ward's workflow, that is the input `a11y-parts`. Elsewhere, set `WARD_A11Y_SHARD=1/4` to `4/4` on four machines, and gather the files from each one's `a11y-results/.run/` in that same folder on one machine, with the repo checked out and `npm ci` run. Empty the folder first, or an old file can stand in for a part that was lost. Then run `npm exec --no -- ward-a11y-merge` beside the config. It fails a filtered or incomplete run with or without `CI` set. A green merge removes the files, and a red one keeps them. The folder is hidden, so an upload must be told to include hidden files. The pipeline passes only when every part and the merge do.

---

## Scenarios

A scenario is a test in a file named `*.spec.ts` in `e2e/a11y/`, with the fixture `a11y`. It runs in the primary theme, once per language.

```ts
import { test } from "@malinfossum/ward-a11y";

const save: Record<string, string> = { nb: "Lagre filter", en: "Save filter" };

test("saving a filter announces the result", async ({ page, a11y }) => {
  await page.goto(a11y.route({ nb: "/sok", en: "/en/search" }));
  await a11y.expectAnnouncement({ nb: "Filter lagret", en: "Filter saved" }, async () => {
    await page.getByRole("button", { name: save[a11y.lang] }).click();
  });
});
```

| Helper | What it checks |
| --- | --- |
| `audit(scope?)` | axe and the 44 px targets on the page as it is now, or on one element |
| `auditDialog(open)` | A modal dialog: focus in, Tab, axe, Escape, and focus back to the opener |
| `expectAnnouncement(text, action)` | The action announces exactly this text, once |
| `expectNoAnnouncement(action)` | Nothing is announced until 500 ms after the action |
| `expectRouteChange(action)` | The URL changes, and focus lands on the new page's `h1` |
| `expectFormErrors(submit)` | Each field with an error is marked and tied to a text, and focus lands on a summary that links to it |

`a11y.lang` and `a11y.theme` are the ones the test runs in, and `a11y.route()` picks the route for the language, as the preview serves it (`/about/` for `about/index.html`). All but `audit()` and `expectNoAnnouncement()` take `{ timeout }` as the last argument, 5 s by default.

- **A slow save:** wait for the answer inside `expectNoAnnouncement()`, for example with `page.waitForResponse()`. One that comes more than 500 ms after the action is not seen.
- **Test data only:** a report can hold page text and screenshots, and anyone signed in to GitHub can download the artifacts of a public repo.

---

## Findings

| Label | Fails the run | Can be listed in the baseline |
| --- | --- | --- |
| WCAG | yes | yes |
| house rule | yes | yes, except `structure/main` |
| warning | no | no |

A failed run prints each finding with its element and a link to its [help text](https://github.com/malinfossum/ward/blob/main/packages/a11y/docs/rules.md). The full report is in `a11y-report/`.

A defect you cannot fix today goes in `a11y-baseline.json`, beside the config:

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

`where` is the route, or the title of the scenario. The run prints an entry ready to paste. You fill in `reason`, `issue` (a github.com issue) and `expires`, which is at most 90 days ahead. An entry warns from 14 days before it expires. The run fails on an expired entry, and on one that matches no finding any more.

---

## What it does not test

The [manual checklist](https://github.com/malinfossum/ward/blob/main/packages/a11y/docs/manual-checklist.md) covers most of this, with NVDA.

- **Places it does not look:** iframes, a second page or popup a scenario opens, closed shadow roots, and routes in the client router that you did not list. The keyboard walk counts a shadow root as one stop on its host. Form fields inside one are not read.
- **Browsers and settings:** Firefox, WebKit, real zoom and real Windows contrast themes. A keyboard trap, an order problem or covered focus that exists only in forced colors is not found, nor are selected states there.
- **Behind a trap:** the keyboard walk ends at a `keyboard/trap`, so the tab stops after it are not checked until it is fixed, also when the trap is in the baseline.
- **Links that CSS animations show or hide:** the keyboard walk can miss links in a submenu that opens with a CSS animation from hidden, and in a toast or notice that hides itself with one. Submenus that open with a transition are walked.
- **A skipped scenario:** one declared with `test.skip()` passes in CI.
- **Keyboard and pointer:** controls that work only with a pointer, whether the focus order makes sense, focus moved by a handler that waits longer than `setTimeout(0)`, drag without another way, and single-key shortcuts.
- **What is seen:** non-text contrast, the focus ring's included, color as the only signal, a canvas, and animation run by a script. A field that draws an error when it loses focus can pass the focus check, and so can an element beside a video or a canvas that repaints by itself. An element that `display` or `visibility` hides when it loses focus, as in a submenu, is not judged, and neither is a component whose closed shadow root takes no focus from a script. The log says so for both. An element hidden by opacity or moved off screen passes, since it shows up when it takes focus. Content that ignores the pointer can cover a focused element unseen.
- **Meaning:** whether an alt text, a title or an error message says the right thing, asking for the same information twice, time limits, and the language switch on an open page.
- **What a screen reader says:** the helpers check what the page hands to it. Order, interruption and wording need NVDA and a person.
- **WCAG 4.1.1 Parsing:** WCAG 2.2 removed it, and WCAG 2.1 now says it is [always satisfied](https://www.w3.org/TR/WCAG21/#parsing) for HTML. The Norwegian regulation [still lists it](https://www.uutilsynet.no/wcag-standarden/411-parsing-oppdeling-niva/120), and the authority says to [meet it until further notice](https://www.uutilsynet.no/fremtidig-regelverk/status-nyere-versjoner-av-wcag/1868) (all read 28.12.2026).

Next: a test with a real screen reader, and the same standard for WPF apps.

---

## License

MIT. The checks run [axe-core](https://github.com/dequelabs/axe-core), which is licensed under MPL-2.0 and installed as a dependency.

Contributions to this package are licensed under MIT.
