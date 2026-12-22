import { test as base } from "@playwright/test";
import { enterGuard, guardError, leaveGuard } from "./guard.ts";
import { getRunOptions, metaOf, perLanguage, storageFor } from "./options.ts";
import { updateRecord } from "./records.ts";
import { addStorage } from "./route.ts";

export interface A11y {
  // The language and the theme of the project this test runs in.
  readonly lang: string;
  readonly theme: string;
  // Picks this language's route from one value per language.
  route(perLanguage: string | Record<string, string>): string;
}

// The guard runs for every test under defineA11yConfig(), whether the test
// asks for a11y or not. It writes the theme and the language before the first
// load, and when the test was a route test it writes the final status, the
// expected status and the retry into the route's run record, so the teardown
// can tell a route test whose failure the suite file hid. Both fixtures throw
// under a config defineA11yConfig() did not make: the repo's functional
// Playwright config must ignore e2e/a11y/.
// biome-ignore lint/suspicious/noConfusingVoidType: Playwright types a fixture with no value as void, so use() takes no argument
export const test = base.extend<{ a11y: A11y; wardA11yGuard: void }>({
  wardA11yGuard: [
    async ({ page }, use, testInfo) => {
      const options = getRunOptions();
      const meta = metaOf(testInfo.project);
      await addStorage(page, storageFor(options, meta.theme, meta.lang));
      enterGuard(testInfo.testId);
      await use();
      const misuse = guardError(testInfo.testId);
      const at = leaveGuard(testInfo.testId);
      if (at) {
        updateRecord(at.configDir, at.project, at.where, at.repeat, {
          status: testInfo.status,
          expectedStatus: testInfo.expectedStatus,
          retry: testInfo.retry,
        });
      }
      // A test that ran a second route fails, also when the suite file
      // caught the error.
      if (misuse) throw new Error(misuse);
    },
    { auto: true },
  ],
  // biome-ignore lint/correctness/noEmptyPattern: Playwright reads what a fixture needs from this pattern, and a11y needs no other fixture
  a11y: async ({}, use, testInfo) => {
    const options = getRunOptions();
    const meta = metaOf(testInfo.project);
    await use({
      lang: meta.lang,
      theme: meta.theme,
      route: (value) =>
        perLanguage(value, meta.lang, Object.keys(options.languages), "a11y.route()"),
    });
  },
});

export { expect } from "@playwright/test";
