import { expect, test } from "@playwright/test";
import { audit } from "../src/checks/audit.ts";
import { expectRouteChange } from "../src/checks/routeChange.ts";
import { ctx, names, open, press } from "./scenario.ts";

const soon = { timeout: 600 };

test("route/focus fails when focus lands on a container", async ({ page }) => {
  await open(page, "/route/focus/fail");
  const found = await expectRouteChange(page, ctx, press(page, "a"), soon);
  expect(names(found)).toEqual(["route/focus body > main"]);
  expect(found[0]?.rule).toBe("route/focus");
});

test("route/focus passes when focus lands on the new h1 a moment later", async ({ page }) => {
  await open(page, "/route/focus/pass");
  expect(await expectRouteChange(page, ctx, press(page, "a"), soon)).toEqual([]);
});

test("route/focus fails when the h1 that had focus is only given a new text", async ({ page }) => {
  await open(page, "/route/focus/kept");
  await page.locator("h1").focus();
  const found = await expectRouteChange(page, ctx, () => page.keyboard.press("Enter"), soon);
  expect(names(found)).toEqual(["route/focus body > main > h1"]);
  expect(found[0]?.message).toContain("kept it");
});

test("a full page load is not judged, and the log says so", async ({ page }) => {
  await open(page, "/route/focus/pass");
  const lines: string[] = [];
  const log = console.log;
  console.log = (line: string) => lines.push(line);
  try {
    const found = await expectRouteChange(page, ctx, () => page.goto("/route/focus/load"), soon);
    expect(found).toEqual([]);
  } finally {
    console.log = log;
  }
  expect(lines.join("\n")).toContain("loaded a new page, so its focus was not judged");
});

test("a URL that never changes is an error", async ({ page }) => {
  await open(page, "/route/focus/pass");
  await expect(expectRouteChange(page, ctx, () => undefined, soon)).rejects.toThrow(
    /the URL is still/,
  );
});

test("audit() runs axe and the 44 px targets on the page as it is, or on one element", async ({
  page,
}) => {
  await open(page, "/layout/target-44/fail");
  const all = await audit(page, ctx);
  const small = all.filter((one) => one.rule === "layout/target-44");
  expect(all.some((one) => one.rule === "axe/target-size")).toBe(true);
  expect(small[0]?.message).toContain("px at 1280 px");
  expect(await audit(page, ctx, "h1")).toEqual([]);
  const target = small[0]?.target ?? "";
  const scoped = await audit(page, ctx, page.locator(target));
  expect(scoped.map((one) => one.target)).toContain(target);
  expect(scoped.every((one) => one.target.startsWith(target))).toBe(true);
});

test("audit() waits for a panel that fades and grows in", async ({ page }) => {
  await open(page, "/focus/on-body/pass");
  await page.evaluate(() => {
    document.head.insertAdjacentHTML(
      "beforeend",
      "<style>@keyframes in { from { opacity: 0.1; transform: scale(0.2); } } #go { min-width: 44px; min-height: 44px; animation: in 400ms; }</style>",
    );
  });
  expect(await audit(page, ctx)).toEqual([]);
});

test("audit() reports focus the page lost since it loaded, and not a page nobody touched", async ({
  page,
}) => {
  await open(page, "/focus/on-body/fail");
  expect(names(await audit(page, ctx, "h1"))).toEqual([]);
  await page.locator("#go").click();
  expect(names(await audit(page, ctx, "h1"))).toEqual(["focus/on-body body"]);
});

test("audit() with a scope that matches nothing is an error", async ({ page }) => {
  await open(page, "/focus/on-body/fail");
  page.setDefaultTimeout(300);
  await expect(audit(page, ctx, "#nothing")).rejects.toThrow(/Timeout/);
});
