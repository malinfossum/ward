import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type { A11yOptions } from "./options.ts";
import { normalizeRoute } from "./paths.ts";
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

// The address to ask the preview for. A page built as about/index.html is
// served at /about/, and vite preview answers /about with the front page, so a
// route written without the slash would check the wrong page.
export function addressOf(route: string, build: string): string {
  const [, path = "", rest = ""] = /^([^?#]*)(.*)$/s.exec(route) ?? [];
  if (path.endsWith("/") || path.endsWith(".html")) return route;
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
