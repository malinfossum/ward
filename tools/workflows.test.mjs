import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { NODE_DEFAULT } from "./repo-audit.mjs";

const files = [
  ...readdirSync(".github/workflows").map((f) => join(".github/workflows", f)),
  "templates/ward.yml",
];

test("every action is pinned to a full SHA with a version comment", () => {
  let matched = 0;
  for (const file of files) {
    for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
      const match = line.match(/^\s*-?\s*uses:\s*(\S+)(.*)$/);
      if (!match || match[1].startsWith("./")) continue;
      const [target, rest] = [match[1], match[2]];
      if (/^malinfossum\/ward\/\.github\/workflows\/ci\.yml@v\d+$/.test(target)) continue;
      matched++;
      assert.match(target, /@[0-9a-f]{40}$/, `${file}: ${target} is not SHA-pinned`);
      assert.match(rest, /#\s*v\d/, `${file}: ${target} has no version comment`);
    }
  }
  // If no `uses:` line ever matched, the loop above ran zero assertions and
  // this test would pass whether or not any action is actually pinned.
  assert.ok(matched > 0, "no uses: line was scanned across the workflow files");
});

test("ci.yml's node-version default, the audit's fallback and Ward's own jobs name one Node", () => {
  const ci = readFileSync(".github/workflows/ci.yml", "utf8");
  const input = ci.match(/^ {6}node-version:\r?\n(?: {8}\S.*\r?\n)*? {8}default: "(\d+)"$/m);
  assert.equal(input?.[1], NODE_DEFAULT, "ci.yml's node-version default");
  let matched = 0;
  for (const file of files) {
    for (const [, version] of readFileSync(file, "utf8").matchAll(/^\s+node-version: "(\d+)"$/gm)) {
      assert.equal(version, NODE_DEFAULT, `${file} sets up Node ${version}`);
      matched++;
    }
  }
  assert.ok(matched >= 7, `only ${matched} setup-node steps name a version`);
});

test("no workflow uses pull_request_target", () => {
  for (const file of files) {
    assert.doesNotMatch(readFileSync(file, "utf8"), /pull_request_target/, file);
  }
});

test("no run step interpolates inputs, event data or the head branch directly", () => {
  let scanned = 0;
  for (const file of files) {
    const text = readFileSync(file, "utf8");
    const runBlocks = text.match(/run: [|>]?[^\n]*(\n\s{10,}[^\n]*)*/g) ?? [];
    for (const block of runBlocks) {
      scanned++;
      assert.doesNotMatch(
        block,
        /\$\{\{\s*(inputs\.|github\.event\.|github\.head_ref)/,
        `${file}: ${block}`,
      );
    }
  }
  // Same vacuous-pass guard: no run: block found means nothing was checked.
  assert.ok(scanned > 0, "no run: block was scanned across the workflow files");
});

test("nothing calls the auto-merge workflow by local path", () => {
  // A ./ call runs the PR head's version of a workflow that holds write access.
  for (const file of files) {
    assert.doesNotMatch(
      readFileSync(file, "utf8"),
      /uses:\s*\.\/\.github\/workflows\/dependabot-automerge\.yml/,
      file,
    );
  }
});

test("dependabot-automerge.yml sets a per-PR concurrency group that does not cancel in progress", () => {
  const text = readFileSync(".github/workflows/dependabot-automerge.yml", "utf8");
  const match = text.match(/^concurrency:\n((?:^ {2}.*\n?)+)/m);
  assert.ok(match, "no concurrency block found");
  assert.match(match[1], /group:.*github\.event\.pull_request\.number/);
  assert.match(match[1], /cancel-in-progress:\s*false/);
});

// fetch-metadata fails its step on an unverified or non-Dependabot commit, so
// the decision step must still run and turn off auto-merge an earlier run enabled.
test("dependabot-automerge.yml runs the decision even when fetch-metadata fails", () => {
  const text = readFileSync(".github/workflows/dependabot-automerge.yml", "utf8");
  const step = text.match(/- name: Merge when safe\r?\n((?: {8}.*\r?\n?)+)/);
  assert.ok(step, "no Merge when safe step found");
  assert.match(step[1], /^ {8}if: \$\{\{ !cancelled\(\) \}\}$/m);
});

// The event's head, not the live one: it is the commit this run was started for.
test("dependabot-automerge.yml tells the decision which commit the run is for", () => {
  const text = readFileSync(".github/workflows/dependabot-automerge.yml", "utf8");
  const step = text.match(/- name: Merge when safe\r?\n((?: {8}.*\r?\n?)+)/);
  assert.match(step[1], /^ {10}HEAD_SHA: \$\{\{ github\.event\.pull_request\.head\.sha \}\}$/m);
});

// An auto-merge starts no workflow, so identity first reads the squash commit
// on my next push to main. Its co-author must be an address identity allows.
test("the default auto-merge co-author is an address ci.yml allows by default", () => {
  const automerge = readFileSync(".github/workflows/dependabot-automerge.yml", "utf8");
  const ci = readFileSync(".github/workflows/ci.yml", "utf8");
  const coAuthor = automerge.match(/^ {6}co-author:\n(?: {8}.*\n)*? {8}default: (.+)$/m);
  const allowed = ci.match(/^ {6}allowed-emails:\n(?: {8}.*\n)*? {8}default: (.+)$/m);
  assert.ok(coAuthor && allowed, "both defaults found");
  const address = coAuthor[1].match(/<([^>]+)>$/)?.[1];
  assert.ok(address, "the co-author reads Name <address>");
  assert.ok(allowed[1].split(/[\s,]+/).includes(address));
});

// The rest of this file guards what Global Constraints promise for every
// workflow, so a new workflow cannot quietly drop them.
const workflows = readdirSync(".github/workflows").map((f) => join(".github/workflows", f));
const readWorkflow = (file) => readFileSync(file, "utf8");

// The jobs: block as { name, body } pairs; body holds the job's indented lines.
function jobsOf(file) {
  const section = readWorkflow(file).split(/^jobs:\r?\n/m)[1] ?? "";
  const out = [];
  for (const line of section.split(/\r?\n/)) {
    const head = line.match(/^ {2}([a-z][\w-]*):\s*$/);
    if (head) out.push({ name: head[1], body: "" });
    else if (out.length) out.at(-1).body += `${line}\n`;
  }
  return out;
}

test("every workflow grants only contents: read at the top level", () => {
  // The line after `contents: read` must not be another permission.
  for (const file of workflows) {
    assert.match(readWorkflow(file), /^permissions:\r?\n {2}contents: read\r?\n(?! )/m, file);
  }
});

test("every job that runs steps has a 10 or 30 minute timeout; CodeQL's analyze gets 60", () => {
  let checked = 0;
  for (const file of workflows) {
    for (const job of jobsOf(file)) {
      if (!/^ {4}runs-on:/m.test(job.body)) continue;
      checked++;
      // A cold CodeQL analysis of a C# tree can outrun 30 minutes; the spec gives it 60.
      const minutes = file.endsWith("codeql.yml") && job.name === "analyze" ? "60" : "(10|30)";
      assert.match(
        job.body,
        new RegExp(`^ {4}timeout-minutes: ${minutes}$`, "m"),
        `${file}: job ${job.name}`,
      );
    }
  }
  assert.ok(checked > 0, "no job with runs-on was scanned");
});

test("every workflow that runs steps turns telemetry off", () => {
  for (const file of workflows) {
    if (!/^ {4}runs-on:/m.test(readWorkflow(file))) continue;
    for (const name of [
      "DOTNET_CLI_TELEMETRY_OPTOUT",
      "ASTRO_TELEMETRY_DISABLED",
      "WRANGLER_SEND_METRICS",
      "POWERSHELL_TELEMETRY_OPTOUT",
    ]) {
      assert.match(readWorkflow(file), new RegExp(`^\\s+${name}:`, "m"), `${file}: ${name}`);
    }
  }
});

test("every reusable workflow fetches Ward's tools at its own commit", () => {
  let checked = 0;
  for (const file of workflows) {
    if (!/^ {2}workflow_call:/m.test(readWorkflow(file))) continue;
    checked++;
    assert.match(readWorkflow(file), /repository: \$\{\{ job\.workflow_repository \}\}/, file);
    assert.match(readWorkflow(file), /ref: \$\{\{ job\.workflow_sha \}\}/, file);
  }
  assert.equal(checked, 4, "ci.yml, codeql.yml, dependabot-automerge.yml and repo-hygiene.yml");
});

// secrets.NAME, secrets['NAME'] and a reusable call with `secrets: inherit`
// all hand a secret to the job.
const READS_SECRET = /secrets(\.|\[|:\s*inherit)/;

test("the secret detector sees every way a workflow can read a secret", () => {
  for (const text of [
    "token: secrets.WARD_AUDIT_TOKEN",
    "token: secrets['WARD_AUDIT_TOKEN']",
    "    secrets: inherit",
  ]) {
    assert.match(text, READS_SECRET);
  }
  assert.doesNotMatch("# this workflow reads no secrets", READS_SECRET);
});

test("a workflow that reads a secret runs only on a schedule or by hand", () => {
  let checked = 0;
  for (const file of workflows) {
    if (!READS_SECRET.test(readWorkflow(file))) continue;
    checked++;
    const on = readWorkflow(file).match(/^on:\r?\n((?: {2}.*\r?\n?)+)/m)?.[1] ?? "";
    const triggers = [...on.matchAll(/^ {2}([a-z_]+):/gm)].map((m) => m[1]).sort();
    assert.deepEqual(triggers, ["schedule", "workflow_dispatch"], file);
  }
  assert.equal(checked, 1, "repo-audit.yml is the one workflow that reads a secret");
});

test("the canary calls the published @v1 for the good fixtures and the v1 tag's fixture suite for the broken ones", () => {
  const text = readWorkflow(".github/workflows/canary.yml");
  assert.match(text, /^ {4}uses: malinfossum\/ward\/\.github\/workflows\/ci\.yml@v1$/m);
  assert.doesNotMatch(
    text,
    /uses: \.\/\.github\/workflows\//,
    "the canary must test the tag, not this checkout",
  );
  assert.match(text, /node: fixtures\/node-ok/);
  assert.match(text, /dotnet: fixtures\/dotnet-ok/);
  assert.match(text, /^ {10}ref: v1$/m);
  assert.match(text, /npm run test:fixtures/);
  assert.match(text, /node tools\/watchdog\.mjs repo-audit\.yml/);
  const on = text.match(/^on:\r?\n((?: {2}.*\r?\n?)+)/m)?.[1] ?? "";
  for (const trigger of ["schedule", "release", "workflow_dispatch"]) {
    assert.match(on, new RegExp(`^ {2}${trigger}:`, "m"), trigger);
  }
  assert.match(on, /types: \[published\]/);
  // A tag push would hand identity the old tag object as `before`, which the
  // checkout cannot fetch once v1 has moved; a release has no `before`.
  assert.doesNotMatch(on, /pull_request|push:/);
});

// ci.yml's node job runs `npm ci` and caches on <dir>/package-lock.json, so a
// fixture named as a `node:` input without a lock file fails before any check runs.
test("every node fixture a Ward caller names has a package-lock.json", () => {
  let checked = 0;
  for (const file of [".github/workflows/canary.yml", ".github/workflows/ward.yml"]) {
    for (const match of readWorkflow(file).matchAll(/^\s+node: ((?:fixtures|packages)\/\S+)$/gm)) {
      checked++;
      assert.ok(
        existsSync(join(match[1], "package-lock.json")),
        `${file}: ${match[1]} has no lock file`,
      );
    }
  }
  assert.ok(checked > 0, "no fixture node input found");
});

test("the node job keeps the accessibility report whenever a11y is on, even after a failure", () => {
  const node = jobsOf(".github/workflows/ci.yml").find((job) => job.name === "node");
  assert.ok(node, "no node job in ci.yml");
  const upload = node.body.slice(node.body.indexOf("- name: Keep the accessibility report"));
  assert.match(upload, /if: \$\{\{ !cancelled\(\) && inputs\.a11y != 'off' \}\}/);
  assert.match(upload, /uses: actions\/upload-artifact@[0-9a-f]{40} # v\d/);
  assert.match(upload, /name: \$\{\{ steps\.a11y-artifact\.outputs\.name \}\}/);
  assert.match(upload, /\$\{\{ inputs\.node \}\}\/a11y-report\//);
  assert.match(upload, /\$\{\{ inputs\.node \}\}\/a11y-results\//);
  assert.match(upload, /if-no-files-found: ignore/);
  assert.match(upload, /retention-days: 14/);
  assert.match(upload, /continue-on-error: true/);
  // The repo root is "." and a name that ends in a dot does not survive a download on Windows.
  assert.match(node.body, /if \[ "\$NODE_DIR" = "\." \]; then name=root; fi/);
  // The contract step comes first, so the upload sees what it wrote.
  assert.ok(
    node.body.indexOf("npm script contract") < node.body.indexOf("Keep the accessibility report"),
  );
});

test("Ward runs the accessibility package through its own gate in strict", () => {
  const job = jobsOf(".github/workflows/ward.yml").find((item) => item.name === "ward-a11y");
  assert.ok(job, "no ward-a11y job in ward.yml");
  assert.match(job.body, /uses: \.\/\.github\/workflows\/ci\.yml/);
  assert.match(job.body, /node: packages\/a11y/);
  assert.match(job.body, /a11y: strict/);
});

test("the gate fails on a failed or cancelled module and lets a skipped one through", () => {
  const gate = jobsOf(".github/workflows/ci.yml").find((job) => job.name === "gate");
  assert.ok(gate, "no gate job in ci.yml");
  assert.match(gate.body, /needs: \[identity, node, a11y-part, a11y-merge, dotnet, powershell\]/);
  assert.match(gate.body, /if: always\(\)/);
  assert.match(
    gate.body,
    /contains\(needs\.\*\.result, 'failure'\) \|\| contains\(needs\.\*\.result, 'cancelled'\)/,
  );
  assert.doesNotMatch(gate.body, /'skipped'/);
});

test("Ward's own auto-merge job pins a released commit and runs only for Dependabot PRs", () => {
  const job = jobsOf(".github/workflows/ward.yml").find((j) => j.name === "automerge");
  assert.ok(job, "no automerge job in ward.yml");
  assert.match(
    job.body,
    /^ {4}uses: malinfossum\/ward\/\.github\/workflows\/dependabot-automerge\.yml@[0-9a-f]{40} # v\d+\.\d+\.\d+$/m,
  );
  assert.match(
    job.body,
    /^ {4}if: github\.event_name == 'pull_request' && github\.event\.pull_request\.user\.login == 'dependabot\[bot\]'$/m,
  );
  assert.match(job.body, /^ {6}contents: write$/m);
  assert.match(job.body, /^ {6}pull-requests: write$/m);
  // Not asserted: that the template pins the same release. Dependabot bumps
  // ward.yml alone, and that PR must stay green so I can merge it.
});

test("no template carries an em dash", () => {
  for (const file of readdirSync("templates")) {
    const emDash = new RegExp(String.fromCharCode(0x2014));
    assert.doesNotMatch(readFileSync(join("templates", file), "utf8"), emDash, file);
  }
});

const CODEQL = ".github/workflows/codeql.yml";

test("codeql.yml analyzes every language buildless and runs nothing else where it can write", () => {
  const text = readWorkflow(CODEQL);
  const inits = text.split(/^ {6}- /m).filter((step) => /codeql-action\/init@/.test(step));
  assert.ok(inits.length > 0, "no init step found");
  for (const step of inits) assert.match(step, /^ {10}build-mode: none$/m);
  const analyze = jobsOf(CODEQL).find((job) => job.name === "analyze");
  assert.ok(analyze, "no analyze job in codeql.yml");
  assert.doesNotMatch(analyze.body, /^\s*(- )?run:/m);
  assert.doesNotMatch(analyze.body, /autobuild/);
  const steps = [...analyze.body.matchAll(/^ {6}- (\S+):\s*([^@\s]+)/gm)].map(
    (m) => `${m[1]} ${m[2]}`,
  );
  assert.deepEqual(steps, [
    "uses actions/checkout",
    "uses github/codeql-action/init",
    "uses github/codeql-action/analyze",
  ]);
  assert.match(analyze.body, /^ {10}persist-credentials: false$/m);
  assert.match(analyze.body, /^ {10}category: "\/language:\$\{\{ matrix\.language \}\}"$/m);
  // init and analyze must run the same CodeQL; Dependabot bumps them together.
  const pins = [...text.matchAll(/github\/codeql-action\/\w+@([0-9a-f]{40})/g)].map((m) => m[1]);
  assert.equal(pins.length, 2);
  assert.equal(new Set(pins).size, 1, "init and analyze pin different commits");
});

test("codeql.yml holds security-events: write on analyze alone, fed by the languages job", () => {
  const text = readWorkflow(CODEQL);
  assert.match(text, /^ {2}workflow_call:\s*$/m);
  assert.doesNotMatch(text, /^ {4}inputs:/m, "codeql.yml takes no inputs");
  // Comments may name the permission; only YAML lines grant it.
  const code = (yaml) => yaml.replace(/^\s*#.*$/gm, "");
  assert.doesNotMatch(code(text.split(/^jobs:/m)[0]), /security-events/);
  const jobs = jobsOf(CODEQL);
  assert.deepEqual(
    jobs.map((job) => job.name),
    ["languages", "analyze"],
  );
  const [languages, analyze] = jobs;
  assert.doesNotMatch(code(languages.body), /security-events/);
  assert.match(languages.body, /^ {6}languages: \$\{\{ steps\.detect\.outputs\.languages \}\}$/m);
  assert.match(languages.body, /run: node "\$RUNNER_TEMP\/ward\/tools\/codeql-languages\.mjs"/);
  assert.match(
    analyze.body,
    /^ {4}permissions:\n {6}actions: read\n {6}contents: read\n {6}security-events: write\n(?! {6})/m,
  );
  assert.match(analyze.body, /^ {4}needs: languages$/m);
  assert.match(analyze.body, /^ {6}fail-fast: false$/m);
  assert.match(
    analyze.body,
    /^ {8}language: \$\{\{ fromJSON\(needs\.languages\.outputs\.languages\) \}\}$/m,
  );
});

test("only Ward's own ward.yml calls codeql.yml by local path, with what analyze needs", () => {
  for (const file of files) {
    if (file.replaceAll("\\", "/") === ".github/workflows/ward.yml") continue;
    assert.doesNotMatch(
      readFileSync(file, "utf8"),
      /uses:\s*\.\/\.github\/workflows\/codeql\.yml/,
      file,
    );
  }
  const job = jobsOf(".github/workflows/ward.yml").find((j) => j.name === "codeql");
  assert.ok(job, "no codeql job in ward.yml");
  assert.match(job.body, /^ {4}uses: \.\/\.github\/workflows\/codeql\.yml$/m);
  for (const line of ["actions: read", "contents: read", "security-events: write"]) {
    assert.match(job.body, new RegExp(`^ {6}${line}$`, "m"), line);
  }
});

test("a split accessibility run is merged and gated, and leaves no part out", () => {
  const jobs = jobsOf(".github/workflows/ci.yml");
  const part = jobs.find((job) => job.name === "a11y-part");
  const merge = jobs.find((job) => job.name === "a11y-merge");
  assert.ok(part && merge, "ci.yml has no a11y-part or a11y-merge job");
  const split = "inputs.node != '' && inputs.a11y != 'off' && inputs.a11y-parts > 1";
  assert.ok(part.body.includes(`if: ${split}\n`));
  // The merge runs after a part failed too, or a stale entry would hide behind it.
  assert.ok(merge.body.includes(`if: \${{ !cancelled() && ${split} }}\n`));
  assert.match(merge.body, /needs: a11y-part/);
  assert.match(part.body, /fail-fast: false/);
  assert.match(
    part.body,
    /WARD_A11Y_SHARD: \$\{\{ matrix\.part \}\}\/\$\{\{ inputs\.a11y-parts \}\}/,
  );
  const node = jobs.find((job) => job.name === "node");
  assert.match(node.body, /A11Y_RUN: \$\{\{ inputs\.a11y-parts > 1 && 'rest' \|\| 'all' \}\}/);
});

test("the records of a part survive a hidden folder, a re-run and a neighbor's name", () => {
  const jobs = jobsOf(".github/workflows/ci.yml");
  const part = jobs.find((job) => job.name === "a11y-part").body;
  const records = part.slice(part.indexOf("- name: Hand the records to the merge"));
  assert.match(records, /include-hidden-files: true/);
  assert.match(records, /overwrite: true/);
  // In strict a failed upload is red. In warn the merge names the lost part, softly.
  assert.match(records, /continue-on-error: \$\{\{ inputs\.a11y == 'warn' \}\}\n/);
  assert.match(records, /retention-days: 14/);
  // A folder name never holds a dot here, so web.* cannot match web-2.1.
  assert.match(
    records,
    /name: a11y-records-\$\{\{ steps\.folder\.outputs\.name \}\}\.\$\{\{ matrix\.part \}\}/,
  );
  const merge = jobs.find((job) => job.name === "a11y-merge").body;
  assert.match(merge, /pattern: a11y-records-\$\{\{ steps\.folder\.outputs\.name \}\}\.\*/);
  assert.match(merge, /merge-multiple: true/);
  // In warn a failed download leaves no parts, and the merge says that softly.
  const fetch = merge.slice(merge.indexOf("- name: Fetch the records of every part"));
  assert.match(
    fetch.slice(0, fetch.indexOf("- name: Judge")),
    /continue-on-error: \$\{\{ inputs\.a11y == 'warn' \}\}\n/,
  );
});

// The pins in packages/a11y/test/pack.test.ts hold such a bump until I have read
// it. In the minor-and-patch group it would hold every other bump there too.
test("a bump of what builds or ships in the package is not in the group that merges alone", () => {
  const config = readFileSync(".github/dependabot.yml", "utf8");
  const patterns = ["runtime", "compiler"].flatMap((name) => {
    const group = config.match(new RegExp(` {6}${name}:\\r?\\n {8}patterns: (\\[.+\\])`));
    assert.ok(group, `no ${name} group for packages/a11y`);
    return JSON.parse(group[1]);
  });
  const pkg = JSON.parse(readFileSync("packages/a11y/package.json", "utf8"));
  for (const name of [...Object.keys(pkg.dependencies), "typescript"]) {
    assert.ok(
      patterns.some((p) => (p.endsWith("*") ? name.startsWith(p.slice(0, -1)) : p === name)),
      `${name} would hold the minor-and-patch group back`,
    );
  }
});

test("a part and the merge name the records alike, and two folders never share a name", () => {
  const jobs = jobsOf(".github/workflows/ci.yml");
  const naming = ["a11y-part", "a11y-merge"].map((name) => {
    const { body } = jobs.find((job) => job.name === name);
    const from = body.indexOf("- name: Name the artifacts after the folder");
    return body.slice(from, body.indexOf("      - name:", from));
  });
  assert.equal(naming[0], naming[1]);
  assert.match(naming[0], /sha256sum/);
});

test("the list of parts matches the count for every count the contract allows", () => {
  const text = readWorkflow(".github/workflows/ci.yml");
  const table = JSON.parse(text.match(/fromJSON\('(\{"1".+?\})'\)/)[1]);
  for (let count = 1; count <= 8; count++) {
    assert.deepEqual(
      table[count],
      Array.from({ length: count }, (_, index) => index + 1),
    );
  }
  assert.equal(Object.keys(table).length, 8);
});

test("only the stage job of publish-a11y.yml can ask for an identity, and it runs no code of mine", () => {
  const publish = join(".github/workflows", "publish-a11y.yml");
  for (const file of workflows) {
    for (const job of jobsOf(file)) {
      const may = file === publish && job.name === "stage";
      assert.equal(/id-token: write/.test(job.body), may, `${file}: job ${job.name}`);
    }
  }
  const text = readWorkflow(publish);
  assert.match(text, /^on:\r?\n {2}workflow_dispatch:\r?\n\r?\n/m);
  assert.doesNotMatch(text, /^\s+cache: |secrets\./m);
  const stage = jobsOf(publish).find((job) => job.name === "stage").body;
  assert.match(stage, /environment: npm-stage/);
  assert.match(stage, /if: github\.ref == 'refs\/heads\/main'/);
  assert.match(stage, /npm stage publish \.\/tarball\/\*\.tgz --access public --ignore-scripts/);
  assert.doesNotMatch(stage, /actions\/checkout|npm (ci|install|exec|run)|npx/);
  assert.match(stage, /needs: pack\n/);
  // The tarball is made where no test tool and no install script has run.
  const pack = jobsOf(publish).find((job) => job.name === "pack").body;
  assert.match(pack, /needs: contract\n/);
  assert.match(pack, /npm ci --ignore-scripts\n/);
  assert.match(pack, /npm pack --ignore-scripts /);
  assert.doesNotMatch(pack, /node-contract|npm (test|exec)|npx/);
});

// Git for Windows ships the bash to use there; the one on PATH may be WSL's.
const BASH =
  process.platform === "win32"
    ? join(
        spawnSync("git", ["--exec-path"], { encoding: "utf8" }).stdout.trim(),
        "../../../bin/bash.exe",
      )
    : "bash";

// Runs a named step of publish-a11y.yml the way Actions runs `shell: bash`.
function runStep(name, cwd, env = {}, before = "") {
  const text = readWorkflow(join(".github/workflows", "publish-a11y.yml"));
  const step = text.split(/^ {6}- /m).find((part) => part.startsWith(`name: ${name}\n`));
  assert.ok(step, `no step named "${name}"`);
  assert.match(step, /^ {8}shell: bash$/m, "a failing command in a pipe must fail the step");
  const script = step.match(/^ {8}run: \|\n((?: {10}.*\n|\n)+)/m)[1].replace(/^ {10}/gm, "");
  return spawnSync(BASH, ["--noprofile", "--norc", "-eo", "pipefail", "-c", before + script], {
    cwd,
    encoding: "utf8",
    env: { ...process.env, ...env },
  });
}

const tarballDir = (t, files) => {
  const dir = mkdtempSync(join(tmpdir(), "ward-publish-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, "tarball"));
  for (const [name, content] of Object.entries(files)) {
    writeFileSync(join(dir, "tarball", name), content);
  }
  return dir;
};

// npm's own form of a sha512, for the text "packed".
const PACKED = `sha512-${createHash("sha512").update("packed").digest("base64")}`;
const VERIFY = "The tarball is the one the pack job made";

test("the stage job takes the tarball the pack job made", (t) => {
  const dir = tarballDir(t, { "ward-a11y.tgz": "packed" });
  const run = runStep(VERIFY, dir, { INTEGRITY: PACKED });
  assert.equal(run.status, 0, run.stdout + run.stderr);
});

test("the stage job stops on another tarball, a second file, none, or no checksum", (t) => {
  const cases = [
    [{ "ward-a11y.tgz": "swapped" }, PACKED],
    [{ "ward-a11y.tgz": "packed", "z.tgz": "packed" }, PACKED],
    [{}, PACKED],
    [{ "ward-a11y.tgz": "packed" }, ""],
  ];
  for (const [files, integrity] of cases) {
    const run = runStep(VERIFY, tarballDir(t, files), { INTEGRITY: integrity });
    assert.notEqual(run.status, 0, JSON.stringify([files, integrity]));
  }
});

test("the stage job compares before it stages, with the pack job's own output", () => {
  const publish = join(".github/workflows", "publish-a11y.yml");
  const stage = jobsOf(publish).find((job) => job.name === "stage").body;
  assert.match(stage, /^ {10}INTEGRITY: \$\{\{ needs\.pack\.outputs\.integrity \}\}$/m);
  const order = ["actions/download-artifact@", `name: ${VERIFY}`, "npm stage publish"];
  const at = order.map((step) => stage.indexOf(step));
  assert.ok(!at.includes(-1), "a step is missing");
  assert.deepEqual(
    at,
    at.toSorted((a, b) => a - b),
  );
  const pack = jobsOf(publish).find((job) => job.name === "pack").body;
  assert.match(pack, /^ {6}integrity: \$\{\{ steps\.pack\.outputs\.integrity \}\}$/m);
  assert.match(pack, /^ {8}id: pack$/m);
});

test("the pack job hands over one tarball's checksum, and stops on two", (t) => {
  const name = "Pack, and print the checksums to compare on npmjs.com";
  const pack = (files) => {
    const dir = mkdtempSync(join(tmpdir(), "ward-pack-"));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const env = {
      RUNNER_TEMP: dir.replaceAll("\\", "/"),
      GITHUB_OUTPUT: join(dir, "output").replaceAll("\\", "/"),
      GITHUB_STEP_SUMMARY: join(dir, "summary").replaceAll("\\", "/"),
    };
    const npm = files.map((file) => `printf packed > "$RUNNER_TEMP/tarball/${file}"`).join("; ");
    const run = runStep(name, dir, env, `npm() { ${npm}; }\n`);
    return { run, read: (file) => readFileSync(join(dir, file), "utf8") };
  };
  const one = pack(["a.tgz"]);
  assert.equal(one.run.status, 0, one.run.stderr);
  assert.equal(one.read("output"), `integrity=${PACKED}\n`);
  assert.ok(one.read("summary").includes(`- integrity: \`${PACKED}\`\n`));
  assert.match(one.read("summary"), /- shasum: `[0-9a-f]{40}`\n/);
  assert.notEqual(pack(["a.tgz", "b.tgz"]).run.status, 0);
});
