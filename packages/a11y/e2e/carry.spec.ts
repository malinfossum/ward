import { expect, test } from "@playwright/test";
import { checkMain } from "../src/checks/structure.ts";
import type { CheckContext } from "../src/checks/types.ts";
import { installPageHelpers, readPage } from "../src/inpage.ts";
import { routeOfUrl } from "../src/paths.ts";
import { showsNotFound, waitUntilReady } from "../src/route.ts";

const ctx: CheckContext = { where: "/fixture", lang: "nb", theme: "dark", primary: true };

test('a rendered role="main" counts as the main landmark, and a hidden one does not', async ({
  page,
}) => {
  await page.goto("/structure/main/fail");
  await page.evaluate(() => document.querySelector("body > div")?.setAttribute("role", "main"));
  await installPageHelpers(page);
  expect(await checkMain(page, ctx)).toEqual([]);
  await page.evaluate(() => document.querySelector("body > div")?.setAttribute("hidden", ""));
  expect((await checkMain(page, ctx)).map((found) => found.rule)).toEqual(["structure/main"]);
});

test("a not-found view that is in the DOM but hidden does not count", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => {
    document.body.insertAdjacentHTML(
      "beforeend",
      '<div id="not-found" hidden><h2>Fant ikke siden</h2></div>',
    );
  });
  expect(await showsNotFound(page, "#not-found")).toBe(false);
  await expect(waitUntilReady(page, "#never", "/", "#not-found", 300)).rejects.toThrow(
    /suite\/not-ready: \/ never showed its ready selector/,
  );
  await page.evaluate(() => document.querySelector("#not-found")?.removeAttribute("hidden"));
  expect(await showsNotFound(page, "#not-found")).toBe(true);
  await expect(waitUntilReady(page, "#never", "/", "#not-found", 300)).rejects.toThrow(
    /suite\/not-found: \/ rendered the not-found view \(#not-found\)/,
  );
});

test("a custom element whose name holds a dot gets a selector that matches exactly it", async ({
  page,
}) => {
  await page.goto("/");
  await page.evaluate(() => {
    const main = document.querySelector("main");
    for (const text of ["Del 1", "Del 2"]) {
      const el = document.createElement("x-a.b");
      el.textContent = text;
      main?.append(el);
    }
  });
  await installPageHelpers(page);
  const wrong = await page.evaluate(() => {
    const { selector } = globalThis.__wardA11y;
    return [...document.getElementsByTagName("x-a.b")]
      .filter((el) => {
        const hits = document.querySelectorAll(selector(el));
        return hits.length !== 1 || hits[0] !== el;
      })
      .map((el) => el.textContent);
  });
  expect(wrong).toEqual([]);
});

test("an id a library generated is no target, so the selector falls back to the tag path", async ({
  page,
}) => {
  await page.goto("/");
  // React 18 and 19.0 client and server, React 19.1, React 19.2 client and
  // server, then Radix, Headless UI and React Aria, then two composed ids.
  const ids = [
    ":r1:",
    ":R2H1:",
    "«r3»",
    "_r_4_",
    "_R_5_",
    "radix-:r6:",
    "headlessui-menu-button-_r_7_",
    "react-aria-8",
    ":r9:-label",
    "field-:ra:",
    // The same three forms with React's identifierPrefix "app-".
    ":app-r1:",
    "«app-r2»",
    "_app-r_3_",
  ];
  await page.evaluate((list) => {
    const main = document.querySelector("main");
    for (const id of list) {
      const field = document.createElement("input");
      field.id = id;
      main?.append(field);
    }
  }, ids);
  await installPageHelpers(page);
  const targets = await page.evaluate(() => {
    const { selector } = globalThis.__wardA11y;
    return [...document.querySelectorAll("main > input")].map((el) => {
      const css = selector(el);
      const hits = document.querySelectorAll(css);
      return { css, exact: hits.length === 1 && hits[0] === el };
    });
  });
  // The fixture's main has the id "main", which is no generated id.
  expect(targets).toEqual(
    ids.map((_, index) => ({ css: `#main > input:nth-of-type(${index + 1})`, exact: true })),
  );
});

test("a hand-written id that only looks like a generated one stays a target", async ({ page }) => {
  await page.goto("/");
  const ids = ["form:rules:", "nav:rail:", "app:menu-r1:"];
  await page.evaluate((list) => {
    const main = document.querySelector("main");
    for (const id of list) {
      const field = document.createElement("input");
      field.id = id;
      main?.append(field);
    }
  }, ids);
  await installPageHelpers(page);
  const targets = await page.evaluate(() => {
    const { selector } = globalThis.__wardA11y;
    return [...document.querySelectorAll("main > input")].map((el) => {
      const css = selector(el);
      const hits = document.querySelectorAll(css);
      return { css, exact: hits.length === 1 && hits[0] === el };
    });
  });
  expect(targets).toEqual([
    { css: "#form\\:rules\\:", exact: true },
    { css: "#nav\\:rail\\:", exact: true },
    { css: "#app\\:menu-r1\\:", exact: true },
  ]);
});

test("a read that a client redirect cuts off runs again on the page it landed on", async ({
  page,
}) => {
  await page.goto("/");
  // On / the function sends the page on and never resolves there, so the
  // first try can only end with the context destroyed.
  const path = await readPage(page, () =>
    location.pathname === "/"
      ? new Promise<string>((resolve) => {
          location.replace("/structure/main/pass");
          setTimeout(() => resolve("never"), 10_000);
        })
      : location.pathname,
  );
  expect(path).toBe("/structure/main/pass");
});

test("a client redirect during the ready wait ends on the new page, with no context error", async ({
  page,
}) => {
  await page.goto("/redirect");
  await waitUntilReady(page);
  expect(routeOfUrl(page.url())).toBe("/");
});
