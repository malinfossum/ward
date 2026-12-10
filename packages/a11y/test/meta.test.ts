import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { RULES } from "../src/rules.ts";
import { packageRoot } from "./helpers.ts";

const site = join(packageRoot, "fixtures", "site");

// A rule that cannot have a page of its own names the file that tests it and
// a text that file must hold.
const ELSEWHERE: Record<string, [file: string, text: string]> = {};

test("every rule has a page that fails and a page that passes, or a named test elsewhere", () => {
  for (const rule of Object.keys(RULES)) {
    const elsewhere = ELSEWHERE[rule];
    if (elsewhere) {
      const [file, text] = elsewhere;
      assert.ok(readFileSync(join(packageRoot, file), "utf8").includes(text), `${rule}: ${file}`);
      continue;
    }
    for (const page of ["fail.html", "pass.html"]) {
      assert.ok(existsSync(join(site, rule, page)), `${rule} has no ${page}`);
    }
    // Pages nobody opens prove nothing: a spec in e2e/ must name the rule.
    const specs = readdirSync(join(packageRoot, "e2e")).map((name) =>
      readFileSync(join(packageRoot, "e2e", name), "utf8"),
    );
    assert.ok(
      specs.some((text) => text.includes(`"${rule}"`)),
      `${rule} is in no e2e spec`,
    );
  }
});

test("no fixture folder is left behind for a rule that is gone", () => {
  for (const group of readdirSync(site, { withFileTypes: true })) {
    if (!group.isDirectory()) continue;
    for (const name of readdirSync(join(site, group.name))) {
      assert.ok(Object.hasOwn(RULES, `${group.name}/${name}`), `${group.name}/${name} is no rule`);
    }
  }
});

// Every guard outside the rule list has a case that must go red: the file
// that holds it and a text that file must contain.
const GUARDS: Record<string, [file: string, text: string]> = {
  "the theme not following": ["fixtures/variants.mjs", 'name: "theme-ignored"'],
  "suite/not-found": ["fixtures/variants.mjs", 'name: "not-found"'],
  "suite/not-ready": ["e2e/ready.spec.ts", "suite\\/not-ready"],
  "the fixture under a foreign config": ["fixtures/variants.mjs", 'name: "foreign-config"'],
  "the suite under a foreign config": ["fixtures/variants.mjs", 'name: "foreign-config-suite"'],
  "structure/main skipping the other checks": ["fixtures/variants.mjs", 'name: "main-missing"'],
};

test("every guard outside the rule list has its red case", () => {
  for (const [guard, [file, text]] of Object.entries(GUARDS)) {
    assert.ok(readFileSync(join(packageRoot, file), "utf8").includes(text), `${guard}: ${file}`);
  }
});
