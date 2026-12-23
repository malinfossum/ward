import { expect, test } from "@playwright/test";
import {
  type AnnouncementOptions,
  expectAnnouncement,
  expectNoAnnouncement,
} from "../src/checks/announce.ts";
import { ctx, names, open, press } from "./scenario.ts";

const soon: AnnouncementOptions = { timeout: 600 };
const loud: AnnouncementOptions = { ...soon, assertive: true };
interface Page {
  rule: string;
  page: string;
  text?: string;
  options?: AnnouncementOptions;
  target?: string;
}
const go = "#go";

// Each page fails with exactly its rule, on the element the finding names.
const FAIL: Page[] = [
  { rule: "announce/missing", page: "fail", target: "body" },
  { rule: "announce/missing", page: "in-dialog", target: "body" },
  { rule: "announce/silent", page: "fail", target: "body" },
  { rule: "announce/silent", page: "button-text", text: "Kopiert", target: "body" },
  { rule: "announce/silent", page: "container", target: "body" },
  { rule: "announce/repeated", page: "fail" },
  { rule: "announce/region-late", page: "fail", target: "body > div" },
  { rule: "announce/region-late", page: "filled", target: "body > div" },
  { rule: "announce/region-prefilled", page: "fail" },
  { rule: "announce/region-hidden", page: "fail" },
  { rule: "announce/region-hidden", page: "stays" },
  { rule: "announce/region-hidden", page: "replaced", target: "#box > div" },
  { rule: "announce/rich-content", page: "fail", text: "Lagret Angre" },
  { rule: "announce/too-long", page: "fail", text: "a".repeat(151) },
  { rule: "announce/assertive", page: "fail" },
  { rule: "announce/alert-injected", page: "fail", options: loud, target: "#alert" },
  { rule: "announce/aria-extras", page: "fail" },
  { rule: "announce/alert-plus-live", page: "fail", options: loud },
  { rule: "announce/partial", page: "fail", text: "Filter lagret" },
];
for (const { rule, page: name, text = "Lagret", options = soon, target = "#status" } of FAIL) {
  test(`${rule}/${name} fails with exactly that rule`, async ({ page }) => {
    await open(page, `/${rule}/${name}`);
    const found = await expectAnnouncement(page, ctx, text, press(page, go), options);
    expect(names(found)).toEqual([`${rule} ${target}`]);
  });
}

const PASS: Page[] = [
  { rule: "announce/missing", page: "pass" },
  { rule: "announce/missing", page: "focus" },
  { rule: "announce/missing", page: "opens-dialog" },
  { rule: "announce/silent", page: "pass" },
  { rule: "announce/repeated", page: "pass" },
  { rule: "announce/region-late", page: "pass" },
  { rule: "announce/region-prefilled", page: "pass" },
  { rule: "announce/region-hidden", page: "pass" },
  { rule: "announce/rich-content", page: "pass" },
  { rule: "announce/too-long", page: "pass", text: "a".repeat(150) },
  { rule: "announce/assertive", page: "pass" },
  { rule: "announce/assertive", page: "fail", options: loud },
  { rule: "announce/alert-injected", page: "pass", options: loud },
  { rule: "announce/aria-extras", page: "pass" },
  { rule: "announce/alert-plus-live", page: "pass", options: loud },
  { rule: "announce/partial", page: "pass", text: "Filter lagret" },
];
for (const { rule, page: name, text = "Lagret", options = soon } of PASS) {
  const how = options.assertive ? " as an assertive message" : "";
  test(`${rule}/${name} passes${how}`, async ({ page }) => {
    await open(page, `/${rule}/${name}`);
    expect(await expectAnnouncement(page, ctx, text, press(page, go), options)).toEqual([]);
  });
}

test("a message in the dialog a user is in already is not moved to by Tab", async ({ page }) => {
  await open(page, "/announce/missing/in-dialog");
  const byKey = async (): Promise<void> => {
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
  };
  const found = await expectAnnouncement(page, ctx, "Lagret", byKey, soon);
  expect(names(found)).toEqual(["announce/missing body"]);
});

test("a region outside an open modal dialog is hidden", async ({ page }) => {
  await open(page, "/announce/region-hidden/modal");
  await page.locator("#open").click();
  const found = await expectAnnouncement(page, ctx, "Lagret", press(page, go), soon);
  expect(names(found)).toEqual(["announce/region-hidden #status"]);
});

test("a longer message is my rule and never the WCAG label", async ({ page }) => {
  await open(page, "/announce/silent/longer");
  const [found] = await expectAnnouncement(page, ctx, "Lagret", press(page, go), soon);
  expect(found).toMatchObject({ rule: "announce/silent", label: "house", target: "#status" });
  expect(found?.message).toContain('"Lagret. 12 treff" was announced');
});

test("text only a screen reader could find is not text the page shows", async ({ page }) => {
  await open(page, "/announce/missing/fail");
  await page.addStyleTag({ content: "#note { position: absolute; clip-path: inset(50%); }" });
  const found = await expectAnnouncement(page, ctx, "Lagret", press(page, go), soon);
  expect(names(found)).toEqual(["announce/silent body"]);
});

test("text that comes with a new page is my rule and never the WCAG label", async ({ page }) => {
  await open(page, "/announce/missing/reload");
  const [found] = await expectAnnouncement(page, ctx, "Lagret", press(page, go), soon);
  expect(found).toMatchObject({ rule: "announce/silent", label: "house" });
  expect(found?.message).toContain("loaded a new page");
});

test("the second message in a region is judged as a first one is not", async ({ page }) => {
  await open(page, "/announce/missing/pass");
  expect(await expectAnnouncement(page, ctx, "Lagret", press(page, go), soon)).toEqual([]);
  const second = () =>
    page.evaluate(() => {
      const status = document.querySelector("#status");
      if (status) status.textContent = "Slettet";
    });
  expect(await expectAnnouncement(page, ctx, "Slettet", second, soon)).toEqual([]);
});

test("the second toast in a stack is what a screen reader reads there: the added part", async ({
  page,
}) => {
  await open(page, "/recorder");
  const toast = (text: string) => () =>
    page.evaluate((words) => {
      const item = document.createElement("p");
      item.textContent = words;
      document.querySelector("#toasts")?.append(item);
    }, text);
  expect(await expectAnnouncement(page, ctx, "Lagret", toast("Lagret"), soon)).toEqual([]);
  expect(await expectAnnouncement(page, ctx, "Slettet", toast("Slettet"), soon)).toEqual([]);
});

test("announce/unexpected fails on a message from an action that needs none", async ({ page }) => {
  await open(page, "/announce/unexpected/fail");
  const found = await expectNoAnnouncement(page, ctx, press(page, go));
  expect(names(found)).toEqual(["announce/unexpected #status"]);
  expect(found[0]?.rule).toBe("announce/unexpected");
  expect(found[0]?.message).toContain('"Åpnet"');
});

test("announce/unexpected passes a toggle, a class change and a cleared region", async ({
  page,
}) => {
  await open(page, "/announce/unexpected/pass");
  await expect(page.locator("#status")).toHaveText("Lastet");
  expect(await expectNoAnnouncement(page, ctx, press(page, go))).toEqual([]);
});

test("focus/on-body fails when the button with focus removes itself", async ({ page }) => {
  await open(page, "/focus/on-body/fail");
  const found = await expectAnnouncement(page, ctx, "Slettet", press(page, go), soon);
  expect(names(found)).toEqual(["focus/on-body body"]);
  expect(found[0]?.rule).toBe("focus/on-body");
});

test("focus/on-body passes when focus moves on, and when nothing ever had it", async ({ page }) => {
  await open(page, "/focus/on-body/pass");
  expect(await expectNoAnnouncement(page, ctx, () => undefined)).toEqual([]);
  expect(await expectAnnouncement(page, ctx, "Slettet", press(page, go), soon)).toEqual([]);
});
