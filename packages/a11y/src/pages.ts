import { readdirSync } from "node:fs";
import type { A11yOptions } from "./options.ts";
import { normalizeRoute } from "./paths.ts";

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
