import type { Page } from "@playwright/test";
import { type Finding, finding } from "../rules.ts";
import type { CheckContext } from "./types.ts";

// The input types whose value is usually about the person filling them in.
const PERSONAL = ["email", "tel", "password"];

// What is wrong with a field's autocomplete value, trimmed and in lowercase.
function noToken(value: string | null): string {
  if (value === null) return "has no autocomplete attribute";
  if (value === "") return "has an empty autocomplete attribute";
  return 'has autocomplete="on", which names no token';
}

export async function checkForms(page: Page, ctx: CheckContext): Promise<Finding[]> {
  const facts = await page.evaluate(async (personal) => {
    const { selector, rendered } = globalThis.__wardA11y;
    // Inputs inside a shadow root are not read: a known limit.
    const fields = [...document.querySelectorAll("input")];

    // Every field in the document, rendered or not: the attribute is there or
    // it is not, whatever step of the form is showing. The check reads the
    // type, so a type="text" field with inputmode="email" is not read. An
    // empty value and "on" (any case) name no token, so they count as
    // missing; "off" is how I say a field is not about the person.
    const missing = fields
      .filter((field) => personal.includes(field.type))
      .map((field) => ({
        target: selector(field),
        type: field.type,
        value: field.getAttribute("autocomplete")?.trim().toLowerCase() ?? null,
      }))
      .filter(({ value }) => value === null || value === "" || value === "on");

    // A synthetic paste inserts no text. Every input's value is read before
    // each dispatch and every input that changed is put back, in case a
    // handler wrote text. A field is blocked only when the paste was canceled
    // and the text did not arrive anyway: it arrived when the field holds the
    // pasted text, which is a handler that cancels the paste and writes the
    // text itself, or when the inputs that changed, their values joined in
    // document order, hold it or some of its characters in their pasted
    // order, which is a handler that splits it across boxes (a PIN or
    // one-time-code field with fewer boxes than the text has characters) or
    // filters it (a PIN box that keeps the digits). Any other change, such
    // as a focus handler that trims another field, is not the paste. React
    // 18 and 19 and Vue write a controlled field's value in a microtask
    // after the event, so the
    // values are read after a microtask and an animation frame, and the
    // restore comes after that wait too. A handler that inserts the text with
    // document.execCommand("insertText") writes into the focused field only,
    // so the field has focus during the paste, and focus goes back to where
    // it was after the restore. A handler that ignores events whose
    // isTrusted is false is not caught: a known limit.
    const pasted = "ward-a11y";
    const settled = async (): Promise<void> => {
      await Promise.resolve();
      await new Promise<void>((done) => requestAnimationFrame(() => done()));
    };
    const candidates = fields.filter(
      (field) => field.type === "password" && rendered(field) && !field.matches(":disabled"),
    );
    const blocked: string[] = [];
    for (const field of candidates) {
      const inputs = [...document.querySelectorAll("input")];
      const before = inputs.map((input) => input.value);
      const data = new DataTransfer();
      data.setData("text/plain", pasted);
      const paste = new ClipboardEvent("paste", {
        bubbles: true,
        cancelable: true,
        composed: true,
        clipboardData: data,
      });
      const previous = document.activeElement;
      field.focus({ preventScroll: true });
      field.dispatchEvent(paste);
      await settled();
      const changed = inputs.filter((input, index) => input.value !== before[index]);
      const joined = changed.map((input) => input.value).join("");
      // Its characters in the pasted order, some left out: a handler that
      // filters the paste, such as a PIN box that keeps the digits.
      let next = 0;
      for (const char of pasted) if (char === joined[next]) next += 1;
      const filtered = joined !== "" && next === joined.length;
      const arrived = field.value.includes(pasted) || joined.includes(pasted) || filtered;
      for (const input of changed) input.value = before[inputs.indexOf(input)] ?? "";
      const focusable = previous instanceof HTMLElement || previous instanceof SVGElement;
      if (focusable && previous !== document.body) {
        previous.focus({ preventScroll: true });
      } else {
        field.blur();
      }
      if (paste.defaultPrevented && !arrived) blocked.push(selector(field));
    }

    return { missing, blocked };
  }, PERSONAL);

  return [
    ...facts.missing.map(({ target, type, value }) =>
      finding(
        "forms/autocomplete",
        ctx.where,
        target,
        `This ${type} field ${noToken(value)}. Give it the token for what it asks, such as "email", "tel", "current-password" or "new-password", or autocomplete="off" when the field is not about the person filling it in. Close to WCAG 1.3.5, which covers only fields about the person filling it in.`,
      ),
    ),
    ...facts.blocked.map((target) =>
      finding(
        "forms/paste-blocked",
        ctx.where,
        target,
        "This password field cancels a paste, so a password manager or a pasted password cannot fill it. Close to WCAG 3.3.8, which fails a paste block only on a sign-in step with no other method.",
      ),
    ),
  ];
}
