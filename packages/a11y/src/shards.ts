import type { ExpectedRoute } from "./options.ts";
import { oneLine } from "./rules.ts";

// A large site's run is split across machines. Each part runs its share of
// the tests and leaves its records; the checks that need the whole run wait
// for ward-a11y-merge, which reads every part.
export const SHARD_ENV = "WARD_A11Y_SHARD";

export interface Shard {
  current: number;
  total: number;
}

// What a part leaves for the merge besides its records.
export interface RunPart extends Shard {
  // Every route in every project, from the config, not only this part's.
  expected: ExpectedRoute[];
  filters: string[];
}

export function shardFrom(env: NodeJS.ProcessEnv = process.env): Shard | null {
  const text = (env[SHARD_ENV] ?? "").trim();
  if (text === "") return null;
  const found = /^([1-9]\d?)\/([1-9]\d?)$/.exec(text);
  const current = Number(found?.[1]);
  const total = Number(found?.[2]);
  if (!found || current > total) {
    throw new Error(
      `ward-a11y: ${SHARD_ENV} must be a part and a count such as 2/4, and it is "${oneLine(text)}".`,
    );
  }
  return { current, total };
}

export function joinParts(parts: RunPart[]): {
  problems: string[];
  expected: ExpectedRoute[];
  filters: string[];
} {
  const [first] = parts;
  if (!first) {
    return {
      problems: [
        `No part of the run left its records in a11y-results/.run/. Each part runs with ${SHARD_ENV} set, through defineA11yConfig().`,
      ],
      expected: [],
      filters: [],
    };
  }
  const problems: string[] = [];
  if (parts.some((part) => part.total !== first.total)) {
    problems.push("The parts come from runs that were split into different counts.");
  } else {
    const there = new Set(parts.map((part) => part.current));
    const missing = Array.from({ length: first.total }, (_, index) => index + 1).filter(
      (number) => !there.has(number),
    );
    if (missing.length > 0) {
      problems.push(
        `Part ${missing.join(", ")} of ${first.total} left no records. The log of its own job says why.`,
      );
    }
  }
  const routes = JSON.stringify(first.expected);
  if (parts.some((part) => JSON.stringify(part.expected) !== routes)) {
    problems.push("The parts list different routes, so they did not run with the same config.");
  }
  return {
    problems,
    expected: first.expected,
    filters: [...new Set(parts.flatMap((part) => part.filters))],
  };
}
