import { dirname } from "node:path";
import type { Locator, Page, TestInfo } from "@playwright/test";
import { checkBaseline, matchFindings, utcDay } from "./baseline.ts";
import {
  type AnnouncementOptions,
  expectAnnouncement,
  expectNoAnnouncement,
} from "./checks/announce.ts";
import { audit } from "./checks/audit.ts";
import { auditDialog } from "./checks/dialog.ts";
import { expectFormErrors } from "./checks/formErrors.ts";
import { expectRouteChange, type WaitOptions } from "./checks/routeChange.ts";
import type { CheckContext } from "./checks/types.ts";
import type { RecordAt } from "./guard.ts";
import { type A11yOptions, isRouteTitle, type ProjectMeta, perLanguage } from "./options.ts";
import { readBaselineText, updateRecord, writeRecord } from "./records.ts";
import { ATTACHMENT, describeEntry, failureMessage, type RouteReport } from "./report.ts";
import { type Finding, oneLine } from "./rules.ts";

export type PerLanguage = string | Record<string, string>;
// What a helper runs and watches: a click, a key press, a fill and a submit.
export type Action = () => unknown;

export interface A11y {
  // The language and the theme of the project this test runs in.
  readonly lang: string;
  readonly theme: string;
  // Picks this language's route from one value per language.
  route(perLanguage: PerLanguage): string;
  // axe and the 44 px targets on the page as it is now, or on one element of it.
  audit(scope?: string | Locator): Promise<void>;
  // Opens a modal dialog and checks focus in, Tab, axe, Escape and focus back.
  auditDialog(open: Action, options?: WaitOptions): Promise<void>;
  // The action announces exactly this text, once.
  expectAnnouncement(
    text: PerLanguage,
    action: Action,
    options?: AnnouncementOptions,
  ): Promise<void>;
  // Nothing is announced until 500 ms after the action.
  expectNoAnnouncement(action: Action): Promise<void>;
  // The URL changes and focus lands on the new page's h1.
  expectRouteChange(action: Action, options?: WaitOptions): Promise<void>;
  // The submit is refused, and each field with an error says so.
  expectFormErrors(submit: Action, options?: WaitOptions): Promise<void>;
}

// One finding per element and rule, as in a route test: one baseline entry
// covers one element. A scenario may look at the same element in two states,
// and then the finding keeps both messages.
export function mergeFindings(findings: readonly Finding[]): Finding[] {
  const byKey = new Map<string, Finding>();
  for (const found of findings) {
    const key = `${found.rule}\n${found.target}`;
    const seen = byKey.get(key);
    if (seen === undefined) byKey.set(key, found);
    else if (!seen.message.includes(found.message)) {
      byKey.set(key, { ...seen, message: `${seen.message} And later: ${found.message}` });
    }
  }
  return [...byKey.values()];
}

// Holds what the helpers of one scenario find. A helper never throws on a
// finding: the scenario goes on, and it fails once at the end with the full
// list, held against the baseline as a route test's list is.
export class Scenario {
  readonly #findings: Finding[] = [];
  readonly #running: string[] = [];
  #threw: string | undefined;
  readonly #at: RecordAt;
  readonly #lang: string;
  // False for a route test, which has no scenario of its own.
  readonly #active: boolean;

  constructor(testInfo: TestInfo, lang: string) {
    this.#lang = lang;
    this.#active = !isRouteTitle(testInfo.title);
    this.#at = {
      configDir: dirname(testInfo.config.configFile ?? ""),
      project: testInfo.project.name,
      where: testInfo.title,
      repeat: testInfo.repeatEachIndex,
      // The file, the describe blocks and the title. testId will not do: each
      // --repeat-each run has its own.
      scenario: testInfo.titlePath.join("\n"),
    };
  }

  get active(): boolean {
    return this.#active;
  }

  // Leaves a record before the test's first line runs, so the teardown can
  // tell a scenario that failed from one that never ran.
  start(): void {
    // A baseline entry's where is a route when it starts with a slash.
    if (this.#at.where.startsWith("/")) {
      throw new Error(
        `ward-a11y: the scenario title ${oneLine(this.#at.where)} starts with /, which the baseline reads as a route. Start it with a word.`,
      );
    }
    this.#write(this.#report([]), [], false);
  }

  async run(name: string, helper: () => Promise<Finding[]>): Promise<void> {
    if (!this.#active) {
      throw new Error(
        `ward-a11y: a11y.${name}() ran in a route test. Write a scenario of its own: a test in another file under e2e/a11y/.`,
      );
    }
    this.#running.push(name);
    try {
      this.#findings.push(...(await helper()));
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error);
      this.#threw ??= `a11y.${name}() failed: ${oneLine(text).replace(/^ward-a11y: /, "")}`;
      throw error;
    } finally {
      // One that is still here when the test ends was not awaited.
      this.#running.splice(this.#running.indexOf(name), 1);
    }
  }

  // Compares, writes the record and hangs the report on the test. Returns
  // what the test must fail with, if anything.
  async finish(testInfo: TestInfo): Promise<string | undefined> {
    const passed = testInfo.status === "passed";
    const [name] = this.#running;
    // A test that passed with a helper that did not come to its end checked
    // less than it says.
    const problem = name
      ? `a11y.${name}() was still running when the scenario ended, so what it found is lost. Put await in front of it.`
      : this.#threw &&
        `${this.#threw} The scenario caught that error, so the step was not checked.`;
    const { entries } = checkBaseline(readBaselineText(this.#at.configDir), utcDay(new Date()));
    const mine = entries.filter((entry) => entry.where === this.#at.where);
    const findings = mergeFindings(this.#findings);
    const { unlisted, known, multi, matched } = matchFindings(findings, mine);
    const report: RouteReport = {
      ...this.#report(unlisted),
      known,
      warnings: findings.filter((found) => found.label === "warning"),
      doubled: multi.map(describeEntry),
    };
    // A step that was not checked matched nothing, which says nothing about its
    // baseline entries.
    this.#write(report, matched, passed && !problem);
    await testInfo.attach(ATTACHMENT, {
      body: JSON.stringify(report),
      contentType: "application/json",
    });
    const reasons = [
      ...(passed && problem ? [`ward-a11y: ${problem}`] : []),
      ...(unlisted.length > 0 ? [failureMessage(report, multi)] : []),
    ];
    this.#status(testInfo, reasons.length > 0 ? "failed" : testInfo.status);
    return reasons.length > 0 ? reasons.join("\n\n") : undefined;
  }

  #report(failing: Finding[]): RouteReport {
    const { project, where } = this.#at;
    return { project, where, failing, known: [], warnings: [], doubled: [] };
  }

  #write(report: RouteReport, matched: string[], finished: boolean): void {
    const { configDir, repeat, scenario } = this.#at;
    writeRecord(configDir, {
      ...report,
      lang: this.#lang,
      title: "",
      matched,
      ran: [],
      finished,
      guarded: true,
      threw: false,
      repeat,
      ...(scenario ? { scenario } : {}),
    });
  }

  #status(testInfo: TestInfo, status: string | undefined): void {
    updateRecord(this.#at, {
      ...(status ? { status } : {}),
      expectedStatus: testInfo.expectedStatus,
      retry: testInfo.retry,
    });
  }
}

export function scenarioHelpers(
  page: Page,
  scenario: Scenario,
  options: A11yOptions,
  meta: ProjectMeta,
  where: string,
): A11y {
  const { lang, theme } = meta;
  const ctx: CheckContext = { where, lang, theme, primary: true };
  const mine = (value: PerLanguage, what: string): string =>
    perLanguage(value, lang, Object.keys(options.languages), what);
  return {
    lang,
    theme,
    route: (value) => mine(value, "a11y.route()"),
    audit: (scope) => scenario.run("audit", () => audit(page, ctx, scope)),
    auditDialog: (open, wait) =>
      scenario.run("auditDialog", () => auditDialog(page, ctx, open, wait)),
    expectAnnouncement: (text, action, wait) =>
      scenario.run("expectAnnouncement", async () =>
        expectAnnouncement(page, ctx, mine(text, "a11y.expectAnnouncement()"), action, wait),
      ),
    expectNoAnnouncement: (action) =>
      scenario.run("expectNoAnnouncement", () => expectNoAnnouncement(page, ctx, action)),
    expectRouteChange: (action, wait) =>
      scenario.run("expectRouteChange", () => expectRouteChange(page, ctx, action, wait)),
    expectFormErrors: (submit, wait) =>
      scenario.run("expectFormErrors", () => expectFormErrors(page, ctx, submit, wait)),
  };
}
