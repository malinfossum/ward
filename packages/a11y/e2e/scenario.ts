import type { Page } from "@playwright/test";
import type { AnnouncementOptions } from "../src/checks/announce.ts";
import type { CheckContext } from "../src/checks/types.ts";
import { installRecorder } from "../src/recorder.ts";

export const ctx: CheckContext = { where: "scenario", lang: "nb", theme: "dark", primary: true };

// How long a helper waits in these tests, where the page answers at once.
export const soon: AnnouncementOptions = { timeout: 600 };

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

// Opens a page written in the test itself, for a case too small for a file.
// `more` holds other pages by path.
export async function show(
  page: Page,
  body: string,
  more: Record<string, string> = {},
): Promise<void> {
  const html = (inner: string): string =>
    `<!doctype html><html lang="nb"><meta charset="utf-8"><title>Side</title><body>${inner}</body></html>`;
  for (const [path, inner] of Object.entries({ "/side": body, ...more })) {
    await page.route(`**${path}`, (route) =>
      route.fulfill({ contentType: "text/html; charset=utf-8", body: html(inner) }),
    );
  }
  await open(page, "/side");
}
