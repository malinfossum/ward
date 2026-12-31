import { expect, type Page, test } from "@playwright/test";
import {
  checkKeyboard,
  TIME_MARGIN,
  WALK_LIMIT,
  type Walk,
  walkFindings,
  walkPage,
} from "../src/checks/keyboard.ts";
import type { CheckContext } from "../src/checks/types.ts";
import { installPageHelpers, stopsNow } from "../src/inpage.ts";
import { assertOnRoute, assertStillReady, waitUntilReady } from "../src/route.ts";
import { type Finding, RunError } from "../src/rules.ts";
import { addCyclingSheet } from "./sheet.ts";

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

const RULES_HERE = [
  "keyboard/focus-dropped",
  "keyboard/trap",
  "keyboard/positive-tabindex",
  "keyboard/invisible-stop",
  "keyboard/hidden-attribute",
  "keyboard/order",
  "keyboard/skip-link",
];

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
  await page.evaluate(() => {
    document.body.style.minHeight = "3000px";
    scrollTo(0, 400);
  });
  const { walk } = await walkOn(page);
  // One Tab per stop, and one more that leaves the page.
  expect(walk.presses).toBe(walk.stops.length + 1);
  expect(
    await page.evaluate(() => [document.activeElement === document.body, scrollX, scrollY]),
  ).toEqual([true, 0, 400]);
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

// The route as the route test loads it again, with a count of the loads.
// readyAfter is how many ms the route takes to be ready.
function reloading(
  page: Page,
  path: string,
  readyAfter = 0,
): { context: CheckContext; loads: () => number } {
  let loads = 0;
  const context = ctx();
  context.reload = async () => {
    loads++;
    await open(page, path);
    await page.waitForTimeout(readyAfter);
    context.changedPage = false;
  };
  return { context, loads: () => loads };
}

test("every walk starts on a new load, also on a page no walk changes", async ({ page }) => {
  const at = "/keyboard/focus-dropped/pass";
  await open(page, at);
  const { context, loads } = reloading(page, at);
  expect(await checkKeyboard(page, context)).toEqual([]);
  expect(loads()).toBe(3);
  context.primary = false;
  expect(await checkKeyboard(page, context)).toEqual([]);
  expect(loads()).toBe(4);
});

for (const [name, path, rules] of [
  ["hides a button", "hides", ["keyboard/focus-dropped"]],
  ["loads more links", "grows", []],
] as const) {
  test(`a page that ${name} as Tab reaches it keeps its findings, and every walk starts on a new load`, async ({
    page,
  }) => {
    const at = `/keyboard/focus-dropped/${path}`;
    await open(page, at);
    const { context, loads } = reloading(page, at);
    const stops = await stopsNow(page);
    const findings = await checkKeyboard(page, context);
    expect([...new Set(findings.map((found) => found.rule))]).toEqual(rules);
    // Once before each of the three walks, and once for the resize count.
    expect(loads()).toBe(4);
    expect(await stopsNow(page)).toBe(stops);
    expect(context.resized).toEqual({ before: stops, after: stops });
  });
}

test("content that lands during a walk with no key pressed is suite/not-ready, not a page the walk changed", async ({
  page,
}) => {
  await open(page, "/keyboard/focus-dropped/late");
  const { context } = reloading(page, "/keyboard/focus-dropped/late");
  await expect(checkKeyboard(page, context)).rejects.toThrow(
    /suite\/not-ready: \/fixture had 20 tab stops when the keyboard check started and 25 once/,
  );
});

// The data lands later than the page is left alone at the least, so the wait
// has to go by how old the page was when the change showed.
test("content that lands seconds after the load is suite/not-ready too", async ({ page }) => {
  const at = "/keyboard/focus-dropped/late?after=4500";
  await open(page, at);
  const { context } = reloading(page, at, 4000);
  await expect(checkKeyboard(page, context)).rejects.toThrow(
    /suite\/not-ready: \/fixture had 20 tab stops when the keyboard check started and 25 once/,
  );
});

test("the time a page was open before the group does not make that wait longer", async ({
  page,
}) => {
  await open(page, "/keyboard/focus-dropped/late");
  await page.waitForTimeout(5000);
  const { context } = reloading(page, "/keyboard/focus-dropped/late");
  await expect(checkKeyboard(page, context)).rejects.toThrow(/left alone for [34]\.\d s/);
});

test("a route with a ready selector that came too early is not told to add one", async ({
  page,
}) => {
  await open(page, "/keyboard/focus-dropped/late");
  const { context } = reloading(page, "/keyboard/focus-dropped/late");
  context.hasReady = true;
  await expect(checkKeyboard(page, context)).rejects.toThrow(
    /suite\/not-ready: .* so it needs a selector that appears later/,
  );
});

test("a change the test timeout leaves no time to prove stops the group with a cause", async ({
  page,
}) => {
  await open(page, "/keyboard/focus-dropped/grows");
  const { context, loads } = reloading(page, "/keyboard/focus-dropped/grows");
  const { reload } = context;
  const budget = { started: Date.now(), timeout: 60_000 };
  context.budget = budget;
  // After the first walk 2 s are left over the margin, and the wait takes 3 s.
  context.reload = async () => {
    await reload?.();
    if (loads() === 2) budget.started = Date.now() - (budget.timeout - TIME_MARGIN - 2000);
  };
  await expect(checkKeyboard(page, context)).rejects.toThrow(
    /suite\/walk-limit: \/fixture went from \d+ tab stops to \d+ while Tab walked it/,
  );
});

test("a load the test timeout leaves no time for stops the group with a cause", async ({
  page,
}) => {
  const at = "/keyboard/focus-dropped/pass";
  await open(page, at);
  const { context, loads } = reloading(page, at, 2500);
  const { reload } = context;
  const budget = { started: Date.now(), timeout: 60_000 };
  context.budget = budget;
  // The first load took 2.5 s. The first walk has 2.6 s and ends before that,
  // and what is left is too short for one more load.
  context.reload = async () => {
    await reload?.();
    budget.started = Date.now() - (budget.timeout - TIME_MARGIN - 2600);
  };
  await expect(checkKeyboard(page, context)).rejects.toThrow(
    /suite\/walk-limit: \/fixture took \d\.\d s to load, and the 60 s test timeout leaves no time to load it again/,
  );
  expect(loads()).toBe(1);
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

test("a trap no key gets out of ends the walk, with the keys it tried", async ({ page }) => {
  await open(page, "/keyboard/trap/fail");
  const { stops, walk } = await walkOn(page);
  expect(stops).toEqual(["1 body > main > p:nth-of-type(1) > a", "2 #editor"]);
  expect(walk.events).toEqual([
    {
      kind: "trap",
      at: [2],
    },
  ]);
  const findings = await checkKeyboard(page, ctx());
  expect(findings.map((found) => [found.rule, found.label, found.criterion, found.target])).toEqual(
    [["keyboard/trap", "wcag", "2.1.2", "#editor"]],
  );
  expect(findings[0]?.message).toMatch(
    /^Focus gets stuck on this text field: it cancels the Tab key/,
  );
  // Two presses, not a chord.
  expect(findings[0]?.message).toContain("Shift+Tab, Escape, Escape then Tab, ArrowDown");
});

test("a dialog at load that cycles Tab and closes on Escape starts the walk over, and a component only Shift+Tab leaves is jumped past", async ({
  page,
}) => {
  await open(page, "/keyboard/trap/pass");
  const { stops, walk } = await walkOn(page);
  expect(stops).toEqual(["0 #accept", "1 #reject", "2 #before", "3 #editor", "4 #after"]);
  expect(walk.events).toEqual([
    { kind: "restarted", after: 1 },
    { kind: "jumped", from: 3, to: "#after" },
  ]);
});

test("a jump past a component goes on to the first element that takes focus", async ({ page }) => {
  await open(page, "/keyboard/trap/inert");
  const { stops, walk } = await walkOn(page);
  expect(stops).toEqual(["1 #before", "2 #editor", "3 #after"]);
  expect(walk.events).toEqual([{ kind: "jumped", from: 2, to: "#after" }]);
});

test("a native modal at load is closed with Escape once Tab leaves the page, and the page behind it is walked", async ({
  page,
}) => {
  await open(page, "/keyboard/trap/native");
  const { stops, walk } = await walkOn(page);
  expect(stops).toEqual(["0 #accept", "1 #reject", "2 #first", "3 #second"]);
  expect(walk.events).toEqual([{ kind: "restarted", after: 1 }]);
  expect(await rulesOn(page, "/keyboard/trap/native")).toEqual([]);
});

// A banner with aria-modal that traps nothing leaves the page reachable, so
// the first walk covered it and Escape at the end must not start a second.
test("a non-trapping aria-modal banner with an Escape handler does not make the walk start over", async ({
  page,
}) => {
  await open(page, "/keyboard/trap/banner");
  await page.evaluate(() => {
    const w = window as unknown as { tabs: number };
    w.tabs = 0;
    document.addEventListener("keydown", (event) => {
      if (event.key === "Tab") w.tabs += 1;
    });
  });
  const { stops, walk } = await walkOn(page);
  expect(stops).toEqual(["1 #accept", "2 #reject", "3 #first", "4 #second"]);
  expect(walk.events).toEqual([]);
  const tabs = await page.evaluate(() => (window as unknown as { tabs: number }).tabs);
  expect(tabs).toBeLessThan(stops.length * 2);
});

// A consent banner at the end of body that takes focus at load and traps
// nothing: Tab runs off its end and out of the page, with the page never met.
test("an aria-modal banner last in body that holds focus at load starts the walk over once, so the page is walked", async ({
  page,
}) => {
  await open(page, "/keyboard/trap/appended");
  const { stops, walk } = await walkOn(page);
  expect(stops).toEqual(["0 #accept", "1 #reject", "2 #early", "3 #accept", "4 #reject"]);
  expect(walk.events).toEqual([{ kind: "restarted", after: 1 }]);
  const findings = await findingsOn(page, "/keyboard/trap/appended");
  expect(findings.map((found) => [found.rule, found.target])).toEqual([
    ["keyboard/positive-tabindex", "#early"],
  ]);
});

test("an aria-modal with an inert page behind it is walked twice at most, with no finding", async ({
  page,
}) => {
  await open(page, "/keyboard/trap/appended");
  await page.evaluate(() => document.querySelector("main")?.setAttribute("inert", ""));
  const { stops, walk } = await walkOn(page);
  expect(stops).toEqual(["0 #accept", "1 #reject", "2 #accept", "3 #reject"]);
  expect(walk.events).toEqual([{ kind: "restarted", after: 1 }]);
  await page.evaluate(() => document.querySelector<HTMLElement>("#accept")?.focus());
  expect(await checkKeyboard(page, ctx())).toEqual([]);
});

test("a component that keeps Tab and lets Escape out is escaped, and the walk goes on from there", async ({
  page,
}) => {
  await open(page, "/keyboard/focus-dropped/pass");
  await page.evaluate(() => {
    document
      .querySelector("main")
      ?.insertAdjacentHTML(
        "beforeend",
        '<div id="menu" role="menu" tabindex="0" aria-label="Valg">Valg</div><p><a id="out" href="/">Ut</a></p>',
      );
    document.querySelector("#menu")?.addEventListener("keydown", (event) => {
      if (!(event instanceof KeyboardEvent)) return;
      if (event.key === "Tab") event.preventDefault();
      if (event.key === "Escape") document.querySelector<HTMLElement>("#out")?.focus();
    });
  });
  const { stops, walk } = await walkOn(page);
  expect(stops.slice(-2)).toEqual(["4 #menu", "5 #out"]);
  expect(walk.events).toEqual([{ kind: "escaped", key: "Escape", at: [4] }]);
});

test("a component that keeps Tab, Shift+Tab and Escape and lets an arrow key out is escaped with that key", async ({
  page,
}) => {
  await open(page, "/keyboard/focus-dropped/pass");
  await page.evaluate(() => {
    document
      .querySelector("main")
      ?.insertAdjacentHTML(
        "beforeend",
        '<div id="grid" role="application" tabindex="0" aria-label="Rutenett">Rutenett</div><p><a id="out" href="/">Ut</a></p>',
      );
    document.querySelector("#grid")?.addEventListener("keydown", (event) => {
      if (!(event instanceof KeyboardEvent)) return;
      if (event.key === "ArrowDown") {
        document.querySelector<HTMLElement>("#out")?.focus();
        return;
      }
      event.preventDefault();
    });
  });
  const { stops, walk } = await walkOn(page);
  expect(stops.slice(-2)).toEqual(["4 #grid", "5 #out"]);
  expect(walk.events).toEqual([{ kind: "escaped", key: "ArrowDown", at: [4] }]);
});

// Both trap pages are stuck on one element; this is the cycle a script modal
// with no Escape makes, the trap most pages have.
test("a cycle no key gets out of is a WCAG trap on its first stop", async ({ page }) => {
  await open(page, "/keyboard/focus-dropped/pass");
  await page.evaluate(() => {
    document
      .querySelector("main")
      ?.insertAdjacentHTML(
        "beforeend",
        '<div id="choices" role="group" aria-label="Valg"><button id="c1" type="button">En</button> <button id="c2" type="button">To</button></div><p><a id="out" href="/">Ut</a></p>',
      );
    const box = document.querySelector("#choices");
    const buttons = [...(box?.querySelectorAll<HTMLElement>("button") ?? [])];
    box?.addEventListener("keydown", (event) => {
      if (!(event instanceof KeyboardEvent)) return;
      event.preventDefault();
      if (event.key !== "Tab") return;
      const at = buttons.indexOf(document.activeElement as HTMLElement);
      const step = event.shiftKey ? -1 : 1;
      buttons[(at + step + buttons.length) % buttons.length]?.focus();
    });
  });
  const { stops, walk } = await walkOn(page);
  expect(stops.slice(-2)).toEqual(["4 #c1", "5 #c2"]);
  expect(walk.events).toEqual([
    {
      kind: "trap",
      at: [4, 5],
    },
  ]);
  const traps = walkFindings(walk, "/fixture").filter((found) => found.rule === "keyboard/trap");
  expect(traps.map((found) => [found.rule, found.criterion, found.target])).toEqual([
    ["keyboard/trap", "2.1.2", "#c1"],
  ]);
  expect(traps[0]?.message).toMatch(/^Focus cycles through 2 stops from this button on/);
});

test("a trap the walk got out of is jumped past when the walk meets it again", async ({ page }) => {
  await open(page, "/keyboard/focus-dropped/pass");
  // Escape sends focus back to the link before the menu, so the next Tab
  // enters the menu again.
  await page.evaluate(() => {
    document
      .querySelector("main")
      ?.insertAdjacentHTML(
        "beforeend",
        '<p><a id="opener" href="/">Valg</a></p><div id="menu" role="menu" tabindex="0" aria-label="Valg">Valg</div><p><a id="out" href="/">Ut</a></p>',
      );
    document.querySelector("#menu")?.addEventListener("keydown", (event) => {
      if (!(event instanceof KeyboardEvent)) return;
      if (event.key === "Tab") event.preventDefault();
      if (event.key === "Escape") document.querySelector<HTMLElement>("#opener")?.focus();
    });
  });
  const { stops, walk } = await walkOn(page);
  expect(walk.events.map((event) => event.kind)).toEqual(["escaped", "jumped"]);
  expect(stops.slice(-4)).toEqual(["5 #menu", "6 #opener", "7 #menu", "8 #out"]);
});

test("a jump that a sentinel sends back into the component goes on past it", async ({ page }) => {
  await open(page, "/keyboard/trap/sentinel");
  const { stops, walk } = await walkOn(page);
  expect(stops).toEqual(["1 #before", "2 #first", "3 #last", "4 #after"]);
  expect(walk.events).toEqual([{ kind: "jumped", from: 3, to: "#after" }]);
});

for (const [what, query] of [
  ["is replaced", "replaces"],
  ["has what follows it rendered again", "renders"],
]) {
  test(`a jump goes on past a sentinel that ${what} as it sends focus back`, async ({ page }) => {
    await open(page, `/keyboard/trap/sentinel?${query}`);
    const { stops, walk } = await walkOn(page);
    expect(stops).toEqual(["1 #before", "2 #first", "3 #last", "4 #after"]);
    expect(walk.events).toEqual([{ kind: "jumped", from: 3, to: "#after" }]);
  });
}

test("an element that lets go of focus on a jump is a dropped focus and no stop, and the jump goes on", async ({
  page,
}) => {
  await open(page, "/keyboard/trap/inert?blurs");
  // A second one, which starts from a page with nothing focused.
  await page.evaluate(() => {
    const twin = document.createElement("button");
    twin.id = "twin";
    twin.textContent = "Slipper fokus";
    twin.addEventListener("focus", () => twin.blur());
    document.querySelector("#refuses")?.after(twin);
  });
  const { stops, walk } = await walkOn(page);
  expect(stops).toEqual(["1 #before", "2 #editor", "3 #after"]);
  expect(walk.events).toEqual([
    { kind: "dropped", after: 2, culprit: { target: "#refuses", role: "button" } },
    { kind: "dropped", after: 2, culprit: { target: "#twin", role: "button" } },
    { kind: "jumped", from: 2, to: "#after" },
  ]);
  expect(walkFindings(walk, "/fixture").map((found) => [found.rule, found.target])).toEqual([
    ["keyboard/focus-dropped", "#refuses"],
    ["keyboard/focus-dropped", "#twin"],
  ]);
});

test("the guard runs at every stop and at every element a jump tries", async ({ page }) => {
  await open(page, "/keyboard/trap/inert");
  const guarded: string[] = [];
  await walkPage(page, "/fixture", [], async (_page, stop) => {
    guarded.push(stop.target);
    return [];
  });
  // The jump from the editor tries the button that gives focus back, then the link.
  expect(guarded).toEqual(["#before", "#editor", "#editor", "#editor", "#after"]);
});

test("the group marks the page changed when the walk closed a dialog, and a new load brings the dialog back", async ({
  page,
}) => {
  await page.goto("/keyboard/trap/pass");
  const stops = await waitUntilReady(page);
  await installPageHelpers(page);
  const context = ctx();
  await checkKeyboard(page, context);
  expect(context.changedPage).toBe(true);
  // The page the walk left has the dialog's two buttons fewer: compared with
  // it, the route would fail as suite/not-ready, and layout would never see
  // the dialog.
  expect(await stopsNow(page)).toBe(stops - 2);
  await expect(assertStillReady(page, stops, "/fixture")).rejects.toThrow(/suite\/not-ready/);
  // What the route test's reload does: the route as it loads, dialog and all.
  await page.goto("/keyboard/trap/pass");
  expect(await waitUntilReady(page)).toBe(stops);
  await assertStillReady(page, stops, "/fixture");
});

// Stress test A1: the dialog holds stop 0, so the walk starts over from the
// top when Escape gets out, and main's links are walked though Escape sent
// focus to the footer.
test("a dialog at load whose Escape hands focus to the footer starts the walk over from the top", async ({
  page,
}) => {
  await open(page, "/keyboard/trap/footer");
  const { stops, walk } = await walkOn(page);
  expect(stops).toEqual(["0 #accept", "1 #reject", "2 #first", "3 #second", "4 #settings"]);
  expect(walk.events).toEqual([{ kind: "restarted", after: 1 }]);
});

// Stress test A6: no modal held this menu, so Escape that drops focus to the
// page is focus-dropped, and starting over would walk the page twice.
test("Escape that drops focus from a menu that was no modal is focus-dropped, and the walk goes on", async ({
  page,
}) => {
  await open(page, "/keyboard/focus-dropped/pass");
  await page.evaluate(() => {
    document
      .querySelector("main")
      ?.insertAdjacentHTML(
        "beforeend",
        '<div id="menu" role="menu" aria-label="Valg"><button id="m1" role="menuitem" type="button">En</button> <button id="m2" role="menuitem" type="button">To</button></div><p><a id="out" href="/">Ut</a></p>',
      );
    // A menu open on the page that cycles Tab and removes itself on Escape
    // without giving focus back to anything.
    const menu = document.querySelector("#menu");
    const items = [...(menu?.querySelectorAll<HTMLElement>("button") ?? [])];
    menu?.addEventListener("keydown", (event) => {
      if (!(event instanceof KeyboardEvent) || !menu) return;
      if (event.key === "Escape") {
        menu.remove();
        return;
      }
      if (event.key !== "Tab") return;
      event.preventDefault();
      items.find((item) => item !== document.activeElement)?.focus();
    });
  });
  const { stops, walk } = await walkOn(page);
  expect(stops.slice(-3)).toEqual(["4 #m1", "5 #m2", "6 #out"]);
  expect(walk.events).toEqual([
    { kind: "escaped", key: "Escape", at: [4, 5] },
    { kind: "dropped", after: 4, key: "Escape" },
  ]);
  expect(walk.presses).toBeLessThan(2 * walk.stops.length);
  const dropped = walkFindings(walk, "/fixture").filter(
    (found) => found.rule === "keyboard/focus-dropped",
  );
  expect(dropped.map((found) => found.target)).toEqual(["#m1"]);
  expect(dropped[0]?.message).toMatch(/^Escape closed what this menu item is part of/);
});

// Stress test A8: CodeMirror 6's way out (codemirror.net/docs/ref,
// temporarilySetTabFocusMode): an Escape the editor does not handle lets the
// next Tab leave.
test("an editor that lets Tab leave right after Escape is escaped with Escape+Tab, and is no trap", async ({
  page,
}) => {
  await open(page, "/keyboard/focus-dropped/pass");
  await page.evaluate(() => {
    document
      .querySelector("main")
      ?.insertAdjacentHTML(
        "beforeend",
        '<div id="code" role="textbox" aria-label="Kode" aria-multiline="true" tabindex="0">let x = 1;</div><p><a id="out" href="/">Ut</a></p>',
      );
    // Tab and Shift+Tab indent, except the Tab right after Escape.
    let leaving = false;
    document.querySelector("#code")?.addEventListener("keydown", (event) => {
      if (!(event instanceof KeyboardEvent)) return;
      if (event.key === "Escape") {
        leaving = true;
        return;
      }
      const lets = event.key === "Tab" && leaving;
      leaving = false;
      if (event.key === "Tab" && !lets) event.preventDefault();
    });
  });
  const { stops, walk } = await walkOn(page);
  expect(stops.slice(-2)).toEqual(["4 #code", "5 #out"]);
  expect(walk.events).toEqual([{ kind: "escaped", key: "Escape+Tab", at: [4] }]);
  expect(walkFindings(walk, "/fixture")).toEqual([]);
});

test("a walk that pressed only Tab leaves the page unchanged", async ({ page }) => {
  await open(page, "/keyboard/focus-dropped/fail");
  const context = ctx();
  await checkKeyboard(page, context);
  expect(context.changedPage).toBeUndefined();
});

test("a stop the walk meets twice, before and after a restart, is one finding per rule", async ({
  page,
}) => {
  await open(page, "/keyboard/positive-tabindex/fail");
  // Escape hides the sheet, so focus falls back to the page and the walk
  // starts over from the top.
  await addCyclingSheet(page);
  const { stops, walk } = await walkOn(page);
  expect(walk.events.map((event) => event.kind)).toEqual(["restarted"]);
  expect(stops.filter((stop) => stop.endsWith("#search"))).toHaveLength(2);
  const findings = (await checkKeyboard(page, ctx())).filter(
    (found) => found.rule === "keyboard/positive-tabindex",
  );
  expect(findings.map((found) => found.target)).toEqual(["#search"]);
});

test("a walk from the top meets a positive tabindex first, as on a fresh page", async ({
  page,
}) => {
  await open(page, "/keyboard/positive-tabindex/early");
  const { stops } = await walkOn(page);
  expect(stops).toEqual(["1 #early", "2 #first", "3 #last"]);
  const findings = await findingsOn(page, "/keyboard/positive-tabindex/early");
  expect(findings.map((found) => [found.rule, found.target])).toEqual([
    ["keyboard/positive-tabindex", "#early"],
  ]);
});

test("positive tabindexes in the middle of the page are walked in the browser's order", async ({
  page,
}) => {
  await open(page, "/keyboard/positive-tabindex/early");
  await page.evaluate(() => {
    const main = document.querySelector("main");
    if (main) {
      main.innerHTML =
        '<a id="z" href="/">Z</a> <a id="five" href="/" tabindex="5">Fem</a> <a id="one" href="/" tabindex="1">En</a> <a id="y" href="/">Y</a>';
    }
  });
  const { stops } = await walkOn(page);
  expect(stops).toEqual(["1 #one", "2 #five", "3 #z", "4 #y"]);
});

test("the walk that starts over meets a positive tabindex first too", async ({ page }) => {
  await open(page, "/keyboard/trap/appended");
  await page.evaluate(() =>
    document
      .querySelector("#early")
      ?.parentElement?.insertAdjacentHTML("afterbegin", '<a id="first" href="/">Forside</a> '),
  );
  const { stops, walk } = await walkOn(page);
  expect(walk.events).toEqual([{ kind: "restarted", after: 1 }]);
  expect(stops).toEqual([
    "0 #accept",
    "1 #reject",
    "2 #early",
    "3 #first",
    "4 #accept",
    "5 #reject",
  ]);
});

// The mark the walk starts from keeps focus when Tab is canceled.
test("a page that cancels every Tab keeps no trace of the mark the walk starts from", async ({
  page,
}) => {
  await open(page, "/keyboard/positive-tabindex/early");
  const elements = await page.evaluate(() => {
    addEventListener("keydown", (event) => event.key === "Tab" && event.preventDefault(), true);
    return document.querySelectorAll("*").length;
  });
  const stopped: unknown = await walkPage(page, "/fixture").catch((error) => error);
  expect(stopped).toBeInstanceOf(RunError);
  expect((stopped as RunError).message).toContain("saw 0 stops");
  expect((stopped as RunError).message).not.toContain("span");
  expect(await page.evaluate(() => document.querySelectorAll("*").length)).toBe(elements);
});

test("an image map area, a summary and a link around a floated image all render a box", async ({
  page,
}) => {
  await open(page, "/keyboard/invisible-stop/pass");
  const { walk } = await walkOn(page);
  const boxed = walk.stops.map((stop) => [stop.target, stop.box !== null]);
  expect(boxed).toEqual([
    ["body > a", true],
    ["#north", true],
    ["#south", true],
    ["#more", true],
    ["#logo", true],
  ]);
  // The circle's box is its bounding square on the image.
  const south = walk.stops.find((stop) => stop.target === "#south");
  expect([south?.box?.width, south?.box?.height]).toEqual([80, 80]);
});

test("an area that starts past its image's width renders no box", async ({ page }) => {
  await open(page, "/keyboard/order/pass");
  // Natural-pixel coords on an image shown at 200 x 100: the area lies outside it.
  await page.evaluate(() => {
    document
      .querySelector("main")
      ?.insertAdjacentHTML(
        "beforeend",
        '<img src="data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'200\' height=\'100\'/%3E" width="200" height="100" usemap="#far" alt="Kart"><map name="far"><area id="far-east" href="/ost" shape="rect" coords="300,0,400,100" alt="Ost"></map>',
      );
  });
  const { walk } = await walkOn(page);
  const east = walk.stops.find((stop) => stop.target === "#far-east");
  expect(east?.box).toBeNull();
  const found = (await checkKeyboard(page, ctx())).filter((one) => one.target === "#far-east");
  expect(found.map((one) => one.rule)).toEqual(["keyboard/invisible-stop"]);
});

test("a fixed or sticky stop is not compared for order", async ({ page }) => {
  await open(page, "/keyboard/order/pass");
  // A chat button pinned to the top left, last in the source.
  await page.evaluate(() => {
    document.body.insertAdjacentHTML(
      "beforeend",
      '<div style="position: fixed; top: 0; left: 0"><a id="chat" href="/chat">Chat</a></div>',
    );
  });
  const { walk } = await walkOn(page);
  expect(walk.stops.at(-1)?.target).toBe("#chat");
  expect(walk.stops.at(-1)?.fixed).toBe(true);
  expect(await checkKeyboard(page, ctx())).toEqual([]);
});

test("the order rule reads a right-to-left page from the right", async ({ page }) => {
  await open(page, "/keyboard/order/rtl");
  const { walk } = await walkOn(page);
  expect(walk.rtl).toBe(true);
  expect(await checkKeyboard(page, ctx())).toEqual([]);
});

test("a skip link whose Enter is canceled sends the next Tab to a stop before its target", async ({
  page,
}) => {
  const findings = await findingsOn(page, "/keyboard/skip-link/cancel");
  expect(findings.map((found) => [found.rule, found.target])).toEqual([
    ["keyboard/skip-link", "#skip"],
  ]);
  expect(findings[0]?.message).toContain(
    "the next Tab lands on body > nav > a:nth-of-type(1), which comes before #main",
  );
});

test("the skip-link probe puts back the URL, the scroll and focus, and a hash router draws no route", async ({
  page,
}) => {
  await open(page, "/keyboard/skip-link/router");
  expect(await checkKeyboard(page, ctx())).toEqual([]);
  expect(new URL(page.url()).hash).toBe("");
  expect(
    await page.evaluate(() => [
      Reflect.get(globalThis, "routed"),
      scrollY,
      document.activeElement === document.body,
    ]),
  ).toEqual([0, 0, true]);
  await assertOnRoute(page, "/keyboard/skip-link/router", "keyboard");
});

// "#" is no target, "#/" and "#!/" are hash routes, and "#top" is the top of
// the page in HTML when no element has that id: none of them is a skip link, so
// no route of a hash router is flagged for its first link.
for (const href of ["#", "#/", "#!/om", "#top"]) {
  test(`a first stop that links to ${href} is no skip link`, async ({ page }) => {
    await open(page, "/keyboard/skip-link/router");
    await page.evaluate((to) => {
      document.querySelector("#skip")?.remove();
      document.querySelector("nav a")?.setAttribute("href", to);
    }, href);
    expect(await checkKeyboard(page, ctx())).toEqual([]);
    expect(await page.evaluate(() => Reflect.get(globalThis, "routed"))).toBe(0);
  });
}

test("a first stop that links to #Top is no broken skip link: HTML reads it as the top of the page", async ({
  page,
}) => {
  expect(await findingsOn(page, "/keyboard/skip-link/top")).toEqual([]);
});

// The new page has no helpers, so no walk follows. Without a reload, layout
// would run without them and throw, and the finding would be lost.
test("a skip link that loads the same path again keeps its finding and asks for a reload", async ({
  page,
}) => {
  await open(page, "/keyboard/skip-link/reload");
  const context = ctx();
  const findings = await checkKeyboard(page, context);
  expect(findings.map((found) => [found.rule, found.target])).toEqual([
    ["keyboard/skip-link", "#skip"],
  ]);
  expect(context.changedPage).toBe(true);
  expect(context.resized?.after).toBe(context.resized?.before);
  expect(context.resized).toBeDefined();
});

test("after a skip link that loads the same path again, the walks left run on a new load", async ({
  page,
}) => {
  const passes = new Set<string>();
  page.on("console", (line) => passes.add(line.text()));
  await page.addInitScript(() => {
    addEventListener("keydown", () => {
      const forced = matchMedia("(forced-colors: active)").matches;
      console.log(`${innerWidth} px${forced ? ", forced colors" : ""}`);
    });
  });
  await open(page, "/keyboard/skip-link/reload");
  const { context } = reloading(page, "/keyboard/skip-link/reload");
  context.where = "/keyboard/skip-link/reload";
  const findings = await checkKeyboard(page, context);
  expect(findings.map((found) => [found.rule, found.target])).toEqual([
    ["keyboard/skip-link", "#skip"],
  ]);
  expect([...passes].sort()).toEqual(["1280 px", "1280 px, forced colors", "320 px"]);
});

test("the skip-link probe puts the scroll back after Enter scrolled to the target", async ({
  page,
}) => {
  await open(page, "/keyboard/skip-link/pass");
  expect(await checkKeyboard(page, ctx())).toEqual([]);
  expect(await page.evaluate(() => [location.hash, scrollY])).toEqual(["", 0]);
});

test("the skip-link probe runs in the primary theme only", async ({ page }) => {
  await open(page, "/keyboard/skip-link/fail");
  expect(await checkKeyboard(page, { ...ctx(), primary: false })).toEqual([]);
});

// Stress test A4: replaceState puts the URL back but not :target, so the
// menu stays open. Compared with the count at the start, the route would fail
// as suite/not-ready; the group asks for a reload instead.
test("a skip link that opens a :target menu passes and marks the page changed", async ({
  page,
}) => {
  await page.goto("/keyboard/skip-link/target-menu");
  const stops = await waitUntilReady(page);
  await installPageHelpers(page);
  const context = ctx();
  expect(await checkKeyboard(page, context)).toEqual([]);
  expect(context.changedPage).toBe(true);
  expect(new URL(page.url()).hash).toBe("");
  expect(await stopsNow(page)).toBe(stops + 2);
});

test("a skip link that leaves the page is a finding, and the URL check names where it went", async ({
  page,
}) => {
  const findings = await findingsOn(page, "/keyboard/skip-link/navigate");
  expect(findings.map((found) => [found.rule, found.target])).toEqual([
    ["keyboard/skip-link", "#skip"],
  ]);
  expect(findings[0]?.message).toMatch(/^This skip link leaves the page/);
  await expect(assertOnRoute(page, "/keyboard/skip-link/navigate", "keyboard")).rejects.toThrow(
    "ward-a11y: /keyboard/skip-link/navigate ended on / while the keyboard check ran.",
  );
});

test("a skip link that a base element sends to another path is a finding, and the route stays on its URL", async ({
  page,
}) => {
  const findings = await findingsOn(page, "/keyboard/skip-link/base");
  expect(findings.map((found) => [found.rule, found.target])).toEqual([
    ["keyboard/skip-link", "#skip"],
  ]);
  expect(findings[0]?.message).toMatch(/A <base href> element/);
  await assertOnRoute(page, "/keyboard/skip-link/base", "keyboard");
});

test("a trap at 1280 px and at 320 px is one finding that names both widths", async ({ page }) => {
  await open(page, "/keyboard/trap/fail");
  const findings = await checkKeyboard(page, ctx());
  expect(findings.map((found) => [found.rule, found.target])).toEqual([
    ["keyboard/trap", "#editor"],
  ]);
  expect(findings[0]?.message).toMatch(/ \(at 1280 px and at 320 px\)$/);
});

test("fixed content that covers a stop at 320 px only is a finding that names that width", async ({
  page,
}) => {
  await open(page, "/focus/not-visible/pass");
  // A bar that shows on narrow screens only, over the top of the page.
  await page.evaluate(() => {
    document.head.insertAdjacentHTML(
      "beforeend",
      "<style>#bar { display: none; position: fixed; inset: 0 0 auto 0; height: 200px; background: #000; } @media (max-width: 767px) { #bar { display: block; } }</style>",
    );
    document.body.insertAdjacentHTML("beforeend", '<div id="bar">Meny</div>');
  });
  const findings = await checkKeyboard(page, ctx());
  expect(findings.map((found) => [found.rule, found.target])).toEqual([
    ["focus/obscured", "#save"],
    ["focus/obscured", "#guide"],
  ]);
  for (const found of findings) expect(found.message).toMatch(/ \(at 320 px\)$/);
  // The walk at 320 px runs in the primary theme only, and the size is back.
  expect(await checkKeyboard(page, { ...ctx(), primary: false })).toEqual([]);
  expect(page.viewportSize()).toEqual({ width: 1280, height: 720 });
});

test("the walk puts back the scroll of every box it scrolled, in a shadow root too", async ({
  page,
}) => {
  await open(page, "/keyboard/order/pass");
  await page.evaluate(() => {
    const links = Array.from({ length: 30 }, (_, i) => `<a href="#k${i}">Kategori ${i}</a>`);
    const row = (id: string): string =>
      `<nav id="${id}" aria-label="${id}" style="overflow-x: auto; white-space: nowrap; width: 300px">${links.join(" ")}</nav>`;
    const main = document.querySelector("main");
    main?.insertAdjacentHTML("beforeend", `${row("moved")}${row("still")}<div id="host"></div>`);
    const root = document.querySelector("#host")?.attachShadow({ mode: "open" });
    if (root) root.innerHTML = row("inner");
    document.querySelector("#moved")?.scrollTo(40, 0);
  });
  await walkPage(page, "/fixture");
  const left = await page.evaluate(() => [
    document.querySelector("#moved")?.scrollLeft,
    document.querySelector("#still")?.scrollLeft,
    document.querySelector("#host")?.shadowRoot?.querySelector("#inner")?.scrollLeft,
  ]);
  expect(left).toEqual([40, 0, 0]);
});
