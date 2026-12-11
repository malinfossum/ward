import type { Page } from "@playwright/test";

export interface PageHelpers {
  selector(el: Element): string;
  rendered(el: Element): boolean;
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
  // UI and React Aria put their name in front of theirs. The useId forms must
  // not follow a letter or digit, so a hand-written id like "nav:rail:" is
  // not read as generated.
  const GENERATED_ID =
    /^(?:radix-|headlessui-|react-aria)|(?<![A-Za-z0-9]):[rR][0-9a-vH]*:|(?<![A-Za-z0-9])«[rR][0-9a-vH]*»|(?<![A-Za-z0-9])_[rR]_[0-9a-vH]+_/;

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

  return { selector, rendered };
}

// Evaluating a string goes through the debugger, not a script element, so a
// strict Content-Security-Policy on the page does not block it.
export async function installPageHelpers(page: Page): Promise<void> {
  await page.evaluate(`globalThis.__wardA11y ??= (${pageHelpers.toString()})()`);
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
    if (el.tabIndex < 0 || el.matches(":disabled")) continue;
    if (el.checkVisibility({ visibilityProperty: true })) stops++;
  }
  return { hasMain, stops };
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
