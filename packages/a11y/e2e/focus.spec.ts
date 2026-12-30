import { expect, type Page, test } from "@playwright/test";
import {
  CHANGED_MIN,
  compareHook,
  countAround,
  forcedColorsHeld,
  forcedColorsHook,
  insideBand,
  MARGIN,
  withForcedColors,
} from "../src/checks/focus.ts";
import { checkKeyboard, obscuredHook, walkPage } from "../src/checks/keyboard.ts";
import type { CheckContext } from "../src/checks/types.ts";
import { installPageHelpers } from "../src/inpage.ts";
import type { Finding } from "../src/rules.ts";
import { addCyclingSheet } from "./sheet.ts";

const ctx = (): CheckContext => ({ where: "/fixture", lang: "nb", theme: "dark", primary: true });

async function open(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await installPageHelpers(page);
}

async function rulesOn(page: Page, path: string): Promise<string[]> {
  await open(page, path);
  return [...new Set((await checkKeyboard(page, ctx())).map((found) => found.rule))];
}

// The forced-colors compare alone, on every stop of the page.
async function comparedForced(page: Page): Promise<string[]> {
  const { findings } = await withForcedColors(page, () =>
    walkPage(page, "/fixture", [forcedColorsHook("/fixture")]),
  );
  return findings.map((found: Finding) => `${found.rule} ${found.target}`);
}

// The compare alone, on every stop of the page, as "rule target".
async function compared(page: Page): Promise<string[]> {
  const { findings } = await walkPage(page, "/fixture", [compareHook("/fixture")]);
  return findings.map((found: Finding) => `${found.rule} ${found.target}`);
}

// Adds markup at the end of main.
const addToMain = (page: Page, html: string): Promise<void> =>
  page.evaluate((markup) => {
    document.querySelector("main")?.insertAdjacentHTML("beforeend", markup);
  }, html);

const link = (id: string): string => `<a id="${id}" href="#${id}">${id}</a>`;

// A textarea and a contenteditable with no focus style, at the end of main.
async function addTextAreas(page: Page): Promise<void> {
  await addToMain(
    page,
    '<p><textarea id="note" aria-label="Notat" style="outline: none">Tekst</textarea></p><div id="draft" contenteditable="true" role="textbox" aria-label="Utkast" style="outline: none">Utkast</div>',
  );
}

const RULES_HERE = [
  "focus/not-visible",
  "focus/faint",
  "focus/caret-only",
  "focus/forced-colors",
  "focus/obscured",
  "focus/partly-obscured",
];

for (const rule of RULES_HERE) {
  test(`${rule}: the failing page fails with exactly this rule`, async ({ page }) => {
    expect(await rulesOn(page, `/${rule}/fail`)).toEqual([rule]);
  });

  test(`${rule}: the passing page is clean`, async ({ page }) => {
    expect(await rulesOn(page, `/${rule}/pass`)).toEqual([]);
  });
}

test("a button with no focus style is WCAG 2.4.7, named by its role", async ({ page }) => {
  await open(page, "/focus/not-visible/fail");
  const findings = await checkKeyboard(page, ctx());
  expect(findings.map((found) => [found.rule, found.label, found.criterion, found.target])).toEqual(
    [["focus/not-visible", "wcag", "2.4.7", "#save"]],
  );
  expect(findings[0]?.message).toMatch(
    /^This button changes nothing on the page when it takes focus/,
  );
});

test("a ring too faint for the threshold is focus/faint, because the exact compare sees it", async ({
  page,
}) => {
  await open(page, "/focus/faint/fail");
  const findings = await checkKeyboard(page, ctx());
  expect(findings.map((found) => [found.rule, found.label, found.target])).toEqual([
    ["focus/faint", "house", "#save"],
  ]);
  expect(findings[0]?.message).toContain("no change within 32 px of it stands out");
});

test("a ring 40 px away is focus/faint, and one 20 px away passes on the wide margin", async ({
  page,
}) => {
  await open(page, "/focus/faint/far");
  expect(await compared(page)).toEqual(["focus/faint #save"]);
  await open(page, "/focus/faint/pass");
  expect(await compared(page)).toEqual([]);
});

// The stop is read with its transition at the start, and a capture shows it at
// the end.
test("a link that slides in when it takes focus is compared where it ends up", async ({ page }) => {
  expect(await rulesOn(page, "/focus/faint/slides")).toEqual([]);
});

test("a ring on the label of a hidden checkbox is seen past the 8 px margin", async ({ page }) => {
  await open(page, "/focus/faint/label");
  // A sliver of the ring, and too little of it: not 0, which the wide margin
  // was once kept for.
  await page.locator("#news").focus();
  const box = await page.locator("#news").boundingBox();
  const near = await countAround(page, true, box as NonNullable<typeof box>, MARGIN);
  expect(near).toBeGreaterThan(0);
  expect(near).toBeLessThan(CHANGED_MIN);
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  expect(await compared(page)).toEqual([]);
});

test("a dialog that focuses its own container at load is not compared there, and its button is", async ({
  page,
}) => {
  await open(page, "/focus/not-visible/container");
  expect(await rulesOn(page, "/focus/not-visible/container")).toEqual([]);
  await open(page, "/focus/not-visible/container");
  await page.addStyleTag({ content: "#close:focus { outline: none }" });
  // The walk starts over after the dialog, so it meets the button twice.
  expect([...new Set(await compared(page))]).toEqual(["focus/not-visible #close"]);
});

for (const control of ["draft", "send"]) {
  test(`#${control} is compared when a dialog focuses it at load, though it has no tabindex`, async ({
    page,
  }) => {
    await open(page, `/focus/not-visible/at-load?focus=${control}`);
    expect((await compared(page)).sort()).toEqual([
      "focus/caret-only #draft",
      "focus/not-visible #send",
    ]);
  });
}

test("a textarea and a contenteditable with no focus style are caret-only, never not-visible", async ({
  page,
}) => {
  await open(page, "/focus/caret-only/fail");
  await addTextAreas(page);
  expect(await compared(page)).toEqual([
    "focus/caret-only #q",
    "focus/caret-only #mail",
    "focus/caret-only #count",
    "focus/caret-only #name",
    "focus/caret-only #note",
    "focus/caret-only #draft",
  ]);
});

test("the compare puts back focus, the selection of a filled field and the scroll", async ({
  page,
}) => {
  await open(page, "/focus/caret-only/fail");
  // The fields lie far down, so the walk scrolls to them and every clip is
  // taken on a scrolled page.
  await page.evaluate(() => {
    document.querySelector("h1")?.style.setProperty("margin-bottom", "2000px");
    document.body.style.minHeight = "4000px";
    scrollTo(0, 300);
  });
  const seen: (string | number | null)[][] = [];
  const found: string[] = [];
  await walkPage(page, "/fixture", [
    async (one, stop) => {
      const read = () =>
        one.evaluate(() => {
          const field = document.activeElement as HTMLInputElement;
          return [field.id, field.selectionStart, field.selectionEnd, scrollY];
        });
      const before = await read();
      const out = await compareHook("/fixture")(one, stop);
      seen.push(before, await read());
      found.push(...out.map((finding) => `${finding.rule} ${finding.target}`));
      return out;
    },
  ]);
  // Tab selected the text field's text; the compare collapsed it and put it
  // back. The email and number fields have no selection to read.
  expect(seen.map((row) => row.slice(0, 3))).toEqual([
    ["q", 0, 4],
    ["q", 0, 4],
    ["mail", null, null],
    ["mail", null, null],
    ["count", null, null],
    ["count", null, null],
    ["name", 0, 0],
    ["name", 0, 0],
  ]);
  for (let at = 0; at < seen.length; at += 2) {
    expect(seen[at]?.[3]).toBeGreaterThan(300);
    expect(seen[at + 1]?.[3]).toBe(seen[at]?.[3]);
  }
  expect(found).toEqual([
    "focus/caret-only #q",
    "focus/caret-only #mail",
    "focus/caret-only #count",
    "focus/caret-only #name",
  ]);
  expect(await page.evaluate(() => scrollY)).toBe(300);
});

test("an element at the edge of the viewport or partly outside it is compared in a clip cut to the viewport", async ({
  page,
}) => {
  await open(page, "/focus/not-visible/edge");
  const { walk, findings } = await walkPage(page, "/fixture", [compareHook("/fixture")]);
  expect(findings).toEqual([]);
  const half = walk.stops.find((stop) => stop.target === "#half");
  // The button runs past the right edge, and the page cannot scroll there.
  expect((half?.box?.x ?? 0) + (half?.box?.width ?? 0)).toBeGreaterThan(1280);
  expect(walk.stops.map((stop) => stop.target)).toContain("#corner");
});

test("a stop the walk meets twice is compared twice and reported once", async ({ page }) => {
  await open(page, "/focus/not-visible/fail");
  // Escape hides the sheet, so the walk starts over from the top and meets
  // the button again.
  await addCyclingSheet(page);
  const { walk } = await walkPage(page, "/fixture");
  expect(walk.stops.filter((stop) => stop.target === "#save")).toHaveLength(2);
  // Escape hid the sheet; the group's walk starts with it open again.
  await page.evaluate(() => {
    const sheet = document.querySelector<HTMLElement>("#sheet");
    if (sheet) sheet.hidden = false;
  });
  const findings = await checkKeyboard(page, ctx());
  expect(
    findings.filter((found) => found.rule === "focus/not-visible").map((f) => f.target),
  ).toEqual(["#save"]);
});

// Stress test B1: host.blur() blurs the inner button and host.focus() gives
// focus to nothing, so every capture after the first pair saw <body>.
test("inside an open shadow root the compare blurs and refocuses the focused element, not its host", async ({
  page,
}) => {
  await open(page, "/focus/not-visible/shadow");
  // The ring sits 20 px out: 0 pixels at 8 px and 620 at 32 px in my probe.
  expect(await compared(page)).toEqual([]);
  const after: unknown[] = [];
  await walkPage(page, "/fixture", [
    async (one, stop) => {
      const found = await compareHook("/fixture")(one, stop);
      after.push(
        await one.evaluate(() => [
          document.activeElement?.id ?? null,
          document.activeElement?.shadowRoot?.activeElement?.id ?? null,
        ]),
      );
      return found;
    },
  ]);
  expect(after).toEqual([["ring", "inner"]]);
});

// Stress test B3: an email or number field's selection cannot be collapsed,
// and its highlight changed 1500 and 660 pixels in my probe.
test("a filled email or number field is caret-only: its content box is left out of the count", async ({
  page,
}) => {
  await open(page, "/focus/caret-only/fail");
  expect(await compared(page)).toEqual([
    "focus/caret-only #q",
    "focus/caret-only #mail",
    "focus/caret-only #count",
    "focus/caret-only #name",
  ]);
});

// Stress test B8: the compare's blur would run the page's blur handler, and
// the error line it draws would count as the field's focus style. The second
// read runs the handler, and takes the blurred capture first, so the line is
// in both captures.
test("a field that draws an error line on blur is still caret-only, though the second read draws it", async ({
  page,
}) => {
  await open(page, "/focus/caret-only/fail");
  const lines: number[] = [];
  const found: string[] = [];
  await walkPage(page, "/fixture", [
    async (one, stop) => {
      const out = await compareHook("/fixture")(one, stop);
      if (stop.target === "#name") {
        found.push(...out.map((finding) => finding.rule));
        lines.push(await one.evaluate(() => document.querySelectorAll(".error").length));
      }
      return out;
    },
  ]);
  expect(found).toEqual(["focus/caret-only"]);
  expect(lines).toEqual([1]);
});

test("the first read keeps blur and focus from the page: a field that shows focus never runs its blur handler", async ({
  page,
}) => {
  await open(page, "/focus/not-visible/guarded");
  const blurs: unknown[] = [];
  await walkPage(page, "/fixture", [
    async (one, stop) => {
      const found = await compareHook("/fixture")(one, stop);
      blurs.push(found.length, await one.evaluate(() => Reflect.get(globalThis, "blurs")));
      return found;
    },
  ]);
  expect(blurs).toEqual([0, 0]);
});

test("a ring a script adds on focus and removes on blur is a focus style, with and without forced colors", async ({
  page,
}) => {
  await open(page, "/focus/not-visible/delegated");
  expect(await compared(page)).toEqual([]);
  await open(page, "/focus/not-visible/delegated");
  expect(await comparedForced(page)).toEqual([]);
});

test("listeners on focus and blur that draw nothing leave the button focus/not-visible", async ({
  page,
}) => {
  await open(page, "/focus/not-visible/invisible");
  expect(await compared(page)).toEqual(["focus/not-visible #js"]);
});

// The lines the run wrote to the log while run ran.
async function logged(run: () => Promise<void>): Promise<string[]> {
  const lines: string[] = [];
  const log = console.log;
  console.log = (line: unknown) => lines.push(String(line));
  try {
    await run();
  } finally {
    console.log = log;
  }
  return lines;
}

for (const [name, path, target] of [
  ["removes the focused element", "removes", "#gone"],
  ["moves focus elsewhere", "moves", "#held"],
  ["moves focus to a neighbor at once", "hands-over", "#held"],
] as const) {
  test(`a page that ${name} on blur gets no finding, one log line and a changed page`, async ({
    page,
  }) => {
    await open(page, `/focus/not-visible/${path}`);
    let lost = 0;
    const found: Finding[] = [];
    let stops: string[] = [];
    const lines = await logged(async () => {
      const { walk, findings } = await walkPage(page, "/fixture", [
        compareHook("/fixture", () => lost++),
      ]);
      stops = walk.stops.map((stop) => stop.target);
      found.push(...findings);
    });
    expect(found).toEqual([]);
    expect(stops).toEqual([target, "#after"]);
    expect(lost).toBe(1);
    expect(lines).toEqual([
      `ward-a11y: on /fixture, the page moved focus or hid the element when ${target} was blurred, or it could not take focus back, so its focus style was not read.`,
    ]);
  });
}

// A focus scope (React Aria's) gives focus back in the next frame, ring and
// all, before the blurred capture is taken.
test("a dialog that takes focus back gets no finding, one log line per stop and a changed page", async ({
  page,
}) => {
  await open(page, "/focus/not-visible/dialog");
  let lost = 0;
  const found: Finding[] = [];
  let stops: string[] = [];
  const lines = await logged(async () => {
    const { walk, findings } = await walkPage(page, "/fixture", [
      compareHook("/fixture", () => lost++),
    ]);
    stops = walk.stops.map((stop) => stop.target);
    found.push(...findings);
  });
  expect(found).toEqual([]);
  expect(stops).toEqual(["#save", "#cancel", "#save", "#cancel"]);
  expect(lost).toBe(stops.length);
  expect(lines).toEqual(
    stops.map(
      (target) =>
        `ward-a11y: on /fixture, the page moved focus or hid the element when ${target} was blurred, or it could not take focus back, so its focus style was not read.`,
    ),
  );
});

test("the keyboard group marks the page changed when a blur took focus away", async ({ page }) => {
  await open(page, "/focus/not-visible/removes");
  const context: CheckContext = { ...ctx(), primary: false };
  await logged(async () => {
    expect(await checkKeyboard(page, context)).toEqual([]);
  });
  expect(context.changedPage).toBe(true);
});

test("a field that selects its own text on focus and has no focus style is caret-only", async ({
  page,
}) => {
  await open(page, "/focus/not-visible/selects");
  expect(await compared(page)).toEqual(["focus/caret-only #code", "focus/caret-only #mail"]);
});

// Stress test B9: the count came from the 32 px capture.
test("a count taken at the wide margin names that margin", async ({ page }) => {
  await open(page, "/focus/faint/dot");
  const { findings } = await walkPage(page, "/fixture", [compareHook("/fixture")]);
  expect(findings.map((found) => [found.rule, found.target])).toEqual([["focus/faint", "#save"]]);
  expect(findings[0]?.message).toMatch(
    /^When this button takes focus, only \d+ pixels? within 32 px of it changes?,/,
  );
});

test("a ring made of box-shadow passes the compare and vanishes in forced colors", async ({
  page,
}) => {
  await open(page, "/focus/forced-colors/fail");
  expect(await compared(page)).toEqual([]);
  const findings = await checkKeyboard(page, ctx());
  expect(findings.map((found) => [found.rule, found.label, found.target])).toEqual([
    ["focus/forced-colors", "house", "#save"],
  ]);
  expect(findings[0]?.message).toMatch(
    /^In forced colors, no change within 32 px of it stands out outside its own border when this button takes focus/,
  );
});

test("a background change shows only on the element's own border band, which is left out", async ({
  page,
}) => {
  await open(page, "/focus/forced-colors/background");
  expect(await comparedForced(page)).toEqual(["focus/forced-colors #save"]);
});

test("forced-colors checks run in the primary theme only", async ({ page }) => {
  await open(page, "/focus/forced-colors/fail");
  expect(await checkKeyboard(page, { ...ctx(), primary: false })).toEqual([]);
});

test("a text field in forced colors shows its caret, so it is caret-only there too, never forced-colors", async ({
  page,
}) => {
  await open(page, "/focus/caret-only/fail");
  await addTextAreas(page);
  expect(await comparedForced(page)).toEqual([
    "focus/caret-only #q",
    "focus/caret-only #mail",
    "focus/caret-only #count",
    "focus/caret-only #name",
    "focus/caret-only #note",
    "focus/caret-only #draft",
  ]);
});

test("a field that is caret-only with and without forced colors is one finding that names both", async ({
  page,
}) => {
  await open(page, "/focus/caret-only/fail");
  const findings = await checkKeyboard(page, ctx());
  expect(findings.map((found) => [found.rule, found.target])).toEqual([
    ["focus/caret-only", "#q"],
    ["focus/caret-only", "#mail"],
    ["focus/caret-only", "#count"],
    ["focus/caret-only", "#name"],
  ]);
  for (const found of findings) {
    expect(found.message).toMatch(/^With the caret hidden, .* \(with and without forced colors\)$/);
  }
});

test("a tall fullPage screenshot drops forced colors, and the next capture puts them back first", async ({
  page,
}) => {
  await open(page, "/focus/forced-colors/pass");
  await page.evaluate(() => {
    document.body.style.minHeight = "3000px";
  });
  await withForcedColors(page, async () => {
    expect(await forcedColorsHeld(page)).toBe(true);
    await page.screenshot({ fullPage: true });
    // matchMedia still says active, and the page paints its own colors.
    expect(await page.evaluate(() => matchMedia("(forced-colors: active)").matches)).toBe(true);
    expect(await forcedColorsHeld(page)).toBe(false);
    await page.keyboard.press("Tab");
    await countAround(page, true, { x: 0, y: 0, width: 100, height: 40 }, 8);
    expect(await forcedColorsHeld(page)).toBe(true);
  });
});

test("withForcedColors turns forced colors off and takes the sentinel out, also when the run throws", async ({
  page,
}) => {
  await open(page, "/focus/forced-colors/pass");
  const failure = await withForcedColors(page, async () => {
    await forcedColorsHeld(page);
    throw new Error("boom");
  }).catch((error: Error) => error.message);
  expect(failure).toBe("boom");
  expect(
    await page.evaluate(() => [
      matchMedia("(forced-colors: active)").matches,
      document.getElementById("__ward-a11y-sentinel"),
    ]),
  ).toEqual([false, null]);
});

test("Chromium's own ring on a button lies on its border band, so an element that draws an outline keeps its band", async ({
  page,
}) => {
  await open(page, "/focus/forced-colors/pass");
  const counts = await withForcedColors(page, async () => {
    await page.focus("#plain");
    const box = await page.evaluate(() => {
      const rect = document.activeElement?.getBoundingClientRect();
      return {
        x: rect?.x ?? 0,
        y: rect?.y ?? 0,
        width: rect?.width ?? 0,
        height: rect?.height ?? 0,
      };
    });
    // The button's border is 2 px wide on every side.
    const band = { outer: box, inner: insideBand(box, [2, 2, 2, 2]) };
    return [await countAround(page, true, box, 8), await countAround(page, true, box, 8, [band])];
  });
  expect(counts[0]).toBeGreaterThanOrEqual(30);
  expect(counts[1]).toBe(0);
  expect(await comparedForced(page)).toEqual([]);
});

// Stress test B6: forced-color-adjust is inherited, so without its own value
// the sentinel kept rgb(1, 2, 3) on this page, and every capture threw.
test("a page that opts its root out of forced colors is judged as it paints, and no capture throws", async ({
  page,
}) => {
  await open(page, "/focus/forced-colors/fail");
  await page.evaluate(() => {
    document.head.insertAdjacentHTML(
      "beforeend",
      "<style>:root { forced-color-adjust: none; } #bare:focus { outline: none; }</style>",
    );
    document
      .querySelector("main")
      ?.insertAdjacentHTML("beforeend", '<p><button id="bare" type="button">Avbryt</button></p>');
  });
  // The opt-out keeps the box-shadow ring (482 pixels in my probe); a button
  // with no focus style changes nothing.
  expect(await comparedForced(page)).toEqual(["focus/forced-colors #bare"]);
});

// An !important rule beats an inline style without it, and the sentinel kept
// its author color, so every primary route became a run error.
test("a page that opts every element out with !important gets no run error", async ({ page }) => {
  await open(page, "/focus/forced-colors/fail");
  await page.evaluate(() => {
    document.head.insertAdjacentHTML(
      "beforeend",
      "<style>* { forced-color-adjust: none !important; }</style>",
    );
  });
  expect(await comparedForced(page)).toEqual([]);
});

// An !important color on every element would also repaint the sentinel, and
// it would then read as forced colors holding when they do not.
test("a page that colors every element with !important cannot fool the sentinel", async ({
  page,
}) => {
  await open(page, "/focus/forced-colors/pass");
  await page.evaluate(() => {
    document.head.insertAdjacentHTML("beforeend", "<style>* { color: #ddd !important; }</style>");
  });
  expect(await forcedColorsHeld(page)).toBe(false);
});

// 43: the band counts when the element draws an outline, so the message may
// not say it was left out.
test("a forced-colors finding on an element with an outline does not name its border", async ({
  page,
}) => {
  await open(page, "/focus/forced-colors/fail");
  await page.evaluate(() => {
    document.head.insertAdjacentHTML(
      "beforeend",
      "<style>#save:focus-visible { outline: 2px solid; outline-offset: 100px; box-shadow: none; }</style>",
    );
  });
  const { findings } = await withForcedColors(page, () =>
    walkPage(page, "/fixture", [forcedColorsHook("/fixture")]),
  );
  expect(findings.map((found) => found.message)).toEqual([
    "In forced colors, no change within 32 px of it stands out when this button takes focus, so focus does not show in a high contrast theme. A box-shadow or a background change disappears there; add an outline, which forced colors keep.",
  ]);
});

test("a capture in forced colors throws when the sentinel shows they did not hold", async ({
  page,
}) => {
  await open(page, "/focus/forced-colors/pass");
  const failure = await withForcedColors(page, async () => {
    expect(await forcedColorsHeld(page)).toBe(true);
    await page.evaluate(() =>
      document
        .getElementById("__ward-a11y-sentinel")
        ?.style.setProperty("forced-color-adjust", "none"),
    );
    await page.keyboard.press("Tab");
    return countAround(page, true, { x: 0, y: 0, width: 100, height: 40 }, 8);
  }).catch((error: Error) => error.message);
  expect(failure).toMatch(/forced colors did not hold for a capture/);
});

test("a link under a solid cookie banner is WCAG 2.4.11, named with the banner, and the compare leaves it alone", async ({
  page,
}) => {
  await open(page, "/focus/obscured/fail");
  const findings = await checkKeyboard(page, ctx());
  expect(findings.map((found) => [found.rule, found.label, found.criterion, found.target])).toEqual(
    [["focus/obscured", "wcag", "2.4.11", "#first"]],
  );
  expect(findings[0]?.message).toMatch(
    /^This link is hidden behind #cookies, which is fixed or sticky, when it has focus: all 9 points/,
  );
});

test("a link under a see-through banner is the house rule", async ({ page }) => {
  await open(page, "/focus/partly-obscured/fail");
  const findings = await checkKeyboard(page, ctx());
  expect(findings.map((found) => [found.rule, found.label, found.target])).toEqual([
    ["focus/partly-obscured", "house", "#first"],
  ]);
  expect(findings[0]?.message).toContain(
    "all 9 points of it are under a layer with no solid background color",
  );
});

test("a solid bar over half a button is partly-obscured, with the points it covers", async ({
  page,
}) => {
  await open(page, "/focus/not-visible/pass");
  await page.evaluate(() => {
    const rect = document.querySelector("#save")?.getBoundingClientRect();
    if (!rect) return;
    const bar = document.createElement("div");
    bar.id = "bar";
    bar.style.cssText = `position: fixed; left: 0; right: 0; top: 0; height: ${rect.top + rect.height / 2 + 1}px; background: #000`;
    document.body.append(bar);
  });
  const { findings } = await walkPage(page, "/fixture", [obscuredHook("/fixture")]);
  expect(findings.map((found) => [found.rule, found.target])).toEqual([
    ["focus/partly-obscured", "#save"],
  ]);
  expect(findings[0]?.message).toContain("6 of 9 points of it are covered");
});

// Stress test B5: an image alone never earns the WCAG label, since a fade
// lets most of the element show.
test("the opaque rule: a background color with alpha 1 up to the fixed or sticky box, with nothing faded, and never an image alone", async ({
  page,
}) => {
  const kinds = ["solid", "see-through", "image", "fade", "blur", "faded", "ancestor", "clear"];
  const read: string[] = [];
  for (const kind of kinds) {
    for (const target of ["#under-sticky", "#under-fixed"]) {
      await open(page, "/focus/obscured/variants");
      const cover = await page.evaluate(
        ({ kind, target }) => {
          document.body.dataset.v = kind;
          scrollTo(0, 400);
          document.querySelector<HTMLElement>(target)?.focus({ preventScroll: true });
          return globalThis.__wardA11y.coverOf();
        },
        { kind, target },
      );
      read.push(`${kind} ${target} ${cover.covered} ${cover.opaque}`);
    }
  }
  expect(read).toEqual([
    "solid #under-sticky 9 true",
    "solid #under-fixed 9 true",
    "see-through #under-sticky 9 false",
    "see-through #under-fixed 9 false",
    "image #under-sticky 9 false",
    "image #under-fixed 9 false",
    "fade #under-sticky 9 false",
    "fade #under-fixed 9 false",
    "blur #under-sticky 9 false",
    "blur #under-fixed 9 false",
    "faded #under-sticky 9 false",
    "faded #under-fixed 9 false",
    "ancestor #under-sticky 9 true",
    "ancestor #under-fixed 9 true",
    "clear #under-sticky 9 false",
    "clear #under-fixed 9 false",
  ]);
});

test("a forward walk never leaves a stop under a sticky header: Chromium scrolls the next stop up from below", async ({
  page,
}) => {
  await open(page, "/focus/obscured/pass");
  await page.evaluate(() => {
    document.querySelector("#cookies")?.remove();
    document.body.insertAdjacentHTML(
      "afterbegin",
      '<header style="position: sticky; top: 0; height: 100px; background: #d0d4dc">Toppen</header>',
    );
    const main = document.querySelector("main");
    for (let n = 1; n <= 30; n++) {
      main?.insertAdjacentHTML(
        "beforeend",
        `<p style="margin: 0; height: 60px"><a href="/${n}">Lenke ${n}</a></p>`,
      );
    }
  });
  const { walk, findings } = await walkPage(page, "/fixture", [obscuredHook("/fixture")]);
  expect(walk.stops.length).toBe(32);
  expect(findings).toEqual([]);
});

// Stress test B1: the points are the inner button's, and the hit test leaves
// out the host, which elementFromPoint returns for a point inside the root.
test("a component whose focus sits inside an open shadow root is obscured under the banner, after the compare", async ({
  page,
}) => {
  await open(page, "/focus/obscured/shadow");
  const { findings } = await walkPage(page, "/fixture", [
    compareHook("/fixture"),
    obscuredHook("/fixture"),
  ]);
  expect(findings.map((found) => [found.rule, found.target])).toEqual([
    ["focus/obscured", "#ring"],
  ]);
});

// Stress test B4: a partly covered stop is compared with the cover left out,
// so a missing indicator stays a finding nobody can list away as a cover.
test("a button partly under a fixed chat button is compared outside it: focus/faint naming the cover, never not-visible", async ({
  page,
}) => {
  await open(page, "/focus/not-visible/fail");
  // A 60 x 60 chat button fixed over the top left corner of #save.
  await page.evaluate(() => {
    const rect = document.querySelector("#save")?.getBoundingClientRect();
    if (!rect) return;
    document.body.insertAdjacentHTML(
      "beforeend",
      `<button id="chat" type="button" aria-label="Chat" style="position: fixed; left: ${rect.left - 30}px; top: ${rect.top - 30}px; width: 60px; height: 60px">?</button>`,
    );
    // The chat button draws inside itself while #save has focus: a change
    // under the cover, which is no indicator of #save.
    document.head.insertAdjacentHTML(
      "beforeend",
      "<style>body:has(#save:focus) #chat { outline: 4px solid; outline-offset: -12px; }</style>",
    );
  });
  const { findings } = await walkPage(page, "/fixture", [
    compareHook("/fixture"),
    obscuredHook("/fixture"),
  ]);
  expect(findings.map((found) => [found.rule, found.target])).toEqual([
    ["focus/faint", "#save"],
    ["focus/partly-obscured", "#save"],
  ]);
  expect(findings[0]?.message).toMatch(/^When this button takes focus, .* outside #chat/);
  // The forced-colors compare leaves the cover out too.
  await page.evaluate(() => {
    document.head.insertAdjacentHTML(
      "beforeend",
      "<style>@media (forced-colors: active) { #save:focus-visible { outline: none; } }</style>",
    );
  });
  expect((await comparedForced(page)).filter((found) => found.endsWith("#save"))).toEqual([
    "focus/forced-colors #save",
  ]);
});

// The compare and the obscured read on every stop, as [rule, target].
async function comparedAndCovered(page: Page, path: string): Promise<string[][]> {
  await open(page, path);
  const { findings } = await walkPage(page, "/fixture", [
    compareHook("/fixture"),
    obscuredHook("/fixture"),
  ]);
  return findings.map((found) => [found.rule, found.target]);
}

// A pseudo-element hit-tests as its owner, whose solid background ends above
// the point.
test("a link that shows through the fade below a sticky header is partly-obscured, never WCAG 2.4.11", async ({
  page,
}) => {
  expect(await comparedAndCovered(page, "/focus/obscured/fade")).toEqual([
    ["focus/partly-obscured", "#first"],
  ]);
});

for (const [name, path, target] of [
  ["a banner drawn inside an open shadow root", "shadow-banner", "#first"],
  ["a banner inside the same shadow root as the link", "shadow-app", "#app"],
  ["a banner slotted into a fixed box in a shadow root", "shadow-slot", "#first"],
] as const) {
  test(`${name} covers the link: focus/obscured, and no focus/not-visible`, async ({ page }) => {
    expect(await comparedAndCovered(page, `/focus/obscured/${path}`)).toEqual([
      ["focus/obscured", target],
    ]);
  });
}

for (const [hide, show] of [
  ["display: none", "display: block"],
  ["visibility: hidden", "visibility: visible"],
]) {
  test(`a submenu that is there only while focus is in it is walked to its end (${hide})`, async ({
    page,
  }) => {
    await open(page, "/focus/not-visible/pass");
    const items = ["s1", "s2", "s3"].map((id) => `<li>${link(id)}</li>`).join("");
    await addToMain(
      page,
      `<style>#menu ul { ${hide} } #menu:focus-within ul { ${show} } #menu ul a { outline: none }</style><div id="menu">${link("top")}<ul>${items}</ul></div>${link("after")}`,
    );
    let lost = 0;
    const lines = await logged(async () => {
      const { walk } = await walkPage(page, "/fixture", [compareHook("/fixture", () => lost++)]);
      expect(walk.stops.map((stop) => stop.target).slice(-5)).toEqual([
        "#top",
        "#s1",
        "#s2",
        "#s3",
        "#after",
      ]);
    });
    // Its look without focus cannot be seen, so the run says so. The page is as it was.
    expect(lines.filter((line) => /#s[123] is hidden .*was not read/.test(line))).toHaveLength(3);
    expect(lost).toBe(0);
  });
}

for (const [name, css] of [
  ["display", ".sub { display: none } li:focus-within > .sub { display: block }"],
  ["visibility", ".sub { visibility: hidden } li:focus-within > .sub { visibility: visible }"],
  [
    "a visibility transition",
    ".sub { visibility: hidden; opacity: 0; transition: opacity .2s, visibility .2s } li:focus-within > .sub { visibility: visible; opacity: 1 }",
  ],
] as const) {
  test(`a menu in a menu is walked to its end (${name})`, async ({ page }) => {
    await open(page, "/focus/not-visible/pass");
    await addToMain(
      page,
      `<style>${css}</style><ul><li>${link("top1")}<ul class="sub"><li>${link("s1")}<ul class="sub"><li>${link("n1")}</li><li>${link("n2")}</li></ul></li><li>${link("s2")}</li></ul></li><li>${link("top2")}</li></ul>`,
    );
    const targets: string[] = [];
    await logged(async () => {
      const { walk } = await walkPage(page, "/fixture", [compareHook("/fixture")]);
      expect(walk.events).toEqual([]);
      targets.push(...walk.stops.map((stop) => stop.target));
    });
    expect(targets.slice(-6)).toEqual(["#top1", "#s1", "#n1", "#n2", "#s2", "#top2"]);
  });
}

// An area renders no box of its own, with focus or without.
test("a link in an image map is compared and not taken for hidden", async ({ page }) => {
  await open(page, "/focus/not-visible/pass");
  await addToMain(
    page,
    '<style>area { outline: none }</style><img alt="Kart" usemap="#kart" width="200" height="100" src="data:image/gif;base64,R0lGODlhAQABAAAAACwAAAAAAQABAAA="><map name="kart"><area id="north" alt="Nord" href="#north" shape="rect" coords="0,0,100,50"></map>',
  );
  const found: string[] = [];
  const lines = await logged(async () => {
    const { findings } = await walkPage(page, "/fixture", [compareHook("/fixture")]);
    found.push(...findings.map((one) => `${one.rule} ${one.target}`));
  });
  expect(lines).toEqual([]);
  expect(found).toEqual(["focus/not-visible #north"]);
});

// Menus whose links take focus only once the menu shows, with the ids Tab
// reaches in each. The delays keep the links hidden until the motion is ended.
const MENU = ["top1", "s1", "s2", "s3", "top2"];
const menuOf = (style: string, bar = ""): string =>
  `<style>${style}</style><div class="wrap"><ul class="${bar}"><li>${link("top1")}<ul class="sub">${["s1", "s2", "s3"].map((id) => `<li>${link(id)}</li>`).join("")}</ul></li><li>${link("top2")}</li></ul></div>`;
for (const [name, html] of [
  [
    "in a wrapper that never shows itself",
    menuOf(
      ".wrap { visibility: hidden } .bar { visibility: visible } .sub { display: none } li:focus-within > .sub { display: block }",
      "bar",
    ),
  ],
  [
    "that fades in, with a transition on every property of its links",
    menuOf(
      "a { transition: all 1s 1s } .sub { visibility: hidden; opacity: 0; transition: opacity 2s, visibility 2s } li:focus-within > .sub { visibility: visible; opacity: 1 }",
    ),
  ],
  [
    "that opens with an animation from hidden",
    menuOf(
      "@keyframes show { from { visibility: hidden; opacity: 0 } } .sub { display: none } li:focus-within > .sub { display: block; animation: show 2s }",
    ),
  ],
] as const) {
  for (const [how, hooks] of [
    ["the compare", [compareHook("/fixture")]],
    ["the obscured read alone", [obscuredHook("/fixture")]],
  ] as const) {
    test(`a submenu ${name} is walked to its end with ${how}`, async ({ page }) => {
      await open(page, "/focus/not-visible/pass");
      await addToMain(page, html);
      const targets: string[] = [];
      const lines = await logged(async () => {
        const { walk } = await walkPage(page, "/fixture", [...hooks]);
        expect(walk.events).toEqual([]);
        targets.push(...walk.stops.map((stop) => stop.target));
      });
      expect(targets.slice(-5)).toEqual(MENU.map((id) => `#${id}`));
      expect(lines.filter((line) => line.includes("moved focus"))).toEqual([]);
    });
  }
}

test("links slotted into a menu that fades in from inside a shadow root are walked", async ({
  page,
}) => {
  await open(page, "/focus/not-visible/pass");
  await page.evaluate(() => {
    document
      .querySelector("main")
      ?.insertAdjacentHTML(
        "beforeend",
        '<my-menu><a id="top" slot="top" href="#top">Meny</a><a id="s1" href="#s1">En</a><a id="s2" href="#s2">To</a></my-menu><a id="after" href="#after">Etter</a>',
      );
    const root = document.querySelector("my-menu")?.attachShadow({ mode: "open" });
    if (!root) return;
    root.innerHTML =
      '<style>.p { visibility: hidden; transition: visibility 1s 1s } .w:focus-within .p { visibility: visible }</style><div class="w"><slot name="top"></slot><div class="p"><slot></slot></div></div>';
  });
  const { walk } = await walkPage(page, "/fixture", [obscuredHook("/fixture")]);
  expect(walk.stops.map((stop) => stop.target).slice(-4)).toEqual(["#top", "#s1", "#s2", "#after"]);
});

// Only an animation that keeps its box hidden is ended early.
test("a notice that goes away by itself is still there for the walk", async ({ page }) => {
  await open(page, "/focus/not-visible/pass");
  await addToMain(
    page,
    '<style>@keyframes go { 99% { visibility: visible } to { visibility: hidden } } #notice { animation: go 60s forwards }</style><p id="notice"><a id="undo" href="#undo">Angre</a></p>',
  );
  const { walk } = await walkPage(page, "/fixture", [obscuredHook("/fixture")]);
  expect(walk.stops.at(-1)?.target).toBe("#undo");
});

// Ended early, it would be over before it ever shows.
for (const [name, css] of [
  [
    "ends hidden",
    "@keyframes toast { 0%, 100% { visibility: hidden } 5%, 95% { visibility: visible } } #toast { animation: toast 20s 0.2s both }",
  ],
  [
    "is hidden but for its animation",
    "@keyframes toast { from, to { visibility: visible } } #toast { visibility: hidden; animation: toast 20s 1s }",
  ],
] as const) {
  test(`a toast that shows later and ${name} is still there for the walk`, async ({ page }) => {
    await open(page, "/focus/not-visible/pass");
    await addToMain(page, `<style>${css}</style><p id="toast">${link("undo")}</p>`);
    const { walk } = await walkPage(page, "/fixture", [
      async (_, stop) => {
        // Focus inside it ends its animation, so only the stops before it wait.
        if (stop.target !== "#undo") {
          await page.locator("#undo").waitFor({ state: "visible", timeout: 5_000 });
        }
        return [];
      },
      obscuredHook("/fixture"),
    ]);
    expect(walk.stops.at(-1)?.target).toBe("#undo");
  });
}

// Its host cannot take focus back from a script. The first read has both
// captures by then, and the page is as it was.
for (const [name, style, rules] of [
  ["no focus style", "outline: none", ["focus/not-visible #closed"]],
  ["a ring", "", []],
] as const) {
  test(`a component with a closed shadow root and ${name} is judged by the first read`, async ({
    page,
  }) => {
    await open(page, "/focus/not-visible/pass");
    await addToMain(page, `<my-closed id="closed"></my-closed>${link("after")}`);
    await page.evaluate((css) => {
      const root = document.querySelector("#closed")?.attachShadow({ mode: "closed" });
      if (root) root.innerHTML = `<button type="button" style="${css}">Lagre</button>`;
    }, style);
    const found: string[] = [];
    let lost = 0;
    const lines = await logged(async () => {
      const { walk, findings } = await walkPage(page, "/fixture", [
        compareHook("/fixture", () => lost++),
      ]);
      expect(walk.stops.map((stop) => stop.target).slice(-2)).toEqual(["#closed", "#after"]);
      found.push(...findings.map((one) => `${one.rule} ${one.target}`));
    });
    expect(found).toEqual(rules);
    expect(lines).toEqual([]);
    expect(lost).toBe(0);
  });
}

test("a button the page disables on blur gets a log line and a changed page, not a pass", async ({
  page,
}) => {
  await page.goto("/focus/not-visible/pass");
  await page.evaluate(() => {
    document
      .querySelector("main")
      ?.insertAdjacentHTML(
        "beforeend",
        '<button id="once" type="button" style="outline: none">Send</button>',
      );
    // On window and before the helpers, so the guard does not stop it.
    addEventListener(
      "blur",
      (event) => {
        if (event.target instanceof HTMLButtonElement) event.target.disabled = true;
      },
      true,
    );
  });
  await installPageHelpers(page);
  let lost = 0;
  const lines = await logged(async () => {
    await walkPage(page, "/fixture", [compareHook("/fixture", () => lost++)]);
  });
  expect(lines.filter((line) => /#once was blurred/.test(line))).toHaveLength(1);
  expect(lost).toBeGreaterThan(0);
});

test("what covers a stop is read before the compare can lose its focus", async ({ page }) => {
  await open(page, "/focus/not-visible/pass");
  await page.evaluate(() => {
    document
      .querySelector("main")
      ?.insertAdjacentHTML(
        "beforeend",
        '<button id="low" type="button" style="position: fixed; left: 0; bottom: 0; height: 60px; width: 200px; outline: none">Lagre</button><div id="bar" style="position: fixed; left: 0; right: 0; bottom: 0; height: 30px; background: rgb(0, 0, 0)"></div>',
      );
    // Disabled, it cannot take focus back after the compare.
    const low = document.querySelector<HTMLButtonElement>("#low");
    low?.addEventListener("blur", () => {
      low.disabled = true;
    });
  });
  const found: string[] = [];
  await logged(async () => {
    const all = await checkKeyboard(page, { ...ctx(), primary: false });
    found.push(...all.map((one) => `${one.rule} ${one.target}`));
  });
  expect(found).toContain("focus/partly-obscured #low");
});
