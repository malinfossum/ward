import { expect, type Page, test } from "@playwright/test";
import type { Heard } from "../src/recorder.ts";
import { QUIET_MS, watch } from "../src/recorder.ts";
import { open } from "./scenario.ts";

// Runs a script in the page as the action and returns what was heard.
async function heard(page: Page, script: string, before?: string): Promise<Heard[]> {
  await open(page, "/recorder");
  if (before) await page.evaluate(before);
  const { log } = await watch(page, () => page.evaluate(script), { patience: QUIET_MS });
  return log;
}
const texts = (log: Heard[]): string[] => log.map((one) => `${one.target}: ${one.text}`);

test("a clear and a write in one tick are one entry, and a clear alone is none", async ({
  page,
}) => {
  const log = await heard(
    page,
    `{ const el = document.querySelector("#polite"); el.textContent = "A"; el.textContent = ""; el.textContent = "B"; setTimeout(() => { el.textContent = ""; }, 50); }`,
  );
  expect(texts(log)).toEqual(["#polite: B"]);
  expect(log[0]).toMatchObject({ existed: true, prefilled: false, hidden: false, exposed: true });
});

test("the same text written again is a second entry", async ({ page }) => {
  const write = `document.querySelector("#polite").textContent = "A"`;
  const log = await heard(page, `{ ${write}; setTimeout(() => { ${write}; }, 100); }`);
  expect(texts(log)).toEqual(["#polite: A", "#polite: A"]);
});

test("a write 300 ms after the action returned is heard", async ({ page }) => {
  const log = await heard(
    page,
    `setTimeout(() => { document.querySelector("#polite").textContent = "Sent"; }, 300), undefined`,
  );
  expect(texts(log)).toEqual(["#polite: Sent"]);
});

test("a class, a style and a removal inside a filled region are no entry", async ({ page }) => {
  const log = await heard(
    page,
    `{ const el = document.querySelector("#polite"); el.className = "x"; el.style.color = "red"; el.lastElementChild.remove(); }`,
    `document.querySelector("#polite").innerHTML = "<b>A</b><i>B</i>"`,
  );
  expect(texts(log)).toEqual([]);
});

test("text a class change shows inside a region is an entry", async ({ page }) => {
  const log = await heard(
    page,
    `document.querySelector("#polite b").hidden = false`,
    `document.querySelector("#polite").innerHTML = "<b hidden>Vist</b>"`,
  );
  expect(texts(log)).toEqual(["#polite: Vist"]);
});

test("text an ancestor's class, a data attribute or a style sheet shows is an entry", async ({
  page,
}) => {
  const region = `document.querySelector("#polite").innerHTML = "<b class=msg>Vist</b>"; document.head.insertAdjacentHTML("beforeend", "<style>.msg { display: none } .saved .msg, [data-state=on] .msg { display: inline }</style>")`;
  for (const show of [
    `document.body.className = "saved"`,
    `document.body.dataset.state = "on"`,
    `document.head.lastElementChild.remove()`,
  ]) {
    expect(texts(await heard(page, `${show}; undefined`, region)), show).toEqual(["#polite: Vist"]);
  }
});

test("hiding or removing a part in the middle of a region is no entry", async ({ page }) => {
  const three = `document.querySelector("#polite").innerHTML = "<b>A</b> <b>B</b> <b>C</b>"`;
  const second = `document.querySelector("#polite b:nth-of-type(2)")`;
  expect(texts(await heard(page, `${second}.hidden = true`, three))).toEqual([]);
  const remove = `{ ${second}.remove(); document.querySelector("#polite b").style.top = "1px"; }`;
  expect(texts(await heard(page, remove, three))).toEqual([]);
});

test("a region whose wrapper is drawn anew is a replacement", async ({ page }) => {
  const box = `<section><div role="status"></div></section>`;
  const log = await heard(
    page,
    `document.querySelector("section").outerHTML = '<section id="new"><div role="status">Ny</div></section>'`,
    `document.body.insertAdjacentHTML("beforeend", '${box}')`,
  );
  expect(log.map((one) => [one.target, one.replaced])).toEqual([["#new > div", true]]);
});

test("a filled region that left does not make a later, unrelated one a replacement", async ({
  page,
}) => {
  const log = await heard(
    page,
    `document.querySelector("main").insertAdjacentHTML("beforeend", '<div id="other" role="status">Ny</div>')`,
    `document.querySelector("#polite").textContent = "Gammel"; setTimeout(() => document.querySelector("#polite").remove(), 0); undefined`,
  );
  expect(log.map((one) => [one.target, one.existed, one.replaced])).toEqual([
    ["#other", false, false],
  ]);
});

test("of two open modals, the one opened last is the one that is read", async ({ page }) => {
  const log = await heard(
    page,
    `document.querySelector("#in").textContent = "Slettet"`,
    `document.body.insertAdjacentHTML("beforeend", '<dialog id="top"><p id="in" role="status"></p></dialog><dialog id="under">Under</dialog>'); document.querySelector("#under").showModal(); document.querySelector("#top").showModal()`,
  );
  expect(log.map((one) => [one.target, one.hidden])).toEqual([["#in", false]]);
});

test("a line break and two blocks part the words, in what is heard and what is seen", async ({
  page,
}) => {
  const log = await heard(
    page,
    `document.querySelector("#polite").innerHTML = "Lagret<br>12 treff"`,
  );
  expect(log.map((one) => one.text)).toEqual(["Lagret 12 treff"]);
  await page.evaluate(() => {
    document.body.insertAdjacentHTML("beforeend", "<div><p>Sendt</p><p>i dag</p></div>");
  });
  expect(await page.evaluate(() => globalThis.__wardA11yRecorder.shows("Sendt i dag"))).toBe(true);
});

test("a region that mounts before the first click was there when the action began", async ({
  page,
}) => {
  await open(page, "/recorder");
  await page.evaluate(() => {
    setTimeout(() => {
      document.body.insertAdjacentHTML(
        "beforeend",
        `<p id="lazy" role="status"></p><button onclick="document.querySelector('#lazy').textContent = 'Klar'">Lagre</button>`,
      );
    }, 300);
  });
  const { log } = await watch(page, () => page.getByRole("button").click(), { patience: QUIET_MS });
  expect(log.map((one) => [one.target, one.existed])).toEqual([["#lazy", true]]);
});

test("open, closed and declared shadow roots are heard, and named by their host", async ({
  page,
}) => {
  const log = await heard(
    page,
    `openRegion.textContent = "A"; closedRegion.textContent = "B"; document.querySelector("#declared").shadowRoot.querySelector("div").textContent = "C"; undefined`,
  );
  expect(texts(log).sort()).toEqual([
    "#closed-host >>> div: B",
    "#declared >>> #inner: C",
    "#open-host >>> div: A",
  ]);
  expect(log.every((one) => one.existed)).toBe(true);
});

test("focus that moves inside one shadow root is a move, open or closed", async ({ page }) => {
  await open(page, "/recorder");
  const moved = await page.evaluate(() => {
    return (["open", "closed"] as const).map((mode) => {
      const host = document.createElement("div");
      host.id = mode;
      document.body.append(host);
      const root = host.attachShadow({ mode });
      root.innerHTML = "<button>A</button><button>B</button>";
      const [a, b] = root.querySelectorAll("button");
      a?.focus();
      const recorder = globalThis.__wardA11yRecorder;
      const mark = recorder.mark();
      b?.focus();
      const { target, moved: did } = recorder.focusNow(mark);
      return [target, did, recorder.focusedSince(mark).length];
    });
  });
  expect(moved).toEqual([
    ["#open >>> button:nth-of-type(2)", true, 2],
    ["#closed >>> button:nth-of-type(2)", true, 2],
  ]);
});

test("a shadow root made during the action is heard", async ({ page }) => {
  const log = await heard(
    page,
    `{ const host = document.createElement("div"); host.id = "late"; document.body.append(host); const root = host.attachShadow({ mode: "closed" }); root.innerHTML = '<p role="status"></p>'; setTimeout(() => { root.firstChild.textContent = "D"; }, 100); }`,
  );
  expect(texts(log)).toEqual(["#late >>> p: D"]);
  expect(log[0]?.existed).toBe(false);
});

test("an open shadow root that arrives in later HTML is heard", async ({ page }) => {
  const log = await heard(
    page,
    `document.querySelector("#late div").shadowRoot.querySelector("p").textContent = "E"; undefined`,
    `{ const box = document.createElement("div"); box.id = "late"; document.body.append(box); box.setHTMLUnsafe('<div><template shadowrootmode="open"><p role="status"></p></template></div>'); }`,
  );
  expect(texts(log)).toEqual(["#late > div >>> p: E"]);
});

test("a region added and filled in one tick is one entry that came in filled", async ({ page }) => {
  const log = await heard(
    page,
    `{ const el = document.createElement("div"); el.id = "new"; el.setAttribute("role", "status"); document.body.append(el); el.append("F"); }`,
  );
  expect(texts(log)).toEqual(["#new: F"]);
  expect(log[0]).toMatchObject({ inserted: true, existed: false, replaced: false });
});

test("one region that left is replaced by one new region, not by two", async ({ page }) => {
  const add = (id: string) =>
    `document.body.insertAdjacentHTML("beforeend", '<div id="${id}" role="status">G</div>');`;
  const log = await heard(
    page,
    `document.querySelector("#polite").remove(); ${add("one")} ${add("two")} undefined`,
  );
  expect(log.map((one) => [one.target, one.replaced])).toEqual([
    ["#one", true],
    ["#two", false],
  ]);
});

test("a region an app mounts while a new page still loads came with that page", async ({
  page,
}) => {
  await page.route("**/slow.png", async (route) => {
    await new Promise((done) => setTimeout(done, 300));
    await route.fulfill({ status: 404 });
  });
  await page.route("**/app", (route) =>
    route.fulfill({
      contentType: "text/html; charset=utf-8",
      body: `<!doctype html><title>App</title><main><h1>App</h1><img src="/slow.png" alt=""></main><script>
        document.addEventListener("DOMContentLoaded", () => setTimeout(() => {
          document.body.insertAdjacentHTML("beforeend", '<div id="app" role="status"></div><div id="flash" role="status">Velkommen</div>');
        }, 50));</script>`,
    }),
  );
  await open(page, "/recorder");
  const { log } = await watch(
    page,
    async () => {
      await page.goto("/app");
      await page.evaluate(`document.querySelector("#app").textContent = "Klar"`);
    },
    { patience: QUIET_MS },
  );
  // What came filled with the page is no message.
  expect(texts(log)).toEqual(["#app: Klar"]);
  expect(log[0]?.existed).toBe(true);
});

test("aria-live=off inside a region is silent, and an alert in a toast container is one entry", async ({
  page,
}) => {
  const log = await heard(
    page,
    `document.querySelector("#quiet").textContent = "Stille"; document.querySelector("#toasts").insertAdjacentHTML("beforeend", '<div role="alert">Lagret</div>'); undefined`,
  );
  expect(texts(log)).toEqual(["#toasts: Lagret"]);
  expect(log[0]?.existed).toBe(true);
});

test("the text is what a screen reader gets: blocks apart, icons out, images by their alt", async ({
  page,
}) => {
  const log = await heard(
    page,
    `document.querySelector("#polite").innerHTML = '<p>Lagret</p><p><span aria-hidden="true">✓</span>12 <img alt="treff" src="data:,"></p><p hidden>Nei</p>'; undefined`,
  );
  expect(log.map((one) => one.text)).toEqual(["Lagret 12 treff"]);
});

test("ariaNotify() is recorded from the first inline script on, with its priority", async ({
  page,
}) => {
  await open(page, "/recorder");
  const first = await page.evaluate(() => globalThis.__wardA11yRecorder.since(0).log);
  expect(first.map((one) => one.text)).toEqual(["Fra første skript"]);
  const { log } = await watch(
    page,
    () => page.evaluate(`document.querySelector("h1").ariaNotify("Nå", { priority: "high" })`),
    { patience: QUIET_MS },
  );
  expect(log).toHaveLength(1);
  expect(log[0]).toMatchObject({ channel: "notify", politeness: "assertive", text: "Nå" });
});

test("the log keeps what came before a page load, and starts again after it", async ({ page }) => {
  await open(page, "/recorder");
  const { log, reloaded } = await watch(
    page,
    async () => {
      await page.evaluate(`document.querySelector("#polite").textContent = "Før"`);
      await page.waitForTimeout(150);
      await page.goto("/recorder?ny");
      await page.evaluate(`document.querySelector("#polite").textContent = "Etter"`);
    },
    { patience: QUIET_MS },
  );
  expect(reloaded).toBe(true);
  expect(texts(log)).toEqual(["#polite: Før", "document: Fra første skript", "#polite: Etter"]);
  expect(log.at(-1)?.existed).toBe(true);
});

test("nothing is lost while the page is busy and writes 40 messages", async ({ page }) => {
  const log = await heard(
    page,
    `(async () => { const el = document.querySelector("#polite"); for (let n = 0; n < 40; n++) { el.textContent = "m" + n; const until = performance.now() + 20; while (performance.now() < until); await new Promise((done) => setTimeout(done)); } })()`,
  );
  expect(log.map((one) => one.text)).toEqual(Array.from({ length: 40 }, (_, n) => `m${n}`));
});

test("the action's own error is the one that is thrown", async ({ page }) => {
  await open(page, "/recorder");
  const fail = watch(
    page,
    () => {
      throw new Error("Knappen finnes ikke");
    },
    { patience: QUIET_MS },
  );
  await expect(fail).rejects.toThrow("Knappen finnes ikke");
});

test("a helper before the first load says so", async ({ page }) => {
  await expect(watch(page, () => undefined, { patience: 0 })).rejects.toThrow(
    /no page is open yet/,
  );
});

test("a strict Content-Security-Policy does not stop the recorder", async ({ page }) => {
  await open(page, "/axe/csp.html");
  const { log } = await watch(page, () => page.evaluate(`document.ariaNotify("Hei")`), {
    patience: 0,
  });
  expect(log.map((one) => one.text)).toEqual(["Hei"]);
});

test("a modal that closes gives back a message that was there, and that is no entry", async ({
  page,
}) => {
  await open(page, "/recorder");
  await page.evaluate(() => {
    document.body.insertAdjacentHTML("beforeend", "<dialog>Dialog</dialog>");
    const polite = document.querySelector("#polite");
    if (polite) polite.textContent = "Før";
  });
  const { log } = await watch(
    page,
    () =>
      page.evaluate(async () => {
        const dialog = document.querySelector("dialog");
        dialog?.showModal();
        await new Promise((done) => setTimeout(done, 50));
        dialog?.close();
      }),
    { patience: QUIET_MS },
  );
  expect(texts(log)).toEqual([]);
});

test("a message written behind a modal is an entry that says it was hidden", async ({ page }) => {
  const log = await heard(
    page,
    `(async () => { const dialog = document.querySelector("dialog"); dialog.showModal(); document.querySelector("#polite").textContent = "Bak"; await new Promise((done) => setTimeout(done, 50)); dialog.close(); })()`,
    `document.body.insertAdjacentHTML("beforeend", "<dialog>Dialog</dialog>")`,
  );
  expect(log.map((one) => [one.text, one.hidden, one.exposed])).toEqual([
    ["Bak", true, false],
    ["Bak", true, true],
  ]);
});
