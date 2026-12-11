import { dirname } from "node:path";
import { errors, type Page, type TestInfo } from "@playwright/test";
import { AXE_RULES } from "./axeRules.ts";
import { checkBaseline, matchFindings, utcDay } from "./baseline.ts";
import { checkAxe } from "./checks/axe.ts";
import { checkForms } from "./checks/forms.ts";
import { checkLayout } from "./checks/layout.ts";
import { checkMotion, recordAnimations } from "./checks/motion.ts";
import { checkMain, checkStructure } from "./checks/structure.ts";
import type { CheckContext } from "./checks/types.ts";
import { isGuarded, registerRecord } from "./guard.ts";
import { installPageHelpers, pageState } from "./inpage.ts";
import { getRunOptions, metaOf, readyFor, storageFor } from "./options.ts";
import { isNotFoundPage, normalizeRoute, routeOfUrl, sameWhere } from "./paths.ts";
import { readBaselineText, updateRecord, writeRecord } from "./records.ts";
import { ATTACHMENT, describeEntry, failureMessage, type RouteReport } from "./report.ts";
import { type Finding, oneLine, RULES, RunError, WHOLE_RUN_RULES } from "./rules.ts";

export interface Check {
  name: string;
  // False for a group that runs in the primary theme only.
  everyTheme: boolean;
  // The rule ids the group covers when they are not its entries in RULES:
  // axe's ids come from axe. A baseline entry for a rule that never ran on its
  // route is skipped, not stale, so a group must name every rule it covers.
  rules?: () => readonly string[];
  // True for a group that may leave the page changed on purpose: forms
  // pastes into fields, and a handler may add a toast. The route test counts
  // its tab stops for the last time before the first such group, so a defect
  // the group reports never turns into a run error that cannot be listed.
  changesPage?: boolean;
  // True for a group that resizes the page and puts the size back. The route
  // test counts its tab stops right before it, so a page that does not come
  // back from the resize is told apart from a page that was still loading.
  resizes?: boolean;
  run(page: Page, ctx: CheckContext): Promise<Finding[]>;
}

// Runs one check group. An error from inside it (Playwright's, the page's, or
// my own) names the group and the route, on one line, with the original
// error kept as its cause. `shown` is the route already through oneLine.
export async function runCheck(
  check: Check,
  page: Page,
  ctx: CheckContext,
  shown: string,
): Promise<Finding[]> {
  try {
    return await check.run(page, ctx);
  } catch (error) {
    const text = error instanceof Error ? error.message : String(error);
    // My own errors start with the package name already.
    const reason = text.replace(/^ward-a11y: /, "");
    throw new Error(oneLine(`ward-a11y: the ${check.name} check failed on ${shown}: ${reason}`), {
      cause: error,
    });
  }
}

// The order is fixed: motion, structure, axe, keyboard, layout, forms. Motion
// goes first, because a screenshot with animations disabled changes what
// getAnimations() returns. Plan 3 puts the keyboard walk between axe and
// layout. Layout resizes the page and puts back the size it found before the
// route test counts its tab stops for the last time, right before forms.
const CHECKS: Check[] = [
  { name: "motion", everyTheme: false, run: checkMotion },
  { name: "structure", everyTheme: false, run: checkStructure },
  {
    name: "axe",
    everyTheme: true,
    rules: () => AXE_RULES.map((id) => `axe/${id}`),
    run: (page, ctx) => checkAxe(page, ctx),
  },
  { name: "layout", everyTheme: false, resizes: true, run: checkLayout },
  { name: "forms", everyTheme: false, changesPage: true, run: checkForms },
];

const READY_TIMEOUT = 15_000;
const READY_GAP = 500;

function notFoundError(route: string, selector: string): RunError {
  return new RunError(
    "suite/not-found",
    `${oneLine(route)} rendered the not-found view (${selector}). The server answered 200, so the route is listed and does not exist.`,
  );
}

// The not-found view counts only when it shows: an app may keep it in the
// DOM, hidden, on every route.
export async function showsNotFound(page: Page, selector: string): Promise<boolean> {
  return (await page.locator(selector).filter({ visible: true }).count()) > 0;
}

const contextDestroyed = (error: unknown): boolean =>
  error instanceof Error && error.message.includes("Execution context was destroyed");

// Runs fn in the page. A client redirect that lands while fn runs destroys
// the page's context mid-call; then the read waits for the new page and runs
// again there, so the route fails on the URL check with the package's own
// words and never with Playwright's context error.
export async function readPage<T>(page: Page, fn: () => T | Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await page.evaluate(fn);
    } catch (error) {
      if (!contextDestroyed(error) || attempt >= 3) throw error;
      await page.waitForLoadState("load");
    }
  }
}

// The rule ids a check group owns, by the group's name.
const rulesOf = (group: string): string[] =>
  Object.keys(RULES).filter(
    (rule) => rule.startsWith(`${group}/`) && !WHOLE_RUN_RULES.includes(rule),
  );

// Written before the first load, so the page starts in the theme and the
// language the project is for.
export async function addStorage(page: Page, entries: [string, string][]): Promise<void> {
  await page.addInitScript((pairs) => {
    try {
      for (const [key, value] of pairs) localStorage.setItem(key, value);
    } catch {
      // about:blank has no storage; the real page comes next.
    }
  }, entries);
}

// Waits until the page has stopped changing, and returns how many tab stops
// it has then. With a selector, that is when the selector is on the page.
// Without one, main has content and two reads 500 ms apart count the same.
// A ready selector that never appears is one of two things: the route's
// not-found view took the page, or the route is not ready. Both are run
// errors, never Playwright's raw timeout.
export async function waitUntilReady(
  page: Page,
  selector?: string,
  route = "The route",
  notFound?: string,
  timeout = READY_TIMEOUT,
): Promise<number> {
  if (selector) {
    try {
      await page.locator(selector).first().waitFor({ state: "attached", timeout });
    } catch (error) {
      if (!(error instanceof errors.TimeoutError)) throw error;
      if (notFound && (await showsNotFound(page, notFound))) {
        throw notFoundError(route, notFound);
      }
      throw new RunError(
        "suite/not-ready",
        `${oneLine(route)} never showed its ready selector (${selector}) within ${timeout / 1000} s. Check the selector in playwright.a11y.config.ts, or the route itself.`,
      );
    }
    return (await readPage(page, pageState)).stops;
  }
  const deadline = Date.now() + timeout;
  let previous = -1;
  while (Date.now() < deadline) {
    const { hasMain, stops } = await readPage(page, pageState);
    if (hasMain && stops === previous) return stops;
    previous = hasMain ? stops : -1;
    await page.waitForTimeout(READY_GAP);
  }
  // A page that never renders a main falls through to structure/main.
  return (await readPage(page, pageState)).stops;
}

// One Varde route showed 23 tab stops when it hydrated and 118 once its data
// arrived, and two reads during that fetch both said 23. So the stops are
// counted once more when the checks are done. beforeResize is the count right
// before the layout checks resized the page: when it still matched the start,
// the change came with the resize, and a ready selector would not help.
export async function assertStillReady(
  page: Page,
  stops: number,
  route: string,
  hasReady = false,
  beforeResize?: number,
): Promise<void> {
  const now = (await readPage(page, pageState)).stops;
  if (now === stops) return;
  if (beforeResize === stops) {
    throw new RunError(
      "suite/not-ready",
      `${oneLine(route)} had ${stops} tab stops before the package resized it to 320 and 640 px and ${now} after it put the size back, so the page did not return to its tab stops. Check what the page changes on a resize and does not change back, such as a menu that stays in its narrow form.`,
    );
  }
  const advice = hasReady
    ? "The ready selector for this route appeared before the page finished changing, so it needs a selector that appears later."
    : "Add a ready selector for this route in playwright.a11y.config.ts.";
  throw new RunError(
    "suite/not-ready",
    `${oneLine(route)} had ${stops} tab stops when its checks started and ${now} when they ended, so they ran on a page that was still loading. ${advice}`,
  );
}

export async function runRoute(
  page: Page,
  testInfo: TestInfo,
  lang: string,
  route: string,
): Promise<void> {
  const at = {
    configDir: dirname(testInfo.config.configFile ?? ""),
    project: testInfo.project.name,
    where: normalizeRoute(route),
  };
  // The guard in the package's test writes the final status into this record.
  registerRecord(testInfo.testId, at);
  try {
    await checkRoute(page, testInfo, lang, route, isGuarded(testInfo.testId));
  } catch (error) {
    // The teardown holds this against the final status: a route test that
    // threw and still passed had its error caught on the way.
    updateRecord(at.configDir, at.project, at.where, { threw: true });
    throw error;
  }
}

async function checkRoute(
  page: Page,
  testInfo: TestInfo,
  lang: string,
  route: string,
  guarded: boolean,
): Promise<void> {
  const options = getRunOptions();
  const shown = oneLine(route);
  const meta = metaOf(testInfo.project);
  const where = normalizeRoute(route);
  const configDir = dirname(testInfo.config.configFile ?? "");
  const blank: RouteReport = {
    project: testInfo.project.name,
    where,
    failing: [],
    known: [],
    warnings: [],
    doubled: [],
  };
  // Left behind if anything below throws, so the teardown can tell a route
  // that failed from a route that never ran. Written before the first await,
  // as registerRecord() in runRoute is: a body the suite file calls without
  // await returns at that await, and the guard must find this record to
  // write the test's status into. Nothing awaited may move above it.
  writeRecord(configDir, {
    ...blank,
    lang,
    title: "",
    matched: [],
    ran: [],
    finished: false,
    guarded,
    threw: false,
  });

  await addStorage(page, storageFor(options, meta.theme, lang));
  // Before the first load too: motion/reduced counts what started while the
  // page loaded, not only what still runs when the checks read it.
  await recordAnimations(page);
  const response = await page.goto(route);
  // The not-found page is a page of the build, listed like any other. It
  // renders the not-found view by design, and some preview servers answer 404
  // for it, so it alone may do both.
  const notFoundPage = isNotFoundPage(route);
  const status = response?.status();
  if (status !== 200 && !(notFoundPage && status === 404)) {
    throw new Error(
      `ward-a11y: ${shown} answered ${status ?? "nothing"}. A listed route must answer 200.`,
    );
  }
  // A client router redirects or renders its not-found view after the load
  // event, so the page settles before anything is read off it.
  const stops = await waitUntilReady(
    page,
    readyFor(options, route),
    route,
    notFoundPage ? undefined : options.notFound,
  );
  const landed = routeOfUrl(page.url());
  if (landed !== where) {
    throw new Error(
      `ward-a11y: ${shown} ended on ${oneLine(landed)}. A listed route must stay on its own URL.`,
    );
  }
  const theme = await page.evaluate(() => document.documentElement.dataset.theme ?? null);
  if (theme !== meta.theme) {
    throw new Error(
      `ward-a11y: <html data-theme> is ${JSON.stringify(theme)} on ${shown}, after localStorage "theme" was set to "${meta.theme}" before load. The package only knows that way of choosing a theme.`,
    );
  }
  if (!notFoundPage && options.notFound && (await showsNotFound(page, options.notFound))) {
    throw notFoundError(route, options.notFound);
  }

  await installPageHelpers(page);
  const ctx: CheckContext = { where, lang, theme: meta.theme, primary: meta.primary };
  const findings = await checkMain(page, ctx);
  const ran = ["structure/main"];
  const hasReady = readyFor(options, route) !== undefined;
  // The last count of tab stops comes before the first group that may leave
  // the page changed, or after every check when no such group runs here (it
  // runs in the primary theme only). Every group before it puts the page back.
  let counted = false;
  let beforeResize: number | undefined;
  if (findings.length === 0) {
    for (const check of CHECKS) {
      if (!meta.primary && !check.everyTheme) continue;
      if (check.changesPage && !counted) {
        await assertStillReady(page, stops, route, hasReady, beforeResize);
        counted = true;
      }
      if (check.resizes) beforeResize = (await readPage(page, pageState)).stops;
      findings.push(...(await runCheck(check, page, ctx, shown)));
      ran.push(...(check.rules?.() ?? rulesOf(check.name)));
    }
  }
  const title = await page.title();
  if (!counted) await assertStillReady(page, stops, route, hasReady, beforeResize);
  if (routeOfUrl(page.url()) !== where) {
    throw new Error(`ward-a11y: ${shown} left its own URL while its checks ran.`);
  }

  // The setup has already refused a baseline file with errors; here it is only read.
  const { entries } = checkBaseline(readBaselineText(configDir), utcDay(new Date()));
  const mine = entries.filter((entry) => sameWhere(entry.where, where));
  // matchFindings counts every finding it gets toward a double match, so it
  // only ever sees the findings of this one project and route.
  const { unlisted, known, multi, matched } = matchFindings(findings, mine);
  const report: RouteReport = {
    ...blank,
    failing: unlisted,
    known,
    warnings: findings.filter((found) => found.label === "warning"),
    doubled: multi.map(describeEntry),
  };
  writeRecord(configDir, {
    ...report,
    lang,
    title,
    matched,
    ran,
    finished: true,
    guarded,
    threw: false,
  });
  await testInfo.attach(ATTACHMENT, {
    body: JSON.stringify(report),
    contentType: "application/json",
  });
  if (unlisted.length > 0 || multi.length > 0) throw new Error(failureMessage(report, multi));
}
