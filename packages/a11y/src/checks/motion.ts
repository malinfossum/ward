import type { Page } from "@playwright/test";
import { nextFrames, restoreAfter } from "../inpage.ts";
import { type Finding, finding } from "../rules.ts";
import { settle } from "./layout.ts";
import type { CheckContext } from "./types.ts";

// An animation longer than this, or one that runs forever, is motion/long.
export const LONG_MS = 5000;

// An animation or a transition that starts under reduced motion and ends
// within this time is a jump, not motion: the usual reduced-motion reset sets
// every duration to 0.01ms, and its animations still fire animationstart.
const INSTANT_MS = 50;

// What the recorder keeps per element, keyed by the same text the running
// read writes ("slide on ::before", "the transition of opacity").
interface Seen {
  name: string;
  pseudo: string;
  transition: boolean;
}

declare global {
  var __wardA11yStarted: Map<Element, Map<string, Seen>> | undefined;
}

interface Started {
  // The animated element.
  target: string;
  // The animation's name, with the pseudo-element it runs on.
  what: string;
}

interface Running extends Started {
  // For a running animation the target is the outermost shadow host, and what
  // names the shadow root it runs in. Longer than the limit, or forever.
  // Decided in the page, because Infinity does not survive page.evaluate.
  long: boolean;
  forever: boolean;
}

// Installed before the first load, next to the theme and the language. From
// the load on it keeps every element that starts an animation or a transition
// while reduced motion is on, so an entrance animation that is over before
// the checks read the page still counts. The listeners sit on document in the
// capture phase. Animation and transition events are not composed, so one
// inside a shadow root never reaches them: a shadow root's animation counts
// only while it runs, through the running read. The function is sent as text
// and uses nothing from outside its own braces.
export async function recordAnimations(page: Page): Promise<void> {
  await page.addInitScript((instant: number) => {
    const started = new Map<Element, Map<string, Seen>>();
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const facts = (event: Event): Seen | null => {
      if (event instanceof AnimationEvent) {
        return { name: event.animationName, pseudo: event.pseudoElement, transition: false };
      }
      if (event instanceof TransitionEvent) {
        return { name: event.propertyName, pseudo: event.pseudoElement, transition: true };
      }
      return null;
    };
    const keyOf = ({ name, pseudo, transition }: Seen): string =>
      `${transition ? `the transition of ${name}` : name}${pseudo ? ` on ${pseudo}` : ""}`;
    const onStart = (event: Event): void => {
      const seen = facts(event);
      if (!seen || !reduced.matches || !(event.target instanceof Element)) return;
      const list = started.get(event.target) ?? new Map<string, Seen>();
      started.set(event.target, list);
      list.set(keyOf(seen), seen);
    };
    const onEnd = (event: Event): void => {
      const seen = facts(event);
      if (!seen || !(event.target instanceof Element)) return;
      const elapsed = (event as AnimationEvent | TransitionEvent).elapsedTime * 1000;
      if (elapsed < instant) started.get(event.target)?.delete(keyOf(seen));
    };
    for (const type of ["animationstart", "transitionrun"]) {
      document.addEventListener(type, onStart, true);
    }
    for (const type of ["animationend", "animationcancel", "transitionend", "transitioncancel"]) {
      document.addEventListener(type, onEnd, true);
    }
    globalThis.__wardA11yStarted = started;
  }, INSTANT_MS);
}

// Runs inside the page. The elements that started an animation or a
// transition under reduced motion since the load and are still in the
// document. A paused one that never moved from its start is left out, as the
// running read leaves it out, and so is one nobody can see now or one that
// moves for less than instant ms (the same tests as the running read's).
function startedAnimations(instant: number): Started[] {
  const { selector, outOfSight } = globalThis.__wardA11y;
  const out: Started[] = [];
  for (const [el, list] of globalThis.__wardA11yStarted ?? new Map<Element, Map<string, Seen>>()) {
    if (!el.isConnected || outOfSight(el)) continue;
    for (const [what, { name, pseudo, transition }] of list) {
      const now = el.getAnimations({ subtree: true }).find((animation) => {
        const effect = animation.effect as KeyframeEffect | null;
        if (effect?.target !== el || (effect.pseudoElement ?? "") !== pseudo) return false;
        return transition
          ? animation instanceof CSSTransition && animation.transitionProperty === name
          : animation instanceof CSSAnimation && animation.animationName === name;
      });
      if (now?.playState === "paused" && Number(now.currentTime ?? 0) === 0) continue;
      // Still in its delay under the usual reduced-motion reset: the recorder
      // keeps it until it ends, and its active duration says it is a jump.
      const active = now?.effect?.getComputedTiming().activeDuration;
      if (typeof active === "number" && active < instant) continue;
      out.push({ target: selector(el), what });
    }
  }
  return out;
}

// Runs inside the page. It is sent as text, so it uses nothing from outside
// its own braces except the helpers on globalThis.__wardA11y. An animation
// nobody can see (a spinner in a loader that faded out) is left out, and so
// is one whose active duration is under instant ms. Under the usual
// reduced-motion reset (every duration 0.01ms) an animation or a transition
// that is still in its delay already plays, and it will only jump.
function runningAnimations({ limit, instant }: { limit: number; instant: number }): Running[] {
  const { selector, outOfSight } = globalThis.__wardA11y;
  // document.getAnimations() leaves out every shadow root, so each open root
  // is asked on its own. Closed roots are not seen.
  const roots: (Document | ShadowRoot)[] = [document];
  for (let index = 0; index < roots.length; index++) {
    for (const el of roots[index]?.querySelectorAll("*") ?? []) {
      if (el.shadowRoot) roots.push(el.shadowRoot);
    }
  }
  const seen = new Set<Animation>();
  const out: Running[] = [];
  for (const root of roots) {
    for (const animation of root.getAnimations()) {
      if (seen.has(animation) || animation.playState !== "running") continue;
      seen.add(animation);
      const effect = animation.effect as KeyframeEffect | null;
      const el = effect?.target;
      if (!effect || !el || outOfSight(el)) continue;
      // An element inside a shadow root has no selector from the document, so
      // the finding names its outermost host.
      let host: Element = el;
      while (host.getRootNode() instanceof ShadowRoot) {
        host = (host.getRootNode() as ShadowRoot).host;
      }
      const name =
        animation instanceof CSSAnimation
          ? animation.animationName
          : animation instanceof CSSTransition
            ? `the transition of ${animation.transitionProperty}`
            : animation.id || "a script animation";
      const where = [
        effect.pseudoElement ? ` on ${effect.pseudoElement}` : "",
        host === el ? "" : ` on <${el.localName}> in its shadow root`,
      ].join("");
      // How long it moves: the active duration, without the delay before it
      // or the end delay after it. A scroll-driven animation has no duration
      // in time and is never long.
      const active = effect.getComputedTiming().activeDuration;
      if (typeof active === "number" && active < instant) continue;
      const forever = active === Number.POSITIVE_INFINITY;
      out.push({
        target: selector(host),
        what: `${name}${where}`,
        long: forever || (typeof active === "number" && active > limit),
        forever,
      });
    }
  }
  return out;
}

// One finding per element: an element and its ::before are one baseline
// entry, and so are an animation running now and the same one the recorder
// saw start.
function byElement<T extends Started>(
  found: T[],
  textOf: (item: T) => string,
): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const item of found) {
    const list = out.get(item.target) ?? [];
    out.set(item.target, list);
    const text = textOf(item);
    if (!list.includes(text)) list.push(text);
  }
  return out;
}

export async function checkMotion(page: Page, ctx: CheckContext): Promise<Finding[]> {
  // The config runs every page with reduced motion on from the load, so these
  // reads are the page as a person with the setting sees it: what runs now,
  // and what started since the load. They come before any other check
  // touches the page, and before motion is allowed below.
  const limits = { limit: LONG_MS, instant: INSTANT_MS };
  const reduced = await page.evaluate(runningAnimations, limits);
  const started = await page.evaluate(startedAnimations, INSTANT_MS);
  // Every later check and the last count of tab stops see the page as it
  // loaded: with reduced motion on. A script may have started a fade while
  // motion was allowed, and axe reads color contrast next, so the page
  // settles until nothing that ends is moving. When the read threw, its
  // error is the one thrown.
  const allowed = await restoreAfter(
    async () => {
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await nextFrames(page);
      return page.evaluate(runningAnimations, limits);
    },
    async () => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await settle(page);
    },
  );

  const out: Finding[] = [];
  const moved: Started[] = [...reduced, ...started];
  for (const [target, names] of byElement(moved, (item) => item.what)) {
    out.push(
      finding(
        "motion/reduced",
        ctx.where,
        target,
        `With reduced motion on, this element animated after the page loaded or animates now: ${names.join(", ")}. Stop it under @media (prefers-reduced-motion: reduce).`,
      ),
    );
  }
  const long = allowed.filter((item) => item.long);
  const textOfRunning = (item: Running): string =>
    `${item.what} (${item.forever ? "runs forever" : `runs longer than ${LONG_MS / 1000} s`})`;
  for (const [target, names] of byElement(long, textOfRunning)) {
    out.push(
      finding(
        "motion/long",
        ctx.where,
        target,
        `With motion allowed, this element animates for a long time: ${names.join(", ")}. Something that moves for more than 5 s needs a way to pause it.`,
      ),
    );
  }
  return out;
}
