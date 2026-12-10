import { expect, test } from "@malinfossum/ward-a11y";

test("the about page says which language it is in", async ({ page, a11y }) => {
  await page.goto(a11y.route({ nb: "/about", en: "/en/about" }));
  await expect(page.locator("html")).toHaveAttribute("lang", a11y.lang);
  await expect(page.locator("html")).toHaveAttribute("data-theme", a11y.theme);
});
