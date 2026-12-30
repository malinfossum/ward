# Ward a11y coverage

`npm run docs` writes this page from `coverage.json` and the rules, so a change goes there.

A green run does not mean that a site meets WCAG. This page says what a run checks and what it leaves to a person.

- **Automated:** the run fails when a listed route breaks it as the page loads, within the limits in the last column. What opens later is on the [manual checklist](manual-checklist.md).
- **Partly automated:** a rule catches some of the ways to break it. Where it only warns, the last column says so.
- **Manual:** no rule decides it. It is on the [manual checklist](manual-checklist.md).
- **Not tested:** neither the run nor the checklist covers it.

## WCAG 2.2, level A and AA

Of 55 criteria, 4 are automated, 22 partly automated, 24 manual and 5 not tested.

| Criterion | Level | Status | Checked by | Limits |
| --- | --- | --- | --- | --- |
| 1.1.1 Non-text Content | A | partly automated | [axe, 7 rules](#axe-rules-by-criterion) | That an image has a text alternative, not that it says the right thing. |
| 1.2.1 Audio-only and Video-only (Prerecorded) | A | not tested | | The checklist assumes a site with no audio or video. |
| 1.2.2 Captions (Prerecorded) | A | partly automated | [axe, 1 rule](#axe-rules-by-criterion) | Only warns: axe asks for a look at a video without a captions track. |
| 1.2.3 Audio Description or Media Alternative (Prerecorded) | A | not tested | | As for 1.2.1. |
| 1.2.4 Captions (Live) | AA | not tested | | As for 1.2.1. |
| 1.2.5 Audio Description (Prerecorded) | AA | not tested | | As for 1.2.1. |
| 1.3.1 Info and Relationships | A | partly automated | [axe, 9 rules](#axe-rules-by-criterion) | Lists, table headers and ARIA parents and children. Text that only looks like a heading, a list or a table is not found. |
| 1.3.2 Meaningful Sequence | A | manual | | |
| 1.3.3 Sensory Characteristics | A | manual | | |
| 1.3.4 Orientation | AA | manual | | |
| 1.3.5 Identify Input Purpose | AA | partly automated | [axe, 1 rule](#axe-rules-by-criterion) | That an `autocomplete` value is valid. `forms/autocomplete` asks for one on email, phone and password fields, and no rule asks for it on a name or an address. |
| 1.4.1 Use of Color | A | partly automated | [axe, 1 rule](#axe-rules-by-criterion) | Links in running text only. Color as the only signal in a chart, a status or a field is not found. |
| 1.4.2 Audio Control | A | partly automated | [axe, 1 rule](#axe-rules-by-criterion) | Only warns: axe asks for a look at sound that starts by itself. |
| 1.4.3 Contrast (Minimum) | AA | partly automated | [axe, 1 rule](#axe-rules-by-criterion) | The page as it loads, in every theme. Text on an image or a gradient gets a warning, and a hover state is not seen. |
| 1.4.4 Resize Text | AA | partly automated | [axe, 1 rule](#axe-rules-by-criterion) | That the viewport tag allows zoom. `layout/zoom-200` warns about content cut off at the size of 200 % zoom, which is not real zoom. |
| 1.4.5 Images of Text | AA | manual | | |
| 1.4.10 Reflow | AA | partly automated | [`layout/reflow`](rules.md#layoutreflow) | At 320 px wide. Text cut off with an ellipsis or a line clamp is never counted, and tables, images, code blocks and toolbars only warn. |
| 1.4.11 Non-text Contrast | AA | manual | | The focus ring's contrast included. |
| 1.4.12 Text Spacing | AA | partly automated | [`layout/text-spacing`](rules.md#layouttext-spacing), [axe, 1 rule](#axe-rules-by-criterion) | Content that is cut off with the spacing on. Text that overlaps with it on is not found. |
| 1.4.13 Content on Hover or Focus | AA | manual | | |
| 2.1.1 Keyboard | A | partly automated | [axe, 3 rules](#axe-rules-by-criterion) | Scroll areas and frames the keyboard cannot reach. A control that works only with a pointer is not found. |
| 2.1.2 No Keyboard Trap | A | automated | [`keyboard/trap`](rules.md#keyboardtrap) | The page as it loads. A component that tells the user its own exit key fails too, although WCAG allows it. Not inside an iframe. |
| 2.1.4 Character Key Shortcuts | A | manual | | |
| 2.2.1 Timing Adjustable | A | partly automated | [axe, 1 rule](#axe-rules-by-criterion) | A timed refresh in a `meta` tag only. A session that runs out is not found. |
| 2.2.2 Pause, Stop, Hide | A | partly automated | [axe, 2 rules](#axe-rules-by-criterion) | `blink` and `marquee`. `motion/long` warns about long animations, and a canvas or an animation run by a script is not seen. |
| 2.3.1 Three Flashes or Below Threshold | A | manual | | |
| 2.4.1 Bypass Blocks | A | partly automated | [axe, 1 rule](#axe-rules-by-criterion) | Only warns, when a page has no heading, no main landmark and no skip link. `structure/main` and `keyboard/skip-link` are stricter. |
| 2.4.2 Page Titled | A | partly automated | [`structure/title-empty`](rules.md#structuretitle-empty) | That there is a title, not that it describes the page. |
| 2.4.3 Focus Order | A | manual | | `keyboard/order` warns and the dialog rules come close. Whether the order makes sense is for a person. |
| 2.4.4 Link Purpose (In Context) | A | partly automated | [axe, 2 rules](#axe-rules-by-criterion) | That a link has a name, not that the name says where it goes. |
| 2.4.5 Multiple Ways | AA | manual | | |
| 2.4.6 Headings and Labels | AA | manual | | |
| 2.4.7 Focus Visible | AA | automated | [`focus/not-visible`](rules.md#focusnot-visible) | The page as it loads. A field that draws an error when it loses focus can pass on that change alone. Not inside an iframe. |
| 2.4.11 Focus Not Obscured (Minimum) | AA | partly automated | [`focus/obscured`](rules.md#focusobscured) | Fixed and sticky content only, and none that ignores the pointer. |
| 2.5.1 Pointer Gestures | A | manual | | |
| 2.5.2 Pointer Cancellation | A | manual | | |
| 2.5.3 Label in Name | A | partly automated | [axe, 1 rule](#axe-rules-by-criterion) | Text in the page only. Text in an image is not read. |
| 2.5.4 Motion Actuation | A | not tested | | The checklist assumes a site that does not react to the device being moved. |
| 2.5.7 Dragging Movements | AA | manual | | |
| 2.5.8 Target Size (Minimum) | AA | automated | [axe, 1 rule](#axe-rules-by-criterion) | At 1280 by 720. A target that something else partly covers may get a warning. `layout/target-44` asks for 44 px, at 320 px wide too. |
| 3.1.1 Language of Page | A | automated | [`structure/lang`](rules.md#structurelang), [axe, 1 rule](#axe-rules-by-criterion) | Against the language the route is listed under, as the page loads. A switch on an open page is on the checklist. |
| 3.1.2 Language of Parts | AA | partly automated | [axe, 1 rule](#axe-rules-by-criterion) | That a `lang` value is valid. A quote in another language with no `lang` is not found. |
| 3.2.1 On Focus | A | manual | | The keyboard walk stops with an error when focus alone leaves the page. |
| 3.2.2 On Input | A | manual | | |
| 3.2.3 Consistent Navigation | AA | manual | | |
| 3.2.4 Consistent Identification | AA | manual | | |
| 3.2.6 Consistent Help | A | manual | | |
| 3.3.1 Error Identification | A | manual | | The `forms/error-*` rules check how an error is marked and tied to its field. Whether the text says what is wrong is for a person. |
| 3.3.2 Labels or Instructions | A | partly automated | [axe, 1 rule](#axe-rules-by-criterion) | Only warns, about a field with more than one label. A field with no label at all fails under 4.1.2. |
| 3.3.3 Error Suggestion | AA | manual | | |
| 3.3.4 Error Prevention (Legal, Financial, Data) | AA | manual | | |
| 3.3.7 Redundant Entry | A | manual | | |
| 3.3.8 Accessible Authentication (Minimum) | AA | manual | | `forms/paste-blocked` finds a password field that refuses a paste. |
| 4.1.2 Name, Role, Value | A | partly automated | [axe, 28 rules](#axe-rules-by-criterion) | The page as it loads. A state that does not follow what the control does is not found. |
| 4.1.3 Status Messages | AA | partly automated | [`announce/missing`](rules.md#announcemissing) | Only the messages a scenario asks about, with `expectAnnouncement()`. |

## axe rules by criterion

From axe-core 4.14.1. A rule can count for more than one criterion.

- **1.1.1:** `aria-meter-name`, `aria-progressbar-name`, `image-alt`, `input-image-alt`, `object-alt`, `role-img-alt`, `svg-img-alt`
- **1.2.2:** `video-caption`
- **1.3.1:** `aria-hidden-body`, `aria-required-children`, `aria-required-parent`, `definition-list`, `dlitem`, `list`, `listitem`, `td-headers-attr`, `th-has-data-cells`
- **1.3.5:** `autocomplete-valid`
- **1.4.1:** `link-in-text-block`
- **1.4.2:** `no-autoplay-audio`
- **1.4.3:** `color-contrast`
- **1.4.4:** `meta-viewport`
- **1.4.12:** `avoid-inline-spacing`
- **2.1.1:** `frame-focusable-content`, `scrollable-region-focusable`, `server-side-image-map`
- **2.2.1:** `meta-refresh`
- **2.2.2:** `blink`, `marquee`
- **2.4.1:** `bypass`
- **2.4.4:** `area-alt`, `link-name`
- **2.5.3:** `label-content-name-mismatch`
- **2.5.8:** `target-size`
- **3.1.1:** `html-xml-lang-mismatch`
- **3.1.2:** `valid-lang`
- **3.3.2:** `form-field-multiple-labels`
- **4.1.2:** `area-alt`, `aria-allowed-attr`, `aria-braille-equivalent`, `aria-command-name`, `aria-conditional-attr`, `aria-deprecated-role`, `aria-hidden-body`, `aria-hidden-focus`, `aria-input-field-name`, `aria-prohibited-attr`, `aria-required-attr`, `aria-roles`, `aria-tab-name`, `aria-toggle-field-name`, `aria-tooltip-name`, `aria-valid-attr`, `aria-valid-attr-value`, `button-name`, `duplicate-id-aria`, `frame-title`, `frame-title-unique`, `input-button-name`, `input-image-alt`, `label`, `link-name`, `nested-interactive`, `select-name`, `summary-name`

## The package's own rules

An automated rule runs on every listed route. A partly automated one runs only in a scenario that calls its helper. A warning never fails the run.

| Rule | Label | Status | What it asks for | Limits |
| --- | --- | --- | --- | --- |
| [`structure/main`](rules.md#structuremain) | house rule | automated | The page has a main landmark with content | It cannot be listed in the baseline, since the other checks need a main. |
| [`structure/lang`](rules.md#structurelang) | WCAG | automated | The page says which language it is in, and it is the right one | Read as the page loads. |
| [`structure/title-empty`](rules.md#structuretitle-empty) | WCAG | automated | The page has a title | |
| [`structure/title-duplicate`](rules.md#structuretitle-duplicate) | house rule | automated | No two routes share a title | |
| [`structure/one-h1`](rules.md#structureone-h1) | house rule | automated | The page has exactly one h1 | |
| [`structure/heading-order`](rules.md#structureheading-order) | house rule | automated | No heading level is skipped | |
| [`structure/live-regions`](rules.md#structurelive-regions) | house rule | automated | At most one status region and one alert region, both empty at load | |
| [`motion/reduced`](rules.md#motionreduced) | house rule | automated | Nothing moves when reduced motion is on | A canvas and an animation run by a script are not seen. |
| [`motion/long`](rules.md#motionlong) | warning | automated | No animation runs longer than 5 s or forever | A canvas and an animation run by a script are not seen. |
| [`forms/autocomplete`](rules.md#formsautocomplete) | house rule | automated | Email, phone and password fields say what they ask for | A field in a shadow root is not read. |
| [`forms/paste-blocked`](rules.md#formspaste-blocked) | house rule | automated | Password fields accept a paste | A field in a shadow root is not read, and a handler that ignores events made by a script passes. |
| [`layout/reflow`](rules.md#layoutreflow) | WCAG | automated | Content reflows at 320 px without scrolling sideways or being cut off | An ellipsis and a line clamp are never counted. |
| [`layout/reflow-excepted`](rules.md#layoutreflow-excepted) | warning | automated | Content that may need two dimensions scrolls sideways or is cut off at 320 px | |
| [`layout/text-spacing`](rules.md#layouttext-spacing) | WCAG | automated | No content is cut off with the WCAG text spacing applied | Text that overlaps with the spacing on is not found. |
| [`layout/target-44`](rules.md#layouttarget-44) | house rule | automated | Every standalone target is at least 44 by 44 px at 320 px and at 1280 px | |
| [`layout/zoom-200`](rules.md#layoutzoom-200) | warning | automated | No content is cut off at 640 by 360, the size of 1280 by 720 at 200 % zoom | The size of the page at that zoom, not real zoom. |
| [`layout/text-overlap`](rules.md#layouttext-overlap) | warning | automated | No two pieces of text overlap | |
| [`keyboard/focus-dropped`](rules.md#keyboardfocus-dropped) | house rule | automated | Focus never falls back to the page in the middle of the walk | Focus in a shadow root is one stop on its host. |
| [`keyboard/trap`](rules.md#keyboardtrap) | WCAG | automated | Keyboard focus never gets stuck | Focus in a shadow root is one stop on its host. A trap that only forced colors make is not found. The walk ends at a trap, so the stops after it are not checked. |
| [`keyboard/positive-tabindex`](rules.md#keyboardpositive-tabindex) | house rule | automated | No tab stop has a tabindex above 0 | Focus in a shadow root is one stop on its host. |
| [`keyboard/invisible-stop`](rules.md#keyboardinvisible-stop) | house rule | automated | Every tab stop renders a box | Focus in a shadow root is one stop on its host. |
| [`keyboard/hidden-attribute`](rules.md#keyboardhidden-attribute) | house rule | automated | No tab stop sits under a hidden attribute that a display rule overrides | Focus in a shadow root is one stop on its host. |
| [`keyboard/order`](rules.md#keyboardorder) | warning | automated | Tab order follows the order on screen | Focus in a shadow root is one stop on its host. Fixed and sticky stops are left out. |
| [`keyboard/skip-link`](rules.md#keyboardskip-link) | house rule | automated | The skip link lands on its target | Focus in a shadow root is one stop on its host. A page without a skip link gets no finding. |
| [`focus/not-visible`](rules.md#focusnot-visible) | WCAG | automated | Every tab stop shows that it has focus | Links that a CSS animation shows or hides can be missed, for every rule the keyboard walk feeds. The contrast of the ring is not measured, and a field that draws an error when it loses focus can pass. So can an element beside a video or a canvas that repaints by itself. An element that `display` or `visibility` hides when it loses focus is not judged, and neither is a component whose closed shadow root takes no focus from a script. The log says so for both. An element hidden by opacity or moved off screen passes. |
| [`focus/faint`](rules.md#focusfaint) | house rule | automated | The focus indicator is large enough and close to its element | The contrast of the ring is not measured. What `focus/not-visible` does not judge is not judged here either. |
| [`focus/caret-only`](rules.md#focuscaret-only) | house rule | automated | A text field shows more than the caret when it has focus | What `focus/not-visible` does not judge is not judged here either. |
| [`focus/forced-colors`](rules.md#focusforced-colors) | house rule | automated | Focus stays visible in forced colors | Chromium's emulation, not a real Windows contrast theme. What `focus/not-visible` does not judge is not judged here either. |
| [`focus/obscured`](rules.md#focusobscured) | WCAG | automated | No focused element is hidden behind fixed or sticky content | Content that ignores the pointer, or sits in a closed shadow root, is not seen. |
| [`focus/partly-obscured`](rules.md#focuspartly-obscured) | house rule | automated | No focused element is partly covered by fixed or sticky content | Content that ignores the pointer, or sits in a closed shadow root, is not seen. |
| [`focus/on-body`](rules.md#focuson-body) | house rule | partly automated | Focus is on an element when a scenario step ends | |
| [`dialog/focus-in`](rules.md#dialogfocus-in) | house rule | partly automated | Focus moves into a dialog that opens | |
| [`dialog/focus-escapes`](rules.md#dialogfocus-escapes) | house rule | partly automated | Tab stays inside an open dialog | |
| [`dialog/escape`](rules.md#dialogescape) | house rule | partly automated | Escape closes a dialog | |
| [`dialog/focus-return`](rules.md#dialogfocus-return) | house rule | partly automated | Focus returns to the element that opened the dialog | |
| [`route/focus`](rules.md#routefocus) | house rule | partly automated | A route change moves focus to the new page's heading | |
| [`forms/error-unmarked`](rules.md#formserror-unmarked) | house rule | partly automated | A field with an error has aria-invalid | |
| [`forms/error-unlinked`](rules.md#formserror-unlinked) | house rule | partly automated | A field with an error is tied to a text | A field tied to its hint alone passes. |
| [`forms/error-summary`](rules.md#formserror-summary) | house rule | partly automated | Focus lands on an error summary that links to each field with an error | |
| [`announce/missing`](rules.md#announcemissing) | WCAG | partly automated | A status message the page shows is announced | |
| [`announce/silent`](rules.md#announcesilent) | house rule | partly automated | Every action has an audible result | |
| [`announce/unexpected`](rules.md#announceunexpected) | house rule | partly automated | Nothing is announced that is no status message | |
| [`announce/repeated`](rules.md#announcerepeated) | house rule | partly automated | A message is announced once | |
| [`announce/region-late`](rules.md#announceregion-late) | house rule | partly automated | A live region is there before it is used | |
| [`announce/region-prefilled`](rules.md#announceregion-prefilled) | house rule | partly automated | A live region is empty before its first message | |
| [`announce/region-hidden`](rules.md#announceregion-hidden) | house rule | partly automated | A live region is exposed, and the same node, when its message comes | |
| [`announce/rich-content`](rules.md#announcerich-content) | house rule | partly automated | A live region holds text only | |
| [`announce/too-long`](rules.md#announcetoo-long) | house rule | partly automated | A message is at most 150 characters | |
| [`announce/assertive`](rules.md#announceassertive) | house rule | partly automated | Only a message that must interrupt is assertive | |
| [`announce/alert-injected`](rules.md#announcealert-injected) | warning | partly automated | An alert comes into the page with its text already in it | |
| [`announce/aria-extras`](rules.md#announcearia-extras) | warning | partly automated | A live region uses aria-atomic, aria-busy or aria-relevant | |
| [`announce/alert-plus-live`](rules.md#announcealert-plus-live) | warning | partly automated | role="alert" and aria-live sit on one element | |
| [`announce/partial`](rules.md#announcepartial) | warning | partly automated | A screen reader may read only the part of the message that changed | |
