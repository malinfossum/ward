import assert from "node:assert/strict";
import { test } from "node:test";
import { escapeData, escapeProperty, oneLine } from "./log.mjs";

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
