import { dirname } from "node:path";
import { test as base } from "@playwright/test";
import { enterGuard, guardError, leaveGuard } from "./guard.ts";
import { getRunOptions, metaOf, storageFor } from "./options.ts";
import { installRecorder } from "./recorder.ts";
import { updateRecord } from "./records.ts";
import { addStorage } from "./route.ts";
import { type A11y, Scenario, scenarioHelpers } from "./scenario.ts";

// The guard runs for every test under defineA11yConfig(), whether the test
// asks for a11y or not. It writes the theme and the language before the first
// load, and when the test was a route test it writes the final status, the
// expected status and the retry into the route's run record, so the teardown
// can tell a route test whose failure the suite file hid. Every other test is
// a scenario: the recorder goes in before its first load, also when a
// beforeEach hook loads the page, and the guard fails it at the end with what
// its helpers found. A test cannot catch that. Both fixtures throw under a
// config defineA11yConfig() did not make: the repo's functional Playwright
// config must ignore e2e/a11y/.
export const test = base.extend<{ a11y: A11y; wardA11yGuard: Scenario }>({
  wardA11yGuard: [
    async ({ page }, use, testInfo) => {
      const options = getRunOptions();
      const meta = metaOf(testInfo.project);
      await addStorage(page, storageFor(options, meta.theme, meta.lang));
      const scenario = new Scenario(testInfo, meta.lang);
      if (scenario.active) {
        await installRecorder(page.context());
        scenario.start();
      }
      enterGuard(testInfo.testId);
      await use(scenario);
      const misuse = guardError(testInfo.testId);
      const at = leaveGuard(testInfo.testId);
      if (at) {
        updateRecord(at, {
          // The guard throws below, after this is written.
          status: misuse ? "failed" : testInfo.status,
          expectedStatus: testInfo.expectedStatus,
          retry: testInfo.retry,
        });
      }
      const failure = scenario.active ? await scenario.finish(testInfo) : undefined;
      // A test that ran a second route fails, also when the suite file
      // caught the error.
      if (misuse) throw new Error(misuse);
      if (failure) throw new Error(failure);
    },
    { auto: true },
  ],
  a11y: async ({ page, wardA11yGuard }, use, testInfo) => {
    const meta = metaOf(testInfo.project);
    const configDir = dirname(testInfo.config.configFile ?? "");
    await use(
      scenarioHelpers(page, wardA11yGuard, getRunOptions(), meta, testInfo.title, configDir),
    );
  },
});

export { expect } from "@playwright/test";
