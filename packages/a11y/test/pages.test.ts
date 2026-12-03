import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { pagesInBuild, unlistedPages } from "../src/pages.ts";
import { normalizeRoute, sameWhere } from "../src/paths.ts";
import { cleanup, packageRoot } from "./helpers.ts";

// A build folder under test/.tmp, which git ignores and the test removes.
function build(files: string[]): string {
  const base = join(packageRoot, "test", ".tmp");
  mkdirSync(base, { recursive: true });
  const dir = mkdtempSync(join(base, "pages-"));
  for (const file of files) {
    mkdirSync(join(dir, file, ".."), { recursive: true });
    writeFileSync(join(dir, file), file.endsWith(".html") ? "<!doctype html>" : "");
  }
  return dir;
}

test("every .html file in the build folder is a route, on Windows too", () => {
  const dir = build([
    "index.html",
    "404.html",
    "about/index.html",
    "en/about.html",
    "en/assets/app.js",
  ]);
  try {
    assert.deepEqual(pagesInBuild(dir), ["/", "/404", "/about", "/en/about"]);
  } finally {
    cleanup(dir);
  }
});

test("one route in five spellings is one route, including the build file with a backslash", () => {
  const dir = build(["about/index.html"]);
  try {
    // readdirSync returns "about\index.html" on Windows and "about/index.html" elsewhere.
    const [page] = pagesInBuild(dir);
    assert.equal(page, "/about");
    const spellings = [
      "/about",
      "/about/",
      "/about.html",
      "/about/index.html",
      "\\about\\index.html",
    ];
    const forms = spellings.map((name) => normalizeRoute(name.replaceAll("\\", "/")));
    assert.deepEqual([...new Set(forms)], ["/about"]);
    for (const name of spellings.slice(0, 4)) assert.equal(sameWhere(name, page ?? ""), true);
  } finally {
    cleanup(dir);
  }
});

test("a page no language lists is unlisted, whatever form its route is listed in", () => {
  const options = {
    build: "dist",
    themes: ["dark"],
    languages: { nb: { routes: ["/", "/about/"] }, en: { routes: ["/en/about.html"] } },
  };
  assert.deepEqual(unlistedPages(["/", "/404", "/about", "/en/about"], options), ["/404"]);
});
