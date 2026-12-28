import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { axeRulesFor, coverage, ownRulesFor, render } from "../scripts/docs.ts";
import { helpFor, RULES, RUN_ERRORS } from "../src/rules.ts";
import { packageRoot } from "./helpers.ts";

const read = (name: string): string =>
  readFileSync(join(packageRoot, name), "utf8").replaceAll("\r\n", "\n");

const label = (id: string): string => {
  const rule: { label: string; criterion?: string } | undefined = RULES[id as keyof typeof RULES];
  if (!rule) return "**Run error.**";
  if (rule.criterion) return `**WCAG ${rule.criterion}.**`;
  return rule.label === "warning" ? "**Warning.**" : "**House rule.**";
};

test("every rule and run error has one heading in docs/rules.md, with its label and a fix", () => {
  const sections = read("docs/rules.md").split(/^### /m).slice(1);
  const ids = sections.map((section) => section.slice(0, section.indexOf("\n")));
  assert.deepEqual([...ids].sort(), [...Object.keys(RULES), ...RUN_ERRORS].sort());
  sections.forEach((section, index) => {
    const id = ids[index] ?? "";
    assert.ok(section.startsWith(`${id}\n\n${label(id)} `), `${id}: the label is not ${label(id)}`);
    assert.match(section, /\n\*\*Fix:\*\* \S/, id);
  });
});

// GitHub lowercases a heading, drops what is not a letter, a digit, a space, a
// hyphen or an underscore, and turns spaces into hyphens.
test("the link in a finding is the anchor GitHub gives the heading", () => {
  for (const id of [...Object.keys(RULES), ...RUN_ERRORS]) {
    const anchor = id
      .toLowerCase()
      .replace(/[^\p{L}\p{N} _-]/gu, "")
      .replaceAll(" ", "-");
    assert.ok(helpFor(id).endsWith(`/docs/rules.md#${anchor}`), id);
  }
});

test("docs/coverage.md is what npm run docs writes", () => {
  assert.equal(read("docs/coverage.md"), render(), "run npm run docs");
});

test("the coverage table has each of the 55 criteria of WCAG 2.2 A and AA once", () => {
  const { criteria } = coverage;
  assert.equal(new Set(criteria.map(({ id }) => id)).size, 55);
  assert.equal(criteria.filter(({ level }) => level === "A").length, 31);
  assert.equal(criteria.filter(({ level }) => level === "AA").length, 24);
});

test("a criterion a rule checks is automated or partly so, and no other is", () => {
  for (const { id, status, note } of coverage.criteria) {
    const checked = ownRulesFor(id).length + axeRulesFor(id).length > 0;
    assert.equal(status === "automated" || status === "partly", checked, id);
    // A claim that something is checked says where it stops.
    if (checked) assert.notEqual(note, "", id);
  }
  const ids = coverage.criteria.map(({ id }) => id);
  for (const [rule, { criterion }] of Object.entries<{ label: string; criterion?: string }>(
    RULES,
  )) {
    if (criterion) assert.ok(ids.includes(criterion), `${rule}: ${criterion} has no row`);
  }
});

test("a note belongs to a rule, and every keyboard rule says how it reads a shadow root", () => {
  for (const id of Object.keys(coverage.ruleNotes)) assert.ok(Object.hasOwn(RULES, id), id);
  for (const id of Object.keys(RULES).filter((rule) => rule.startsWith("keyboard/"))) {
    assert.match(coverage.ruleNotes[id] ?? "", /shadow root is one stop on its host/, id);
  }
});

// What a run checks, it checks as the page loads, so those criteria are on the
// checklist too. Only the ones its introduction assumes away have no task.
test("every criterion is on the manual checklist, as a task or as one it assumes away", () => {
  const checklist = read("docs/manual-checklist.md");
  const intro = checklist.slice(0, checklist.indexOf("\n## "));
  for (const { id, status } of coverage.criteria) {
    const number = `\\b${id.replaceAll(".", "\\.")}\\b`;
    const task = new RegExp(`^- \\[ \\] .*${number}`, "m").test(checklist);
    assert.ok(task || (status !== "manual" && new RegExp(number).test(intro)), id);
  }
});

// npx fetches a command that is not installed, and in CI it does not ask. The
// name ward-a11y-merge is no package of mine, so anyone could take it.
test("the README runs the merge command installed and never fetched", () => {
  const readme = read("README.md");
  assert.ok(readme.includes("npm exec --no -- ward-a11y-merge"));
  assert.doesNotMatch(readme, /npx ward-a11y-merge/);
});

test("the README names every helper of the a11y fixture", () => {
  const source = read("src/scenario.ts");
  const fixture = source.slice(source.indexOf("export interface A11y {"));
  const helpers = [...fixture.slice(0, fixture.indexOf("\n}")).matchAll(/^ {2}(\w+)\(/gm)];
  assert.ok(helpers.length > 0);
  for (const [, name] of helpers) assert.ok(read("README.md").includes(`${name}(`), name);
});

test("the README's suite file is the one the consumer fixture runs", () => {
  assert.ok(read("README.md").includes(read("fixtures/consumer/e2e/a11y/suite.spec.ts")));
});

// npm shows the README without the repo around it, so a relative link breaks there.
test("the README links with full addresses, and no page links to a file that is not there", () => {
  const blob = "https://github.com/malinfossum/ward/blob/main/";
  const links = (name: string): string[] =>
    [...read(name).matchAll(/\]\(([^)#]+)/g)].map(([, target]) => target ?? "");
  for (const target of links("README.md")) {
    assert.match(target, /^https:\/\//);
    if (target.startsWith(blob)) {
      assert.ok(existsSync(join(packageRoot, "..", "..", target.slice(blob.length))), target);
    }
  }
  for (const page of ["coverage.md", "manual-checklist.md", "rules.md"]) {
    for (const target of links(`docs/${page}`)) {
      if (target.startsWith("https://")) continue;
      assert.ok(existsSync(join(packageRoot, "docs", target)), `${page}: ${target}`);
    }
  }
});
