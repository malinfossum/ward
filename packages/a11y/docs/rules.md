# Ward a11y rules

Every finding links to its heading here. The heading is the rule's id, and it never changes within a major version, because baseline entries name it.

**WCAG** and **house rule** findings fail the run unless `a11y-baseline.json` lists them. `structure/main` cannot be listed. A **warning** never fails it. A **run error** means the page could not be checked, and it cannot be listed.

Findings that start with `axe/` come from [axe-core](https://github.com/dequelabs/axe-core) and link to axe's own page for the rule.

## Structure

### structure/main

**House rule.** The page renders a `main` landmark with content. Without one, nothing else on the page is checked, since a blank page would pass every other rule.

**Fix:** put the page's content in one `<main>`. If it is there, look for a script that failed before it rendered.

### structure/lang

**WCAG 3.1.1.** `<html lang>` is there and its primary language is the one the route is listed under. A route under `nb` accepts `nb` and `nb-NO`.

**Fix:** set `lang` on `<html>` for each language, or move the route to the right language in `playwright.a11y.config.ts`.

### structure/title-empty

**WCAG 2.4.2.** The page has a title with text in it.

**Fix:** give each route its own `<title>`.

### structure/title-duplicate

**House rule.** No two routes in the run share a title, across languages too. It is decided after the last test, so it needs the whole run.

**Fix:** name the page first and the site second, such as "About · Example".

### structure/one-h1

**House rule.** The page has exactly one `h1`.

**Fix:** let the `h1` name the page, and make the others `h2` or lower.

### structure/heading-order

**House rule.** No heading level is skipped on the way down, such as an `h4` after an `h2`.

**Fix:** pick the level by the outline and set the size in CSS.

### structure/live-regions

**House rule.** At load the page has at most one status region and one alert region, and both are empty. A log, a timer and a marquee do not count.

**Fix:** render one empty region of each kind at most, and write every message to it.

## Motion

### motion/reduced

**House rule.** With reduced motion on, nothing has animated since the page loaded. A change that is over within 50 ms is a jump and passes. A crossfade counts as motion.

**Fix:** stop the animation under `@media (prefers-reduced-motion: reduce)`.

### motion/long

**Warning.** With motion allowed, an animation runs for more than 5 s or forever. WCAG 2.2.2 asks for a way to pause movement like that when it starts by itself beside other content.

**Fix:** end it within 5 s, or add a pause button.

## Forms

### forms/autocomplete

**House rule.** An `email`, `tel` or `password` input says what it asks for. An `autocomplete` that is missing, empty or `on` fails. It is close to WCAG 1.3.5, which covers only fields about the person filling them in.

**Fix:** use the token for the field, such as `email`, `tel`, `current-password` or `new-password`. Use `autocomplete="off"` when the field is not about that person.

### forms/paste-blocked

**House rule.** A password field accepts a paste. It is close to WCAG 3.3.8, which fails a paste block only on a sign-in step with no other method.

**Fix:** remove the handler that cancels the paste.

## Layout

### layout/reflow

**WCAG 1.4.10.** At 320 px the page does not scroll sideways, and no content passes the right edge or is cut off that was not cut off at 1280 px. An ellipsis and a line clamp are cut off on purpose and do not count.

**Fix:** let the element wrap or shrink. Look for a fixed width, a long word without `overflow-wrap`, or a grid column without `minmax(0, 1fr)`.

### layout/reflow-excepted

**Warning.** The same, for a table, an image, a code block, a toolbar or a row of panels. WCAG 1.4.10 lets content scroll sideways when it needs two dimensions.

**Fix:** check that it needs the width. If it does, let the element scroll and not the page.

### layout/text-spacing

**WCAG 1.4.12.** No content is cut off that was not before, with line height 1.5, letter spacing 0.12 em, word spacing 0.16 em and 2 em after a paragraph.

**Fix:** use `min-height` in place of `height` on boxes that hold text.

### layout/target-44

**House rule.** Every standalone target is at least 44 by 44 px at 320 px and at 1280 px. A link in running text is exempt. `a11y.audit()` measures at the size the page has then. WCAG 2.5.8 asks for 24 px, and `axe/target-size` checks that.

**Fix:** grow the element the pointer hits with padding, `min-width` or `min-height`. For a checkbox, the label counts.

### layout/zoom-200

**Warning.** No content is cut off at 640 by 360 that was not at 1280 by 720. That is the size of the page at 200 % zoom, and not real zoom.

**Fix:** as for `layout/reflow`, and look for boxes with a fixed height.

### layout/text-overlap

**Warning.** No two pieces of text cover each other.

**Fix:** look for absolute positions, negative margins and fixed heights. Text that overlaps by design can stay.

## Keyboard

The suite presses Tab through the whole page. Focus inside a shadow root counts as one stop on its host.

### keyboard/focus-dropped

**House rule.** Focus does not fall back to the page itself in the middle of the walk.

**Fix:** when a handler hides, removes or closes what has focus, move focus to the next control or to the opener first.

### keyboard/trap

**WCAG 2.1.2.** Focus never gets stuck. The walk tries Shift+Tab, Escape, Escape then Tab and the arrow keys before it reports a trap. A component that tells the user its own exit key is reported too, although WCAG allows it.

**Fix:** let Tab leave the component, or let Escape close it.

### keyboard/positive-tabindex

**House rule.** No tab stop has a `tabindex` above 0.

**Fix:** use `tabindex="0"` and move the element in the source.

### keyboard/invisible-stop

**House rule.** Every tab stop renders a box.

**Fix:** give the element a size, or take it out of the Tab order while it is not shown.

### keyboard/hidden-attribute

**House rule.** No tab stop sits under a `hidden` attribute that a `display` rule in the CSS overrides.

**Fix:** drop the attribute or the `display` rule. A global `[hidden] { display: none !important; }` prevents it.

### keyboard/order

**Warning.** No stop sits above the one before it, or to its left on the same line. In a right-to-left document, left is right. Fixed and sticky stops are left out.

**Fix:** let the order in the source follow the layout. Look for `order`, `row-reverse` and absolute positions.

### keyboard/skip-link

**House rule.** When the first stop is a link to a place on the page, the target exists, Enter stays on the page, and the next Tab lands past the target's start. A page without a skip link gets no finding from this rule.

**Fix:** give the main content the id the link names, and check that no handler cancels the link.

## Focus

The suite takes one picture of each stop with focus and one without, and compares them.

### focus/not-visible

**WCAG 2.4.7.** Something on the page changes when the stop takes focus.

**Fix:** add a `:focus-visible` outline of at least 2 px.

### focus/faint

**House rule.** At least 30 pixels change, on the element or within 32 px of it.

**Fix:** use an outline of at least 2 px in a color that stands out, close to the element.

### focus/caret-only

**House rule.** A text field shows more than the caret when it has focus. WCAG accepts the caret.

**Fix:** add a `:focus-visible` outline to the field.

### focus/forced-colors

**House rule.** Focus shows in forced colors, which Windows contrast themes use. A `box-shadow` and a background change disappear there, and the browser's recolor of an element's own border does not count.

**Fix:** use an outline. With a `box-shadow` ring, add `outline: 2px solid transparent`, which forced colors paint.

### focus/obscured

**WCAG 2.4.11.** Fixed or sticky content with a solid background does not cover all 9 points the suite reads on the focused element.

**Fix:** set `scroll-padding` to the height of the bar.

### focus/partly-obscured

**House rule.** Fixed or sticky content covers none of the points, and no see-through layer covers all of them. It is close to WCAG 2.4.12, which is AAA.

**Fix:** as for `focus/obscured`.

### focus/on-body

**House rule.** Focus is on an element when a step of a scenario ends, if an element had it before.

**Fix:** move focus before the element that has it goes away.

## Dialogs

From `a11y.auditDialog()`. All four follow the dialog pattern in the [ARIA Authoring Practices](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/). `<dialog>` with `showModal()` gives most of it for free.

### dialog/focus-in

**House rule.** Focus moves into a dialog that opens.

**Fix:** use `showModal()`, or focus the first control or the heading in the dialog.

### dialog/focus-escapes

**House rule.** Tab and Shift+Tab stay in the dialog while it is open.

**Fix:** use `showModal()`, or make the rest of the page `inert`.

### dialog/escape

**House rule.** Escape closes the dialog.

**Fix:** close it on Escape, and check that no handler cancels the `cancel` event.

### dialog/focus-return

**House rule.** Focus goes back to the element that opened the dialog. The pattern lets it go elsewhere when the opener is gone, and this rule does not.

**Fix:** focus the opener when the dialog closes. If the opener is gone by design, add a baseline entry.

## Route changes

### route/focus

**House rule.** From `a11y.expectRouteChange()`. A route change without a page load moves focus to the new page's `h1`. An `h1` that had focus before and kept it says nothing new, and fails.

**Fix:** give the `h1` `tabindex="-1"`, render a new one for each route, and focus it when the route changes.

## Fields with an error

From `a11y.expectFormErrors()`.

### forms/error-unmarked

**House rule.** A field with an error has `aria-invalid="true"`.

**Fix:** set it when the field is refused, and remove it when the value is right.

### forms/error-unlinked

**House rule.** A field with an error is tied to a text a person can see. A field tied to its hint alone passes, since the two look the same in the page. WCAG 3.3.1, 1.3.1 and 4.1.2 are close.

**Fix:** point `aria-describedby` at the error text.

### forms/error-summary

**House rule.** After a refused submit, focus is on an error summary with a link to each field that has an error.

**Fix:** render the summary above the form with one link per field, give it `tabindex="-1"`, and focus it.

## Announcements

From `a11y.expectAnnouncement()` and `a11y.expectNoAnnouncement()`. They check what the page hands to a screen reader, and not what it says.

### announce/missing

**WCAG 4.1.3.** The action shows the message on the open page, focus does not move to it, and nothing announces it.

**Fix:** write the message to a `role="status"` region that is on the page from the start.

### announce/silent

**House rule.** The action does not announce the message, and WCAG does not settle it. The message may show nowhere, may have been there before, or may have come with a new page or view. Or something else was announced.

**Fix:** announce the result of the action, or move focus to it. Check that the scenario holds the whole message.

### announce/unexpected

**House rule.** An action inside `expectNoAnnouncement()` announced something.

**Fix:** write to the live region only when there is a message for the user.

### announce/repeated

**House rule.** The message is announced once. A clear and then a write count as one.

**Fix:** keep one region, and write to it once.

### announce/region-late

**House rule.** The live region was on the page before the action.

**Fix:** render it empty from the start, and change only its text.

### announce/region-prefilled

**House rule.** The live region was empty before its first message.

**Fix:** render it empty.

### announce/region-hidden

**House rule.** The live region was not hidden when its text changed, and it was not replaced by a new node. A region outside an open modal dialog counts as hidden.

**Fix:** keep one exposed node. A dialog that shows messages needs a region of its own.

### announce/rich-content

**House rule.** The live region holds nothing that takes focus. A screen reader reads it as flat text.

**Fix:** move the link or button out of the region.

### announce/too-long

**House rule.** The message is at most 150 characters. The number is mine, with no WCAG source.

**Fix:** announce one short sentence and leave the detail on the page.

### announce/assertive

**House rule.** The message is polite, unless the scenario passes `{ assertive: true }`.

**Fix:** use `role="status"`, or pass the option when the message must interrupt.

### announce/alert-injected

**Warning.** A `role="alert"` came into the page with its text in it. Most screen readers read that.

**Fix:** an empty region that is there from the start is safer.

### announce/aria-extras

**Warning.** The region sets `aria-atomic`, `aria-busy` or `aria-relevant`, which screen readers support unevenly.

**Fix:** remove the attribute, or test it with the screen readers you support.

### announce/alert-plus-live

**Warning.** `role="alert"` and `aria-live` sit on one element, which VoiceOver on iOS reads twice.

**Fix:** keep the role alone.

### announce/partial

**Warning.** The action added only a part of the message to a region that is not atomic, so a screen reader may read that part alone.

**Fix:** clear the region and write the whole message once, or use `role="status"`.

## Run errors

### suite/not-found

**Run error.** The server answered 200, and the page shows the view that `notFound` names. So the route is listed and does not exist. A route that answers something else, or ends on another URL, stops the test with a plain error.

**Fix:** correct the route in `playwright.a11y.config.ts`, or build the page.

### suite/not-ready

**Run error.** The page was still changing while it was checked, its `ready` selector never showed, or it did not go back to its tab stops after a resize.

**Fix:** add a `ready` selector that appears when the content is loaded, or pick one that appears later. For a resize, find what the page changes and does not change back.

### suite/walk-limit

**Run error.** The keyboard walk pressed Tab 500 times without reaching the end, or the 120 s of the test ran short.

**Fix:** split a page this long. Look first for a list that adds content as focus moves, for an iframe that keeps focus, and for links with no focus style, which take longer to read.
