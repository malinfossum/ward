import type { Page } from "@playwright/test";
import { focusNow, lasts, PATIENCE_MS, poll, reloadedSince, setMark } from "../recorder.ts";
import { type Finding, finding, oneLine } from "../rules.ts";
import { onBody } from "./focusEnd.ts";
import type { CheckContext } from "./types.ts";

export interface WaitOptions {
  // How long to wait for the result after the action, in ms.
  timeout?: number;
}

// A client router changes the URL and the page without a load, so nothing
// tells a screen reader unless focus moves. The heading names the new page; a
// container would be read from its first word to its last.
export async function expectRouteChange(
  page: Page,
  ctx: CheckContext,
  action: () => unknown,
  { timeout = PATIENCE_MS }: WaitOptions = {},
): Promise<Finding[]> {
  const mark = await setMark(page);
  const before = page.url();
  await action();
  const moved = await poll(timeout, async () => (page.url() === before ? null : true));
  if (moved === null) {
    throw new Error(
      `ward-a11y: a11y.expectRouteChange() waited ${timeout / 1000} s and the URL is still ${oneLine(before)}.`,
    );
  }
  // A full page load is announced by the browser, and focus starts at the top.
  if (await reloadedSince(page, mark)) {
    console.log(
      `ward-a11y: the route change in "${oneLine(ctx.where)}" loaded a new page, so its focus was not judged.`,
    );
    return [];
  }
  // An h1 that had focus all along says nothing new: a router may keep the
  // node and change only its text.
  const onNewHeading = async (): Promise<true | null> => {
    const { onHeading, moved: came } = await focusNow(page, mark);
    return onHeading && came ? true : null;
  };
  if ((await poll(timeout, onNewHeading)) && (await lasts(page, onNewHeading))) return [];
  const focus = await focusNow(page, mark);
  if (focus.onBody) return [onBody(ctx.where, "after the route change")];
  const why = focus.onHeading
    ? "The h1 had focus before the route change and kept it, so nothing reads the new page's heading. Render a new h1 for each route and focus it."
    : 'After the route change, focus is here and not on the new page\'s h1. Give the h1 tabindex="-1" and focus it when the route changes.';
  return [finding("route/focus", ctx.where, focus.target, why)];
}
