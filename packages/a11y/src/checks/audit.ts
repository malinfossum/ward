import type { Locator, Page } from "@playwright/test";
import { installPageHelpers } from "../inpage.ts";
import type { Finding } from "../rules.ts";
import { checkAxe } from "./axe.ts";
import { focusLost } from "./focusEnd.ts";
import { settle, targetFindings, undersizedTargets, VIEWPORT } from "./layout.ts";
import type { CheckContext } from "./types.ts";

// The page as it is now, with no reload: the axe pass and my 44 px targets,
// on the whole page or on the one element the scope finds. axe and the target
// read both take the element's own selector, so the two look at the same part.
export async function audit(
  page: Page,
  ctx: CheckContext,
  scope?: string | Locator,
): Promise<Finding[]> {
  await installPageHelpers(page);
  let include: string | undefined;
  if (scope !== undefined) {
    const found = typeof scope === "string" ? page.locator(scope) : scope;
    // A strict locator: no match or two is Playwright's own error.
    include = await found.evaluate((el) => {
      if (el.getRootNode() instanceof ShadowRoot) return "";
      return globalThis.__wardA11y.selector(el);
    });
    if (include === "") {
      throw new Error(
        "ward-a11y: the scope of a11y.audit() is inside a shadow root. Use the element that holds the root.",
      );
    }
  }
  // Straight after a click a panel may still fade or grow.
  await settle(page);
  const targets = await undersizedTargets(page, include);
  const { width } = page.viewportSize() ?? VIEWPORT;
  // seq 0 is before the first focus, so focus lost at any time since the page
  // loaded counts.
  const mark = { doc: "", seq: 0 };
  return [
    ...(await checkAxe(page, ctx, include === undefined ? {} : { include })),
    ...targetFindings(ctx.where, [[`${width} px`, targets]]),
    ...(await focusLost(page, ctx.where, mark)),
  ];
}
