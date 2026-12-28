// One route can be written as /about, /about/, /about.html or
// /about/index.html. They are the same page, so they compare as one string.
export function normalizeRoute(route: string): string {
  let path = route.split(/[?#]/)[0] ?? "";
  path = path.replace(/\/index\.html$/, "/").replace(/\.html$/, "");
  path = path.replace(/\/+$/, "");
  return path === "" ? "/" : path;
}

// A "where" is a route or a scenario's test title, and only a route starts
// with a slash.
export const isRoute = (where: string): boolean => where.startsWith("/");

// Routes compare by their normal form; titles compare exactly.
export function sameWhere(a: string, b: string): boolean {
  if (isRoute(a) && isRoute(b)) return normalizeRoute(a) === normalizeRoute(b);
  return a === b;
}

// The route a page URL stands for. A URL carries /søk as /s%C3%B8k, and a
// route is written as the file name is, so the pathname is decoded first. A
// pathname that does not decode (a stray %) is compared as it is.
export function routeOfUrl(url: string): string {
  const { pathname } = new URL(url);
  try {
    return normalizeRoute(decodeURIComponent(pathname));
  } catch {
    return normalizeRoute(pathname);
  }
}

// The not-found page of a build: 404.html, or one per language (en/404.html).
// It renders the not-found view by design, so it is exempt from that check.
export function isNotFoundPage(route: string): boolean {
  return normalizeRoute(route).split("/").pop() === "404";
}
