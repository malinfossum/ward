// Warns when a pull request changes a file that decides what Ward checks. A PR
// can turn its own checks off; this makes that visible without blocking
// Dependabot's action bumps, which touch workflows too.
import { pathToFileURL } from "node:url";
import { git } from "./git.mjs";
import { parseJson } from "./json.mjs";
import { escapeData, escapeProperty, oneLine } from "./log.mjs";

export const GUARDED = [
  /^\.github\/workflows\//,
  /(^|\/)Directory\.Build\.props$/,
  /(^|\/)biome\.jsonc?$/,
  /(^|\/)global\.json$/,
  /(^|\/)dotnet-tools\.json$/,
  // What the accessibility package checks, and what it lets through.
  /(^|\/)a11y-baseline\.json$/,
  /(^|\/)playwright\.a11y\.config\.[cm]?[jt]s$/,
  /(^|\/)e2e\/a11y\/suite\.spec\.ts$/,
];

export function guardedChanges(files) {
  return files.filter((file) => GUARDED.some((pattern) => pattern.test(file)));
}

// Only the scripts block decides what the node module runs; a dependency bump
// in package.json is not a change to the checks.
export function scriptsChanged(before, after) {
  const scripts = (text) => {
    try {
      return JSON.stringify(parseJson(text).scripts ?? {});
    } catch {
      return null;
    }
  };
  return scripts(before) !== scripts(after);
}

// The file name comes from the pull request, so it is escaped.
export const warning = (file) =>
  `::warning file=${escapeProperty(file)}::${escapeData(oneLine(file))} decides what Ward checks. Read the change before merging.`;

function read(dir, args) {
  const result = git(dir, args);
  if (result.status !== 0) {
    throw new Error(`git ${args[0]} failed: ${result.error?.message ?? result.stderr}`);
  }
  return result.stdout;
}

// The files a pull request changes that decide what Ward checks. A rename is
// read as a delete and an add, since git names only the new path of one, and
// -z keeps git from quoting a name that isn't plain ASCII.
export function changedChecks(dir, base, head) {
  const names = ["diff", "--name-only", "--no-renames", "-z", `${base}...${head}`];
  const files = read(dir, names).split("\0").filter(Boolean);
  // No such file on one side of the diff reads as empty, and that is a change.
  const show = (ref, file) => {
    const listed = read(dir, ["ls-tree", "-z", "--full-tree", ref, "--", `:(literal)${file}`]);
    return listed ? read(dir, ["show", `${ref}:${file}`]) : "";
  };
  // The list above is the change since the branch was cut, so the old scripts
  // are read there too: main's own later edits are not this pull request's.
  const cut = read(dir, ["merge-base", base, head]).trim();
  const scriptEdits = files.filter(
    (file) =>
      /(^|\/)package\.json$/.test(file) && scriptsChanged(show(cut, file), show(head, file)),
  );
  return [...guardedChanges(files), ...scriptEdits];
}

function main() {
  const changed = changedChecks(process.cwd(), process.env.BASE, process.env.HEAD);
  for (const file of changed) console.log(warning(file));
  if (changed.length === 0) console.log("This PR changes nothing that decides what Ward checks.");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
