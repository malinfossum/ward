import { expect, type Page, test } from "@playwright/test";
import { checkAxe } from "../src/checks/axe.ts";
import { checkMotion, recordAnimations } from "../src/checks/motion.ts";
import type { CheckContext } from "../src/checks/types.ts";
import { installPageHelpers } from "../src/inpage.ts";
import { waitUntilReady } from "../src/route.ts";

const ctx: CheckContext = { where: "/fixture", lang: "nb", theme: "dark", primary: true };

// The route test installs the animation recorder before the first load, so
// every page here is opened the same way.
async function open(page: Page, path: string): Promise<void> {
  await recordAnimations(page);
  await page.goto(path);
}

async function motionOn(page: Page, path: string) {
  await open(page, path);
  await installPageHelpers(page);
  return checkMotion(page, ctx);
}

const RULES_HERE = ["motion/reduced", "motion/long"];

for (const rule of RULES_HERE) {
  test(`${rule}: the failing page fails with exactly this rule`, async ({ page }) => {
    const findings = await motionOn(page, `/${rule}/fail`);
    expect([...new Set(findings.map((found) => found.rule))]).toEqual([rule]);
  });

  test(`${rule}: the passing page is clean`, async ({ page }) => {
    expect(await motionOn(page, `/${rule}/pass`)).toEqual([]);
  });
}

test("an infinite animation is named as running forever", async ({ page }) => {
  const [found] = await motionOn(page, "/motion/long/fail");
  expect(found).toMatchObject({ rule: "motion/long", label: "warning", target: "#spinner" });
  expect(found?.message).toContain("spin (runs forever)");
});

test("an element and its ::before that both animate are one finding", async ({ page }) => {
  await open(page, "/motion/reduced/pass");
  await page.evaluate(() => {
    document.head.insertAdjacentHTML(
      "beforeend",
      "<style>#twice, #twice::before { animation: slide 4s linear; } #twice::before { content: '-'; }</style>",
    );
    document.querySelector("main")?.insertAdjacentHTML("beforeend", '<p id="twice">To ganger.</p>');
  });
  await installPageHelpers(page);
  const findings = await checkMotion(page, ctx);
  expect(findings.map((found) => [found.rule, found.target])).toEqual([
    ["motion/reduced", "#twice"],
  ]);
  expect(findings[0]?.message).toContain("slide on ::before");
});

test("an animation inside an open shadow root is found and named by its host", async ({ page }) => {
  await open(page, "/motion/reduced/pass");
  await page.evaluate(() => {
    const host = document.createElement("div");
    host.id = "host";
    document.querySelector("main")?.append(host);
    const root = host.attachShadow({ mode: "open" });
    root.innerHTML =
      "<style>@keyframes fade { to { opacity: 0.5; } } p { animation: fade 4s linear; }</style><p>Skygge.</p>";
  });
  await installPageHelpers(page);
  const findings = await checkMotion(page, ctx);
  expect(findings.map((found) => [found.rule, found.target])).toEqual([
    ["motion/reduced", "#host"],
  ]);
  expect(findings[0]?.message).toContain("in its shadow root");
});

test("the check puts reduced motion back, and what only ran with motion allowed stops", async ({
  page,
}) => {
  await motionOn(page, "/motion/long/fail");
  const after = await page.evaluate(() => ({
    reduce: matchMedia("(prefers-reduced-motion: reduce)").matches,
    running: document.getAnimations().filter((animation) => animation.playState === "running")
      .length,
  }));
  expect(after).toEqual({ reduce: true, running: 0 });
});

test("a finished or paused animation is not running", async ({ page }) => {
  await open(page, "/motion/reduced/pass");
  await page.evaluate(() => {
    document.head.insertAdjacentHTML(
      "beforeend",
      "<style>#done { animation: slide 10ms linear; } #held { animation: slide 4s linear paused; }</style>",
    );
    document
      .querySelector("main")
      ?.insertAdjacentHTML("beforeend", '<p id="done">Ferdig.</p><p id="held">Pauset.</p>');
  });
  await page.waitForTimeout(200);
  await installPageHelpers(page);
  expect(await checkMotion(page, ctx)).toEqual([]);
});

test("a spinner inside an opacity 0 wrapper and one under visibility hidden are not motion", async ({
  page,
}) => {
  // A loader that faded out, and one hidden by visibility: both spin on
  // under reduced motion, and nobody sees them.
  await open(page, "/motion/reduced/pass");
  await page.evaluate(() => {
    document.head.insertAdjacentHTML(
      "beforeend",
      "<style>@keyframes spin { to { transform: rotate(1turn); } } .spinner { animation: spin 1s linear infinite; }</style>",
    );
    document
      .querySelector("main")
      ?.insertAdjacentHTML(
        "beforeend",
        '<div id="faded" style="opacity: 0"><div><p class="spinner">Laster.</p></div></div><div id="unseen" style="visibility: hidden"><p class="spinner">Laster.</p></div>',
      );
  });
  await installPageHelpers(page);
  expect(await checkMotion(page, ctx)).toEqual([]);
});

test("an element whose own keyframes start at opacity 0 and move still counts", async ({
  page,
}) => {
  await open(page, "/motion/reduced/pass");
  await page.evaluate(() => {
    document.head.insertAdjacentHTML(
      "beforeend",
      "<style>@keyframes enter { from { opacity: 0; transform: translateY(2rem); } to { opacity: 1; transform: none; } } #enter { animation: enter 4s linear; }</style>",
    );
    document
      .querySelector("main")
      ?.insertAdjacentHTML("beforeend", '<p id="enter">Kommer inn.</p>');
  });
  await installPageHelpers(page);
  const findings = await checkMotion(page, ctx);
  expect(findings.map((found) => [found.rule, found.target])).toEqual([
    ["motion/reduced", "#enter"],
  ]);
});

test("the usual reduced-motion reset is no motion while a staggered delay or a transition delay runs", async ({
  page,
}) => {
  // The reset sets every duration to 0.01ms and keeps the delays, so some
  // list items and the transition are still in their delay at the read.
  await open(page, "/motion/reduced/pass");
  await page.evaluate(() => {
    document.head.insertAdjacentHTML(
      "beforeend",
      "<style>@media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation-duration: 0.01ms !important; animation-iteration-count: 1 !important; transition-duration: 0.01ms !important; } } @keyframes rise { from { transform: translateY(1rem); } } .item { animation: rise 0.4s ease both; } #fade { opacity: 0; transition: opacity 0.4s ease 3s; } #fade.shown { opacity: 1; }</style>",
    );
    const items = ["Én", "To", "Tre", "Fire"]
      .map((name, index) => `<li class="item" style="animation-delay: ${index * 2}s">${name}</li>`)
      .join("");
    document
      .querySelector("main")
      ?.insertAdjacentHTML("beforeend", `<ul>${items}</ul><p id="fade">Toner inn.</p>`);
    const fade = document.querySelector("#fade");
    if (fade) {
      getComputedStyle(fade).opacity;
      fade.classList.add("shown");
    }
  });
  await installPageHelpers(page);
  expect(await checkMotion(page, ctx)).toEqual([]);
});

test("motion/long reads the active duration, not the delay before it", async ({ page }) => {
  // 2 s of delay and 4 s of motion end at 6 s; it moves for 4 s.
  await open(page, "/motion/long/pass");
  await page.evaluate(() => {
    document.head.insertAdjacentHTML(
      "beforeend",
      "<style>@media (prefers-reduced-motion: no-preference) { #late { animation: spin 4s linear 2s; } }</style>",
    );
    document
      .querySelector("main")
      ?.insertAdjacentHTML("beforeend", '<p id="late">Kommer senere.</p>');
  });
  await installPageHelpers(page);
  expect(await checkMotion(page, ctx)).toEqual([]);
});

test("an entrance animation that ignores reduced motion fails, however soon the read comes", async ({
  page,
}) => {
  await open(page, "/motion/reduced/entrance");
  await waitUntilReady(page, "#intro");
  await installPageHelpers(page);
  const findings = await checkMotion(page, ctx);
  expect(findings.map((found) => [found.rule, found.target])).toEqual([
    ["motion/reduced", "#intro"],
  ]);
});

test("an entrance animation that is over before the read still fails", async ({ page }) => {
  await open(page, "/motion/reduced/entrance");
  // Twice the animation's length: only the recorder can know it ran.
  await page.waitForTimeout(600);
  await installPageHelpers(page);
  const findings = await checkMotion(page, ctx);
  expect(findings.map((found) => [found.rule, found.target])).toEqual([
    ["motion/reduced", "#intro"],
  ]);
  expect(findings[0]?.message).toContain("rise");
});

test("text a script fades in once motion is allowed has finished fading when axe reads it", async ({
  page,
}) => {
  // A library that starts a 600 ms fade when the media query flips to
  // no-preference, which the motion check does for its second read. The
  // text passes contrast at full opacity.
  await open(page, "/motion/reduced/pass");
  await page.evaluate(() => {
    document
      .querySelector("main")
      ?.insertAdjacentHTML("beforeend", '<p id="faded-in">Tekst som toner inn.</p>');
    matchMedia("(prefers-reduced-motion: no-preference)").addEventListener("change", (event) => {
      if (!event.matches) return;
      document
        .querySelector("#faded-in")
        ?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 600 });
    });
  });
  await installPageHelpers(page);
  expect(await checkMotion(page, ctx)).toEqual([]);
  const findings = await checkAxe(page, ctx);
  expect(
    findings
      .filter((found) => found.target === "#faded-in" || found.rule.endsWith("/color-contrast"))
      .map((found) => [found.rule, found.target]),
  ).toEqual([]);
});
