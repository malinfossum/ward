import type { Page } from "@playwright/test";
import { focusNow, PATIENCE_MS, reloadedSince, setMark, settlesOn } from "../recorder.ts";
import { type Finding, finding, type RuleId } from "../rules.ts";
import { onBody } from "./focusEnd.ts";
import type { CheckContext, WaitOptions } from "./types.ts";

// One field with an error, as the page is after the submit. A group of radio
// buttons is one field, named by its first button.
interface BadField {
  target: string;
  // aria-invalid is on it, or on the group it belongs to.
  marked: boolean;
  // aria-describedby or aria-errormessage points at a text, or its label says
  // more than any label did before the submit.
  tied: boolean;
  // The error summary links to it.
  linked: boolean;
}

interface FormState {
  // What the fields' labels said before the submit.
  labels: string[];
  fields: BadField[];
  // The element with focus sits in a block that links to a field with an error.
  onSummary: boolean;
}

declare global {
  // The fields that were on the page when the helper started or at a press
  // since, so one the scenario opens on the way counts.
  var __wardA11yFields: WeakSet<Element> | undefined;
}

// Runs inside the page, before the submit with `old` null and after it with
// the labels the first run found. `after` is null in a new page. One function,
// because a function that runs in the page can use nothing from outside.
function readForm([after, old]: readonly [number | null, string[] | null]): FormState {
  const { rendered } = globalThis.__wardA11y;
  const recorder = globalThis.__wardA11yRecorder;
  type Field = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
  const FIELDS =
    'input:not([type="hidden"], [type="submit"], [type="image"], [type="reset"], [type="button"]), select, textarea, [aria-invalid]';
  const all = recorder.find(FIELDS);

  // The control a person meets. A library may draw its own checkbox or list
  // and keep the native one right after it, hidden, for the form's sake. A
  // hidden field with no such control in front of it is not a field.
  const DRAWN = `button, ${["checkbox", "switch", "radio", "combobox", "listbox", "textbox", "spinbutton", "slider"].map((role) => `[role="${role}"]`).join(", ")}`;
  const shownAs = (el: Element): Element | null => {
    if (!el.closest('[aria-hidden="true"], [inert]')) return el;
    const drawn = el.previousElementSibling;
    return drawn?.matches(DRAWN) && !drawn.closest('[aria-hidden="true"], [inert]') ? drawn : null;
  };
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
  const drawn = (el: Element): Element[] =>
    group(el)
      .map(shownAs)
      .filter((one) => one !== null);
  // The field, its group and what holds the group: a mark on any of them is
  // a mark on the field.
  const parts = (el: Element): Element[] => {
    const members = drawn(el);
    const holder =
      members.length > 1 ? el.closest('fieldset, [role="radiogroup"], [role="group"]') : null;
    return holder ? [...members, holder] : members;
  };
  // An id is looked up in the shadow root it is written in, or the document.
  const byId = (from: Element, id: string): Element | null =>
    id === "" ? null : (from.getRootNode() as Document | ShadowRoot).getElementById(id);
  const marked = (el: Element): boolean =>
    parts(el).some((one) => !["", "false", null].includes(one.getAttribute("aria-invalid")));
  const shownText = (el: Element | null): string => (el && rendered(el) ? recorder.textOf(el) : "");
  const named = (el: Element, attributes: string[]): Element[] =>
    parts(el).flatMap((one) =>
      attributes.flatMap((name) =>
        (one.getAttribute(name) ?? "").split(/\s+/).flatMap((id) => byId(one, id) ?? []),
      ),
    );
  const tiedTo = (el: Element): Element[] => named(el, ["aria-describedby", "aria-errormessage"]);
  // All a field's labels say, as one text. A label that counts, as "2 of 20"
  // does, changes with the value and is the same label, so numbers are left out.
  const labelOf = (el: Element): string => {
    const labels = new Set([
      ...parts(el).flatMap((one) => [...((one as Field).labels ?? [])]),
      ...named(el, ["aria-labelledby"]),
    ]);
    const texts = [...labels].map(shownText).filter((text) => text !== "");
    return texts.join(" ").replace(/\d+/g, "#");
  };

  if (old === null) {
    const known = new WeakSet<Element>();
    globalThis.__wardA11yFields = known;
    const note = (): void => {
      for (const el of recorder.find(FIELDS)) known.add(el);
    };
    note();
    recorder.beforePress(note);
    // A group, a drawn control or a button that opens a picker may get its
    // first mark from the submit.
    const labeled = recorder.find(`input, ${FIELDS}, ${DRAWN}, [aria-labelledby]`);
    return { labels: [...new Set(labeled.map(labelOf))], fields: [], onSummary: false };
  }
  recorder.beforePress(() => {});
  const known = globalThis.__wardA11yFields;
  // Whether a tied text is a hint or the error is not told apart. A label is
  // the error text when no field had that label before the submit: it is held
  // against all of them, since a field may be drawn anew.
  const isTied = (el: Element): boolean => {
    if (tiedTo(el).some((one) => shownText(one) !== "")) return true;
    const label = labelOf(el);
    return label !== "" && !old.includes(label);
  };

  // The form that was submitted. The browser's own word on a field counts in
  // that form, and only for a field that was there at the press: one that is
  // drawn anew, or comes with a new page, may have lost its value, as a
  // password does. Marks and links tell.
  const form = after === null ? null : recorder.formSince(after);
  const refused = (el: Element): boolean =>
    form !== null &&
    recorder.formOf(el) === form &&
    (known?.has(el) ?? false) &&
    // A fieldset or a form is :invalid when a field in it is.
    el.matches(":invalid:not(fieldset, form)");

  // Where an in-page link leads. A hash that is no valid address leads nowhere.
  const targetOf = (link: Element): Element | null => {
    const { hash, pathname } = link as HTMLAnchorElement;
    if (hash.length < 2 || pathname !== location.pathname) return null;
    try {
      // The browser looks in the document. A component that has the id in its
      // own root handles the click itself.
      const id = decodeURIComponent(hash.slice(1));
      return byId(link, id) ?? document.getElementById(id);
    } catch {
      return null;
    }
  };
  // A radio group with a mark on what holds it is one field, not two.
  const fieldsIn = (box: Element): Set<Element> => {
    const inside = all.filter((one) => one !== box && recorder.holds(box, one));
    const holders = new Set(inside.flatMap((one) => parts(one).slice(drawn(one).length)));
    return new Set(
      inside
        .filter((one) => !holders.has(one))
        .flatMap((one) => drawn(one)[0] ?? [])
        .filter(rendered),
    );
  };
  const focus = recorder.focus();
  const pages = recorder.find('main, [role="main"], body');
  const forms = recorder.find("form");
  const holdsForm = (target: Element): boolean =>
    forms.some((one) => rendered(one) && recorder.holds(target, one));
  // A link to the main part of the page is a way around the page and points at
  // no field. So is one to a box with a whole form in it, when the box has more
  // than one field or the link leads from outside it to where the focus is.
  const isSkip = (link: Element, target: Element): boolean =>
    pages.some((one) => recorder.holds(target, one)) ||
    (holdsForm(target) &&
      (fieldsIn(target).size > 1 ||
        (recorder.holds(target, focus) && !recorder.holds(target, link))));
  const leadsTo = (link: Element, field: Element): boolean => {
    const target = targetOf(link);
    if (!target || isSkip(link, target)) return false;
    // A link to a form with one field may be a way to the search. It says
    // nothing about a field that has no error of its own.
    if (holdsForm(target) && !marked(field) && !refused(field)) return false;
    const label = target instanceof HTMLLabelElement ? target.control : null;
    return parts(field).some((one) => one === label || recorder.holds(target, one));
  };
  // Whether a link says that this very field is wrong. A link to a box around
  // several fields does not tell which of them, and neither does one to a
  // group that carries the mark itself.
  const blames = (link: Element, field: Element): boolean => {
    const target = targetOf(link);
    if (!target || !leadsTo(link, field)) return false;
    return (
      target instanceof HTMLLabelElement ||
      parts(field).includes(target) ||
      (fieldsIn(target).size === 1 && !marked(target))
    );
  };
  // The summary is the nearest block around the focus that links to a field.
  // With focus on one of its links, the search starts at the list around it.
  const summaryLinks = (): Element[] => {
    const around: Element[] = [];
    const END = "form, fieldset, main, body, html, [role='dialog'], dialog";
    for (let up = focus; up && !up.matches(END); up = recorder.parentOf(up)) around.push(up);
    const link = around.findIndex((up) => up.matches("a"));
    const list = around.findIndex((up, n) => n > link && up.matches("ul, ol, div, section"));
    const every = recorder.find("a[href]");
    const useful = every.filter((one) => all.some((field) => leadsTo(one, field)));
    const top = around
      .slice(link < 0 || list < 0 ? 0 : list)
      .find((up) => useful.some((one) => recorder.holds(up, one)));
    return top ? every.filter((one) => recorder.holds(top, one)) : [];
  };
  const links = summaryLinks();

  const fields: BadField[] = [];
  const seen = new Set<Element>();
  for (const el of all) {
    const [first] = drawn(el);
    if (!first || seen.has(first)) continue;
    const invalid = marked(el) || refused(el) || links.some((link) => blames(link, el));
    if (!invalid || !rendered(first)) continue;
    seen.add(first);
    fields.push({
      target: recorder.nameOf(first),
      marked: marked(el),
      tied: isTied(el),
      linked: links.some((link) => leadsTo(link, el)),
    });
  }
  return { labels: old, fields, onSummary: links.length > 0 };
}

// Submits a form that has errors in it and checks that each field with an
// error is marked, tied to a text and linked from a summary that has
// focus. A field counts as wrong when it has aria-invalid, when the browser
// says so (:invalid, in the form that was submitted) or when the summary
// links to it. Only marks and links tell in a new page and for a field that is
// drawn anew.
export async function expectFormErrors(
  page: Page,
  ctx: CheckContext,
  submit: () => unknown,
  { timeout = PATIENCE_MS }: WaitOptions = {},
): Promise<Finding[]> {
  const mark = await setMark(page);
  const { labels } = await page.evaluate(readForm, [mark.seq, null] as const);
  await submit();
  const read = async (): Promise<FormState> => {
    const after = (await reloadedSince(page, mark)) ? null : mark.seq;
    return page.evaluate(readForm, [after, labels] as const);
  };

  const isGood = async (): Promise<true | null> => {
    const { fields, onSummary } = await read();
    const fine = fields.every((one) => one.marked && one.tied && one.linked);
    return onSummary && fields.length > 0 && fine ? true : null;
  };
  if (await settlesOn(page, timeout, isGood)) return [];

  const { fields, onSummary } = await read();
  if (fields.length === 0) {
    throw new Error(
      `ward-a11y: a11y.expectFormErrors() waited ${timeout / 1000} s and no field has an error. Submit the form with a value that is refused.`,
    );
  }
  const out: Finding[] = [];
  const add = (rule: RuleId, target: string, message: string): void => {
    out.push(finding(rule, ctx.where, target, message));
  };
  for (const { target, marked, tied, linked } of fields) {
    if (!marked) {
      add(
        "forms/error-unmarked",
        target,
        'This field has an error and no aria-invalid="true", so a screen reader does not say it is wrong.',
      );
    }
    if (!tied) {
      add(
        "forms/error-unlinked",
        target,
        "This field has an error and is tied to no text. Point aria-describedby at the error text (WCAG 3.3.1, 1.3.1 and 4.1.2).",
      );
    }
    if (onSummary && !linked) {
      add("forms/error-summary", target, "The error summary has no link to this field.");
    }
  }
  if (!onSummary) {
    const focus = await focusNow(page, mark.seq);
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
