// The consumer fixture: packs the package, installs the tarball into a copy
// of fixtures/consumer outside the repo, and runs every variant in
// fixtures/variants.mjs. Names given on the command line run only those.
//   npm run test:a11y
//   npm run test:a11y -- clean seeded-defect
import { spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { VARIANTS } from "../fixtures/variants.mjs";
import { PREVIEW_PORT, waitForPort } from "./port.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

// Node runs npm's and Playwright's own entry files, so no shell is involved.
const run = (args, options) => spawnSync(process.execPath, args, { encoding: "utf8", ...options });

function must(result, what) {
  if (result.status === 0) return;
  throw new Error(`${what} failed:\n${result.stdout}\n${result.stderr}`);
}

const KEEP = new Set(["node_modules", "package.json", "package-lock.json"]);
const wanted = process.argv.slice(2);
const unknown = wanted.filter((name) => !VARIANTS.some((v) => v.name === name));
if (unknown.length > 0) {
  console.error(
    `Unknown variant: ${unknown.join(", ")}. The variants are: ${VARIANTS.map((v) => v.name).join(", ")}.`,
  );
  process.exit(1);
}
const variants = wanted.length ? VARIANTS.filter((v) => wanted.includes(v.name)) : VARIANTS;
let failed = variants.length === 0 ? 1 : 0;

function install(npmCli, work, pristine, base) {
  must(run([npmCli, "pack", "--pack-destination", work], { cwd: root }), "npm pack");
  const tarball = readdirSync(work).find((name) => name.endsWith(".tgz"));
  const own = JSON.parse(readFileSync(join(root, "package.json"), "utf8")).devDependencies;

  cpSync(join(root, "fixtures", "consumer"), pristine, { recursive: true });
  cpSync(join(root, "fixtures", "serve.mjs"), join(pristine, "serve.mjs"));
  cpSync(pristine, base, { recursive: true });

  const pkg = JSON.parse(readFileSync(join(base, "package.json"), "utf8"));
  pkg.devDependencies = {
    "@malinfossum/ward-a11y": `file:../${tarball}`,
    "@playwright/test": own["@playwright/test"],
    "@types/node": own["@types/node"],
    typescript: own.typescript,
  };
  writeFileSync(join(base, "package.json"), `${JSON.stringify(pkg, null, 2)}\n`);
  // No lockfile can hold the tarball's changing hash, so transitive ranges
  // resolve fresh here. No install script runs, mine or anyone else's.
  const flags = ["--no-audit", "--no-fund", "--ignore-scripts"];
  must(run([npmCli, "install", ...flags], { cwd: base }), "npm install");

  // The declarations a repo gets are the built ones, so they are checked from here.
  const installed = join(base, "node_modules", "@malinfossum", "ward-a11y");
  for (const file of ["dist/index.js", "dist/index.d.ts", "LICENSE", "README.md"]) {
    if (!existsSync(join(installed, file))) throw new Error(`The tarball has no ${file}`);
  }
  if (!existsSync(join(base, "node_modules", ".bin", "ward-a11y-merge"))) {
    throw new Error("The tarball gives no ward-a11y-merge command");
  }
  const tsc = join(base, "node_modules", "typescript", "bin", "tsc");
  must(run([tsc, "--noEmit", "-p", "tsconfig.json"], { cwd: base }), "The consumer's typecheck");
}

// Back to the fixture as it is in the repo, keeping what npm installed.
function reset(pristine, base) {
  for (const name of readdirSync(base)) {
    if (!KEEP.has(name)) rmSync(join(base, name), { recursive: true, force: true });
  }
  cpSync(pristine, base, {
    recursive: true,
    filter: (source) => source !== join(pristine, "package.json"),
  });
}

// How long a variant waits for the port before it fails: a server that
// Playwright just stopped can take a moment to let go of it.
const PORT_WAIT_MS = 15_000;

// The slowest test in a run, read off the lines of Playwright's list
// reporter, so a CI log shows how close a route test came to its timeout.
const UNIT_SECONDS = { ms: 0.001, s: 1, m: 60 };
function slowestTest(output) {
  let top = null;
  for (const line of output.split("\n")) {
    // Playwright prints ok, x and - on Windows and ✓, ✘ and - on Linux.
    const found = line.match(/^\s+(?:ok|x|-|✓|✘)\s+\d+\s+(.+)\s\((\d+(?:\.\d+)?)(ms|s|m)\)\s*$/);
    if (!found) continue;
    const seconds = Number(found[2]) * UNIT_SECONDS[found[3]];
    if (!top || seconds > top.seconds) top = { title: found[1], seconds };
  }
  return top;
}

// The run in parts, the way ci.yml does it: each part starts from an empty
// records folder on its own machine, then the merge reads all of them.
async function runParts(npmCli, variant, args, base, env) {
  const records = join(base, "a11y-results", ".run");
  const kept = join(base, "kept-records");
  let stdout = "";
  for (let part = 1; part <= variant.parts; part++) {
    if (!(await waitForPort(PORT_WAIT_MS))) throw new Error(`port ${PREVIEW_PORT} is still taken`);
    const shard = `${part}/${variant.parts}`;
    const result = run(args, { cwd: base, env: { ...env, WARD_A11Y_SHARD: shard } });
    stdout += `${result.stdout}\n${result.stderr}\n`;
    // A part whose tests failed ends the variant, unless it seeds a finding. One
    // that left no records folder stopped before the setup, and its own output
    // says why. A refused setup leaves the folder, and the merge names the part.
    if (result.status !== 0 && !(variant.redParts && existsSync(records)))
      return { ...result, stdout, stderr: `part ${shard} failed` };
    if (part !== variant.lostPart) cpSync(records, kept, { recursive: true });
  }
  rmSync(records, { recursive: true, force: true });
  cpSync(kept, records, { recursive: true });
  const merged = run([npmCli, "exec", "--no", "--", "ward-a11y-merge"], { cwd: base, env });
  return { ...merged, stdout: stdout + merged.stdout };
}

async function runVariant(npmCli, variant, work, pristine, base) {
  reset(pristine, base);
  for (const path of variant.remove ?? [])
    rmSync(join(base, path), { recursive: true, force: true });
  for (const [path, text] of Object.entries(variant.files ?? {})) {
    mkdirSync(dirname(join(base, path)), { recursive: true });
    writeFileSync(join(base, path), text);
  }

  // The run sees CI and GitHub only when the variant asks for them.
  const env = { ...process.env, FORCE_COLOR: "0" };
  for (const name of ["CI", "GITHUB_ACTIONS", "GITHUB_STEP_SUMMARY", "WARD_A11Y_SHARD"])
    delete env[name];
  Object.assign(env, variant.env);
  const summary = join(work, `${variant.name}-summary.md`);
  if (variant.summary) env.GITHUB_STEP_SUMMARY = summary;

  const cli = join(base, "node_modules", "@playwright", "test", "cli.js");
  const config = variant.config ?? "playwright.a11y.config.ts";
  const args = [cli, "test", "-c", config, ...(variant.args ?? [])];
  const result = variant.parts
    ? await runParts(npmCli, variant, args, base, env)
    : run(args, { cwd: base, env });
  const output = `${result.stdout}\n${result.stderr}`;

  // Ward's own gate uploads what a run wrote next to package.json. The
  // consumer lives in a temp folder, so one run's report is copied back
  // (both folders are ignored by git and by Biome).
  if (variant.name === "seeded-defect") {
    for (const folder of ["a11y-report", "a11y-results"]) {
      if (existsSync(join(base, folder))) {
        cpSync(join(base, folder), join(root, folder), { recursive: true });
      }
    }
  }

  const problems = [];
  if (result.status !== variant.exit) {
    problems.push(`exit code ${result.status}, expected ${variant.exit}`);
  }
  for (const pattern of variant.output ?? []) {
    if (!pattern.test(output)) problems.push(`the output lacks ${pattern}`);
  }
  for (const pattern of variant.absent ?? []) {
    if (pattern.test(output)) problems.push(`the output holds ${pattern}`);
  }
  for (const path of variant.exists ?? []) {
    if (!existsSync(join(base, path))) problems.push(`${path} was not written`);
  }
  if (variant.summary) {
    const text = existsSync(summary) ? readFileSync(summary, "utf8") : "";
    for (const pattern of variant.summary) {
      if (!pattern.test(text)) problems.push(`the job summary lacks ${pattern}`);
    }
  }

  const top = slowestTest(output);
  const took = top ? `  (slowest test ${top.seconds.toFixed(1)} s: ${top.title})` : "";
  console.log(`${problems.length ? "FAIL" : "ok  "} ${variant.name}${took}`);
  if (problems.length === 0) return;
  failed++;
  for (const problem of problems) console.log(`     ${problem}`);
  // The child's output may hold workflow commands; a space in front keeps
  // GitHub from reading them as mine.
  const tail = output.split("\n").slice(-60);
  console.log(tail.map((line) => `     | ${line}`).join("\n"));
}

async function main() {
  const npmCli = process.env.npm_execpath;
  if (!npmCli) throw new Error("Run this through npm: npm run test:a11y");
  const work = mkdtempSync(join(tmpdir(), "ward-a11y-"));
  const pristine = join(work, "pristine");
  const base = join(work, "consumer");
  try {
    install(npmCli, work, pristine, base);
    let previous = null;
    for (const variant of variants) {
      if (!(await waitForPort(PORT_WAIT_MS))) {
        failed++;
        const holder = previous
          ? `The last variant that ran, ${previous}, left its server bound.`
          : "No variant has run yet, so another program holds it.";
        console.log(`FAIL ${variant.name}`);
        console.log(
          `     port ${PREVIEW_PORT} was still taken ${PORT_WAIT_MS / 1000} s after the variant was due to start. ${holder}`,
        );
      } else {
        await runVariant(npmCli, variant, work, pristine, base);
        // Only a variant that ran can have left the port bound.
        previous = variant.name;
      }
    }
  } finally {
    if (!process.env.KEEP_WORK) rmSync(work, { recursive: true, force: true, maxRetries: 5 });
  }
}

// A helper that throws ends the run with its message, not a stack trace.
try {
  await main();
  console.log(
    failed ? `${failed} of ${variants.length} variants failed` : `${variants.length} variants ok`,
  );
  process.exitCode = failed ? 1 : 0;
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
