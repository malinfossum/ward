import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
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
