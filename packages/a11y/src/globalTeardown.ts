import { dirname } from "node:path";
import type { FullConfig } from "@playwright/test";
import { filtersIn } from "./filter.ts";
import { finishRun } from "./finish.ts";
import { expectedRoutes, getRunOptions } from "./options.ts";
import { wasRefused, writePart } from "./records.ts";
import { shardFrom } from "./shards.ts";

// Runs once after the last test. An error thrown here fails a run whose
// tests all passed (test/mechanics.test.ts holds Playwright to that).
export default async function globalTeardown(config: FullConfig): Promise<void> {
  const configDir = dirname(config.configFile ?? "");
  // Playwright runs this after a refused setup too. The setup has said why,
  // and a part that was refused leaves no part file, so the merge names it.
  if (wasRefused(configDir)) return;
  const expected = expectedRoutes(getRunOptions());
  const filters = filtersIn(config.argv);
  const shard = shardFrom();
  if (shard) {
    writePart(configDir, { ...shard, expected, filters });
    console.log(
      `ward-a11y: part ${shard.current} of ${shard.total}. The whole-run checks wait for ward-a11y-merge, which reads every part.`,
    );
    return;
  }
  const failure = finishRun(configDir, expected, filters);
  if (failure !== null) throw new Error(failure);
}
