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
  // The region's whole text after the change, as a screen reader gets it. Of
  // a region that comes in or shows with a region inside it, its own words.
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
  // A script put it there: nobody clicked the element, and it is no control or
  // was not on the page at the mark. That is how a router shows a new view.
  placed: boolean;
}

export type FocusSays = "says" | "holds" | "part" | "no";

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
  // moved to it, or into a dialog that has it as a line of its own. "holds":
  // it is in what has focus, and nothing makes a screen reader read it: the
  // button that was clicked and changed its own words, or a container as large
  // as a page. "part": what has focus only mentions it, as "not saved" does
  // "saved".
  focusSays(after: number, text: string): FocusSays;
  // The element that holds focus, followed into every shadow root a script
  // attached, closed ones too. Null when it is on <body>.
  focus(): Element | null;
  focusNow(after: number): FocusNow;
  // The elements that had focus at the mark or got it later, oldest first.
  focusedSince(after: number): Element[];
  // The form an element belongs to: its own, or the one around it, as for a
  // control in a shadow root or a div that is a button.
  formOf(el: Element): Element | null;
  // The form that was submitted since the mark: the one of the last press or
  // submit event, whichever came last, null when a press was in none. When
  // that names no form, or one that is gone from view, it is the one of the
  // last field the browser refused after it, and with no press, submit or
  // refusal the form of the last element with focus.
  formSince(after: number): Element | null;
  // Runs before each press a person makes, ahead of the page's own handlers:
  // the pointer, Enter or the space bar. One at a time.
  beforePress(run: () => void): void;
  // The text a screen reader gets from an element: no hidden parts, and a space
  // between blocks.
  textOf(el: Element): string;
  // Every element that matches, inside shadow roots too.
  find(selector: string): Element[];
  // selector() of an element, and its own path when it is in a shadow root.
  nameOf(el: Element): string;
  // Whether inner is outer or sits inside it, across shadow roots.
  holds(outer: Element, inner: Element | null): boolean;
  // Element.parentElement, across shadow roots and slots.
  parentOf(el: Element): Element | null;
}

declare global {
  var __wardA11yRecorder: PageRecorder;
}

// Runs inside the page, before any script of its own. It is sent as text, so
// it must not use anything from outside its own braces, except the page
// helpers, which the same init script installs first.
function pageRecorder(): PageRecorder {
  const { selector, visuallyHidden, offScreen } = globalThis.__wardA11y;
  type Politeness = "polite" | "assertive";
  interface Region {
    born: number;
    replaced: boolean;
    politeness: Politeness;
    // It had text when it came with the page or became a region.
    startedFilled: boolean;
    // It came into the page as a filled node.
    filled: boolean;
    // The same, and the text is its own.
    inserted: boolean;
    announced: number;
    // Not drawn at all, or drawn and kept from a screen reader.
    gone: boolean;
    muted: boolean;
    // The text of its own it had when it was last exposed.
    exposedText: string;
    // The text nodes and images in it that are not hidden. One that is here now,
    // was not before and was not written, was shown.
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
  // The elements that were on the page at the end of the last batch.
  const here = new WeakSet<Element>();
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
    // The page is not told which slot of a closed root holds a node.
    const closed = up instanceof Element && !up.shadowRoot ? roots.get(up) : undefined;
    for (const one of closed?.querySelectorAll("slot") ?? []) {
      if (one.assignedNodes().includes(node as Element | Text)) return one;
    }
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
    const out: Element[] = [];
    const own = from instanceof Element ? [from] : [];
    for (const el of [...own, ...from.querySelectorAll("*")]) {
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
  function closest(el: Element, css: string): Element | null {
    for (let up: Element | null = el; up; up = flatParent(up)) if (up.matches(css)) return up;
    return null;
  }

  // selector() reads the document. An element inside a shadow root is named
  // by its host, which may sit in a root too, and its own path in the root.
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
    return `${nameOf(root.host)} >>> ${path.join(" > ")}`;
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

  const inSight = (el: Element): boolean => getComputedStyle(el).visibility === "visible";
  // The display value of an element, or null when a screen reader gets nothing
  // from it. seen is false for a region under visibility: hidden, which its
  // children inherit: its text is read all the same, and the hidden flag tells.
  function exposedAs(el: Element, seen: boolean): string | null {
    if (el.matches('[aria-hidden="true"], [inert], script, style, template')) return null;
    const { display, visibility } = getComputedStyle(el);
    return display === "none" || (seen && visibility !== "visible") ? null : display;
  }

  // What a screen reader gets from nodes, in one walk: nothing that is hidden
  // inside them, the alt text of an image, and a space where a block starts or
  // ends. own leaves out the live regions inside, which speak for themselves,
  // and parts are the text nodes and images own comes from.
  interface Reading {
    text: string;
    own: string;
    parts: Set<Node>;
  }
  function read(nodes: Node[], seen = true): Reading {
    const out: Reading = { text: "", own: "", parts: new Set() };
    const say = (words: string, mine: boolean): void => {
      out.text += words;
      if (mine) out.own += words;
    };
    const visit = (node: Node, outer: boolean): void => {
      if (node instanceof Text) {
        say(node.data, outer);
        if (outer && node.data.trim() !== "") out.parts.add(node);
        return;
      }
      if (!(node instanceof Element)) return;
      const display = exposedAs(node, seen);
      if (display === null) return;
      const mine = outer && liveOf(node) === null;
      if (node instanceof HTMLImageElement) {
        say(` ${node.alt} `, mine);
        if (mine && node.alt.trim() !== "") out.parts.add(node);
        return;
      }
      if (node instanceof HTMLBRElement) {
        say(" ", mine);
        return;
      }
      // An icon is an image, and its title is a text of its own.
      const apart = node instanceof SVGSVGElement || !/^(?:inline|contents)/.test(display);
      if (apart) say(" ", mine);
      for (const child of childrenOf(node)) visit(child, mine);
      if (apart) say(" ", mine);
    };
    for (const node of nodes) visit(node, true);
    return out;
  }
  const spoken = (node: Node, seen = true): string => read([node], seen).text;
  // Whether something between a node and its region hides the node. What the
  // node itself hides, read() tells.
  function hiddenIn(region: Element, node: Node): boolean {
    const seen = inSight(region);
    for (let up = flatParent(node); up && up !== region; up = flatParent(up)) {
      if (exposedAs(up, seen) === null) return true;
    }
    return false;
  }
  const tidy = (text: string): string => text.replace(/\s+/g, " ").trim();
  function readRegion(region: Element): Reading {
    const { text, own, parts } = read(childrenOf(region), inSight(region));
    return { text: tidy(text), own: tidy(own), parts };
  }
  const textOf = (el: Element): string => readRegion(el).text;

  const INTERACTIVE =
    'a[href], button, input:not([type="hidden"]), select, textarea, summary, iframe, [tabindex]:not([tabindex="-1"]), [contenteditable=""], [contenteditable="true"]';

  // text is what the region says: all of it, or its own words when a region
  // inside it says the rest.
  function record(
    el: Element,
    region: Region,
    added: string,
    wasHidden: boolean,
    text: string,
  ): void {
    const explicit = el.getAttribute("aria-atomic");
    const role = roleOf(el);
    log.push({
      seq,
      channel: "region",
      politeness: region.politeness,
      target: nameOf(el),
      text,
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
    const { text, own, parts } = readRegion(el);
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
      parts,
      politeness: live,
      startedFilled: !inserted && text !== "",
      filled: inserted && text !== "",
      inserted: inserted && own !== "",
      announced: 0,
      ...hiding(el),
      exposedText: "",
    };
    if (!region.gone && !region.muted) region.exposedText = own;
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
      if (!el.isConnected && !region.filled) left.push({ seq, politeness, id, parent });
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
    for (const node of records.flatMap((change) => [...change.removedNodes])) {
      if (!(node instanceof Element) || node.isConnected) continue;
      for (const el of everything(node)) here.delete(el);
    }
    // An element of the page that became a region comes first, so a text
    // written before the role in the same task is a change in it. One that
    // came in with this batch is found below, with its text.
    for (const { target, attributeName } of records) {
      if (attributeName !== "role" && attributeName !== "aria-live") continue;
      if (!(target instanceof Element) || !target.isConnected) continue;
      if (here.has(target) && !regions.has(target)) register(target, false);
    }
    for (const change of records) {
      if (!change.target.isConnected || change.type === "attributes") continue;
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
          here.add(el);
          if (regions.has(el)) continue;
          const region = register(el, true);
          if (!region) continue;
          fresh.add(el);
          if (known) region.inserted = false;
          else if (region.inserted) {
            const { own } = readRegion(el);
            record(el, region, own, false, own);
          }
        }
      }
    }

    for (const [el, region] of regions) {
      if (fresh.has(el)) continue;
      const before = { ...region };
      Object.assign(region, hiding(el));
      const exposed = !region.gone && !region.muted;
      const { text, own, parts } = readRegion(el);
      if (exposed) region.exposedText = own;
      region.parts = parts;
      const wrote = [...(written.get(el) ?? [])].filter((node) => !hiddenIn(el, node));
      // Shown by a class, an attribute or a style sheet, wherever it changed.
      const shown = [...region.parts].filter((node) => !before.parts.has(node));
      const nodes = [...new Set([...wrote, ...shown])].filter(
        (node, _, all) => !all.some((other) => other !== node && other.contains(node)),
      );
      nodes.sort((a, b) =>
        a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1,
      );
      const seen = inSight(el);
      const added = tidy(nodes.map((node) => spoken(node, seen)).join(" "));
      const wasHidden = before.gone || before.muted;
      if (added !== "") {
        record(el, region, added, wasHidden, text);
      } else if (
        own !== "" &&
        exposed &&
        (before.gone || (wasHidden && own !== before.exposedText))
      ) {
        // It was filled while hidden, or it always was, and shows now. A
        // modal that closes gives back a text that was there before it
        // opened, and that is no message.
        record(el, region, own, true, own);
      }
    }
  }

  const observer = new MutationObserver(batch);
  const watch = (root: Document | ShadowRoot): void => {
    if (root instanceof ShadowRoot) hear(root);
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
  };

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
      here.add(el);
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
  interface Focus {
    seq: number;
    el: Element;
    // A control that is drawn anew by its own click has no form afterwards.
    form: Element | null;
    held: boolean;
    clicked: boolean;
  }
  const focused: Focus[] = [];
  const formOf = (el: Element): Element | null =>
    (el as Partial<HTMLInputElement>).form ?? closest(el, "form");
  // The clock at each click and key press of a person, or of the test.
  const inputs: number[] = [];
  let pressed: EventTarget[] = [];
  // One event passes the window first and then every root on its way. A
  // closed root tells only its own listener what is inside, and a focus that
  // moves between two elements of one root never reaches the window.
  let lastInput: Event | null = null;
  let lastFocus: Event | null = null;
  // The form of each press and submit, in order, and of each field the browser
  // refused. A page may ask the browser about a field at any time, so that one
  // counts last, and only when it came after the last press or submit: `acts`
  // is how many there were.
  const acts: { seq: number; form: Element | null }[] = [];
  const refusals: { seq: number; form: Element | null; acts: number }[] = [];
  // A press takes focus from a field before its click. What the page asks about
  // that field then is no answer to the press.
  let leaving = false;
  let atPress = (): void => {};
  function onInput(event: Event): void {
    if (!event.isTrusted) return;
    const again = event === lastInput;
    lastInput = event;
    leaving = false;
    if (!again) {
      inputs.push(seq);
      pressed = [];
    }
    const path = event.composedPath();
    if (event.type === "pointerdown") pressed.push(...path);
    else if (!["Enter", " "].includes((event as KeyboardEvent).key)) return;
    if (again) acts.pop();
    else atPress();
    // The button around a pressed span may name a form it is not in.
    const elements = path.filter((one) => one instanceof Element);
    const own = elements
      .map((el) => (el as Partial<HTMLInputElement>).form)
      .find((form) => form instanceof HTMLFormElement);
    const [el] = elements;
    acts.push({ seq, form: own ?? (el ? closest(el, "form") : null) });
  }
  function onSubmit(event: Event): void {
    const [form] = event.composedPath();
    if (form instanceof HTMLFormElement) acts.push({ seq, form });
  }
  function onInvalid(event: Event): void {
    const [el] = event.composedPath();
    if (el instanceof Element && !leaving) {
      refusals.push({ seq, form: formOf(el), acts: acts.length });
    }
  }
  function onLeave(): void {
    if (pressed.length > 0) leaving = true;
  }
  function onFocus(event: Event): void {
    const [el] = event.composedPath();
    if (!(el instanceof Element)) return;
    if (event === lastFocus) focused.pop();
    else seq++;
    lastFocus = event;
    focused.push({ seq, el, form: formOf(el), held: false, clicked: pressed.includes(el) });
  }
  function hear(from: Window | ShadowRoot): void {
    from.addEventListener("pointerdown", onInput, true);
    from.addEventListener("keydown", onInput, true);
    from.addEventListener("focus", onFocus, true);
    from.addEventListener("submit", onSubmit, true);
    from.addEventListener("invalid", onInvalid, true);
    // A field that changed says so right before it loses focus.
    from.addEventListener("change", onLeave, true);
    from.addEventListener("blur", onLeave, true);
  }
  hear(window);
  // A button may act as the pointer comes up, before the mouse button does. A
  // mouse has moved focus by then, so what loses it next is the page's doing.
  // On a touch screen the press takes focus after this, and mouseup ends it.
  addEventListener(
    "pointerup",
    (event) => {
      leaving = false;
      if (event.pointerType === "mouse") pressed = [];
    },
    true,
  );
  // The browser moves focus while the button is down. Focus a click handler
  // moves comes after it is up.
  addEventListener(
    "mouseup",
    () => {
      pressed = [];
      leaving = false;
    },
    true,
  );
  // The elements on the page at each mark.
  const present = new Map<number, WeakSet<Element>>();
  const focusedNow = (): Element | null => {
    let el = document.activeElement;
    for (let inner = el; inner; inner = rootOf(inner)?.activeElement ?? null) el = inner;
    return el === document.body || el === document.documentElement ? null : el;
  };

  function mark(): number {
    batch(observer.takeRecords());
    const at = seq;
    const el = focusedNow();
    present.set(at, new WeakSet(everything(document)));
    if (el) focused.push({ seq: ++seq, el, form: formOf(el), held: true, clicked: false });
    return at;
  }

  const focusedSince = (after: number): Element[] =>
    focused.filter((one) => one.seq > after).map((one) => one.el);

  const CONTROL = "a[href], button, input, select, textarea, summary, [contenteditable]";
  function focusNow(after: number): FocusNow {
    const el = focusedNow();
    const move = focused.findLast((one) => one.seq > after && !one.held && one.el === el);
    return {
      target: el ? nameOf(el) : "body",
      onBody: el === null,
      lost: el === null && focusedSince(after).length > 0,
      onHeading: el?.matches('h1:not([role]), [role="heading"][aria-level="1"]') ?? false,
      moved: move !== undefined,
      placed:
        move !== undefined &&
        !move.clicked &&
        (!move.el.matches(CONTROL) || !(present.get(after)?.has(move.el) ?? false)),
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
    // An element with display: contents, as a slot has, draws its text in the
    // box of the nearest one above it that has a box.
    const boxOf = (el: Element): Element => {
      const up = getComputedStyle(el).display === "contents" ? flatParent(el) : null;
      return up ? boxOf(up) : el;
    };
    const visible = (el: Element): boolean => {
      const box = boxOf(el);
      return (
        inSight(el) &&
        box.checkVisibility({ opacityProperty: true }) &&
        !visuallyHidden(box) &&
        !offScreen(box)
      );
    };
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
  const BLOCK = /^(?:block|flow-root|flex|grid|list-item|table)/;
  const inLine = (node: Node): boolean =>
    !(node instanceof Element) ||
    (getComputedStyle(node).display === "inline" &&
      !everything(node).some((el) => BLOCK.test(getComputedStyle(el).display)));
  // Whether an element, or one line inside it, is this text and nothing more.
  // A word inside a sentence is not, so "not saved" never says "saved". The
  // choices of a list are not read when focus comes to it.
  function hasLine(el: Element, text: string): boolean {
    if (el.matches("select, datalist") || !textOf(el).includes(text)) return false;
    if (textOf(el) === text) return true;
    let line = "";
    for (const child of childrenOf(el)) {
      if (inLine(child)) {
        line += spoken(child);
        continue;
      }
      if (tidy(line) === text || (child instanceof Element && hasLine(child, text))) return true;
      line = "";
    }
    return tidy(line) === text;
  }

  function focusSays(after: number, text: string): FocusSays {
    const el = focusedNow();
    if (!el) return "no";
    // What had focus at the mark.
    const before = focused.find((one) => one.held && one.seq === after + 1)?.el ?? null;
    const move = focused.findLast((one) => one.seq > after && !one.held && one.el === el);
    // A dialog reads its name and text when focus comes into it from outside.
    const dialog = closest(el, 'dialog, [role="dialog"], [role="alertdialog"]');
    const entered = move && dialog && !holds(dialog, before) && !move.clicked;
    // What names or describes an element is read with it, also when hidden.
    const namesOf = (one: Element): string[] => {
      const root = one.getRootNode() as Document | ShadowRoot;
      const byId = ["aria-labelledby", "aria-describedby", "aria-errormessage"].flatMap((name) => {
        const texts = (one.getAttribute(name) ?? "")
          .split(/\s+/)
          .map((id) => (id === "" ? "" : (root.getElementById(id)?.textContent ?? "")));
        return [...texts, texts.join(" ")];
      });
      return [one.getAttribute("aria-label") ?? "", ...byId].map(tidy);
    };
    if (entered && (hasLine(dialog, text) || namesOf(dialog).includes(text))) return "says";
    const own = el.matches("select, datalist") ? "" : textOf(el);
    const named = namesOf(el);
    if (hasLine(el, text) || named.includes(text)) {
      return move && !move.clicked && own.length <= MESSAGE ? "says" : "holds";
    }
    const around = entered ? [textOf(dialog), ...namesOf(dialog)] : [];
    return [own, ...named, ...around].some((one) => one.includes(text)) ? "part" : "no";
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
    focus: focusedNow,
    focusNow,
    focusedSince,
    textOf,
    formOf,
    formSince: (after) => {
      const act = acts.findLast((one) => one.seq >= after);
      const refused = refusals.findLast(
        (one) => one.seq >= after && (!act || one.acts === acts.length),
      );
      // The button of a dialog may have the page check the form behind it. A
      // form that was refused is there to be corrected, so one that is gone
      // from view gives way. Its box may be display: contents.
      const inView = (form: Element): boolean =>
        [form, ...form.querySelectorAll("*")].some((el) =>
          el.checkVisibility({ visibilityProperty: true, opacityProperty: true }),
        );
      if (act?.form && (!refused || inView(act.form))) return act.form;
      if (act || refused) return refused?.form ?? null;
      return focused.findLast((one) => one.seq > after && one.form !== null)?.form ?? null;
    },
    beforePress: (run) => {
      atPress = run;
    },
    find: (css) => everything(document).filter((el) => el.matches(css)),
    nameOf,
    holds,
    parentOf: flatParent,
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

// after is the clock of a mark, or 0 for all focus since the page loaded.
export const focusNow = (page: Page, after: number): Promise<FocusNow> =>
  page.evaluate((seq) => globalThis.__wardA11yRecorder.focusNow(seq), after);

// Whether a check passes within the time and still does a little later. A page
// that loads its data anew may draw an element again and lose the focus that
// was just put on it.
export async function settlesOn(
  page: Page,
  timeout: number,
  ask: () => Promise<true | null>,
): Promise<boolean> {
  if ((await poll(timeout, ask)) === null) return false;
  await page.waitForTimeout(QUIET_MS);
  return (await poll(0, ask)) !== null;
}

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

// Whether an announcement says this text: all the region says, or in a region
// that is not atomic the part that was added, which is what a screen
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
  let earlier: Heard[] = [];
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
        earlier = settled();
        log = [];
        // What the page before it showed is gone.
        out.shown = false;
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
