import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { TestInfo } from "@playwright/test";
import { entryKey } from "../src/baseline.ts";
import { isRouteTitle, routeTitle } from "../src/options.ts";
import { readRecords } from "../src/records.ts";
import { finding } from "../src/rules.ts";
import { mergeFindings, Scenario } from "../src/scenario.ts";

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

test("a scenario that caught a helper's error is not finished, so its entries are not stale", async () => {
  const dir = mkdtempSync(join(tmpdir(), "ward-a11y-scenario-"));
  try {
    for (const caught of [false, true]) {
      // The parts of Playwright's TestInfo that the collector reads.
      const info = {
        title: "saves",
        titlePath: ["steps.spec.ts", "saves"],
        config: { configFile: join(dir, "playwright.config.ts") },
        project: { name: "dark-nb" },
        repeatEachIndex: 0,
        status: "passed",
        expectedStatus: "passed",
        retry: 0,
        attach: async () => {},
      } as unknown as TestInfo;
      const scenario = new Scenario(info, "nb");
      scenario.start();
      if (caught) {
        const helper = scenario.run("audit", () => Promise.reject(new Error("no page")));
        await helper.catch(() => {});
      }
      const failure = await scenario.finish(info);
      assert.equal(failure?.includes("a11y.audit() failed: no page") ?? false, caught);
      assert.deepEqual(
        readRecords(dir).map((record) => record.finished),
        [!caught],
      );
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
