import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { test } from "node:test";
import { addressOf, askPreview, pagesInBuild, strayTests, unlistedPages } from "../src/pages.ts";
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

test("a page in a folder of its own is asked for with a trailing slash", () => {
  // vite preview answers /about with the front page when only about/index.html is there.
  const dir = build([
    "index.html",
    "about/index.html",
    "en/about.html",
    "both.html",
    "both/index.html",
    "s\u00f8k/index.html",
  ]);
  try {
    assert.equal(addressOf("/about", dir), "/about/");
    assert.equal(addressOf("/about?a=1", dir), "/about/?a=1");
    assert.equal(addressOf("/s\u00f8k", dir), "/s\u00f8k/");
    assert.equal(addressOf("/s%C3%B8k", dir), "/s%C3%B8k/");
    for (const same of ["/", "/about/", "/about/index.html", "/en/about", "/both", "/none", "/%"]) {
      assert.equal(addressOf(same, dir), same);
    }
  } finally {
    cleanup(dir);
  }
});

test("a test file the config never runs is named, and a helper file is not", () => {
  const dir = build([
    "suite.spec.ts",
    "a.spec.mjs",
    "b.test.ts",
    "deep/c.spec.tsx",
    "d.test.cjs",
    "help.ts",
  ]);
  try {
    assert.deepEqual(strayTests(dir), ["b.test.ts", "d.test.cjs", "deep/c.spec.tsx"]);
    assert.deepEqual(strayTests(join(dir, "none")), []);
  } finally {
    cleanup(dir);
  }
});

test("a preview that answers 404 to a trailing slash is asked for routes as they are written", async () => {
  // Astro's preview does with trailingSlash: "never".
  const dir = build(["index.html", "about/index.html", "404/index.html"]);
  const options = {
    build: dir,
    themes: ["dark"],
    languages: { nb: { routes: ["/404", "/about"] } },
  };
  const asked: string[] = [];
  let status = 404;
  const server = createServer((request, response) => {
    asked.push(request.url ?? "");
    response.writeHead(status).end();
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    await askPreview(options, dir, origin);
    assert.equal(addressOf("/about", dir), "/about");
    status = 200;
    await askPreview(options, dir, origin);
    assert.equal(addressOf("/about", dir), "/about/");
    assert.deepEqual(asked, ["/about/", "/about/"]);
  } finally {
    server.closeAllConnections();
    server.close();
    cleanup(dir);
  }
});

test("a preview that never answers does not hold up the setup, and the log says so", async (t) => {
  const dir = build(["index.html", "about/index.html"]);
  const options = { build: dir, themes: ["dark"], languages: { nb: { routes: ["/about"] } } };
  const server = createServer(() => {});
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    const log = t.mock.method(console, "log", () => {});
    await askPreview(options, dir, origin, 50);
    assert.equal(addressOf("/about", dir), "/about/");
    assert.deepEqual(
      log.mock.calls.map((call) => call.arguments),
      [
        [
          "ward-a11y: the preview did not answer /about/ within 0.05 s. If it serves pages without a trailing slash only, the routes in a folder will fail with 404.",
        ],
      ],
    );
  } finally {
    server.closeAllConnections();
    server.close();
    cleanup(dir);
  }
});
