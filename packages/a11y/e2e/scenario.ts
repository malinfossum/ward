import type { Page } from "@playwright/test";
import type { CheckContext } from "../src/checks/types.ts";
import { installRecorder } from "../src/recorder.ts";

export const ctx: CheckContext = { where: "scenario", lang: "nb", theme: "dark", primary: true };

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
