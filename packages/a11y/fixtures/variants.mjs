// Each variant is the consumer fixture with a few files changed, the exit code
// the run must end with and what its output must hold. scripts/consumer.mjs
// runs them one after another.

const THEME =
  '<script>document.documentElement.dataset.theme = localStorage.getItem("theme") ?? "dark";</script>';

export const page = ({
  lang = "nb",
  title = "Om",
  body = "<main><h1>Om</h1><p>Tekst.</p></main>",
  head = THEME,
} = {}) =>
  `<!doctype html>
<html lang="${lang}">
  <head>
    <meta charset="utf-8">
    <title>${title}</title>
    ${head}
  </head>
  <body>
    ${body}
    <div role="status"></div>
  </body>
</html>
`;

const config = (options) =>
  `import { defineA11yConfig } from "@malinfossum/ward-a11y";

export default defineA11yConfig(${JSON.stringify(options, null, 2)});
`;

const BASE = {
  build: "site",
  themes: ["dark", "light"],
  languages: {
    nb: { routes: ["/", "/about"] },
    en: { routes: ["/en/", "/en/about"] },
  },
};

const SKIPPED_LEVEL = page({ body: "<main><h1>Om</h1><h3>Hopper over h2</h3></main>" });

const FOREIGN =
  'import { defineConfig } from "@playwright/test";\n\nexport default defineConfig({ testDir: "e2e/a11y" });\n';

// A page that reads its language from localStorage, the way the web-react-ts
// scaffold does.
const stored = (title) =>
  page({
    title,
    head: `${THEME}<script>{ const lang = localStorage.getItem("lang") ?? "nb"; document.documentElement.lang = lang; document.title = "${title} " + lang; }</script>`,
  });

export const VARIANTS = [
  { name: "clean", exit: 0, output: [/\b10 passed\b/] },
  {
    name: "seeded-defect",
    files: { "site/about/index.html": SKIPPED_LEVEL },
    exit: 1,
    output: [
      /\/about \(dark-nb\): 1 finding not in the baseline/,
      /house rule {2}structure\/heading-order {2}body > main > h3/,
      /"reason": ""/,
    ],
  },
  {
    name: "known-finding",
    files: {
      "site/about/index.html": SKIPPED_LEVEL,
      "a11y-baseline.json": JSON.stringify({
        entries: [
          {
            where: "/about/",
            rule: "structure/heading-order",
            target: "body > main > h3",
            reason: "Fixture: a known finding softens the run",
            issue: "https://github.com/malinfossum/ward/issues/1",
            expires: new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10),
          },
        ],
      }),
    },
    exit: 0,
    output: [/\b10 passed\b/],
  },
  {
    name: "theme-ignored",
    files: { "site/index.html": page({ title: "Forside", head: "" }) },
    exit: 1,
    output: [/<html data-theme> is null/, /localStorage/],
  },
  {
    name: "not-found",
    files: {
      "playwright.a11y.config.ts": config({ ...BASE, notFound: "#not-found" }),
      // The not-found view arrives after the load event, as a client router's does.
      "site/about/index.html": page({
        body: `<main><h1>Om</h1></main><script>setTimeout(() => { document.querySelector("main").insertAdjacentHTML("beforeend", '<p id="not-found">Fant ikke siden</p>'); }, 300);</script>`,
      }),
    },
    exit: 1,
    output: [/suite\/not-found/],
  },
  {
    // Only the scenario loads, so the throw comes from the a11y fixture.
    name: "foreign-config",
    files: { "playwright.foreign.config.ts": FOREIGN },
    config: "playwright.foreign.config.ts",
    args: ["lang.spec"],
    exit: 1,
    output: [/defineA11yConfig\(\) did not make/],
  },
  {
    // The suite file loads too, so the throw comes from defineSuite().
    name: "foreign-config-suite",
    files: { "playwright.foreign.config.ts": FOREIGN },
    config: "playwright.foreign.config.ts",
    exit: 1,
    output: [/defineA11yConfig\(\) did not make/],
  },
  {
    name: "main-missing",
    files: {
      "site/about/index.html": page({ body: "<div><h1>Om</h1><h3>Hopper over h2</h3></div>" }),
    },
    exit: 1,
    output: [/house rule {2}structure\/main {2}main/],
    absent: [/structure\/heading-order/],
  },
  {
    name: "storage-language",
    remove: ["site/en"],
    files: {
      "playwright.a11y.config.ts": config({
        ...BASE,
        languages: {
          nb: { routes: ["/", "/about"], storage: { lang: "nb" } },
          en: { routes: ["/", "/about"], storage: { lang: "en" } },
        },
      }),
      "site/index.html": stored("Forside"),
      "site/about/index.html": stored("Om"),
      "e2e/a11y/lang.spec.ts": `import { expect, test } from "@malinfossum/ward-a11y";

test("the about page says which language it is in", async ({ page, a11y }) => {
  await page.goto(a11y.route({ nb: "/about", en: "/about" }));
  await expect(page.locator("html")).toHaveAttribute("lang", a11y.lang);
});
`,
    },
    exit: 0,
    output: [/\b10 passed\b/],
  },
];
