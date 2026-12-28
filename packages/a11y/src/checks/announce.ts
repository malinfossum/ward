import type { Page } from "@playwright/test";
import {
  type FocusSays,
  focusNow,
  type Heard,
  PATIENCE_MS,
  QUIET_MS,
  says,
  type Watched,
  watch,
} from "../recorder.ts";
import { type Finding, finding, oneLine, plural, type RuleId } from "../rules.ts";
import { focusLost } from "./focusEnd.ts";
import type { CheckContext } from "./types.ts";

export interface AnnouncementOptions {
  // The message must interrupt: role="alert" or aria-live="assertive" is meant.
  assertive?: boolean;
  // How long to wait for the message after the action, in ms.
  timeout?: number;
}

// My own limit, with no WCAG source: a message is one short sentence.
const LONGEST = 150;

const tidy = (text: string): string => text.replace(/\s+/g, " ").trim();
// A quote in a message: the page's text on one line, cut where it gets long.
const quote = (text: string): string => {
  const line = oneLine(text);
  return `"${line.length > LONGEST + 10 ? `${line.slice(0, LONGEST)}...` : line}"`;
};

export interface Outcome extends Pick<Watched, "log" | "reloaded" | "shown" | "shownBefore"> {
  // Whether focus gives a person the text (PageRecorder.focusSays).
  focus: FocusSays;
  // The action changed the URL in the same document and a script moved focus:
  // a client router showed a new view.
  routed: boolean;
}

// Pure: what one watched action means for the text the scenario expects.
export function announcementFindings(
  outcome: Outcome,
  text: string,
  where: string,
  { assertive = false }: AnnouncementOptions = {},
): Finding[] {
  const matches = outcome.log.filter((one) => says(one, text));
  if (matches.length === 0) return unannounced(outcome, text, where);

  // A change in a region nobody can hear does not count next to one that is heard.
  const heard = matches.filter((one) => one.exposed);
  const judged = heard.length > 0 ? heard : matches;
  const out = new Map<string, Finding>();
  const add = (rule: RuleId, target: string, message: string): void => {
    const key = `${rule}\n${target}`;
    if (!out.has(key)) out.set(key, finding(rule, where, target, message));
  };

  const [first] = judged;
  if (heard.length > 1 && first) {
    const places = [...new Set(heard.map((one) => one.target))];
    add(
      "announce/repeated",
      first.target,
      `${quote(text)} was announced ${heard.length} times, by ${places.join(" and ")}.`,
    );
  }
  if (first && [...text].length > LONGEST) {
    add(
      "announce/too-long",
      first.target,
      `The message is ${[...text].length} characters. A message is at most ${LONGEST}.`,
    );
  }
  for (const one of judged) {
    if (one.politeness === "assertive" && !assertive) {
      add(
        "announce/assertive",
        one.target,
        `${quote(text)} interrupts what is being read. Make it polite, or pass { assertive: true } when it must interrupt.`,
      );
    }
    if (one.channel === "region") regionFindings(one, text, add);
  }
  return [...out.values()];
}

function regionFindings(
  one: Heard,
  text: string,
  add: (rule: RuleId, target: string, message: string) => void,
): void {
  // One cause, one finding: an alert that came in filled did not exist before
  // either, and a replaced region is a new node.
  if (one.alert && one.inserted) {
    add(
      "announce/alert-injected",
      one.target,
      "This alert came into the page with its text already in it. Most screen readers read that, and an empty region that was there from the start is safer.",
    );
  } else if (!one.existed && one.replaced) {
    add(
      "announce/region-hidden",
      one.target,
      "The live region was replaced by a new node, and a screen reader listens to the old one. Keep one node and change the text in it.",
    );
  } else if (!one.existed) {
    add(
      "announce/region-late",
      one.target,
      "The live region did not exist before the action, so many screen readers say nothing. Render it empty from the start.",
    );
  }
  if (one.hidden) {
    add(
      "announce/region-hidden",
      one.target,
      "The live region was hidden (display: none, visibility, inert, aria-hidden, or outside an open modal dialog) when its text changed. Keep it exposed and change only the text.",
    );
  }
  // One that did not exist was no region when the text came.
  if (one.prefilled && one.existed) {
    add(
      "announce/region-prefilled",
      one.target,
      "The live region already held text before its first message. It must be empty when the page loads.",
    );
  }
  if (one.interactive) {
    add(
      "announce/rich-content",
      one.target,
      "The live region holds something that takes focus. A screen reader reads it as flat text, so move the control out.",
    );
  }
  const extras = one.attributes.filter((name) => name !== "aria-live");
  if (extras.length > 0) {
    add(
      "announce/aria-extras",
      one.target,
      `The live region sets ${extras.join(" and ")}, which screen readers support unevenly. It is judged by the default behavior.`,
    );
  }
  if (one.alert && one.attributes.includes("aria-live")) {
    add(
      "announce/alert-plus-live",
      one.target,
      'role="alert" together with aria-live is read twice by VoiceOver on iOS. Keep the role alone.',
    );
  }
  if (!one.atomic && one.added !== text) {
    add(
      "announce/partial",
      one.target,
      `The change added ${quote(one.added)}, and the region is not atomic, so a screen reader may read only that. Clear the region and write the whole message once, or use role="status".`,
    );
  }
}

// No announcement matched. WCAG 4.1.3 is about a status message the page
// shows: text that came with the action, in the same document, with focus
// elsewhere. Everything else is my own rule that an action is heard.
function unannounced(outcome: Outcome, text: string, where: string): Finding[] {
  if (outcome.focus === "says") return [];
  const others = [...new Set(outcome.log.map((one) => one.text))].map(quote);
  const near = outcome.log.find((one) => one.text.includes(text));
  if (near) {
    return [
      finding(
        "announce/silent",
        where,
        near.target,
        `${quote(near.text)} was announced, and the scenario expects ${quote(text)}. Write the whole message in the scenario.`,
      ),
    ];
  }
  const heard = others.length > 0 ? ` It announced ${others.join(", ")}.` : "";
  if (outcome.shown && outcome.reloaded) {
    return [
      finding(
        "announce/silent",
        where,
        "body",
        `The action loaded a new page that shows ${quote(text)}, and text that comes with a page is not announced. Move focus to the message.${heard}`,
      ),
    ];
  }
  if (outcome.shown && !outcome.shownBefore && outcome.routed) {
    return [
      finding(
        "announce/silent",
        where,
        "body",
        `${quote(text)} came with a new view, and focus moved to something else in it, so it is not read by itself. Move focus to the message or announce it.${heard}`,
      ),
    ];
  }
  // Something was read out, in other words, so the status may be exposed.
  const other = outcome.log.some((one) => one.exposed);
  if (outcome.shown && !outcome.shownBefore && !other && outcome.focus === "no") {
    return [
      finding(
        "announce/missing",
        where,
        "body",
        `The page shows ${quote(text)} after the action, and no live region or ariaNotify() call announced it.${heard}`,
      ),
    ];
  }
  const seen =
    outcome.focus === "holds"
      ? "is in the element that has focus, which a screen reader does not read again"
      : outcome.focus === "part"
        ? "is only a part of what has focus. Write the whole message in the scenario"
        : outcome.shownBefore
          ? "was on the page before the action"
          : outcome.shown
            ? "shows on the page"
            : "is not on the page";
  return [
    finding(
      "announce/silent",
      where,
      "body",
      `${quote(text)} was not announced, and it ${seen}.${heard}`,
    ),
  ];
}

// Pure: every announcement during an action that should make none, one
// finding per region.
export function unexpectedFindings(log: readonly Heard[], where: string): Finding[] {
  const byTarget = new Map<string, Heard[]>();
  for (const one of log.filter((entry) => entry.exposed)) {
    byTarget.set(one.target, [...(byTarget.get(one.target) ?? []), one]);
  }
  return [...byTarget].map(([target, all]) =>
    finding(
      "announce/unexpected",
      where,
      target,
      `${plural(all.length, "announcement")} came from an action that should make none: ${all.map((one) => quote(one.text)).join(", ")}.`,
    ),
  );
}

export async function expectAnnouncement(
  page: Page,
  ctx: CheckContext,
  expected: string,
  action: () => unknown,
  options: AnnouncementOptions = {},
): Promise<Finding[]> {
  const text = tidy(expected);
  if (text === "")
    throw new Error("ward-a11y: a11y.expectAnnouncement() needs the text to expect.");
  const before = page.url();
  const seen = await watch(page, action, { text, patience: options.timeout ?? PATIENCE_MS });
  // A new page has a clock of its own, and every focus in it counts.
  const from = seen.reloaded ? 0 : seen.mark.seq;
  const focus = await page.evaluate(
    ([after, words]) => globalThis.__wardA11yRecorder.focusSays(after, words),
    [from, text] as const,
  );
  const routed =
    !seen.reloaded && page.url() !== before && (await focusNow(page, seen.mark.seq)).placed;
  return [
    ...announcementFindings({ ...seen, focus, routed }, text, ctx.where, options),
    ...(seen.reloaded ? [] : await focusLost(page, ctx.where, seen.mark.seq)),
  ];
}

export async function expectNoAnnouncement(
  page: Page,
  ctx: CheckContext,
  action: () => unknown,
): Promise<Finding[]> {
  const seen = await watch(page, action, { patience: QUIET_MS });
  return [
    ...unexpectedFindings(seen.log, ctx.where),
    ...(seen.reloaded ? [] : await focusLost(page, ctx.where, seen.mark.seq)),
  ];
}
