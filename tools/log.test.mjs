import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { escapeData, escapeMarkdown, escapeProperty, oneLine } from "./log.mjs";

test("escapeData keeps a commit's text from starting a workflow command", () => {
  assert.equal(escapeData("Fix\r::warning::forged 100%\n"), "Fix%0D::warning::forged 100%25%0A");
});

test("escapeProperty also keeps text from ending a command's property", () => {
  assert.equal(escapeProperty("a,b::c%\n.json"), "a%2Cb%3A%3Ac%25%0A.json");
});

test("oneLine joins lines and drops control characters", () => {
  assert.equal(oneLine("  one\r\n\n two\x1b[31m\u2028three\t"), "one two [31m three");
});

test("oneLine breaks up both spellings of a workflow command", () => {
  assert.equal(oneLine("see ##[error]forged"), "see # #[error]forged");
  assert.equal(oneLine("\n ::error::forged"), ": :error::forged");
});

test("escapeMarkdown leaves no markup, link or table cell in a step summary", () => {
  assert.equal(
    escapeMarkdown("a | [b](https://c.test) <img> `d`"),
    "a \\| \\[b\\]\\(https\\:\\/\\/c\\.test\\) \\<img\\> \\`d\\`",
  );
});

// An expression printed as it is, in the properties or in the message.
const COMMAND = "`::(?:error|warning|notice|\\$\\{[^}]*\\})";
const PROPERTIES = " (?:(?!::)[^`])*";
const RAW = [
  new RegExp(`${COMMAND}${PROPERTIES}\\$\\{(?!escapeProperty\\()`),
  new RegExp(`${COMMAND}(?:${PROPERTIES})?::[^\`]*\\$\\{(?!escapeData\\()`),
];
const isRaw = (line) => RAW.some((pattern) => pattern.test(line));

test("every workflow command a tool prints escapes the text it is given", () => {
  /* biome-ignore-start lint/suspicious/noTemplateCurlyInString: lines of source code */
  assert.ok(isRaw("`::error file=${path}::${escapeData(text)}`"));
  assert.ok(isRaw('`::${soft ? "warning" : "error"}::${text}`'));
  assert.ok(!isRaw("`::error file=${escapeProperty(path)}::${escapeData(text)}`"));
  /* biome-ignore-end lint/suspicious/noTemplateCurlyInString: lines of source code */
  for (const file of readdirSync("tools").filter((name) => /(?<!\.test)\.mjs$/.test(name))) {
    const lines = readFileSync(`tools/${file}`, "utf8").split("\n");
    assert.deepEqual(lines.filter(isRaw), [], file);
  }
});
