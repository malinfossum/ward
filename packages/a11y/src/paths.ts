// One route can be written as /about, /about/, /about.html or
// /about/index.html. They are the same page, so they compare as one string.
export function normalizeRoute(route: string): string {
  let path = route.split(/[?#]/)[0] ?? "";
  path = path.replace(/\/index\.html$/, "/").replace(/\.html$/, "");
  path = path.replace(/\/+$/, "");
  return path === "" ? "/" : path;
}

// A baseline entry's "where" is a route or a scenario's test title. Routes
// start with a slash and compare by their normal form; titles compare exactly.
export function sameWhere(a: string, b: string): boolean {
  if (a.startsWith("/") && b.startsWith("/")) return normalizeRoute(a) === normalizeRoute(b);
  return a === b;
}
