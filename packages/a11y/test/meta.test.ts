import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { RULES } from "../src/rules.ts";
import { packageRoot } from "./helpers.ts";

const site = join(packageRoot, "fixtures", "site");

// A rule that cannot have a page of its own names the file that tests it and
// a text that file must hold.
const ELSEWHERE: Record<string, [file: string, text: string]> = {
  "structure/title-duplicate": ["test/whole-run.test.ts", "structure/title-duplicate"],
};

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

// axe's own rules cannot each have a page, so its folder holds wiring pages:
// three folders that each fail with one axe result and pass clean, and three
// single pages for a strict policy, changing class names and a shadow root.
const AXE_WIRING = ["best-practice", "incomplete", "wcag"];
const AXE_PAGES = [...AXE_WIRING, "classes.html", "csp.html", "shadow.html"];

test("no fixture folder is left behind for a rule that is gone", () => {
  for (const group of readdirSync(site, { withFileTypes: true })) {
    if (!group.isDirectory()) continue;
    for (const name of readdirSync(join(site, group.name))) {
      if (group.name === "axe") {
        assert.ok(AXE_PAGES.includes(name), `axe/${name} is no wiring page`);
        continue;
      }
      assert.ok(Object.hasOwn(RULES, `${group.name}/${name}`), `${group.name}/${name} is no rule`);
    }
  }
});

test("every axe wiring folder has a page that fails and a page that passes", () => {
  for (const folder of AXE_WIRING) {
    for (const page of ["fail.html", "pass.html"]) {
      assert.ok(existsSync(join(site, "axe", folder, page)), `axe/${folder} has no ${page}`);
    }
  }
});

// Every guard outside the rule list has a case that must go red: the file
// that holds it and a text that file must contain.
const GUARDS: Record<string, [file: string, text: string]> = {
  "a missing build folder, ahead of the web server": [
    "fixtures/variants.mjs",
    'name: "build-missing"',
  ],
  "the theme not following": ["fixtures/variants.mjs", 'name: "theme-ignored"'],
  "suite/not-found": ["fixtures/variants.mjs", 'name: "not-found"'],
  "suite/not-ready": ["e2e/ready.spec.ts", "suite\\/not-ready"],
  "suite/walk-limit": ["e2e/keyboard.spec.ts", "suite\\/walk-limit"],
  "a client redirect that lands during a check group": [
    "fixtures/variants.mjs",
    'name: "redirect-during-walk"',
  ],
  "the fixture under a foreign config": ["fixtures/variants.mjs", 'name: "foreign-config"'],
  "the suite under a foreign config": ["fixtures/variants.mjs", 'name: "foreign-config-suite"'],
  "axe: a tagged rule fails as WCAG with its criterion": [
    "e2e/axe.spec.ts",
    "axe wiring: a tagged rule fails as WCAG with its criterion",
  ],
  "axe: a best-practice rule warns": ["e2e/axe.spec.ts", "axe wiring: a best-practice rule warns"],
  "axe: an incomplete result is listed": [
    "e2e/axe.spec.ts",
    "axe wiring: an incomplete result is listed",
  ],
  "a second axe version": ["e2e/axe.spec.ts", "a second axe version stops the route test"],
  "an axe entry covers its finding in every theme": ["fixtures/variants.mjs", 'name: "axe-known"'],
  "a fixed axe defect leaves a stale entry": ["fixtures/variants.mjs", 'name: "axe-stale"'],
  "an axe bump that changes the rules that can fail": [
    "test/axe.test.ts",
    "the axe rules under the five tags are the snapshot",
  ],
  "structure/main skipping the other checks": ["fixtures/variants.mjs", 'name: "main-missing"'],
  "an unlisted .html page": ["fixtures/variants.mjs", 'name: "unlisted-page"'],
  "a finding with no entry": ["fixtures/variants.mjs", 'name: "seeded-defect"'],
  "an entry that matches no finding": ["fixtures/variants.mjs", 'name: "stale-entry"'],
  "an entry that matches more than one finding": [
    "test/baseline.test.ts",
    "an entry that matches two findings in one project",
  ],
  "an entry past its expires date": ["fixtures/variants.mjs", 'name: "expired-entry"'],
  "an empty reason or an issue that is no issue URL": [
    "test/baseline.test.ts",
    "an empty reason and an issue that is not an issue URL",
  ],
  "an expires more than 90 days ahead": [
    "test/baseline.test.ts",
    "more than 90 days ahead is refused",
  ],
  "a file that is not valid JSON": ["test/baseline.test.ts", "a file in the wrong shape"],
  "two entries with the same where, rule and target": ["test/baseline.test.ts", "are a duplicate"],
  "a missing route test": ["fixtures/variants.mjs", 'name: "suite-emptied"'],
  "a skipped route test": ["fixtures/variants.mjs", 'name: "suite-skipped"'],
  "a filtered run with CI set": ["fixtures/variants.mjs", 'name: "filtered-ci"'],
  "a test.only with CI set": ["fixtures/variants.mjs", 'name: "only-ci"'],
  "the layout checks leaving the page at another size": [
    "fixtures/variants.mjs",
    'name: "responsive-header"',
  ],
  "a page that re-renders after a debounced resize": [
    "fixtures/variants.mjs",
    'name: "responsive-debounced"',
  ],
  "a route test that catches its own error": ["fixtures/variants.mjs", 'name: "suite-swallows"'],
  "a route test outside the package's test": ["fixtures/variants.mjs", 'name: "suite-plain-test"'],
  "a route test marked to fail": ["fixtures/variants.mjs", 'name: "suite-test-fail"'],
  "a route test that turns its error into a skip": [
    "fixtures/variants.mjs",
    'name: "suite-skip-on-error"',
  ],
  "a route test the suite file does not await": ["fixtures/variants.mjs", 'name: "suite-no-await"'],
  "a route test that runs again after a failure": [
    "fixtures/variants.mjs",
    'name: "suite-retries"',
  ],
  "a repeat that writes over another repeat's record": [
    "fixtures/variants.mjs",
    'name: "repeat-swallowed"',
  ],
  "suite/walk-limit in a consumer run, with no entry to paste": [
    "fixtures/variants.mjs",
    'name: "walk-limit"',
  ],
  "a scenario finding the test itself swallows": [
    "fixtures/variants.mjs",
    'name: "scenario-finding"',
  ],
  "an entry for a scenario that is gone": ["fixtures/variants.mjs", 'name: "scenario-stale"'],
  "a CI filter that drops only scenarios": [
    "fixtures/variants.mjs",
    'name: "scenario-filtered-ci"',
  ],
  "a helper nobody awaits, a missing language, a title like a route, no page yet": [
    "fixtures/variants.mjs",
    'name: "scenario-errors"',
  ],
  "a scenario told to fail, and two with one title": [
    "fixtures/variants.mjs",
    'name: "scenario-test-fail"',
  ],
  "a page name or build folder with a line break": [
    "test/global-setup.test.ts",
    "a page name with a line break",
  ],
  "a part of a split run that left no records": ["fixtures/variants.mjs", 'name: "parts-lost"'],
  "a test that failed in one part of a split run": [
    "fixtures/variants.mjs",
    'name: "parts-failed"',
  ],
  "a test that ran two routes in a split run": [
    "fixtures/variants.mjs",
    'name: "parts-two-routes"',
  ],
  "a stale entry in a split run": ["fixtures/variants.mjs", 'name: "parts-stale-entry"'],
};

test("every guard outside the rule list has its red case", () => {
  for (const [guard, [file, text]] of Object.entries(GUARDS)) {
    assert.ok(readFileSync(join(packageRoot, file), "utf8").includes(text), `${guard}: ${file}`);
  }
});
