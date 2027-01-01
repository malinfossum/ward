// Applies the Ward standard to one repo: the files it carries (the caller,
// the Dependabot config, Directory.Build.props, the npm scripts the node
// contract needs) and the settings GitHub holds for it (Dependabot, secret
// scanning, merged branches deleted, CodeQL default setup off once the
// caller's codeql job takes over, the ruleset on the default branch,
// auto-merge). Every command prints what
// it would do and changes nothing until --apply. The ward skill in loadout
// drives it; by hand: node tools/apply.mjs <command>.
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, posix, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { requiredChecksFrom } from "./automerge.mjs";
import { languagesFor, trackedFiles } from "./codeql-languages.mjs";
import { git } from "./git.mjs";
import { BOM, parseJson } from "./json.mjs";
import { planSteps } from "./node-contract.mjs";
import {
  bareDir,
  CODEQL_PINNED,
  exceptionsFor,
  fetchRepoData,
  indentOf,
  manifestIn,
  parseCaller,
  REQUIRED_CHECK,
  readDependabot,
  request,
  SELF_CODEQL,
  unquote,
  WARD,
} from "./repo-audit.mjs";
import { detectStacks, ignored, loadStacks } from "./stacks.mjs";
import { newestRelease, WARD_PINS } from "./template-pins.mjs";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
export const CALLER = ".github/workflows/ward.yml";
export const DEPENDABOT = ".github/dependabot.yml";
export const PROPS = "Directory.Build.props";
const DEFAULTS = {
  node: "",
  dotnet: "",
  "dotnet-os": "ubuntu-latest",
  "dotnet-ef-project": "",
  "dotnet-ef-startup-project": "",
  powershell: "",
};

const depth = (path) => path.split("/").length;
export const dirOf = (path) => (path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : ".");

// The deepest directory that holds every one of the files: Pester finds the
// tests below it, so tests spread over two folders need no choice from me.
export function commonDir(paths) {
  if (!paths.length) return "";
  const dirs = paths.map((path) => (path.includes("/") ? dirOf(path).split("/") : []));
  const common = [];
  while (
    dirs.every((dir) => common.length < dir.length && dir[common.length] === dirs[0][common.length])
  ) {
    common.push(dirs[0][common.length]);
  }
  return common.join("/") || ".";
}
const asDirectory = (dir) => (dir === "." ? "/" : `/${dir}`);

// Any EF Core package except Design and Tools, which only the tooling needs.
const EF_PACKAGE = /Microsoft\.EntityFrameworkCore(?:\.(?!(?:Design|Tools)\b)[\w.]+)?(?![\w.])/;
const EF_DESIGN = /Microsoft\.EntityFrameworkCore\.Design(?![\w.])/;

// The shallowest of the candidates; a tie is a stop, because the choice is
// then mine, not the script's. inputs names the caller inputs the tie leaves
// unset, the one the choice is for first, so an existing caller that already
// sets it can settle the stop.
function pickOne(paths, what, module, inputs, stops) {
  if (paths.length === 0) return "";
  const top = Math.min(...paths.map(depth));
  const shallowest = paths.filter((path) => depth(path) === top);
  if (shallowest.length === 1) return shallowest[0];
  const text = `More than one ${what} at the same depth (${shallowest.join(", ")}); set that input yourself.`;
  stops.push({ module, inputs, text });
  return "";
}

const EF_INPUTS = ["dotnet-ef-project", "dotnet-ef-startup-project"];

// The caller inputs and the Dependabot blocks a tree needs. paths are
// repo-relative with forward slashes; csproj holds the text of every .csproj
// in paths, by path. A planned stack is reported as uncovered, never guessed.
// Each stop names the module (node or dotnet) whose choice it blocks and the
// inputs it leaves unset.
export function planInputs(paths, csproj, stacks) {
  const stops = [];
  const kept = paths.filter((path) => !ignored(path, stacks.ignore));
  const detected = detectStacks(kept, stacks);
  const filesOf = (name) => detected.find((stack) => stack.name === name)?.files ?? [];
  const uncovered = detected.filter((stack) => stack.status !== "shipped").map((s) => s.name);

  const manifests = filesOf("node");
  const manifest = pickOne(manifests, "package.json", "node", ["node"], stops);
  const solutions = filesOf("dotnet").filter((path) => /\.slnx?$/.test(path));
  const projects = filesOf("dotnet").filter((path) => path.endsWith(".csproj"));
  const dotnet = solutions.length
    ? pickOne(solutions, "solution file", "dotnet", ["dotnet"], stops)
    : pickOne(projects, "project file with no solution above it", "dotnet", ["dotnet"], stops);
  const text = (path) => csproj[path] ?? "";
  const wpf = projects.some((path) => /<UseWPF>\s*true\s*<\/UseWPF>/i.test(text(path)));

  // The project with the DbContext packages is the EF project; the one with
  // Design is the startup project when it is a different project. A repo with
  // only a Design reference has one project doing both jobs, so a tie there
  // leaves both inputs unset; beside an EF project it only leaves the startup.
  const withEf = projects.filter((path) => EF_PACKAGE.test(text(path)));
  const withDesign = projects.filter((path) => EF_DESIGN.test(text(path)));
  const efPick = pickOne(
    withEf,
    "project referencing Microsoft.EntityFrameworkCore",
    "dotnet",
    EF_INPUTS,
    stops,
  );
  const designPick = pickOne(
    withDesign,
    "project referencing Microsoft.EntityFrameworkCore.Design",
    "dotnet",
    withEf.length ? ["dotnet-ef-startup-project"] : EF_INPUTS,
    stops,
  );
  const ef = withEf.length ? efPick : designPick;
  const startup = ef && designPick && designPick !== ef ? designPick : "";

  const inputs = {
    node: manifest ? dirOf(manifest) : "",
    dotnet,
    "dotnet-os": wpf ? "windows-latest" : "ubuntu-latest",
    "dotnet-ef-project": ef ? dirOf(ef) : "",
    "dotnet-ef-startup-project": startup ? dirOf(startup) : "",
    powershell: commonDir(filesOf("powershell")),
  };
  const ecosystems = [{ ecosystem: "github-actions", directory: "/" }];
  for (const path of manifests) {
    ecosystems.push({ ecosystem: "npm", directory: asDirectory(dirOf(path)) });
  }
  // Dependabot looks only in the directory a block names, so the nuget block
  // sits beside the solution and a nested global.json, Dockerfile or
  // pyproject.toml gets a block of its own (varde keeps global.json under api/).
  const dirs = (files) => [...new Set(files.map((path) => dirOf(path)))];
  if (dotnet) ecosystems.push({ ecosystem: "nuget", directory: asDirectory(dirOf(dotnet)) });
  for (const dir of dirs(kept.filter((path) => /(^|\/)global\.json$/.test(path)))) {
    ecosystems.push({ ecosystem: "dotnet-sdk", directory: asDirectory(dir) });
  }
  for (const [stack, ecosystem] of [
    ["docker", "docker"],
    ["python", "pip"],
  ]) {
    for (const dir of dirs(filesOf(stack))) {
      ecosystems.push({ ecosystem, directory: asDirectory(dir) });
    }
  }
  return { inputs, ecosystems, uncovered, stops };
}

// A name as YAML reads it back: as it is when nothing in it means something to
// YAML, else double-quoted, where JSON's escapes are YAML's too.
const yamlText = (text) => (/^[\w./-]+$/.test(text) ? text : JSON.stringify(text));

// Fills the template's input lines. A quoted template value stays quoted, a
// bare one stays bare, and the comment keeps its column when the value fits.
export function renderCaller(template, inputs) {
  return template
    .split("\n")
    .map((line) => {
      const m = line.match(/^(\s+)([\w-]+):\s*("[^"]*"|[^\s#]*)\s*(#.*)?$/);
      if (!m || !Object.hasOwn(inputs, m[2])) return line;
      const quoted = m[3].startsWith('"');
      const value = quoted ? JSON.stringify(inputs[m[2]]) : yamlText(inputs[m[2]]);
      const head = `${m[1]}${m[2]}: ${value}`;
      if (!m[4]) return head;
      return head.padEnd(Math.max(line.indexOf("#"), head.length + 1)) + m[4];
    })
    .join("\n");
}

// Keeps the template's header and one block per ecosystem entry, with its
// directory set; the comment lines above a block travel with it.
export function renderDependabot(template, ecosystems) {
  const [header, body] = template.split("updates:\n");
  const blocks = [];
  let current = null;
  let comments = [];
  for (const line of body.split("\n")) {
    const start = line.match(/^ {2}- package-ecosystem: (\S+)/);
    if (start) {
      current = { ecosystem: start[1], lines: [...comments, line] };
      comments = [];
      blocks.push(current);
    } else if (line.trim() === "") {
      current = null;
      comments = [];
    } else if (current) {
      current.lines.push(line);
    } else {
      comments.push(line);
    }
  }
  const chosen = ecosystems.flatMap(({ ecosystem, directory }) => {
    const block = blocks.find((b) => b.ecosystem === ecosystem);
    if (!block) return [];
    const lines = block.lines.map((l) =>
      l.replace(/^( {4}directory: ).*$/, (_, key) => key + yamlText(directory)),
    );
    return [lines.join("\n")];
  });
  const intro = header.replace(
    /^# Ward baseline\..*$/m,
    "# Ward baseline, written by the ward skill from the stacks in this repo.",
  );
  return `${intro}updates:\n${chosen.join("\n\n")}\n`;
}

// The caller pins Ward's workflows to a commit. Dependabot follows a pin that
// sits on a release tag from tag to tag, and auto-merge trusts only those, but
// a pin on any other commit tracks main. The template cannot name its own
// release commit, so it pins the newest release that exists when it changes,
// and a clone at a release pins to that release's commit instead, with the
// release's name as the version comment Dependabot reads and rewrites. The
// pins check holds the template to `@<sha> # vX.Y.Z`; a pin in any other shape
// moves its SHA only and keeps whatever follows it.
export function pinToRelease(template, release) {
  if (!release) return template;
  return template.replace(WARD_PINS, (pin, _file, sha, comment) => {
    const moved = pin.replace(sha, release.sha);
    if (!/^v\d+\.\d+\.\d+$/.test(comment ?? "")) return moved;
    return moved.replace(/#[ \t]*\S+$/, `# ${release.tag}`);
  });
}

// HEAD's commit and its vX.Y.Z tag when one points at it, else null. The
// floating v1 alone is not a release: it can sit on a commit no vX.Y.Z names,
// and Dependabot and auto-merge trust only pins on vX.Y.Z commits. A shallow
// clone at v1 still gets the vX.Y.Z tag, because git follows tags on HEAD.
// for-each-ref prints one tag per line whatever column or sort config is set,
// and lstrip=2 prints the bare tag name even where a branch shares it. A root
// that is not the top of its own work tree (Ward unpacked inside another repo)
// would read that repo's HEAD, so it is no release either; git() drops the
// GIT_DIR a hook exports, which would make any folder read as that top.
export function releaseCommit(root) {
  const prefix = git(root, ["rev-parse", "--show-prefix"]);
  if (prefix.status !== 0 || prefix.stdout.trim() !== "") return null;
  const tags = git(root, [
    "for-each-ref",
    "--points-at",
    "HEAD",
    "--format=%(refname:lstrip=2)",
    "refs/tags/v*",
  ]);
  if (tags.status !== 0) return null;
  const tag = newestRelease(tags.stdout.split(/\r?\n/));
  if (!tag) return null;
  const head = git(root, ["rev-parse", "HEAD^{commit}"]);
  return head.status === 0 ? { sha: head.stdout.trim(), tag } : null;
}

export function readTemplates(root = ROOT) {
  const caller = readFileSync(join(root, "templates", "ward.yml"), "utf8");
  return {
    caller: pinToRelease(caller, releaseCommit(root)),
    dependabot: readFileSync(join(root, "templates", "dependabot.yml"), "utf8"),
    props: readFileSync(join(root, "templates", PROPS)),
    ruleset: JSON.parse(readFileSync(join(root, "templates", "ruleset.json"), "utf8")),
  };
}

// Inside a git work tree, the files git knows or would add (tracked, plus
// untracked that .gitignore does not hide), so an ignored .claude/worktrees
// copy or build output never counts. A plain directory is walked instead.
function gitFiles(dir) {
  if (git(dir, ["rev-parse", "--is-inside-work-tree"]).status !== 0) return null;
  const listed = git(dir, ["ls-files", "--cached", "--others", "--exclude-standard", "-z"]);
  if (listed.status !== 0) return null;
  return [...new Set(listed.stdout.split("\0").filter(Boolean))].filter((path) => {
    try {
      return lstatSync(join(dir, path)).isFile();
    } catch {
      return false;
    }
  });
}

// Every file under dir as a repo-relative path with forward slashes, minus
// the prefixes stack detection ignores (node_modules, bin, obj, .git).
export function listTree(dir, stacks) {
  const walked = () =>
    readdirSync(dir, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => relative(dir, join(entry.parentPath, entry.name)).replaceAll("\\", "/"));
  return (gitFiles(dir) ?? walked()).filter((path) => !ignored(path, stacks.ignore)).sort();
}

// A type-check script (create-vue names it so) may check the files already,
// but whether it does is mine to judge, so apply writes the checker and only
// offers the script. A check script is not even offered: the name is too
// common to trust (it may lint, or run every step), and SvelteKit's own check
// runs what checkerFor writes anyway. Astro's astro check is the checker.
// One wording wherever it is offered: a drift's fix, an ask, a note.
const OFFER = `"npm run type-check --" if the repo's type-check checks the files`;
const ownTypecheck = (deps, scripts) => !("astro" in deps) && Object.hasOwn(scripts, "type-check");

// svelte-check on a solution-style root is the one typecheck apply cannot
// write (checkerFor's null): which tsconfig holds the app is mine to name.
const UNPICKED = {
  needs: "svelte-check",
  ask: 'add a "typecheck" script that runs svelte-check on the tsconfig that holds the app',
  fix: "point svelte-check at the tsconfig that holds the app",
  note: "typecheck: svelte-check reads one tsconfig, and the module's tsconfig.json only holds references. Name the one that holds the app (the Vite template's check script runs svelte-check --tsconfig ./tsconfig.app.json).",
};

// The checker a module gets, null when that is mine to pick (UNPICKED).
// vue-tsc and svelte-check are the only checkers that read .vue and .svelte
// files, so a repo gets one even before it is installed. A solution-style
// tsconfig.json (the Vite and create-vue layout: "files": [] and references)
// needs --build: without it, tsc checks no files and passes. A root with
// files of its own keeps --noEmit, which checks them and writes nothing, where
// --build would emit for a referenced tsconfig without noEmit (older Vite's
// tsconfig.node.json, whose vite.config.js then shadows the .ts). --force
// rebuilds every time, since --build trusts a .tsbuildinfo newer than the
// sources, and one committed by mistake would skip the check. svelte-check
// has no --build and reads one tsconfig, so on a solution-style root which
// one holds the app is mine to name. With --tsconfig it reports .ts errors
// too. A SvelteKit tsconfig extends one svelte-kit sync writes, and a repo
// may have no prepare script to run it on npm ci, so the check runs it first.
function checkerFor(deps, tsconfig) {
  if ("astro" in deps) return "astro check";
  const solution = isSolution(tsconfig);
  if ("svelte" in deps) {
    if (solution) return null;
    const check = "svelte-check --tsconfig ./tsconfig.json";
    return "@sveltejs/kit" in deps ? `svelte-kit sync && ${check}` : check;
  }
  const tool = "vue-tsc" in deps || "vue" in deps ? "vue-tsc" : "tsc";
  return solution ? `${tool} --build --force` : `${tool} --noEmit`;
}

// The checkers apply writes, what each needs installed, and the component
// files it is the only one to read. The first match wins.
const CHECKERS = [
  { runs: /^astro check\b/, name: "astro check", pkg: "@astrojs/check", ext: "astro" },
  { runs: /\bsvelte-check\b/, name: "svelte-check", pkg: "svelte-check", ext: "svelte" },
  { runs: /^vue-tsc\b/, name: "vue-tsc", pkg: "vue-tsc", ext: "vue" },
  { runs: /^tsc\b/, name: "tsc" },
];

// A note naming what a typecheck command needs and the module lacks; null
// when it is all there, or when the command runs a script of the repo's own.
// subject says whose command it is: the script apply adds, or a drift's fix.
function installNote(command, deps, subject) {
  const checker = CHECKERS.find((c) => c.runs.test(command));
  if (!checker) return null;
  const needed = [checker.pkg, "typescript"].filter((name) => name && !(name in deps));
  if (!needed.length) return null;
  const as = needed.length === 1 ? "a devDependency" : "devDependencies";
  const why = checker.ext ? `, the only checker that reads .${checker.ext} files` : "";
  return `${subject} ${checker.name}${why}: add ${needed.join(" and ")} as ${as} first.`;
}

// The component files a plain tsc never reads, by the framework that owns them.
function componentExtension(deps) {
  if ("astro" in deps) return "astro";
  if ("svelte" in deps) return "svelte";
  if ("vue-tsc" in deps || "vue" in deps) return "vue";
  return null;
}

// Up to v1.10.0 apply wrote "tsc --noEmit" for every typecheck but Astro's.
// That exact script, where it checks no files or skips the repo's
// components, is drift; any other script is the repo's own and trusted as is.
// A module without a tsconfig.json fails that tsc outright, so that is no
// drift. The fix names the checker itself: whether the repo's own type-check
// checks the files is mine to judge, so it is offered, never picked. needs is
// what the fix runs, for the notes; only Svelte leaves the tsconfig to me.
function staleTypecheck(deps, scripts, tsconfig) {
  if (scripts.typecheck !== "tsc --noEmit" || !tsconfig) return null;
  const ext = componentExtension(deps);
  const misses = [
    isSolution(tsconfig) && "checks no files under a solution-style tsconfig.json",
    ext && `skips .${ext} files`,
  ].filter(Boolean);
  if (!misses.length) return null;
  const checker = checkerFor(deps, tsconfig);
  const fix = checker ? `change it to "${checker}"` : UNPICKED.fix;
  const offer = ownTypecheck(deps, scripts) ? `, or change it to ${OFFER}` : "";
  const detail = `typecheck is "tsc --noEmit", which ${misses.join(" and ")}: ${fix}${offer}`;
  return { detail, needs: checker ?? UNPICKED.needs };
}

// tsconfig.json is JSONC: a commented-out "references" line, or an empty
// list, is no reference. Comments go first, skipping strings, so "@/*" and
// "src/**" in paths and globs are never read as the start of a comment. An
// include list still names files beside "files": [], so that root checks them.
function isSolution(tsconfig) {
  const text = withoutComments(tsconfig);
  return (
    /"files"\s*:\s*\[\s*\]/.test(text) &&
    !/"include"\s*:/.test(text) &&
    /"references"\s*:\s*\[\s*\{/.test(text)
  );
}

function withoutComments(text) {
  let out = "";
  let i = 0;
  while (i < text.length) {
    if (text[i] === '"') {
      const start = i++;
      while (i < text.length && text[i] !== '"') i += text[i] === "\\" ? 2 : 1;
      out += text.slice(start, ++i);
    } else if (text.startsWith("//", i)) {
      while (i < text.length && text[i] !== "\n") i++;
    } else if (text.startsWith("/*", i)) {
      const end = text.indexOf("*/", i + 2);
      i = end === -1 ? text.length : end + 2;
    } else {
      out += text[i++];
    }
  }
  return out;
}

const SCRIPT_FOR = {
  lint: () => "biome ci .",
  typecheck: (deps, tsconfig) => checkerFor(deps, tsconfig),
  "deploy:check": () => "wrangler deploy --dry-run",
};

// The scripts the node contract requires and package.json lacks, with the
// standard command for each. test is never guessed: the runner is mine to
// pick. Each ask carries its detail. A note names the package a script needs;
// nothing is installed here. tsconfig is the text of the module's
// tsconfig.json, "" when it has none. stale is a typecheck script that misses
// files, for me to settle by hand.
export function missingScripts(pkg, files, tsconfig = "") {
  const scripts = pkg.scripts ?? {};
  const deps = { ...pkg.dependencies, ...pkg.devDependencies };
  const { missing } = planSteps({ scripts, files, a11y: "off", hasPlaywright: false });
  const add = {};
  const ask = [];
  const notes = [];
  const offer = ownTypecheck(deps, scripts);
  for (const name of missing) {
    const command = SCRIPT_FOR[name]?.(deps, tsconfig);
    if (command) add[name] = command;
    else if (name !== "typecheck") {
      ask.push({ name, detail: `add a "${name}" script; the runner is yours to choose` });
    } else {
      const or = offer ? `, or one that runs ${OFFER}` : "";
      ask.push({ name, detail: `${UNPICKED.ask}${or}` });
      notes.push(UNPICKED.note);
    }
  }
  const unpicked = ask.some((a) => a.name === "typecheck");
  if (add.typecheck && offer) {
    notes.push(`typecheck runs ${add.typecheck}: change it to ${OFFER}.`);
  }
  if (add.lint && !("@biomejs/biome" in deps)) {
    notes.push("lint runs Biome: add @biomejs/biome as a devDependency and a biome.json first.");
  }
  const stale = staleTypecheck(deps, scripts, tsconfig);
  const runs = add.typecheck ?? stale?.needs ?? (unpicked ? UNPICKED.needs : "");
  // A drift's fix is not in the repo yet, so its notes say whose command it is.
  const subject = stale && !add.typecheck ? "the typecheck fix runs" : "typecheck runs";
  const install = installNote(runs, deps, subject);
  if (install) notes.push(install);
  if (runs.includes(" --build")) {
    notes.push(
      `${subject} --build, which emits for any tsconfig it builds without noEmit: each referenced tsconfig must set noEmit. --build still writes a .tsbuildinfo beside each one, so point tsBuildInfoFile under node_modules/.tmp (create-vue does).`,
    );
  }
  if (add["deploy:check"] && !("wrangler" in deps)) {
    notes.push("deploy:check runs wrangler: add wrangler as a devDependency first.");
  }
  return { add, ask, notes, stale: stale?.detail ?? null };
}

// package.json with the scripts added, in the file's own indentation, line
// endings and BOM.
export function withScripts(text, add) {
  const pkg = parseJson(text);
  pkg.scripts = { ...(pkg.scripts ?? {}), ...add };
  const indent = text.match(/^(\t| +)"/m)?.[1] ?? "  ";
  const bom = text.startsWith(BOM) ? BOM : "";
  const out = `${bom}${JSON.stringify(pkg, null, indent)}\n`;
  return text.includes("\r\n") ? out.replaceAll("\n", "\r\n") : out;
}

// A Windows checkout may hold CRLF where the template holds LF; that is not drift.
const lf = (text) => text.replaceAll("\r\n", "\n");

// A job named codeql, whatever it calls, quoted or with a comment after the key too.
const hasCodeqlKey = (text) =>
  lf(text)
    .split("\n")
    .some((line) => /^ {2}["']?codeql["']?:\s*(#.*)?$/.test(line));

// Where the template's codeql job is, with the comment lines directly above it.
function codeqlRange(lines) {
  const at = lines.findIndex((line) => /^ {2}codeql:\s*$/.test(line));
  let first = at;
  while (first > 0 && /^ {2}#/.test(lines[first - 1])) first--;
  let last = at;
  while (last + 1 < lines.length && lines[last + 1].trim() !== "") last++;
  return { first, last };
}

function codeqlBlock(template) {
  const lines = lf(template).split("\n");
  const { first, last } = codeqlRange(lines);
  return lines.slice(first, last + 1);
}

// CodeQL on a private repo needs GitHub Advanced Security, which a personal
// account on GitHub Free does not have; the job's uploads would be refused.
export const PRIVATE_CODEQL = [
  "  # No codeql job: this repo is private, and CodeQL here needs GitHub",
  "  # Advanced Security. Add it from Ward's template if the repo goes public.",
];

// The template for a private repo: a note in place of the codeql job.
export function withoutCodeqlJob(template) {
  const lines = lf(template).split("\n");
  const { first, last } = codeqlRange(lines);
  lines.splice(first, last - first + 1, ...PRIVATE_CODEQL);
  return lines.join("\n");
}

// A caller from before v1.4.0 with the template's codeql job added: before the
// automerge job and the comments above it, or at the end when there is none.
// Nothing else changes, and a CRLF file stays CRLF. null when the jobs are not
// indented two spaces like the template's, because the block would break the YAML,
// or when a codeql job already exists, because a second key would break it too.
export function addCodeqlJob(text, template) {
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const lines = lf(text).split("\n");
  if (hasCodeqlKey(text)) return null;
  const jobsAt = lines.findIndex((line) => /^jobs:\s*$/.test(line));
  if (jobsAt === -1) return null;
  const firstJob = lines.slice(jobsAt + 1).find((line) => line.trim() && !/^\s*#/.test(line));
  if (!firstJob || indentOf(firstJob) !== 2) return null;
  const block = codeqlBlock(template);
  let at = lines.findIndex((line) => /^ {2}automerge:\s*$/.test(line));
  if (at === -1) {
    while (lines.length && lines.at(-1).trim() === "") lines.pop();
    lines.push("", ...block, "");
  } else {
    while (at > 0 && /^ {2}#/.test(lines[at - 1])) at--;
    lines.splice(at, 0, ...block, "");
  }
  return lines.join(eol);
}

// The audit reads caller inputs the same way: one normalizer for both.
const bare = bareDir;
const sameDir = (a, b) => bare(a.replace(/^\//, "")) === bare(b.replace(/^\//, ""));

// `dotnet: "."` next to a planned `App.slnx` at the root is the same choice.
function sameInput(key, current, planned) {
  if (key === "dotnet-os") return (current || DEFAULTS[key]) === planned;
  if (!current && !planned) return true;
  if (!current || !planned) return false;
  if (bare(current) === bare(planned)) return true;
  return key === "dotnet" && bare(current) === bare(dirOf(planned));
}

// An input the caller leaves out counts as "", so a caller written before an
// input existed is kept while the files say "". A caller from before v1.4.0
// gets the codeql job as an edit, unless its inputs drift: then I settle the
// whole file by hand, and the detail names the missing job too. A private
// repo's caller goes without the job, so its absence is no edit and no drift.
function planCaller(text, inputs, template, { isPrivate = false } = {}) {
  if (text == null) {
    const base = isPrivate ? withoutCodeqlJob(template) : template;
    return { path: CALLER, action: "create", content: renderCaller(base, inputs) };
  }
  const current = parseCaller(lf(text));
  if (!current) {
    const detail = "does not call malinfossum/ward/.github/workflows/ci.yml@v1";
    return { path: CALLER, action: "drift", detail };
  }
  const drift = Object.keys(DEFAULTS)
    .filter((key) => !sameInput(key, current.inputs[key], inputs[key]))
    .map(
      (key) =>
        `${key} is "${current.inputs[key] ?? DEFAULTS[key]}", the files say "${inputs[key]}"`,
    );
  if (!current.codeql) {
    if (hasCodeqlKey(text)) {
      const detail =
        "a codeql job exists but does not call malinfossum/ward/.github/workflows/codeql.yml; fix it by hand";
      return { path: CALLER, action: "drift", detail };
    }
    if (isPrivate) {
      if (drift.length) return { path: CALLER, action: "drift", detail: drift.join("; ") };
      return { path: CALLER, action: "keep" };
    }
    if (drift.length) {
      return { path: CALLER, action: "drift", detail: `${drift.join("; ")}; no codeql job` };
    }
    const content = addCodeqlJob(text, template);
    if (content == null) {
      const detail =
        "jobs are not indented two spaces; add the codeql job from templates/ward.yml by hand";
      return { path: CALLER, action: "drift", detail };
    }
    return { path: CALLER, action: "edit", detail: "add the codeql job", content };
  }
  if (!CODEQL_PINNED.test(current.codeql)) {
    drift.push(`the codeql job uses ${current.codeql}, not a full commit SHA`);
  }
  if (drift.length) return { path: CALLER, action: "drift", detail: drift.join("; ") };
  return { path: CALLER, action: "keep" };
}

function planDependabot(text, ecosystems, template) {
  if (text == null) {
    return { path: DEPENDABOT, action: "create", content: renderDependabot(template, ecosystems) };
  }
  const have = [];
  for (const line of lf(text).split("\n")) {
    const eco = line.match(/^\s*-\s*package-ecosystem:\s*"?([\w-]+)/);
    const dir = line.match(/^\s*directory:\s*([^\s#].*)/);
    if (eco) have.push({ ecosystem: eco[1], directory: "/" });
    else if (dir && have.length) have[have.length - 1].directory = unquote(dir[1]);
  }
  const missing = ecosystems.filter(
    (e) => !have.some((h) => h.ecosystem === e.ecosystem && sameDir(h.directory, e.directory)),
  );
  if (!missing.length) return { path: DEPENDABOT, action: "keep" };
  const detail = `no block for ${missing.map((e) => `${e.ecosystem} at ${e.directory}`).join(", ")}`;
  return { path: DEPENDABOT, action: "drift", detail };
}

// Turns off the shipped modules the repo keeps off on purpose (stacks.json
// exceptions): the planned input is "" and a note gives the reason. The EF
// inputs belong to dotnet and go with it.
function applyExceptions(inputs, stacks, exceptions, stops) {
  const notes = [];
  for (const module of stacks.modules) {
    const reason = exceptions[module.name];
    if (module.status !== "shipped" || !reason) continue;
    // A module whose choice was a stop has an empty input but is still detected.
    if (!inputs[module.input] && !stops.some((stop) => stop.module === module.name)) continue;
    inputs[module.input] = "";
    if (module.name === "dotnet") {
      inputs["dotnet-ef-project"] = "";
      inputs["dotnet-ef-startup-project"] = "";
    }
    notes.push(`${module.name} stays off: ${reason}`);
  }
  return notes;
}

// A caller that exists has already settled the inputs it sets: a tie for one
// of them is not a stop, and the caller's value is what the files say, so the
// caller is kept (or only gets the codeql job). An input the tie leaves unset
// beside it (the startup project with the EF project) follows the caller too,
// "" when the caller leaves it out, as planCaller reads it. A tie for an input
// the caller does not mention, or a caller that does not call Ward, stays a
// stop. The caller's node folder wins without a tie too, when it holds a
// package.json: detection picks the shallowest one, and beside a root one that
// only holds tooling, a caller running web/ means web/, so the scripts belong
// in web/package.json. A caller folder without one is drift against the files
// (the module moved), and node kept off (exceptions) stays off. The stops that
// remain come back; inputs is changed in place.
function settleByCaller(text, inputs, stops, { exceptions, paths }) {
  const current = text == null ? null : parseCaller(lf(text));
  if (!current) return stops;
  const node = current.inputs.node;
  if (node && !exceptions.node && paths.includes(manifestIn(bare(node)))) inputs.node = node;
  return stops.filter((stop) => {
    if (!Object.hasOwn(current.inputs, stop.inputs[0])) return true;
    for (const key of stop.inputs) inputs[key] = current.inputs[key] ?? DEFAULTS[key];
    return false;
  });
}

// What the repo at dir should carry, and what it carries today. Nothing here
// overwrites: a file that exists and differs is drift for me to settle by
// hand, so a hand edit (a co-owner's address, a11y in warn) survives a rerun.
// exceptions names the modules that stay off for this repo, with the reason;
// isPrivate leaves the codeql job out of the caller.
export function planFiles(
  dir,
  { stacks = loadStacks(), templates = readTemplates(), exceptions = {}, isPrivate = false } = {},
) {
  const paths = listTree(dir, stacks);
  const read = (path) => (paths.includes(path) ? readFileSync(join(dir, path), "utf8") : null);
  const csproj = Object.fromEntries(
    paths.filter((p) => p.endsWith(".csproj")).map((p) => [p, read(p)]),
  );
  const planned = planInputs(paths, csproj, stacks);
  const { inputs, ecosystems, uncovered } = planned;
  const files = [];
  const notes = applyExceptions(inputs, stacks, exceptions, planned.stops);
  // A module kept off on purpose has nothing to decide, so its stops go too.
  const callerText = read(CALLER);
  const stops = settleByCaller(
    callerText,
    inputs,
    planned.stops.filter((stop) => !exceptions[stop.module]),
    { exceptions, paths },
  );
  files.push(planCaller(callerText, inputs, templates.caller, { isPrivate }));
  if (isPrivate) {
    notes.push(
      "This repo is private: CodeQL here needs GitHub Advanced Security, so the caller goes without the codeql job.",
    );
  }
  files.push(planDependabot(read(DEPENDABOT), ecosystems, templates.dependabot));
  if (inputs.dotnet) {
    if (!paths.includes(PROPS)) {
      // A fresh repo gets the props file; one already on Ward has a green build
      // that the file would turn warnings-as-errors on, so that is my call.
      const detail = `copy templates/${PROPS} when the build is ready for warnings as errors`;
      if (callerText == null)
        files.push({ path: PROPS, action: "create", content: templates.props });
      else files.push({ path: PROPS, action: "ask", detail });
    } else if (lf(templates.props.toString("utf8")) === lf(read(PROPS))) {
      files.push({ path: PROPS, action: "keep" });
    } else {
      files.push({ path: PROPS, action: "drift", detail: `differs from templates/${PROPS}` });
    }
  }
  if (inputs.node) {
    // A caller may write the folder as ./web or web/, the same working-directory to ci.yml.
    const node = bare(inputs.node);
    const manifest = manifestIn(node);
    const text = read(manifest);
    let pkg = null;
    if (text == null) {
      // Only the caller's node input can name a folder: detection starts from a package.json.
      stops.push({
        module: "node",
        text: `${manifest} is missing: the caller's node input names "${inputs.node}".`,
      });
    } else {
      let parsed;
      try {
        parsed = parseJson(text);
      } catch {
        stops.push({ module: "node", text: `${manifest} is not valid JSON.` });
      }
      if (parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)) pkg = parsed;
      else if (parsed !== undefined) {
        stops.push({ module: "node", text: `${manifest} is not a JSON object.` });
      }
    }
    if (pkg) {
      const siblings = paths
        .filter((p) => dirOf(p) === node)
        .map((p) => p.slice(p.lastIndexOf("/") + 1));
      const tsconfigPath = node === "." ? "tsconfig.json" : `${node}/tsconfig.json`;
      const tsconfig = siblings.includes("tsconfig.json") ? read(tsconfigPath) : "";
      const { add, ask, notes: scriptNotes, stale } = missingScripts(pkg, siblings, tsconfig);
      notes.push(...scriptNotes);
      const names = Object.keys(add);
      if (names.length) {
        const detail = `scripts: ${names.join(", ")}`;
        files.push({ path: manifest, action: "edit", detail, content: withScripts(text, add) });
      }
      for (const { detail } of ask) files.push({ path: manifest, action: "ask", detail });
      if (stale) files.push({ path: manifest, action: "drift", detail: stale });
      if (!names.length && !ask.length && !stale) {
        files.push({ path: manifest, action: "keep" });
      }
    }
  }
  return { inputs, ecosystems, uncovered, stops, files, notes };
}

// Writes the create and edit actions under dir; returns the paths written. A
// create uses the wx flag, so a file that exists is never overwritten even if
// it appeared after the plan was made. An edit changes package.json scripts or
// adds the caller's codeql job.
// written fills as it goes, so a caller still has the paths done before a throw.
export function writeFiles(dir, plan, written = []) {
  for (const file of plan.files) {
    if (file.action !== "create" && file.action !== "edit") continue;
    const target = join(dir, file.path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, file.content, file.action === "create" ? { flag: "wx" } : undefined);
    written.push(file.path);
  }
  return written;
}

// Everything the settings commands decide on, read with one token that has
// admin on the repo (locally, gh auth token). The baseline comes from the
// same reads the audit makes, so what apply sets is what the audit checks.
// metaOnlyIfArchived: a command that writes stops on an archived repo, so it
// needs nothing past meta there, and no later read can hide that stop behind
// an error.
export async function readState(repo, token, { metaOnlyIfArchived = false } = {}) {
  const meta = (await request(`/repos/${repo}`, token)).body;
  if (!meta) throw new Error(`Cannot read ${repo}; the token must be allowed to see it.`);
  if (metaOnlyIfArchived && meta.archived === true) return { repo, meta };
  // An empty repo reads as one with no files: its settings and ruleset need none.
  const data = await fetchRepoData(meta, { admin: token, read: token, emptyOk: true });
  // A private repo without GitHub Advanced Security (any private repo of a
  // personal account on GitHub Free) has no security_and_analysis block, even
  // for an admin, so fetchRepoData reads no settings. Dependabot's two answer.
  const withoutGhas =
    meta.private === true && meta.permissions?.admin === true && meta.security_and_analysis == null;
  const baseline = withoutGhas
    ? { ...data.baseline, ...(await readDependabot(repo, token)) }
    : data.baseline;
  const branch = encodeURIComponent(meta.default_branch);
  const at = (path) => request(`/repos/${repo}${path}`, token);
  const protection = await at(`/branches/${branch}/protection`);
  const classic = protection.status === 200;
  const listed = await at("/rulesets");
  // GitHub Free answers 403 "Upgrade to GitHub Pro" on a private repo's rules.
  const needsPro = listed.status === 403 && /upgrade to github pro/i.test(listed.message ?? "");
  const rulesets = (listed.body ?? []).filter((r) => r.target === "branch");
  const existing = rulesets.length === 1 ? (await at(`/rulesets/${rulesets[0].id}`)).body : null;
  const analyses = (await at(`/code-scanning/analyses?ref=refs/heads/${branch}&per_page=1`)).body;
  const pulls = (await at("/pulls?state=open&per_page=100")).body ?? [];
  return {
    repo,
    meta,
    branch: meta.default_branch,
    baseline,
    withoutGhas,
    needsPro,
    // The default branch's files and caller: where settings looks for the codeql
    // job and the languages it will scan when no --dir is given.
    tree: data.tree,
    empty: data.empty,
    caller: data.caller,
    classic,
    // Classic protection reads 401 or 403 without admin, which would pass for "none":
    // a token that cannot read it cannot be trusted with a ruleset either.
    rulesetsRead: listed.status === 200 && ![401, 403].includes(protection.status),
    rulesets,
    existing,
    analyzed: Array.isArray(analyses) && analyses.length > 0,
    dependabotPulls: pulls.filter((p) => p.user?.login === "dependabot[bot]").map((p) => p.number),
  };
}

// Default setup names JavaScript and TypeScript apart; the workflow scans them as one.
const FOLD = { javascript: "javascript-typescript", typescript: "javascript-typescript" };

// The settings a repo still needs, from the baseline the audit reads. A
// field the token could not read is a stop, never a blind write: the write
// would fail for the same reason, and a silent retry would hide it. job: a
// caller with the codeql job is visible; languages: what that job will scan.
// Default setup goes off only when both hold and nothing it scans is lost, so
// a repo is never left unscanned by accident. deleteBranchOnMerge: the repo's
// own field; only a read false is turned on, so a field missing from the
// answer is never a blind write. withoutGhas: a private repo the token has
// admin on and GitHub shows no security_and_analysis for; secret scanning and
// CodeQL do not exist there, so only Dependabot and merged branches are planned.
export function planSettings(
  baseline,
  { job = false, languages = [], isPrivate = false, withoutGhas = false, deleteBranchOnMerge } = {},
) {
  const { alerts, securityUpdates, analysis, codeScanning, privateReporting } = baseline;
  // privateReporting stays out: its read needs only Metadata (read), so an
  // unread value says nothing about the token, and the rest can still be set.
  const needed = withoutGhas
    ? [alerts, securityUpdates]
    : [alerts, securityUpdates, analysis, codeScanning];
  if (needed.some((value) => value == null)) {
    const stop = "The token cannot read this repo's settings; it needs admin on the repo.";
    return { stops: [stop], actions: [], notes: [] };
  }
  const stops = [];
  const actions = [];
  const notes = [];
  if (!alerts)
    actions.push({ what: "Dependabot alerts on", method: "PUT", path: "/vulnerability-alerts" });
  if (!securityUpdates.enabled || securityUpdates.paused) {
    actions.push({
      what: "Dependabot security updates on",
      method: "PUT",
      path: "/automated-security-fixes",
    });
  }
  const on = { status: "enabled" };
  if (
    !withoutGhas &&
    (analysis.secret_scanning?.status !== "enabled" ||
      analysis.secret_scanning_push_protection?.status !== "enabled")
  ) {
    actions.push({
      what: "secret scanning and push protection on",
      method: "PATCH",
      path: "",
      body: { security_and_analysis: { secret_scanning: on, secret_scanning_push_protection: on } },
    });
  }
  if (deleteBranchOnMerge === false) {
    actions.push({
      what: "delete merged branches on",
      method: "PATCH",
      path: "",
      body: { delete_branch_on_merge: true },
    });
  }
  if (!withoutGhas && codeScanning.state === "configured") {
    if (!job) {
      notes.push(
        "CodeQL default setup stays on until the caller has the codeql job; run files --apply, then settings --dir <checkout>.",
      );
    } else if (!Array.isArray(codeScanning.languages)) {
      stops.push(
        "CodeQL default setup does not say which languages it scans, so I cannot check the codeql job covers them.",
      );
    } else {
      const scanned = [...new Set(codeScanning.languages.map((name) => FOLD[name] ?? name))];
      const lost = scanned.filter((name) => !languages.includes(name));
      if (lost.length) {
        stops.push(
          `CodeQL default setup scans ${lost.join(", ")}, which the codeql job would not; add it to tools/codeql-languages.mjs first.`,
        );
      } else {
        actions.push({
          what: "CodeQL default setup off",
          method: "PATCH",
          path: "/code-scanning/default-setup",
          body: { state: "not-configured" },
        });
        // The PATCH answers 202 and finishes later; an upload before then is refused.
        notes.push(
          "GitHub turns default setup off in the background: push only once status reads default-setup=not-configured.",
        );
      }
    }
  }
  // The security policy in each owner's .github repo sends reporters to the Security
  // tab's "Report a vulnerability"; this is what makes that button appear.
  // "n/a" (a private repo; runApply stops on an archived one first) is left alone. It goes last: a refused
  // write stops the writes after it, and none of the others depend on it.
  if (privateReporting === false) {
    actions.push({
      what: "private vulnerability reporting on",
      method: "PUT",
      path: "/private-vulnerability-reporting",
    });
  } else if (privateReporting == null) {
    notes.push(
      "GitHub did not answer the private vulnerability reporting read, so it is left as it is; rerun settings.",
    );
  }
  if (withoutGhas) {
    notes.push(
      "This repo is private without GitHub Advanced Security: secret scanning, push protection and CodeQL need GHAS, and a ruleset needs GitHub Pro, so they stay off. Leave the codeql job out of its caller.",
    );
  } else if (isPrivate) {
    notes.push(
      "This repo is private: CodeQL here needs GitHub Advanced Security, so leave the codeql job out of its caller.",
    );
  }
  return { stops, actions, notes };
}

export function statusLine(state) {
  const analysis = state.baseline.analysis ?? {};
  const rules = state.baseline.rules;
  const types = (rules ?? []).map((rule) => rule.type).sort();
  return [
    `${state.repo}:`,
    `auto-merge=${state.meta.allow_auto_merge}`,
    `delete-branch=${state.meta.delete_branch_on_merge ?? "unread"}`,
    `secret-scanning=${analysis.secret_scanning?.status ?? "unread"}`,
    `push-protection=${analysis.secret_scanning_push_protection?.status ?? "unread"}`,
    `private-reporting=${state.baseline.privateReporting ?? "unread"}`,
    `default-setup=${state.baseline.codeScanning?.state ?? "unread"}`,
    `analyzed=${state.analyzed}`,
    `rulesets=${state.rulesetsRead ? state.rulesets.length : "unread"}${state.classic ? "+classic" : ""}`,
    `rules=${rules ? types.join(",") || "none" : "unread"}`,
  ].join(" ");
}

// Only Ward's own codeql workflow counts as the job. A local path means Ward's
// scan only on Ward itself; on any other repo it points at a file that is not
// there, and a foreign workflow is not mine, so settings must keep default setup on.
// Any ref passes: the audit flags an unpinned one separately.
const WARD_CODEQL = /^malinfossum\/ward\/\.github\/workflows\/codeql\.yml@.+$/;
const hasCodeqlJob = (text, self) => {
  const ref = text == null ? null : parseCaller(lf(text))?.codeql;
  return Boolean(ref && (WARD_CODEQL.test(ref) || (self && ref === SELF_CODEQL)));
};

// Where settings can see the codeql job, and the tree that job will scan: the
// default branch, or a --dir checkout of this same repo, whose caller may have
// the job before it is merged. --dir has no default: run from a Ward clone, `.`
// would read Ward's own caller and pass for any repo.
function codeqlView(state, argv) {
  const self = state.repo.toLowerCase() === WARD;
  const onBranch = hasCodeqlJob(state.caller, self);
  if (!argv.includes("--dir")) return { job: onBranch, paths: state.tree };
  const dir = arg(argv, "--dir");
  if (!dir || !existsSync(dir)) {
    return { stop: `${dir || "--dir"} is not a directory I can read.` };
  }
  const origin = repoName([], dir);
  if (origin.toLowerCase() !== state.repo.toLowerCase()) {
    return { stop: `${dir} is a checkout of ${origin || "no GitHub repo"}, not ${state.repo}.` };
  }
  const local = join(dir, CALLER);
  const text = existsSync(local) ? readFileSync(local, "utf8") : null;
  return { job: onBranch || hasCodeqlJob(text, self), paths: trackedFiles(dir) ?? [] };
}

async function settingsCommand(state, argv, token, stacks) {
  const view = codeqlView(state, argv);
  if (view.stop) return { lines: [say("stop", view.stop)], exitCode: 1 };
  const { stops, actions, notes } = planSettings(state.baseline, {
    job: view.job,
    languages: languagesFor(view.paths, stacks.ignore),
    isPrivate: state.meta.private === true,
    withoutGhas: state.withoutGhas === true,
    deleteBranchOnMerge: state.meta.delete_branch_on_merge,
  });
  const lines = stops.map((stop) => say("stop", stop));
  for (const action of actions) lines.push(say("set", action.what));
  for (const note of notes) lines.push(say("note", note));
  if (stops.length) return { lines, exitCode: 1 };
  if (!actions.length && !notes.length) lines.push(say("keep", "every setting is already on"));
  if (argv.includes("--apply")) {
    for (const action of actions) {
      const call = () =>
        request(`/repos/${state.repo}${action.path}`, token, {
          method: action.method,
          body: action.body,
        });
      if (!(await attempt(lines, call, action.what))) return { lines, exitCode: 1 };
    }
  }
  return { lines, exitCode: 0 };
}

// One write, with its done line or its error line. Only a 2xx is done: a
// 401, 403 or 404 comes back as a status without throwing, and a refused
// write must not read as made. A failure mid-apply keeps the lines before it
// and stops; a rerun is idempotent, so nothing is lost.
async function attempt(lines, call, what) {
  try {
    const res = await call();
    if (res.status >= 200 && res.status < 300) {
      lines.push(say("done", what));
      return true;
    }
    lines.push(say("error", `${what} ${res.status}`));
    return false;
  } catch (error) {
    lines.push(say("error", error.message));
    return false;
  }
}

const say = (word, text) => `${word.padEnd(7)} ${text}`;

// An archived repo is read-only: GitHub refuses each write, so none is planned.
const ARCHIVED =
  "This repo is archived, so GitHub refuses every write to it; unarchive it first, then rerun.";
const arg = (argv, flag, fallback = "") => {
  const i = argv.indexOf(flag);
  return i === -1 ? fallback : (argv[i + 1] ?? fallback);
};

// owner/name from an origin URL (https or ssh); "" when it is not GitHub's.
export function repoFromRemote(url) {
  return url.trim().match(/github\.com[:/]([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/)?.[1] ?? "";
}

// The repo's full name: --repo when given, else the origin remote, else "".
function repoName(argv, dir) {
  const named = arg(argv, "--repo");
  if (named) return named;
  const remote = git(dir, ["remote", "get-url", "origin"]);
  return remote.status === 0 ? repoFromRemote(remote.stdout) : "";
}

// Whether the repo is private or archived, read with GITHUB_TOKEN when it is
// set; files stops on an archived one. Without a token, or for a repo GitHub
// does not show it, files plans as for a public repo that is not archived, as
// it did before it could tell; the note says so when the read failed.
async function privacyOf(repo, token) {
  if (!repo || !token) return { isPrivate: false, note: "" };
  try {
    const res = await request(`/repos/${repo}`, token);
    if (res.status === 200) {
      return {
        isPrivate: res.body?.private === true,
        archived: res.body?.archived === true,
        note: "",
      };
    }
    return {
      isPrivate: false,
      note: `GitHub answered ${res.status} for ${repo}, so the plan assumes a public repo.`,
    };
  } catch (error) {
    return { isPrivate: false, note: `${error.message}; the plan assumes a public repo.` };
  }
}

async function filesCommand(argv, { stacks, templates, env = {} }) {
  const dir = arg(argv, "--dir", ".");
  if (!existsSync(dir))
    return { lines: [say("stop", `${dir} is not a directory I can read.`)], exitCode: 1 };
  const repo = repoName(argv, dir);
  const exceptions = repo ? exceptionsFor(repo, stacks) : {};
  const privacy = await privacyOf(repo, env.GITHUB_TOKEN || "");
  // The files would land in a checkout whose push GitHub refuses.
  if (privacy.archived) return { lines: [say("stop", ARCHIVED)], exitCode: 1 };
  const plan = planFiles(dir, { stacks, templates, exceptions, isPrivate: privacy.isPrivate });
  if (privacy.note) plan.notes.push(privacy.note);
  const lines = [];
  const shown = Object.entries(plan.inputs).map(([key, value]) => `${key}="${value}"`);
  lines.push(say("inputs", shown.join(" ")));
  for (const name of plan.uncovered) {
    const text = `${name} files found, but no Ward module covers them yet; draft the module as a PR to Ward.`;
    lines.push(say("warn", text));
  }
  for (const stop of plan.stops) lines.push(say("stop", stop.text));
  for (const file of plan.files) {
    lines.push(say(file.action, file.detail ? `${file.path}: ${file.detail}` : file.path));
  }
  for (const note of plan.notes) lines.push(say("note", note));
  if (plan.stops.length) return { lines, exitCode: 1 };
  if (argv.includes("--apply")) {
    const written = [];
    try {
      writeFiles(dir, plan, written);
    } catch (error) {
      for (const path of written) lines.push(say("wrote", path));
      lines.push(say("error", `Stopped writing: ${error.message}`));
      return { lines, exitCode: 1 };
    }
    for (const path of written) lines.push(say("wrote", path));
  }
  return { lines, exitCode: 0 };
}

export const USAGE = [
  "node tools/apply.mjs files [--dir <repo>] [--repo <owner/name>] [--apply]",
  "node tools/apply.mjs settings <owner/repo> [--dir <checkout>] [--apply]",
  "node tools/apply.mjs ruleset|automerge|status <owner/repo> [--apply] [--bypass-admin] [--no-codeql]",
  "Settings commands read GITHUB_TOKEN (locally: GITHUB_TOKEN=$(gh auth token)).",
].join("\n");

// Code scanning's thresholds, loosest first: the later one blocks more merges.
const THRESHOLDS = {
  security_alerts_threshold: ["none", "critical", "high_or_higher", "medium_or_higher", "all"],
  alerts_threshold: ["none", "errors", "errors_and_warnings", "all"],
};

// The lists in the template's rules, and the key that names one entry.
const LIST_KEYS = { required_status_checks: "context", code_scanning_tools: "tool" };

// The stricter of the template's value and the repo's. True and the higher
// number are the stricter ones in every parameter the template names.
function stricter(key, mine, theirs) {
  if (theirs == null) return mine;
  if (typeof mine === "boolean") return mine || theirs;
  if (typeof mine === "number") return Math.max(mine, theirs);
  const order = THRESHOLDS[key];
  if (order) return order.indexOf(theirs) > order.indexOf(mine) ? theirs : mine;
  return LIST_KEYS[key] ? mergeList(LIST_KEYS[key], mine, theirs) : mine;
}

// The template's entries first, each joined with the repo's entries of that
// name, then the entries only the repo has.
function mergeList(name, mine, theirs) {
  const joined = mine.flatMap((entry) => {
    const same = theirs.filter((their) => their[name] === entry[name]);
    return same.length ? same.map((their) => mergeParameters(entry, their)) : [entry];
  });
  const named = new Set(mine.map((entry) => entry[name]));
  return [...joined, ...theirs.filter((their) => !named.has(their[name]))];
}

// A parameter the template does not name stays as the repo has it.
function mergeParameters(mine, theirs) {
  const merged = { ...theirs };
  for (const [key, value] of Object.entries(mine)) merged[key] = stricter(key, value, theirs[key]);
  return merged;
}

// The branches both guard. The repo's excludes stay, so ~ALL does not start
// guarding the branches Dependabot pushes to; one that hits the default branch
// goes, because that branch would be left without the gate.
function mergeRefs(mine, theirs, branch) {
  const hitsDefault = (pattern) =>
    ["~DEFAULT_BRANCH", "~ALL"].includes(pattern) ||
    !branch ||
    posix.matchesGlob(`refs/heads/${branch}`, pattern);
  return {
    include: [...new Set([...mine.include, ...(theirs?.include ?? [])])],
    exclude: (theirs?.exclude ?? []).filter((pattern) => !hitsDefault(pattern)),
  };
}

// What a ruleset guards beside the default branch.
function otherBranches(existing, branch) {
  const own = ["~DEFAULT_BRANCH", `refs/heads/${branch}`];
  return (existing?.conditions?.ref_name?.include ?? []).filter((ref) => !own.includes(ref));
}

// The template joined with what the repo has, never looser than either: a rule
// type the template does not know stays, a rule both have keeps the stricter
// value of each parameter, and the repo's own required checks stay beside
// ward / gate (workbench's test jobs, varde's api-tests). Bypass actors come
// from the template alone: one that goes makes the ruleset stricter. The
// template is never mutated.
export function mergeRuleset(
  template,
  existing,
  { bypassAdmin = false, noCodeql = false, branch = "" } = {},
) {
  const body = structuredClone(template);
  const rules = existing?.rules ?? [];
  if (noCodeql) body.rules = body.rules.filter((rule) => rule.type !== "code_scanning");
  for (const rule of body.rules) {
    const own = rules.find((r) => r.type === rule.type)?.parameters;
    if (rule.parameters && own) rule.parameters = mergeParameters(rule.parameters, own);
  }
  const have = new Set(body.rules.map((rule) => rule.type));
  for (const rule of rules) {
    if (have.has(rule.type)) continue;
    const kept = noCodeql ? withoutCodeql(rule) : rule;
    if (kept) body.rules.push(kept);
  }
  body.conditions.ref_name = mergeRefs(
    body.conditions.ref_name,
    existing?.conditions?.ref_name,
    branch,
  );
  if (bypassAdmin) {
    body.bypass_actors = [{ actor_id: 5, actor_type: "RepositoryRole", bypass_mode: "always" }];
  }
  return body;
}

// A code-scanning rule without CodeQL, or null when no other tool is left.
function withoutCodeql(rule) {
  if (rule.type !== "code_scanning") return rule;
  const tools = (rule.parameters?.code_scanning_tools ?? []).filter((t) => t.tool !== "CodeQL");
  return tools.length
    ? { ...rule, parameters: { ...rule.parameters, code_scanning_tools: tools } }
    : null;
}

// want is contained in have: every key I would send is there with my value;
// arrays match element for element in any order and must be the same length,
// so a dropped check or an extra rule is a difference.
function contains(want, have) {
  if (Array.isArray(want)) {
    return (
      Array.isArray(have) &&
      want.length === have.length &&
      want.every((w) => have.some((h) => contains(w, h)))
    );
  }
  if (want && typeof want === "object") {
    return (
      Boolean(have) &&
      typeof have === "object" &&
      Object.entries(want).every(([key, value]) => contains(value, have[key]))
    );
  }
  return want === have;
}

// The API returns more than it was sent (ids, links, parameters I did not
// set); the ruleset is the same when everything I would send is already there.
export function sameRuleset(existing, body) {
  const { enforcement, conditions, bypass_actors, rules } = body;
  return contains({ enforcement, conditions, bypass_actors, rules }, existing);
}

// The default branch is new in the list of guarded branches, and nothing else
// that the ruleset does differs.
function onlyAddsBranch(existing, body) {
  const { include } = body.conditions.ref_name;
  const ref_name = { ...existing.conditions.ref_name, include };
  return sameRuleset({ ...existing, conditions: { ref_name } }, body);
}

// One line per difference the update makes, with the old and the new value.
export function rulesetChanges(existing, body) {
  const changes = [];
  const shown = (value) => (value === undefined ? "not set" : JSON.stringify(value));
  const compare = (name, old, now) => {
    if (!contains(now, old)) changes.push(`${name}: ${shown(old)} -> ${shown(now)}`);
  };
  for (const key of ["name", "enforcement", "bypass_actors"]) {
    compare(key, existing[key], body[key]);
  }
  for (const [key, now] of Object.entries(body.conditions.ref_name)) {
    compare(`branches ${key}`, existing.conditions?.ref_name?.[key], now);
  }
  const rules = existing.rules ?? [];
  for (const rule of body.rules) {
    // A rule kept as it is: a ruleset can hold two of one type.
    if (rules.some((r) => contains(rule, r))) continue;
    const own = rules.find((r) => r.type === rule.type);
    if (!own) changes.push(`rule ${rule.type}: added`);
    else {
      for (const [key, now] of Object.entries(rule.parameters ?? {})) {
        compare(`${rule.type}.${key}`, own.parameters?.[key], now);
      }
    }
  }
  for (const { type } of rules) {
    if (!body.rules.some((rule) => rule.type === type)) changes.push(`rule ${type}: removed`);
  }
  return changes;
}

export function planRuleset(state, template, { bypassAdmin = false, noCodeql = false } = {}) {
  const stops = [];
  if (state.needsPro) {
    const stop =
      "This repo is private on GitHub Free: a ruleset needs GitHub Pro or a public repo, so it stays without one.";
    return { stops: [stop], wait: "", action: "", body: null };
  }
  if (!state.rulesetsRead) {
    stops.push("The token cannot list this repo's rulesets; it needs admin on the repo.");
  }
  if (state.classic) {
    stops.push("Classic branch protection is on; move it to a ruleset by hand first.");
  }
  if (state.rulesets.length > 1) {
    const ids = state.rulesets.map((r) => r.id).join(", ");
    stops.push(`More than one branch ruleset (${ids}); keep one, delete the rest, rerun.`);
  }
  // Without its rules the plan would be a second ruleset beside it.
  if (state.rulesets.length === 1 && !state.existing) {
    stops.push(
      `GitHub did not show ruleset ${state.rulesets[0].id}, so I can't tell what it holds; rerun, and check the token's access if it happens again.`,
    );
  }
  // With no commits, the first push is itself a push to the default branch,
  // which the pull-request rule refuses, whatever the flags. An empty repo has
  // no language for CodeQL either, only because it has no code yet.
  if (state.empty) {
    stops.push(
      `${state.repo} has no commits yet, and the ruleset's pull-request rule would refuse the first push to ${state.branch}; push it first, then rerun.`,
    );
  }
  // The merge joins one rule of a type, so a second one's values would be lost.
  const existingTypes = (state.existing?.rules ?? []).map((rule) => rule.type);
  const double = template.rules.find(
    ({ type }) => existingTypes.indexOf(type) !== existingTypes.lastIndexOf(type),
  );
  if (double) {
    stops.push(
      `The ruleset "${state.existing.name}" has two ${double.type} rules; join them by hand, then rerun.`,
    );
  }
  if (stops.length) return { stops, wait: "", action: "", body: null };
  if (!noCodeql && !state.analyzed) {
    // A repo CodeQL has no language for never gets an analysis; waiting would never end.
    const none = state.baseline.codeScanning?.languages?.length === 0;
    const wait = none
      ? `CodeQL has no language to analyze on ${state.branch}, so it will never analyze it; rerun with --no-codeql and add a dated ruleset exception in stacks.json.`
      : `CodeQL has not analyzed ${state.branch} yet, and a code-scanning rule before that blocks every merge; rerun in a few minutes (up to an hour on a first run).`;
    return { stops, wait, action: "", body: null };
  }
  const body = mergeRuleset(template, state.existing, {
    bypassAdmin,
    noCodeql,
    branch: state.branch,
  });
  const action = !state.existing ? "create" : sameRuleset(state.existing, body) ? "keep" : "update";
  // An update would change the rules on the other branches too, and a new rule
  // there can refuse every direct push, Dependabot's included. Adding the
  // default branch to the list changes nothing for them.
  const others = otherBranches(state.existing, state.branch);
  if (action === "update" && others.length && !onlyAddsBranch(state.existing, body)) {
    const stop = `The ruleset "${state.existing.name}" also covers ${others.join(", ")}, and an update would change the rules there too; limit it to ${state.branch} by hand, then rerun. The other branches lose its rules, and a second branch ruleset for them is a stop as well.`;
    return { stops: [stop], wait: "", action: "", body: null };
  }
  return { stops, wait: "", action, body };
}

async function rulesetCommand(state, argv, token, template) {
  const plan = planRuleset(state, template, {
    bypassAdmin: argv.includes("--bypass-admin"),
    noCodeql: argv.includes("--no-codeql"),
  });
  if (plan.stops.length) return { lines: plan.stops.map((s) => say("stop", s)), exitCode: 1 };
  if (plan.wait) return { lines: [say("wait", plan.wait)], exitCode: 1 };
  const bypass = plan.body.bypass_actors.length ? " (repository admin bypass)" : "";
  const { name } = plan.action === "keep" ? state.existing : plan.body;
  const what = `ruleset "${name}" with ${plan.body.rules.map((r) => r.type).join(", ")}${bypass}`;
  const lines = [say(plan.action, what)];
  if (plan.action === "update") {
    for (const change of rulesetChanges(state.existing, plan.body)) {
      lines.push(say("change", change));
    }
  }
  if (plan.action !== "keep" && argv.includes("--apply")) {
    const create = plan.action === "create";
    const path = create
      ? `/repos/${state.repo}/rulesets`
      : `/repos/${state.repo}/rulesets/${state.existing.id}`;
    const call = () => request(path, token, { method: create ? "POST" : "PUT", body: plan.body });
    if (!(await attempt(lines, call, `ruleset ${plan.action}d`))) return { lines, exitCode: 1 };
  }
  return { lines, exitCode: 0 };
}

// Auto-merge on a repo whose default branch does not require the gate merges
// every Dependabot PR at once, so it is refused until the ruleset is there.
export function planAutomerge(state) {
  if (!requiredChecksFrom(state.baseline.rules ?? []).includes(REQUIRED_CHECK)) {
    const stop = `${state.branch} does not require "${REQUIRED_CHECK}", so auto-merge now would merge every Dependabot PR at once; run ruleset first.`;
    return { stops: [stop], enable: false, rebase: [] };
  }
  // Ward merges with a squash, and GitHub refuses a method the repo's settings
  // or its rules leave out.
  if (state.meta.allow_squash_merge === false) {
    const stop = `Squash merging is off in ${state.repo}'s settings, and auto-merge uses squash; turn it on there first, then rerun.`;
    return { stops: [stop], enable: false, rebase: [] };
  }
  const methods = (state.baseline.rules ?? [])
    .filter((rule) => rule.type === "pull_request")
    .map((rule) => rule.parameters?.allowed_merge_methods)
    .find((allowed) => allowed && !allowed.includes("squash"));
  if (methods) {
    const stop = `The ruleset on ${state.branch} allows only ${methods.join(", ")}, and auto-merge uses squash; allow squash there first, then rerun.`;
    return { stops: [stop], enable: false, rebase: [] };
  }
  // The rebase nudge is for PRs that stalled before auto-merge existed; once it
  // is on, a rerun must not ask Dependabot to rebase every open PR again.
  const enable = !state.meta.allow_auto_merge;
  return { stops: [], enable, rebase: enable ? state.dependabotPulls : [] };
}

async function automergeCommand(state, argv, token) {
  const plan = planAutomerge(state);
  if (plan.stops.length) return { lines: plan.stops.map((s) => say("stop", s)), exitCode: 1 };
  const lines = [
    plan.enable ? say("set", "allow auto-merge") : say("keep", "auto-merge is already on"),
  ];
  for (const number of plan.rebase) lines.push(say("rebase", `#${number}`));
  if (argv.includes("--apply")) {
    if (plan.enable) {
      const call = () =>
        request(`/repos/${state.repo}`, token, {
          method: "PATCH",
          body: { allow_auto_merge: true },
        });
      if (!(await attempt(lines, call, "allow auto-merge"))) return { lines, exitCode: 1 };
    }
    for (const number of plan.rebase) {
      const call = () =>
        request(`/repos/${state.repo}/issues/${number}/comments`, token, {
          method: "POST",
          body: { body: "@dependabot rebase" },
        });
      if (!(await attempt(lines, call, `rebase asked on #${number}`)))
        return { lines, exitCode: 1 };
    }
  }
  return { lines, exitCode: 0 };
}

const SETTINGS_COMMANDS = ["settings", "ruleset", "automerge", "status"];
const REPO = /^[\w.-]+\/[\w.-]+$/;

// deps lets the tests pass their own stacks and templates.
export async function runApply(argv, env, deps = {}) {
  const [command, ...rest] = argv;
  const stacks = deps.stacks ?? loadStacks();
  const templates = deps.templates ?? readTemplates();
  if (command === "files") return await filesCommand(rest, { stacks, templates, env });
  if (!SETTINGS_COMMANDS.includes(command) || !REPO.test(rest[0] ?? "")) {
    return { lines: [say("usage", USAGE)], exitCode: 1 };
  }
  const token = env.GITHUB_TOKEN || "";
  if (!token) {
    const stop = "GITHUB_TOKEN is not set; run with GITHUB_TOKEN=$(gh auth token).";
    return { lines: [say("stop", stop)], exitCode: 1 };
  }
  try {
    const status = command === "status";
    const state = await readState(rest[0], token, { metaOnlyIfArchived: !status });
    if (status) return { lines: [say("status", statusLine(state))], exitCode: 0 };
    if (state.meta.archived === true) return { lines: [say("stop", ARCHIVED)], exitCode: 1 };
    if (command === "settings") return await settingsCommand(state, rest, token, stacks);
    if (command === "ruleset") return await rulesetCommand(state, rest, token, templates.ruleset);
    return await automergeCommand(state, rest, token);
  } catch (error) {
    return { lines: [say("error", error.message)], exitCode: 1 };
  }
}

async function main() {
  const { lines, exitCode } = await runApply(process.argv.slice(2), process.env);
  for (const line of lines) console.log(line);
  process.exitCode = exitCode;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
