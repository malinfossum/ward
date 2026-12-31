import assert from "node:assert/strict";
import { test } from "node:test";
import {
  type A11yOptions,
  expectedRoutes,
  FOREIGN_CONFIG,
  isCI,
  metaOf,
  otherLanguages,
  perLanguage,
  readyFor,
  routeTitle,
  storageFor,
  validateOptions,
} from "../src/options.ts";

const options = (over: Partial<A11yOptions> = {}): A11yOptions => ({
  build: "dist",
  themes: ["dark", "light"],
  languages: { nb: { routes: ["/", "/about"] }, en: { routes: ["/en/", "/en/about"] } },
  ...over,
});

test("a project's filter drops every other language's route tests and keeps scenarios", () => {
  const filter = otherLanguages("nb");
  assert.equal(filter.test(`dark-nb suite.spec.ts ${routeTitle("en", "/en/")}`), true);
  assert.equal(filter.test(`dark-nb suite.spec.ts ${routeTitle("nb", "/about")}`), false);
  assert.equal(filter.test("dark-nb filter.spec.ts saving a filter announces the result"), false);
});

test("a language code is read as text in the filter, and nb does not swallow nb-NO", () => {
  assert.equal(otherLanguages("nb").test(routeTitle("nb-NO", "/")), true);
  assert.equal(otherLanguages("nb-NO").test(routeTitle("nb-NO", "/")), false);
  assert.equal(otherLanguages("a.b").test(routeTitle("axb", "/")), true);
});

test("every project expects its own language's routes, in their normal form", () => {
  const expected = expectedRoutes(options());
  assert.equal(expected.length, 8);
  assert.deepEqual(expected[0], { project: "dark-nb", lang: "nb", where: "/" });
  assert.deepEqual(expected.at(-1), { project: "light-en", lang: "en", where: "/en/about" });
  assert.ok(expected.some((route) => route.project === "dark-en" && route.where === "/en"));
});

test("the theme is always stored, and a language's own storage comes after it", () => {
  const stored = options({ languages: { en: { routes: ["/"], storage: { lang: "en" } } } });
  assert.deepEqual(storageFor(stored, "light", "en"), [
    ["theme", "light"],
    ["lang", "en"],
  ]);
  assert.deepEqual(storageFor(options(), "dark", "nb"), [["theme", "dark"]]);
});

test("ready is one selector for all routes or one per route, in any form of the route", () => {
  assert.equal(readyFor(options({ ready: "#app[data-ready]" }), "/about"), "#app[data-ready]");
  const perRoute = options({ ready: { "/about/": "#loaded" } });
  assert.equal(readyFor(perRoute, "/about"), "#loaded");
  assert.equal(readyFor(perRoute, "/"), undefined);
  assert.equal(readyFor(options(), "/"), undefined);
});

test("a value per language is picked by the project's language, and a missing one names it", () => {
  const languages = ["nb", "en"];
  assert.equal(
    perLanguage({ nb: "/sok", en: "/en/search" }, "en", languages, "a11y.route()"),
    "/en/search",
  );
  assert.throws(
    () => perLanguage({ nb: "/sok" }, "en", languages, "a11y.route()"),
    /a11y\.route\(\) has no value for the language "en"/,
  );
  assert.throws(
    () => perLanguage("/sok", "nb", languages, "a11y.route()"),
    /one value per language/,
  );
  assert.equal(perLanguage("/sok", "nb", ["nb"], "a11y.route()"), "/sok");
});

test("a project that defineA11yConfig() did not make is refused with the instruction", () => {
  assert.throws(() => metaOf({ metadata: {} }), { message: FOREIGN_CONFIG });
  assert.throws(() => metaOf({}), { message: FOREIGN_CONFIG });
  assert.match(FOREIGN_CONFIG, /playwright test -c playwright\.a11y\.config\.ts/);
  assert.deepEqual(metaOf({ metadata: { theme: "dark", lang: "nb", primary: true } }), {
    theme: "dark",
    lang: "nb",
    primary: true,
  });
});

test("options that cannot work are refused with the reason", () => {
  assert.doesNotThrow(() => validateOptions(options()));
  const bad: [Partial<A11yOptions>, RegExp][] = [
    [{ build: "" }, /build/],
    [{ themes: [] }, /at least one theme/],
    [{ themes: ["dark", "dark"] }, /"dark" is listed twice/],
    [{ languages: {} }, /at least one language/],
    [{ languages: { nb: { routes: [] } } }, /"nb" has no routes/],
    [{ languages: { nb: { routes: ["about"] } } }, /"about" must start with \//],
    [{ languages: { nb: { routes: ["/", "/#/about"] } } }, /what follows \? or # is not part/],
    [
      { languages: { nb: { routes: ["/about", "/about/"] } } },
      /"\/about\/" is listed twice under "nb"/,
    ],
    [{ ready: { "/missing": "#x" } }, /ready names "\/missing", which is not a listed route/],
  ];
  for (const [over, message] of bad) {
    assert.throws(() => validateOptions(options(over)), message);
  }
});

test("a language key is the primary subtag only", () => {
  const withKey = (key: string) => options({ languages: { [key]: { routes: ["/"] } } });
  for (const key of ["", "en GB", "nb-NO"]) {
    assert.throws(
      () => validateOptions(withKey(key)),
      new RegExp(`language key "${key}".*primary subtag only.*nb, not nb-NO`),
    );
  }
  for (const key of ["nb", "en"]) assert.doesNotThrow(() => validateOptions(withKey(key)));
});

test("two language keys that differ only in case are refused, naming both", () => {
  const same = options({ languages: { nb: { routes: ["/"] }, NB: { routes: ["/no"] } } });
  assert.throws(() => validateOptions(same), /language keys "nb" and "NB" are the same language/);
});

test("CI counts as set only when it holds something other than empty, 0 or false", () => {
  for (const value of [undefined, "", " ", "0", "false", "FALSE", " False "]) {
    assert.equal(isCI(value === undefined ? {} : { CI: value }), false, String(value));
  }
  for (const value of ["1", "true", "TRUE", "yes"]) {
    assert.equal(isCI({ CI: value }), true, value);
  }
});

test("GitHub Actions is CI whatever CI holds", () => {
  assert.equal(isCI({ CI: "false", GITHUB_ACTIONS: "true" }), true);
  assert.equal(isCI({ GITHUB_ACTIONS: "true" }), true);
  assert.equal(isCI({ GITHUB_ACTIONS: "false" }), false);
});

test("a config value with a line break never starts a line of the config error", () => {
  const spoof = "\n::error::spoofed";
  const cases: Partial<A11yOptions>[] = [
    { languages: { nb: { routes: [`about${spoof}`] } } },
    { languages: { nb: { routes: [`/a${spoof}`, `/a${spoof}`] } } },
    { ready: { [`/missing${spoof}`]: "#x" } },
    { themes: [`dark${spoof}`, `dark${spoof}`] },
  ];
  for (const over of cases) {
    assert.throws(
      () => validateOptions(options(over)),
      (error: Error) => {
        assert.doesNotMatch(error.message, /^\s*::/m, error.message);
        assert.match(error.message, / ::error::spoofed/);
        return true;
      },
    );
  }
});
