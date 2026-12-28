// What on Playwright's command line can leave a test out of the run. The
// teardown knows every route from the config and no scenario, so a filter that
// drops only scenarios shows here and nowhere else.

const FILTERS = [
  "-g",
  "--grep",
  "-G",
  "--grep-invert",
  "--project",
  "--shard",
  "--last-failed",
  "--only-changed",
  "--test-list",
  "--test-list-invert",
];
// Options that take a value, from "playwright test --help" (1.65.2), so the
// value is not read as a file filter. An option missing here makes a run count
// as filtered, which fails CI with its name and never passes in silence.
const WITH_VALUE = [
  "-c",
  "--config",
  "-j",
  "--workers",
  "-u",
  "--update-snapshots",
  "--add-reporter",
  "--browser",
  "--debug",
  "--global-timeout",
  "--last-failed-file",
  "--max-failures",
  "--output",
  "--repeat-each",
  "--reporter",
  "--retries",
  "--run-agents",
  "--shuffle",
  "--timeout",
  "--trace",
  "--tsconfig",
  "--ui-host",
  "--ui-port",
  "--update-source-method",
];

// The options and file filters that narrowed the run, as they were written.
// argv is the runner's process.argv, from Playwright's FullConfig.
export function filtersIn(argv: readonly string[]): string[] {
  const args = argv.slice(argv.indexOf("test") + 1);
  const found: string[] = [];
  for (let index = 0; index < args.length; index++) {
    const arg = args[index] ?? "";
    if (!arg.startsWith("-") || arg === "-") {
      found.push(arg);
      continue;
    }
    // --grep=x and -gx carry their value with them.
    const name = arg.startsWith("--") ? (arg.split("=")[0] ?? "") : arg.slice(0, 2);
    const carries = arg !== name;
    const next = args[index + 1];
    const filter = FILTERS.includes(name);
    if (filter) found.push(name);
    if ((filter || WITH_VALUE.includes(name)) && !carries && next && !next.startsWith("-")) index++;
  }
  return [...new Set(found)];
}
