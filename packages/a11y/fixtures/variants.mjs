// Each variant is the consumer fixture with a few files changed, the exit code
// the run must end with and what its output must hold. scripts/consumer.mjs
// runs them one after another.
import { WALK_LIMIT } from "../src/checks/keyboard.ts";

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

// An image with no alt text: axe's image-alt, a WCAG 1.1.1 failure. The image
// is an inline SVG, so the fixture site needs no image file.
const NO_ALT = page({
  body: `<main><h1>Om</h1><img src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='10'/%3E"></main>`,
});

const FOREIGN =
  'import { defineConfig } from "@playwright/test";\n\nexport default defineConfig({ testDir: "e2e/a11y" });\n';

// A page that reads its language from localStorage, the way the web-react-ts
// scaffold does.
const stored = (title) =>
  page({
    title,
    head: `${THEME}<script>{ const lang = localStorage.getItem("lang") ?? "nb"; document.documentElement.lang = lang; document.title = "${title} " + lang; }</script>`,
  });

// A header that swaps its links for a menu button below 768 px, re-rendered
// by a matchMedia listener the way a React header is. The layout checks
// resize the page; if they did not put it back at 1280 x 720, the route
// would count a different number of tab stops at the end and fail as
// suite/not-ready.
const RESPONSIVE = page({
  title: "Forside",
  head: `${THEME}<style>header a, header button { display: inline-block; min-width: 44px; min-height: 44px; }</style>`,
  body: `<header id="top"></header>
    <main><h1>Forside</h1><p>Tekst.</p></main>
    <script>
      const wide = matchMedia("(min-width: 768px)");
      const draw = () => {
        document.querySelector("#top").innerHTML = wide.matches
          ? '<a href="/">Forside</a> <a href="/about">Om</a> <a href="/en/">English</a>'
          : '<button type="button">Meny</button>';
      };
      wide.addEventListener("change", draw);
      draw();
    </script>`,
});

// A header re-rendered from a resize handler debounced by 200 ms, as the
// usual useWindowSize hook does it. Its desktop row of links does not wrap,
// so it runs past the right edge at 320 px: a read that comes before the
// swap to the menu button reports a reflow failure the page does not have.
// Two animation frames after a resize are not enough for it; settle() waits
// until the page has stopped changing.
const RESPONSIVE_DEBOUNCED = page({
  title: "Forside",
  head: `${THEME}<style>header { display: flex; gap: 24px; white-space: nowrap; } header a, header button { display: inline-block; min-width: 44px; min-height: 44px; }</style>`,
  body: `<header id="top"></header>
    <main><h1>Forside</h1><p>Tekst.</p></main>
    <script>
      const draw = () => {
        document.querySelector("#top").innerHTML = innerWidth >= 768
          ? '<a href="/">Forside</a><a href="/about">Om oss</a><a href="/#tjenester">Tjenester</a><a href="/#kontakt">Kontakt</a><a href="/en/">English</a>'
          : '<button type="button">Meny</button>';
      };
      let timer;
      addEventListener("resize", () => {
        clearTimeout(timer);
        timer = setTimeout(draw, 200);
      });
      draw();
    </script>`,
});

// A header that swaps its links for a menu button the first time the screen
// is narrow and never swaps back. The keyboard walk at 320 px is the first
// resize, and the route ends with fewer tab stops than it started with. That
// is the keyboard group's resize, not a page that was still loading.
const RESIZE_STICKS = page({
  title: "Forside",
  head: `${THEME}<style>header a, header button { display: inline-block; min-width: 44px; min-height: 44px; }</style>`,
  body: `<header id="top"><a href="/">Forside</a> <a href="/about">Om</a> <a href="/en/">English</a></header>
    <main><h1>Forside</h1><p>Tekst.</p></main>
    <script>
      matchMedia("(max-width: 767px)").addEventListener("change", (event) => {
        if (event.matches) document.querySelector("#top").innerHTML = '<button type="button">Meny</button>';
      });
    </script>`,
});

// A button whose focus style is taken away and nothing put in its place.
const NO_FOCUS_STYLE = page({
  body: '<main><h1>Om</h1><p><button id="quiet" type="button" style="outline: none; min-width: 44px; min-height: 44px">Lagre</button></p></main>',
});

// A button that cancels Tab, Shift+Tab, Escape and the arrow keys: focus
// that reaches it never leaves.
const TRAP = page({
  body: `<main><h1>Om</h1><p><button id="trap" type="button" style="min-width: 44px; min-height: 44px">Fanget</button></p></main>
    <script>
      document.querySelector("#trap").addEventListener("keydown", (event) => {
        if (["Tab", "Escape", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.key)) event.preventDefault();
      });
    </script>`,
});

// One link more than the walk presses Tab, so the walk reaches its cap
// before it leaves the page.
const PAST_THE_CAP = page({
  body: `<main><h1>Om</h1><ul>${Array.from(
    { length: WALK_LIMIT + 1 },
    (_, index) =>
      `<li><a href="/" style="display: inline-block; min-width: 44px; min-height: 44px">Lenke ${index + 1}</a></li>`,
  ).join("")}</ul></main>`,
});

// The cookie dialog of MODAL_AT_LOAD over the header of RESIZE_STICKS
// (stress test B7). Every walk closes the dialog with Escape, so the route is
// loaded again after each one, and the keyboard group's own count around its
// resize must still name the header that stays in its narrow form.
const MODAL_RESIZE_STICKS = page({
  title: "Forside",
  head: `${THEME}<style>header a, header button { display: inline-block; min-width: 44px; min-height: 44px; }</style>`,
  body: `<header id="top"><a href="/">Forside</a> <a href="/about">Om</a> <a href="/en/">English</a></header>
    <div id="consent" role="dialog" aria-modal="true" aria-labelledby="consent-title" style="position: fixed; inset: auto 0 0 0; padding: 16px; background: #000; color: #fff">
      <p id="consent-title">Vi bruker informasjonskapsler.</p>
      <button type="button" style="min-width: 44px; min-height: 44px">Godta</button>
      <button type="button" style="min-width: 44px; min-height: 44px">Avvis</button>
    </div>
    <main><h1>Forside</h1><p>Tekst.</p></main>
    <script>
      matchMedia("(max-width: 767px)").addEventListener("change", (event) => {
        if (event.matches) document.querySelector("#top").innerHTML = '<button type="button">Meny</button>';
      });
      const consent = document.querySelector("#consent");
      const choices = [...consent.querySelectorAll("button")];
      choices[0].focus();
      consent.addEventListener("keydown", (event) => {
        if (event.key === "Escape") {
          consent.remove();
          return;
        }
        if (event.key !== "Tab") return;
        event.preventDefault();
        const at = choices.indexOf(document.activeElement);
        const step = event.shiftKey ? -1 : 1;
        choices[(at + step + choices.length) % choices.length].focus();
      });
    </script>`,
});

// A client router that sends the page on at the first key press. Nothing
// before the keyboard group presses a key, so the redirect lands while the
// walk reads the page: the route must fail in my words, naming the group,
// never with Playwright's context error.
const REDIRECT_ON_KEY = page({
  body: `<main><h1>Om</h1><p><a href="/" style="display: inline-block; min-width: 44px; min-height: 44px; line-height: 44px">Forside</a></p></main>
    <script>addEventListener("keydown", () => location.replace("/"), { once: true });</script>`,
});

// A cookie dialog that opens with the page, holds focus, cycles Tab and
// closes on Escape. The keyboard walk closes it and starts over, and the
// route test loads the page again before layout: the route must pass, never
// fail as suite/not-ready.
const MODAL_AT_LOAD = page({
  body: `<div id="consent" role="dialog" aria-modal="true" aria-labelledby="consent-title" style="position: fixed; inset: auto 0 0 0; padding: 16px; background: #000; color: #fff">
      <p id="consent-title">Vi bruker informasjonskapsler.</p>
      <button type="button" style="min-width: 44px; min-height: 44px">Godta</button>
      <button type="button" style="min-width: 44px; min-height: 44px">Avvis</button>
    </div>
    <main><h1>Om</h1><p><a href="/" style="display: inline-block; min-width: 44px; min-height: 44px; line-height: 44px">Forside</a></p></main>
    <script>
      const consent = document.querySelector("#consent");
      const choices = [...consent.querySelectorAll("button")];
      choices[0].focus();
      consent.addEventListener("keydown", (event) => {
        if (event.key === "Escape") {
          consent.remove();
          return;
        }
        if (event.key !== "Tab") return;
        event.preventDefault();
        const at = choices.indexOf(document.activeElement);
        const step = event.shiftKey ? -1 : 1;
        choices[(at + step + choices.length) % choices.length].focus();
      });
    </script>`,
});

// The same dialog with a 20 px close button whose only focus style is a
// box-shadow (stress test A3). The walk closes the dialog, so only the
// reloads let the forced-colors walk compare the button and layout measure
// it: the route must fail with focus/forced-colors and layout/target-44 on it.
const MODAL_SMALL_TARGET = page({
  body: `<div id="consent" role="dialog" aria-modal="true" aria-labelledby="consent-title" style="position: fixed; inset: auto 0 0 0; padding: 16px; background: #000; color: #fff">
      <p id="consent-title">Vi bruker informasjonskapsler.</p>
      <button type="button" style="min-width: 44px; min-height: 44px">Godta</button>
      <button type="button" style="min-width: 44px; min-height: 44px">Avvis</button>
      <button id="small" type="button" aria-label="Lukk" style="width: 20px; height: 20px; padding: 0">x</button>
      <style>#small:focus-visible { outline: none; box-shadow: 0 0 0 3px #fff; }</style>
    </div>
    <main><h1>Om</h1><p><a href="/" style="display: inline-block; min-width: 44px; min-height: 44px; line-height: 44px">Forside</a></p></main>
    <script>
      const consent = document.querySelector("#consent");
      const choices = [...consent.querySelectorAll("button")];
      choices[0].focus();
      consent.addEventListener("keydown", (event) => {
        if (event.key === "Escape") {
          consent.remove();
          return;
        }
        if (event.key !== "Tab") return;
        event.preventDefault();
        const at = choices.indexOf(document.activeElement);
        const step = event.shiftKey ? -1 : 1;
        choices[(at + step + choices.length) % choices.length].focus();
      });
    </script>`,
});

// The same dialog with its 20 px close button, remembering in localStorage
// that Escape closed it, as many cookie banners do. Only the storage put back
// before the reload opens it again for layout: the route must fail with
// layout/target-44 on the button.
const MODAL_REMEMBERED = page({
  body: `<div id="consent" role="dialog" aria-modal="true" aria-labelledby="consent-title" style="position: fixed; inset: auto 0 0 0; padding: 16px; background: #000; color: #fff">
      <p id="consent-title">Vi bruker informasjonskapsler.</p>
      <button type="button" style="min-width: 44px; min-height: 44px">Godta</button>
      <button type="button" style="min-width: 44px; min-height: 44px">Avvis</button>
      <button id="close" type="button" aria-label="Lukk" style="width: 20px; height: 20px; padding: 0">x</button>
    </div>
    <main><h1>Om</h1><p><a href="/" style="display: inline-block; min-width: 44px; min-height: 44px; line-height: 44px">Forside</a></p></main>
    <script>
      const consent = document.querySelector("#consent");
      const choices = [...consent.querySelectorAll("button")];
      if (localStorage.getItem("consent-closed")) consent.remove();
      else choices[0].focus();
      consent.addEventListener("keydown", (event) => {
        if (event.key === "Escape") {
          localStorage.setItem("consent-closed", "1");
          consent.remove();
          return;
        }
        if (event.key !== "Tab") return;
        event.preventDefault();
        const at = choices.indexOf(document.activeElement);
        const step = event.shiftKey ? -1 : 1;
        choices[(at + step + choices.length) % choices.length].focus();
      });
    </script>`,
});

// A skip link to a menu that #nav:target opens. Enter opens it, and putting
// the URL back with replaceState does not close it, so the page has two more
// tab stops after the probe: the route must pass, never fail as
// suite/not-ready.
const SKIP_TARGET_MENU = page({
  head: `${THEME}<style>.skip { position: absolute; left: -10000px; } .skip:focus { position: static; } #nav { display: none; } #nav:target { display: block; } a { display: inline-block; min-width: 44px; min-height: 44px; line-height: 44px; }</style>`,
  body: `<a class="skip" href="#nav">Meny</a>
    <nav id="nav" aria-label="Meny"><a href="/">Forside</a> <a href="/about">Om</a></nav>
    <main><h1>Om</h1><p><a href="/">Forside</a></p></main>`,
});

const day = (offset) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

const baseline = (over = {}) =>
  JSON.stringify({
    entries: [
      {
        where: "/about",
        rule: "structure/heading-order",
        target: "body > main > h3",
        reason: "Fixture",
        issue: "https://github.com/malinfossum/ward/issues/1",
        expires: day(30),
        ...over,
      },
    ],
  });

const suite = (call) =>
  `import { defineSuite, test } from "@malinfossum/ward-a11y";

defineSuite((title, body) => ${call}(title, body));
`;

// The scenario variants run on one small page in one theme, so they add
// seconds and not minutes: its button saves, its link opens a dialog.
const STEPS = (lang, title, saved) =>
  page({
    lang,
    title,
    head: `${THEME}<style>button, a { display: inline-block; min-width: 44px; min-height: 44px; }</style>`,
    body: `<main><h1 tabindex="-1">${title}</h1><button id="save" type="button">OK</button> <button id="open" type="button">Dialog</button> <a href="#next">Next</a></main>
    <dialog aria-label="${title}"><button type="button">OK</button></dialog>
    <script>
      const by = (css) => document.querySelector(css);
      by("#save").addEventListener("click", () => { by('[role="status"]').textContent = "${saved}"; });
      by("#open").addEventListener("click", () => by("dialog").showModal());
      by("a").addEventListener("click", () => setTimeout(() => by("h1").focus(), 50));
    </script>`,
  });

const SCENARIO = {
  remove: ["site/about", "site/en/about.html", "e2e/a11y/lang.spec.ts"],
  files: {
    "site/index.html": STEPS("nb", "Forside", "Lagret"),
    "site/en/index.html": STEPS("en", "Front page", "Saved"),
    "playwright.a11y.config.ts": config({
      build: "site",
      themes: ["dark"],
      languages: { nb: { routes: ["/"] }, en: { routes: ["/en/"] } },
    }),
  },
};

const scenarios = (body) => `import { test } from "@malinfossum/ward-a11y";

const home = { nb: "/", en: "/en/" };
const saved = { nb: "Lagret", en: "Saved" };
${body}`;

const SAVES = scenarios(`
test("saving announces the result", async ({ page, a11y }) => {
  await page.goto(a11y.route(home));
  await a11y.expectAnnouncement(saved, () => page.locator("#save").click());
});
`);

// Says it twice, and the scenario swallows whatever the helper throws.
const TWICE = scenarios(`
test("saving announces the result", async ({ page, a11y }) => {
  await page.goto(a11y.route(home));
  try {
    await a11y.expectAnnouncement(saved, async () => {
      await page.locator("#save").click();
      await page.waitForTimeout(100);
      await page.locator("#save").click();
    });
  } catch {}
});
`);
const TWICE_ENTRY = {
  where: "saving announces the result",
  rule: "announce/repeated",
  target: "body > div",
};

// A suite file that runs every route in one test and catches what they throw.
const ONE_TEST_SUITE = `import { defineSuite, test } from "@malinfossum/ward-a11y";

const bodies = [];
defineSuite((_title, body) => {
  bodies.push(body);
});

test("every route", async ({ page }, testInfo) => {
  for (const body of bodies) {
    try {
      await body({ page }, testInfo);
    } catch {
      // Swallowed.
    }
  }
});
`;

// One theme, one language and two routes. A variant that proves one thing
// about one page needs no more, and every route test it leaves out is about
// four seconds of the node job. The others keep the consumer's own config,
// with two themes and two languages, since that is what they are about.
const small = ({ files, remove = [], ...variant }) => ({
  ...variant,
  remove: ["site/en", ...remove],
  files: {
    "playwright.a11y.config.ts": config({
      build: "site",
      themes: ["dark"],
      languages: { nb: { routes: ["/", "/about"] } },
    }),
    ...files,
  },
});

export const VARIANTS = [
  { name: "clean", exit: 0, output: [/\b10 passed\b/], summary: [/No findings\./] },
  {
    name: "seeded-defect",
    files: { "site/about/index.html": SKIPPED_LEVEL },
    env: { GITHUB_ACTIONS: "true" },
    exit: 1,
    output: [
      /\/about \(dark-nb\): 1 finding not in the baseline/,
      /house rule {2}structure\/heading-order {2}body > main > h3/,
      /"reason": ""/,
      /^ward-a11y findings$/m,
      /^::error title=ward-a11y structure\/heading-order::house rule: 1 finding on 1 route\./m,
    ],
    exists: ["a11y-report/index.html"],
    summary: [/\| \/about \| house rule \| structure\/heading-order \| 1 \|/],
  },
  {
    name: "known-finding",
    // Also holds a page with a non-ASCII name, whose URL is percent-encoded,
    // and a 404.html that renders the not-found view and answers 404.
    files: {
      "site/about/index.html": SKIPPED_LEVEL,
      "a11y-baseline.json": baseline({ where: "/about/" }),
      "playwright.a11y.config.ts": config({
        ...BASE,
        notFound: "#not-found",
        languages: {
          nb: { routes: ["/", "/about", "/søk", "/404"] },
          en: { routes: ["/en/", "/en/about", "/en/404"] },
        },
      }),
      "site/søk.html": page({ title: "Søk", body: "<main><h1>Søk</h1></main>" }),
      "site/en/404.html": page({
        lang: "en",
        title: "Page not found",
        body: '<main><h1>Page not found</h1><p id="not-found">No such page.</p></main>',
      }),
      "site/404.html": page({
        title: "Fant ikke siden",
        body: '<main><h1>Fant ikke siden</h1><p id="not-found">Siden finnes ikke.</p></main>',
      }),
    },
    exit: 0,
    output: [/\b16 passed\b/],
  },
  {
    // axe runs in every theme, so both projects fail on the same element.
    name: "axe-defect",
    files: { "site/about/index.html": NO_ALT },
    env: { GITHUB_ACTIONS: "true" },
    exit: 1,
    output: [
      /\/about \(dark-nb\): 1 finding not in the baseline/,
      /\/about \(light-nb\): 1 finding not in the baseline/,
      /WCAG 1\.1\.1 {2}axe\/image-alt {2}body > main > img/,
      /"rule": "axe\/image-alt"/,
      /^::error title=ward-a11y axe\/image-alt::WCAG 1\.1\.1: 1 finding on 1 route\./m,
    ],
    summary: [/\| \/about \| WCAG 1\.1\.1 \| axe\/image-alt \| 1 \|/],
  },
  {
    // One entry covers the finding in every theme.
    name: "axe-known",
    files: {
      "site/about/index.html": NO_ALT,
      "a11y-baseline.json": baseline({ rule: "axe/image-alt", target: "body > main > img" }),
    },
    exit: 0,
    output: [/\b10 passed\b/],
    summary: [/No new findings\. 1 is listed in the baseline\./],
  },
  small({
    // The defect is fixed and the entry stayed: axe's rules count as run, so
    // the entry is stale and not "skipped".
    name: "axe-stale",
    files: {
      "a11y-baseline.json": baseline({ rule: "axe/image-alt", target: "body > main > img" }),
    },
    exit: 1,
    output: [/\/about axe\/image-alt body > main > img matches no finding/],
  }),
  small({
    // A best-practice rule warns and never fails the run.
    name: "axe-warning",
    files: {
      "site/about/index.html": page({
        body: "<p>Utenfor landemerkene.</p><main><h1>Om</h1><p>Tekst.</p></main>",
      }),
    },
    exit: 0,
    output: [/\b3 passed\b/],
    summary: [/\| \/about \| warning \| axe\/region \| 1 \|/],
  }),
  small({
    // A password field that blocks paste and shows a toast with a close
    // button. The button is a new tab stop: the route must fail with the
    // finding, never as suite/not-ready, which cannot be listed.
    name: "paste-toast",
    files: {
      "site/about/index.html": page({
        body: `<main><h1>Om</h1><form><label for="password">Passord</label><input id="password" type="password" autocomplete="current-password" style="height: 44px"></form></main>
    <script>
      document.querySelector("#password").addEventListener("paste", (event) => {
        event.preventDefault();
        document.querySelector("main").insertAdjacentHTML("beforeend", '<div class="toast">Lim inn er slått av. <button type="button">Lukk</button></div>');
      });
    </script>`,
      }),
    },
    exit: 1,
    output: [
      /\/about \(dark-nb\): 1 finding not in the baseline/,
      /house rule {2}forms\/paste-blocked {2}#password/,
    ],
    absent: [/suite\/not-ready/],
  }),
  small({
    name: "theme-ignored",
    files: { "site/index.html": page({ title: "Forside", head: "" }) },
    exit: 1,
    output: [/<html data-theme> is missing/, /localStorage/],
  }),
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
  small({
    name: "main-missing",
    files: {
      "site/about/index.html": page({ body: "<div><h1>Om</h1><h3>Hopper over h2</h3></div>" }),
    },
    exit: 1,
    output: [/house rule {2}structure\/main {2}main/],
    absent: [/structure\/heading-order/],
  }),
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
  small({
    name: "client-redirect",
    // A client router that sends /about on to / after the load. The route
    // fails with the package's own words, never Playwright's context error.
    files: {
      "site/about/index.html": page({
        body: '<main><h1>Om</h1><p>Tekst.</p></main><script>setTimeout(() => location.replace("/"), 200);</script>',
      }),
    },
    exit: 1,
    output: [/ward-a11y: \/about ended on \/\. A listed route must stay on its own URL\./],
    absent: [/Execution context was destroyed/],
  }),
  {
    name: "scenario-mjs",
    // A scenario in a .mjs file runs like one in .spec.ts: once per language
    // in the primary theme, so 2 more tests than clean's 10.
    files: {
      "e2e/a11y/extra.spec.mjs": `import { expect, test } from "@malinfossum/ward-a11y";

test("a scenario in a .mjs file runs", async ({ a11y }) => {
  expect(["nb", "en"]).toContain(a11y.lang);
});
`,
    },
    exit: 0,
    output: [/\b12 passed\b/],
  },
  small({
    name: "stale-entry",
    files: { "a11y-baseline.json": baseline() },
    env: { GITHUB_ACTIONS: "true" },
    exit: 1,
    output: [
      /whole-run checks failed/,
      /\/about structure\/heading-order body > main > h3 matches no finding/,
      /^::error::The baseline entry/m,
    ],
  }),
  {
    name: "expired-entry",
    files: { "a11y-baseline.json": baseline({ expires: day(-1) }) },
    env: { CI: "1" },
    exit: 1,
    output: [/ward-a11y cannot start/, /expired on \d{4}-\d{2}-\d{2}/],
    absent: [/\d+ passed/, /This run is incomplete/, /whole-run checks skipped/],
  },
  {
    name: "unlisted-page",
    files: { "site/extra.html": page({ title: "Extra" }) },
    exit: 1,
    output: [/\/extra is in site and no language lists it/],
    absent: [/\d+ passed/],
  },
  {
    name: "duplicate-title",
    files: {
      "site/en/about.html": page({ lang: "en", title: "Om", body: "<main><h1>About</h1></main>" }),
    },
    exit: 1,
    output: [/house rule {2}structure\/title-duplicate/, /"Om" is also the title of/],
  },
  {
    name: "suite-emptied",
    files: { "e2e/a11y/suite.spec.ts": "// The suite file with its call removed.\n" },
    env: { CI: "1" },
    exit: 1,
    output: [/This run is incomplete: 0 of 8 route tests ran/],
  },
  {
    name: "suite-skipped",
    files: { "e2e/a11y/suite.spec.ts": suite("test.skip") },
    env: { CI: "1" },
    exit: 1,
    output: [/This run is incomplete: 0 of 8 route tests ran/],
  },
  {
    name: "filtered-ci",
    args: ["--project", "dark-nb"],
    env: { CI: "1" },
    exit: 1,
    output: [/This run is incomplete: 2 of 8 route tests ran/],
  },
  {
    name: "only-ci",
    files: { "e2e/a11y/suite.spec.ts": suite("test.only") },
    env: { CI: "1" },
    exit: 1,
    output: [/forbid-only|\.only/i],
  },
  {
    name: "filtered-local",
    args: ["--project", "dark-nb"],
    exit: 0,
    output: [/whole-run checks skipped/, /2 of 8 route tests ran/],
  },
  small({
    // The closure catches what the route test throws. The seeded defect makes
    // /about in dark-nb throw, and its test still passes.
    name: "suite-swallows",
    files: {
      "site/about/index.html": SKIPPED_LEVEL,
      "e2e/a11y/suite.spec.ts": `import { defineSuite, test } from "@malinfossum/ward-a11y";

defineSuite((title, body) =>
  test(title, async ({ page }, testInfo) => {
    try {
      await body({ page }, testInfo);
    } catch {
      // Swallowed.
    }
  }),
);
`,
    },
    exit: 1,
    output: [
      /\b3 passed\b/,
      /1 route test passed while the route threw or was still running/,
      /The first is \/about in dark-nb\./,
    ],
  }),
  small({
    // Playwright's own test, not the package's: nothing sees the route tests' status.
    name: "suite-plain-test",
    files: {
      "e2e/a11y/suite.spec.ts": `import { test } from "@playwright/test";
import { defineSuite } from "@malinfossum/ward-a11y";

defineSuite((title, body) => test(title, body));
`,
    },
    exit: 1,
    output: [/\b3 passed\b/, /2 route tests ran outside the package's test/],
  }),
  small({
    // The failing route is marked as expected to fail, so Playwright counts
    // its failure as a pass.
    name: "suite-test-fail",
    files: {
      "site/about/index.html": SKIPPED_LEVEL,
      "e2e/a11y/suite.spec.ts": `import { defineSuite, test } from "@malinfossum/ward-a11y";

defineSuite((title, body) =>
  test(title, async ({ page }, testInfo) => {
    if (title === "a11y:nb /about" && testInfo.project.name === "dark-nb") test.fail();
    await body({ page }, testInfo);
  }),
);
`,
    },
    exit: 1,
    output: [
      /\b3 passed\b/,
      /1 route test ran marked as expected to fail/,
      /The first is \/about in dark-nb\./,
    ],
  }),
  small({
    // The route's error turns into a skip, and a skip fails nothing.
    name: "suite-skip-on-error",
    files: {
      "site/about/index.html": SKIPPED_LEVEL,
      "e2e/a11y/suite.spec.ts": `import { defineSuite, test } from "@malinfossum/ward-a11y";

defineSuite((title, body) =>
  test(title, async ({ page }, testInfo) => {
    await body({ page }, testInfo).catch(() => test.skip());
  }),
);
`,
    },
    exit: 1,
    output: [
      /\b1 skipped\b/,
      /1 route test skipped itself after it started/,
      /The first is \/about in dark-nb\./,
    ],
  }),
  {
    // The body is called and never awaited: every test is over before its
    // route has loaded, so it passes with its record still unfinished.
    name: "suite-no-await",
    files: {
      "e2e/a11y/suite.spec.ts": `import { defineSuite, test } from "@malinfossum/ward-a11y";

defineSuite((title, body) =>
  test(title, async ({ page }, testInfo) => {
    body({ page }, testInfo);
  }),
);
`,
    },
    exit: 1,
    output: [/route tests? passed while the route threw or was still running/],
  },
  {
    // One test runs every route body and swallows their errors. Only one
    // route's status can reach the run records from one test, so a second
    // route in the same test is an error, and the guard fails the test with
    // it even when the suite file catches it.
    name: "suite-one-test",
    files: {
      "site/about/index.html": SKIPPED_LEVEL,
      "e2e/a11y/suite.spec.ts": ONE_TEST_SUITE,
    },
    exit: 1,
    output: [/one test ran \/ and then \/about\./, /Each route needs its own test/],
  },
  small({
    // A retry stands in for a route that fails now and then: /about fails on
    // the first try only and passes on the second.
    name: "suite-retries",
    files: {
      "e2e/a11y/suite.spec.ts": `import { defineSuite, test } from "@malinfossum/ward-a11y";

test.describe.configure({ retries: 2 });

defineSuite((title, body) =>
  test(title, async ({ page }, testInfo) => {
    if (title === "a11y:nb /about" && testInfo.retry === 0) throw new Error("Flaky on the first try.");
    await body({ page }, testInfo);
  }),
);
`,
    },
    exit: 1,
    output: [
      /\b1 flaky\b/,
      /1 route test ran again after a failure/,
      /The first is \/about in dark-nb\./,
    ],
  }),
  small({
    // Every route test twice, as --repeat-each 2 runs it. Each repeat keeps
    // its own record, and the whole-run checks read a route once.
    name: "repeat-each",
    args: ["--repeat-each", "2"],
    env: { CI: "1" },
    exit: 0,
    output: [/\b6 passed\b/],
    absent: [/structure\/title-duplicate/, /whole-run checks/, /route tests? passed while/],
  }),
  {
    // Two repeats of one route, one after the other in one worker: the
    // first throws and the suite file swallows it, the second passes. With
    // one record for both, the second wrote over the first and the run
    // passed.
    name: "repeat-swallowed",
    args: [
      "--repeat-each",
      "2",
      "--workers",
      "1",
      "--project",
      "dark-nb",
      "--grep",
      "a11y:nb /about",
    ],
    files: {
      "e2e/a11y/suite.spec.ts": `import { defineSuite, test } from "@malinfossum/ward-a11y";

defineSuite((title, body) =>
  test(title, async ({ page }, testInfo) => {
    if (testInfo.repeatEachIndex === 0) {
      await page.addInitScript(() => {
        document.addEventListener("DOMContentLoaded", () => {
          document.querySelector("main")?.insertAdjacentHTML("beforeend", "<h3>Hopper over h2</h3>");
        });
      });
    }
    try {
      await body({ page }, testInfo);
    } catch {
      // Swallowed.
    }
  }),
);
`,
    },
    exit: 1,
    output: [
      /\b2 passed\b/,
      /1 route test passed while the route threw or was still running/,
      /The first is \/about in dark-nb\./,
    ],
  },
  {
    // Playwright starts the web server before the global setup, and the
    // fixture's server crashes on a missing folder the way vite preview does.
    name: "build-missing",
    remove: ["site"],
    exit: 1,
    output: [
      /ward-a11y cannot start: The build folder site does not exist\. Run "npm run build" first\./,
    ],
    absent: [/ENOENT/, /\d+ passed/],
  },
  small({
    name: "responsive-header",
    files: { "site/index.html": RESPONSIVE },
    exit: 0,
    output: [/\b3 passed\b/],
    absent: [/suite\/not-ready/],
  }),
  small({
    name: "responsive-debounced",
    files: { "site/index.html": RESPONSIVE_DEBOUNCED },
    exit: 0,
    output: [/\b3 passed\b/],
    absent: [/suite\/not-ready/, /layout\/reflow/, /layout\/target-44/],
  }),
  small({
    name: "resize-sticks",
    files: { "site/index.html": RESIZE_STICKS },
    exit: 1,
    output: [
      /suite\/not-ready: \/ had 3 tab stops before the keyboard check resized it to 320 px and 1 after it put the size back/,
    ],
    absent: [/when its checks started/, /before the layout check/],
  }),
  small({
    name: "redirect-during-walk",
    files: { "site/about/index.html": REDIRECT_ON_KEY },
    exit: 1,
    output: [
      /ward-a11y: \/about ended on \/ while the keyboard check ran\. A listed route must stay on its own URL\./,
    ],
    absent: [/Execution context was destroyed/],
  }),
  small({
    name: "modal-at-load",
    files: { "site/about/index.html": MODAL_AT_LOAD },
    exit: 0,
    output: [/\b3 passed\b/],
    absent: [/suite\/not-ready/, /keyboard\//],
  }),
  small({
    name: "modal-small-target",
    files: { "site/about/index.html": MODAL_SMALL_TARGET },
    exit: 1,
    output: [
      /house rule {2}layout\/target-44 {2}#small/,
      /house rule {2}focus\/forced-colors {2}#small/,
    ],
    absent: [/suite\/not-ready/, /keyboard\//],
  }),
  small({
    name: "modal-remembered",
    files: { "site/about/index.html": MODAL_REMEMBERED },
    exit: 1,
    output: [/house rule {2}layout\/target-44 {2}#close/],
    absent: [/suite\/not-ready/, /keyboard\//],
  }),
  small({
    name: "skip-link-target-menu",
    files: { "site/about/index.html": SKIP_TARGET_MENU },
    exit: 0,
    output: [/\b3 passed\b/],
    absent: [/suite\/not-ready/, /keyboard\//],
  }),
  small({
    // 5 tab stops at load: the header's three links and the dialog's two
    // buttons. After the resize the header holds one button: 3.
    name: "modal-resize-sticks",
    files: { "site/index.html": MODAL_RESIZE_STICKS },
    exit: 1,
    output: [
      /suite\/not-ready: \/ had 5 tab stops before the keyboard check resized it to 320 px and 3 after it put the size back/,
    ],
    absent: [/when its checks started/, /before the layout check/, /keyboard\/trap/],
  }),
  {
    // The WCAG 2.4.7 failure through the whole path: the finding, the label
    // and the entry ready to paste. In the primary theme the same button
    // shows nothing in forced colors either.
    name: "focus-not-visible",
    files: { "site/about/index.html": NO_FOCUS_STYLE },
    exit: 1,
    output: [
      /\/about \(dark-nb\): 2 findings not in the baseline/,
      /\/about \(light-nb\): 1 finding not in the baseline/,
      /WCAG 2\.4\.7 {2}focus\/not-visible {2}#quiet/,
      /house rule {2}focus\/forced-colors {2}#quiet/,
      /"rule": "focus\/not-visible"/,
      /"target": "#quiet"/,
      /"reason": ""/,
    ],
    absent: [/focus\/faint/, /suite\/walk-limit/],
  },
  {
    // Stuck on one button, and no escape key moves focus out: a trap at
    // 1280 px and at 320 px is one finding that names both widths.
    name: "keyboard-trap",
    files: { "site/about/index.html": TRAP },
    exit: 1,
    output: [
      /\/about \(dark-nb\): 1 finding not in the baseline/,
      /\/about \(light-nb\): 1 finding not in the baseline/,
      /WCAG 2\.1\.2 {2}keyboard\/trap {2}#trap/,
      /at 1280 px and at 320 px/,
      /"rule": "keyboard\/trap"/,
    ],
    absent: [/suite\/walk-limit/, /keyboard\/focus-dropped/, /suite\/not-ready/],
  },
  {
    // A walk that reaches its cap is a run error: no finding, no entry to
    // paste. One theme, so the run holds one capped walk; its time is the
    // closest a variant Ward keeps comes to the 120 s timeout.
    name: "walk-limit",
    files: {
      "site/about/index.html": PAST_THE_CAP,
      "playwright.a11y.config.ts": config({ ...BASE, themes: ["dark"] }),
    },
    exit: 1,
    output: [/suite\/walk-limit/, /\b1 failed\b/, /\b5 passed\b/],
    absent: [/"reason": ""/, /not in the baseline/, /Test timeout of \d+ms exceeded/],
  },
  {
    // Every helper on a page that does it right, in both languages, with the
    // page loaded by a hook, before the test itself has begun.
    name: "scenario-clean",
    ...SCENARIO,
    files: {
      ...SCENARIO.files,
      "e2e/a11y/steps.spec.ts": scenarios(`
test.beforeEach(async ({ page, a11y }) => {
  await page.goto(a11y.route(home));
});

test("every helper passes", async ({ page, a11y }) => {
  await a11y.audit();
  await a11y.audit("main");
  await a11y.expectAnnouncement(saved, () => page.locator("#save").click());
  await a11y.expectNoAnnouncement(() => page.keyboard.press("Tab"));
  await a11y.auditDialog(() => page.locator("#open").click());
  await a11y.expectRouteChange(() => page.getByRole("link").click());
});
`),
    },
    env: { CI: "1" },
    exit: 0,
    output: [/\b4 passed\b/],
    summary: [/No findings\./],
  },
  {
    // The finding fails the test after its last line, so a try around the
    // helper hides nothing.
    name: "scenario-finding",
    ...SCENARIO,
    files: { ...SCENARIO.files, "e2e/a11y/steps.spec.ts": TWICE },
    args: ["steps.spec.ts", "--project", "dark-nb"],
    env: { GITHUB_ACTIONS: "true" },
    exit: 1,
    output: [
      /saving announces the result \(dark-nb\): 1 finding not in the baseline/,
      /house rule {2}announce\/repeated {2}body > div/,
      /"where": "saving announces the result"/,
      /^::error title=ward-a11y announce\/repeated::house rule: 1 finding in 1 scenario\./m,
    ],
    summary: [/\| saving announces the result \| house rule \| announce\/repeated \| 1 \|/],
  },
  {
    // One entry covers the scenario in both languages.
    name: "scenario-known",
    ...SCENARIO,
    files: {
      ...SCENARIO.files,
      "e2e/a11y/steps.spec.ts": TWICE,
      "a11y-baseline.json": baseline(TWICE_ENTRY),
    },
    exit: 0,
    output: [/\b4 passed\b/, /1 known finding, listed in the baseline/],
  },
  {
    // The scenario was renamed, and the entry kept its old title.
    name: "scenario-stale",
    ...SCENARIO,
    files: {
      ...SCENARIO.files,
      "e2e/a11y/steps.spec.ts": SAVES,
      "a11y-baseline.json": baseline({ ...TWICE_ENTRY, where: "saving a filter" }),
    },
    exit: 1,
    output: [
      /saving a filter announce\/repeated body > div matches no finding\. No scenario with that title ran/,
    ],
  },
  {
    // Every route runs, and the filter drops the one scenario.
    name: "scenario-filtered-ci",
    ...SCENARIO,
    files: { ...SCENARIO.files, "e2e/a11y/steps.spec.ts": SAVES },
    args: ["--grep-invert", "saving"],
    env: { CI: "1" },
    exit: 1,
    output: [/\b2 passed\b/, /This run was filtered \(--grep-invert\)/],
  },
  {
    // What a scenario can get wrong about the package, one test each.
    name: "scenario-errors",
    ...SCENARIO,
    files: {
      ...SCENARIO.files,
      "e2e/a11y/steps.spec.ts": scenarios(`
test("a helper nobody awaits", async ({ page, a11y }) => {
  await page.goto(a11y.route(home));
  a11y.expectAnnouncement(saved, () => page.locator("#save").click());
});

test("a language with no text", async ({ page, a11y }) => {
  await page.goto(a11y.route(home));
  await a11y.expectAnnouncement({ en: "Saved" }, () => page.locator("#save").click());
});

test("/ as a title", async () => {});

test("an error the scenario catches", async ({ page, a11y }) => {
  await page.goto(a11y.route(home));
  await a11y.expectNoAnnouncement(() => page.locator("#save").click());
  await a11y.auditDialog(() => page.locator("#save").click(), { timeout: 200 }).catch(() => {});
});

test("no page yet", async ({ a11y }) => {
  await a11y.expectNoAnnouncement(() => undefined);
});
`),
    },
    args: ["steps.spec.ts", "--project", "dark-nb"],
    exit: 1,
    output: [
      /\b5 failed\b/,
      /a11y\.auditDialog\(\) failed: .*no dialog opened.* The scenario caught that error/,
      // What an earlier step found is still in the list.
      /house rule {2}announce\/unexpected {2}body > div/,
      /a11y\.expectAnnouncement\(\) was still running when the scenario ended/,
      /a11y\.expectAnnouncement\(\) has no value for the language "nb"/,
      /the scenario title \/ as a title starts with \//,
      /no page is open yet/,
    ],
  },
  {
    // test.fail() turns a finding into a pass, and two scenarios with one
    // title would share a baseline entry.
    name: "scenario-test-fail",
    ...SCENARIO,
    files: {
      ...SCENARIO.files,
      "e2e/a11y/steps.spec.ts": TWICE.replace("test(", "test.fail("),
      "e2e/a11y/twin.spec.ts": SAVES,
    },
    args: ["steps.spec.ts", "twin.spec.ts", "--project", "dark-nb"],
    exit: 1,
    output: [
      /\b2 passed\b/,
      /1 scenario ran marked as expected to fail/,
      /Two scenarios have the title "saving announces the result"/,
    ],
  },
  // The run split in two, the way ci.yml's a11y-parts does it. exit is the merge's.
  {
    name: "parts-clean",
    parts: 2,
    files: { "playwright.a11y.config.ts": config({ ...BASE, themes: ["dark"] }) },
    env: { CI: "1" },
    exit: 0,
    output: [/part 1 of 2/, /part 2 of 2/, /2 parts merged/],
    absent: [/whole-run checks failed/, /This run is incomplete/],
  },
  {
    name: "parts-stale-entry",
    parts: 2,
    files: {
      "playwright.a11y.config.ts": config({ ...BASE, themes: ["dark"] }),
      "a11y-baseline.json": baseline(),
    },
    env: { CI: "1" },
    exit: 1,
    output: [/whole-run checks failed/, /matches no finding/],
  },
  {
    // The finding sits in one part, and the merge reads it from that record.
    name: "parts-failed",
    parts: 2,
    files: {
      "playwright.a11y.config.ts": config({ ...BASE, themes: ["dark"] }),
      "site/about/index.html": SKIPPED_LEVEL,
    },
    redParts: true,
    env: { CI: "1" },
    exit: 1,
    output: [
      /1 test failed in its own part\. The first is \/about in dark-nb\./,
      /whole-run checks failed/,
    ],
    absent: [/parts merged/, /This run is incomplete/],
  },
  {
    // Each test runs / and is refused the other routes, and it catches that.
    // Playwright still has it as passed when the guard writes the status. The
    // merge is red either way, so the output below is what proves the guard.
    name: "parts-two-routes",
    parts: 2,
    files: {
      "playwright.a11y.config.ts": config({ ...BASE, themes: ["dark"] }),
      "e2e/a11y/suite.spec.ts": ONE_TEST_SUITE,
    },
    redParts: true,
    env: { CI: "1" },
    exit: 1,
    output: [/2 tests failed in their own parts\. The first is /],
    absent: [/parts merged/],
  },
  {
    name: "parts-lost",
    parts: 2,
    files: { "playwright.a11y.config.ts": config({ ...BASE, themes: ["dark"] }) },
    lostPart: 2,
    env: { CI: "1" },
    exit: 1,
    output: [/Part 2 of 2 left no records/],
  },
];
