import { expect, test } from "@playwright/test";
import { expectAnnouncement } from "../src/checks/announce.ts";
import { expectFormErrors } from "../src/checks/formErrors.ts";
import type { Finding } from "../src/rules.ts";
import { ctx, names, open, press } from "./scenario.ts";

const soon = { timeout: 600 };

const FORMS: [rule: string, page: string, found: string[]][] = [
  [
    "forms/error-unmarked",
    "fail",
    ["forms/error-unmarked #email", "forms/error-unmarked #how-mail"],
  ],
  ["forms/error-unlinked", "fail", ["forms/error-unlinked #email"]],
  ["forms/error-summary", "fail", ["forms/error-summary #how-mail"]],
  ["forms/error-summary", "first-field", ["forms/error-summary #email"]],
  [
    "forms/error-summary",
    "native",
    [
      "forms/error-unmarked #email",
      "forms/error-unlinked #email",
      "forms/error-unmarked #how-mail",
      "forms/error-unlinked #how-mail",
      "forms/error-summary #email",
    ],
  ],
  ["forms/error-unmarked", "pass", []],
  ["forms/error-unlinked", "pass", []],
  ["forms/error-summary", "pass", []],
];
for (const [rule, name, expected] of FORMS) {
  test(`${rule}/${name} gives ${expected.join(", ") || "nothing"}`, async ({ page }) => {
    await open(page, `/${rule}/${name}`);
    expect(names(await expectFormErrors(page, ctx, press(page, "#go"), soon))).toEqual(expected);
  });
}

// The helper does not guess whether a tied text is a hint or the error.
test("a field that is tied to its hint alone passes", async ({ page }) => {
  await open(page, "/forms/error-unlinked/fail");
  await page.evaluate(() => {
    document.querySelector("#email")?.setAttribute("aria-describedby", "email-hint");
  });
  expect(await expectFormErrors(page, ctx, press(page, "#go"), soon)).toEqual([]);
});

test("a tie to a text that is empty is no tie", async ({ page }) => {
  await open(page, "/forms/error-unlinked/fail");
  await page.evaluate(() => {
    const field = document.querySelector("#email");
    field?.setAttribute("aria-describedby", "email-none gone");
    field?.insertAdjacentHTML("afterend", '<span id="email-none"> </span>');
  });
  const found = await expectFormErrors(page, ctx, press(page, "#go"), soon);
  expect(names(found)).toEqual(["forms/error-unlinked #email"]);
});

// A server that renders the errors answers the submit with a new page.
const answered = (tie: string) => `<!doctype html><html lang="nb"><title>Kontakt</title><main>
  <h1>Kontakt</h1><div tabindex="-1" autofocus><a href="#email">Skriv inn e-post</a></div>
  <form method="post"><label for="email">E-post</label> <input id="email" aria-invalid="true" ${tie}>
  <p id="error">Skriv inn e-post</p><button>Send</button></form></main>`;
for (const [tie, expected] of [
  [`aria-describedby="error"`, []],
  ["", ["forms/error-unlinked #email"]],
] as const) {
  test(`a new page from the server with ${tie || "no tie"} is judged the same way`, async ({
    page,
  }) => {
    await page.route("**/kontakt", (route) => {
      const post = route.request().method() === "POST";
      const form = `<!doctype html><main><form method="post"><label for="email">E-post</label> <input id="email"><button id="go">Send</button></form></main>`;
      return route.fulfill({
        contentType: "text/html; charset=utf-8",
        body: post ? answered(tie) : form,
      });
    });
    await open(page, "/kontakt");
    expect(names(await expectFormErrors(page, ctx, press(page, "#go"), soon))).toEqual(expected);
  });
}

test("a label is no error text, for a new field and on a second submit", async ({ page }) => {
  await open(page, "/forms/error-unmarked/pass");
  await page.evaluate(() => {
    // The page draws the field again on submit, with a mark and no tie.
    document.querySelector("form")?.addEventListener("submit", () => {
      setTimeout(() => {
        const field = document.querySelector("#email");
        const next = field?.cloneNode() as Element;
        next.removeAttribute("aria-describedby");
        next.setAttribute("aria-invalid", "true");
        field?.replaceWith(next);
      }, 50);
    });
  });
  for (let submit = 1; submit <= 2; submit++) {
    const found = await expectFormErrors(page, ctx, press(page, "#go"), soon);
    expect(names(found), `submit ${submit}`).toContain("forms/error-unlinked #email");
  }
});

test("a form with nothing wrong in it is an error", async ({ page }) => {
  await open(page, "/forms/error-unmarked/pass");
  await page.locator("#email").fill("navn@eksempel.no");
  await page.locator("#how-mail").check();
  const quiet = () => page.evaluate(() => document.querySelector("h1")?.append("!"));
  await expect(expectFormErrors(page, ctx, quiet, soon)).rejects.toThrow(/no field has an error/);
});

test("helpers nest: the submit is judged and its message heard", async ({ page }) => {
  await open(page, "/forms/error-summary/pass");
  let inner: Finding[] = [];
  const outer = await expectFormErrors(
    page,
    ctx,
    async () => {
      inner = await expectAnnouncement(page, ctx, "Skjemaet har feil", press(page, "#go"), soon);
    },
    soon,
  );
  // Focus moves to the summary's heading, which says the text.
  expect([...outer, ...inner]).toEqual([]);
});
