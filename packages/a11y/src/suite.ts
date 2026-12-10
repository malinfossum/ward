import type { Page, TestInfo } from "@playwright/test";
import { getRunOptions, routeTitle } from "./options.ts";
import { runRoute } from "./route.ts";

export type RouteBody = (fixtures: { page: Page }, testInfo: TestInfo) => Promise<void>;
export type Register = (title: string, body: RouteBody) => void;

// Registers one test per route. The repo passes its own call to test() in:
// a test registered from inside the package gets the package file as its
// location, so "playwright test e2e/a11y/suite.spec.ts" would find nothing
// and CI annotations would point into node_modules.
//
//   defineSuite((title, body) => test(title, body));
export function defineSuite(register: Register): void {
  const options = getRunOptions();
  for (const [lang, { routes }] of Object.entries(options.languages)) {
    for (const route of routes) {
      register(routeTitle(lang, route), async ({ page }, testInfo) => {
        await runRoute(page, testInfo, lang, route);
      });
    }
  }
}
