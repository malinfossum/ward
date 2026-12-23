import type { Page } from "@playwright/test";
import { focusNow, PATIENCE_MS, poll, reloadedSince, setMark } from "../recorder.ts";
import { type Finding, finding } from "../rules.ts";
import { onBody } from "./focusEnd.ts";
import type { WaitOptions } from "./routeChange.ts";
import type { CheckContext } from "./types.ts";

// One field with an error, as the page is after the submit. A group of radio
// buttons is one field, named by its first button.
interface BadField {
  target: string;
  // aria-invalid is on it, or on the group it belongs to.
  marked: boolean;
  // What it is tied to by aria-describedby, aria-errormessage or its label.
  tied: "error" | "hint" | "nothing";
  // The error summary links to it.
  linked: boolean;
}

interface FormState {
  fields: BadField[];
  // The element with focus sits in a block that links to a field with an error.
  onSummary: boolean;
}

// What each field was tied to before the submit, by the field's id or name:
// plain text and no elements, so it holds for a field the page renders anew
// and for a new page a server answers with.
type Before = Record<string, { described: string; label: string; marked: boolean }>;

// Runs inside the page, before the submit with `old` null and after it with
// what the first run collected. One function, because a function that runs in
// the page can use nothing from outside.
function readForm([after, old]: readonly [number, Before | null]): {
  before: Before;
  state: FormState;
} {
  const { selector, deepFocus, rendered } = globalThis.__wardA11y;
  const recorder = globalThis.__wardA11yRecorder;
  type Field = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
  const all = recorder.find("input, select, textarea, [aria-invalid]");
  const tidy = (text: string | null | undefined): string =>
    (text ?? "").replace(/\s+/g, " ").trim();

  const group = (el: Element): Element[] => {
    if (!(el instanceof HTMLInputElement) || el.type !== "radio" || el.name === "") return [el];
    return all.filter(
      (other) =>
        other instanceof HTMLInputElement &&
        other.type === "radio" &&
        other.name === el.name &&
        other.form === el.form,
    );
  };
  // The field, its group and what holds the group: a mark on any of them is
  // a mark on the field.
  const parts = (el: Element): Element[] => {
    const members = group(el);
    const holder =
      members.length > 1 ? el.closest('fieldset, [role="radiogroup"], [role="group"]') : null;
    return holder ? [...members, holder] : members;
  };
  const marked = (el: Element): boolean =>
    parts(el).some((one) => !["", "false", null].includes(one.getAttribute("aria-invalid")));
  const shownText = (el: Element | null): string =>
    el?.checkVisibility({ visibilityProperty: true }) ? tidy(el.textContent) : "";
  const join = (texts: string[]): string => tidy([...new Set(texts)].join(" "));
  const described = (el: Element): string =>
    join(
      parts(el).flatMap((one) =>
        ["aria-describedby", "aria-errormessage", "aria-labelledby"].flatMap((name) =>
          (one.getAttribute(name) ?? "")
            .split(/\s+/)
            .filter((id) => id !== "")
            .map((id) => shownText(document.getElementById(id))),
        ),
      ),
    );
  const label = (el: Element): string =>
    join(parts(el).flatMap((one) => [...((one as Field).labels ?? [])].map(shownText)));
  const keyOf = (el: Element): string =>
    el.id !== "" ? `#${el.id}` : ((el as Field).name ?? "") || selector(el);

  const before: Before = {};
  for (const el of all) {
    before[keyOf(el)] = { described: described(el), label: label(el), marked: marked(el) };
  }
  const state: FormState = { fields: [], onSummary: false };
  if (old === null) return { before, state };

  // The form that was submitted: the last thing with focus that belongs to
  // one. Unknown when the page is a new one, and then only marks and links tell.
  const form =
    recorder
      .focusedSince(after)
      .map((el) => (el as Field).form ?? null)
      .findLast((one) => one !== null) ?? null;

  // In-page links, and the field each one leads to.
  const leadsTo = (link: Element, field: Element): boolean => {
    const { hash, pathname } = link as HTMLAnchorElement;
    if (hash.length < 2 || pathname !== location.pathname) return false;
    const target = document.getElementById(decodeURIComponent(hash.slice(1)));
    if (!target) return false;
    const label = target instanceof HTMLLabelElement ? target.control : null;
    return parts(field).some((one) => one === target || one === label || target.contains(one));
  };
  const focus = deepFocus();
  // The summary is the nearest block around the focus that links to a field.
  // With focus on one of its links, the search starts at the list around it.
  const summaryLinks = (): Element[] => {
    for (
      let up = focus?.closest("a")?.closest("ul, ol, div, section") ?? focus;
      up && !up.matches("form, fieldset, main, body, html, [role='dialog'], dialog");
      up = up.parentElement
    ) {
      const links = [...up.querySelectorAll("a[href]")];
      if (links.some((link) => all.some((field) => leadsTo(link, field)))) return links;
    }
    return [];
  };
  const links = summaryLinks();

  const seen = new Set<Element>();
  for (const el of all) {
    const [first = el] = group(el);
    if (seen.has(first)) continue;
    const invalid =
      marked(first) ||
      (form !== null && (first as Field).form === form && first.matches(":invalid")) ||
      links.some((link) => leadsTo(link, first));
    if (!invalid || !rendered(first)) continue;
    seen.add(first);
    const was = old[keyOf(first)];
    const text = described(first);
    // An error text inside the label counts when the label changed. The plain
    // label of a field ties it to nothing.
    const fresh =
      (text !== "" && (was === undefined || was.marked || text !== was.described)) ||
      (was !== undefined && label(first) !== was.label);
    state.fields.push({
      target: selector(first),
      marked: marked(first),
      tied: fresh ? "error" : text === "" ? "nothing" : "hint",
      linked: links.some((link) => leadsTo(link, first)),
    });
  }
  state.onSummary = links.length > 0;
  return { before, state };
}

// Submits a form that has errors in it and checks that each field with an
// error is marked, tied to its error text and linked from a summary that has
// focus. A field counts as wrong when it has aria-invalid, when the browser
// says so (:invalid, in the form that was submitted) or when the summary
// links to it.
export async function expectFormErrors(
  page: Page,
  ctx: CheckContext,
  submit: () => unknown,
  { timeout = PATIENCE_MS }: WaitOptions = {},
): Promise<Finding[]> {
  const mark = await setMark(page);
  const { before } = await page.evaluate(readForm, [mark.seq, null] as const);
  await submit();
  const read = async (): Promise<FormState> => {
    // In a new page every focus counts, since the mark was set in the old one.
    const after = (await reloadedSince(page, mark)) ? 0 : mark.seq;
    return (await page.evaluate(readForm, [after, before] as const)).state;
  };

  const good = await poll(timeout, async () => {
    const { fields, onSummary } = await read();
    const fine = fields.every((one) => one.marked && one.tied === "error" && one.linked);
    return onSummary && fields.length > 0 && fine ? true : null;
  });
  if (good) return [];

  const { fields, onSummary } = await read();
  if (fields.length === 0) {
    throw new Error(
      `ward-a11y: a11y.expectFormErrors() waited ${timeout / 1000} s and no field has an error. Submit the form with a value that is refused.`,
    );
  }
  const out: Finding[] = [];
  for (const { target, marked, tied, linked } of fields) {
    if (!marked) {
      out.push(
        finding(
          "forms/error-unmarked",
          ctx.where,
          target,
          'This field has an error and no aria-invalid="true", so a screen reader does not say it is wrong.',
        ),
      );
    }
    if (tied !== "error") {
      const why =
        tied === "hint"
          ? "The text it is tied to is the same as before the submit, so it is a hint and not the error."
          : "Nothing ties it to a text.";
      out.push(
        finding(
          "forms/error-unlinked",
          ctx.where,
          target,
          `This field has an error. ${why} Point aria-describedby at the error text (WCAG 3.3.1, 1.3.1 and 4.1.2).`,
        ),
      );
    }
    if (onSummary && !linked) {
      out.push(
        finding(
          "forms/error-summary",
          ctx.where,
          target,
          "The error summary has no link to this field.",
        ),
      );
    }
  }
  if (!onSummary) {
    const focus = await focusNow(page, mark);
    out.push(
      focus.onBody
        ? onBody(ctx.where, "after the form was refused")
        : finding(
            "forms/error-summary",
            ctx.where,
            focus.target,
            "Focus is here after the form was refused, and not on an error summary with a link to each field.",
          ),
    );
  }
  return out;
}
