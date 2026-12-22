import { expect, type Page, test } from "@playwright/test";
import {
  atViewport,
  checkLayout,
  NARROW,
  undersizedTargets,
  VIEWPORT,
  withTextSpacing,
} from "../src/checks/layout.ts";
import type { CheckContext } from "../src/checks/types.ts";
import { installPageHelpers, pageState } from "../src/inpage.ts";
import type { Finding } from "../src/rules.ts";

const ctx: CheckContext = { where: "/fixture", lang: "nb", theme: "dark", primary: true };

async function findingsOn(page: Page, path: string): Promise<Finding[]> {
  await page.goto(path);
  await installPageHelpers(page);
  return checkLayout(page, ctx);
}

async function rulesOn(page: Page, path: string): Promise<string[]> {
  return [...new Set((await findingsOn(page, path)).map((found) => found.rule))];
}

const RULES_HERE = [
  "layout/reflow",
  "layout/reflow-excepted",
  "layout/text-spacing",
  "layout/target-44",
  "layout/zoom-200",
  "layout/text-overlap",
];

for (const rule of RULES_HERE) {
  test(`${rule}: the failing page fails with exactly this rule`, async ({ page }) => {
    expect(await rulesOn(page, `/${rule}/fail`)).toEqual([rule]);
  });

  test(`${rule}: the passing page is clean`, async ({ page }) => {
    expect(await rulesOn(page, `/${rule}/pass`)).toEqual([]);
  });
}

test("a long URL is one reflow finding on its paragraph", async ({ page }) => {
  const findings = await findingsOn(page, "/layout/reflow/fail");
  expect(findings.map((found) => [found.rule, found.target])).toEqual([["layout/reflow", "#long"]]);
  expect(findings[0]?.message).toContain("passes the right edge");
});

test("a page that hides its sideways overflow on body still fails layout/reflow", async ({
  page,
}) => {
  await page.goto("/layout/reflow/pass");
  await page.addStyleTag({ content: "body { overflow-x: hidden; }" });
  await page.evaluate(() => {
    document
      .querySelector("main")
      ?.insertAdjacentHTML("beforeend", '<div id="wide" style="width: 600px">Bred boks</div>');
  });
  await installPageHelpers(page);
  const findings = await checkLayout(page, ctx);
  expect(findings.map((found) => [found.rule, found.target])).toEqual([["layout/reflow", "#wide"]]);
});

test("a table in a sideways scroller is a warning, a paragraph in one fails", async ({ page }) => {
  await page.goto("/layout/reflow-excepted/pass");
  await page.evaluate(() => {
    document.querySelector("main")?.insertAdjacentHTML(
      "beforeend",
      `<div id="table-wrap" style="overflow-x: auto"><table><tr>${'<td style="white-space: nowrap">Innlandet fylkeskommune</td>'.repeat(4)}</tr></table></div>
       <div id="inline-wrap" style="overflow-x: auto"><p style="white-space: nowrap"><a href="#">Vilkårene for bruk av tjenesten</a> <a href="#">Personvernerklæringen vår i sin helhet</a> <a href="#">Retningslinjer for informasjonskapsler</a></p></div>
       <div id="text-wrap" style="overflow-x: auto"><p style="white-space: nowrap">Denne setningen er altfor lang til en smal skjerm.</p></div>
       <div id="link-wrap" style="overflow-x: auto"><p style="white-space: nowrap">Les <a href="#">vilkårene</a> og <a href="#">personvernet</a> før du fortsetter, de er lange nok til å bli skjult.</p></div>`,
    );
  });
  await installPageHelpers(page);
  // The bare links in #inline-wrap are standalone targets; this test is about reflow.
  const findings = (await checkLayout(page, ctx)).filter(
    (found) => found.rule !== "layout/target-44",
  );
  expect(findings.map((found) => [found.rule, found.label, found.target])).toEqual([
    ["layout/reflow", "wcag", "#inline-wrap"],
    ["layout/reflow", "wcag", "#link-wrap"],
    ["layout/reflow", "wcag", "#text-wrap"],
    ["layout/reflow-excepted", "warning", "#table-wrap"],
  ]);
});

test("after the layout checks the page is back at 1280 x 720 with the same tab stops", async ({
  page,
}) => {
  await page.goto("/responsive");
  await installPageHelpers(page);
  const before = await page.evaluate(pageState);
  await checkLayout(page, ctx);
  expect(page.viewportSize()).toEqual(VIEWPORT);
  expect(await page.evaluate(() => innerWidth)).toBe(VIEWPORT.width);
  expect(await page.evaluate(pageState)).toEqual(before);
});

test("atViewport puts back the size it found, not a constant", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto("/layout/reflow/pass");
  const inside = await atViewport(page, NARROW, async () => page.viewportSize());
  expect(inside).toEqual(NARROW);
  expect(page.viewportSize()).toEqual({ width: 375, height: 667 });
});

test("the 320 px read waits for a header that re-renders 200 ms after the resize", async ({
  page,
}) => {
  await page.goto("/responsive-debounced");
  const before = await page.evaluate(pageState);
  const menu = await atViewport(page, NARROW, () =>
    page.evaluate(() => document.querySelector("#top button") !== null),
  );
  expect(menu).toBe(true);
  // And the same header as before once the size is back.
  expect(await page.evaluate(pageState)).toEqual(before);
});

test("an off-canvas drawer and a toast faded to opacity 0 are no reflow failure", async ({
  page,
}) => {
  await page.goto("/layout/reflow/pass");
  await page.evaluate(() => {
    document.body.insertAdjacentHTML(
      "beforeend",
      '<nav id="drawer" style="position: fixed; top: 0; right: 0; width: 280px; height: 100%; transform: translateX(100%)"><p>Meny</p></nav>' +
        '<div id="toast" style="position: fixed; bottom: 0; left: 0; width: 600px; opacity: 0">Lagret.</div>',
    );
  });
  await installPageHelpers(page);
  const findings = await checkLayout(page, ctx);
  expect(findings.filter((found) => found.rule === "layout/reflow")).toEqual([]);
});

test("a decoration that bleeds off the edge under body overflow-x hidden is no reflow failure", async ({
  page,
}) => {
  await page.goto("/layout/reflow/pass");
  await page.addStyleTag({ content: "body { overflow-x: hidden; }" });
  await page.evaluate(() => {
    document
      .querySelector("main")
      ?.insertAdjacentHTML(
        "beforeend",
        '<div id="glow" aria-hidden="true" style="position: absolute; top: 0; right: -200px; width: 400px; height: 200px; background: radial-gradient(#345, transparent)"></div>',
      );
  });
  await installPageHelpers(page);
  const findings = await checkLayout(page, ctx);
  expect(findings.filter((found) => found.rule === "layout/reflow")).toEqual([]);
});

test("a decoration clipped by a wrapper is no reflow failure", async ({ page }) => {
  await page.goto("/layout/reflow/pass");
  await page.evaluate(() => {
    document
      .querySelector("main")
      ?.insertAdjacentHTML(
        "beforeend",
        '<div id="app" style="position: relative; overflow-x: hidden"><div id="glow" aria-hidden="true" style="position: absolute; top: 0; left: 50%; width: 500px; height: 200px; background: radial-gradient(#345, transparent)"></div></div>',
      );
  });
  await installPageHelpers(page);
  const findings = await checkLayout(page, ctx);
  expect(findings.filter((found) => found.rule === "layout/reflow")).toEqual([]);
});

test("a decoration inside a hero section under a clipping wrapper is no reflow failure", async ({
  page,
}) => {
  await page.goto("/layout/reflow/pass");
  await page.evaluate(() => {
    document
      .querySelector("main")
      ?.insertAdjacentHTML(
        "beforeend",
        '<div id="app" style="overflow-x: hidden"><section style="position: relative"><h2>Velkommen</h2><div aria-hidden="true" style="position: absolute; top: 0; left: 50%; width: 500px; height: 200px"></div></section></div>',
      );
  });
  await installPageHelpers(page);
  const findings = await checkLayout(page, ctx);
  expect(findings.filter((found) => found.rule === "layout/reflow")).toEqual([]);
});

test("a scroller whose list items each fit 320 px is a warning, never a reflow failure", async ({
  page,
}) => {
  await page.goto("/layout/reflow/pass");
  await page.evaluate(() => {
    document
      .querySelector("main")
      ?.insertAdjacentHTML(
        "beforeend",
        `<div id="cards" style="overflow-x: auto"><ul style="display: flex; gap: 16px; margin: 0; padding: 0; list-style: none">${'<li style="flex: 0 0 260px">Kort</li>'.repeat(4)}</ul></div>`,
      );
  });
  await installPageHelpers(page);
  const findings = await checkLayout(page, ctx);
  expect(findings.map((found) => [found.rule, found.target])).toEqual([
    ["layout/reflow-excepted", "#cards"],
  ]);
});

// Adds a style sheet and markup to the clean reflow page, then runs the checks.
async function layoutOf(page: Page, css: string, html: string): Promise<Finding[]> {
  await page.goto("/layout/reflow/pass");
  if (css !== "") await page.addStyleTag({ content: css });
  await page.evaluate((markup) => {
    document.querySelector("main")?.insertAdjacentHTML("beforeend", markup);
  }, html);
  await installPageHelpers(page);
  return checkLayout(page, ctx);
}

test("a box that narrows by a 0.6 s transition inside a clipper is read once it has stopped", async ({
  page,
}) => {
  const findings = await layoutOf(
    page,
    "#wrap { overflow-x: hidden } #inner { width: 1000px; transition: width 0.6s } @media (max-width: 767px) { #inner { width: 100% } }",
    '<div id="wrap"><div id="inner"><p>Tekst i en boks som blir smalere på en liten skjerm.</p></div></div>',
  );
  expect(findings.map((found) => [found.rule, found.target])).toEqual([]);
});

const NOWRAP_TITLE =
  '<h2 id="title" style="white-space: nowrap">Søknad om støtte til prosjektet <svg aria-hidden="true" width="16" height="16"><path d="M0 0h16v16H0z"/></svg></h2>';

test("a nowrap heading with a trailing decorative icon under body overflow-x hidden fails", async ({
  page,
}) => {
  const findings = await layoutOf(page, "body { overflow-x: hidden }", NOWRAP_TITLE);
  expect(findings.map((found) => [found.rule, found.target])).toEqual([
    ["layout/reflow", "#title"],
  ]);
});

test("a nowrap heading with a trailing decorative icon in a clipping box fails on the box", async ({
  page,
}) => {
  const findings = await layoutOf(
    page,
    "",
    `<div id="clip" style="overflow-x: hidden">${NOWRAP_TITLE}</div>`,
  );
  expect(findings.map((found) => [found.rule, found.target])).toEqual([["layout/reflow", "#clip"]]);
});

test("a decoration in a positioned hero under body overflow-x hidden makes no root of the hero", async ({
  page,
}) => {
  const findings = await layoutOf(
    page,
    "body { overflow-x: hidden }",
    '<section id="hero" style="position: relative"><h2>Velkommen</h2><div aria-hidden="true" style="position: absolute; top: 0; left: 50%; width: 500px; height: 200px"></div></section>',
  );
  expect(findings.filter((found) => found.rule.startsWith("layout/reflow"))).toEqual([]);
});

test("a name that ends in an ellipsis inside a clipping card loses nothing for the card", async ({
  page,
}) => {
  const findings = await layoutOf(
    page,
    "",
    '<div id="card" style="position: relative; overflow-x: hidden"><div style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis">Et langt navn som ender i en ellipse på en smal skjerm</div><div aria-hidden="true" style="position: absolute; top: 0; left: 50%; width: 500px; height: 10px"></div></div>',
  );
  expect(findings.filter((found) => found.rule.startsWith("layout/reflow"))).toEqual([]);
});

// A full-width carousel: flush at 1280 px, with side padding below 768 px,
// so the next slide starts at the track's right edge, inside the screen.
const CAROUSEL_CSS =
  "body { margin: 0 } @media (max-width: 767px) { #frame { padding: 0 16px } } #track { overflow: hidden } #row { display: flex }";

test("a carousel whose next slide lies wholly past its clipper is a warning, not a reflow failure", async ({
  page,
}) => {
  // The three slides share the row from 768 px up, so the clip is new below
  // it. A slide past the clipper at 1280 px is in-flow content and would make
  // the clip known there.
  const findings = await layoutOf(
    page,
    `${CAROUSEL_CSS} .slide { flex: 0 0 100% } @media (min-width: 768px) { .slide { flex-basis: 33.333% } }`,
    `<div id="frame"><div id="track"><div id="row">${'<div class="slide"><p>Et lysbilde med tekst</p></div>'.repeat(3)}</div></div></div>`,
  );
  expect(findings.map((found) => [found.rule, found.target])).toEqual([
    ["layout/reflow-excepted", "#track"],
    ["layout/zoom-200", "#track"],
  ]);
});

test("a content column only partly past its clipper still fails layout/reflow", async ({
  page,
}) => {
  const findings = await layoutOf(
    page,
    `${CAROUSEL_CSS} .column { flex: 0 0 200px }`,
    `<div id="frame"><div id="track"><div id="row">${'<div class="column"><p>En kolonne med tekst</p></div>'.repeat(2)}</div></div></div>`,
  );
  expect(findings.filter((found) => found.rule.startsWith("layout/reflow"))).toEqual([
    expect.objectContaining({ rule: "layout/reflow", target: "#track" }),
  ]);
});

test("a nav row in a clipping box whose edge falls in a gap still fails layout/reflow", async ({
  page,
}) => {
  // At 320 px the box runs from 8 to 312 px, the second item ends at 292 px
  // and the third starts at 316 px: the edge lies in the gap, and the third
  // item is still on the screen, in the body's margin.
  const findings = await layoutOf(
    page,
    "#bar { overflow: hidden } #bar ul { display: flex; gap: 24px; margin: 0; padding: 0; list-style: none } #bar li { flex: 0 0 130px }",
    `<nav id="bar"><ul>${["Tjenester", "Om oss", "Kontakt", "Presse"].map((name) => `<li><a href="#">${name}</a></li>`).join("")}</ul></nav>`,
  );
  expect(findings.filter((found) => found.rule.startsWith("layout/reflow"))).toEqual([
    expect.objectContaining({ rule: "layout/reflow", target: "#bar" }),
  ]);
});

test("the same row with scroll snapping or a carousel role description is a warning", async ({
  page,
}) => {
  const items = ["Én", "To", "Tre", "Fire"].map((name) => `<li><p>${name}</p></li>`).join("");
  const findings = await layoutOf(
    page,
    "#snap, #named { overflow: hidden } #snap { scroll-snap-type: x mandatory } #snap ul, #named ul { display: flex; gap: 24px; margin: 0; padding: 0; list-style: none } #snap li, #named li { flex: 0 0 130px }",
    `<div id="snap"><ul>${items}</ul></div><section aria-roledescription="carousel"><div id="named"><ul>${items}</ul></div></section>`,
  );
  expect(findings.filter((found) => found.rule.startsWith("layout/reflow"))).toEqual([
    expect.objectContaining({ rule: "layout/reflow-excepted", target: "#named" }),
    expect.objectContaining({ rule: "layout/reflow-excepted", target: "#snap" }),
  ]);
});

test("a Norwegian carousel or slide role description is a warning too", async ({ page }) => {
  const items = (description: string): string =>
    ["Én", "To", "Tre", "Fire"].map((name) => `<li${description}><p>${name}</p></li>`).join("");
  const findings = await layoutOf(
    page,
    "#karusell, #lysbilde { overflow: hidden } #karusell ul, #lysbilde ul { display: flex; gap: 24px; margin: 0; padding: 0; list-style: none } #karusell li, #lysbilde li { flex: 0 0 130px }",
    `<section aria-roledescription="karusell"><div id="karusell"><ul>${items("")}</ul></div></section><div id="lysbilde"><ul>${items(' aria-roledescription="lysbilde"')}</ul></div>`,
  );
  expect(findings.filter((found) => found.rule.startsWith("layout/reflow"))).toEqual([
    expect.objectContaining({ rule: "layout/reflow-excepted", target: "#karusell" }),
    expect.objectContaining({ rule: "layout/reflow-excepted", target: "#lysbilde" }),
  ]);
});

test("a single column moved into the gutter by a transform still fails layout/reflow", async ({
  page,
}) => {
  const findings = await layoutOf(
    page,
    `${CAROUSEL_CSS} .column { flex: 0 0 100%; transform: translateX(100%) }`,
    '<div id="frame"><div id="track"><div id="row"><div class="column"><p>Første avsnitt</p><p>Andre avsnitt</p></div></div></div></div>',
  );
  expect(findings.filter((found) => found.rule.startsWith("layout/reflow"))).toEqual([
    expect.objectContaining({ rule: "layout/reflow", target: "#track" }),
  ]);
});

test("a clip at both widths is not new when the page adds a sibling of the same tag before it at 320 px", async ({
  page,
}) => {
  // The selector of the clipping box shifts from main > div to
  // main > div:nth-of-type(2) below 768 px; the element is the same.
  await page.goto("/layout/reflow/pass");
  await page.evaluate(() => {
    const main = document.querySelector("main");
    if (!main) return;
    main.insertAdjacentHTML(
      "beforeend",
      '<div style="height: 1.5em; overflow: hidden"><p>Første linje</p><p>Andre linje</p></div>',
    );
    const box = main.lastElementChild;
    const narrow = matchMedia("(max-width: 767px)");
    const apply = (): void => {
      if (narrow.matches) box?.insertAdjacentHTML("beforebegin", '<div class="extra"></div>');
      else main.querySelector(".extra")?.remove();
    };
    narrow.addEventListener("change", apply);
  });
  await installPageHelpers(page);
  expect(await checkLayout(page, ctx)).toEqual([]);
});

const IMAGE = "data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22/%3E";

test("an image past the edge excuses no paragraph past the edge in the same box", async ({
  page,
}) => {
  const findings = await layoutOf(
    page,
    "",
    `<div id="wide" style="width: 800px"><img alt="Kart over Hamar" src="${IMAGE}" style="display: block; width: 800px; height: 40px"><p>Et avsnitt som brytes over flere linjer i en boks som er altfor bred for en smal skjerm.</p></div>`,
  );
  expect(findings.filter((found) => found.rule.startsWith("layout/reflow"))).toEqual([
    expect.objectContaining({ rule: "layout/reflow", target: "#wide" }),
  ]);
});

test("a wide image, an image in a wide box, a table and a code block past the edge are warnings", async ({
  page,
}) => {
  const findings = await layoutOf(
    page,
    "",
    `<img id="map" alt="Kart" src="${IMAGE}" style="display: block; width: 800px; height: 40px">
     <div id="frame" style="width: 800px"><img alt="Kart" src="${IMAGE}" style="display: block; width: 800px; height: 40px"></div>
     <table id="numbers"><tr>${'<td style="white-space: nowrap">Innlandet fylkeskommune</td>'.repeat(3)}</tr></table>
     <pre id="code">const adresse = "https://example.com/en/veldig/lang/adresse/uten/mellomrom";</pre>`,
  );
  expect(findings.map((found) => [found.rule, found.target])).toEqual([
    ["layout/reflow-excepted", "#code"],
    ["layout/reflow-excepted", "#frame"],
    ["layout/reflow-excepted", "#map"],
    ["layout/reflow-excepted", "#numbers"],
  ]);
});

// A full-width row of four 160 px links. At 320 px the third starts at the
// edge and the fourth past it: in-flow content, lost wherever it starts.
const ROW_CSS =
  "body { margin: 0 } #row ul { display: flex; margin: 0; padding: 0; list-style: none } #row li { flex: 0 0 160px }";
const ROW = `<nav id="row"><ul>${["Tjenester", "Om oss", "Kontakt", "Presse"].map((name) => `<li><a href="#">${name}</a></li>`).join("")}</ul></nav>`;

test("a nav row that cuts off links starting at the 320 px edge or past it fails layout/reflow", async ({
  page,
}) => {
  const findings = await layoutOf(page, `${ROW_CSS} #row { overflow: hidden }`, ROW);
  expect(findings.filter((found) => found.rule.startsWith("layout/reflow"))).toEqual([
    expect.objectContaining({ rule: "layout/reflow", target: "#row" }),
  ]);
});

test("the same row under body overflow-x hidden fails layout/reflow, also inside a section with a transform that moves nothing", async ({
  page,
}) => {
  const reflow = async (html: string): Promise<string[][]> =>
    (await layoutOf(page, `${ROW_CSS} body { overflow-x: hidden }`, html))
      .filter((found) => found.rule.startsWith("layout/reflow"))
      .map((found) => [found.rule, found.target]);
  const lost = [
    ["layout/reflow", "#row > ul > li:nth-of-type(3)"],
    ["layout/reflow", "#row > ul > li:nth-of-type(4)"],
  ];
  expect(await reflow(ROW)).toEqual(lost);
  // A layer hint such as translateZ(0) puts nothing out of view on purpose.
  expect(await reflow(`<section style="transform: translateZ(0)">${ROW}</section>`)).toEqual(lost);
});

test("a drawer placed past the edge with position absolute is no reflow failure, nor what it holds", async ({
  page,
}) => {
  const drawer = '<p>Meny</p><a href="#">Hjem</a>';
  const findings = await layoutOf(
    page,
    "body { margin: 0; overflow-x: hidden } #app { position: relative; overflow-x: hidden } @media (min-width: 768px) { #side { position: static } }",
    `<aside id="drawer" style="position: absolute; top: 0; right: -300px; width: 280px">${drawer}</aside>
     <div id="app"><aside id="side" style="position: absolute; top: 0; left: 100%; width: 280px">${drawer}</aside></div>`,
  );
  expect(findings.filter((found) => found.rule.startsWith("layout/reflow"))).toEqual([]);
});

test("a carousel whose height follows the shown slide does not lose the taller next slide at the bottom", async ({
  page,
}) => {
  // Slick, Swiper and Flickity size the clipper to the active slide. The
  // next slide lies wholly past the clipper's right edge: a sideways loss,
  // which the carousel rule judges, never one at the bottom.
  await page.goto("/layout/reflow/pass");
  await page.addStyleTag({
    content:
      "#c { overflow: hidden } #track { display: flex; gap: 24px; align-items: flex-start; transform: translate3d(0, 0, 0) } #track > div { flex: 0 0 100% }",
  });
  await page.evaluate(() => {
    const long =
      "<p>Et lengre lysbilde med mange ord som går over flere linjer på en smal skjerm, men som holder seg på én linje på en bred skjerm med god plass.</p>";
    document
      .querySelector("main")
      ?.insertAdjacentHTML(
        "beforeend",
        `<div id="c"><div id="track"><div id="one"><p>Kort.</p></div><div id="two">${long}</div></div></div>`,
      );
    const fit = (): void => {
      const c = document.querySelector<HTMLElement>("#c");
      const one = document.querySelector<HTMLElement>("#one");
      if (c && one) c.style.height = `${one.offsetHeight}px`;
    };
    fit();
    window.addEventListener("resize", fit);
  });
  await installPageHelpers(page);
  const findings = await checkLayout(page, ctx);
  expect(findings.filter((found) => found.target === "#c").map((found) => found.rule)).toEqual([]);
});

test("a nowrap heading that clips its own words fails, whatever image passes the edge with them", async ({
  page,
}) => {
  const findings = await layoutOf(
    page,
    "",
    `<h2 id="head" style="overflow: hidden; white-space: nowrap">A long heading in several words <img alt="Ny" src="${IMAGE}" style="width: 40px; height: 20px"></h2>`,
  );
  expect(findings.filter((found) => found.rule.startsWith("layout/reflow"))).toEqual([
    expect.objectContaining({ rule: "layout/reflow", target: "#head" }),
  ]);
});

// A nav that is a row of 44 px links at 1280 px and a menu folded shut below
// 768 px, with 30 px links inside it. The fold is the height given.
const foldedMenu = (height: string): string =>
  `#menu ul { display: flex; gap: 16px; margin: 0; padding: 0; list-style: none } #menu a { display: inline-block; min-width: 44px; line-height: 44px } @media (max-width: 767px) { #menu { max-height: ${height}; overflow: hidden } #menu ul { display: block } #menu a { line-height: 30px } }`;
const MENU = `<nav id="menu"><ul>${["Tjenester", "Om oss", "Kontakt"].map((name, index) => `<li><a id="m${index + 1}" href="#">${name}</a></li>`).join("")}</ul></nav><p><a id="small" href="#" style="display: inline-block; line-height: 30px">Mer</a></p>`;

test("a menu folded shut below 768 px is no lost content, and its links are no targets", async ({
  page,
}) => {
  const findings = await layoutOf(page, foldedMenu("0"), MENU);
  // The link outside the menu shows at 30 px and stays a finding.
  expect(findings.map((found) => [found.rule, found.target])).toEqual([
    ["layout/target-44", "#small"],
  ]);
});

test("a menu folded to 10 px still cuts off its content, and a link partly shown is measured", async ({
  page,
}) => {
  const findings = await layoutOf(page, foldedMenu("10px"), MENU);
  expect(findings.map((found) => [found.rule, found.target])).toEqual([
    ["layout/reflow", "#menu"],
    ["layout/target-44", "#m1"],
    ["layout/target-44", "#small"],
    ["layout/zoom-200", "#menu"],
  ]);
});

test("a scroller the page replaces with a new element on a resize is not new at 320 px", async ({
  page,
}) => {
  // A component that remounts on resize: the same markup, a new element.
  await page.goto("/layout/reflow/pass");
  await page.evaluate(() => {
    const markup =
      '<div id="feed" style="overflow-x: auto"><p style="width: 1600px">En rad med tekst som er bredere enn boksen den står i, også ved full bredde på en stor skjerm.</p></div>';
    const main = document.querySelector("main");
    main?.insertAdjacentHTML("beforeend", markup);
    addEventListener("resize", () => {
      const old = document.querySelector("#feed");
      old?.insertAdjacentHTML("afterend", markup);
      old?.remove();
    });
  });
  await installPageHelpers(page);
  expect(await checkLayout(page, ctx)).toEqual([]);
});

test("an error inside atViewport is the error thrown, also when the restore fails", async ({
  page,
}) => {
  await page.goto("/layout/reflow/pass");
  await expect(
    atViewport(page, NARROW, async () => {
      await page.close();
      throw new Error("The read failed.");
    }),
  ).rejects.toThrow("The read failed.");
});

test("an error inside withTextSpacing is the error thrown, also when the restore fails", async ({
  page,
}) => {
  await page.goto("/layout/reflow/pass");
  await expect(
    withTextSpacing(page, async () => {
      await page.close();
      throw new Error("The read failed.");
    }),
  ).rejects.toThrow("The read failed.");
});

test("text spacing is checked under a strict Content-Security-Policy", async ({ page }) => {
  const findings = await findingsOn(page, "/layout/text-spacing/csp");
  expect(findings.map((found) => [found.rule, found.target])).toEqual([
    ["layout/text-spacing", "#line"],
  ]);
});

test("a name that starts to end in an ellipsis under text spacing fails", async ({ page }) => {
  await page.goto("/layout/text-spacing/pass");
  await page.evaluate(() => {
    document
      .querySelector("main")
      ?.insertAdjacentHTML(
        "beforeend",
        '<div id="name" style="width: 130px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">Lagre filteret ditt</div>',
      );
  });
  await installPageHelpers(page);
  const findings = await checkLayout(page, ctx);
  expect(findings.map((found) => [found.rule, found.target])).toEqual([
    ["layout/text-spacing", "#name"],
  ]);
  expect(findings[0]?.message).toContain("ellipsis");
});

test("the text spacing sheet is gone after the checks", async ({ page }) => {
  await page.goto("/layout/text-spacing/pass");
  await installPageHelpers(page);
  await checkLayout(page, ctx);
  const after = await page.evaluate(() => [
    document.adoptedStyleSheets.length,
    getComputedStyle(document.querySelector("#line") ?? document.body).letterSpacing,
  ]);
  expect(after).toEqual([0, "normal"]);
});

async function spacingOnCard(page: Page, html: string): Promise<Finding[]> {
  await page.goto("/layout/text-spacing/pass");
  await page.evaluate((card) => {
    document.querySelector("main")?.insertAdjacentHTML("beforeend", card);
  }, html);
  await installPageHelpers(page);
  return checkLayout(page, ctx);
}

test("the 2 em paragraph margin under text spacing is no lost text", async ({ page }) => {
  const findings = await spacingOnCard(
    page,
    '<div id="card" style="height: 50px; overflow: hidden"><p style="margin-top: 0">Kort tekst</p></div>',
  );
  expect(findings.map((found) => [found.rule, found.target])).toEqual([]);
});

test("empty leading under text spacing is no lost text", async ({ page }) => {
  const findings = await spacingOnCard(
    page,
    '<div id="card" style="height: 22px; overflow: hidden"><p style="margin: 0">Kort tekst</p></div>',
  );
  expect(findings.map((found) => [found.rule, found.target])).toEqual([]);
});

test("text that passes the bottom of its box under text spacing fails", async ({ page }) => {
  const findings = await spacingOnCard(
    page,
    '<div id="card" style="width: 200px; height: 40px; overflow: hidden"><p style="margin: 0; line-height: 20px">Det her er en tekst som brytes over to linjer</p></div>',
  );
  expect(findings.map((found) => [found.rule, found.target])).toEqual([
    ["layout/text-spacing", "#card"],
  ]);
});

test("text lost inside an inner scroller is the scroller's finding, not the outer box's", async ({
  page,
}) => {
  const findings = await spacingOnCard(
    page,
    '<div id="outer" style="height: 80px; overflow: hidden"><div id="inner" style="width: 200px; height: 40px; overflow: auto"><p style="margin: 0">Det her er en lang tekst som fyller mye mer enn firti piksler, og den fortsetter over mange linjer slik at den scroller inne i boksen sin uten at det er noe tap.</p></div><p style="margin-top: 0">Kort</p></div>',
  );
  expect(findings.filter((found) => found.target === "#outer")).toEqual([]);
});

// A 40 px box that fits one 20 px line and a 20 px element under it. The
// override grows the line to 24 px and pushes the element past the bottom.
const pushedBelow = (element: string): string =>
  `<div id="box" style="height: 40px; overflow: hidden; line-height: 20px">Kort tekst${element}</div>`;

test("an image pushed below its box under text spacing fails on the box", async ({ page }) => {
  const findings = await spacingOnCard(
    page,
    pushedBelow(
      '<img alt="Logo" src="data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22/%3E" style="display: block; width: 20px; height: 20px">',
    ),
  );
  expect(findings.map((found) => [found.rule, found.target])).toEqual([
    ["layout/text-spacing", "#box"],
  ]);
});

test("an input pushed below its box under text spacing fails on the box", async ({ page }) => {
  const findings = await spacingOnCard(
    page,
    pushedBelow(
      '<input aria-label="Navn" style="display: block; box-sizing: border-box; height: 20px; margin: 0">',
    ),
  );
  // The 20 px input is also an undersized target; this test is about the clip.
  expect(
    findings
      .filter((found) => found.rule !== "layout/target-44")
      .map((found) => [found.rule, found.target]),
  ).toEqual([["layout/text-spacing", "#box"]]);
});

const CLAMP_TEXT = "Det her er en tekst som brytes over to linjer";
const CLAMP_BOX =
  "width: 200px; margin: 0; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden";

test("a box newly clamped under text spacing fails on its own text", async ({ page }) => {
  const findings = await spacingOnCard(
    page,
    `<p id="clamped" style="${CLAMP_BOX}">${CLAMP_TEXT}</p>`,
  );
  expect(findings.map((found) => [found.rule, found.target])).toEqual([
    ["layout/text-spacing", "#clamped"],
  ]);
});

test("a box newly clamped under text spacing fails on text inside a span", async ({ page }) => {
  const findings = await spacingOnCard(
    page,
    `<p id="clamped" style="${CLAMP_BOX}"><span>${CLAMP_TEXT}</span></p>`,
  );
  expect(findings.map((found) => [found.rule, found.target])).toEqual([
    ["layout/text-spacing", "#clamped"],
  ]);
});

test("a 32 px button and a hidden checkbox in a 20 px label are target findings", async ({
  page,
}) => {
  const findings = await findingsOn(page, "/layout/target-44/fail");
  // The checkbox's input is .sr-only: its label is what the pointer hits.
  expect(findings.map((found) => [found.rule, found.target])).toEqual([
    ["layout/target-44", "#add"],
    ["layout/target-44", "#n1"],
    ["layout/target-44", "#n2"],
    ["layout/target-44", "#n3"],
    ["layout/target-44", "#p1"],
    ["layout/target-44", "#p2"],
    ["layout/target-44", "#switch"],
    ["layout/target-44", "#tiny"],
  ]);
  expect(findings[0]?.message).toContain("32 × 32 px at 320 px and 32 × 32 px at 1280 px");
  // The switch's input sits in a wrapper at opacity 0: its label is measured.
  expect(findings[6]?.message).toMatch(/× 20 px at 320 px and [\d.]+ × 20 px at 1280 px/);
  expect(findings[7]?.message).toMatch(/× 20 px at 320 px and [\d.]+ × 20 px at 1280 px/);
});

test("a button that grows to 44 px above 768 px fails at 320 px only", async ({ page }) => {
  await page.goto("/layout/target-44/pass");
  await page.addStyleTag({
    content:
      "#grow { width: 32px; height: 32px; padding: 0; } @media (min-width: 768px) { #grow { width: 44px; height: 44px; } }",
  });
  await page.evaluate(() => {
    document
      .querySelector("main")
      ?.insertAdjacentHTML(
        "beforeend",
        '<button id="grow" type="button" aria-label="Mer">+</button>',
      );
  });
  await installPageHelpers(page);
  const findings = await checkLayout(page, ctx);
  expect(findings.map((found) => [found.rule, found.target])).toEqual([
    ["layout/target-44", "#grow"],
  ]);
  expect(findings[0]?.message).toContain("at 320 px.");
  expect(findings[0]?.message).not.toContain("1280");
});

test("a 43.6 px button is under 44 px, and the message gives its size to one decimal", async ({
  page,
}) => {
  await page.goto("/layout/target-44/pass");
  await page.evaluate(() => {
    document
      .querySelector("main")
      ?.insertAdjacentHTML(
        "beforeend",
        '<button id="almost" type="button" aria-label="Mer" style="width: 43.6px; height: 43.6px; padding: 0; box-sizing: border-box">+</button>',
      );
  });
  const found = await undersizedTargets(page);
  expect(found.map((target) => target.target)).toEqual(["#almost"]);
  expect(found[0]?.width).toBeCloseTo(43.6, 1);
});

test("a skip link, a link in a sentence and a checkbox in a 44 px label, shown or hidden, are not undersized", async ({
  page,
}) => {
  await page.goto("/layout/target-44/pass");
  expect(await undersizedTargets(page)).toEqual([]);
});

test("skip links above the page and a button in a drawer slid out are no targets, a 30 px link on the page is", async ({
  page,
}) => {
  // #above waits at top: -40px, #slid is moved up by its own height, and
  // #close sits in a fixed drawer moved past the right edge.
  await page.goto("/layout/target-44/pass");
  await page.evaluate(() => {
    document
      .querySelector("main")
      ?.insertAdjacentHTML(
        "beforeend",
        '<a id="small" href="#" style="display: inline-block; line-height: 30px">Mer</a>',
      );
  });
  for (const size of [NARROW, VIEWPORT]) {
    await page.setViewportSize(size);
    const found = await undersizedTargets(page);
    expect(found.map((target) => target.target)).toEqual(["#small"]);
  }
});

test("overlapping text names the other element and both widths", async ({ page }) => {
  const findings = await findingsOn(page, "/layout/text-overlap/fail");
  expect(findings.map((found) => [found.rule, found.target, found.message])).toEqual([
    ["layout/text-overlap", "#over", "Its text overlaps the text of #under at 320 px and 1280 px."],
  ]);
});

test("a 20 px button inside a wrapper at opacity 0 is no target until the wrapper shows", async ({
  page,
}) => {
  await page.goto("/layout/target-44/pass");
  expect(await undersizedTargets(page)).toEqual([]);
  await page.evaluate(() => {
    document.querySelector<HTMLElement>("#faded")?.style.setProperty("opacity", "1");
  });
  const found = await undersizedTargets(page);
  expect(found.map((target) => target.target)).toEqual(["#ghost"]);
});
