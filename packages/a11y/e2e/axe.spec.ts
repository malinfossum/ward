import { expect, type Page, test } from "@playwright/test";
import { axeSource, checkAxe } from "../src/checks/axe.ts";
import type { CheckContext } from "../src/checks/types.ts";
import type { Finding } from "../src/rules.ts";

const ctx: CheckContext = { where: "/fixture", lang: "nb", theme: "dark", primary: true };

async function findingsOn(page: Page, path: string, source?: string): Promise<Finding[]> {
  await page.goto(path);
  return checkAxe(page, ctx, source === undefined ? {} : { source });
}

const rulesIn = (findings: Finding[]): string[] => [
  ...new Set(findings.map((found) => found.rule)),
];

// axe's own rules cannot each have a page. These three prove the wiring.
const WIRING = [
  ["wcag", "axe/image-alt"],
  ["best-practice", "axe/region"],
  ["incomplete", "axe-review/color-contrast"],
] as const;

for (const [folder, rule] of WIRING) {
  test(`axe ${folder}: the failing page shows exactly ${rule}`, async ({ page }) => {
    expect(rulesIn(await findingsOn(page, `/axe/${folder}/fail`))).toEqual([rule]);
  });

  test(`axe ${folder}: the passing page is clean`, async ({ page }) => {
    expect(await findingsOn(page, `/axe/${folder}/pass`)).toEqual([]);
  });
}

test("axe wiring: a tagged rule fails as WCAG with its criterion", async ({ page }) => {
  const [found, ...rest] = await findingsOn(page, "/axe/wcag/fail");
  expect(rest).toEqual([]);
  expect(found).toMatchObject({
    label: "wcag",
    rule: "axe/image-alt",
    criterion: "1.1.1",
    where: "/fixture",
    target: "body > main > img",
  });
  expect(found?.help).toMatch(/^https:\/\/dequeuniversity\.com\/rules\/axe\/4\.14\/image-alt\b/);
});

test("axe wiring: a best-practice rule warns", async ({ page }) => {
  const findings = await findingsOn(page, "/axe/best-practice/fail");
  expect(findings.length).toBeGreaterThan(0);
  for (const found of findings) {
    expect(found.label).toBe("warning");
    expect(found).not.toHaveProperty("criterion");
  }
});

test("axe wiring: an incomplete result is listed", async ({ page }) => {
  const [found, ...rest] = await findingsOn(page, "/axe/incomplete/fail");
  expect(rest).toEqual([]);
  expect(found).toMatchObject({
    label: "warning",
    rule: "axe-review/color-contrast",
    target: "#hero",
  });
  expect(found?.message).toMatch(/^Needs a manual look: /);
  expect(found?.message).not.toMatch(/[\r\n]/);
});

test("a second axe version stops the route test", async ({ page }) => {
  // The same source with its version overwritten, as a hoisted copy would be.
  const other = `${axeSource()}\n;axe.version = "9.9.9";`;
  await expect(findingsOn(page, "/axe/wcag/fail", other)).rejects.toThrow(
    /axe-core 9\.9\.9 ran, and this package pins 4\.14\.1/,
  );
});

test("axe runs on a page with a strict Content-Security-Policy", async ({ page }) => {
  expect(rulesIn(await findingsOn(page, "/axe/csp"))).toEqual(["axe/image-alt"]);
});

test("an axe target is the package's selector, the same on every load", async ({ page }) => {
  const first = await findingsOn(page, "/axe/classes");
  const second = await findingsOn(page, "/axe/classes");
  expect(rulesIn(first)).toEqual(["axe/button-name"]);
  expect(first[0]?.target).toBe("body > main > button");
  expect(second.map((found) => found.target)).toEqual(first.map((found) => found.target));
});

test("a target inside a shadow root names its host by the package's selector, the same on every load", async ({
  page,
}) => {
  const first = await findingsOn(page, "/axe/shadow");
  const second = await findingsOn(page, "/axe/shadow");
  expect(rulesIn(first)).toEqual(["axe/image-alt"]);
  // The host part is mine; the part inside the root is axe's.
  expect(first[0]?.target).toMatch(/^body > main > x-card >>> \S/);
  expect(second.map((found) => found.target)).toEqual(first.map((found) => found.target));
});

test("the three rules my structure checks cover never come from axe", async ({ page }) => {
  const off = ["axe/heading-order", "axe/landmark-one-main", "axe/page-has-heading-one"];
  for (const path of [
    "/structure/heading-order/fail",
    "/structure/one-h1/fail",
    "/structure/main/fail",
  ]) {
    const rules = rulesIn(await findingsOn(page, path));
    expect(
      rules.filter((rule) => off.includes(rule)),
      path,
    ).toEqual([]);
  }
});

test("a page with no h1 gets no page-has-heading-one from axe", async ({ page }) => {
  // The one-h1 fail page has two h1s, which page-has-heading-one passes anyway.
  // With the h1 gone, only the switch-off keeps axe quiet.
  await page.goto("/axe/wcag/pass");
  await page.evaluate(() => document.querySelector("h1")?.remove());
  const rules = rulesIn(await checkAxe(page, ctx));
  expect(rules).not.toContain("axe/page-has-heading-one");
});
