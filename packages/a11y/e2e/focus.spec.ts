import { expect, type Page, test } from "@playwright/test";
import {
  changedPixels,
  compareHook,
  forcedColorsHeld,
  forcedColorsHook,
  insideBand,
  withForcedColors,
} from "../src/checks/focus.ts";
import { checkKeyboard, walkPage } from "../src/checks/keyboard.ts";
import type { CheckContext } from "../src/checks/types.ts";
import { installPageHelpers } from "../src/inpage.ts";
import type { Finding } from "../src/rules.ts";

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

const RULES_HERE = ["focus/not-visible", "focus/faint", "focus/caret-only", "focus/forced-colors"];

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

test("a textarea and a contenteditable with no focus style are caret-only, never not-visible", async ({
  page,
}) => {
  await open(page, "/focus/caret-only/fail");
  await page.evaluate(() => {
    document
      .querySelector("main")
      ?.insertAdjacentHTML(
        "beforeend",
        '<p><textarea id="note" aria-label="Notat" style="outline: none">Tekst</textarea></p><div id="draft" contenteditable="true" role="textbox" aria-label="Utkast" style="outline: none">Utkast</div>',
      );
  });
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
  const seen: unknown[] = [];
  await walkPage(page, "/fixture", [
    async (one, stop) => {
      const before = await one.evaluate(() => {
        const field = document.activeElement as HTMLInputElement;
        return [field.id, field.selectionStart, field.selectionEnd, scrollY];
      });
      const found = await compareHook("/fixture")(one, stop);
      const after = await one.evaluate(() => {
        const field = document.activeElement as HTMLInputElement;
        return [field.id, field.selectionStart, field.selectionEnd, scrollY];
      });
      seen.push(before, after);
      return found;
    },
  ]);
  // Tab selected the text field's text; the compare collapsed it and put it
  // back. The email and number fields have no selection to read.
  expect(seen).toEqual([
    ["q", 0, 4, 0],
    ["q", 0, 4, 0],
    ["mail", null, null, 0],
    ["mail", null, null, 0],
    ["count", null, null, 0],
    ["count", null, null, 0],
    ["name", 0, 0, 0],
    ["name", 0, 0, 0],
  ]);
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
  // A modal sheet after the button that cycles Tab and hides itself on
  // Escape, so the walk starts over from the top and meets the button again.
  // aria-modal makes it a modal: Escape to <body> restarts the walk only from
  // a set inside one (stress test A6).
  await page.evaluate(() => {
    document
      .querySelector("main")
      ?.insertAdjacentHTML(
        "beforeend",
        '<div id="sheet" role="dialog" aria-modal="true" aria-label="Valg"><button id="one" type="button">En</button> <button id="two" type="button">To</button></div>',
      );
    const sheet = document.querySelector<HTMLElement>("#sheet");
    const buttons = [...document.querySelectorAll<HTMLElement>("#sheet button")];
    sheet?.addEventListener("keydown", (event) => {
      if (!(event instanceof KeyboardEvent) || !sheet) return;
      if (event.key === "Escape") sheet.hidden = true;
      if (event.key !== "Tab") return;
      event.preventDefault();
      buttons.find((button) => button !== document.activeElement)?.focus();
    });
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
// the error line it draws would count as the field's focus style.
test("the compare keeps blur and focus from the page: a field that draws an error line on blur adds nothing", async ({
  page,
}) => {
  await open(page, "/focus/caret-only/fail");
  const lines: number[] = [];
  await walkPage(page, "/fixture", [
    async (one, stop) => {
      const found = await compareHook("/fixture")(one, stop);
      if (stop.target === "#name") {
        lines.push(await one.evaluate(() => document.querySelectorAll(".error").length));
      }
      return found;
    },
  ]);
  // The next Tab blurs the field for real, so the line shows only after it.
  expect(lines).toEqual([0]);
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
  await page.evaluate(() => {
    document
      .querySelector("main")
      ?.insertAdjacentHTML(
        "beforeend",
        '<p><textarea id="note" aria-label="Notat" style="outline: none">Tekst</textarea></p><div id="draft" contenteditable="true" role="textbox" aria-label="Utkast" style="outline: none">Utkast</div>',
      );
  });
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
    await changedPixels(page, { x: 0, y: 0, width: 100, height: 40 }, 8);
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
    return [await changedPixels(page, box, 8), await changedPixels(page, box, 8, [band])];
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
    return changedPixels(page, { x: 0, y: 0, width: 100, height: 40 }, 8);
  }).catch((error: Error) => error.message);
  expect(failure).toMatch(/forced colors did not hold for a capture/);
});
