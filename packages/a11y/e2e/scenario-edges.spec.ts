import { expect, test } from "@playwright/test";
import { expectAnnouncement, expectNoAnnouncement } from "../src/checks/announce.ts";
import { auditDialog } from "../src/checks/dialog.ts";
import { expectFormErrors } from "../src/checks/formErrors.ts";
import { expectRouteChange } from "../src/checks/routeChange.ts";
import { ctx, names, press, show } from "./scenario.ts";

// Markup the helpers judged wrongly before, one case each. The first word of
// a title is the helper.

const soon = { timeout: 600 };
const onGo = (script: string): string =>
  `<script>const at = (css) => document.querySelector(css);
  at("#go").addEventListener("click", (event) => { event.preventDefault(); ${script} });</script>`;
const button = `<button id="go">Kjør</button>`;

// --- Focus that only mentions the text ---

const PART: [what: string, body: string, script: string][] = [
  [
    "a heading that holds the word",
    `<h1>Filter</h1>${button}<p id="note"></p><h2 tabindex="-1">Lagret innhold</h2>`,
    `at("#note").textContent = "Lagret"; at("h2").focus();`,
  ],
  [
    "a message that says the opposite",
    `<h1>Filter</h1>${button}<p id="note" tabindex="-1"></p>`,
    `at("#note").textContent = "Ikke Lagret"; at("#note").focus();`,
  ],
  [
    "a dialog that says the opposite",
    `<h1>Filter</h1>${button}<dialog><p>Filteret ble ikke Lagret</p><button>OK</button></dialog>`,
    `at("dialog").showModal();`,
  ],
  [
    "a list with the word as an option",
    `<h1>Filter</h1>${button}<label>Vis <select><option>Alle</option><option>Lagret</option></select></label>`,
    `at("select").focus();`,
  ],
];
for (const [what, body, script] of PART) {
  test(`announce: focus on ${what} does not say it`, async ({ page }) => {
    await show(page, body + onGo(script));
    const found = await expectAnnouncement(page, ctx, "Lagret", press(page, "#go"), soon);
    expect(names(found)).toEqual(["announce/silent body"]);
  });
}

test("announce: focus on a box with a heading and the message says it", async ({ page }) => {
  await show(
    page,
    `<h1>Filter</h1>${button}<div id="box" tabindex="-1" hidden><h2>Ferdig</h2><p>Lagret</p></div>${onGo(`at("#box").hidden = false; at("#box").focus();`)}`,
  );
  expect(await expectAnnouncement(page, ctx, "Lagret", press(page, "#go"), soon)).toEqual([]);
});

test("announce: a text that describes an element inside a shadow root is read with it", async ({
  page,
}) => {
  await show(
    page,
    `<h1>Filter</h1>${button}<div id="host"></div>${onGo(`
      const root = at("#host").attachShadow({ mode: "open" });
      root.innerHTML = '<p id="note">Lagret</p><button aria-describedby="note">Lukk</button>';
      root.querySelector("button").focus();`)}`,
  );
  expect(await expectAnnouncement(page, ctx, "Lagret", press(page, "#go"), soon)).toEqual([]);
});

// --- Hidden parts of a region ---

for (const hidden of [
  `aria-hidden="true"`,
  `style="display: none"`,
  `style="visibility: hidden"`,
]) {
  const region = `<h1>Filter</h1>${button}<div id="status" role="status"><span></span><b ${hidden}>5</b></div>`;

  test(`announce: a countdown with ${hidden} in a region is not heard`, async ({ page }) => {
    await show(
      page,
      region +
        onGo(`at("span").textContent = "Lagret"; let left = 5;
          setInterval(() => { at("b").textContent = String(--left); }, 60);`),
    );
    expect(await expectAnnouncement(page, ctx, "Lagret", press(page, "#go"), soon)).toEqual([]);
  });

  test(`announce: a change with ${hidden} in a region says nothing`, async ({ page }) => {
    await show(page, region + onGo(`at("b").textContent = "4";`));
    await page.evaluate(() => {
      const [span] = document.getElementsByTagName("span");
      if (span) span.textContent = "Lagret";
    });
    expect(await expectNoAnnouncement(page, ctx, press(page, "#go"))).toEqual([]);
    const found = await expectAnnouncement(page, ctx, "Lagret", press(page, "#go"), soon);
    expect(names(found)).toEqual(["announce/silent body"]);
  });
}

test("announce: the title of an icon and the text after it are two words", async ({ page }) => {
  await show(
    page,
    `<h1>Filter</h1>${button}<div role="status" id="status"></div>${onGo(`at("#status").innerHTML = "<svg><title>Ferdig</title></svg><span>Lagret</span>";`)}`,
  );
  const found = await expectAnnouncement(page, ctx, "Ferdig Lagret", press(page, "#go"), soon);
  expect(found).toEqual([]);
});

// --- New pages and new views ---

test("announce: a new page that puts focus on the message says it", async ({ page }) => {
  await show(page, `<h1>Filter</h1><a id="go" href="/ny">Lagre</a>`, {
    "/ny": `<h1>Filter</h1><p id="note" tabindex="-1">Filter lagret</p>
      <script>document.querySelector("#note").focus();</script>`,
  });
  const found = await expectAnnouncement(page, ctx, "Filter lagret", press(page, "#go"), soon);
  expect(found).toEqual([]);
});

test("announce: text that comes with a new view and its heading is not WCAG 4.1.3", async ({
  page,
}) => {
  await show(
    page,
    `<main><h1>Bestill</h1>${button}</main>${onGo(`
      history.pushState(null, "", "/takk");
      at("main").innerHTML = '<h1 tabindex="-1">Takk</h1><p>Bestillingen er mottatt</p>';
      at("h1").focus();`)}`,
  );
  const text = "Bestillingen er mottatt";
  const [found, ...rest] = await expectAnnouncement(page, ctx, text, press(page, "#go"), soon);
  expect(rest).toEqual([]);
  expect(`${found?.label} ${found?.rule}`).toBe("house announce/silent");
  expect(found?.message).toContain("came with a new view");
});

test("announce: a search that writes the URL and keeps the view is still WCAG 4.1.3", async ({
  page,
}) => {
  await show(
    page,
    `<h1>Søk</h1><label>Søk <input></label><p id="note"></p>
    <script>document.querySelector("input").addEventListener("input", () => {
      history.replaceState(null, "", "/side?q=a");
      document.querySelector("#note").textContent = "5 treff";
    });</script>`,
  );
  const type = () => page.locator("input").fill("a");
  const [found] = await expectAnnouncement(page, ctx, "5 treff", type, soon);
  expect(`${found?.label} ${found?.rule}`).toBe("wcag announce/missing");
});

// --- Focus that is lost a moment later ---

test("route: an h1 that is drawn again after it got focus leaves focus on the body", async ({
  page,
}) => {
  await show(
    page,
    `<main><h1>Hjem</h1><a id="go" href="/om">Om</a></main>${onGo(`
      const draw = () => { at("main").innerHTML = '<h1 tabindex="-1">Om</h1>'; };
      history.pushState(null, "", "/om"); draw(); at("h1").focus(); setTimeout(draw, 80);`)}`,
  );
  const found = await expectRouteChange(page, ctx, press(page, "#go"), soon);
  expect(names(found)).toEqual(["focus/on-body body"]);
});

test("dialog: an opener that is drawn again after the dialog closed leaves focus on the body", async ({
  page,
}) => {
  await show(
    page,
    `<style>button { min-width: 44px; min-height: 44px; }</style><h1>Filter</h1><p>${button}</p>
    <dialog id="dialog" aria-label="Lagre"><button>Lukk</button></dialog>${onGo(`
      at("dialog").showModal();
      at("dialog").addEventListener("close", () => setTimeout(() => {
        at("p").innerHTML = at("p").innerHTML;
      }, 80));`)}`,
  );
  const found = await auditDialog(page, ctx, press(page, "#go"), soon);
  expect(names(found)).toEqual(["focus/on-body body"]);
});

test("dialog: one that is closed with visibility: hidden opens like any other", async ({
  page,
}) => {
  await show(
    page,
    `<style>button { min-width: 44px; min-height: 44px; } #dialog { visibility: hidden; } #dialog.open { visibility: visible; }</style>
    <h1>Filter</h1>${button}
    <div id="dialog" role="dialog" aria-modal="true" aria-label="Lagre"><button id="close">Lukk</button></div>
    ${onGo(`
      const box = at("#dialog"); box.className = "open"; at("#close").focus();
      box.onkeydown = (key) => {
        if (key.key === "Tab") key.preventDefault();
        if (key.key === "Escape") { box.className = ""; at("#go").focus(); }
      };`)}`,
  );
  expect(await auditDialog(page, ctx, press(page, "#go"), soon)).toEqual([]);
});

// --- Forms ---

const summary = (...ids: string[]): string =>
  `<div id="summary" tabindex="-1" hidden><ul>${ids.map((id) => `<li><a href="#${id}">Feil i ${id}</a></li>`).join("")}</ul></div>`;
const refuse = (script: string): string =>
  onGo(`${script}; at("#summary").hidden = false; at("#summary").focus();`);
const wrong = (id: string): string =>
  `at("#${id}").setAttribute("aria-invalid", "true"); at("#${id}-error").textContent = "Feil verdi"`;
const field = (id: string, more = ""): string =>
  `<p id="${id}-box"><label for="${id}">Felt ${id}</label> <input id="${id}" name="${id}" aria-describedby="${id}-error" ${more}> <span id="${id}-error"></span></p>`;

const FORMS: [what: string, body: string, found: string[]][] = [
  [
    // The button is the control. The library keeps a native input behind it.
    "a native input behind a custom checkbox is not a field of its own",
    `<form novalidate>${summary("terms")}
      <button type="button" role="checkbox" aria-checked="false" id="terms" aria-label="Vilkår" aria-describedby="terms-error"></button><input type="checkbox" aria-hidden="true" tabindex="-1" name="terms" required>
      <span id="terms-error"></span>${button}</form>${refuse(wrong("terms"))}`,
    [],
  ],
  [
    "a custom checkbox with an error and no mark is still found by the native input behind it",
    `<form novalidate>${summary("terms")}
      <button type="button" role="checkbox" aria-checked="false" id="terms" aria-label="Vilkår"></button><input type="checkbox" aria-hidden="true" tabindex="-1" name="terms" required>${button}</form>${refuse("")}`,
    ["forms/error-unmarked #terms", "forms/error-unlinked #terms"],
  ],
  [
    "a group of checkboxes that is marked as one is one field",
    `<form>${summary("days")}
      <fieldset id="days" aria-describedby="days-error"><legend>Dager</legend>
        <label><input type="checkbox" name="days" value="1"> Mandag</label>
        <label><input type="checkbox" name="days" value="2"> Tirsdag</label>
        <span id="days-error"></span></fieldset>${button}</form>${refuse(wrong("days"))}`,
    [],
  ],
  [
    "a link to a box with two fields blames the marked one only",
    `<form>${summary("box")}<div id="box">${field("zip")}${field("city")}</div>${button}</form>${refuse(wrong("zip"))}`,
    [],
  ],
  [
    "a link to a box with one field means that field",
    `<form>${summary("zip-box", "city")}${field("zip")}${field("city")}${button}</form>${refuse(wrong("city"))}`,
    ["forms/error-unmarked #zip", "forms/error-unlinked #zip"],
  ],
  [
    "a counter that counts is not the error text",
    `<form>${summary("name")}<label for="name">Navn</label> <input id="name" aria-describedby="count">
      <span id="count">0 av 20</span> <span id="name-error"></span>${button}</form>${refuse(`at("#name").value = "ab"; at("#count").textContent = "2 av 20"; ${wrong("name")}`)}`,
    ["forms/error-unlinked #name"],
  ],
  [
    "a field with the same name in another form does not lend its hint",
    `<form>${summary("first")}<div id="first"><label>E-post <input name="email" aria-describedby="hint"></label></div>
      <span id="hint">Som navn@eksempel.no</span>${button}</form>
      <form><label>Nyhetsbrev <input name="email"></label></form>${refuse(`at("input").setAttribute("aria-invalid", "true")`)}`,
    ["forms/error-unlinked #first > label > input"],
  ],
  [
    "a link that is no valid address is passed over",
    `<form>${summary("100%", "zip")}${field("zip")}${button}</form>${refuse(wrong("zip"))}`,
    [],
  ],
];
for (const [what, body, expected] of FORMS) {
  test(`form: ${what}`, async ({ page }) => {
    await show(page, `<h1>Skjema</h1>${body}`);
    expect(names(await expectFormErrors(page, ctx, press(page, "#go"), soon))).toEqual(expected);
  });
}

test("form: a form inside a shadow root is read by the ids in that root", async ({ page }) => {
  await show(page, `<h1>Skjema</h1><div id="host"></div>`);
  await page.evaluate(
    (html) => {
      const root = document.querySelector("#host")?.attachShadow({ mode: "open" });
      if (!root) return;
      root.innerHTML = html;
      const at = (css: string) => root.querySelector(css) as HTMLElement;
      at("#go").addEventListener("click", (event) => {
        event.preventDefault();
        at("#zip").setAttribute("aria-invalid", "true");
        at("#zip-error").textContent = "Feil verdi";
        at("#summary").hidden = false;
        at("#summary").focus();
      });
    },
    `<form>${summary("zip")}${field("zip")}${button}</form>`,
  );
  expect(await expectFormErrors(page, ctx, press(page, "#go"), soon)).toEqual([]);
});

test("form: a summary that is drawn again after it got focus leaves focus on the body", async ({
  page,
}) => {
  await show(
    page,
    `<h1>Skjema</h1><form><div id="top">${summary("zip")}</div>${field("zip")}${button}</form>${refuse(`${wrong("zip")}; setTimeout(() => { at("#top").innerHTML = at("#top").innerHTML; }, 80)`)}`,
  );
  const found = await expectFormErrors(page, ctx, press(page, "#go"), soon);
  expect(names(found)).toEqual(["focus/on-body body"]);
});
