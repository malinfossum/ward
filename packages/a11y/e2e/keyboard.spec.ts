import { expect, type Page, test } from "@playwright/test";
import { checkKeyboard, WALK_LIMIT, type Walk, walkPage } from "../src/checks/keyboard.ts";
import type { CheckContext } from "../src/checks/types.ts";
import { installPageHelpers } from "../src/inpage.ts";
import { assertOnRoute } from "../src/route.ts";
import { type Finding, RunError } from "../src/rules.ts";

const ctx = (): CheckContext => ({ where: "/fixture", lang: "nb", theme: "dark", primary: true });

async function open(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await installPageHelpers(page);
}

async function findingsOn(page: Page, path: string): Promise<Finding[]> {
  await open(page, path);
  return checkKeyboard(page, ctx());
}

async function rulesOn(page: Page, path: string): Promise<string[]> {
  return [...new Set((await findingsOn(page, path)).map((found) => found.rule))];
}

// The page's walk, with each stop as "index target".
async function walkOn(page: Page): Promise<{ stops: string[]; walk: Walk }> {
  const { walk } = await walkPage(page, "/fixture");
  return { stops: walk.stops.map((stop) => `${stop.index} ${stop.target}`), walk };
}

const RULES_HERE = ["keyboard/focus-dropped"];

for (const rule of RULES_HERE) {
  test(`${rule}: the failing page fails with exactly this rule`, async ({ page }) => {
    expect(await rulesOn(page, `/${rule}/fail`)).toEqual([rule]);
  });

  test(`${rule}: the passing page is clean`, async ({ page }) => {
    expect(await rulesOn(page, `/${rule}/pass`)).toEqual([]);
  });
}

test("focus that falls back to the page is dropped after the stop that let it go, and the walk goes on", async ({
  page,
}) => {
  await open(page, "/keyboard/focus-dropped/fail");
  const { stops, walk } = await walkOn(page);
  expect(stops).toEqual([
    "1 body > main > p > a:nth-of-type(1)",
    "2 #menu",
    "3 body > main > p > a:nth-of-type(2)",
  ]);
  expect(walk.events).toEqual([{ kind: "dropped", after: 2 }]);
  const findings = await checkKeyboard(page, ctx());
  expect(findings.map((found) => [found.rule, found.label, found.target])).toEqual([
    ["keyboard/focus-dropped", "house", "#menu"],
  ]);
  expect(findings[0]?.message).toMatch(/^After this button, the next Tab sent focus back/);
});

test("a roving tabindex widget is one stop, and the next Tab leaves it", async ({ page }) => {
  await open(page, "/keyboard/focus-dropped/pass");
  const { stops, walk } = await walkOn(page);
  expect(stops).toEqual([
    "1 body > main > p:nth-of-type(1) > a",
    "2 #tab-1",
    "3 body > main > p:nth-of-type(2) > a",
  ]);
  expect(walk.events).toEqual([]);
});

test("the walk ends when focus leaves the page, with no element left focused and the scroll put back", async ({
  page,
}) => {
  await open(page, "/keyboard/focus-dropped/pass");
  const { walk } = await walkOn(page);
  // One Tab per stop, and one more that leaves the page.
  expect(walk.presses).toBe(walk.stops.length + 1);
  expect(walk.width).toBe(1280);
  expect(
    await page.evaluate(() => [document.activeElement === document.body, scrollX, scrollY]),
  ).toEqual([true, 0, 0]);
});

// Stress test A1: stop 0 is only an open modal's focus. A heading a single
// page app focuses after a route change is no tab stop, and with its outline
// off it would read as a stop that shows no focus.
test("an element a script focused at load is no stop of its own, and the walk starts from the top", async ({
  page,
}) => {
  await open(page, "/keyboard/focus-dropped/pass");
  const focusHeading = () =>
    page.evaluate(() => {
      const heading = document.querySelector<HTMLElement>("h1");
      heading?.setAttribute("tabindex", "-1");
      heading?.style.setProperty("outline", "none");
      heading?.focus();
    });
  await focusHeading();
  const { stops, walk } = await walkOn(page);
  expect(walk.stops[0]?.index).toBe(1);
  expect(stops).toEqual([
    "1 body > main > p:nth-of-type(1) > a",
    "2 #tab-1",
    "3 body > main > p:nth-of-type(2) > a",
  ]);
  await focusHeading();
  expect(await checkKeyboard(page, ctx())).toEqual([]);
});

test("a field with autofocus is no stop 0, and the walk meets the links before it", async ({
  page,
}) => {
  await open(page, "/keyboard/focus-dropped/autofocus");
  await expect(page.locator("#search")).toBeFocused();
  const { stops } = await walkOn(page);
  expect(stops).toEqual(["1 #home", "2 #about", "3 #search", "4 #help"]);
});

// Stress test A2: by selector, row 2 would read as focus moving inside row 1,
// and the walk would see one stop.
test("a virtualized list whose rows take each other's selector is one stop per row", async ({
  page,
}) => {
  await open(page, "/keyboard/focus-dropped/virtual");
  const { stops, walk } = await walkOn(page);
  expect(stops).toHaveLength(30);
  expect(stops.slice(0, 2)).toEqual([
    "1 #rows > div:nth-of-type(1) > a",
    "2 #rows > div:nth-of-type(1) > a",
  ]);
  expect(stops.at(-1)).toBe("30 #rows > div > a");
  expect(walk.events).toEqual([]);
  expect(await findingsOn(page, "/keyboard/focus-dropped/virtual")).toEqual([]);
});

// Stress test A7: the button blurs itself in its focus handler, so the read
// after Tab sees <body>. The finding names the button, not the link before.
test("an element that blurs itself as Tab reaches it gets the focus-dropped finding", async ({
  page,
}) => {
  await open(page, "/keyboard/focus-dropped/pass");
  await page.evaluate(() => {
    document
      .querySelector("main")
      ?.insertAdjacentHTML(
        "beforeend",
        '<p><button id="blink" type="button">Blunk</button> <a id="after-blink" href="/">Etter</a></p>',
      );
    document.querySelector("#blink")?.addEventListener("focus", (event) => {
      if (event.currentTarget instanceof HTMLElement) event.currentTarget.blur();
    });
  });
  const { stops, walk } = await walkOn(page);
  expect(stops.slice(-2)).toEqual(["3 body > main > p:nth-of-type(2) > a", "4 #after-blink"]);
  expect(walk.events).toEqual([
    { kind: "dropped", after: 3, culprit: { target: "#blink", role: "button" } },
  ]);
  const findings = await checkKeyboard(page, ctx());
  expect(findings.map((found) => [found.rule, found.target])).toEqual([
    ["keyboard/focus-dropped", "#blink"],
  ]);
  expect(findings[0]?.message).toMatch(/^This button let go of focus as soon as Tab reached it/);
});

test("an iframe that holds focus is one stop, and the walk goes on after it", async ({ page }) => {
  await open(page, "/keyboard/focus-dropped/pass");
  await page.evaluate(() => {
    document
      .querySelector("main")
      ?.insertAdjacentHTML(
        "beforeend",
        '<iframe id="frame" title="Kart" srcdoc="<button>En</button><button>To</button>"></iframe><p><a id="last" href="/">Siste</a></p>',
      );
  });
  const { stops, walk } = await walkOn(page);
  expect(stops.slice(-2)).toEqual(["4 #frame", "5 #last"]);
  expect(walk.stops.find((stop) => stop.target === "#frame")?.kind).toBe("frame");
});

test("suite/walk-limit: a page with more stops than one walk takes stops the walk as a run error", async ({
  page,
}) => {
  await open(page, "/walk-limit");
  const failure = await walkPage(page, "/walk-limit").catch((error: unknown) => error);
  expect(failure).toBeInstanceOf(RunError);
  expect((failure as RunError).rule).toBe("suite/walk-limit");
  expect((failure as RunError).message).toMatch(
    /^suite\/walk-limit: \/walk-limit: the keyboard walk pressed keys 500 times, saw 500 stops and never reached the end of the page\. A page with this many stops is too long for one walk\./,
  );
  expect(WALK_LIMIT).toBe(500);
});

test("a frame the Tab key cannot leave ends in suite/walk-limit, naming the frame", async ({
  page,
}) => {
  await open(page, "/keyboard/focus-dropped/pass");
  await page.evaluate(() => {
    document
      .querySelector("main")
      ?.insertAdjacentHTML(
        "beforeend",
        `<iframe id="frame" title="Kart" srcdoc="<button>Inne</button><script>addEventListener('keydown', (event) => { if (event.key === 'Tab') event.preventDefault(); }, true)</script>"></iframe>`,
      );
  });
  const failure = await walkPage(page, "/frame").catch((error: unknown) => error);
  expect((failure as RunError).rule).toBe("suite/walk-limit");
  expect((failure as RunError).message).toMatch(
    /saw 4 stops and never reached the end of the page\. The frame #frame held focus for the last \d+ presses, and what is inside a frame is not checked\./,
  );
});

// The spec's macrotask: without the wait after each press, the read sees
// #late still focused with Tab canceled, and the walk stops there.
test("a handler that moves focus in a setTimeout(0) is seen, and the walk goes on from where it put focus", async ({
  page,
}) => {
  await open(page, "/keyboard/focus-dropped/pass");
  await page.evaluate(() => {
    document
      .querySelector("main")
      ?.insertAdjacentHTML(
        "beforeend",
        '<p><button id="late" type="button">Senere</button> <a id="skipped" href="/">Hoppes over</a> <a id="far" href="/">Langt unna</a></p>',
      );
    document.querySelector("#late")?.addEventListener("keydown", (event) => {
      if (!(event instanceof KeyboardEvent) || event.key !== "Tab") return;
      event.preventDefault();
      setTimeout(() => document.querySelector<HTMLElement>("#far")?.focus(), 0);
    });
  });
  const { stops, walk } = await walkOn(page);
  expect(stops.slice(-2)).toEqual(["4 #late", "5 #far"]);
  expect(walk.events).toEqual([]);
});

test("an element that takes focus back in a setTimeout(0) after every Tab ends in suite/walk-limit, naming it", async ({
  page,
}) => {
  await open(page, "/keyboard/focus-dropped/pass");
  await page.evaluate(() => {
    document
      .querySelector("main")
      ?.insertAdjacentHTML(
        "beforeend",
        '<p><button id="hold" type="button">Hold</button> <a id="after-hold" href="/">Etter</a></p>',
      );
    const hold = document.querySelector<HTMLElement>("#hold");
    hold?.addEventListener("keydown", (event) => {
      if (event instanceof KeyboardEvent && event.key === "Tab") setTimeout(() => hold.focus(), 0);
    });
  });
  const failure = await walkPage(page, "/hold").catch((error: unknown) => error);
  expect((failure as RunError).rule).toBe("suite/walk-limit");
  expect((failure as RunError).message).toMatch(
    /saw 4 stops and never reached the end of the page\. The button #hold held focus for the last \d+ presses\. Check that Tab can leave it\.$/,
  );
});

test("a client redirect that lands during the walk fails the route on its URL, naming the group", async ({
  page,
}) => {
  await open(page, "/redirect-on-key");
  // The walk breaks on the page that went away, or reads the new one.
  const failure = await walkPage(page, "/redirect-on-key").then(
    () => undefined,
    (error: unknown) => error,
  );
  await expect(assertOnRoute(page, "/redirect-on-key", "keyboard", failure)).rejects.toThrow(
    "ward-a11y: /redirect-on-key ended on / while the keyboard check ran. A listed route must stay on its own URL.",
  );
});
