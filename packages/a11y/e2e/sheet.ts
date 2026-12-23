import type { Page } from "@playwright/test";

// Adds a modal sheet at the end of main that cycles Tab between its two
// buttons and hides itself on Escape. aria-modal makes it a modal: Escape to
// <body> starts the walk over only from a set inside one, and is
// keyboard/focus-dropped from any other (stress test A6).
export async function addCyclingSheet(page: Page): Promise<void> {
  await page.evaluate(() => {
    document
      .querySelector("main")
      ?.insertAdjacentHTML(
        "beforeend",
        '<div id="sheet" role="dialog" aria-modal="true" aria-label="Valg"><button id="one" type="button">En</button> <button id="two" type="button">To</button></div>',
      );
    const sheet = document.querySelector<HTMLElement>("#sheet");
    const buttons = [...document.querySelectorAll<HTMLElement>("#sheet button")];
    sheet?.addEventListener("keydown", (event) => {
      if (!(event instanceof KeyboardEvent) || !sheet) return;
      if (event.key === "Escape") sheet.hidden = true;
      if (event.key !== "Tab") return;
      event.preventDefault();
      buttons.find((button) => button !== document.activeElement)?.focus();
    });
  });
}
