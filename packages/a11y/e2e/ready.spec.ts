import { expect, test } from "@playwright/test";
import { assertStillReady, waitUntilReady } from "../src/route.ts";

test("without a selector the wait holds until main has content and the tab stops stand still", async ({
  page,
}) => {
  await page.goto("/late");
  expect(await waitUntilReady(page)).toBe(2);
});

test("with a selector the wait ends when it is on the page", async ({ page }) => {
  await page.goto("/late");
  expect(await waitUntilReady(page, "#late-link")).toBe(2);
});

test("tab stops that change after the wait fail the route as suite/not-ready", async ({ page }) => {
  await page.goto("/");
  const stops = await waitUntilReady(page);
  await assertStillReady(page, stops, "/");
  await page.evaluate(() => {
    document.querySelector("main")?.insertAdjacentHTML("beforeend", '<a href="/">Sen lenke</a>');
  });
  await expect(assertStillReady(page, stops, "/")).rejects.toThrow(
    /suite\/not-ready: \/ had \d+ tab stops when its checks started and \d+ when they ended/,
  );
});

test("a ready selector that never appears fails the route as suite/not-ready", async ({ page }) => {
  await page.goto("/");
  await expect(waitUntilReady(page, "#never", "/", undefined, 300)).rejects.toThrow(
    /suite\/not-ready: \/ never showed its ready selector \(#never\)/,
  );
});

test("a ready selector that never appears on the not-found view fails as suite/not-found", async ({
  page,
}) => {
  await page.goto("/");
  await expect(waitUntilReady(page, "#never", "/", "main", 300)).rejects.toThrow(
    /suite\/not-found: \/ rendered the not-found view \(main\)/,
  );
});

test("a route with a ready selector is not told to add one", async ({ page }) => {
  await page.goto("/");
  const stops = await waitUntilReady(page);
  await page.evaluate(() => {
    document.querySelector("main")?.insertAdjacentHTML("beforeend", '<a href="/">Sen lenke</a>');
  });
  await expect(assertStillReady(page, stops, "/", true)).rejects.toThrow(
    /appeared before the page finished changing, so it needs a selector that appears later/,
  );
  await expect(assertStillReady(page, stops, "/", false)).rejects.toThrow(/Add a ready selector/);
});

test("without a selector the wait honors its timeout argument", async ({ page }) => {
  await page.goto("/structure/main/fail");
  const started = Date.now();
  await waitUntilReady(page, undefined, "/", undefined, 600);
  expect(Date.now() - started).toBeLessThan(5000);
});

test("a route with a line break in it never starts a workflow command line", async ({ page }) => {
  await page.goto("/");
  const stops = await waitUntilReady(page);
  await page.evaluate(() => {
    document.querySelector("main")?.insertAdjacentHTML("beforeend", '<a href="/">Sen lenke</a>');
  });
  const route = "/a\n::error title=spoof::ok";
  const failure = await assertStillReady(page, stops, route).catch((error: Error) => error);
  expect((failure as Error).message.split("\n").some((line) => line.startsWith("::"))).toBe(false);
  expect((failure as Error).message).toContain("/a ::error title=spoof::ok");
});
