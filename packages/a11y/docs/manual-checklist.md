# Ward a11y manual checklist

What the suite leaves to a person. Go through it before a release that changes the interface, on the production build, with test data. The numbers are WCAG 2.2 criteria, and [coverage.md](coverage.md) says what a run has checked already.

It assumes a site with no audio or video that does not react to the device being moved. A site with audio or video needs 1.2.1, 1.2.2, 1.2.3, 1.2.4, 1.2.5 and 1.4.2 as well, and one that reacts to movement needs 2.5.4.

## Keyboard and pointer

- [ ] Everything a pointer can do, the keyboard can do too, hover menus and drag included. (2.1.1)
- [ ] The Tab order makes sense on each kind of page, and after something opens or closes. (2.4.3)
- [ ] Open each menu, dialog, picker and accordion with the keyboard: Tab gets out again, each stop shows its focus, and nothing covers it. (2.1.2, 2.4.7, 2.4.11)
- [ ] A menu or another block that is repeated on every page can be skipped. (2.4.1)
- [ ] Focus alone never opens, submits or moves anything. (3.2.1)
- [ ] Changing a field or a select does not load a page or move focus without a word about it first. (3.2.2)
- [ ] What shows on hover or focus stays while the pointer is on it, and Escape closes it. (1.4.13)
- [ ] A shortcut with one letter or sign can be turned off or changed, or works only while its control has focus. (2.1.4)
- [ ] A swipe, a pinch or a path has a plain click that does the same. (2.5.1)
- [ ] A press takes effect when the button is released, and sliding off it cancels. (2.5.2)
- [ ] Whatever is dragged can also be moved with single clicks. (2.5.7)
- [ ] Targets that show only after an action are at least 24 by 24 px, or have that much space around them. (2.5.8)

## Seeing

- [ ] Icons, borders of fields, chart parts and the focus ring have a contrast of at least 3:1 with what is beside them. (1.4.11)
- [ ] Text over an image or a gradient, and text in a hover, focus or error state, has a contrast of at least 4.5:1, or 3:1 when it is large. (1.4.3)
- [ ] Color is never the only signal: look at errors, links, charts and states in grayscale. (1.4.1)
- [ ] No picture shows text that could be real text, logos aside. (1.4.5)
- [ ] Nothing flashes more than three times in a second. (2.3.1)
- [ ] The page works upright and sideways on a phone. (1.3.4)
- [ ] At 200 % and 400 % zoom in a real browser, nothing is lost and text does not overlap. (1.4.4, 1.4.10)
- [ ] With text spacing from a bookmarklet, no text overlaps. (1.4.12)
- [ ] In a Windows contrast theme, icons, selected states and the focus ring still show.
- [ ] Movement by a script or on a canvas stops with reduced motion on, and can be paused. (2.2.2)

## Meaning

- [ ] The source order reads right with the CSS turned off. (1.3.2)
- [ ] No instruction rests on shape, size, place or sound alone, such as "the button on the right". (1.3.3)
- [ ] Alt texts, titles and link texts say the right thing. (1.1.1, 2.4.2, 2.4.4)
- [ ] Headings and labels describe what they belong to. (2.4.6)
- [ ] The name of a control holds the text shown on it, text in an image too. (2.5.3)
- [ ] A page can be found in more than one way, such as a menu and a search. (2.4.5)
- [ ] Menus come in the same order on every page. (3.2.3)
- [ ] The same function has the same name and icon everywhere. (3.2.4)
- [ ] Help or contact sits in the same place on every page that has it. (3.2.6)
- [ ] The language switch changes `<html lang>` on the open page, and a quote in another language has its own `lang`. (3.1.1, 3.1.2)

## Forms and sign-in

- [ ] An error says in text which field is wrong and what is wrong with it. (3.3.1)
- [ ] It also says how to fix it, when that is known. (3.3.3)
- [ ] A field that needs a format or is required says so before it is filled in. (3.3.2)
- [ ] A legal, financial or data-changing step can be undone, checked or confirmed. (3.3.4)
- [ ] Nobody has to give the same information twice in one process. (3.3.7)
- [ ] Fields for the user's own name, address and the like have the right `autocomplete`. (1.3.5)
- [ ] Sign-in needs no memory test or puzzle: paste, a password manager or a passkey works. (3.3.8)
- [ ] A session that runs out warns first and can be extended. (2.2.1)

## With NVDA

In Firefox or Chrome on Windows, with the speech viewer on (NVDA menu, Tools).

- [ ] Reading with the down arrow gives the page in order, with nothing hidden read and nothing shown left out. (1.3.2)
- [ ] H and D jump through headings and landmarks that make sense as an outline. (1.3.1, 2.4.6)
- [ ] Each control says its name, its role and its state, and the state follows when it changes. (4.1.2)
- [ ] A dialog says its name when it opens, and the opener is read when it closes.
- [ ] A refused form reads the summary, and each field reads its error. (3.3.1)
- [ ] A route change reads the new heading, once.
- [ ] Each status message is read once, whole, and does not cut off something more important. (4.1.3)
- [ ] A message that shows because a class changed on text already in the region is read. The suite counts it as announced, and I have not heard it in NVDA yet.
