import { normalizeRoute } from "./paths.ts";
import { oneLine } from "./rules.ts";

export interface LanguageOptions {
  routes: string[];
  storage?: Record<string, string>;
}

export interface A11yOptions {
  build: string;
  themes: string[];
  languages: Record<string, LanguageOptions>;
  notFound?: string;
  ready?: string | Record<string, string>;
}

export interface ProjectMeta {
  theme: string;
  lang: string;
  primary: boolean;
}

export interface ExpectedRoute {
  project: string;
  lang: string;
  where: string;
}

export const FOREIGN_CONFIG =
  'ward-a11y: this ran under a Playwright config that defineA11yConfig() did not make. Run it with "playwright test -c playwright.a11y.config.ts", and add testIgnore: "**/a11y/**" to the functional Playwright config so test:e2e leaves e2e/a11y/ alone.';

// Playwright loads the config file in every process before any test file, so
// the options set here are there when the suite and the fixture ask for them.
let current: A11yOptions | undefined;

export function setRunOptions(options: A11yOptions): void {
  current = options;
}

export function getRunOptions(): A11yOptions {
  if (!current) throw new Error(FOREIGN_CONFIG);
  return current;
}

// CI is on when it holds anything but nothing, 0 or false. Boolean() alone
// would read CI=false as on. A GitHub Actions job is CI whatever CI holds.
export function isCI(env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.GITHUB_ACTIONS === "true") return true;
  const value = (env.CI ?? "").trim().toLowerCase();
  return value !== "" && value !== "0" && value !== "false";
}

export function validateOptions(options: A11yOptions): void {
  // The reasons quote routes, themes and language keys from the config, which
  // a pull request controls, so the whole line goes through oneLine.
  const stop = (reason: string): never => {
    throw new Error(`ward-a11y config: ${oneLine(reason)}`);
  };
  if (typeof options.build !== "string" || options.build === "") {
    stop("build must name the folder of the production build.");
  }
  if (options.themes.length === 0) stop("themes needs at least one theme.");
  for (const theme of options.themes) {
    if (options.themes.indexOf(theme) !== options.themes.lastIndexOf(theme)) {
      stop(`the theme "${theme}" is listed twice.`);
    }
  }
  const languages = Object.entries(options.languages);
  if (languages.length === 0) stop("languages needs at least one language.");
  const listed = new Set<string>();
  for (const [lang, { routes }] of languages) {
    if (!/^[a-z]{2,3}$/i.test(lang)) {
      stop(
        `the language key "${lang}" is not a language code. A language key is the primary subtag only, for example nb, not nb-NO.`,
      );
    }
    const twin = languages.find(
      ([other]) => other !== lang && other.toLowerCase() === lang.toLowerCase(),
    );
    if (twin) stop(`the language keys "${lang}" and "${twin[0]}" are the same language.`);
    if (routes.length === 0) stop(`the language "${lang}" has no routes.`);
    const seen = new Set<string>();
    for (const route of routes) {
      if (!route.startsWith("/")) stop(`the route "${route}" must start with /.`);
      const normal = normalizeRoute(route);
      if (seen.has(normal)) {
        const part = /[?#]/.test(route)
          ? " A route is a page of the build, and what follows ? or # is not part of it."
          : "";
        stop(`the route "${route}" is listed twice under "${lang}".${part}`);
      }
      seen.add(normal);
      listed.add(normal);
    }
  }
  if (typeof options.ready === "object") {
    for (const route of Object.keys(options.ready)) {
      if (!listed.has(normalizeRoute(route))) {
        stop(`ready names "${route}", which is not a listed route.`);
      }
    }
  }
}

export const projectName = (theme: string, lang: string): string => `${theme}-${lang}`;

// The title of a route test. The marker in front is what each project's
// filter reads, so a scenario must never start its title with it.
export const routeTitle = (lang: string, route: string): string => `a11y:${lang} ${route}`;

// Whether a test is a route test, by the marker defineSuite() gives it.
export const isRouteTitle = (title: string): boolean => /^a11y:\S+ \//.test(title);

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Matches the route tests of every language but this one. Playwright tests it
// against the project name, the file, the title and the tags, so it is not anchored.
export const otherLanguages = (lang: string): RegExp =>
  new RegExp(`a11y:(?!${escapeRegExp(lang)} )\\S+ /`);

export function metaOf(project: { metadata?: unknown }): ProjectMeta {
  const meta = project.metadata as Partial<ProjectMeta> | undefined;
  if (typeof meta?.theme !== "string" || typeof meta.lang !== "string") {
    throw new Error(FOREIGN_CONFIG);
  }
  return { theme: meta.theme, lang: meta.lang, primary: meta.primary === true };
}

// The advice in suite/not-ready, by whether the route has a ready selector.
export const readyAdvice = (hasReady: boolean): string =>
  hasReady
    ? "The ready selector for this route appeared before the page finished changing, so it needs a selector that appears later."
    : "Add a ready selector for this route in playwright.a11y.config.ts.";

export function readyFor(options: A11yOptions, route: string): string | undefined {
  if (typeof options.ready === "string") return options.ready;
  const perRoute = options.ready ?? {};
  const key = Object.keys(perRoute).find((name) => normalizeRoute(name) === normalizeRoute(route));
  return key === undefined ? undefined : perRoute[key];
}

// What goes into localStorage before the first load: my design system reads
// the theme from the "theme" key, and a repo may keep its language there too.
export function storageFor(options: A11yOptions, theme: string, lang: string): [string, string][] {
  return [["theme", theme], ...Object.entries(options.languages[lang]?.storage ?? {})];
}

export function expectedRoutes(options: A11yOptions): ExpectedRoute[] {
  return options.themes.flatMap((theme) =>
    Object.entries(options.languages).flatMap(([lang, { routes }]) =>
      routes.map((route) => ({
        project: projectName(theme, lang),
        lang,
        where: normalizeRoute(route),
      })),
    ),
  );
}

export function perLanguage(
  value: string | Record<string, string>,
  lang: string,
  languages: string[],
  what: string,
): string {
  if (typeof value === "string") {
    if (languages.length > 1) {
      throw new Error(
        `${what} got one value, and this repo has ${languages.length} languages (${languages.join(", ")}). Pass one value per language.`,
      );
    }
    return value;
  }
  const picked = value[lang];
  if (picked === undefined) throw new Error(`${what} has no value for the language "${lang}".`);
  return picked;
}
