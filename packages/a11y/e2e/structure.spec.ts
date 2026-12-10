import { expect, type Page, test } from "@playwright/test";
import { checkMain, checkStructure } from "../src/checks/structure.ts";
import type { CheckContext } from "../src/checks/types.ts";
import { installPageHelpers } from "../src/inpage.ts";

const ctx: CheckContext = { where: "/fixture", lang: "nb", theme: "dark", primary: true };

async function rulesOn(page: Page, path: string): Promise<string[]> {
  await page.goto(path);
  await installPageHelpers(page);
  const findings = [...(await checkMain(page, ctx)), ...(await checkStructure(page, ctx))];
  return [...new Set(findings.map((found) => found.rule))];
}

const RULES_HERE = [
  "structure/main",
  "structure/lang",
  "structure/title-empty",
  "structure/one-h1",
  "structure/heading-order",
  "structure/live-regions",
];

for (const rule of RULES_HERE) {
  test(`${rule}: the failing page fails with exactly this rule`, async ({ page }) => {
    expect(await rulesOn(page, `/${rule}/fail`)).toEqual([rule]);
  });

  test(`${rule}: the passing page is clean`, async ({ page }) => {
    expect(await rulesOn(page, `/${rule}/pass`)).toEqual([]);
  });
}

test("a hidden main that holds text still fails structure/main", async ({ page }) => {
  await page.goto("/structure/main/pass");
  await page.evaluate(() => {
    document.querySelector("main")?.setAttribute("style", "display: none");
  });
  await installPageHelpers(page);
  expect((await checkMain(page, ctx)).map((found) => found.rule)).toEqual(["structure/main"]);
});

test("a hidden empty main before a visible main with content passes", async ({ page }) => {
  await page.goto("/structure/main/pass");
  await page.evaluate(() => {
    const hidden = document.createElement("main");
    hidden.hidden = true;
    document.body.prepend(hidden);
  });
  await installPageHelpers(page);
  expect(await checkMain(page, ctx)).toEqual([]);
});

test("a missing lang attribute fails structure/lang on html", async ({ page }) => {
  await page.goto("/structure/lang/pass");
  await page.evaluate(() => document.documentElement.removeAttribute("lang"));
  await installPageHelpers(page);
  const [found, ...rest] = await checkStructure(page, ctx);
  expect(rest).toEqual([]);
  expect(found).toMatchObject({
    rule: "structure/lang",
    label: "wcag",
    criterion: "3.1.1",
    target: "html",
  });
});

test("a page with no h1 fails structure/one-h1, and a second h1 is named by its own selector", async ({
  page,
}) => {
  await page.goto("/structure/one-h1/fail");
  await installPageHelpers(page);
  const [second] = await checkStructure(page, ctx);
  expect(second?.target).toBe("body > main > h1:nth-of-type(2)");
  await page.evaluate(() => {
    for (const h1 of document.querySelectorAll("h1")) h1.remove();
  });
  expect((await checkStructure(page, ctx)).map((found) => found.target)).toEqual(["html"]);
});

test("a region that is filled at load fails, and one region gets one finding even with two reasons", async ({
  page,
}) => {
  await page.goto("/structure/live-regions/fail");
  await page.evaluate(() => {
    const second = document.querySelector("#second");
    if (second) second.textContent = "12 treff";
  });
  await installPageHelpers(page);
  const findings = await checkStructure(page, ctx);
  expect(findings.map((found) => found.target)).toEqual(["#second"]);
  expect(findings[0]?.message).toContain("status region number 2");
  expect(findings[0]?.message).toContain("not empty at load");
});

test("an explicit aria-live decides over the role: an alert set to polite is a status region", async ({
  page,
}) => {
  await page.goto("/structure/live-regions/pass");
  await page.evaluate(() =>
    document.querySelector('[role="alert"]')?.setAttribute("aria-live", "polite"),
  );
  await installPageHelpers(page);
  const findings = await checkStructure(page, ctx);
  expect(findings.map((found) => found.rule)).toEqual(["structure/live-regions"]);
});

test("every selector the package writes matches exactly its own element", async ({ page }) => {
  await page.goto("/");
  await installPageHelpers(page);
  await installPageHelpers(page);
  const wrong = await page.evaluate(() => {
    const { selector } = globalThis.__wardA11y;
    return [document.documentElement, document.body, ...document.querySelectorAll("body *")]
      .filter((el) => {
        const hits = document.querySelectorAll(selector(el));
        return hits.length !== 1 || hits[0] !== el;
      })
      .map((el) => el.outerHTML.slice(0, 60));
  });
  expect(wrong).toEqual([]);
});

test("an empty lang attribute is named as empty", async ({ page }) => {
  await page.goto("/structure/lang/pass");
  await page.evaluate(() => document.documentElement.setAttribute("lang", ""));
  await installPageHelpers(page);
  const findings = await checkStructure(page, ctx);
  expect(findings.map((found) => found.rule)).toEqual(["structure/lang"]);
  expect(findings[0]?.message).toContain("has an empty lang");
});

test("a log region with content at load is not a status region", async ({ page }) => {
  await page.goto("/structure/live-regions/pass");
  await page.evaluate(() => {
    const log = document.createElement("div");
    log.setAttribute("role", "log");
    log.textContent = "12:00 Saved";
    document.body.append(log);
  });
  await installPageHelpers(page);
  expect(await checkStructure(page, ctx)).toEqual([]);
});

test("live regions that are not rendered do not count", async ({ page }) => {
  await page.goto("/structure/live-regions/pass");
  await page.evaluate(() => {
    document.body.insertAdjacentHTML(
      "beforeend",
      '<dialog><div role="status">Lagret</div></dialog><div hidden><div role="alert">Feil</div></div>',
    );
  });
  await installPageHelpers(page);
  expect(await checkStructure(page, ctx)).toEqual([]);
});

test("a log with aria-live is not a status region", async ({ page }) => {
  await page.goto("/structure/live-regions/pass");
  await page.evaluate(() => {
    document.body.insertAdjacentHTML(
      "beforeend",
      '<ol role="log" aria-live="polite"><li>12:00 Saved</li></ol>',
    );
  });
  await installPageHelpers(page);
  expect(await checkStructure(page, ctx)).toEqual([]);
});

test("a region role with aria-live is a live region and must be empty at load", async ({
  page,
}) => {
  await page.goto("/structure/live-regions/pass");
  await page.evaluate(() => {
    document.body.insertAdjacentHTML(
      "beforeend",
      '<section role="region" aria-live="polite">3 treff</section>',
    );
  });
  await installPageHelpers(page);
  expect((await checkStructure(page, ctx)).map((found) => found.rule)).toEqual([
    "structure/live-regions",
  ]);
});

test("a timer with aria-live is not a status region", async ({ page }) => {
  await page.goto("/structure/live-regions/pass");
  await page.evaluate(() => {
    document.body.insertAdjacentHTML(
      "beforeend",
      '<span role="timer" aria-live="polite">00:42</span>',
    );
  });
  await installPageHelpers(page);
  expect(await checkStructure(page, ctx)).toEqual([]);
});
