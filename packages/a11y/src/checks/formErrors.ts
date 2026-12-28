import type { Page } from "@playwright/test";
import { focusNow, lasts, PATIENCE_MS, poll, reloadedSince, setMark } from "../recorder.ts";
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

// The texts the page tied to its fields before the submit, as plain text and no
// elements, so they hold for a field that is drawn anew and for a new page.
interface Before {
  hints: string[];
  labels: string[];
  // Those that may be an error already, or belong to a field with a mark.
  doubts: string[];
}

declare global {
  // The same for what the page keeps. It is read when the helper starts, for a
  // field as it gets focus and for all of them right before each press, so what
  // a scenario opens or fills on the way is no part of the submit.
  var __wardA11yForm:
    | {
        before: Before;
        fields: WeakSet<Element>;
        // The fields a person could see at one of the reads.
        seen: WeakSet<Element>;
        // Every element that tied or labeled a field, with what it said the
        // first time its field could be seen. Null when that may be an error
        // already: its field had a mark, or was there without it before.
        texts: WeakMap<Element, string | null>;
      }
    | undefined;
}

// Runs inside the page, before the submit with `old` null and after it with
// what the first run collected. `after` is null in a new page. One function,
// because a function that runs in the page can use nothing from outside.
function readForm([after, old]: readonly [number | null, Before | null]): {
  before: Before;
  state: FormState;
} {
  const { rendered } = globalThis.__wardA11y;
  const recorder = globalThis.__wardA11yRecorder;
  type Field = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
  const FIELDS = "input, select, textarea, [aria-invalid]";
  let all = recorder.find(FIELDS);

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
  const shownText = (el: Element | null): string =>
    el?.checkVisibility({ visibilityProperty: true }) ? recorder.textOf(el) : "";
  // A text that counts, as "2 of 20" does, changes with the value and is the
  // same text, so numbers are left out of every compare.
  const words = (one: string): string => one.replace(/\d+/g, "#");
  const named = (el: Element, attributes: string[]): Element[] =>
    parts(el).flatMap((one) =>
      attributes.flatMap((name) =>
        (one.getAttribute(name) ?? "").split(/\s+/).flatMap((id) => byId(one, id) ?? []),
      ),
    );
  const tiedTo = (el: Element): Element[] => named(el, ["aria-describedby", "aria-errormessage"]);
  const labelsOf = (el: Element): Element[] => [
    ...parts(el).flatMap((one) => [...((one as Field).labels ?? [])]),
    ...named(el, ["aria-labelledby"]),
  ];
  const says = (el: Element): string => words(shownText(el));

  const state: FormState = { fields: [], onSummary: false };
  if (old === null) {
    const kept = {
      before: { hints: [], labels: [], doubts: [] } as Before,
      fields: new WeakSet<Element>(),
      seen: new WeakSet<Element>(),
      texts: new WeakMap<Element, string | null>(),
    };
    globalThis.__wardA11yForm = kept;
    // Reads all fields, or the one that gets focus, before the page checks it.
    const read = (focused?: Element): void => {
      all = recorder.find(FIELDS);
      const wrong = all.filter(marked);
      type First = { doubt: boolean; wrong: boolean; lists: Set<string[]> };
      const first = new Map<Element, First>();
      const meet = (one: Element, doubt: boolean, isWrong: boolean, list: string[]): void => {
        if (kept.texts.has(one)) return;
        const met = first.get(one) ?? { doubt: false, wrong: false, lists: new Set() };
        met.doubt ||= doubt;
        met.wrong ||= isWrong;
        met.lists.add(list);
        first.set(one, met);
      };
      // A group or a drawn control may get its first mark from the submit. A
      // group is marked when a field in it is.
      const TIED = `${FIELDS}, [aria-describedby], [aria-errormessage], [aria-labelledby]`;
      const now = focused ? [focused].filter((el) => el.matches(TIED)) : recorder.find(TIED);
      const met = now.filter((el) => drawn(el).some((one) => rendered(one)));
      for (const el of met) {
        const late = kept.seen.has(el);
        const isWrong = marked(el) || wrong.some((one) => recorder.holds(el, one));
        for (const one of tiedTo(el)) meet(one, late || isWrong, isWrong, kept.before.hints);
        // The label of a marked field is a plain one as far as anyone can tell,
        // and its words are kept for that field alone.
        for (const one of labelsOf(el)) meet(one, late, isWrong, kept.before.labels);
      }
      for (const el of met) kept.seen.add(el);
      if (!focused) for (const el of all) kept.fields.add(el);
      for (const [one, { doubt, wrong: isWrong, lists }] of first) {
        kept.texts.set(one, doubt ? null : says(one));
        if (doubt || isWrong) kept.before.doubts.push(says(one));
        else for (const list of lists) list.push(says(one));
      }
    };
    read();
    recorder.beforePress(read);
    return { before: kept.before, state };
  }
  recorder.beforePress(() => {});
  const kept = after === null ? undefined : globalThis.__wardA11yForm;
  const { hints, labels, doubts } = kept?.before ?? old;
  // A finding needs proof that the submit tied the field to nothing new: every
  // text is one that was there. An element the page kept is compared with what
  // it said itself, and one that is drawn anew with what all of them said. In
  // doubt it is the error text.
  const wasThere = (one: Element, texts: string[]): boolean => {
    const own = kept?.texts.get(one);
    if (own !== undefined) return own === says(one);
    return texts.includes(says(one)) && !doubts.includes(says(one));
  };
  const isError = (one: Element): boolean => says(one) !== "" && !wasThere(one, hints);
  const grew = (one: Element): boolean => says(one) !== "" && !wasThere(one, labels);

  // The form that was submitted. The browser's own word on a field counts in
  // that form, and only for a field that was there at the press: one that is
  // drawn anew, or comes with a new page, may have lost its value, as a
  // password does. Marks and links tell.
  const form = after === null ? null : recorder.formSince(after);
  const refused = (el: Element): boolean =>
    form !== null &&
    recorder.formOf(el) === form &&
    (kept?.fields.has(el) ?? false) &&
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
  // A link to the form, or to the part of the page that holds it, is a way
  // around the page and points at no field.
  const PAGE = 'form, main, [role="main"], body, html';
  const holdsForm = (target: Element): boolean =>
    target.matches(PAGE) || target.querySelector(PAGE) !== null;
  const leadsTo = (link: Element, field: Element): boolean => {
    const target = targetOf(link);
    if (!target || holdsForm(target)) return false;
    const label = target instanceof HTMLLabelElement ? target.control : null;
    return parts(field).some(
      (one) => one === target || one === label || recorder.holds(target, one),
    );
  };
  // Whether a link says that this very field is wrong. A link to a box around
  // several fields does not tell which of them, and neither does one to a
  // group that carries the mark itself.
  const blames = (link: Element, field: Element): boolean => {
    const target = targetOf(link);
    if (!target || !leadsTo(link, field)) return false;
    const mine = parts(field);
    const direct = target instanceof HTMLLabelElement || mine.includes(target);
    if (direct) return true;
    const inside = new Set(
      all
        .filter((one) => one !== target && recorder.holds(target, one))
        .flatMap((one) => drawn(one)[0] ?? []),
    );
    return inside.size === 1 && !marked(target);
  };
  const focus = recorder.focus();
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

  const seen = new Set<Element>();
  for (const el of all) {
    const [first] = drawn(el);
    if (!first || seen.has(first)) continue;
    const invalid = marked(el) || refused(el) || links.some((link) => blames(link, el));
    if (!invalid || !rendered(first)) continue;
    seen.add(first);
    const texts = tiedTo(el).filter((one) => says(one) !== "");
    const fresh = texts.some(isError) || labelsOf(el).some(grew);
    state.fields.push({
      target: recorder.nameOf(first),
      marked: marked(el),
      tied: fresh ? "error" : texts.length === 0 ? "nothing" : "hint",
      linked: links.some((link) => leadsTo(link, el)),
    });
  }
  state.onSummary = links.length > 0;
  return { before: old, state };
}

// Submits a form that has errors in it and checks that each field with an
// error is marked, tied to its error text and linked from a summary that has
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
  const { before } = await page.evaluate(readForm, [mark.seq, null] as const);
  await submit();
  const read = async (): Promise<FormState> => {
    const after = (await reloadedSince(page, mark)) ? null : mark.seq;
    return (await page.evaluate(readForm, [after, before] as const)).state;
  };

  const isGood = async (): Promise<true | null> => {
    const { fields, onSummary } = await read();
    const fine = fields.every((one) => one.marked && one.tied === "error" && one.linked);
    return onSummary && fields.length > 0 && fine ? true : null;
  };
  if ((await poll(timeout, isGood)) && (await lasts(page, isGood))) return [];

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
          ? "The text it is tied to is the same as before the submit, numbers aside, so it is a hint and not the error."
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
