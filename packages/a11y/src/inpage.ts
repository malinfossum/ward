import type { Page } from "@playwright/test";

// An element that cuts off or scrolls its content, on one axis.
export interface Clip {
  target: string;
  axis: "x" | "y";
  // hidden: cut off. scroll: reachable by scrolling inside the element.
  // ellipsis and clamp: cut off on purpose, with a visible sign.
  kind: "hidden" | "scroll" | "ellipsis" | "clamp";
  // Inside, or caused only by, content WCAG 1.4.10 lets need two dimensions.
  // Always false for a known clip: no check reads it there, so it is not
  // worked out.
  excepted: boolean;
  // The same element, on the same axis, was clipped at the read the page
  // remembered: the layout checks' first read, at 1280 px. Told by the
  // element itself, not its selector, which can shift between widths. An
  // element mounted after that read is told by its selector, axis and kind.
  known: boolean;
}

// An element that passes the right edge of the viewport while its parent does not.
export interface OverflowRoot {
  target: string;
  excepted: boolean;
}

// A box in viewport coordinates, by its four edges.
export interface Edges {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

// A box in viewport coordinates.
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

// Where focus is, as the keyboard walk reads it after a key press.
export interface StopRead {
  // element: an element of the page has focus. body: nothing has, and
  // hasFocus tells focus that fell back to the page (true) from focus that
  // left it for the browser (false). frame: focus is inside an iframe, which
  // the walk does not enter, so the page's active element is the iframe.
  kind: "element" | "body" | "frame";
  hasFocus: boolean;
  // The serial number the page helpers gave the element the first time a
  // read met it, or 0 for the page itself. The walk tells elements apart by
  // it: two elements can share a selector over time.
  id: number;
  // selector() of the element, or "body". It names the stop in a report.
  target: string;
  // What the element is, in plain words for a message: "link", "button".
  role: string;
  // The box the element shows, or null when it renders none.
  box: Box | null;
  // The box of the stop before it, read in the same call, so a scroll
  // between two reads moves both boxes the same way. Null when there is no
  // stop before it or that element is gone.
  previousBox: Box | null;
  // The tabindex attribute as the browser parses it, or null when it is
  // absent or not a number.
  tabindex: number | null;
  // Whether Tab can reach the element that has focus: a link, a button or an
  // editor with no tabindex can, a dialog's container with -1 cannot.
  tabbable: boolean;
  // An input that takes typed text, a textarea or a contenteditable element.
  textField: boolean;
  // The element or an ancestor has the hidden attribute, and the element
  // renders anyway because an author display rule overrides it.
  hiddenAttribute: boolean;
  // The element or an ancestor is position: fixed or sticky.
  fixed: boolean;
  // The element is inside an open modal: a dialog opened with showModal(),
  // or an element with aria-modal="true".
  inDialog: boolean;
}

// The element the last focus event reached, as the walk names it.
export interface Focused {
  id: number;
  target: string;
  role: string;
}

// What fixed or sticky content covers of the focused element, read at nine
// sample points.
export interface Cover {
  // How many of the nine points it covers.
  covered: number;
  // Every covered point is under content that hides what is beneath it.
  opaque: boolean;
  // The name of the first fixed or sticky box that covers a point, empty
  // when none does.
  by: string;
  // The boxes of the fixed or sticky boxes that cover a point, in whole
  // pixels rounded outward: the compare leaves them out of its count.
  areas: Box[];
}

export interface PageHelpers {
  readStop(previous?: number): StopRead;
  keyPrevented(): boolean;
  followingInDom(after: number): number[] | null;
  coverOf(): Cover;
  lastFocus(): Focused | null;
  idOf(el: Element): number;
  byId(id: number): Element | null;
  deepFocus(): Element | null;
  finishMotion(): void;
  flatParent(el: Element): Element | null;
  collapseSelection(): void;
  takesText(el: Element): boolean;
  selector(el: Element): string;
  rendered(el: Element): boolean;
  // The document and every open shadow root in it.
  rootsIn(): (Document | ShadowRoot)[];
  // Rendered and open to a person: not under inert or aria-hidden="true".
  shown(el: Element): boolean;
  // Remembers how far every box is scrolled, the page itself left out, and
  // puts it back.
  holdScroll(): void;
  putScroll(): void;
  visuallyHidden(el: Element): boolean;
  hostOf(el: Element): Element;
  outOfSight(el: Element): boolean;
  offScreen(el: Element, stop?: Element | null): boolean;
  clippers(from: Element | null): DOMRect[];
  clipTo(box: DOMRect, clips: DOMRect[]): Edges;
  clippedNow(remember?: boolean): Clip[];
  overflowRoots(): { roots: OverflowRoot[]; pageScroll: boolean };
}

declare global {
  var __wardA11y: PageHelpers;
}

// Runs inside the page. It is sent as text, so it must not use anything from
// outside its own braces.
function pageHelpers(): PageHelpers {
  // An id a library generates while rendering shifts when a component is
  // added earlier in the tree, so a target built from it stops matching on
  // the next build. React's useId writes ":r3:" in 18 and 19.0, "«r3»" in
  // 19.1 and "_r_3_" since 19.2 (R for an id from the server, H and a number
  // for a second id in one component, the number in base 32). Radix, Headless
  // UI and React Aria put their name in front of theirs. React's
  // identifierPrefix goes inside the delimiters (":app-r1:", "«app-r1»",
  // "_app-r_1_"). The useId forms must not follow a letter or digit, so a
  // hand-written id like "nav:rail:" is not read as generated.
  const GENERATED_ID =
    /^(?:radix-|headlessui-|react-aria)|(?<![A-Za-z0-9]):[\w-]*[rR][0-9a-vH]+:|(?<![A-Za-z0-9])«[\w-]*[rR][0-9a-vH]+»|(?<![A-Za-z0-9])_[\w-]*[rR]_[0-9a-vH]+_/;

  // A selector that matches exactly this element: the nearest unique id that
  // no library generated, or a path of tag names from body. One baseline
  // entry covers one element.
  function selector(el: Element): string {
    const parts: string[] = [];
    let node: Element | null = el;
    while (node && node !== document.documentElement && node !== document.body) {
      const own = node.id !== "" && !GENERATED_ID.test(node.id);
      const id = own ? `#${CSS.escape(node.id)}` : "";
      if (id !== "" && document.querySelectorAll(id).length === 1) {
        parts.unshift(id);
        return parts.join(" > ");
      }
      const tag = node.localName;
      const twins = [...(node.parentElement?.children ?? [])].filter(
        (child) => child.localName === tag,
      );
      // A custom element's name may hold characters a selector reads as
      // syntax: x-a.b is the tag x-a with the class b unless it is escaped.
      const name = CSS.escape(tag);
      parts.unshift(twins.length > 1 ? `${name}:nth-of-type(${twins.indexOf(node) + 1})` : name);
      node = node.parentElement;
    }
    parts.unshift(node === document.documentElement ? "html" : "body");
    return parts.join(" > ");
  }

  function rendered(el: Element): boolean {
    return el.checkVisibility({ visibilityProperty: true });
  }

  function shown(el: Element): boolean {
    if (!rendered(el)) return false;
    // A dialog opened with showModal() is out of an ancestor's inert.
    let modal = false;
    for (let up: Element | null = el; up; up = flatParent(up)) {
      if (up.matches('[aria-hidden="true"]') || (!modal && up.matches("[inert]"))) return false;
      modal ||= up.matches("dialog:modal");
    }
    return true;
  }

  // The document or root given and every open shadow root in it.
  function rootsIn(from: Document | ShadowRoot = document): (Document | ShadowRoot)[] {
    const inner = [...from.querySelectorAll("*")].flatMap((el) => el.shadowRoot ?? []);
    return [from, ...inner.flatMap(rootsIn)];
  }

  // Every scrolled box, in shadow roots too.
  function scrolled(): Element[] {
    return rootsIn()
      .flatMap((root) => [...root.querySelectorAll("*")])
      .filter(
        (el) => el !== document.scrollingElement && (el.scrollLeft !== 0 || el.scrollTop !== 0),
      );
  }

  let scrolls = new Map<Element, [left: number, top: number]>();
  function holdScroll(): void {
    scrolls = new Map(scrolled().map((el) => [el, [el.scrollLeft, el.scrollTop]]));
  }
  function putScroll(): void {
    for (const el of new Set([...scrolled(), ...scrolls.keys()])) {
      const [left, top] = scrolls.get(el) ?? [0, 0];
      el.scrollTo({ left, top, behavior: "instant" });
    }
  }

  // The .sr-only pattern, on the element or an ancestor: a box of at most
  // 1 x 1 px that hides its overflow, or a clip that shows nothing. A screen
  // reader reads it and the eye is not meant to see it, so it is neither a
  // target nor lost content. The ancestors are those of the flat tree, across
  // shadow roots.
  function visuallyHidden(el: Element): boolean {
    for (let node: Element | null = el; node; node = flatParent(node)) {
      const style = getComputedStyle(node);
      if (style.clip === "rect(0px, 0px, 0px, 0px)" || style.clipPath === "inset(50%)") {
        return true;
      }
      const box = node.getBoundingClientRect();
      const hides = style.overflowX !== "visible" || style.overflowY !== "visible";
      if (box.width <= 1 && box.height <= 1 && hides) return true;
    }
    return false;
  }

  // The outermost shadow host an element sits in, or the element itself when
  // it is in the document.
  function hostOf(el: Element): Element {
    let host = el;
    while (host.getRootNode() instanceof ShadowRoot) {
      host = (host.getRootNode() as ShadowRoot).host;
    }
    return host;
  }

  // Whether nobody can see an animated element: it, or the outermost shadow
  // host it sits in, is not rendered or is under visibility: hidden, or an
  // ancestor (across shadow roots) is at opacity 0, as in a loader that
  // faded out. Its own opacity is not read: an animation that moves and
  // fades in starts at opacity 0 and is still seen.
  function outOfSight(el: Element): boolean {
    const parentOf = (node: Element): Element | null => {
      if (node.parentElement) return node.parentElement;
      const root = node.getRootNode();
      return root instanceof ShadowRoot ? root.host : null;
    };
    const host = hostOf(el);
    if (!rendered(el) || !rendered(host)) return true;
    for (let up = parentOf(el); up; up = parentOf(up)) {
      if (getComputedStyle(up).opacity === "0") return true;
    }
    return false;
  }

  // An element's padding box in viewport coordinates: inside its borders,
  // without its scroll bars.
  function paddingBox(el: Element): DOMRect {
    const edge = el.getBoundingClientRect();
    return new DOMRect(
      edge.left + el.clientLeft,
      edge.top + el.clientTop,
      el.clientWidth,
      el.clientHeight,
    );
  }

  // The padding boxes of from and of every element above it, up to body,
  // that does not show its overflow. What lies inside them shows only where
  // all of them overlap.
  function clippers(from: Element | null): DOMRect[] {
    const out: DOMRect[] = [];
    for (
      let up = from;
      up && up !== document.body && up !== document.documentElement;
      up = up.parentElement
    ) {
      const style = getComputedStyle(up);
      if (
        style.display !== "inline" &&
        (style.overflowX !== "visible" || style.overflowY !== "visible")
      ) {
        out.push(paddingBox(up));
      }
    }
    return out;
  }

  // The part of a box that every clipper shows. Nothing shows when right is
  // not past left or bottom is not past top.
  function clipTo(box: DOMRect, clips: DOMRect[]): Edges {
    let { left, top, right, bottom } = box;
    for (const clip of clips) {
      left = Math.max(left, clip.left);
      top = Math.max(top, clip.top);
      right = Math.min(right, clip.right);
      bottom = Math.min(bottom, clip.bottom);
    }
    return { left, top, right, bottom };
  }

  // WCAG 1.4.10 excepts content that needs two dimensions. A finding caused
  // only by one of these is a warning: I cannot tell whether it needs the width.
  const EXCEPTED =
    'table:not([role="presentation"]):not([role="none"]), img, svg, video, canvas, pre, [role="toolbar"]';
  const NARROWEST = 320;
  // A text field scrolls its own value, and an svg is excepted as a whole.
  const UNREAD = "input, select, textarea, iframe, option";

  // Placed out of reach on purpose: an off-canvas drawer, a skip link that
  // waits above the page, a toast slid out by a transform. The element lies
  // wholly past the right edge of the viewport, above the top of the
  // document or before its left edge, and so does a box from it up to stop
  // (a clipper; body when there is none) that is fixed, absolutely
  // positioned or moved by a transform. In-flow content past an edge is
  // lost wherever it starts, and a transform on a box still in view (a
  // layer hint such as translateZ(0)) puts nothing out of view.
  function offScreen(el: Element, stop: Element | null = null): boolean {
    const width = document.documentElement.clientWidth;
    const near = el.getBoundingClientRect();
    if (near.left < width && near.bottom > 0 && near.right > 0) return false;
    // A box in a fixed one is placed against the viewport, which scrolling
    // does not move. Any other is placed in the document.
    let fixed = false;
    for (let up: Element | null = el; up && !fixed; up = flatParent(up)) {
      fixed = getComputedStyle(up).position === "fixed";
    }
    const x = fixed ? 0 : scrollX;
    const y = fixed ? 0 : scrollY;
    const out = (node: Element): boolean => {
      const box = node.getBoundingClientRect();
      return box.left >= width || box.bottom + y <= 0 || box.right + x <= 0;
    };
    if (!out(el)) return false;
    for (
      let up: Element | null = el;
      up && up !== stop && up !== document.body && up !== document.documentElement;
      up = flatParent(up)
    ) {
      const style = getComputedStyle(up);
      const placed =
        style.position === "fixed" ||
        style.position === "absolute" ||
        style.transform !== "none" ||
        style.translate !== "none";
      if (placed && out(up)) return true;
    }
    return false;
  }
  // Not painted: opacity 0 or visibility hidden, on the element or an
  // ancestor, as in a toast that faded out.
  const unpainted = (el: Element): boolean =>
    !el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  // Whether a person could see a node inside stop, a clipper: not a shape in
  // an svg, rendered and painted, not placed out of reach on purpose, and not
  // visually hidden.
  function reachable(node: Element, stop: Element): boolean {
    return (
      !insideSvg(node) &&
      rendered(node) &&
      !unpainted(node) &&
      !offScreen(node, stop) &&
      !visuallyHidden(node)
    );
  }
  // What a person can lose: text, something that takes focus, or an image
  // that is not marked as decoration. A shape that bleeds off the edge
  // under body { overflow-x: hidden } holds none of it.
  const CONTENT =
    'a[href], button, input, select, textarea, summary, iframe, [tabindex], [contenteditable], img:not([alt=""]), [role="img"][aria-label], [role="img"][aria-labelledby], svg[aria-label], svg[aria-labelledby]';
  const holdsContent = (el: Element): boolean =>
    (el.textContent ?? "").trim() !== "" ||
    el.matches(CONTENT) ||
    el.querySelector(CONTENT) !== null;

  const ownText = (el: Element): Text[] =>
    [...el.childNodes].filter(
      (node): node is Text =>
        node.nodeType === Node.TEXT_NODE && (node.textContent ?? "").trim() !== "",
    );
  // Whether a line of an element's own text ends past an x position. A
  // nowrap heading with a decorative icon after it spills its words past the
  // edge, and the icon passes the edge too. Text an element clips itself (an
  // ellipsis) is that element's own clip, and a line's rect ignores clipping.
  // With clipped, the element is the clip being judged, and the words it
  // cuts off count too.
  const ownTextPasses = (el: Element, edge: number, clipped = false): boolean => {
    if (!clipped && getComputedStyle(el).overflowX !== "visible") return false;
    const range = document.createRange();
    return ownText(el).some((text) => {
      range.selectNodeContents(text);
      return [...range.getClientRects()].some((line) => line.width > 0 && line.right > edge);
    });
  };

  // Whether an element's box ends past an x position.
  const passes = (node: Element, edge: number): boolean => {
    const box = node.getBoundingClientRect();
    return box.width > 0 && box.height > 0 && box.right > edge;
  };
  // Whether what an element shows spills past an x position. A text field's
  // value scrolls inside it, so a field only counts by its box.
  const spills = (node: Element, edge: number): boolean =>
    !node.matches(UNREAD) &&
    getComputedStyle(node).overflowX === "visible" &&
    node.getBoundingClientRect().left + node.scrollWidth > edge;
  // scrollWidth includes an absolutely positioned decoration inside the box,
  // so a spill counts only at the deepest box: when no rendered child passes
  // or spills itself.
  const childGoesPast = (node: Element, edge: number): boolean =>
    [...node.children].some(
      (child) => rendered(child) && (passes(child, edge) || spills(child, edge)),
    );

  // Whether something an element clips on the right is content: text of its
  // own, or a rendered, on-screen descendant that holds content and passes
  // the element's right edge or spills text past it. A decoration that
  // bleeds out of a wrapper loses nothing.
  function losesContentX(el: Element): boolean {
    if (ownText(el).length > 0) return true;
    const right = el.getBoundingClientRect().right + 1;
    // The geometry comes first: it is cheaper than the filters after it.
    return [...el.querySelectorAll("*")].some((inner) => {
      // A decoration that passes the edge still stops a spill at the deepest
      // box: the words beside it count by their own lines.
      const past =
        passes(inner, right) ||
        ownTextPasses(inner, right) ||
        (spills(inner, right) && !childGoesPast(inner, right));
      return past && reachable(inner, el) && holdsContent(inner);
    });
  }

  // Whether something an element clips at the bottom is content: a glyph
  // rect of its text, or the box of a focusable, replaced or labeled
  // descendant, ends below the element's visible bottom. Margins and empty
  // leading hold nothing and never count. A box wholly past the element's
  // left or right edge is a sideways loss, which losesContentX and the
  // carousel rule judge: the next slide of a carousel whose height follows
  // the shown one is no loss at the bottom.
  function losesContentY(el: Element): boolean {
    const pad = paddingBox(el);
    const bottom = pad.bottom + 1;
    const { left, right } = pad;
    const beside = (node: Element): boolean => {
      const rect = node.getBoundingClientRect();
      return rect.left >= right || rect.right <= left;
    };
    const shown = (node: Element): boolean => !beside(node) && reachable(node, el);
    // A box inside el that clips vertically reports its own loss through
    // clippedNow, so what it holds is never el's. A content descendant is
    // checked from its parent up: Chromium gives img and input overflow clip
    // and textarea overflow auto, which clip only what is inside them.
    const inInnerClipper = (node: Element): boolean => {
      for (let up: Element | null = node; up && up !== el; up = up.parentElement) {
        if (getComputedStyle(up).overflowY !== "visible") return true;
      }
      return false;
    };
    const range = document.createRange();
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    // The geometry comes first: it is cheaper than the filters after it.
    for (let text = walker.nextNode(); text; text = walker.nextNode()) {
      const parent = text.parentElement;
      if ((text.textContent ?? "").trim() === "" || !parent) continue;
      range.selectNodeContents(text);
      const below = [...range.getClientRects()].some(
        (line) => line.height > 0 && line.bottom > bottom,
      );
      if (below && shown(parent) && !inInnerClipper(parent)) return true;
    }
    return [...el.querySelectorAll(CONTENT)].some((inner) => {
      const rect = inner.getBoundingClientRect();
      const below = rect.width > 0 && rect.height > 0 && rect.bottom > bottom;
      const parent = inner.parentElement;
      return below && shown(inner) && !(parent !== null && inInnerClipper(parent));
    });
  }

  const insideSvg = (el: Element): boolean => el.localName !== "svg" && el.closest("svg") !== null;
  const unread = (el: Element): boolean => el.matches(UNREAD) || insideSvg(el);

  // How wide an element's content is: its box, or what spills out of it.
  function extent(el: Element): number {
    const box = el.getBoundingClientRect();
    return getComputedStyle(el).overflowX === "visible"
      ? Math.max(box.width, el.scrollWidth)
      : box.width;
  }

  // Whether a clipper and its panels look like a carousel: a panel shown
  // wholly inside the clip box from side to side, and a signal that the
  // hidden panels are slides. Every panel as wide as the clip box (one per
  // view, within 1 px), scroll snapping on the clipper, or
  // aria-roledescription saying carousel or slide (or the Norwegian karusell
  // or lysbilde) on the clipper, an ancestor or a panel. Only the sideways
  // extent is read: what a clipper cuts off at the bottom is its own finding
  // on the y axis.
  function carousel(el: Element, panels: Element[]): boolean {
    const { left, right } = paddingBox(el);
    const inside = (panel: Element): boolean => {
      const rect = panel.getBoundingClientRect();
      return rect.width > 0 && rect.left >= left - 1 && rect.right <= right + 1;
    };
    if (!panels.some(inside)) return false;
    const ROLE = /carousel|slide|karusell|lysbilde/i;
    const described = (node: Element): boolean =>
      ROLE.test(node.getAttribute("aria-roledescription") ?? "");
    let named = panels.some(described);
    for (let up: Element | null = el; up && !named; up = up.parentElement) named = described(up);
    return (
      named ||
      getComputedStyle(el).scrollSnapType !== "none" ||
      panels.every((panel) => panel.getBoundingClientRect().width >= el.clientWidth - 1)
    );
  }

  // Whether all an element holds past an x position is content WCAG 1.4.10
  // excepts. No line of its own text, or of a descendant's outside an
  // excepted element, ends past it. Every rendered box with content that
  // passes it or spills past it is inside an excepted element, or holds one
  // that is past it too (a frame around a wide image). And at least one is
  // past it. A decoration holds no content and never counts.
  function onlyExceptedPast(el: Element, edge: number): boolean {
    const inside = [...el.querySelectorAll("*")];
    const excepted = (node: Element): boolean => node.closest(EXCEPTED) !== null;
    const textPast = [el, ...inside].some(
      (inner) => rendered(inner) && !excepted(inner) && ownTextPasses(inner, edge, inner === el),
    );
    if (textPast) return false;
    const past = inside.filter(
      (inner) =>
        rendered(inner) &&
        !visuallyHidden(inner) &&
        holdsContent(inner) &&
        (passes(inner, edge) || spills(inner, edge)),
    );
    return (
      past.length > 0 &&
      past.every(
        (inner) =>
          excepted(inner) ||
          past.some((other) => other !== inner && inner.contains(other) && excepted(other)),
      )
    );
  }

  function exceptedX(el: Element, kind: Clip["kind"]): boolean {
    if (el.closest(EXCEPTED) !== null) return true;
    // The panels are the children of the first element that has more than
    // one: a scroller often holds one list, and the list holds the cards. A
    // lone child with no children of its own (a paragraph) leaves no panels.
    // Only block-level boxes are panels: a container with text of its own or
    // an inline child (a link in a paragraph) has none.
    const panelsOf = (container: Element): Element[] => {
      const kids = [...container.children].filter(rendered);
      const hasText = ownText(container).length > 0;
      const inline = kids.some((kid) => getComputedStyle(kid).display === "inline");
      return hasText || inline ? [] : kids;
    };
    let panels = panelsOf(el);
    for (let only = panels[0]; panels.length === 1 && only; only = panels[0]) {
      panels = panelsOf(only);
    }
    const fit = panels.length > 0 && panels.every((panel) => extent(panel) <= NARROWEST + 0.5);
    // A sideways scroller whose panels each fit the narrowest screen.
    if (kind === "scroll" && fit) return true;
    // A carousel that clips: the same panels, at least one of them shown
    // wholly inside the clip box, and everything with content past the
    // clipping edge lies wholly past it. The boxes that hold the panels (a
    // flex row as wide as all slides) are not content of their own. A
    // content column that is only partly past the edge is cut off, and so is
    // a line of text that spills across it. A row of links or columns whose
    // edge falls in a gap looks the same, so it also needs a carousel
    // signal: one panel per view, scroll snapping, or a role description
    // that says carousel or slide.
    if (kind === "hidden" && fit && carousel(el, panels)) {
      const clipEdge = paddingBox(el).right;
      const straddles = (rect: DOMRect): boolean =>
        rect.width > 0 && rect.right > clipEdge + 1 && rect.left < clipEdge - 1;
      const wrapsPanel = (inner: Element): boolean =>
        panels.some((panel) => panel !== inner && inner.contains(panel));
      const range = document.createRange();
      // The geometry comes first: it is cheaper than the filters after it.
      const cut = [...el.querySelectorAll("*")].some((inner) => {
        const rect = inner.getBoundingClientRect();
        const across =
          (rect.height > 0 && straddles(rect)) ||
          ownText(inner).some((text) => {
            range.selectNodeContents(text);
            return [...range.getClientRects()].some(straddles);
          });
        return across && !wrapsPanel(inner) && reachable(inner, el) && holdsContent(inner);
      });
      if (!cut) return true;
    }
    // Text that spills leaves no box past the edge, so it is never excepted,
    // also when an image or an icon after it passes the edge as well.
    return onlyExceptedPast(el, el.getBoundingClientRect().right + 1);
  }

  // What the remembered read saw. The elements it clipped, by axis, and
  // every element in the document then. They stay in the page, on this
  // helpers object, in WeakSets: an attribute on the element could wake the
  // page's own MutationObserver, and a selector can name another element
  // once a responsive page adds a sibling of the same tag. And its clips by
  // axis, kind and selector, for an element a component mounted anew on the
  // resize, which has no element to compare.
  const memory = () => ({
    x: new WeakSet<Element>(),
    y: new WeakSet<Element>(),
    all: new WeakSet<Element>(),
    clips: new Set<string>(),
  });
  let remembered = memory();

  // Every element that cuts off or scrolls its content right now. The checks
  // compare two reads, so what counts as lost is decided there. With
  // remember, this read is the one later reads are told apart from.
  //
  // A clip is known when the remembered read clipped the same element on
  // the same axis. An element that did not exist then (a component that
  // remounts on resize) is known by a clip with the same selector, axis and
  // kind. An element that existed then and was not clipped is never known
  // by its selector, which may have moved to it from another element.
  //
  // A clipper that shows less than 1 px on an axis (a menu folded shut with
  // max-height: 0) hides its content on purpose there, and loses nothing.
  function clippedNow(remember = false): Clip[] {
    const out: Clip[] = [];
    const seen = memory();
    // excepted runs only for a clip that is not known.
    const add = (
      el: Element,
      axis: Clip["axis"],
      kind: Clip["kind"],
      excepted: () => boolean,
    ): void => {
      const target = selector(el);
      const key = `${axis} ${kind} ${target}`;
      seen[axis].add(el);
      seen.clips.add(key);
      const known =
        remembered[axis].has(el) || (!remembered.all.has(el) && remembered.clips.has(key));
      out.push({ target, axis, kind, excepted: !known && excepted(), known });
    };
    for (const el of document.querySelectorAll("body *")) {
      const style = getComputedStyle(el);
      if (style.overflowX === "visible" && style.overflowY === "visible") continue;
      if (unread(el) || !rendered(el) || visuallyHidden(el)) continue;
      const scrolls = (value: string): boolean => value === "auto" || value === "scroll";
      if (
        style.overflowX !== "visible" &&
        el.clientWidth >= 1 &&
        el.scrollWidth > el.clientWidth + 1 &&
        losesContentX(el)
      ) {
        const kind: Clip["kind"] =
          style.textOverflow === "ellipsis"
            ? "ellipsis"
            : scrolls(style.overflowX)
              ? "scroll"
              : "hidden";
        add(el, "x", kind, () => exceptedX(el, kind));
      }
      if (
        style.overflowY !== "visible" &&
        el.clientHeight >= 1 &&
        el.scrollHeight > el.clientHeight + 1 &&
        losesContentY(el)
      ) {
        const clamp = style.webkitLineClamp;
        const kind: Clip["kind"] =
          clamp !== "" && clamp !== "none"
            ? "clamp"
            : scrolls(style.overflowY)
              ? "scroll"
              : "hidden";
        add(el, "y", kind, () => el.closest(EXCEPTED) !== null);
      }
    }
    if (remember) {
      for (const el of document.querySelectorAll("*")) seen.all.add(el);
      remembered = seen;
    }
    return out;
  }

  // The elements that push past the right edge of the viewport: a box that
  // passes it while its parent's box does not, or the deepest element whose
  // text spills past it. Content inside an element that clips or scrolls
  // sideways is that element's finding, from clippedNow(). Overflow on body
  // and html clips the viewport itself, which is what this looks for. A root
  // that is not painted, is placed out of view on purpose, or holds nothing a
  // person could lose, is left out: a page that conforms must not trip the
  // WCAG rule.
  function overflowRoots(): { roots: OverflowRoot[]; pageScroll: boolean } {
    const width = document.documentElement.clientWidth;
    const edge = width + 1;
    const insideClipper = (el: Element): boolean => {
      for (
        let up = el.parentElement;
        up && up !== document.body && up !== document.documentElement;
        up = up.parentElement
      ) {
        if (getComputedStyle(up).overflowX !== "visible") return true;
      }
      return false;
    };
    const roots: OverflowRoot[] = [];
    for (const el of document.querySelectorAll("body *")) {
      if (!passes(el, edge) && !spills(el, edge)) continue;
      if (insideSvg(el) || !rendered(el) || visuallyHidden(el) || insideClipper(el)) continue;
      if (unpainted(el) || offScreen(el) || !holdsContent(el)) continue;
      const parent = el.parentElement;
      const boxRoot =
        passes(el, edge) && !(parent !== null && parent !== document.body && passes(parent, edge));
      // Its own words past the edge, or a spill no child accounts for. A
      // decorative icon after nowrap text passes the edge too, so the words
      // count by their own lines. A decoration alone never makes its
      // positioned parent a root: the parent's scrollWidth includes it.
      const spillRoot = !passes(el, edge) && (ownTextPasses(el, edge) || !childGoesPast(el, edge));
      if (!boxRoot && !spillRoot) continue;
      // An image past the edge excuses no paragraph past it in the same
      // root, and its own words past the edge are lost whatever passes with
      // them.
      const excepted = el.closest(EXCEPTED) !== null || onlyExceptedPast(el, edge);
      roots.push({ target: selector(el), excepted });
    }
    const root = document.documentElement;
    // Overflow on body moves to the viewport when html leaves its own
    // visible. Hidden or clip there means the page cannot scroll sideways.
    const own = getComputedStyle(root).overflowX;
    const viewport = own !== "visible" ? own : getComputedStyle(document.body).overflowX;
    const scrolls = viewport !== "hidden" && viewport !== "clip";
    return { roots, pageScroll: scrolls && root.scrollWidth > root.clientWidth + 1 };
  }

  // A serial number for each element a read meets, kept as long as the
  // document. selector() can name two elements the same over time: in a
  // virtualized list the row that takes focus moves into the place of a row
  // that was removed and gets its nth-of-type path (probed 14.12.2026). 0 is
  // the page itself.
  const serials = new WeakMap<Element, number>();
  const elements = new Map<number, WeakRef<Element>>();
  let lastSerial = 0;
  function idOf(el: Element): number {
    let id = serials.get(el);
    if (id === undefined) {
      lastSerial++;
      id = lastSerial;
      serials.set(el, id);
      elements.set(id, new WeakRef(el));
    }
    return id;
  }
  // The element with this serial number, while it is still in the document.
  function byId(id: number): Element | null {
    const el = elements.get(id)?.deref();
    return el?.isConnected ? el : null;
  }

  // The element that holds focus, followed down through every open shadow
  // root. A component without delegatesFocus shows its host as
  // document.activeElement while a button inside it has focus, and
  // host.blur() then host.focus() leaves <body> focused (probed 14.12.2026,
  // stress test B1). A closed root stops at its host.
  function deepFocus(): Element | null {
    let el = document.activeElement;
    while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
    return el;
  }

  // Collapses the focused field's selection and the document's, so no
  // highlight is in a capture. A filled email or number field keeps its own.
  function collapseSelection(): void {
    const el = deepFocus();
    // Some input types have no selection, and reading it throws there.
    try {
      if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
        if (el.selectionEnd !== null) el.setSelectionRange(el.selectionEnd, el.selectionEnd);
      }
    } catch {
      // Nothing to collapse.
    }
    const selection = getSelection();
    if (selection && !selection.isCollapsed) selection.collapseToEnd();
  }

  // The last element a focus event reached, kept by a listener on window in
  // the capture phase and named when it arrives: an element that blurs,
  // removes or hides itself as focus reaches it leaves <body> focused, and
  // this names it. focus, not focusin: probed, a capture focusin listener
  // misses an element that blurs or removes itself in its own focus handler.
  // The read clears it, so it only ever names what the last key reached.
  let lastFocused: Focused | null = null;
  addEventListener(
    "focus",
    (event) => {
      const el = event.target;
      if (el instanceof Element)
        lastFocused = { id: idOf(el), target: selector(el), role: roleOf(el) };
    },
    true,
  );
  function lastFocus(): Focused | null {
    const seen = lastFocused;
    lastFocused = null;
    return seen;
  }

  // The last keydown the page saw, kept by a listener on window in the
  // capture phase, which runs before any handler on an element. Whether a
  // handler canceled the key is read off the event after dispatch, so a
  // handler that also stops propagation is still seen. A page listener on
  // window that was added first and stops the event leaves nothing here,
  // and the key counts as not canceled.
  let lastKey: KeyboardEvent | null = null;
  addEventListener(
    "keydown",
    (event) => {
      lastKey = event;
    },
    true,
  );
  function keyPrevented(): boolean {
    const prevented = lastKey?.defaultPrevented ?? false;
    lastKey = null;
    return prevented;
  }

  // The words a message uses for a stop: its ARIA role when it has one I
  // know, or what its tag is.
  const ROLE_WORDS: Record<string, string> = {
    button: "button",
    checkbox: "checkbox",
    combobox: "combo box",
    gridcell: "grid cell",
    link: "link",
    menuitem: "menu item",
    menuitemcheckbox: "menu item",
    menuitemradio: "menu item",
    option: "option",
    radio: "radio button",
    searchbox: "search field",
    slider: "slider",
    spinbutton: "number field",
    switch: "switch",
    tab: "tab",
    textbox: "text field",
    treeitem: "tree item",
  };
  const INPUT_WORDS: Record<string, string> = {
    button: "button",
    checkbox: "checkbox",
    color: "color picker",
    date: "date field",
    "datetime-local": "date field",
    file: "file picker",
    image: "button",
    month: "date field",
    radio: "radio button",
    range: "slider",
    reset: "button",
    submit: "button",
    time: "time field",
    week: "date field",
  };
  const TAG_WORDS: Record<string, string> = {
    a: "link",
    area: "link",
    audio: "audio player",
    button: "button",
    frame: "frame",
    iframe: "frame",
    select: "select menu",
    summary: "summary",
    textarea: "text field",
    video: "video",
  };
  function roleOf(el: Element): string {
    const role = (el.getAttribute("role") ?? "").trim().split(/\s+/)[0] ?? "";
    const word = ROLE_WORDS[role];
    if (word) return word;
    if (el instanceof HTMLInputElement) return INPUT_WORDS[el.type] ?? "text field";
    const tag = TAG_WORDS[el.localName];
    if (tag) return tag;
    return el instanceof HTMLElement && el.isContentEditable ? "text field" : "element";
  }

  // The input types that take typed text and show a caret.
  const TEXT_TYPES = ["text", "search", "email", "tel", "url", "password", "number"];
  const takesText = (el: Element): boolean =>
    (el instanceof HTMLInputElement && TEXT_TYPES.includes(el.type)) ||
    el instanceof HTMLTextAreaElement ||
    (el instanceof HTMLElement && el.isContentEditable);

  // The image that uses an area's map. An area has no box of its own: its
  // computed display is none and it has no client rects.
  function imageOf(area: HTMLAreaElement): Element | null {
    const name = area.closest("map")?.name ?? "";
    if (name === "") return null;
    return document.querySelector(`img[usemap="#${CSS.escape(name)}" i]`);
  }

  // An area's shape on its image, from its coords in CSS pixels from the
  // image's top left corner, cut to the image. The default shape is the
  // whole image.
  function areaRect(area: HTMLAreaElement): DOMRect | null {
    const image = imageOf(area);
    if (!image) return null;
    const box = image.getBoundingClientRect();
    const n = area.coords
      .split(/[\s,]+/)
      .filter((part) => part !== "")
      .map(Number);
    const shape = area.shape.toLowerCase();
    let edges = [0, 0, box.width, box.height];
    if (shape.startsWith("circ") && n.length >= 3) {
      const [x = 0, y = 0, r = 0] = n;
      edges = [x - r, y - r, x + r, y + r];
    } else if (shape.startsWith("poly") && n.length >= 6) {
      const xs = n.filter((_, index) => index % 2 === 0);
      const ys = n.filter((_, index) => index % 2 === 1);
      edges = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    } else if (shape !== "default" && n.length >= 4) {
      const [a = 0, b = 0, c = 0, d = 0] = n;
      edges = [Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d)];
    }
    const [left = 0, top = 0, right = 0, bottom = 0] = edges;
    const x = Math.max(left, 0);
    const y = Math.max(top, 0);
    const width = Math.min(right, box.width) - x;
    const height = Math.min(bottom, box.height) - y;
    if (width <= 0 || height <= 0) return null;
    return new DOMRect(box.left + x, box.top + y, width, height);
  }

  // The box a stop shows, or null when it renders none. An area shows its
  // shape on the image. An element with no size whose overflow shows (a
  // link around a floated image, or display: contents, which has no box of
  // its own) shows what it holds. An element with no size that clips its
  // overflow shows nothing.
  function boxOf(el: Element): Box | null {
    let rect = el instanceof HTMLAreaElement ? areaRect(el) : el.getBoundingClientRect();
    if (rect === null) return null;
    const style = getComputedStyle(el);
    const shows = style.overflowX === "visible" && style.overflowY === "visible";
    if (rect.width * rect.height === 0 && shows && !(el instanceof HTMLAreaElement)) {
      const range = document.createRange();
      range.selectNodeContents(el);
      rect = range.getBoundingClientRect();
    }
    if (rect.width <= 0 || rect.height <= 0) return null;
    return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
  }

  // The element whose ancestors place it: an area is placed by its image.
  const placed = (el: Element): Element =>
    el instanceof HTMLAreaElement ? (imageOf(el) ?? el) : el;

  // Fixed or sticky, on the element or an ancestor.
  function pinned(el: Element): boolean {
    for (let up: Element | null = placed(el); up; up = up.parentElement) {
      const { position } = getComputedStyle(up);
      if (position === "fixed" || position === "sticky") return true;
    }
    return false;
  }

  // A focused element renders, so the hidden attribute on it or an ancestor
  // means an author display rule overrides it. hidden="until-found" renders
  // its box on purpose and is left out.
  const underHidden = (el: Element): boolean =>
    el.closest('[hidden]:not([hidden="until-found" i])') !== null;

  // The tabindex attribute as the browser parses it: leading spaces, a sign
  // and digits, anything after them ignored. Null when it is absent or does
  // not start with a number.
  function tabindexOf(el: Element): number | null {
    const raw = el.getAttribute("tabindex");
    if (raw === null || !/^\s*[-+]?\d/.test(raw)) return null;
    return el instanceof HTMLElement || el instanceof SVGElement ? el.tabIndex : null;
  }

  // Whether an element that can take focus is one Tab passes by: it has a
  // negative tabindex, or it is a <dialog>, which showModal() focuses when
  // nothing in it can take focus. tabIndex alone is no answer: Chromium says
  // -1 for a contenteditable and for the host of a shadow root, and Tab
  // reaches both.
  function passedBy(el: Element): boolean {
    const index = tabindexOf(el);
    return index === null ? el.localName === "dialog" : index < 0;
  }

  // Whether Tab can reach what has focus. Inside open shadow roots every host
  // counts too, since a negative tabindex on one takes out all it holds.
  function tabReachesFocus(): boolean {
    let el = deepFocus();
    while (el) {
      if (passedBy(el)) return false;
      const root = el.getRootNode();
      el = root instanceof ShadowRoot ? root.host : null;
    }
    return true;
  }

  // Ends the running transitions and animations of the focused element and of
  // all it sits in, so its box is read where it ends up: a skip link that
  // slides in is still off screen when the key's read runs. A capture ends
  // them too, and would show the link outside the clip around the old box.
  // One that never ends, is paused or follows the scroll is left alone. A
  // transition that shows or hides a box ends anywhere on the page, shadow
  // roots included, and so does a CSS animation whose box is hidden now and
  // shows at its end: a submenu that fades in beside the focused link is not
  // there for the next Tab before. Any other animation is left alone, since it
  // may be a notice that goes away by itself or a toast that shows later.
  const SHOWS = ["visibility", "display", "content-visibility"];
  function showsBox(motion: Animation): boolean {
    if (motion instanceof CSSTransition) return SHOWS.includes(motion.transitionProperty);
    if (!(motion instanceof CSSAnimation && motion.effect instanceof KeyframeEffect)) return false;
    const { target } = motion.effect;
    return target !== null && !rendered(target) && endsShown(motion.effect);
  }
  // Read off the keyframes, since ending it to see would fire animationend. One
  // that has not started and does not fill has its box hidden by its own style,
  // which is back at the end. One that runs backwards is not judged.
  function endsShown(effect: KeyframeEffect): boolean {
    const { direction, fill, progress } = effect.getComputedTiming();
    if (direction !== "normal") return false;
    if (progress === null && fill !== "forwards") return false;
    const last = effect.getKeyframes().filter((frame) => frame.computedOffset === 1);
    return !last.some(
      (frame) =>
        frame.visibility === "hidden" ||
        frame.visibility === "collapse" ||
        frame.display === "none",
    );
  }
  function endsByItself(motion: Animation): boolean {
    const end = Number(motion.effect?.getComputedTiming().endTime);
    if (motion.playState !== "running" || motion.playbackRate === 0) return false;
    return motion.timeline === document.timeline && Number.isFinite(end);
  }
  function finishMotion(): void {
    const roots = rootsIn();
    // A menu that has faded in starts the transitions its links inherit, so
    // it goes on until nothing runs. The cap is for motion that starts itself.
    for (let round = 0; round < 10; round++) {
      const motions = roots.flatMap((root) => root.getAnimations()).filter(showsBox);
      for (let up = deepFocus(); up; up = flatParent(up)) motions.push(...up.getAnimations());
      const running = motions.filter(endsByItself);
      if (running.length === 0) return;
      for (const motion of running) motion.finish();
    }
  }

  // Where focus is now. Focus inside a shadow root, open or closed, shows as
  // its host, which the walk counts as one stop, as it does a frame.
  // previous is the serial id of the stop before; a stop that is gone has no
  // box.
  function readStop(previous?: number): StopRead {
    finishMotion();
    const el = document.activeElement;
    const hasFocus = document.hasFocus();
    const before = previous ? byId(previous) : null;
    const previousBox = before ? boxOf(before) : null;
    if (!el || el === document.body || el === document.documentElement) {
      return {
        kind: "body",
        hasFocus,
        id: 0,
        target: "body",
        role: "page",
        box: null,
        previousBox,
        tabindex: null,
        tabbable: false,
        textField: false,
        hiddenAttribute: false,
        fixed: false,
        inDialog: false,
      };
    }
    return {
      kind: el.localName === "iframe" || el.localName === "frame" ? "frame" : "element",
      hasFocus,
      id: idOf(el),
      target: selector(el),
      role: roleOf(el),
      box: boxOf(el),
      previousBox,
      tabindex: tabindexOf(el),
      tabbable: tabReachesFocus(),
      textField: takesText(el),
      hiddenAttribute: underHidden(el),
      fixed: pinned(el),
      inDialog: el.closest('dialog:modal, [aria-modal="true"]') !== null,
    };
  }

  // The elements Tab can reach, by tag and attribute. The walk's own reads
  // decide what really takes focus; this list is only for the jump past a
  // component that Shift+Tab alone leaves.
  const FOCUSABLE =
    'a[href], button, input, select, textarea, summary, iframe, [tabindex], [contenteditable=""], [contenteditable="true"]';

  // The serial ids of the elements after the element with the serial id
  // `after`, in document order and not inside it, that Tab could reach:
  // rendered, enabled, not inert and not taken out of the order. The jump
  // finds out which one takes focus. Null when that element is gone.
  function followingInDom(after: number): number[] | null {
    const from = byId(after);
    if (!from) return null;
    return [...document.querySelectorAll<HTMLElement>(FOCUSABLE)]
      .filter(
        (el) =>
          !from.contains(el) &&
          (from.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0 &&
          !passedBy(el) &&
          !el.matches(":disabled") &&
          rendered(el) &&
          !el.closest("[inert]"),
      )
      .map(idOf);
  }

  // How much a computed color lets through: the alpha after a slash, the
  // fourth part of rgba(), 0 for transparent, and 1 for anything else.
  function alphaOf(color: string): number {
    if (color === "transparent") return 0;
    const slash = color.match(/\/\s*([\d.]+)(%?)\s*\)$/);
    if (slash) return Number(slash[1]) / (slash[2] ? 100 : 1);
    const parts = color.match(/^rgba\(([^)]*)\)$/)?.[1]?.split(",") ?? [];
    return parts.length === 4 ? Number(parts[3]) : 1;
  }

  // The element above this one in the flat tree, the one the page draws: the
  // slot it shows in, its parent, or the host of its shadow root.
  function flatParent(el: Element): Element | null {
    const up = el.assignedSlot ?? el.parentElement;
    if (up) return up;
    const root = el.getRootNode();
    return root instanceof ShadowRoot ? root.host : null;
  }

  // Whether inner is outer or lies inside it in the flat tree.
  function holds(outer: Element, inner: Element): boolean {
    for (let up: Element | null = inner; up; up = flatParent(up)) if (up === outer) return true;
    return false;
  }

  // What is on top at a point, followed down through open shadow roots:
  // document.elementFromPoint stops at the host. A closed root stays there.
  function hitAt(x: number, y: number): Element | null {
    let hit = document.elementFromPoint(x, y);
    while (hit?.shadowRoot) {
      const inner: Element | null = hit.shadowRoot.elementFromPoint(x, y);
      if (!inner || inner.getRootNode() !== hit.shadowRoot) break;
      hit = inner;
    }
    return hit;
  }

  // The fixed or sticky box an element sits in: itself or its nearest
  // ancestor with that position. Null when there is none.
  function pinnedBox(el: Element): Element | null {
    for (let up: Element | null = el; up; up = flatParent(up)) {
      const { position } = getComputedStyle(up);
      if (position === "fixed" || position === "sticky") return up;
    }
    return null;
  }

  // Whether the content from a covering element up to its fixed or sticky
  // box hides the point: a background color with alpha 1 on an element whose
  // own box holds the point, and an opacity of 1 all along. A pseudo-element
  // hit-tests as its owner, so a fade drawn below a header counts for nothing
  // there. A see-through color, a backdrop blur and a faded layer let the
  // element show through (spike M4: 14 of 14 predicted on ubuntu-latest). A
  // background image alone does not count: a fade such as
  // linear-gradient(transparent, #fff) lets most of the element show, so the
  // WCAG label would be a guess (stress test B5). Separate solid boxes with a
  // gap that falls between the nine points read as one solid cover: a known
  // limit.
  function hides(hit: Element, box: Element, x: number, y: number): boolean {
    let solid = false;
    for (let up: Element | null = hit; up; up = flatParent(up)) {
      const style = getComputedStyle(up);
      if (Number(style.opacity) < 1) return false;
      if (alphaOf(style.backgroundColor) === 1) {
        const rect = up.getBoundingClientRect();
        if (x >= rect.left && x < rect.right && y >= rect.top && y < rect.bottom) solid = true;
      }
      if (up === box) break;
    }
    return solid;
  }

  // How a cover is named in a message. selector() reads the document, so a
  // cover inside a shadow root is named by the host it sits in.
  const coverName = (el: Element): string =>
    el.getRootNode() instanceof ShadowRoot
      ? `an element inside ${selector(hostOf(el))}`
      : selector(el);

  // The nine sample points of the focused element (its corners 1 px in, the
  // midpoints of its edges, its center). A point is covered when what is on
  // top there is fixed or sticky content: a header, a banner, a chat button.
  // What is on top is no cover when it is the focused element or lies inside
  // it, when it is the element's stand-in (the image of an area), or when its
  // fixed or sticky box holds the element. The element is the one deepFocus()
  // finds (stress test B1). Content that ignores the pointer (pointer-events:
  // none) and content inside a closed shadow root are not seen: known limits.
  function coverOf(): Cover {
    // A hook before this one may have taken focus and given it back, and then a
    // slide starts again.
    finishMotion();
    const none: Cover = { covered: 0, opaque: false, by: "", areas: [] };
    const el = deepFocus();
    if (!el || el === document.body) return none;
    const box = boxOf(el);
    if (!box) return none;
    const xs = [box.x + 1, box.x + box.width / 2, box.x + box.width - 1];
    const ys = [box.y + 1, box.y + box.height / 2, box.y + box.height - 1];
    let covered = 0;
    let opaque = true;
    const pins: Element[] = [];
    for (const y of ys) {
      for (const x of xs) {
        const hit = hitAt(x, y);
        if (!hit || holds(el, hit) || hit === placed(el)) continue;
        const pin = pinnedBox(hit);
        if (!pin || holds(pin, el)) continue;
        covered++;
        if (!pins.includes(pin)) pins.push(pin);
        if (!hides(hit, pin, x, y)) opaque = false;
      }
    }
    const first = pins[0];
    if (covered === 0 || first === undefined) return none;
    const areas = pins.map((pin) => {
      const rect = pin.getBoundingClientRect();
      const x = Math.floor(rect.left);
      const y = Math.floor(rect.top);
      return { x, y, width: Math.ceil(rect.right) - x, height: Math.ceil(rect.bottom) - y };
    });
    return { covered, opaque, by: coverName(first), areas };
  }

  return {
    readStop,
    keyPrevented,
    followingInDom,
    coverOf,
    lastFocus,
    idOf,
    byId,
    deepFocus,
    finishMotion,
    flatParent,
    collapseSelection,
    takesText,
    selector,
    rendered,
    shown,
    rootsIn,
    holdScroll,
    putScroll,
    visuallyHidden,
    hostOf,
    outOfSight,
    offScreen,
    clippers,
    clipTo,
    clippedNow,
    overflowRoots,
  };
}

// Installs the helpers in the document it runs in, once. The recorder's init
// script starts with it too.
export const helpersSource = `globalThis.__wardA11y ??= (${pageHelpers.toString()})()`;

// Evaluating a string goes through the debugger, not a script element, so a
// strict Content-Security-Policy on the page does not block it. Through
// readPage, so a client redirect that lands meanwhile installs them on the
// page it landed on.
export async function installPageHelpers(page: Page): Promise<void> {
  await readPage(page, `${helpersSource}, undefined`);
}

// Whether the page rendered a main with content, and how many elements could
// take focus by Tab right now. The count is a signal that the page has stopped
// changing, not the keyboard walk.
export function pageState(): { hasMain: boolean; stops: number } {
  // The first main landmark that is rendered, as <main> or role="main": a
  // hidden one is not a landmark.
  const main =
    [...document.querySelectorAll<HTMLElement>('main, [role="main"]')].find((el) =>
      el.checkVisibility({ visibilityProperty: true }),
    ) ?? null;
  const hasMain =
    main !== null &&
    // biome-ignore lint/performance/useDomNodeTextContent: innerText is the text as rendered, and this main is known to be rendered
    (main.innerText.trim() !== "" ||
      main.querySelector("img, svg, video, canvas, input, button, select, textarea") !== null);
  let stops = 0;
  const candidates = document.querySelectorAll<HTMLElement>(
    'a[href], button, input, select, textarea, summary, iframe, [tabindex], [contenteditable=""], [contenteditable="true"]',
  );
  for (const el of candidates) {
    // tabIndex counts only where the attribute holds a number, as in
    // passedBy() in the page helpers: Chromium gives an editor with no
    // tabindex a -1.
    const given = /^\s*[-+]?\d/.test(el.getAttribute("tabindex") ?? "");
    if ((given && el.tabIndex < 0) || el.matches(":disabled")) continue;
    if (el.checkVisibility({ visibilityProperty: true })) stops++;
  }
  return { hasMain, stops };
}

export const contextDestroyed = (error: unknown): boolean =>
  error instanceof Error && error.message.includes("Execution context was destroyed");

// Runs fn in the page. A client redirect that lands while fn runs destroys
// the page's context mid-call; then the read waits for the new page and runs
// again there, so the route fails on the URL check with the package's own
// words and never with Playwright's context error. The route test's own
// reads after the wait (the theme, main, the tab stops, the title, settle's
// shape, and installing the page helpers) go through here. A string is
// evaluated as an expression.
export async function readPage<T>(page: Page, fn: string | (() => T | Promise<T>)): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return (await page.evaluate(fn)) as T;
    } catch (error) {
      if (!contextDestroyed(error) || attempt >= 3) throw error;
      await page.waitForLoadState("load");
    }
  }
}

// The tab stops of the page now.
export async function stopsNow(page: Page): Promise<number> {
  return (await readPage(page, pageState)).stops;
}

// Runs run, then restore, whether run threw or not. When run threw, an error
// from restore is dropped and run's error is the one thrown: a page that
// closed during a read fails both, and the read's error says what went wrong
// first. With no error in flight, an error from restore is thrown.
export async function restoreAfter<T>(
  run: () => Promise<T>,
  restore: () => Promise<void>,
): Promise<T> {
  let result: T;
  try {
    result = await run();
  } catch (error) {
    await restore().catch(() => undefined);
    throw error;
  }
  await restore();
  return result;
}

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
