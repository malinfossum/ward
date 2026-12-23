import assert from "node:assert/strict";
import { test } from "node:test";
import { entryKey } from "../src/baseline.ts";
import { isRouteTitle, routeTitle } from "../src/options.ts";
import { finding } from "../src/rules.ts";
import { mergeFindings } from "../src/scenario.ts";

test("one element that fails one rule twice is one finding with both messages", () => {
  const one = (message: string, target = "#status") =>
    finding("announce/assertive", "saves", target, message);
  const merged = mergeFindings([one("First."), one("Second."), one("First."), one("Other.", "#x")]);
  assert.deepEqual(
    merged.map((found) => [found.target, found.message]),
    [
      ["#status", "First. And later: Second."],
      ["#x", "Other."],
    ],
  );
  assert.equal(new Set(merged.map(entryKey)).size, merged.length);
});

test("a route test is told by its marker, and a scenario may talk about one", () => {
  assert.equal(isRouteTitle(routeTitle("nb", "/")), true);
  assert.equal(isRouteTitle("opens a11y:nb /about"), false);
  assert.equal(isRouteTitle("saving a filter announces the result"), false);
});
