import { expect, type Page, test } from "@playwright/test";
import { expectAnnouncement, expectNoAnnouncement } from "../src/checks/announce.ts";
import { auditDialog } from "../src/checks/dialog.ts";
import { expectFormErrors } from "../src/checks/formErrors.ts";
import { expectRouteChange } from "../src/checks/routeChange.ts";
import { ctx, names, press, show, soon } from "./scenario.ts";

// Markup the helpers judged wrongly before, one case each. The first word of
// a title is the helper.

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

test("announce: a dialog that opens on a component inside it reads its text", async ({ page }) => {
  await show(
    page,
    `<h1>Filter</h1>${button}<dialog><p>Lagret</p><div id="host"></div></dialog>${onGo(`
      at("#host").attachShadow({ mode: "open" }).innerHTML = "<button>OK</button>";
      at("dialog").showModal(); at("#host").shadowRoot.querySelector("button").focus();`)}`,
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
    "a counter that counts in the label is not the error text",
    `<form>${summary("name")}<label for="name">Navn <span id="count">0 av 20</span></label> <input id="name">
      <span id="name-error"></span>${button}</form>${refuse(`at("#name").value = "ab"; at("#count").textContent = "2 av 20"; ${wrong("name")}`)}`,
    ["forms/error-unlinked #name"],
  ],
  [
    "a field with the same name in another form does not lend its label",
    `<form>${summary("first")}<div id="first"><label>E-post <input name="email"></label></div>
      ${button}</form>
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

for (const mode of ["open", "closed"] as const) {
  test(`form: a form inside a shadow root (${mode}) is read by the ids in that root`, async ({
    page,
  }) => {
    await show(page, `<h1>Skjema</h1><div id="host"></div>`);
    await page.evaluate(
      ([html, kind]) => {
        const root = document.querySelector("#host")?.attachShadow({ mode: kind });
        if (!root) return;
        root.innerHTML = html;
        Reflect.set(globalThis, "go", root.querySelector("#go"));
        const at = (css: string) => root.querySelector(css) as HTMLElement;
        at("#go").addEventListener("click", (event) => {
          event.preventDefault();
          at("#zip").setAttribute("aria-invalid", "true");
          at("#zip-error").textContent = "Feil verdi";
          at("#summary").hidden = false;
          at("#summary").focus();
        });
      },
      [`<form>${summary("zip")}${field("zip")}${button}</form>`, mode] as const,
    );
    expect(await expectFormErrors(page, ctx, go(page), soon)).toEqual([]);
  });
}

test("form: a summary that is one link outside any list or box is a summary", async ({ page }) => {
  await show(
    page,
    `<h1>Skjema</h1><p><a id="first" href="#zip" hidden>Feil i zip</a></p><form>${field("zip")}${button}</form>${onGo(
      `${wrong("zip")}; at("#first").hidden = false; at("#first").focus();`,
    )}`,
  );
  expect(await expectFormErrors(page, ctx, press(page, "#go"), soon)).toEqual([]);
});

test("form: a new page with focus on a summary in the form blames no blanked password", async ({
  page,
}) => {
  await show(page, `<h1>Skjema</h1><a id="go" href="/svar">Send</a>`, {
    "/svar": `<h1>Skjema</h1><form>
      <div id="summary" tabindex="-1"><ul><li><a href="#zip">Feil i zip</a></li></ul></div>
      <label for="zip">Postnummer</label> <input id="zip" aria-invalid="true" aria-describedby="zip-error">
      <span id="zip-error">Feil verdi</span>
      <label>Passord <input type="password" name="password" required></label></form>
      <script>document.querySelector("#summary").focus();</script>`,
  });
  expect(await expectFormErrors(page, ctx, press(page, "#go"), soon)).toEqual([]);
});

test("form: a link after the summary that leads elsewhere is no summary", async ({ page }) => {
  await show(
    page,
    `<h1>Skjema</h1><div id="root"><p><a href="#zip">Til postnummer</a></p>
    <form>${field("zip")}${field("city")}<p><a id="terms" href="/terms">Vilkår</a></p>${button}</form></div>${onGo(
      `${wrong("city")}; at("#terms").focus();`,
    )}`,
  );
  const found = await expectFormErrors(page, ctx, press(page, "#go"), soon);
  expect(names(found)).toEqual(["forms/error-summary #terms"]);
});

test("form: a new page with focus on the wrong field blames no blanked password", async ({
  page,
}) => {
  await show(page, `<h1>Skjema</h1><a id="go" href="/svar">Send</a>`, {
    "/svar": `<h1>Skjema</h1><form><ul><li><a href="#zip">Feil i zip</a></li></ul>
      <label for="zip">Postnummer</label> <input id="zip" autofocus aria-invalid="true" aria-describedby="zip-error">
      <span id="zip-error">Feil verdi</span>
      <label>Passord <input type="password" name="password" required></label></form>`,
  });
  const found = await expectFormErrors(page, ctx, press(page, "#go"), soon);
  expect(names(found)).toEqual(["forms/error-summary #zip"]);
});

test("form: a submit button that is a div belongs to the form around it", async ({ page }) => {
  await show(
    page,
    `<h1>Skjema</h1><form novalidate><label>Navn <input id="name" required></label>
    <div id="go" role="button" tabindex="0">Send</div></form>${onGo("")}`,
  );
  const found = await expectFormErrors(page, ctx, press(page, "#go"), soon);
  expect(names(found)).toContain("forms/error-unmarked #name");
});

// The label a field had is not its error text, whatever the submit adds or draws.
const redraw = (more = ""): string =>
  `at("form").innerHTML = ${more ? `'${more}' + ` : ""}at("form").innerHTML;`;
for (const [what, html, script] of [
  [
    "a hidden field put in above",
    `<input aria-labelledby="l">`,
    `at("form").insertAdjacentHTML("afterbegin", '<input type="hidden" name="token">');`,
  ],
  ["a field drawn again", `<input name="zip" aria-labelledby="l">`, redraw()],
  [
    "a field with no name drawn again below a box",
    `<input aria-labelledby="l">`,
    redraw("<div>Skjemaet har feil</div>"),
  ],
  [
    "a drawn control with a name drawn again",
    `<button type="button" role="combobox" aria-expanded="false" name="city" aria-labelledby="l">Velg</button>`,
    redraw(),
  ],
  [
    "a drawn control that gets its first mark",
    `<button type="button" role="combobox" aria-expanded="false" id="drawn">Velg</button>`,
    "",
  ],
  [
    "an editor that had no mark before",
    `<div role="textbox" contenteditable="true" aria-labelledby="l"></div>`,
    "",
  ],
  [
    "a group that had no mark before",
    `<fieldset aria-labelledby="l"><label><input type="checkbox"> Mandag</label></fieldset>`,
    "",
  ],
] as const) {
  test(`form: a plain label is no error text, with ${what}`, async ({ page }) => {
    await show(
      page,
      `<h1>Skjema</h1>${summary("zip-box")}<form><div id="zip-box">${html}</div></form>
      <label id="l" for="drawn">Postnummer</label>${button}${refuse(
        `${script} at("#zip-box > *").setAttribute("aria-invalid", "true")`,
      )}`,
    );
    const found = await expectFormErrors(page, ctx, press(page, "#go"), soon);
    expect(found.map((one) => one.rule)).toEqual(["forms/error-unlinked"]);
  });
}

test("form: two fields with one id keep a label each when they are drawn again", async ({
  page,
}) => {
  await show(
    page,
    `<h1>Skjema</h1>${summary("box")}<form><div id="box"><input id="email" aria-labelledby="l"></div></form>
    <span id="l">E-post</span><input id="email" aria-label="Nyhetsbrev">${button}${refuse(
      `${redraw()} at("#email").setAttribute("aria-invalid", "true")`,
    )}`,
  );
  const found = await expectFormErrors(page, ctx, press(page, "#go"), soon);
  expect(found.map((one) => one.rule)).toEqual(["forms/error-unlinked"]);
});

test("form: an error text another field already showed is one for this field too", async ({
  page,
}) => {
  await show(
    page,
    `<h1>Skjema</h1>${summary("zip", "city")}<form>${field("zip")}${field("city")}${button}</form>${refuse(
      `${wrong("zip")}; ${wrong("city")}`,
    )}`,
  );
  await page.evaluate(() => {
    document.querySelector("#zip")?.setAttribute("aria-invalid", "true");
    const error = document.querySelector("#zip-error");
    if (error) error.textContent = "Feil verdi";
  });
  expect(await expectFormErrors(page, ctx, press(page, "#go"), soon)).toEqual([]);
});

test("form: an error text in the label ties it to the field, and a plain label does not", async ({
  page,
}) => {
  await show(
    page,
    `<h1>Skjema</h1>${summary("zip", "city")}<form><label>Postnummer <span></span><input id="zip"></label>
    <label>By <input id="city"></label></form>${button}${refuse(
      `${redraw()} at("span").textContent = "Feil verdi";
       for (const one of document.querySelectorAll("input")) one.setAttribute("aria-invalid", "true")`,
    )}`,
  );
  const found = await expectFormErrors(page, ctx, press(page, "#go"), soon);
  expect(names(found)).toEqual(["forms/error-unlinked #city"]);
});

// A field that is right in every way, whatever stands around it.
const RIGHT: [what: string, body: string, script: string][] = [
  [
    "a radio group that showed its error already",
    `${summary("days")}<form><fieldset id="days" aria-describedby="err"><legend>Dag</legend>
     <label><input type="radio" name="day" aria-invalid="true"> Mandag</label>
     <label><input type="radio" name="day" aria-invalid="true"> Tirsdag</label></fieldset></form>
     <span id="err">Velg en</span>`,
    "",
  ],
  [
    "an error text in a label that is drawn again",
    `${summary("zip")}<form><label>Postnummer<span></span><input id="zip"></label></form>`,
    `at("form").innerHTML = at("form").innerHTML;
     at("#zip").setAttribute("aria-invalid", "true"); at("span").textContent = "Feil verdi"`,
  ],
  [
    "a password that was blanked when the form was swapped",
    `${summary("zip")}<div id="wrap"><form novalidate>${field("zip")}<label>Passord <input type="password" required></label>${button}</form></div>`,
    `at("#wrap").innerHTML = at("#wrap").innerHTML; ${wrong("zip")}`,
  ],
  [
    "an error three fields share, that only one of them is marked for",
    `${summary("day")}<form><input id="day" aria-label="Dag" aria-describedby="date" aria-invalid="true">
     <input aria-label="Måned" aria-describedby="date"><input aria-label="År" aria-describedby="date"></form>
     <span id="date">Datoen må ha en dag</span>`,
    "",
  ],
  [
    "an error text that joins the name in aria-labelledby",
    `${summary("box")}<form><div id="box"><span id="l">Postnummer</span><input aria-labelledby="l err">
     <span id="err" hidden>Feil verdi</span></div></form>`,
    `at("#box input").setAttribute("aria-invalid", "true"); at("#err").hidden = false`,
  ],
  [
    "a new field whose label was not there before",
    `${summary("firm")}<form><label>Navn <input></label></form>`,
    `at("form").innerHTML = '<label>Navn på arbeidsgiver <input id="firm" aria-invalid="true"></label>'`,
  ],
  [
    "another error text in a label that had one",
    `${summary("zip")}<form><label>Postnummer <span>Må fylles ut</span><input id="zip" aria-invalid="true"></label></form>`,
    `at("span").textContent = "Feil verdi"`,
  ],
  [
    "a search form beside fields that are in no form",
    `${summary("zip")}<form><input type="search" aria-label="Søk" required></form><div id="wrap">${field("zip")}</div>`,
    `at("#wrap").innerHTML = at("#wrap").innerHTML; ${wrong("zip")}; at("#go").remove()`,
  ],
];
for (const [what, body, script] of RIGHT) {
  test(`form: right, with ${what}`, async ({ page }) => {
    const go = body.includes(button) ? "" : button;
    await show(page, `<h1>Skjema</h1>${body}${go}${refuse(script)}`);
    expect(await expectFormErrors(page, ctx, press(page, "#go"), soon)).toEqual([]);
  });
}

test("form: focus in a search form before the submit does not make it the submitted one", async ({
  page,
}) => {
  await show(
    page,
    `<h1>Skjema</h1><form><input id="search" aria-label="Søk" required></form>${summary("zip")}
    <form id="order">${field("zip")}<button type="button" id="send">Send</button></form>${button}<script>
      const at = (css) => document.querySelector(css);
      at("#send").addEventListener("click", () => {
        at("#order").innerHTML = at("#order").innerHTML;
        ${wrong("zip")}; at("#summary").hidden = false; at("#summary").focus();
      });</script>`,
  );
  await page.locator("#search").focus();
  expect(await expectFormErrors(page, ctx, press(page, "#send"), soon)).toEqual([]);
});

test("form: a button in no form, clicked with focus in a search form, submits no form", async ({
  page,
}) => {
  await show(
    page,
    `<h1>Skjema</h1><form><input id="search" aria-label="Søk" required></form>
    ${summary("zip")}${field("zip")}${button}${refuse(wrong("zip"))}`,
  );
  await page.locator("#search").focus();
  expect(await expectFormErrors(page, ctx, press(page, "#go"), soon)).toEqual([]);
});

test("form: a button that takes no focus, in no form, submits no form", async ({ page }) => {
  await show(
    page,
    `<h1>Skjema</h1><form><input id="search" aria-label="Søk" required></form>
    ${summary("zip")}${field("zip")}${button}${refuse(wrong("zip"))}
    <script>at("#go").addEventListener("mousedown", (event) => event.preventDefault());</script>`,
  );
  await page.locator("#search").focus();
  expect(await expectFormErrors(page, ctx, press(page, "#go"), soon)).toEqual([]);
});

test("form: the last button pressed says which form, also when it is in none", async ({ page }) => {
  await show(
    page,
    `<h1>Skjema</h1><form><input id="search" aria-label="Søk" required></form>
    ${summary("zip")}${field("zip")}${button}${refuse(wrong("zip"))}`,
  );
  const act = async () => {
    await page.locator("#search").click();
    await page.locator("#go").click();
  };
  expect(await expectFormErrors(page, ctx, act, soon)).toEqual([]);
});

test("form: a button outside its form, with a span in it, submits that form", async ({ page }) => {
  await show(
    page,
    `<h1>Skjema</h1><form id="f" novalidate><label>Navn <input id="name" required></label></form>
    <button form="f" id="go"><span>Lagre</span></button>${onGo("")}`,
  );
  const found = await expectFormErrors(page, ctx, press(page, "#go"), soon);
  expect(names(found)).toContain("forms/error-unmarked #name");
});

test("form: a button a script clicks, drawn again by its own click, had a form", async ({
  page,
}) => {
  await show(
    page,
    `<h1>Skjema</h1><form novalidate><label>Navn <input id="name" required></label><p>${button}</p></form>${onGo(
      `at("p").innerHTML = at("p").innerHTML;`,
    )}`,
  );
  const act = async () => {
    await page.locator("#go").focus();
    await page.locator("#go").dispatchEvent("click");
  };
  const found = await expectFormErrors(page, ctx, act, soon);
  expect(names(found)).toContain("forms/error-unmarked #name");
});

// A field that is checked as it is left, before the button is pressed.
const LEFT: [what: string, body: string, blur: string, submit: string, found: string[]][] = [
  ["its error text and its mark", field("zip"), `${wrong("zip")}`, "", []],
  [
    "its error text, and its mark comes with the submit",
    field("zip"),
    `at("#zip-error").textContent = "Feil verdi"`,
    `at("#zip").setAttribute("aria-invalid", "true")`,
    [],
  ],
  [
    "a new error label, and its mark comes with the submit",
    `<label for="zip">Postnummer</label><input id="zip">`,
    `at("#zip").insertAdjacentHTML("afterend", '<label for="zip">Må fylles ut</label>')`,
    `at("#zip").setAttribute("aria-invalid", "true")`,
    [],
  ],
  [
    "an error in its label",
    `<label>Postnummer <span></span><input id="zip"></label>`,
    `at("span").textContent = "Feil verdi"; at("#zip").setAttribute("aria-invalid", "true")`,
    "",
    [],
  ],
  [
    "an error in its label, and its mark comes with the submit",
    `<label>Postnummer <span></span><input id="zip"></label>`,
    `at("span").textContent = "Feil verdi"`,
    `at("#zip").setAttribute("aria-invalid", "true")`,
    [],
  ],
  [
    "the first text it is tied to, on an editor",
    `<div id="zip" role="textbox" contenteditable="true" aria-label="Postnummer"></div><span id="err"></span>`,
    `at("#err").textContent = "Feil verdi"; at("#zip").setAttribute("aria-describedby", "err")`,
    `at("#zip").setAttribute("aria-invalid", "true")`,
    [],
  ],
  [
    "an error in the name of an editor",
    `<span id="l">Postnummer</span><div id="zip" role="textbox" contenteditable="true" aria-labelledby="l"></div><span id="err"></span>`,
    `at("#err").textContent = "Feil verdi"; at("#zip").setAttribute("aria-labelledby", "l err")`,
    `at("#zip").setAttribute("aria-invalid", "true")`,
    [],
  ],
  [
    "an error text and a new field in its place",
    field("zip"),
    `at("#zip-error").textContent = "Feil verdi"; at("#zip-box").outerHTML = at("#zip-box").outerHTML`,
    `at("#zip").setAttribute("aria-invalid", "true")`,
    [],
  ],
  [
    "an error in its label and a new field in its place",
    `<p id="zip-box"><label>Postnummer <span></span><input id="zip"></label></p>`,
    `at("#zip-box span").textContent = "Feil verdi"; at("#zip-box").outerHTML = at("#zip-box").outerHTML`,
    `at("#zip").setAttribute("aria-invalid", "true")`,
    [],
  ],
];
for (const [what, body, blur, submit, expected] of LEFT) {
  test(`form: a field the scenario opens, that shows ${what} as it is left`, async ({ page }) => {
    await show(
      page,
      `<h1>Skjema</h1>${summary("zip")}<button id="new">Ny</button><div id="place"></div><template>${body}<input id="next" aria-label="Sted"></template>
      ${button}${refuse(submit)}<script>at("#new").addEventListener("click", () => {
        at("#place").append(at("template").content.cloneNode(true));
        at("#zip").addEventListener("blur", () => { ${blur}; }, { once: true });
      });</script>`,
    );
    const act = async () => {
      await page.locator("#new").click();
      await page.locator("#zip").fill("1");
      await page.locator("#next").fill("Moss");
      await page.locator("#go").click();
    };
    expect(names(await expectFormErrors(page, ctx, act, soon))).toEqual(expected);
  });

  test(`form: a field that shows ${what} as it is left`, async ({ page }) => {
    await show(
      page,
      `<h1>Skjema</h1>${summary("zip")}<form>${body}<input id="next" aria-label="Sted">${button}</form>${refuse(submit)}
      <script>at("#zip").addEventListener("blur", () => { ${blur}; }, { once: true });</script>`,
    );
    const act = async () => {
      await page.locator("#zip").fill("1");
      await page.locator("#next").fill("Moss");
      await page.locator("#go").click();
    };
    expect(names(await expectFormErrors(page, ctx, act, soon))).toEqual(expected);
  });
}

test("form: an error label with the words another field's error label has", async ({ page }) => {
  const label = (id: string): string => `<label for="${id}">Må fylles ut</label>`;
  await show(
    page,
    `<h1>Skjema</h1>${summary("zip", "city")}<form><label for="zip">Postnummer</label><input id="zip" aria-invalid="true">${label("zip")}
    <label for="city">Sted</label><input id="city">${button}</form>${refuse(`
      at("#city").setAttribute("aria-invalid", "true"); at("#city").insertAdjacentHTML("afterend", '${label("city")}')`)}`,
  );
  const found = await expectFormErrors(page, ctx, press(page, "#go"), soon);
  // The label #zip had at the start looks like any plain one.
  expect(names(found)).toEqual(["forms/error-unlinked #zip"]);
});

for (const [what, more, act] of [
  [
    "a confirm box outside it",
    `<button id="yes">Ja</button>`,
    `at("#yes").onclick = () => at("form").requestSubmit();`,
  ],
  ["the browser's own check", "", `at("#go").onclick = () => at("form").reportValidity();`],
] as const) {
  test(`form: a form that is submitted through ${what} is judged`, async ({ page }) => {
    await show(
      page,
      `<h1>Skjema</h1><form ${more ? "novalidate" : ""}><label>Navn <input id="name" required></label></form>${button}${more}
      <script>const at = (css) => document.querySelector(css); ${act}
        at("form").addEventListener("submit", (event) => event.preventDefault());</script>`,
    );
    const go = press(page, more ? "#yes" : "#go");
    const found = await expectFormErrors(page, ctx, go, soon);
    expect(names(found)).toContain("forms/error-unmarked #name");
  });
}

test("form: a form with the id form is not what every button outside it submits", async ({
  page,
}) => {
  await show(
    page,
    `<h1>Skjema</h1><form id="form"><input aria-label="Søk" required></form>
    ${summary("zip")}${field("zip")}${button}${refuse(wrong("zip"))}`,
  );
  expect(await expectFormErrors(page, ctx, press(page, "#go"), soon)).toEqual([]);
});

test("form: a press after a submit in another form is the one that counts", async ({ page }) => {
  await show(
    page,
    `<h1>Skjema</h1><form id="search" novalidate><input id="q" aria-label="Søk" required><button id="find">Søk</button></form>
    <form id="f" novalidate><label>Navn <input id="name" required></label><button type="button" id="go">Lagre</button></form>${onGo("")}
    <script>at("#search").addEventListener("submit", (event) => event.preventDefault());</script>`,
  );
  const act = async () => {
    await page.locator("#find").click();
    await page.locator("#go").click();
  };
  const found = await expectFormErrors(page, ctx, act, soon);
  expect([...new Set(found.map((one) => one.target))]).toEqual(["#name", "#go"]);
});

test("form: a field that checks itself as it is left does not name the form", async ({ page }) => {
  await show(
    page,
    `<h1>Skjema</h1><form><input id="news" aria-label="Nyhetsbrev" required></form>
    <form id="f" novalidate><label>Navn <input id="name" required></label><button type="button" id="go">Lagre</button></form>${onGo("")}
    <script>at("#news").addEventListener("blur", () => at("#news").checkValidity());</script>`,
  );
  await page.locator("#news").focus();
  const found = await expectFormErrors(page, ctx, press(page, "#go"), soon);
  expect([...new Set(found.map((one) => one.target))]).toEqual(["#name", "#go"]);
});

for (const [how, act] of [
  ["a click", (page: Page) => page.locator("#go").click()],
  [
    "Tab and Enter",
    async (page: Page) => {
      await page.keyboard.press("Tab");
      await page.keyboard.press("Enter");
    },
  ],
] as const) {
  test(`form: a field that checks itself as it is left with ${how} names no form for a button in none`, async ({
    page,
  }) => {
    await show(
      page,
      `<h1>Skjema</h1>${summary("zip")}${field("zip")}
      <form><input id="news" aria-label="Nyhetsbrev" required></form>${button}${refuse(wrong("zip"))}
      <script>at("#news").addEventListener("blur", () => at("#news").checkValidity());</script>`,
    );
    await page.locator("#news").focus();
    expect(await expectFormErrors(page, ctx, () => act(page), soon)).toEqual([]);
  });
}

// A dialog with a form of its own, whose button has the page check the main form.
const ASKS = (after: string): string => `<h1>Skjema</h1>
  <form id="f"><label>Navn <input id="name" required></label></form>
  <dialog aria-label="Lagre"><form method="dialog" id="ask"><input id="why" aria-label="Hvorfor" ${after === "" ? "" : "required"}><button id="yes" ${after === "" ? "" : "formnovalidate"}>Ja</button></form></dialog>
  <script>const at = (css) => document.querySelector(css); at("dialog").showModal();
    at("#ask").addEventListener("submit", (event) => { ${after} at("#f").reportValidity(); });</script>`;

test("form: a press in the form of a dialog that closes leaves the form the browser refused", async ({
  page,
}) => {
  await show(page, ASKS(""));
  const found = await expectFormErrors(page, ctx, press(page, "#yes"), soon);
  expect(names(found)).toContain("forms/error-unmarked #name");
});

test("form: a press in the form of a dialog that stays open is about that form", async ({
  page,
}) => {
  await show(page, ASKS("event.preventDefault();"));
  const found = await expectFormErrors(page, ctx, press(page, "#yes"), soon);
  expect(names(found)).toContain("forms/error-unmarked #why");
  expect(names(found)).not.toContain("forms/error-unmarked #name");
});

for (const [what, open, close] of [
  ["a box around the form", `<div id="content"><form>`, "</form></div>"],
  ["the main part of the page", `<main id="content">`, "</main>"],
  ["the form", `<form id="content">`, "</form>"],
] as const) {
  test(`form: a skip link to ${what} is no error summary`, async ({ page }) => {
    await show(
      page,
      `<div id="top" tabindex="-1"><a href="#content">Hopp til innhold</a></div><h1>Skjema</h1>
      ${open}${field("zip")}${field("city")}${button}${close}${onGo(`${wrong("zip")}; at("#top").focus();`)}`,
    );
    const found = await expectFormErrors(page, ctx, press(page, "#go"), soon);
    expect(names(found)).toEqual(["forms/error-summary #top"]);
  });
}

test("form: a skip link to a box around a form in a root is no error summary", async ({ page }) => {
  await show(
    page,
    `<div id="top" tabindex="-1"><a href="#content">Hopp til innhold</a></div><h1>Skjema</h1>
    <div id="content"><div id="host"></div></div><script>
      const root = document.querySelector("#host").attachShadow({ mode: "open" });
      root.innerHTML = '<form>${field("zip")}${field("city")}${button}</form>';
      const at = (css) => document.querySelector(css) ?? root.querySelector(css);
      at("form").addEventListener("submit", (event) => {
        event.preventDefault(); ${wrong("zip")}; at("#top").focus();
      });</script>`,
  );
  const found = await expectFormErrors(page, ctx, press(page, "#go"), soon);
  expect(names(found).filter((one) => one.startsWith("forms/error-summary"))).toEqual([
    "forms/error-summary #top",
  ]);
});

// The box a summary links to may have a form in it, and still be about one field.
for (const [what, body] of [
  [
    "a box around a form with one field",
    `<section id="box"><form>${field("zip")}${button}</form></section>`,
  ],
  ["a form with one field", `<form id="box">${field("zip")}${button}</form>`],
  [
    "a form with one field, a hidden value and a submit button",
    `<form id="box"><input type="hidden" name="token" value="1">${field("zip")}<input type="submit" id="go" value="Lagre"></form>`,
  ],
  [
    "a box around a field and its date picker",
    `<div id="box">${field("zip")}<dialog><form method="dialog"><input aria-label="Måned"><input aria-label="År"></form></dialog></div>
     ${field("city")}${button}`,
  ],
] as const) {
  test(`form: a summary that links to ${what} is a summary`, async ({ page }) => {
    await show(
      page,
      `<h1>Skjema</h1><div id="summary" tabindex="-1" hidden><a href="#box">Feil verdi</a></div>${body}${refuse(wrong("zip"))}`,
    );
    expect(await expectFormErrors(page, ctx, press(page, "#go"), soon)).toEqual([]);
  });
}

// An app wrapper that holds a skip link, where the page puts focus on the
// heading and shows no summary.
const APP = (inner: string, link = `<a href="#content">Hopp til innhold</a>`): string =>
  `<div id="app">${link}<div id="content"><h1 id="h" tabindex="-1">Skjema</h1>${inner}</div></div>`;
const toHeading = (script: string): string => onGo(`${script}; at("#h").focus();`);

for (const [what, body, want] of [
  [
    "the content with a one-field form and the focus in it",
    APP(`<form>${field("zip")}${button}</form>`) + toHeading(wrong("zip")),
    ["forms/error-summary #h"],
  ],
  [
    "a search form with one field that is right",
    APP(
      `<form id="find"><input id="q" aria-label="Søk"></form><form>${field("zip")}${field("city")}${button}</form>`,
      `<a href="#find">Hopp til søk</a>`,
    ) + toHeading(wrong("zip")),
    ["forms/error-summary #h"],
  ],
  [
    "the content with a form and a field in no form",
    APP(
      `<label><input type="checkbox" id="dark"> Mørk modus</label><form>${field("zip")}${field("city")}${button}</form>`,
    ) + toHeading(`${wrong("zip")}; ${wrong("city")}`),
    ["forms/error-summary #h"],
  ],
  [
    "a form with drawn controls and one native field that is right",
    `<div id="app"><a href="#content">Hopp til innhold</a><h1 id="h" tabindex="-1">Skjema</h1><div id="content"><form><input id="name" aria-label="Navn">
      <div role="combobox" tabindex="0" aria-expanded="false" aria-label="Land"></div>${button}</form></div></div>
     <form>${field("zip")}</form>${toHeading(wrong("zip"))}`,
    ["forms/error-summary #h"],
  ],
] as const) {
  test(`form: a skip link in an app wrapper to ${what} is no summary`, async ({ page }) => {
    await show(page, body);
    const found = await expectFormErrors(page, ctx, press(page, "#go"), soon);
    expect(names(found)).toEqual(want);
  });
}

test("form: a summary inside the one-field form it links to is a summary", async ({ page }) => {
  await show(
    page,
    `<h1>Skjema</h1><form id="box"><div id="summary" tabindex="-1" hidden><a href="#box">Feil verdi</a></div>${field("zip")}${button}</form>${refuse(wrong("zip"))}`,
  );
  expect(await expectFormErrors(page, ctx, press(page, "#go"), soon)).toEqual([]);
});

test("form: a summary that links to a form with one marked radio group is a summary", async ({
  page,
}) => {
  await show(
    page,
    `<h1>Skjema</h1><div id="summary" tabindex="-1" hidden><a href="#box">Velg en dag</a></div>
    <form id="box"><fieldset id="days" aria-describedby="err"><legend>Dag</legend>
      <label><input type="radio" name="day" value="1">Mandag</label><label><input type="radio" name="day" value="2">Tirsdag</label>
      <span id="err"></span></fieldset>${button}</form>
    ${refuse(`at("#days").setAttribute("aria-invalid", "true"); at("#err").textContent = "Velg en dag"`)}`,
  );
  expect(await expectFormErrors(page, ctx, press(page, "#go"), soon)).toEqual([]);
});

test("form: the label of a picker built on an input button is no error text", async ({ page }) => {
  await show(
    page,
    `<h1>Skjema</h1>${summary("date")}<form><label for="date">Dato</label><input type="button" id="date" value="Velg dato">${button}</form>
    ${refuse(`at("#date").setAttribute("aria-invalid", "true")`)}`,
  );
  const found = await expectFormErrors(page, ctx, press(page, "#go"), soon);
  expect(names(found)).toEqual(["forms/error-unlinked #date"]);
});

test("form: a dialog button that closes and checks as the pointer comes up names the main form", async ({
  page,
}) => {
  await show(
    page,
    `<h1>Skjema</h1><form id="f"><label>Navn <input id="name" required></label></form>
    <dialog aria-label="Lagre"><form method="dialog"><input aria-label="Hvorfor"><button type="button" id="yes">Ja</button></form></dialog>
    <script>const at = (css) => document.querySelector(css); at("dialog").showModal();
      at("#yes").addEventListener("pointerup", () => { at("dialog").close(); at("#f").reportValidity(); });</script>`,
  );
  const found = await expectFormErrors(page, ctx, press(page, "#yes"), soon);
  expect(names(found)).toContain("forms/error-unmarked #name");
});

test("form: a button that acts as the pointer comes up names the form it checks", async ({
  page,
}) => {
  await show(
    page,
    `<h1>Skjema</h1><form><label>Navn <input id="name" required></label><input id="city" aria-label="Sted"></form>${button}
    <script>document.querySelector("#go").addEventListener("pointerup", () => document.querySelector("form").reportValidity());</script>`,
  );
  const act = async () => {
    await page.locator("#city").fill("Moss");
    await page.locator("#go").click();
  };
  const found = await expectFormErrors(page, ctx, act, soon);
  expect(names(found)).toContain("forms/error-unmarked #name");
});

for (const style of ["visibility: hidden", "opacity: 0"]) {
  test(`form: a dialog that closes with ${style} leaves the form behind it`, async ({ page }) => {
    await show(
      page,
      `<h1>Skjema</h1><form id="f"><label>Navn <input id="name" required></label></form>
      <div id="box" role="dialog" aria-label="Lagre"><form><input aria-label="Hvorfor"><button type="button" id="go">Ja</button></form></div>
      ${onGo(`at("#box").style = "${style}"; at("#f").reportValidity();`)}`,
    );
    const found = await expectFormErrors(page, ctx, press(page, "#go"), soon);
    expect(names(found)).toContain("forms/error-unmarked #name");
  });
}

test("form: a label that only loses an empty part is no error text", async ({ page }) => {
  await show(
    page,
    `<h1>Skjema</h1>${summary("price")}<form><span id="l">Pris</span><span id="err"></span><span id="unit">(kr)</span>
    <input id="price" aria-labelledby="l err unit">${button}</form>${refuse(
      `at("#err").remove(); at("#price").setAttribute("aria-invalid", "true")`,
    )}`,
  );
  const found = await expectFormErrors(page, ctx, press(page, "#go"), soon);
  expect(names(found)).toEqual(["forms/error-unlinked #price"]);
});

test("form: a group that says it is right is no field with an error", async ({ page }) => {
  await show(
    page,
    `<h1>Skjema</h1><form novalidate>${summary("zip")}
    <fieldset aria-invalid="false"><legend>Adresse</legend>${field("zip", "required")}${field("city")}</fieldset>
    ${button}</form>${refuse(wrong("zip"))}`,
  );
  expect(await expectFormErrors(page, ctx, press(page, "#go"), soon)).toEqual([]);
});

test("form: a hidden form a script opens and submits is judged", async ({ page }) => {
  await show(
    page,
    `<h1>Skjema</h1><form novalidate hidden><label>Navn <input id="name" required></label></form>
    <script>document.querySelector("form").addEventListener("submit", (event) => event.preventDefault());</script>`,
  );
  const act = () =>
    page.evaluate(() => {
      const [form] = document.forms;
      if (!form) return;
      form.hidden = false;
      form.requestSubmit();
    });
  const found = await expectFormErrors(page, ctx, act, soon);
  expect(names(found)).toContain("forms/error-unmarked #name");
});

test("form: a text that names one field and describes another ties only the second", async ({
  page,
}) => {
  await show(
    page,
    `<h1>Skjema</h1>${summary("a", "b")}<form><span id="l">Periode</span><input id="a" aria-labelledby="l">
    <input id="b" aria-label="Til" aria-describedby="l"></form>${button}${refuse(
      `at("form").innerHTML = at("form").innerHTML;
       for (const one of document.querySelectorAll("input")) one.setAttribute("aria-invalid", "true")`,
    )}`,
  );
  const found = await expectFormErrors(page, ctx, press(page, "#go"), soon);
  expect(names(found)).toEqual(["forms/error-unlinked #a"]);
});

test("form: a button in one form that names another submits the one it names", async ({ page }) => {
  await show(
    page,
    `<h1>Skjema</h1><form><input id="q" aria-label="Søk" required><button type="button" form="f" id="go"><span>Lagre</span></button></form>
    <form id="f" novalidate><label>Navn <input id="name" required></label></form>${onGo("")}`,
  );
  const found = await expectFormErrors(page, ctx, press(page, "#go"), soon);
  expect([...new Set(found.map((one) => one.target))]).toEqual(["#name", "#go"]);
});

// What the scenario does before it presses the button is no part of the submit.
const OPENS = `<h1>Kunder</h1><button id="new">Ny kunde</button><div id="place"></div><script>
  const at = (css) => document.querySelector(css);
  at("#new").addEventListener("click", () => {
    at("#place").innerHTML = '<form novalidate><label>Navn <input id="name" required></label><button id="save">Lagre</button></form>';
    at("form").addEventListener("submit", (event) => { event.preventDefault(); });
  });</script>`;
for (const [how, submit] of [
  ["a click", (page: Page) => page.locator("#save").click()],
  ["Enter in a field", (page: Page) => page.locator("#name").press("Enter")],
] as const) {
  test(`form: a form the scenario opens and submits with ${how} is judged`, async ({ page }) => {
    await show(page, OPENS);
    const act = async () => {
      await page.locator("#new").click();
      await page.locator("#name").fill("");
      await submit(page);
    };
    const found = await expectFormErrors(page, ctx, act, soon);
    expect(names(found)).toContain("forms/error-unmarked #name");
  });
}

// The labels are read once, at the start. One that was not in view then may
// hold the error text, and in doubt the helper says nothing.
for (const [hidden, expected] of [
  ["", ["forms/error-unlinked #name"]],
  ["hidden", []],
] as const) {
  test(`form: a plain label in a form that starts ${hidden || "in view"} gives ${expected.join() || "nothing"}`, async ({
    page,
  }) => {
    await show(
      page,
      `<h1>Skjema</h1>${summary("name")}<form ${hidden}><label>Navn <input id="name"></label></form>
      ${button}${refuse(`at("#name").setAttribute("aria-invalid", "true")`)}`,
    );
    const act = async () => {
      await page.evaluate(() => document.querySelector("form")?.removeAttribute("hidden"));
      await page.locator("#go").click();
    };
    expect(names(await expectFormErrors(page, ctx, act, soon))).toEqual(expected);
  });
}

// Attaches a root of its own to each element the selector finds.
const attach = (page: Page, css: string, mode: ShadowRootMode, html: string): Promise<void> =>
  page.evaluate(
    ([where, kind, inner]) => {
      for (const host of document.querySelectorAll(where)) {
        const root = host.attachShadow({ mode: kind });
        root.innerHTML = inner;
        Reflect.set(globalThis, "go", root.querySelector("button"));
        Reflect.set(host, "inner", root.firstElementChild);
      }
    },
    [css, mode, html] as const,
  );
// Gives the label inside each field's root the words of the host's title.
const titleLabels = (page: Page): Promise<void> =>
  page.evaluate(() => {
    for (const host of document.querySelectorAll<HTMLElement>(".field")) {
      const label = (Reflect.get(host, "inner") as Element).querySelector("label");
      if (label) label.textContent = host.title;
    }
  });

for (const mode of ["open", "closed"] as const) {
  test(`form: a summary with focus on a component with a root (${mode}) in it is a summary`, async ({
    page,
  }) => {
    await show(
      page,
      `<h1>Skjema</h1><form>${summary("zip")}${field("zip")}${button}</form>${onGo(`
        ${wrong("zip")}; at("#summary").hidden = false; at("#title").inner.focus();`)}`,
    );
    await page.evaluate(() => {
      document
        .querySelector("#summary")
        ?.insertAdjacentHTML("afterbegin", '<div id="title"></div>');
    });
    await attach(page, "#title", mode, '<h2 tabindex="-1">Feil</h2>');
    expect(await expectFormErrors(page, ctx, press(page, "#go"), soon)).toEqual([]);
  });

  test(`form: a submit button in a root (${mode}) submits the form around it`, async ({ page }) => {
    await show(
      page,
      `<h1>Skjema</h1><form novalidate><label>Navn <input id="name" required></label><div id="submit"></div></form>`,
    );
    await attach(page, "#submit", mode, "<button type=button>Send</button>");
    const found = await expectFormErrors(page, ctx, go(page), soon);
    expect(names(found)).toContain("forms/error-unmarked #name");
  });

  test(`form: a link to a component with the field in its root (${mode}) links to it`, async ({
    page,
  }) => {
    await show(
      page,
      `<h1>Skjema</h1>${summary("zip")}<div id="zip"></div>${button}${onGo(`
        const box = at("#zip").inner; box.querySelector("input").setAttribute("aria-invalid", "true");
        box.querySelector("span").textContent = "Feil verdi";
        at("#summary").hidden = false; at("#summary").focus();`)}`,
    );
    await attach(
      page,
      "#zip",
      mode,
      '<p><label for="input">Felt</label> <input id="input" aria-describedby="error"> <span id="error"></span></p>',
    );
    expect(await expectFormErrors(page, ctx, press(page, "#go"), soon)).toEqual([]);
  });

  test(`form: a box put in above a component (${mode}) does not make its label an error`, async ({
    page,
  }) => {
    await show(
      page,
      `<h1>Skjema</h1><div><div class="field"></div></div>${button}${onGo(`
        at(".field").inner.querySelector("input").setAttribute("aria-invalid", "true");
        at("h1").insertAdjacentHTML("afterend", "<div>Skjemaet har feil</div>");`)}`,
    );
    await attach(page, ".field", mode, '<p><label for="input">Felt</label> <input id="input"></p>');
    const found = await expectFormErrors(page, ctx, press(page, "#go"), soon);
    expect(names(found)).toContain(
      "forms/error-unlinked body > div:nth-of-type(2) > div >>> #input",
    );
  });

  test(`form: a required field in a component (${mode}) is a field of the form`, async ({
    page,
  }) => {
    await show(
      page,
      `<h1>Skjema</h1><form novalidate><div id="host"></div>${button}</form>${onGo("")}`,
    );
    await attach(page, "#host", mode, '<label>Navn <input id="input" required></label>');
    const found = await expectFormErrors(page, ctx, press(page, "#go"), soon);
    expect(names(found)).toContain("forms/error-unmarked #host >>> #input");
  });

  test(`form: a summary that is a component (${mode}) links to fields in the page`, async ({
    page,
  }) => {
    await show(
      page,
      `<h1>Skjema</h1><div id="top"></div><form>${field("zip")}${button}</form>${onGo(
        `${wrong("zip")}; at("#top").inner.focus();`,
      )}`,
    );
    await attach(page, "#top", mode, '<div tabindex="-1"><a href="#zip">Feil i zip</a></div>');
    expect(await expectFormErrors(page, ctx, press(page, "#go"), soon)).toEqual([]);
  });

  test(`form: a summary component (${mode}) that takes focus on its host is a summary`, async ({
    page,
  }) => {
    await show(
      page,
      `<h1>Skjema</h1><div id="top" tabindex="-1"></div><form>${field("zip")}${button}</form>${onGo(
        `${wrong("zip")}; at("#top").focus();`,
      )}`,
    );
    await attach(page, "#top", mode, '<div><a href="#zip">Feil i zip</a></div>');
    expect(await expectFormErrors(page, ctx, press(page, "#go"), soon)).toEqual([]);
  });

  test(`form: a link in a component (${mode}) means the field in it, and not its twin outside`, async ({
    page,
  }) => {
    await show(
      page,
      `<h1>Skjema</h1><div id="host"></div><input id="zip" aria-label="Nyhetsbrev">${button}${onGo(`
        const box = at("#host").inner;
        box.querySelector("#zip").setAttribute("aria-invalid", "true");
        box.querySelector("#zip-error").textContent = "Feil verdi";
        box.querySelector("#summary").hidden = false; box.querySelector("#summary").focus();`)}`,
    );
    await attach(page, "#host", mode, `<div>${summary("zip")}<form>${field("zip")}</form></div>`);
    expect(await expectFormErrors(page, ctx, press(page, "#go"), soon)).toEqual([]);
  });

  test(`form: a component (${mode}) put in above another does not make its label an error`, async ({
    page,
  }) => {
    const inner = '<p><label for="input"></label> <input id="input"></p>';
    await show(
      page,
      `<h1>Skjema</h1><div class="field" id="zip" title="Postnummer"></div><div class="field" id="city" title="Sted"></div>${button}${onGo(`
        const late = document.createElement("div");
        late.attachShadow({ mode: "${mode}" }).innerHTML = '${inner}';
        at("#zip").before(late);
        at("#zip").inner.querySelector("input").setAttribute("aria-invalid", "true");`)}`,
    );
    await attach(page, ".field", mode, inner);
    await titleLabels(page);
    const found = await expectFormErrors(page, ctx, press(page, "#go"), soon);
    expect(names(found)).toContain("forms/error-unlinked #zip >>> #input");
  });

  test(`form: two components with the same id inside (${mode}) are two fields`, async ({
    page,
  }) => {
    await show(
      page,
      `<h1>Skjema</h1><div class="field" title="Postnummer"></div><div class="field" title="Sted"></div>${button}${onGo(`
        document.querySelectorAll(".field")[0].inner.querySelector("input").setAttribute("aria-invalid", "true");`)}`,
    );
    await attach(page, ".field", mode, '<p><label for="input"></label> <input id="input"></p>');
    await titleLabels(page);
    const found = await expectFormErrors(page, ctx, press(page, "#go"), soon);
    expect(names(found)).toContain("forms/error-unlinked body > div:nth-of-type(1) >>> #input");
  });
}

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

// --- Two page loads, and one ---

test("announce: a message before two page loads in a row is announced once", async ({ page }) => {
  await show(
    page,
    `<h1>Filter</h1>${button}<div id="status" role="status"></div>${onGo(`
      at("#status").textContent = "Lagret"; setTimeout(() => { location.href = "/a"; }, 200);`)}`,
    {
      "/a": `<h1>A</h1><script>setTimeout(() => { location.href = "/b"; }, 250);</script>`,
      "/b": `<h1>B</h1>`,
    },
  );
  const act = async () => {
    await page.locator("#go").click();
    await page.waitForURL("**/b");
  };
  expect(await expectAnnouncement(page, ctx, "Lagret", act, soon)).toEqual([]);
});

test("announce: a text only the old page showed is not said to be on the new one", async ({
  page,
}) => {
  await show(
    page,
    `<h1>Filter</h1>${button}<p id="note"></p>${onGo(`
      at("#note").textContent = "Lagret"; setTimeout(() => { location.href = "/a"; }, 200);`)}`,
    { "/a": `<h1>A</h1>` },
  );
  const act = async () => {
    await page.locator("#go").click();
    await page.waitForURL("**/a");
  };
  const [found] = await expectAnnouncement(page, ctx, "Lagret", act, soon);
  expect(found?.rule).toBe("announce/silent");
  expect(found?.message).toContain("it is not on the page");
});

// --- Regions in regions ---

const NESTED = `<div id="outer" aria-live="polite"><div id="inner" role="status">Lagret</div></div>`;
test("announce: a toast that comes in with its container is one announcement", async ({ page }) => {
  await show(
    page,
    `<h1>Filter</h1>${button}${onGo(`document.body.insertAdjacentHTML("beforeend", '${NESTED}');`)}`,
  );
  const found = await expectAnnouncement(page, ctx, "Lagret", press(page, "#go"), soon);
  expect(names(found)).toEqual(["announce/region-late #inner"]);
});

test("announce: a hidden container that shows with its toast is one announcement", async ({
  page,
}) => {
  await show(
    page,
    `<h1>Filter</h1>${button}<div id="wrap" hidden>${NESTED}</div>${onGo(`at("#wrap").hidden = false;`)}`,
  );
  const found = await expectAnnouncement(page, ctx, "Lagret", press(page, "#go"), soon);
  expect(names(found)).toEqual([
    "announce/region-hidden #inner",
    "announce/region-prefilled #inner",
  ]);
});

for (const live of [`aria-live="polite"`, `role="status"`]) {
  const both = `<div id="outer" ${live}>Varsel <div id="inner" role="status">Lagret</div></div>`;
  for (const [how, body, script, rules] of [
    [
      "comes in",
      "",
      `document.body.insertAdjacentHTML("beforeend", '${both}');`,
      ["announce/region-late #outer"],
    ],
    [
      "shows",
      `<div id="wrap" hidden>${both}</div>`,
      `at("#wrap").hidden = false;`,
      ["announce/region-hidden #outer", "announce/region-prefilled #outer"],
    ],
  ] as const) {
    test(`announce: a container with ${live} that ${how} says its own words`, async ({ page }) => {
      await show(page, `<h1>Filter</h1>${button}${body}${onGo(script)}`);
      const found = await expectAnnouncement(page, ctx, "Varsel", press(page, "#go"), soon);
      expect(names(found)).toEqual(rules);
    });
  }
}

test("announce: a toast container that left does not make the next region a replacement", async ({
  page,
}) => {
  await show(
    page,
    `<h1>Filter</h1>${button}${onGo(`
      document.body.insertAdjacentHTML("beforeend", '<div id="next" role="status">Slettet</div>');`)}`,
  );
  await page.evaluate(async (html) => {
    document.body.insertAdjacentHTML("beforeend", html);
    await new Promise((done) => setTimeout(done, 50));
    document.querySelector("#outer")?.remove();
    await new Promise((done) => setTimeout(done, 50));
  }, NESTED);
  const found = await expectAnnouncement(page, ctx, "Slettet", press(page, "#go"), soon);
  expect(names(found)).toEqual(["announce/region-late #next"]);
});

// --- An element that becomes a region ---

for (const [order, script] of [
  ["before", `note.setAttribute("role", "status"); note.textContent = "Lagret";`],
  ["after", `note.textContent = "Lagret"; note.setAttribute("role", "status");`],
  [
    "after an element with",
    `note.innerHTML = "<b>Lagret</b>"; note.setAttribute("role", "status");`,
  ],
  ["before a change in", `note.setAttribute("role", "status"); note.firstChild.data = "Lagret";`],
] as const) {
  test(`announce: a role set ${order} the text in one task found no text there`, async ({
    page,
  }) => {
    await show(
      page,
      `<h1>Filter</h1>${button}<p id="note"></p>${onGo(`const note = at("#note"); ${script}`)}
      <script>document.querySelector("#note").append("");</script>`,
    );
    const found = await expectAnnouncement(page, ctx, "Lagret", press(page, "#go"), soon);
    expect(names(found)).toEqual(["announce/region-late #note"]);
  });
}

test("announce: a role set on a text that was there is late and no more", async ({ page }) => {
  await show(
    page,
    `<h1>Filter</h1>${button}<p id="note">Hei <b></b></p>${onGo(`at("#note").setAttribute("role", "status"); at("b").textContent = "Malin";`)}`,
  );
  const found = await expectAnnouncement(page, ctx, "Hei Malin", press(page, "#go"), soon);
  expect(names(found)).toEqual(["announce/region-late #note"]);
});

for (const [what, before, script] of [
  [
    "a text that was written twice",
    "",
    `note.innerHTML = "<b>Lagrer</b>"; note.firstChild.textContent = "Lagret"; note.setAttribute("role", "status");`,
  ],
  [
    "a hidden text",
    "<span hidden>Feil</span>",
    `note.setAttribute("role", "status"); note.textContent = "Lagret";`,
  ],
  [
    "another text",
    "Hei",
    `note.firstChild.data = "Vent"; note.textContent = "Lagret"; note.setAttribute("role", "status");`,
  ],
] as const) {
  test(`announce: a role set with a new text in the place of ${what} is late and no more`, async ({
    page,
  }) => {
    await show(
      page,
      `<h1>Filter</h1>${button}<p id="note">${before}</p>${onGo(`const note = at("#note"); ${script}`)}`,
    );
    const found = await expectAnnouncement(page, ctx, "Lagret", press(page, "#go"), soon);
    expect(names(found)).toEqual(["announce/region-late #note"]);
  });
}

const MOVED = `<h1>Filter</h1>${button}<div id="box"><p id="note">Utkast</p></div><div id="panel"></div>`;
test("announce: a text that is moved as it becomes a region says nothing", async ({ page }) => {
  await show(
    page,
    MOVED + onGo(`at("#note").setAttribute("role", "status"); at("#panel").append(at("#box"));`),
  );
  expect(await expectNoAnnouncement(page, ctx, press(page, "#go"))).toEqual([]);
});

test("announce: a node that left and comes back as a region came in filled", async ({ page }) => {
  await show(
    page,
    MOVED +
      onGo(`globalThis.note.setAttribute("role", "status"); at("#panel").append(globalThis.note);`),
  );
  await page.evaluate(() => {
    const note = document.querySelector("#note");
    Reflect.set(globalThis, "note", note);
    note?.remove();
  });
  const found = await expectAnnouncement(page, ctx, "Utkast", press(page, "#go"), soon);
  expect(names(found)).toEqual(["announce/region-late #note"]);
});

for (const mode of ["open", "closed"] as const) {
  test(`announce: an element that becomes a region as its host gets a ${mode} root is heard`, async ({
    page,
  }) => {
    await show(
      page,
      `<h1>Filter</h1>${button}<div id="host"><p id="note"></p></div>${onGo(`at("#note").textContent = "Lagret";`)}`,
    );
    await page.evaluate((kind) => {
      const host = document.querySelector("#host");
      const root = host?.attachShadow({ mode: kind });
      if (root) root.innerHTML = "<div><slot></slot></div>";
      host?.firstElementChild?.setAttribute("role", "status");
    }, mode);
    expect(await expectAnnouncement(page, ctx, "Lagret", press(page, "#go"), soon)).toEqual([]);
  });

  test(`announce: a text slotted into a region in a ${mode} root is heard`, async ({ page }) => {
    await show(
      page,
      `<h1>Filter</h1>${button}<div id="host"></div>${onGo(`at("#host").append("Lagret");`)}`,
    );
    await attach(page, "#host", mode, '<div role="status"><slot></slot></div>');
    expect(await expectAnnouncement(page, ctx, "Lagret", press(page, "#go"), soon)).toEqual([]);
  });
}

// What it held before does not matter: it was no region, and that is the cause.
for (const [what, script] of [
  [
    "wraps it",
    `const b = document.createElement("b"); b.append(...note.childNodes); note.append(b);`,
  ],
  ["unwraps it", `note.firstChild.replaceWith(...note.firstChild.childNodes);`],
  ["fills it from a store", `note.replaceChildren(...at("#store").childNodes);`],
] as const) {
  test(`announce: a role set in the task that ${what} is late and no more`, async ({ page }) => {
    await show(
      page,
      `<h1>Filter</h1>${button}<p id="note"><b>Lagret</b></p><div id="store" hidden>Lagret</div>${onGo(`
        const note = at("#note"); note.setAttribute("role", "status"); ${script}`)}`,
    );
    const found = await expectAnnouncement(page, ctx, "Lagret", press(page, "#go"), soon);
    expect(names(found)).toEqual(["announce/region-late #note"]);
  });
}

test("announce: an element that is emptied as it becomes a region starts empty", async ({
  page,
}) => {
  await show(
    page,
    `<h1>Filter</h1>${button}<p id="note">Hei</p>${onGo(`
      const note = at("#note"); note.setAttribute("role", "status"); note.textContent = "";
      setTimeout(() => { note.textContent = "Lagret"; }, 100);`)}`,
  );
  const found = await expectAnnouncement(page, ctx, "Lagret", press(page, "#go"), soon);
  expect(names(found)).toEqual(["announce/region-late #note"]);
});

test("announce: an alert that gets its role after it is added still came in filled", async ({
  page,
}) => {
  await show(
    page,
    `<h1>Filter</h1>${button}${onGo(`
      const note = document.createElement("p"); note.id = "note"; note.textContent = "Lagret";
      document.body.append(note); note.setAttribute("role", "alert");`)}`,
  );
  const act = press(page, "#go");
  const found = await expectAnnouncement(page, ctx, "Lagret", act, { ...soon, assertive: true });
  expect(names(found)).toEqual(["announce/alert-injected #note"]);
});

// --- Text in a slot ---

const SR_ONLY =
  "position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%)";
for (const [what, around, style, expected] of [
  ["shows", "", "", "wcag announce/missing"],
  ["sits in a hidden box", "", "visibility: hidden", "house announce/silent"],
  ["sits in an sr-only box", "", SR_ONLY, "house announce/silent"],
  ["has its host in an sr-only box", SR_ONLY, "", "house announce/silent"],
  ["has its host off screen", "position: absolute; left: -9999px", "", "house announce/silent"],
] as const) {
  test(`announce: a text in a slot that ${what} is judged by what is drawn`, async ({ page }) => {
    await show(
      page,
      `<h1>Filter</h1>${button}<div style="${around}"><div id="host"></div></div>${onGo(`at("#host").append("Lagret");`)}
      <script>document.querySelector("#host").attachShadow({ mode: "open" }).innerHTML =
        '<div style="${style}"><slot></slot></div>';</script>`,
    );
    const [found] = await expectAnnouncement(page, ctx, "Lagret", press(page, "#go"), soon);
    expect(`${found?.label} ${found?.rule}`).toBe(expected);
  });
}

// --- Focus inside one shadow root ---

// An app that lives in one shadow root: focus never leaves the root.
const app = (mode: string, html: string, script: string): string =>
  `<style>:root { color-scheme: light; }</style><div id="app"></div><script>
    const root = document.querySelector("#app").attachShadow({ mode: "${mode}" });
    root.innerHTML = \`<style>button { min-width: 44px; min-height: 44px; }</style>${html}\`;
    const at = (css) => root.querySelector(css);
    ${script}</script>`;

for (const mode of ["open", "closed"]) {
  test(`route: an h1 that gets focus inside the ${mode} shadow root of the app is a move`, async ({
    page,
  }) => {
    await show(
      page,
      app(
        mode,
        `<nav><button id="go">Om</button></nav><main><h1>Hjem</h1></main>`,
        `at("#go").addEventListener("click", () => {
          history.pushState(null, "", "/om");
          at("main").innerHTML = '<h1 tabindex="-1">Om</h1>';
          at("h1").focus();
        });
        globalThis.go = at("#go");`,
      ),
    );
    expect(await expectRouteChange(page, ctx, go(page), soon)).toEqual([]);
  });
}

// A locator does not reach into a closed root, so the mouse goes to the box.
const go = (page: Page) => async (): Promise<void> => {
  const { x, y } = await page.evaluate(() => {
    const button: HTMLElement = Reflect.get(globalThis, "go");
    const box = button.getBoundingClientRect();
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  });
  await page.mouse.click(x, y);
};

const twelve = Array.from({ length: 12 }, (_, n) => `<button>Valg ${n}</button>`).join("");
const inRoot = (keys: string, mode = "open"): string =>
  app(
    mode,
    `<h1>Filter</h1><button id="other">Annet</button><button id="go">Åpne</button>
     <div id="box" role="dialog" aria-modal="true" aria-label="Valg" hidden>${twelve}</div>`,
    `const box = at("#box");
     at("#go").addEventListener("click", () => { box.hidden = false; at("#box button").focus(); });
     box.addEventListener("keydown", (key) => {
       if (key.key === "Escape") { box.hidden = true; at("#go").focus(); }
       ${keys}
     });
     at("#other").focus();
     globalThis.go = at("#go");`,
  );

const KEEP = `const all = [...box.querySelectorAll("button")];
  const [end, next] = key.shiftKey ? [all[0], all.at(-1)] : [all.at(-1), all[0]];
  if (key.key === "Tab" && root.activeElement === end) { key.preventDefault(); next.focus(); }`;
for (const mode of ["open", "closed"]) {
  test(`dialog: twelve controls in one ${mode} root are twelve stops, and focus gets out`, async ({
    page,
  }) => {
    await show(page, `${inRoot("", mode)}<button id="after">Etter</button>`);
    const found = await auditDialog(page, ctx, go(page), soon);
    expect(names(found)).toEqual(["dialog/focus-escapes #app"]);
    expect(found[0]?.message).toContain("Tab moved focus out of the open dialog, to #after.");
  });

  test(`dialog: one in a ${mode} root that keeps focus and gives it back passes`, async ({
    page,
  }) => {
    await show(page, inRoot(KEEP, mode));
    expect(await auditDialog(page, ctx, go(page), soon)).toEqual([]);
  });

  test(`dialog: focus that gets out in the same ${mode} root is named by its own path`, async ({
    page,
  }) => {
    await show(
      page,
      inRoot(`if (key.key === "Tab") { key.preventDefault(); at("#other").focus(); }`, mode),
    );
    const [found] = await auditDialog(page, ctx, go(page), soon);
    expect(found?.message).toContain("to #app >>> #other.");
  });
}

for (const mode of ["open", "closed"] as const) {
  test(`dialog: controls slotted into a dialog in a root (${mode}) are inside it`, async ({
    page,
  }) => {
    await show(
      page,
      `<style>button { min-width: 44px; min-height: 44px; }</style><h1>Filter</h1>${button}
      <div id="host"><button id="ok">OK</button></div>${onGo(`
        const box = at("#host").inner; box.hidden = false; at("#ok").focus();
        box.addEventListener("keydown", (key) => {
          if (key.key === "Tab") key.preventDefault();
          if (key.key === "Escape") { box.hidden = true; at("#go").focus(); }
        });`)}`,
    );
    await attach(
      page,
      "#host",
      mode,
      '<div role="dialog" aria-modal="true" aria-label="Valg" hidden><slot></slot></div>',
    );
    expect(await auditDialog(page, ctx, press(page, "#go"), soon)).toEqual([]);
  });
}

test("dialog: one that closes when focus leaves it is one that let focus out", async ({ page }) => {
  await show(
    page,
    `<style>button { min-width: 44px; min-height: 44px; }</style><h1>Filter</h1>${button}
    <div id="box" role="dialog" aria-modal="true" aria-label="Lagre" hidden><button>Lukk</button></div>
    <button id="after">Etter</button>${onGo(`
      const box = at("#box"); box.hidden = false; at("#box button").focus();
      box.addEventListener("focusout", () => { box.hidden = true; });`)}`,
  );
  const found = await auditDialog(page, ctx, press(page, "#go"), soon);
  expect(names(found)).toEqual(["dialog/focus-escapes #box"]);
});
