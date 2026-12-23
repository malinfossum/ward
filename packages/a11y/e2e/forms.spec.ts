import { expect, type Page, test } from "@playwright/test";
import { checkForms } from "../src/checks/forms.ts";
import type { CheckContext } from "../src/checks/types.ts";
import { installPageHelpers } from "../src/inpage.ts";
import { assertStillReady, waitUntilReady } from "../src/route.ts";

const ctx: CheckContext = { where: "/fixture", lang: "nb", theme: "dark", primary: true };

async function formsOn(page: Page, path: string) {
  await page.goto(path);
  await installPageHelpers(page);
  return checkForms(page, ctx);
}

const RULES_HERE = ["forms/autocomplete", "forms/paste-blocked"];

for (const rule of RULES_HERE) {
  test(`${rule}: the failing page fails with exactly this rule`, async ({ page }) => {
    const findings = await formsOn(page, `/${rule}/fail`);
    expect([...new Set(findings.map((found) => found.rule))]).toEqual([rule]);
  });

  test(`${rule}: the passing page is clean`, async ({ page }) => {
    expect(await formsOn(page, `/${rule}/pass`)).toEqual([]);
  });
}

test("a field that is not rendered yet still needs its autocomplete", async ({ page }) => {
  await page.goto("/forms/autocomplete/pass");
  await page.evaluate(() => {
    document
      .querySelector("form")
      ?.insertAdjacentHTML(
        "beforeend",
        '<div hidden><label for="later">E-post</label><input id="later" type="email"></div>',
      );
  });
  await installPageHelpers(page);
  const findings = await checkForms(page, ctx);
  expect(findings.map((found) => [found.rule, found.target])).toEqual([
    ["forms/autocomplete", "#later"],
  ]);
});

test("a text field with inputmode email is not read as an email field", async ({ page }) => {
  // A known limit: the check reads the type, and inputmode only picks a
  // keyboard. The docs list it.
  await page.goto("/forms/autocomplete/pass");
  await page.evaluate(() => {
    document
      .querySelector("form")
      ?.insertAdjacentHTML(
        "beforeend",
        '<label for="loose">E-post</label><input id="loose" type="text" inputmode="email">',
      );
  });
  await installPageHelpers(page);
  expect(await checkForms(page, ctx)).toEqual([]);
});

test("a handler on document in the capture phase that blocks paste is caught", async ({ page }) => {
  await page.goto("/forms/paste-blocked/pass");
  await page.evaluate(() => {
    document.addEventListener("paste", (event) => event.preventDefault(), true);
  });
  await installPageHelpers(page);
  const findings = await checkForms(page, ctx);
  expect(findings.map((found) => [found.rule, found.target])).toEqual([
    ["forms/paste-blocked", "#password"],
  ]);
});

test("a handler that cancels the paste and writes the text itself lets paste work, and the value is put back", async ({
  page,
}) => {
  // The PIN and one-time-code pattern: the handler takes over the paste.
  await page.goto("/forms/paste-blocked/pass");
  await page.evaluate(() => {
    const field = document.querySelector<HTMLInputElement>("#password");
    if (!field) return;
    field.value = "hemmelig";
    field.addEventListener("paste", (event) => {
      event.preventDefault();
      field.value = event.clipboardData?.getData("text/plain") ?? "";
    });
  });
  await installPageHelpers(page);
  expect(await checkForms(page, ctx)).toEqual([]);
  expect(await page.locator("#password").inputValue()).toBe("hemmelig");
});

test("a handler that cancels the paste and writes the text in a microtask lets paste work, and the late value is put back", async ({
  page,
}) => {
  // React 18 and 19 (createRoot) and Vue write a controlled field's value in
  // a microtask after a discrete event, as this stand-in does.
  await page.goto("/forms/paste-blocked/pass");
  await page.evaluate(() => {
    const field = document.querySelector<HTMLInputElement>("#password");
    if (!field) return;
    field.value = "hemmelig";
    field.addEventListener("paste", (event) => {
      event.preventDefault();
      const text = (event.clipboardData?.getData("text/plain") ?? "").trim();
      queueMicrotask(() => {
        field.value = text;
      });
    });
  });
  await installPageHelpers(page);
  expect(await checkForms(page, ctx)).toEqual([]);
  expect(await page.locator("#password").inputValue()).toBe("hemmelig");
});

test("a handler that trims the paste and inserts it with execCommand lets paste work, and focus and value are put back", async ({
  page,
}) => {
  // execCommand inserts into the focused field only, so the check focuses
  // the field for the paste and puts focus back after it.
  await page.goto("/forms/paste-blocked/pass");
  await page.evaluate(() => {
    const field = document.querySelector<HTMLInputElement>("#password");
    field?.addEventListener("paste", (event) => {
      event.preventDefault();
      const text = (event.clipboardData?.getData("text/plain") ?? "").trim();
      document.execCommand("insertText", false, text);
    });
    document
      .querySelector("form")
      ?.insertAdjacentHTML("beforeend", '<button id="send" type="submit">Logg inn</button>');
  });
  await installPageHelpers(page);
  expect(await checkForms(page, ctx)).toEqual([]);
  expect(await page.locator("#password").inputValue()).toBe("");
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
  // A focused element keeps its focus.
  await page.locator("#send").focus();
  expect(await checkForms(page, ctx)).toEqual([]);
  expect(await page.evaluate(() => document.activeElement?.id)).toBe("send");
});

test("a paste block that adds a toast with a button is the finding, and the route counted its stops before", async ({
  page,
}) => {
  await page.goto("/forms/paste-blocked/pass");
  const stops = await waitUntilReady(page);
  await page.evaluate(() => {
    document.querySelector("#password")?.addEventListener("paste", (event) => {
      event.preventDefault();
      document
        .querySelector("main")
        ?.insertAdjacentHTML(
          "beforeend",
          '<div class="toast">Lim inn er slått av. <button type="button">Lukk</button></div>',
        );
    });
  });
  await installPageHelpers(page);
  // What runRoute does before forms, the first group with changesPage: true.
  await assertStillReady(page, stops, "/fixture");
  const findings = await checkForms(page, ctx);
  expect(findings.map((found) => [found.rule, found.target])).toEqual([
    ["forms/paste-blocked", "#password"],
  ]);
  // The toast's button is a new tab stop: a count after forms would have
  // turned the finding into a run error.
  await expect(assertStillReady(page, stops, "/fixture")).rejects.toThrow(/suite\/not-ready/);
});

test("a disabled or hidden password field is not pasted into", async ({ page }) => {
  await page.goto("/forms/paste-blocked/pass");
  await page.evaluate(() => {
    document
      .querySelector("form")
      ?.insertAdjacentHTML(
        "beforeend",
        '<fieldset disabled><label for="off">Gammelt passord</label><input id="off" type="password" autocomplete="current-password" onpaste="return false"></fieldset>' +
          '<div hidden><label for="later">Nytt passord</label><input id="later" type="password" autocomplete="new-password" onpaste="return false"></div>',
      );
  });
  await installPageHelpers(page);
  expect(await checkForms(page, ctx)).toEqual([]);
});

test("a handler that splits the paste across three boxes lets paste work, and every box is put back", async ({
  page,
}) => {
  await page.goto("/forms/paste-blocked/pass");
  await page.evaluate(() => {
    const form = document.querySelector("form");
    if (!form) return;
    form.innerHTML = [1, 2, 3]
      .map(
        (n) =>
          `<label for="box${n}">Kode ${n}</label><input id="box${n}" type="password" maxlength="1" autocomplete="one-time-code" value="${n}">`,
      )
      .join("");
    const boxes = [...form.querySelectorAll<HTMLInputElement>("input")];
    boxes[0]?.addEventListener("paste", (event) => {
      event.preventDefault();
      const text = event.clipboardData?.getData("text/plain") ?? "";
      boxes.forEach((box, index) => {
        box.value = text[index] ?? "";
      });
    });
  });
  await installPageHelpers(page);
  expect(await checkForms(page, ctx)).toEqual([]);
  expect(
    await page.locator("input").evaluateAll((all) => all.map((i) => (i as HTMLInputElement).value)),
  ).toEqual(["1", "2", "3"]);
});

test("a handler that keeps only the digits of the paste lets paste work, and the box is put back", async ({
  page,
}) => {
  // A PIN field that filters the paste writes "11" from "ward-a11y".
  await page.goto("/forms/paste-blocked/pass");
  await page.evaluate(() => {
    const field = document.querySelector<HTMLInputElement>("#password");
    field?.addEventListener("paste", (event) => {
      event.preventDefault();
      field.value = (event.clipboardData?.getData("text/plain") ?? "").replace(/\D/g, "");
    });
  });
  await installPageHelpers(page);
  expect(await checkForms(page, ctx)).toEqual([]);
  expect(await page.locator("#password").inputValue()).toBe("");
});

test("a paste block next to a focus handler that trims another field is caught", async ({
  page,
}) => {
  // The trim changes the user name when the check focuses the password
  // field. That change holds none of the pasted text, so it is no paste.
  await page.goto("/forms/paste-blocked/pass");
  await page.evaluate(() => {
    document
      .querySelector("form")
      ?.insertAdjacentHTML(
        "afterbegin",
        '<label for="user">Brukernavn</label><input id="user" type="text" autocomplete="username" value="kari ">',
      );
    const field = document.querySelector("#password");
    field?.addEventListener("focus", () => {
      const user = document.querySelector<HTMLInputElement>("#user");
      if (user) user.value = user.value.trim();
    });
    field?.addEventListener("paste", (event) => event.preventDefault());
  });
  await installPageHelpers(page);
  const findings = await checkForms(page, ctx);
  expect(findings.map((found) => [found.rule, found.target])).toEqual([
    ["forms/paste-blocked", "#password"],
  ]);
});

test("a missing, empty or on autocomplete fails, and the message says which", async ({ page }) => {
  const findings = await formsOn(page, "/forms/autocomplete/fail");
  expect(findings.map((found) => [found.rule, found.target])).toEqual([
    ["forms/autocomplete", "#email"],
    ["forms/autocomplete", "#tel"],
    ["forms/autocomplete", "#password"],
  ]);
  expect(findings[0]?.message).toContain("has no autocomplete attribute");
  expect(findings[1]?.message).toContain("has an empty autocomplete attribute");
  expect(findings[2]?.message).toContain('has autocomplete="on", which names no token');
});
