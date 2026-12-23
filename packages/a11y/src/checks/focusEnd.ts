import type { Page } from "@playwright/test";
import { focusNow, type Mark } from "../recorder.ts";
import { type Finding, finding } from "../rules.ts";

export const onBody = (where: string, when: string): Finding =>
  finding(
    "focus/on-body",
    where,
    "body",
    `Focus was on <body> ${when}, so a keyboard user starts again from the top of the page.`,
  );

// The finding every helper ends with when an element had focus and the page
// lost it: a button that removes itself, a menu that closes under it. Focus
// that was on <body> all along is not lost, as on a page that just loaded.
export async function focusLost(page: Page, where: string, mark: Mark): Promise<Finding[]> {
  const focus = await focusNow(page, mark);
  return focus.lost ? [onBody(where, "when the step ended")] : [];
}
