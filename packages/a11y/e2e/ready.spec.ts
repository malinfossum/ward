import { expect, type Page, type TestInfo, test } from "@playwright/test";
import type { CheckContext } from "../src/checks/types.ts";
import { stopsNow } from "../src/inpage.ts";
import { setRunOptions } from "../src/options.ts";
import {
  assertOnRoute,
  assertStillReady,
  runCheck,
  runRoute,
  waitUntilReady,
} from "../src/route.ts";
import { type Finding, oneLine, RunError } from "../src/rules.ts";

const ctx: CheckContext = { where: "/fixture", lang: "nb", theme: "dark", primary: true };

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

test("tab stops that change only across a resize name that group and its widths, and late content as the other cause", async ({
  page,
}) => {
  await page.goto("/");
  const stops = await waitUntilReady(page);
  await page.evaluate(() => {
    document.querySelector("main")?.insertAdjacentHTML("beforeend", '<a href="/">Sen lenke</a>');
  });
  const layout = { group: "layout", widths: [320, 640], before: stops, after: stops + 1 };
  const failure = await assertStillReady(page, stops, "/", false, [layout]).catch(
    (error: Error) => error,
  );
  expect((failure as Error).message).toMatch(
    /^suite\/not-ready: \/ had \d+ tab stops before the layout check resized it to 320 and 640 px and \d+ after it put the size back, so the page did not return to its tab stops\./,
  );
  expect((failure as Error).message).toMatch(
    /If content that was still loading landed meanwhile instead: Add a ready selector for this route/,
  );
  // A count that had already moved before the resize keeps the ready advice alone.
  await expect(
    assertStillReady(page, stops, "/", false, [{ ...layout, before: stops + 1, after: stops + 1 }]),
  ).rejects.toThrow(/when its checks started and \d+ when they ended/);
});

test("the first group whose count moved across its resize is the one named", async ({ page }) => {
  await page.goto("/");
  const stops = await waitUntilReady(page);
  await page.evaluate(() => {
    document.querySelector("main")?.insertAdjacentHTML("beforeend", '<a href="/">Sen lenke</a>');
  });
  const keyboard = { group: "keyboard", widths: [320], before: stops, after: stops + 1 };
  const layout = { group: "layout", widths: [320, 640], before: stops + 1, after: stops + 1 };
  await expect(assertStillReady(page, stops, "/", true, [keyboard, layout])).rejects.toThrow(
    /before the keyboard check resized it to 320 px and \d+ after it put the size back.*it needs a selector that appears later/,
  );
});

test("tab stops that change only after the layout group keep the ready advice", async ({
  page,
}) => {
  await page.goto("/");
  const stops = await waitUntilReady(page);
  // The count held across the resize, then moved before the last count.
  await page.evaluate(() => {
    document.querySelector("main")?.insertAdjacentHTML("beforeend", '<a href="/">Sen lenke</a>');
  });
  await expect(
    assertStillReady(page, stops, "/", false, [
      { group: "layout", widths: [320, 640], before: stops, after: stops },
    ]),
  ).rejects.toThrow(
    /had \d+ tab stops when its checks started and \d+ when they ended.*Add a ready selector/,
  );
});

test("a check that throws names the check and the route on one line, with the cause kept on one line", async ({
  page,
}) => {
  const cause = new TypeError("ward-a11y: boom\non two lines\n::error::spoofed");
  const check = {
    name: "layout",
    everyTheme: false,
    run: async (): Promise<Finding[]> => {
      throw cause;
    },
  };
  const failure = await runCheck(check, page, ctx, oneLine("/a\n::error title=x::y")).catch(
    (error: Error) => error,
  );
  expect((failure as Error).message).toBe(
    "ward-a11y: the layout check failed on /a ::error title=x::y: boom on two lines ::error::spoofed",
  );
  // Playwright prints a cause's name and message, then its frame lines.
  const kept = (failure as Error).cause as Error;
  expect(kept.name).toBe("TypeError");
  expect(kept.message).toBe("ward-a11y: boom on two lines ::error::spoofed");
  const [header, ...frames] = (kept.stack ?? "").split("\n");
  expect(header).toBe("TypeError: ward-a11y: boom on two lines ::error::spoofed");
  // Every frame of the original, and nothing else.
  expect(frames).toEqual((cause.stack ?? "").split("\n").slice(3));
  expect(frames.length).toBeGreaterThan(0);
  for (const frame of frames) expect(frame).toMatch(/^\s+at /);
});

// Playwright prints causes recursively, so a cause of the cause is one line
// too, and is not lost.
test("a cause inside the cause is kept, on one line", async ({ page }) => {
  const check = {
    name: "layout",
    everyTheme: false,
    run: async (): Promise<Finding[]> => {
      throw new Error("outer", { cause: new RangeError("inner\n::error::spoofed") });
    },
  };
  const failure = await runCheck(check, page, ctx, "/a").catch((error: Error) => error);
  const inner = ((failure as Error).cause as Error).cause as Error;
  expect(inner.name).toBe("RangeError");
  expect(inner.message).toBe("inner ::error::spoofed");
});

// A redirect that lands before a read makes it reject with a TypeError, and
// the URL already says what happened.
test("a route that left its URL fails with no cause under the message", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => history.replaceState(null, "", "/elsewhere"));
  const failure = await assertOnRoute(page, "/", "axe", new TypeError("no helpers")).catch(
    (error: Error) => error,
  );
  expect((failure as Error).message).toContain("/ ended on /elsewhere");
  expect((failure as Error).cause).toBeUndefined();
});

// What a whole route test of this route throws, or undefined when it passes.
async function routeRun(page: Page, testInfo: TestInfo, route: string): Promise<unknown> {
  setRunOptions({
    build: "site",
    themes: ["dark"],
    languages: { nb: { routes: [route] } },
  });
  // The fields runRoute reads, with the run records in this test's folder.
  const info = {
    testId: testInfo.testId,
    config: { configFile: testInfo.outputPath("playwright.a11y.config.ts") },
    project: { name: "dark-nb", metadata: { theme: "dark", lang: "nb", primary: true } },
    repeatEachIndex: 0,
    timeout: testInfo.timeout,
    attach: async () => {},
  } as unknown as TestInfo;
  return runRoute(page, info, "nb", route).then(
    () => undefined,
    (error: unknown) => error,
  );
}

test("a route whose tab stops change as Tab walks it fails on its finding, or passes when it has none", async ({
  page,
}, testInfo) => {
  test.setTimeout(60_000);
  const hides = await routeRun(page, testInfo, "/keyboard/focus-dropped/hides");
  expect(String(hides)).toContain("keyboard/focus-dropped");
  expect(String(hides)).not.toContain("suite/not-ready");
  expect(await routeRun(page, testInfo, "/keyboard/focus-dropped/grows")).toBeUndefined();
});

// Going to the URL the page is on, hash included, loads nothing.
test("a route listed with a hash is loaded again after a walk that closed its dialog", async ({
  page,
}, testInfo) => {
  test.setTimeout(60_000);
  let loads = 0;
  page.on("domcontentloaded", () => {
    if (page.url().includes("/keyboard/trap/pass")) loads++;
  });
  const failure = await routeRun(page, testInfo, "/keyboard/trap/pass#editor");
  expect(String(failure)).not.toContain("answered nothing");
  expect(loads).toBeGreaterThan(1);
});

// The storage goes back after the page has gone, not before: this page saves
// that its dialog is closed on the way out.
test("a dialog whose page saves its state as it goes is back on the next load", async ({
  page,
}, testInfo) => {
  test.setTimeout(60_000);
  await routeRun(page, testInfo, "/keyboard/trap/pagehide");
  await expect(page.locator("html")).toHaveAttribute("data-kept", "");
  await expect(page.locator("#consent")).toHaveCount(1);
});

// The page saves that it was here and loads itself again in its place. The
// storage goes back before the route is loaded, never while it loads, so the
// second document keeps what the first one saved.
test("a page that sends its first visit back to itself loads again and passes", async ({
  page,
}, testInfo) => {
  test.setTimeout(60_000);
  expect(await routeRun(page, testInfo, "/seen-once")).toBeUndefined();
});

test("a token the project puts in sessionStorage is there on every load", async ({
  page,
}, testInfo) => {
  test.setTimeout(60_000);
  // One from an init script, and one from a page the test had open first.
  await page.goto("/");
  await page.evaluate(() => sessionStorage.setItem("signed-in", "yes"));
  await page.addInitScript(() => {
    if (location.protocol === "http:") sessionStorage.setItem("token", "x");
  });
  const seen: string[] = [];
  page.on("console", (line) => {
    if (line.text().startsWith("session ")) seen.push(line.text());
  });
  await page.addInitScript(() => {
    addEventListener("DOMContentLoaded", () => {
      if (!document.querySelector("#consent")) return;
      const { token, "signed-in": signedIn } = { ...sessionStorage };
      console.log(`session ${token} ${signedIn}`);
    });
  });
  await routeRun(page, testInfo, "/keyboard/trap/pagehide");
  expect(seen.length).toBeGreaterThan(2);
  expect([...new Set(seen)]).toEqual(["session x yes"]);
});

// A reload must not hide what the page it leaves had to say.
test("content that lands before the keyboard check is suite/not-ready, though the route is loaded again", async ({
  page,
}, testInfo) => {
  test.setTimeout(60_000);
  // axe runs on the first load only, before the keyboard check's reload.
  await page.addInitScript(() => {
    const timer = setInterval(() => {
      if (!("axe" in globalThis)) return;
      clearInterval(timer);
      document.querySelector("main")?.insertAdjacentHTML("beforeend", '<a href="/">Sen lenke</a>');
    }, 10);
  });
  const failure = await routeRun(page, testInfo, "/keyboard/focus-dropped/pass");
  expect((failure as RunError).rule).toBe("suite/not-ready");
});

test("a router that leaves the URL during a walk fails the route, though the route is loaded again", async ({
  page,
}, testInfo) => {
  test.setTimeout(60_000);
  // No document loads, so the walk goes on to its end, and only the second
  // of the three walks sees it.
  await page.addInitScript(() => {
    addEventListener("keydown", () => {
      if (matchMedia("(forced-colors: active)").matches) history.replaceState(null, "", "/om");
    });
  });
  const failure = await routeRun(page, testInfo, "/keyboard/focus-dropped/pass");
  expect(String(failure)).toContain("ended on /om while the keyboard check ran.");
});

test("a dialog whose Escape changes the path is a change the walk made, and the route is loaded again", async ({
  page,
}, testInfo) => {
  test.setTimeout(60_000);
  await page.addInitScript(() => {
    addEventListener("keydown", (event) => {
      if (event.key === "Escape") history.pushState(null, "", "/om");
    });
  });
  const failure = await routeRun(page, testInfo, "/keyboard/trap/pass");
  expect(String(failure)).not.toContain("ended on");
  expect(page.url()).toContain("/keyboard/trap/pass");
});

test("content that lands 4 s after the load is suite/not-ready, though no walk takes that long", async ({
  page,
}, testInfo) => {
  test.setTimeout(60_000);
  const failure = await routeRun(page, testInfo, "/keyboard/focus-dropped/late?after=4000");
  expect((failure as RunError).rule).toBe("suite/not-ready");
});

// Chromium gives an editor with no tabindex a tabIndex of -1, and Tab reaches it.
test("an editor with no tabindex counts as a tab stop, and one with tabindex -1 does not", async ({
  page,
}) => {
  await page.goto("/");
  const stops = await stopsNow(page);
  const add = (html: string) =>
    page.evaluate((text) => {
      document.querySelector("main")?.insertAdjacentHTML("beforeend", text);
    }, html);
  await add('<div contenteditable="true">Hei</div>');
  expect(await stopsNow(page)).toBe(stops + 1);
  // A tabindex that is no number counts as none.
  await add('<div contenteditable="true" tabindex="">Hei</div>');
  expect(await stopsNow(page)).toBe(stops + 2);
  await add('<div contenteditable="true" tabindex="-1">Hei</div>');
  expect(await stopsNow(page)).toBe(stops + 2);
});

// The route test hands its timeout to the keyboard group, which stops with a
// cause while there is still time for the report.
test("a route test stops its keyboard walk with suite/walk-limit before it times out", async ({
  page,
}, testInfo) => {
  test.setTimeout(25_000);
  const failure = await routeRun(page, testInfo, "/unstyled-links");
  expect((failure as RunError).rule).toBe("suite/walk-limit");
  expect((failure as RunError).message).toMatch(
    /the keyboard check had walked \d+ stops in this pass after \d+\.\d s, which leaves less than 15 s of the 25 s test timeout/,
  );
});

test("a check that throws something other than an Error keeps it as the cause", async ({
  page,
}) => {
  const check = {
    name: "layout",
    everyTheme: false,
    run: async (): Promise<Finding[]> => {
      throw "a\nstring";
    },
  };
  const failure = await runCheck(check, page, ctx, "/a").catch((error: Error) => error);
  expect((failure as Error).message).toBe("ward-a11y: the layout check failed on /a: a string");
  expect((failure as Error).cause).toBe("a\nstring");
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

test("a run error from inside a check group passes through with its rule", async ({ page }) => {
  const thrown = new RunError("suite/walk-limit", "/a: the keyboard walk pressed keys 500 times.");
  const check = {
    name: "keyboard",
    everyTheme: true,
    run: async (): Promise<Finding[]> => {
      throw thrown;
    },
  };
  const failure = await runCheck(check, page, ctx, "/a").catch((error: unknown) => error);
  expect(failure).toBe(thrown);
});

test("a group that leaves the route's URL fails the route, naming the group and where it landed", async ({
  page,
}) => {
  await page.goto("/");
  await assertOnRoute(page, "/", "axe");
  await page.evaluate(() => history.replaceState(null, "", "/elsewhere"));
  await expect(assertOnRoute(page, "/", "axe")).rejects.toThrow(
    "ward-a11y: / ended on /elsewhere while the axe check ran. A listed route must stay on its own URL.",
  );
  // A hash is no new route.
  await page.evaluate(() => history.replaceState(null, "", "/#main"));
  await assertOnRoute(page, "/", "axe");
});
