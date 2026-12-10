import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { FullConfig } from "@playwright/test";
import globalSetup, { buildProblems } from "../src/globalSetup.ts";
import { type A11yOptions, setRunOptions } from "../src/options.ts";
import { wasRefused } from "../src/records.ts";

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

test("a setup that fails for an unplanned reason leaves the refusal marker", async () => {
  const dir = mkdtempSync(join(tmpdir(), "ward-a11y-setup-"));
  try {
    // The build names a file, so reading it as a folder throws and no planned refusal ran.
    writeFileSync(join(dir, "dist"), "");
    setRunOptions(options);
    await assert.rejects(
      globalSetup({ configFile: join(dir, "playwright.a11y.config.ts") } as FullConfig),
    );
    assert.equal(wasRefused(dir), true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
