import { expect, test } from "@playwright/test";
import { auditDialog } from "../src/checks/dialog.ts";
import { ctx, names, open, press, show, soon } from "./scenario.ts";

const button = "#open";

// The rule a page is for, the page, and what auditDialog() finds on it.
const PAGES: [rule: string, page: string, found: string[]][] = [
  ["dialog/focus-in", "fail", ["dialog/focus-in #dialog"]],
  // The library focused a box around the dialog, which reads no name.
  ["dialog/focus-in", "wrapper", ["dialog/focus-in #dialog"]],
  ["dialog/focus-escapes", "fail", ["dialog/focus-escapes #dialog"]],
  ["dialog/focus-escapes", "backward", ["dialog/focus-escapes #dialog"]],
  ["dialog/focus-escapes", "date", ["dialog/focus-escapes #dialog"]],
  ["dialog/escape", "fail", ["dialog/escape #dialog"]],
  ["dialog/focus-return", "fail", ["dialog/focus-return #dialog"]],
  ["dialog/focus-return", "gone", ["focus/on-body body"]],
  ["dialog/focus-in", "pass", []],
  ["dialog/focus-escapes", "pass", []],
  ["dialog/focus-escapes", "fetched", []],
  ["dialog/focus-escapes", "one-button", []],
  ["dialog/escape", "tooltip", []],
  ["dialog/escape", "pass", []],
  ["dialog/focus-return", "pass", []],
];
for (const [rule, name, expected] of PAGES) {
  test(`${rule}/${name} gives ${expected.join(", ") || "nothing"}`, async ({ page }) => {
    await open(page, `/${rule}/${name}`);
    expect(names(await auditDialog(page, ctx, press(page, button), soon))).toEqual(expected);
  });
}

test("a key opens the dialog as well as a click", async ({ page }) => {
  await open(page, "/dialog/escape/pass");
  await page.locator(button).focus();
  expect(await auditDialog(page, ctx, () => page.keyboard.press("Enter"), soon)).toEqual([]);
  await expect(page.locator(button)).toBeFocused();
});

test("Shift+Tab out of a dialog is named in the message", async ({ page }) => {
  await open(page, "/dialog/focus-escapes/backward");
  const [found] = await auditDialog(page, ctx, press(page, button), soon);
  expect(found?.message).toContain("Shift+Tab moved focus out of the open dialog, to #other");
});

test("axe reads the dialog and nothing behind it", async ({ page }) => {
  await open(page, "/dialog/focus-in/no-name");
  const found = await auditDialog(page, ctx, press(page, button), soon);
  // The page behind has a button with no name too.
  expect(names(found)).toEqual(["axe/button-name #first"]);
});

test("a dialog that never opens is an error and no finding", async ({ page }) => {
  await open(page, "/dialog/escape/pass");
  await expect(auditDialog(page, ctx, press(page, "#other"), soon)).rejects.toThrow(
    /no dialog opened/,
  );
});

test("a dialog a script opened has no opener, which is an error", async ({ page }) => {
  await open(page, "/dialog/escape/pass");
  const script = () => page.evaluate(() => document.querySelector("dialog")?.showModal());
  await expect(auditDialog(page, ctx, script, soon)).rejects.toThrow(/saw no element with focus/);
});

test("an action that loads a new page is an error", async ({ page }) => {
  await open(page, "/dialog/escape/pass");
  const load = () => page.goto("/dialog/escape/fail");
  await expect(auditDialog(page, ctx, load, soon)).rejects.toThrow(/opened a new page/);
});

for (const closed of ["inert", 'aria-hidden="true"']) {
  test(`a dialog that stays rendered while closed counts as closed (${closed})`, async ({
    page,
  }) => {
    await open(page, "/dialog/escape/pass");
    await page.evaluate((state) => {
      const [name = "", value = ""] = state.replaceAll('"', "").split("=");
      document.body.innerHTML = `<main><h1>Side</h1><button id="open" type="button" style="min-height: 44px">Filter</button></main><div id="dialog" role="dialog" aria-modal="true" aria-label="Filter" ${state} style="transform: translateX(-100%)"><button id="close" type="button" style="min-height: 44px">Lukk</button></div>`;
      const opener = document.querySelector<HTMLElement>("#open");
      const box = document.querySelector<HTMLElement>("#dialog");
      const button = document.querySelector<HTMLElement>("#close");
      opener?.addEventListener("click", () => {
        box?.removeAttribute(name);
        if (box) box.style.transform = "none";
        button?.focus();
      });
      box?.addEventListener("keydown", (event) => {
        if (event.key === "Tab") event.preventDefault();
        if (event.key !== "Escape") return;
        box.setAttribute(name, value);
        box.style.transform = "translateX(-100%)";
        opener?.focus();
      });
    }, closed);
    expect(names(await auditDialog(page, ctx, press(page, button), soon))).toEqual([]);
  });
}

test("a drawer in a shadow root counts as closed while its host is inert", async ({ page }) => {
  await show(
    page,
    `<main><h1>Side</h1><button id="open" type="button" style="min-height: 44px">Filter</button></main><my-drawer inert></my-drawer>`,
  );
  await page.evaluate(() => {
    const host = document.querySelector<HTMLElement>("my-drawer");
    const opener = document.querySelector<HTMLElement>("#open");
    const root = host?.attachShadow({ mode: "open" });
    if (!host || !root) return;
    root.innerHTML = `<div role="dialog" aria-modal="true" aria-label="Filter"><button type="button" style="min-height: 44px">Lukk</button></div>`;
    opener?.addEventListener("click", () => {
      host.inert = false;
      root.querySelector("button")?.focus();
    });
    root.addEventListener("keydown", (event) => {
      const { key } = event as KeyboardEvent;
      if (key === "Tab") event.preventDefault();
      if (key !== "Escape") return;
      host.inert = true;
      opener?.focus();
    });
  });
  expect(names(await auditDialog(page, ctx, press(page, button), soon))).toEqual([]);
});

// The way out of an open dialog that nobody told the screen reader about.
test("a dialog that opens under aria-hidden is named as hidden from screen readers", async ({
  page,
}) => {
  await show(
    page,
    `<div id="root"><button id="open" type="button" onclick="root.setAttribute('aria-hidden', 'true'); root.insertAdjacentHTML('beforeend', '<div id=box role=dialog tabindex=-1>Hei</div>'); box.focus()">Filter</button></div>`,
  );
  await expect(auditDialog(page, ctx, press(page, button), soon)).rejects.toThrow(
    /the dialog #box opened inside an element with aria-hidden="true" or inert/,
  );
});

// Its own attribute is right while it is closed, so the message must not say to take it off.
test("a drawer the action only puts on the page, still closed, is no dialog that opened", async ({
  page,
}) => {
  await show(
    page,
    `<button id="open" type="button" onclick="document.body.insertAdjacentHTML('beforeend', '<div id=drawer role=dialog aria-hidden=true>Hei</div>')">Filter</button>`,
  );
  await expect(auditDialog(page, ctx, press(page, button), soon)).rejects.toThrow(
    /no dialog opened/,
  );
});

// showModal() takes a dialog out of an ancestor's inert, and not out of its aria-hidden.
test("a modal dialog in an inert parent counts as open", async ({ page }) => {
  await show(
    page,
    `<main><h1>Side</h1><button id="open" type="button" style="min-height: 44px" onclick="root.inert = true; box.showModal()">Filter</button></main><div id="root"><dialog id="box" aria-label="Filter" onclose="root.inert = false"><button type="button" style="min-height: 44px">Lukk</button></dialog></div>`,
  );
  expect(names(await auditDialog(page, ctx, press(page, button), soon))).toEqual([]);
});
