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
  // A selector that matches exactly this element: the nearest unique id, or a
  // path of tag names from body. One baseline entry covers one element.
  function selector(el: Element): string {
    const parts: string[] = [];
    let node: Element | null = el;
    while (node && node !== document.documentElement && node !== document.body) {
      const id = node.id === "" ? "" : `#${CSS.escape(node.id)}`;
      if (id !== "" && document.querySelectorAll(id).length === 1) {
        parts.unshift(id);
        return parts.join(" > ");
      }
      const tag = node.localName;
      const twins = [...(node.parentElement?.children ?? [])].filter(
        (child) => child.localName === tag,
      );
      parts.unshift(twins.length > 1 ? `${tag}:nth-of-type(${twins.indexOf(node) + 1})` : tag);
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
  // The first main that is rendered: a hidden one is not a landmark.
  const main =
    [...document.querySelectorAll("main")].find((el) =>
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
