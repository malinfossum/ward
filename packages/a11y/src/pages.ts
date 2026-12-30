import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type { A11yOptions } from "./options.ts";
import { isNotFoundPage, normalizeRoute } from "./paths.ts";
import { oneLine } from "./rules.ts";

// The refusal for a build folder that is not there. The global setup and the
// preview script say it in the same words. The name comes from the repo's
// config, so it goes through oneLine.
export function missingBuild(build: string): string {
  return `The build folder ${oneLine(build)} does not exist. Run "npm run build" first.`;
}

// Every .html file in the build folder, as the route that serves it.
export function pagesInBuild(dir: string): string[] {
  const files = readdirSync(dir, { recursive: true, encoding: "utf8" });
  const routes = files
    .filter((file) => file.endsWith(".html"))
    .map((file) => normalizeRoute(`/${file.replaceAll("\\", "/")}`));
  return [...new Set(routes)].sort();
}

// A page that no language lists would ship unchecked.
export function unlistedPages(pages: string[], options: A11yOptions): string[] {
  const listed = new Set(
    Object.values(options.languages).flatMap(({ routes }) => routes.map(normalizeRoute)),
  );
  return pages.filter((page) => !listed.has(page));
}

// Set by the global setup, before the workers start, when the preview answers
// 404 to a route with a trailing slash.
const AS_WRITTEN = "WARD_A11Y_ROUTES_AS_WRITTEN";

// Asks the preview once for a page in a folder. Astro's answers 404 to every
// trailing slash with trailingSlash: "never", and serves /about as it is
// written. A preview that does not answer in time fails each route by itself.
export async function askPreview(
  options: A11yOptions,
  build: string,
  origin: string,
  patience = 10_000,
): Promise<void> {
  delete process.env[AS_WRITTEN];
  const route = Object.values(options.languages)
    .flatMap(({ routes }) => routes)
    .find((one) => !isNotFoundPage(one) && addressOf(one, build) !== one);
  if (route === undefined) return;
  const address = addressOf(route, build);
  const signal = AbortSignal.timeout(patience);
  const response = await fetch(new URL(address, origin), { signal }).catch(() => undefined);
  if (!response && signal.aborted) {
    console.log(
      oneLine(
        `ward-a11y: the preview did not answer ${address} within ${patience / 1000} s. If it serves pages without a trailing slash only, the routes in a folder will fail with 404.`,
      ),
    );
  }
  await response?.body?.cancel();
  if (response?.status === 404) process.env[AS_WRITTEN] = "true";
}

// The address to ask the preview for. A page built as about/index.html is
// served at /about/, and vite preview answers /about with the front page, so a
// route written without the slash would check the wrong page.
export function addressOf(route: string, build: string): string {
  const [, path = "", rest = ""] = /^([^?#]*)(.*)$/s.exec(route) ?? [];
  if (process.env[AS_WRITTEN] || path.endsWith("/") || path.endsWith(".html")) return route;
  let page: string;
  try {
    page = join(build, decodeURIComponent(path));
  } catch {
    return route;
  }
  const inFolder = existsSync(join(page, "index.html")) && !existsSync(`${page}.html`);
  return inFolder ? `${path}/${rest}` : route;
}

// Files that are named as tests and that no project runs, since only
// *.spec.ts, .js, .mts and .mjs do. A scenario in one would never run, and the
// run would be green.
export function strayTests(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { recursive: true, encoding: "utf8" })
    .map((file) => file.replaceAll("\\", "/"))
    .filter((file) => /\.(?:spec|test)\.[cm]?[jt]sx?$/.test(file))
    .filter((file) => !/\.spec\.m?[jt]s$/.test(file))
    .sort();
}
