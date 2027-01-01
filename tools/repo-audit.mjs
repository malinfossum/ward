// The weekly audit over every repo I own: the baseline settings are on (and
// CodeQL default setup off), the caller is present on @v1 with the inputs the
// repo's stacks need and a pinned codeql job, every NuGet audit suppression
// carries a dated reason, no runtime is near end of life, and Ward's canary is
// alive. Each check is a pure function over fetched data that returns
// [kind, message] findings; main() only fetches and reports.
import { appendFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { requiredChecksFrom } from "./automerge.mjs";
import { escapeData, escapeMarkdown, oneLine } from "./log.mjs";
import { fetchFile, listRepos, retrying } from "./repo-hygiene.mjs";
import { detectStacks, ignored, loadStacks } from "./stacks.mjs";

export const WARD = "malinfossum/ward";
export const REQUIRED_USES = "malinfossum/ward/.github/workflows/ci.yml@v1";
export const SELF_USES = "./.github/workflows/ci.yml";
export const REQUIRED_CHECK = "ward / gate";

// The auto-merge job holds write access, so its ref is a full commit SHA that
// I move by hand; a tag or branch would let that code change under the repo.
const AUTOMERGE_PINNED =
  /^malinfossum\/ward\/\.github\/workflows\/dependabot-automerge\.yml@[0-9a-f]{40}$/;

// The codeql job holds security-events: write, so it is pinned the same way.
// Ward calls its own copy by ./ so a pull request tests the workflow it changes.
export const CODEQL_PINNED = /^malinfossum\/ward\/\.github\/workflows\/codeql\.yml@[0-9a-f]{40}$/;
export const SELF_CODEQL = "./.github/workflows/codeql.yml";

// Findings of these kinds are reported but never fail the run. canary-missing
// left this set with Plan 5: a 404 for canary.yml is a deleted or renamed
// canary now, and fails like a red one. exception: a module I turned off on
// purpose, listed in stacks.json with a dated reason.
export const WARN_KINDS = new Set(["uncovered", "exception", "token"]);

// Finding kinds an exception may defer, next to the module names: a joint repo
// waiting for the co-owner, or a repo kept off Ward on purpose.
const DEFERRABLE = ["caller", "ruleset", "baseline"];

// The modules a repo keeps off on purpose, from stacks.json. Repo names on
// GitHub are case-insensitive, so the lookup is too.
export function exceptionsFor(repo, stacks) {
  const wanted = repo.toLowerCase();
  const hit = Object.entries(stacks.exceptions ?? {}).find(
    ([name]) => name.toLowerCase() === wanted,
  );
  return hit ? hit[1] : {};
}

export const indentOf = (line) => line.match(/^\s*/)[0].length;
// The value of a YAML scalar on one line, its quotes, escapes and comment gone.
// JSON's escapes are the ones I write; any other stays as it is.
export function unquote(value) {
  const text = value.trim();
  if (text.startsWith("#")) return "";
  const double = text.match(/^"((?:[^"\\]|\\.)*)"(?:\s+#.*)?$/);
  if (double) {
    try {
      return JSON.parse(`"${double[1]}"`);
    } catch {
      return double[1];
    }
  }
  const single = text.match(/^'((?:[^']|'')*)'(?:\s+#.*)?$/);
  if (single) return single[1].replaceAll("''", "'");
  return text.replace(/\s+#.*$/, "");
}

// Reads the job that calls ci.yml out of a caller workflow: the ref it uses,
// its `with:` inputs, and the refs of the auto-merge and codeql jobs when there
// are. The file is small and written by me or the skill, so a line-based parse is
// enough. A caller too odd to parse reads as absent, never as a caller with
// wrong inputs: a `with:` before `uses:` or in flow style is such a caller,
// and "caller missing" is a better report than a false "input is empty". A
// block scalar input (`|` or `>`) is read: allowed-emails is newline
// separated by design, so a second address is usually written that way.
export function parseCaller(text) {
  const lines = text.split(/\r?\n/);
  const at = lines.findIndex((line) =>
    /^\s*uses:\s*(malinfossum\/ward\/|\.\/)\.github\/workflows\/ci\.yml/.test(line),
  );
  if (at === -1) return null;
  const uses = unquote(lines[at].replace(/^\s*uses:\s*/, ""));
  const indent = indentOf(lines[at]);
  const skippable = (line) => line.trim() === "" || /^\s*#/.test(line);
  // The job is the run of lines around `uses:` indented at least as far.
  const inJob = (line) => skippable(line) || indentOf(line) >= indent;
  let first = at;
  while (first > 0 && inJob(lines[first - 1])) first--;
  let last = at;
  while (last + 1 < lines.length && inJob(lines[last + 1])) last++;
  let withAt = -1;
  for (let i = first; i <= last; i++) {
    if (skippable(lines[i]) || indentOf(lines[i]) !== indent || !/^\s*with:/.test(lines[i])) {
      continue;
    }
    if (i < at || !/^\s*with:\s*(#.*)?$/.test(lines[i])) return null;
    withAt = i;
  }
  const inputs = {};
  if (withAt !== -1) {
    for (let i = withAt + 1; i < lines.length; i++) {
      const line = lines[i];
      if (skippable(line)) continue;
      if (indentOf(line) <= indent) break;
      const match = line.match(/^\s*([\w-]+):\s*(.*)$/);
      if (!match) continue;
      const header = match[2].trim();
      if (/^[|>]/.test(header)) {
        // The value is the more-indented lines that follow: folded with spaces
        // after `>`, kept line by line after `|`. A `#` inside one is text.
        const keyIndent = indentOf(line);
        const block = [];
        while (
          i + 1 < lines.length &&
          (lines[i + 1].trim() === "" || indentOf(lines[i + 1]) > keyIndent)
        ) {
          i++;
          block.push(lines[i].trim());
        }
        inputs[match[1]] = block.filter(Boolean).join(header.startsWith(">") ? " " : "\n");
        continue;
      }
      inputs[match[1]] = unquote(match[2]);
    }
  }
  const refOf = (pattern) => {
    const line = lines.find((l) => pattern.test(l));
    return line ? unquote(line.replace(/^\s*uses:\s*/, "")) : "";
  };
  const automerge = refOf(/^\s*uses:\s*\S*dependabot-automerge\.yml/);
  const codeql = refOf(/^\s*uses:\s*\S*\.github\/workflows\/codeql\.yml/);
  return { uses, inputs, automerge, codeql };
}

// self: the repo is Ward, which dogfoods ci.yml by local path. isPrivate: the
// repo is private, where CodeQL needs GitHub Advanced Security, so apply.mjs
// files leaves the codeql job out and a caller without one is as it should be.
export function checkCaller(text, { self, isPrivate = false }) {
  if (text == null) return [["caller", "No .github/workflows/ward.yml on the default branch."]];
  const caller = parseCaller(text);
  if (!caller)
    return [["caller", "ward.yml does not call malinfossum/ward/.github/workflows/ci.yml."]];
  const findings = [];
  if (!(caller.uses === REQUIRED_USES || (self && caller.uses === SELF_USES))) {
    findings.push(["caller", `The caller uses ${caller.uses}; it must be ${REQUIRED_USES}.`]);
  }
  if (caller.automerge && !AUTOMERGE_PINNED.test(caller.automerge)) {
    findings.push([
      "caller",
      `The automerge job uses ${caller.automerge}; it must be malinfossum/ward/.github/workflows/dependabot-automerge.yml at a full commit SHA.`,
    ]);
  }
  if (!caller.codeql) {
    if (!isPrivate) {
      findings.push(["caller", "ward.yml has no codeql job; run apply.mjs files to add it."]);
    }
  } else if (!(CODEQL_PINNED.test(caller.codeql) || (self && caller.codeql === SELF_CODEQL))) {
    findings.push([
      "caller",
      `The codeql job uses ${caller.codeql}; it must be malinfossum/ward/.github/workflows/codeql.yml at a full commit SHA.`,
    ]);
  }
  return findings;
}

const sample = (files) => files.slice(0, 3).join(", ");

// A caller input as the runner's working-directory reads it: `./web`, `web`,
// `web/` and `.//web//` are one directory, and `./` alone is the root. apply
// reads inputs the same way, so the two never disagree on a caller. A leading
// `/` is the runner's filesystem root, never the repo's, so it stays (and
// names nothing in the tree), and `..` stays too: the runner resolves it
// through folders the tree may not have.
export const bareDir = (value) => {
  const text = value || ".";
  const parts = text.split("/").filter((part) => part && part !== ".");
  if (text.startsWith("/")) return `/${parts.join("/")}`;
  return parts.join("/") || ".";
};

// The package.json a bareDir names, for apply and the audit alike.
export const manifestIn = (dir) =>
  dir === "." ? "package.json" : `${dir === "/" ? "" : dir}/package.json`;

// A module the repo's files need must be on, and an input that is on must
// point at something on the default branch. A merged PR that turned a module
// off or moved a project shows up here. inputs is null when there is no caller;
// then only uncovered stacks are reported, the caller finding covers the rest.
export function checkInputs(inputs, detected, paths, exceptions = {}) {
  const findings = [];
  const seen = new Set();
  for (const stack of detected) {
    if (stack.status !== "shipped") {
      findings.push([
        "uncovered",
        `${stack.name} files (${sample(stack.files)}) but no Ward module covers them yet.`,
      ]);
      continue;
    }
    seen.add(stack.name);
    const reason = exceptions[stack.name];
    const off = inputs && !(inputs[stack.input] ?? "");
    if (off && reason) {
      findings.push(["exception", `${stack.name} is off by exception: ${reason}`]);
    } else if (off) {
      findings.push([
        "inputs",
        `${stack.name} files (${sample(stack.files)}) but the caller's ${stack.input} input is empty.`,
      ]);
    } else if (reason && inputs) {
      findings.push([
        "exception",
        `A stale exception for ${stack.name}: the caller's ${stack.input} input is set; remove it from stacks.json.`,
      ]);
    }
  }
  for (const [module, reason] of Object.entries(exceptions)) {
    if (!seen.has(module) && !DEFERRABLE.includes(module)) {
      findings.push([
        "exception",
        `A stale exception for ${module}: no ${module} files are on the default branch (${reason}); remove it from stacks.json.`,
      ]);
    }
  }
  if (!inputs) return findings;
  const have = new Set(paths);
  const node = inputs.node ?? "";
  if (node) {
    const dir = bareDir(node);
    const manifest = manifestIn(dir);
    if (!have.has(manifest)) {
      findings.push([
        "inputs",
        `node points at ${node}, but ${manifest} is not on the default branch.`,
      ]);
    }
  }
  for (const key of ["dotnet", "powershell"]) {
    const value = inputs[key] ?? "";
    if (!value || bareDir(value) === ".") continue;
    const target = bareDir(value);
    const exists = have.has(target) || paths.some((path) => path.startsWith(`${target}/`));
    if (!exists) {
      findings.push(["inputs", `${key} points at ${value}, which is not on the default branch.`]);
    }
  }
  return findings;
}

// Each field is the API's answer, or null when the token could not read it
// (no admin read, which fetchRepoData decides once per repo, a 401/403, or
// anything but 200 for the branch rules). null is never a pass: a false green
// here would hide exactly what the audit exists to find, and an empty rule
// list in its place would be a false red. An unread setting is a token
// finding (a warning on an org without an admin token); unread branch rules
// are a read finding, which fails on every owner. unread
// is set when no admin token exists for the owner: then that one sentence,
// naming the missing secret, is the only token finding for its settings.
// privateReporting is also "n/a" on a private or archived repo, where there is
// nothing to check. Its read needs only Metadata (read), so on its own an
// unread value is GitHub not answering, not a token short of Administration.
export function checkBaseline({
  securityUpdates,
  alerts,
  analysis,
  codeScanning,
  privateReporting,
  rules,
  unread,
}) {
  const findings = [];
  const unreadable = [];
  if (alerts == null) unreadable.push("Dependabot alerts");
  else if (!alerts) findings.push(["baseline", "Dependabot alerts are off."]);
  if (securityUpdates == null) unreadable.push("Dependabot security updates");
  else if (!securityUpdates.enabled || securityUpdates.paused) {
    findings.push(["baseline", "Dependabot security updates are off or paused."]);
  }
  if (analysis == null) unreadable.push("secret scanning");
  else {
    if (analysis.secret_scanning?.status !== "enabled") {
      findings.push(["baseline", "Secret scanning is off."]);
    }
    if (analysis.secret_scanning_push_protection?.status !== "enabled") {
      findings.push(["baseline", "Push protection is off."]);
    }
  }
  if (privateReporting === false) {
    findings.push([
      "baseline",
      "Private vulnerability reporting is off; the security policy points reporters to it. Run apply.mjs settings.",
    ]);
  }
  if (codeScanning == null) unreadable.push("CodeQL default setup");
  else if (codeScanning.state === "configured") {
    // GitHub refuses the codeql job's uploads while default setup is on.
    findings.push([
      "baseline",
      "CodeQL default setup is on; it blocks the caller's codeql job. Run apply.mjs settings.",
    ]);
  }
  // The rules go through the read token, so the Administration sentence below
  // never covers them, not even when no admin token is set. Their kind is read,
  // not token: every owner has a read token, so an org without an admin one
  // must not soften this to a warning.
  if (rules == null) {
    findings.push([
      "read",
      "GitHub did not answer the branch rules read. It goes through the read token (GITHUB_TOKEN), not the admin one, so rerun before changing a token.",
    ]);
  } else {
    const types = new Set(rules.map((rule) => rule.type));
    if (!types.has("pull_request")) {
      findings.push(["ruleset", "The default branch does not require a pull request."]);
    }
    if (!types.has("non_fast_forward")) {
      findings.push(["ruleset", "The default branch does not block force pushes."]);
    }
    if (!types.has("deletion")) {
      findings.push(["ruleset", "The default branch does not block deletion."]);
    }
    if (!types.has("code_scanning")) {
      findings.push(["ruleset", "The default branch does not require code scanning results."]);
    }
    if (!requiredChecksFrom(rules).includes(REQUIRED_CHECK)) {
      findings.push([
        "ruleset",
        `The default branch does not require the "${REQUIRED_CHECK}" check.`,
      ]);
    }
  }
  if (unread) findings.push(["token", unread]);
  else {
    if (unreadable.length) {
      findings.push([
        "token",
        `The token cannot read: ${unreadable.join(", ")}. It needs Administration (read) on this repo.`,
      ]);
    }
    // Without admin read (analysis null) it was never requested, and the
    // sentence above already covers it.
    if (privateReporting == null && analysis != null) {
      findings.push([
        "token",
        "GitHub did not answer the private vulnerability reporting read. It needs only Metadata (read), so rerun before changing the token.",
      ]);
    }
  }
  return findings;
}

export const CANARY = "canary.yml";
export const MAX_AGE_DAYS = 8;
export const EOL_WINDOW_DAYS = 90;
// The node-version a caller gets when it sets none: ci.yml's default, which
// tools/workflows.test.mjs keeps in step with this line and Ward's own jobs.
export const NODE_DEFAULT = "26";

// Verified on endoflife.date on 2026-09-30. Add a line when a runtime ships.
// Retired runtimes stay listed, so they read as past end of life instead of
// "not in the table".
export const EOL = {
  dotnet: {
    "net5.0": "2022-05-10",
    "net6.0": "2024-11-12",
    "net7.0": "2024-05-14",
    "net8.0": "2026-11-10",
    "net9.0": "2026-11-10",
    "net10.0": "2028-11-14",
  },
  node: {
    16: "2023-09-11",
    18: "2025-04-30",
    20: "2026-04-30",
    22: "2027-04-30",
    24: "2028-04-30",
    26: "2029-04-30",
  },
};

const DATED = /\b\d{4}-\d{2}-\d{2}\b/;
const COMMENT = /<!--([\s\S]*?)-->/;

// The comment block that ends on the nearest non-blank line above `index`.
// Only a block that is comment from its first line to its last counts: a
// suppression with its own inline comment on the line above is not a reason
// for the next one.
function commentAbove(lines, index) {
  let end = index - 1;
  while (end >= 0 && lines[end].trim() === "") end--;
  if (end < 0 || !lines[end].trim().endsWith("-->")) return "";
  let start = end;
  while (start >= 0 && !lines[start].trim().startsWith("<!--")) {
    if (lines[start].includes("<!--")) return "";
    start--;
  }
  if (start < 0) return "";
  // The block is known to open with `<!--` and close with `-->`, so the
  // markers come off by position. A regex strip here reads to CodeQL as an
  // HTML sanitizer, which this is not: the text is a reason string, never
  // rendered.
  const block = lines
    .slice(start, end + 1)
    .join(" ")
    .trim();
  return block.slice(4, -3).replace(/\s+/g, " ").trim();
}

// Every <NuGetAuditSuppress> outside a comment, with the reason beside it: a
// comment on the same line, or the comment block directly above. The template
// shows an example inside a comment, which must not count, so matching runs on
// a copy with comment contents blanked (line structure kept).
export function findSuppressions(files) {
  const found = [];
  for (const [file, text] of Object.entries(files)) {
    const lines = text.split(/\r?\n/);
    const blanked = text
      .replace(/<!--[\s\S]*?-->/g, (comment) => comment.replace(/[^\n]/g, " "))
      .split(/\r?\n/);
    blanked.forEach((line, i) => {
      const match = line.match(/<NuGetAuditSuppress\s+Include="([^"]+)"/);
      if (!match) return;
      const inline = lines[i].match(COMMENT);
      const reason = inline ? inline[1].replace(/\s+/g, " ").trim() : commentAbove(lines, i);
      found.push({ file, advisory: match[1], reason, dated: DATED.test(reason) });
    });
  }
  return found;
}

export function checkSuppressions(suppressions) {
  return suppressions
    .filter((s) => !s.dated)
    .map((s) => ["suppression", `${s.file}: ${s.advisory} has no dated reason (YYYY-MM-DD).`]);
}

export function targetFrameworks(files) {
  const found = [];
  for (const [file, text] of Object.entries(files)) {
    for (const match of text.matchAll(/<TargetFrameworks?>([^<]+)<\/TargetFrameworks?>/g)) {
      for (const tfm of match[1].split(";")) {
        if (tfm.trim()) found.push({ file, tfm: tfm.trim() });
      }
    }
  }
  return found;
}

const DAY = 86_400_000;
const daysUntil = (date, today) => Math.round((Date.parse(date) - Date.parse(today)) / DAY);

function eolFinding(label, eol, today) {
  const days = daysUntil(eol, today);
  if (days > EOL_WINDOW_DAYS) return null;
  return ["runtime", `${label} ${days < 0 ? "reached" : "reaches"} end of life on ${eol}.`];
}

// frameworks from targetFrameworks(); nodeVersion is the caller's node-version
// input ("" when the node module is off). Only netX.Y runtimes are dated;
// netstandard and .NET Framework monikers are skipped. An OS suffix
// (net10.0-windows) is the same runtime.
export function checkRuntimes({ frameworks, nodeVersion, today }) {
  const findings = [];
  const seen = new Set();
  for (const { file, tfm } of frameworks) {
    const runtime = tfm.split("-")[0];
    if (!/^net\d+\.\d+$/.test(runtime) || seen.has(`${file}:${runtime}`)) continue;
    seen.add(`${file}:${runtime}`);
    const eol = EOL.dotnet[runtime];
    if (!eol) {
      findings.push([
        "runtime",
        `${file}: ${runtime} is not in the EOL table; add it to tools/repo-audit.mjs.`,
      ]);
      continue;
    }
    const finding = eolFinding(`${file}: ${runtime}`, eol, today);
    if (finding) findings.push(finding);
  }
  if (nodeVersion) {
    const major = nodeVersion.match(/^v?(\d+)/)?.[1] ?? "";
    const eol = EOL.node[major];
    if (!eol) {
      findings.push([
        "runtime",
        `node-version ${nodeVersion} is not in the EOL table; add it to tools/repo-audit.mjs.`,
      ]);
    } else {
      const finding = eolFinding(`Node ${major}`, eol, today);
      if (finding) findings.push(finding);
    }
  }
  return findings;
}

// What is wrong with the latest completed run of one of Ward's own workflows:
// never ran, ended red, or older than MAX_AGE_DAYS, which is what a schedule
// GitHub turned off looks like. runs is the workflow-runs response for
// per_page=1&status=completed. requireSuccess false checks liveness only: the
// canary asks this about the audit, and a red audit has already failed and
// emailed on its own, so reporting it twice would only add a red canary. A
// date that does not parse reads as stale, never as fresh.
export function lastRunProblem(workflow, runs, now, { requireSuccess = true } = {}) {
  const run = runs?.workflow_runs?.[0];
  if (!run) return `${workflow} has never completed a run.`;
  if (requireSuccess && run.conclusion !== "success") {
    return `The latest ${workflow} run ended ${run.conclusion}: ${run.html_url}`;
  }
  const days = Math.floor((Date.parse(now) - Date.parse(run.updated_at)) / DAY);
  if (Number.isNaN(days)) {
    return `The latest ${workflow} run has no readable date (${run.updated_at}); GitHub may have disabled the schedule.`;
  }
  if (!(days <= MAX_AGE_DAYS)) {
    return `The latest ${workflow} run is ${days} days old (${run.updated_at}); GitHub may have disabled the schedule.`;
  }
  return null;
}

// runs: null when the API answers 404 for canary.yml, else the workflow-runs
// response for the latest completed run. A missing canary fails like a red
// one: it exists since Plan 5, so a 404 means it was deleted or renamed.
export function checkCanary(runs, now) {
  if (runs === null) return [["canary", `No ${CANARY} in ${WARD}.`]];
  const problem = lastRunProblem(CANARY, runs, now);
  return problem ? [["canary", problem]] : [];
}

// One repo, all checks. tree: blob paths on the default branch; caller: the
// text of .github/workflows/ward.yml or null; files: Directory.Build.props and
// .csproj texts by path; baseline: see checkBaseline; self: the repo is Ward;
// isPrivate: see checkCaller; repo: full name, for the exception lookup.
export function auditRepo(
  { repo = "", tree, caller, files, baseline, self, isPrivate = false },
  { stacks, today },
) {
  const exceptions = exceptionsFor(repo, stacks);
  const findings = [...checkBaseline(baseline), ...checkCaller(caller, { self, isPrivate })];
  const parsed = caller == null ? null : parseCaller(caller);
  const inputs = parsed?.inputs ?? null;
  findings.push(...checkInputs(inputs, detectStacks(tree, stacks), tree, exceptions));
  const suppressions = findSuppressions(files);
  findings.push(...checkSuppressions(suppressions));
  const nodeVersion = inputs?.node ? inputs["node-version"] || NODE_DEFAULT : "";
  findings.push(...checkRuntimes({ frameworks: targetFrameworks(files), nodeVersion, today }));
  // A joint repo can defer a whole kind until the co-owner agrees, and a repo
  // kept off Ward on purpose defers it for good; the weekly warning keeps it
  // visible and dated either way. The branch rules read feeds only ruleset
  // findings, so a ruleset deferral covers it failing too.
  const deferred = findings.map(([kind, message]) => {
    const key = kind === "read" ? "ruleset" : kind;
    return DEFERRABLE.includes(key) && exceptions[key]
      ? ["exception", `${kind} finding deferred by exception: ${message} (${exceptions[key]})`]
      : [kind, message];
  });
  // A deferral with nothing left to defer is stale, or a later regression of
  // that kind would stay a warning for good. Unread settings give a token
  // finding, never a baseline one, so the baseline key is not judged then:
  // neither with no admin token nor with one setting unread. Unread branch
  // rules leave the ruleset key unjudged the same way.
  const SETTINGS_FIELDS = [
    "alerts",
    "securityUpdates",
    "analysis",
    "codeScanning",
    "privateReporting",
  ];
  const unknown =
    baseline?.unread || (baseline && SETTINGS_FIELDS.some((k) => baseline[k] == null));
  for (const kind of DEFERRABLE) {
    if (!exceptions[kind] || findings.some(([found]) => found === kind)) continue;
    if (kind === "baseline" && unknown) continue;
    if (kind === "ruleset" && baseline?.rules == null) continue;
    deferred.push([
      "exception",
      `A stale deferral for ${kind}: nothing to defer; remove it from stacks.json.`,
    ]);
  }
  return { findings: deferred, suppressions };
}

const API = "https://api.github.com";

const auditKey = (owner) => `AUDIT_TOKEN_${owner.toUpperCase().replaceAll("-", "_")}`;
const isMine = (owner) => owner.toLowerCase() === WARD.split("/")[0];

// The secret that holds the admin token for an owner, named when it is missing.
const adminSecret = (owner) => (isMine(owner) ? "WARD_AUDIT_TOKEN" : auditKey(owner));

// The admin token for an owner, or "" when there is none. A fine-grained token
// is scoped to one resource owner, so an org gets its settings read only
// through its own AUDIT_TOKEN_<OWNER>, and WARD_AUDIT_TOKEN covers my own
// repos. Never the Actions token: without an admin token the settings are not
// read at all, and the finding names the missing secret. Everything else the
// audit reads is public and goes through the Actions token, so the admin token
// needs Administration (read) and nothing else: if it leaks, it can read
// settings, never code.
export function tokenFor(owner, env) {
  return env[auditKey(owner)] || (isMine(owner) ? env.WARD_AUDIT_TOKEN : "") || "";
}

// Where admin read is promised (my own repos, and an org with its own token),
// a token finding is a failure: a missing or expired token must not turn the
// settings checks into a silent pass. Another org without a token keeps the
// warning.
export function expectsAdminRead(owner, env) {
  return isMine(owner) || Boolean(env[auditKey(owner)]);
}

// The warning set for one owner: WARN_KINDS, minus token where admin read is
// promised, plus the kinds --warn-kinds names for this run. ruleset brings
// read along: the rules read feeds only ruleset findings, as with a deferral.
export function warnKindsFor(owner, env, extra = []) {
  const kinds = new Set([...WARN_KINDS, ...extra]);
  if (kinds.has("ruleset")) kinds.add("read");
  if (expectsAdminRead(owner, env)) kinds.delete("token");
  return kinds;
}

// The API's "message" in an error body, or "" when there is none.
function messageOf(text) {
  try {
    return JSON.parse(text)?.message ?? "";
  } catch {
    return "";
  }
}

// Status plus parsed body. 401, 403 and 404 come back as a status with a null
// body, because for the settings endpoints they mean "cannot read" or "off",
// which the checks decide; the API's message rides along, since one 403 is an
// answer rather than a refusal (see fetchRepoData). Anything else 4xx or 5xx is
// a real failure. A method and a JSON body are what apply.mjs needs to change a
// setting; a write answers with its status, so the caller checks for a 2xx
// before it says done. A read retries a transient 5xx (see retrying); a write
// does not, since a repeated write could apply twice.
// answers names more statuses that come back like a 404, for a caller that
// reads one as an answer (an empty repo's tree is a 409).
export async function request(
  path,
  token,
  { method = "GET", body, retryDelayMs = 1000, answers = [] } = {},
) {
  const send = () =>
    fetch(`${API}${path}`, {
      method,
      headers: {
        Accept: "application/vnd.github+json",
        "User-Agent": "ward-repo-audit",
        "X-GitHub-Api-Version": "2022-11-28",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  const res = method === "GET" ? await retrying(send, retryDelayMs) : await send();
  const silent = res.status === 204 || [401, 403, 404, ...answers].includes(res.status);
  if (res.status >= 400 && !silent) {
    // The API says why (a validation message on a 422); the first line of it
    // is the difference between a rerun and a search.
    const detail = (await res.text().catch(() => "")).slice(0, 200);
    throw new Error(`GitHub API ${res.status} on ${path}${detail ? `: ${detail}` : ""}`);
  }
  if (res.status === 204) return { status: 204, body: null };
  if (silent) {
    const text = await res.text().catch(() => "");
    return { status: res.status, body: null, message: messageOf(text) };
  }
  if (method === "GET") return { status: res.status, body: await res.json() };
  // A write may answer 2xx with no body at all.
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

const PROPS_OR_PROJECT = /(^|\/)(Directory\.Build\.props|[^/]+\.csproj)$/;
const CODE_SCANNING_OFF = /code scanning is not enabled/i;

// admin: the token for the settings endpoints, "" when the owner has none;
// read: the token for the public reads (tree, caller, project files, branch
// rules). stacks supplies the ignore prefixes, the same ones stack detection
// skips.
//
// Admin readability is decided once: meta.security_and_analysis is present
// only when the token that fetched meta has admin access, and main fetches
// meta with the admin token. Without it every settings field is null
// (unreadable, or "n/a" for private reporting on a private or archived repo)
// and the settings endpoints are not called, because their 404 would be
// ambiguous. With it, a 404 on either Dependabot endpoint means off.
// Dependabot alerts and security updates, read with an admin token. A 404 on
// either means off; any other failure is null (unread).
export async function readDependabot(repo, admin) {
  const [updates, alerts] = await Promise.all([
    request(`/repos/${repo}/automated-security-fixes`, admin),
    request(`/repos/${repo}/vulnerability-alerts`, admin),
  ]);
  return {
    securityUpdates:
      updates.status === 404
        ? { enabled: false, paused: false }
        : updates.status === 200
          ? updates.body
          : null,
    alerts: alerts.status === 204 ? true : alerts.status === 404 ? false : null,
  };
}

// Private vulnerability reporting, read with the admin token like the other
// settings. 200 carries { enabled }. Anything else is null (unread): a 401, 403
// or 404, and also a 422 or a 5xx that survives the retries, which request
// throws. Only meta decides n/a, so a 422 on a repo meta calls public is a
// token finding, never a silent pass, and it never sinks the repo's other checks.
export async function readPrivateReporting(repo, admin) {
  try {
    const res = await request(`/repos/${repo}/private-vulnerability-reporting`, admin);
    return res.status === 200 && typeof res.body?.enabled === "boolean" ? res.body.enabled : null;
  } catch {
    return null;
  }
}

const EMPTY_REPO = /repository is empty/i;

// emptyOk: apply's commands read a repo with no commits yet, whose tree
// answers 409 "Git Repository is empty.", as a repo with no files, since a
// setting or a ruleset needs none. The audit does not pass it: a tree on a
// public repo answers without a token, so there anything but 200 is a real
// failure (a rate limit, or a repo with no commits yet), never "no files".
export async function fetchRepoData(meta, { admin, read, stacks = loadStacks(), emptyOk = false }) {
  const repo = meta.full_name;
  const branch = encodeURIComponent(meta.default_branch);
  const tree = await request(`/repos/${repo}/git/trees/${branch}?recursive=1`, read, {
    answers: [409],
  });
  const empty = emptyOk && tree.status === 409 && EMPTY_REPO.test(tree.message ?? "");
  if (!empty && tree.status !== 200) {
    const why = tree.message ? `: ${tree.message}` : "";
    throw new Error(`GitHub API ${tree.status} on the tree of ${repo}${why}`);
  }
  if (tree.body?.truncated) {
    console.log(
      `::warning::${escapeData(`${repo}: the tree is truncated, stack detection may miss files`)}`,
    );
  }
  const paths = empty ? [] : tree.body.tree.filter((e) => e.type === "blob").map((e) => e.path);
  const caller = empty ? null : await fetchFile(repo, ".github/workflows/ward.yml", read);
  const files = {};
  for (const path of paths.filter((p) => PROPS_OR_PROJECT.test(p) && !ignored(p, stacks.ignore))) {
    const text = await fetchFile(repo, path, read);
    if (text) files[path] = text;
  }
  const readable = (res) => (res.status === 200 ? res.body : null);
  const rules = readable(await request(`/repos/${repo}/rules/branches/${branch}`, read));
  // GitHub offers private reporting on public repos only, and an archived
  // repo is read-only: on either it is n/a, never read and never a finding.
  const reporting = meta.private !== true && meta.archived !== true;
  let settings = {
    securityUpdates: null,
    alerts: null,
    analysis: null,
    codeScanning: null,
    privateReporting: reporting ? null : "n/a",
  };
  if (admin && meta.security_and_analysis != null) {
    const [dependabot, codeScanning, privateReporting] = await Promise.all([
      readDependabot(repo, admin),
      request(`/repos/${repo}/code-scanning/default-setup`, admin),
      reporting ? readPrivateReporting(repo, admin) : "n/a",
    ]);
    settings = {
      ...dependabot,
      privateReporting,
      analysis: meta.security_and_analysis,
      // An archived repo answers 403 "Code scanning is not enabled" here. That
      // is default setup off, not a token the audit cannot trust.
      codeScanning:
        codeScanning.status === 403 && CODE_SCANNING_OFF.test(codeScanning.message)
          ? { state: "not-configured" }
          : readable(codeScanning),
    };
  }
  const unread = admin
    ? {}
    : {
        unread: `${adminSecret(repo.split("/")[0])} is not set, so the settings of ${repo} were not read.`,
      };
  return {
    repo,
    self: repo === WARD,
    empty,
    isPrivate: meta.private === true,
    tree: paths,
    caller,
    files,
    baseline: { ...settings, rules, ...unread },
  };
}

// The canary runs endpoint answers 404 when canary.yml is gone, and 401 or 403
// when the token cannot read it. Only the 404 means "no canary": a token that
// cannot read must never look like a missing workflow.
export function canaryFindings(status, body, now) {
  if (status === 401 || status === 403) {
    return [["token", `Cannot read canary runs on ${WARD} (HTTP ${status}).`]];
  }
  return checkCanary(status === 404 ? null : body, now);
}

// The suppression reason is free text from a public file and the audit log is
// public too, so an email address in it never reaches the summary.
export const redactEmails = (text) => text.replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "[redacted]");

// A plain web address stays a link; every other cell is text from a repo.
const cell = (text) => (/^https:\/\/[\w./-]+$/.test(text) ? text : escapeMarkdown(oneLine(text)));

export const suppressionRow = (s) =>
  `| ${s.repo} | ${cell(s.file)} | ${cell(s.advisory)} | ${cell(redactEmails(s.reason || "(none)"))} |\n`;

// level: "error" fails the job (strict), "warning" never does, "" prints
// plainly (archived repos). warnKinds stay warnings in every mode.
export function report(name, findings, level, warnKinds = WARN_KINDS) {
  if (!findings.length) {
    console.log(`OK    ${name}`);
    return "";
  }
  console.log(`AUDIT ${name}: ${findings.length} finding(s)`);
  const lines = [`### ${name}`, ""];
  for (const [kind, message] of findings) {
    const shown = level && warnKinds.has(kind) ? "warning" : level;
    const flat = oneLine(message);
    console.log(
      shown ? `::${shown}::${escapeData(`${name} [${kind}] ${message}`)}` : `  [${kind}] ${flat}`,
    );
    lines.push(`- **${kind}**: ${escapeMarkdown(flat)}`);
  }
  lines.push("");
  return lines.join("\n");
}

export const hardCount = (findings, warnKinds = WARN_KINDS) =>
  findings.filter(([kind]) => !warnKinds.has(kind)).length;

// One API failure is a finding where it happened, never the end of the run:
// "GitHub API 502 on ..." reads as "HTTP 502", a network failure as itself.
const httpDetail = (error) => {
  const status = error.message.match(/^GitHub API (\d+)/)?.[1];
  return status ? `HTTP ${status}` : error.message;
};

// The whole sweep. Returns the summary and the count of hard findings; main
// writes the one and turns the other into the exit code, so a test can run the
// sweep against a stubbed fetch without touching the process.
export async function runAudit(argv, env) {
  const arg = (flag, fallback = "") => {
    const i = argv.indexOf(flag);
    return i === -1 ? fallback : argv[i + 1];
  };
  const owners = arg("--owner", "malinfossum")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);
  const includeArchived = argv.includes("--include-archived");
  const strict = arg("--mode", "warn") === "strict";
  const level = strict ? "error" : "warning";
  // Kinds demoted to warnings for this run, if any.
  const extraWarn = arg("--warn-kinds", "")
    .split(",")
    .map((kind) => kind.trim())
    .filter(Boolean);
  // Public reads: the Actions token in CI, `gh auth token` locally.
  const read = env.GITHUB_TOKEN || "";
  const stacks = loadStacks();
  const today = new Date().toISOString().slice(0, 10);

  let summary = "";
  let archivedSummary = "";
  let failures = 0;
  const suppressions = [];
  for (const owner of owners) {
    const admin = tokenFor(owner, env);
    const warnKinds = warnKindsFor(owner, env, extraWarn);
    let listedRepos;
    try {
      listedRepos = await listRepos([owner], read);
    } catch (error) {
      const findings = [["error", `${owner}: could not list repos (${httpDetail(error)})`]];
      summary += report(owner, findings, level, warnKinds);
      failures += 1;
      continue;
    }
    for (const listed of listedRepos) {
      if (listed.archived && !includeArchived) continue;
      // One repo's API error is that repo's finding, so the others still
      // report and the summary survives; the run still fails on it, unless
      // the repo is archived.
      try {
        // The list omits security_and_analysis; the single-repo call has it
        // when the token has admin read, which is how fetchRepoData tells.
        // Without an admin token the read token fetches it instead.
        const meta = (await request(`/repos/${listed.full_name}`, admin || read)).body ?? listed;
        const data = await fetchRepoData(meta, { admin, read, stacks });
        const result = auditRepo(data, { stacks, today });
        suppressions.push(...result.suppressions.map((s) => ({ repo: meta.full_name, ...s })));
        // Archived repos are read-only on GitHub: reported, never failing.
        if (meta.archived) {
          archivedSummary += report(`${meta.full_name} (archived)`, result.findings, "");
        } else {
          summary += report(meta.full_name, result.findings, level, warnKinds);
          failures += hardCount(result.findings, warnKinds);
        }
      } catch (error) {
        const findings = [["error", error.message]];
        if (listed.archived) {
          // Archived repos never fail the run, not even when they cannot be read.
          archivedSummary += report(`${listed.full_name} (archived)`, findings, "warning");
        } else {
          summary += report(listed.full_name, findings, level, warnKinds);
          failures += 1;
        }
      }
    }
  }

  let canaryResult;
  try {
    const canary = await request(
      `/repos/${WARD}/actions/workflows/${CANARY}/runs?per_page=1&status=completed`,
      read,
    );
    canaryResult = canaryFindings(canary.status, canary.body, new Date().toISOString());
  } catch (error) {
    canaryResult = [["error", `Cannot read canary runs on ${WARD}: ${error.message}`]];
  }
  // Ward is my own repo: a canary I cannot read fails the run, and --warn-kinds
  // never softens it.
  const ownWarn = warnKindsFor(WARD.split("/")[0], env);
  summary += report(`${WARD} canary`, canaryResult, level, ownWarn);
  failures += hardCount(canaryResult, ownWarn);

  if (suppressions.length) {
    summary +=
      "### NuGet audit suppressions\n\n| Repo | File | Advisory | Reason |\n|---|---|---|---|\n";
    for (const s of suppressions) summary += suppressionRow(s);
    summary += "\n";
  }
  if (archivedSummary) {
    summary += `\n<details><summary>Archived repos (read-only, unarchive to fix)</summary>\n\n${archivedSummary}</details>\n`;
  }
  return { summary, failures, strict };
}

async function main(argv) {
  const env = process.env;
  const { summary, failures, strict } = await runAudit(argv, env);
  if (env.GITHUB_STEP_SUMMARY && summary) {
    appendFileSync(env.GITHUB_STEP_SUMMARY, `## Repo audit\n\n${summary}`);
  }
  console.log(failures ? `${failures} finding(s).` : "No findings.");
  process.exitCode = failures && strict ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch((error) => {
    console.log(`::error::${escapeData(error.message)}`);
    process.exitCode = 1;
  });
}
