import { dirname } from "node:path";
import { errors, type Page, type TestInfo } from "@playwright/test";
import { AXE_RULES } from "./axeRules.ts";
import { checkBaseline, matchFindings, utcDay } from "./baseline.ts";
import { checkAxe } from "./checks/axe.ts";
import { checkForms } from "./checks/forms.ts";
import { checkKeyboard, keyboardRules } from "./checks/keyboard.ts";
import { checkLayout, NARROW, ZOOM } from "./checks/layout.ts";
import { checkMotion, recordAnimations } from "./checks/motion.ts";
import { checkMain, checkStructure } from "./checks/structure.ts";
import type { CheckContext } from "./checks/types.ts";
import { isGuarded, type RecordAt, registerRecord } from "./guard.ts";
import { contextDestroyed, installPageHelpers, pageState, readPage, stopsNow } from "./inpage.ts";
import { getRunOptions, metaOf, readyAdvice, readyFor, storageFor } from "./options.ts";
import { isNotFoundPage, normalizeRoute, routeOfUrl, sameWhere } from "./paths.ts";
import { readBaselineText, updateRecord, writeRecord } from "./records.ts";
import { ATTACHMENT, describeEntry, failureMessage, type RouteReport } from "./report.ts";
import {
  type Finding,
  oneLine,
  RULES,
  RunError,
  SCENARIO_RULES,
  WHOLE_RUN_RULES,
} from "./rules.ts";

export interface Check {
  name: string;
  // False for a group that runs in the primary theme only.
  everyTheme: boolean;
  // The rule ids the group covers when they are not its entries in RULES:
  // axe's ids come from axe. A baseline entry for a rule that never ran on its
  // route is skipped, not stale, so a group must name every rule it covers.
  // A function gives the ids for the theme: the keyboard group's skip-link
  // probe runs in the primary theme only.
  rules?: readonly string[] | ((ctx: CheckContext) => readonly string[]);
  // True for a group that may leave the page changed on purpose: forms
  // pastes into fields, and a handler may add a toast. The route test counts
  // its tab stops for the last time before the first such group, so a defect
  // the group reports never turns into a run error that cannot be listed.
  changesPage?: boolean;
  // The widths a group resizes the page to and puts the size back from, in
  // the primary theme (the only theme where either group resizes). The route
  // test counts its tab stops right before and after it, so a page that does
  // not come back from a resize is told apart from a page that was still
  // loading.
  resizes?: readonly number[];
  run(page: Page, ctx: CheckContext): Promise<Finding[]>;
}

// The error a check threw, as the cause of the error that names the group.
// Playwright prints a cause as its name and message, then the lines of its
// stack that are frames. The message may hold the page's text, so the copy
// has it on one line, and its stack is that line and the original frames.
// Playwright does not print a cause that is not an Error, so that stays.
function oneLineCause(error: unknown): unknown {
  if (!(error instanceof Error)) return error;
  const copy = new Error(oneLine(error.message));
  copy.name = error.name;
  const header = `${error.name}: ${error.message}`;
  const stack = error.stack ?? "";
  const rest = stack.startsWith(header) ? stack.slice(header.length) : stack;
  const frames = rest.split("\n").filter((line) => /^\s+at /.test(line));
  copy.stack = [`${copy.name}: ${copy.message}`, ...frames].join("\n");
  if (error.cause !== undefined) copy.cause = oneLineCause(error.cause);
  return copy;
}

// Runs one check group. An error from inside it (Playwright's, the page's, or
// my own) names the group and the route, on one line, with the original
// error kept as its cause, on one line too. A run error (suite/walk-limit)
// passes through as it is, so it keeps its rule and stays a run error.
// `shown` is the route already through oneLine.
export async function runCheck(
  check: Check,
  page: Page,
  ctx: CheckContext,
  shown: string,
): Promise<Finding[]> {
  try {
    return await check.run(page, ctx);
  } catch (error) {
    if (error instanceof RunError) throw error;
    const text = error instanceof Error ? error.message : String(error);
    // My own errors start with the package name already.
    const reason = text.replace(/^ward-a11y: /, "");
    throw new Error(oneLine(`ward-a11y: the ${check.name} check failed on ${shown}: ${reason}`), {
      cause: oneLineCause(error),
    });
  }
}

// After a check group: a client redirect that landed while the group ran
// fails the route in my own words, naming the group. When the group threw
// because its page went away, the new page's URL may not be in yet, so the
// check waits up to 2 s for the URL to change. A route that left its URL
// fails with no cause: Playwright would print the group's error (a destroyed
// context, a TypeError from a page without the helpers) under my words, and
// the URL already says what happened.
export async function assertOnRoute(
  page: Page,
  where: string,
  group: string,
  error?: unknown,
): Promise<void> {
  if (error !== undefined && contextDestroyed(error)) {
    await page
      .waitForURL((url) => routeOfUrl(url.href) !== where, { timeout: 2000 })
      .catch(() => undefined);
  }
  const landed = routeOfUrl(page.url());
  if (landed === where) return;
  throw new Error(
    oneLine(
      `ward-a11y: ${where} ended on ${landed} while the ${group} check ran. A listed route must stay on its own URL.`,
    ),
  );
}

// The order is fixed: motion, structure, axe, keyboard, layout, forms. Motion
// goes first, because a screenshot with animations disabled changes what
// getAnimations() returns. The keyboard walk runs in every theme. Layout
// resizes the page and puts back the size it found before the route test
// counts its tab stops for the last time, right before forms.
const CHECKS: Check[] = [
  { name: "motion", everyTheme: false, run: checkMotion },
  { name: "structure", everyTheme: false, run: checkStructure },
  {
    name: "axe",
    everyTheme: true,
    rules: AXE_RULES.map((id) => `axe/${id}`),
    run: (page, ctx) => checkAxe(page, ctx),
  },
  {
    name: "keyboard",
    everyTheme: true,
    resizes: [NARROW.width],
    rules: keyboardRules,
    run: checkKeyboard,
  },
  {
    name: "layout",
    everyTheme: false,
    resizes: [NARROW.width, ZOOM.width],
    run: checkLayout,
  },
  { name: "forms", everyTheme: false, changesPage: true, run: checkForms },
];

const READY_TIMEOUT = 15_000;
const READY_GAP = 500;
// How old the last load is, in ms, when its tab stops are counted for the
// last time. Content that lands later than this passes unseen.
const LAST_COUNT_AGE = 5000;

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

// The rule ids a check group owns, by the group's name.
const rulesOf = (group: string): string[] =>
  Object.keys(RULES).filter(
    (rule) =>
      rule.startsWith(`${group}/`) &&
      !WHOLE_RUN_RULES.includes(rule) &&
      !SCENARIO_RULES.includes(rule),
  );

// The rule ids a group ran in this theme.
const rulesFor = (check: Check, ctx: CheckContext): readonly string[] =>
  typeof check.rules === "function" ? check.rules(ctx) : (check.rules ?? rulesOf(check.name));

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
    return await stopsNow(page);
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
  return await stopsNow(page);
}

// The tab stops right before and right after a group that resized the page
// and put the size back, with the widths it resized to.
export interface Resize {
  group: string;
  widths: readonly number[];
  before: number;
  after: number;
}

// One Varde route showed 23 tab stops when it hydrated and 118 once its data
// arrived, and two reads during that fetch both said 23. So the stops are
// counted once more when the checks are done. resizes holds the counts
// around each group that resized the page, in the order they ran. The first
// one whose count moved across it is named when the count still held at its
// start: the change came with that resize, or with content that was still
// loading and landed while it ran, and the message names both. A change that
// first shows outside every resize keeps the ready advice alone.
export async function assertStillReady(
  page: Page,
  stops: number,
  route: string,
  hasReady = false,
  resizes: readonly Resize[] = [],
): Promise<void> {
  const now = await stopsNow(page);
  if (now === stops) return;
  const advice = readyAdvice(hasReady);
  const moved = resizes.find((one) => one.after !== one.before);
  if (moved !== undefined && moved.before === stops) {
    throw new RunError(
      "suite/not-ready",
      `${oneLine(route)} had ${stops} tab stops before the ${moved.group} check resized it to ${moved.widths.join(" and ")} px and ${moved.after} after it put the size back, so the page did not return to its tab stops. Check what the page changes on a resize and does not change back, such as a menu that stays in its narrow form. If content that was still loading landed meanwhile instead: ${advice}`,
    );
  }
  throw new RunError(
    "suite/not-ready",
    `${oneLine(route)} had ${stops} tab stops when its checks started and ${now} when they ended, so they ran on a page that was still loading. ${advice}`,
  );
}

// A path of the page's origin that the route test answers itself.
const EMPTY_PATH = "/__ward-a11y-empty";

// Opens an empty document of the origin the routes are on, where storage can be
// read and written with no script of the page's running.
async function openEmpty(page: Page): Promise<void> {
  const mine = (url: URL): boolean => url.pathname === EMPTY_PATH;
  await page.route(mine, (request) =>
    request.fulfill({ contentType: "text/html", body: "<!doctype html>" }),
  );
  try {
    await page.goto(EMPTY_PATH);
  } finally {
    await page.unroute(mine);
  }
}

export async function runRoute(
  page: Page,
  testInfo: TestInfo,
  lang: string,
  route: string,
): Promise<void> {
  const at: RecordAt = {
    configDir: dirname(testInfo.config.configFile ?? ""),
    project: testInfo.project.name,
    where: normalizeRoute(route),
    repeat: testInfo.repeatEachIndex,
  };
  // The guard in the package's test writes the final status into this record.
  registerRecord(testInfo.testId, at);
  try {
    await checkRoute(page, testInfo, at, lang, route, isGuarded(testInfo.testId));
  } catch (error) {
    // The teardown holds this against the final status: a route test that
    // threw and still passed had its error caught on the way.
    updateRecord(at, { threw: true });
    throw error;
  }
}

async function checkRoute(
  page: Page,
  testInfo: TestInfo,
  at: RecordAt,
  lang: string,
  route: string,
  guarded: boolean,
): Promise<void> {
  const options = getRunOptions();
  // When the route test started, for the keyboard group's time budget.
  const started = Date.now();
  const shown = oneLine(route);
  const meta = metaOf(testInfo.project);
  const { configDir, project, where, repeat } = at;
  const blank: RouteReport = {
    project,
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
    repeat,
  });

  await addStorage(page, storageFor(options, meta.theme, lang));
  // Before the first load too: motion/reduced counts what started while the
  // page loaded, not only what still runs when the checks read it.
  await recordAnimations(page);
  // The not-found page is a page of the build, listed like any other. It
  // renders the not-found view by design, and some preview servers answer 404
  // for it, so it alone may do both.
  const notFoundPage = isNotFoundPage(route);
  // Loads the route, waits until it is ready, checks that it stayed on its
  // URL in its theme, installs the page helpers and returns its tab stops.
  // The storage and the animation recorder above are init scripts, so they
  // run again on every load. The route test loads the route here, and again
  // before every keyboard walk and after a group that changed the page.
  const load = async (): Promise<number> => {
    const response = await page.goto(route);
    const status = response?.status();
    if (status !== 200 && !(notFoundPage && status === 404)) {
      throw new Error(
        `ward-a11y: ${shown} answered ${status ?? "nothing"}. A listed route must answer 200.`,
      );
    }
    // A client router redirects or renders its not-found view after the load
    // event, so the page settles before anything is read off it.
    const count = await waitUntilReady(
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
    const theme = await readPage(page, () => document.documentElement.dataset.theme ?? null);
    if (theme !== meta.theme) {
      throw new Error(
        `ward-a11y: <html data-theme> is ${JSON.stringify(theme)} on ${shown}, after localStorage "theme" was set to "${meta.theme}" before load. The package only knows that way of choosing a theme.`,
      );
    }
    if (!notFoundPage && options.notFound && (await showsNotFound(page, options.notFound))) {
      throw notFoundError(route, options.notFound);
    }
    await installPageHelpers(page);
    return count;
  };
  // The storage as the route test starts, before the first load: the
  // project's own storageState (a signed-in session, say) and nothing the
  // page wrote. Read before any page of the origin is open, it costs nothing
  // unless the project seeds storage. sessionStorage belongs to the tab and
  // the origin and is not in it, so an empty document reads that: what the
  // project's init scripts and a page the test had open before put there.
  const stored = await page.context().storageState({ indexedDB: true });
  await openEmpty(page);
  const session = await page.evaluate(() => Object.entries(sessionStorage));
  let stops = await load();
  const hasReady = readyFor(options, route) !== undefined;
  const resized: Resize[] = [];
  // The name of the group that runs now.
  let running = "";
  // Loads the route again. The keyboard group does so before every walk, and
  // the route test after a group that changed the page (the walk closed a
  // cookie dialog with Escape, or its Tab made a list load more links), so
  // walks and groups see the page as it loads: layout measures the dialog's
  // buttons, and the last count compares with this load, not with the page
  // the walk left. A page that left its URL, or whose tab stops changed with
  // no group having changed it, fails the route here, since the new load
  // would hide it. The storage goes back before the load, since many dialogs
  // save "closed" and would stay closed. The blank page comes first: a page
  // may save its state as it goes away, and going to the URL the page is on,
  // hash included, loads nothing and answers nothing. setStorageState puts
  // back cookies, localStorage and IndexedDB, and takes out service workers,
  // so the empty document that puts sessionStorage back comes after it. No
  // script does that on the route itself: it would run again when the page
  // sends itself on, and wipe what the first document saved.
  const reload = async (): Promise<void> => {
    if (!ctx.changedPage) {
      await assertOnRoute(page, where, running);
      await assertStillReady(page, stops, route, hasReady, resized);
    }
    await page.goto("about:blank");
    await page.context().setStorageState(stored);
    await openEmpty(page);
    await page.evaluate((entries) => {
      sessionStorage.clear();
      for (const [key, value] of entries) sessionStorage.setItem(key, value);
    }, session);
    stops = await load();
    ctx.changedPage = false;
  };
  const ctx: CheckContext = {
    where,
    lang,
    theme: meta.theme,
    primary: meta.primary,
    hasReady,
    reload,
    // The test's timeout less what the fixtures took before this line is
    // what the checks have; TIME_MARGIN covers both that and the groups
    // after the keyboard group.
    ...(testInfo.timeout > 0 ? { budget: { started, timeout: testInfo.timeout } } : {}),
  };
  const findings = await checkMain(page, ctx);
  const ran = ["structure/main"];
  // The last count of tab stops comes before the first group that may leave
  // the page changed, or after every check when no such group runs here (it
  // runs in the primary theme only). Every group before it puts the page back.
  // Each load lives for one walk or a few groups, too short to show content
  // that lands late, so in the primary theme the last one is left open until
  // it is LAST_COUNT_AGE old. The other themes show the same content.
  const lastCount = async (): Promise<void> => {
    const age = await readPage(page, () => performance.now());
    if (meta.primary && age < LAST_COUNT_AGE) await page.waitForTimeout(LAST_COUNT_AGE - age);
    await assertStillReady(page, stops, route, hasReady, resized);
  };
  let counted = false;
  if (findings.length === 0) {
    for (const check of CHECKS) {
      if (!meta.primary && !check.everyTheme) continue;
      if (check.changesPage && !counted) {
        await lastCount();
        counted = true;
      }
      const widths = meta.primary ? (check.resizes ?? []) : [];
      const before = widths.length > 0 ? await stopsNow(page) : undefined;
      ctx.resized = undefined;
      running = check.name;
      // A client redirect that lands while a group reads the page breaks the
      // read. The route then fails on its URL, in my words, naming the group.
      const found = await runCheck(check, page, ctx, shown).catch(async (error: unknown) => {
        await assertOnRoute(page, where, check.name, error);
        throw error;
      });
      await assertOnRoute(page, where, check.name);
      findings.push(...found);
      // The tab stops around a group that resized the page. The keyboard
      // group counts around its own resize and hands the pair over, since
      // its walks may change the page (stress test B7); for
      // layout the counts around the whole group are the pair. The pair is
      // kept also when the group changed the page and the route is loaded
      // again below: a page that does not come back from the resize must
      // still be named.
      if (before !== undefined) {
        const pair = ctx.resized ?? { before, after: await stopsNow(page) };
        resized.push({ group: check.name, widths, ...pair });
      }
      if (ctx.changedPage) await reload();
      ran.push(...rulesFor(check, ctx));
    }
  }
  const title = await readPage(page, () => document.title);
  if (!counted) await lastCount();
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
    repeat,
  });
  await testInfo.attach(ATTACHMENT, {
    body: JSON.stringify(report),
    contentType: "application/json",
  });
  if (unlisted.length > 0 || multi.length > 0) throw new Error(failureMessage(report, multi));
}
