import assert from "node:assert/strict";
import { test } from "node:test";
import { buildProblems } from "../src/globalSetup.ts";
import type { A11yOptions } from "../src/options.ts";

const options: A11yOptions = {
  build: "dist",
  themes: ["dark"],
  languages: { nb: { routes: ["/", "/about"] } },
};

test("a listed build has nothing to refuse", () => {
  assert.deepEqual(buildProblems(options, ["/", "/about"]), []);
});

test("a missing build folder and an unlisted page are each refused", () => {
  assert.match(buildProblems(options, null)[0] ?? "", /dist does not exist/);
  assert.match(buildProblems(options, ["/", "/extra"])[0] ?? "", /\/extra is in dist/);
});

test("a page name with a line break cannot start a line in the refusal", () => {
  const problems = buildProblems({ ...options, build: "d\n::error::y" }, ["/a\n::error::x"]);
  assert.equal(problems.length, 1);
  assert.doesNotMatch(problems.join("\n"), /^\s*::/m);
  assert.doesNotMatch(
    buildProblems({ ...options, build: "d\n::error::y" }, null).join("\n"),
    /^\s*::/m,
  );
});
