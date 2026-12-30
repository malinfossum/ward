import { isRoute, normalizeRoute } from "./paths.ts";
import { canBaseline, type Finding, oneLine, plural } from "./rules.ts";

export interface BaselineEntry {
  where: string;
  rule: string;
  target: string;
  reason: string;
  issue: string;
  expires: string;
}

export interface BaselineCheck {
  entries: BaselineEntry[];
  errors: string[];
  warnings: string[];
}

export interface Match {
  unlisted: Finding[];
  known: Finding[];
  multi: BaselineEntry[];
  matched: string[];
}

const MAX_DAYS_AHEAD = 90;
const WARN_DAYS_BEFORE = 14;
const FIELDS = ["where", "rule", "target", "reason", "issue", "expires"] as const;
const ISSUE_URL = /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/issues\/\d+$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;

export function utcDay(now: Date): string {
  return now.toISOString().slice(0, 10);
}

// Days since 1970 in UTC, or null when the text is not a real date. The round
// trip catches 2027-02-30, which a lenient parser moves into March.
function dayNumber(day: string): number | null {
  if (!DAY.test(day)) return null;
  const ms = Date.parse(`${day}T00:00:00Z`);
  if (Number.isNaN(ms) || utcDay(new Date(ms)) !== day) return null;
  return ms / DAY_MS;
}

export function entryKey(entry: { where: string; rule: string; target: string }): string {
  const where = isRoute(entry.where) ? normalizeRoute(entry.where) : entry.where;
  return JSON.stringify([where, entry.rule, entry.target]);
}

const failed = (error: string): BaselineCheck => ({ entries: [], errors: [error], warnings: [] });

// Reads a11y-baseline.json and says everything that is wrong with it. `text`
// is null when there is no file. `today` is a UTC date, YYYY-MM-DD.
export function checkBaseline(text: string | null, today: string): BaselineCheck {
  if (text === null) return { entries: [], errors: [], warnings: [] };
  let parsed: unknown;
  try {
    parsed = JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch (error) {
    return failed(`a11y-baseline.json is not valid JSON: ${oneLine((error as Error).message)}`);
  }
  const list = (parsed as { entries?: unknown } | null)?.entries;
  if (!Array.isArray(list)) {
    return failed('a11y-baseline.json must be an object with an "entries" array.');
  }

  const now = dayNumber(today) ?? 0;
  const entries: BaselineEntry[] = [];
  const errors: string[] = [];
  const warnings: string[] = [];
  const seen = new Set<string>();

  list.forEach((raw: unknown, index: number) => {
    const name = `Entry ${index + 1}`;
    if (typeof raw !== "object" || raw === null) {
      errors.push(`${name} is not an object.`);
      return;
    }
    const record = raw as Record<string, unknown>;
    const wrong = FIELDS.filter((field) => typeof record[field] !== "string");
    if (wrong.length > 0) {
      errors.push(`${name} needs ${wrong.join(", ")} as text.`);
      return;
    }
    const entry = Object.fromEntries(
      FIELDS.map((field) => [field, record[field]]),
    ) as unknown as BaselineEntry;
    entries.push(entry);
    const label = `${name} (${oneLine(`${entry.where} ${entry.rule} ${entry.target}`)})`;

    if (!canBaseline(entry.rule)) {
      errors.push(
        entry.rule === "structure/main"
          ? `${label}: "structure/main" cannot be listed. Without a main, the route's other checks do not run.`
          : `${label}: "${oneLine(entry.rule)}" cannot be listed. Only WCAG and house-rule findings can; run errors (suite/...) and warnings cannot.`,
      );
    }
    if (entry.reason.trim() === "") errors.push(`${label}: reason is empty.`);
    if (!ISSUE_URL.test(entry.issue)) {
      errors.push(
        `${label}: issue must be an issue URL such as https://github.com/owner/repo/issues/12.`,
      );
    }
    const expires = dayNumber(entry.expires);
    if (expires === null) {
      errors.push(
        `${label}: expires must be a real date written as YYYY-MM-DD, got "${oneLine(entry.expires)}".`,
      );
    } else if (expires < now) {
      errors.push(`${label}: expired on ${entry.expires}. Fix the defect or renew the entry.`);
    } else if (expires - now > MAX_DAYS_AHEAD) {
      const latest = utcDay(new Date((now + MAX_DAYS_AHEAD) * DAY_MS));
      errors.push(
        `${label}: expires is more than ${MAX_DAYS_AHEAD} days ahead. The latest date allowed today is ${latest}.`,
      );
    } else if (expires - now <= WARN_DAYS_BEFORE) {
      warnings.push(
        `${label} expires in ${plural(expires - now, "day")} (${entry.expires}). After that date every run in this repo fails until the defect is fixed or the entry is renewed.`,
      );
    }
    const key = entryKey(entry);
    if (seen.has(key))
      errors.push(`${label}: a second entry with the same where, rule and target.`);
    seen.add(key);
  });

  return { entries, errors, warnings };
}

// Sorts the findings of one route or scenario in one project. Warnings never
// fail and cannot be listed, so they are not part of the match.
export function matchFindings(findings: Finding[], entries: BaselineEntry[]): Match {
  const failing = findings.filter((found) => found.label !== "warning");
  const counts = new Map<string, number>();
  for (const found of failing) {
    const key = entryKey(found);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const keys = new Set(entries.map(entryKey));
  return {
    unlisted: failing.filter((found) => !keys.has(entryKey(found))),
    known: failing.filter((found) => keys.has(entryKey(found))),
    multi: entries.filter((entry) => (counts.get(entryKey(entry)) ?? 0) > 1),
    matched: [...keys].filter((key) => counts.has(key)),
  };
}

export function staleEntries(entries: BaselineEntry[], matched: Iterable<string>): BaselineEntry[] {
  const keys = new Set(matched);
  return entries.filter((entry) => !keys.has(entryKey(entry)));
}

// Each new finding as an entry with the three answers left empty, so a
// finding cannot be waved through without them.
export function pasteReady(findings: Finding[]): string {
  const byKey = new Map<string, BaselineEntry>();
  for (const { where, rule, target } of findings) {
    byKey.set(entryKey({ where, rule, target }), {
      where,
      rule,
      target,
      reason: "",
      issue: "",
      expires: "",
    });
  }
  // It goes to the log as it is. ##[ is a runner command anywhere in a line,
  // and JSON leaves some control characters as they are.
  return JSON.stringify([...byKey.values()], null, 2)
    .replaceAll("##[", "#\\u0023[")
    .replace(
      /[\u007f-\u009f\u2028\u2029]/g,
      (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`,
    );
}
