import assert from "node:assert/strict";
import { test } from "node:test";
import {
  autoMerge,
  decide,
  isReleaseTag,
  mergeArgs,
  readText,
  requiredChecksFrom,
  rulesOrNone,
  squashBody,
  wardPinsOf,
  wardTargets,
} from "./automerge.mjs";
import { commitProblems, DEPENDABOT, GITHUB_WEB } from "./identity.mjs";

const ok = {
  authors: [DEPENDABOT],
  ecosystem: "npm_and_yarn",
  updateType: "version-update:semver-patch",
  dependencies: ["vitest"],
  requiredChecks: ["ward / gate"],
  requiredCheck: "ward / gate",
};

test("a patch update merges", () => {
  assert.equal(decide(ok).merge, true);
});

test("a minor update merges", () => {
  assert.equal(decide({ ...ok, updateType: "version-update:semver-minor" }).merge, true);
});

test("a major update waits for me", () => {
  const result = decide({ ...ok, updateType: "version-update:semver-major" });
  assert.equal(result.merge, false);
  assert.match(result.reason, /semver-major/);
});

test("a runtime-bound .NET package waits for me", () => {
  for (const name of [
    "Microsoft.AspNetCore.OpenApi",
    "Microsoft.EntityFrameworkCore.Design",
    "dotnet-ef",
    "Microsoft.Extensions.Hosting",
    "Microsoft.NET.Test.Sdk",
    "Microsoft.NETCore.App.Ref",
    "System.Text.Json",
    "dotnet-sdk",
    "mcr.microsoft.com/dotnet/aspnet",
  ]) {
    const result = decide({ ...ok, dependencies: ["vitest", name] });
    assert.equal(result.merge, false, name);
    assert.match(result.reason, /runtime-bound/);
  }
});

test("a .NET container image without a registry prefix also waits for me", () => {
  for (const name of ["dotnet/aspnet", "dotnet/sdk"]) {
    const result = decide({ ...ok, dependencies: ["vitest", name] });
    assert.equal(result.merge, false, name);
    assert.match(result.reason, /runtime-bound/);
    assert.match(result.reason, new RegExp(name.replace("/", "\\/")));
  }
});

test("an ecosystem no Ward module tests waits for me", () => {
  const bumps = { docker: "library/nginx", docker_compose: "node", pip: "requests", uv: "ruff" };
  for (const [ecosystem, name] of Object.entries(bumps)) {
    const result = decide({ ...ok, ecosystem, dependencies: [name] });
    assert.equal(result.merge, false, ecosystem);
    assert.match(result.reason, new RegExp(`no Ward module tests the ${ecosystem} ecosystem`));
  }
});

test("the ecosystems Ward tests merge, however Dependabot spells them", () => {
  for (const ecosystem of ["npm_and_yarn", "npm-and-yarn", "nuget"]) {
    assert.equal(decide({ ...ok, ecosystem }).merge, true, ecosystem);
  }
});

test("the dotnet-sdk ecosystem waits for me whatever the dependency is called", () => {
  for (const ecosystem of ["dotnet-sdk", "dotnet_sdk"]) {
    const result = decide({ ...ok, ecosystem, dependencies: ["sdk"] });
    assert.equal(result.merge, false, ecosystem);
    assert.match(result.reason, /runtime-bound/);
  }
});

test("an update of GitHub's own actions merges", () => {
  const dependencies = ["actions/checkout", "github/codeql-action", "dependabot/fetch-metadata"];
  assert.equal(decide({ ...ok, ecosystem: "github-actions", dependencies }).merge, true);
});

test("a third-party action waits for me", () => {
  const dependencies = ["actions/checkout", "hadolint/hadolint-action"];
  const result = decide({ ...ok, ecosystem: "github_actions", dependencies });
  assert.equal(result.merge, false);
  assert.match(result.reason, /third-party action: hadolint\/hadolint-action/);
});

const WARD_AUTOMERGE = "malinfossum/ward/.github/workflows/dependabot-automerge.yml";
const WARD_CODEQL = "malinfossum/ward/.github/workflows/codeql.yml";
const RELEASE = "bf47ebacef790cd4847856c10f63b0d3601f1c22";
const MAIN_ONLY = "84a8785a7875f38855a93ad4747133fd9dcd75a6";
const wardBump = {
  ...ok,
  ecosystem: "github_actions",
  // fetch-metadata reads a SHA-to-SHA bump as a major, so Ward ignores it.
  updateType: "version-update:semver-major",
  dependencyType: "direct:production",
  dependencies: [WARD_AUTOMERGE, WARD_CODEQL],
  wardPins: [{ sha: RELEASE, release: "v1.7.1", onMain: true }],
};

test("a Ward bump to a release tag on main merges", () => {
  const result = decide(wardBump);
  assert.equal(result.merge, true);
  assert.match(result.reason, /Ward release v1\.7\.1/);
});

test("a Ward bump to an untagged commit waits for me", () => {
  const result = decide({
    ...wardBump,
    wardPins: [
      { sha: RELEASE, release: "v1.7.1", onMain: true },
      { sha: MAIN_ONLY, release: null, onMain: true },
    ],
  });
  assert.equal(result.merge, false);
  assert.match(result.reason, /84a8785 is not a Ward release/);
});

test("a Ward bump to a release tag that is not on main waits for me", () => {
  const result = decide({
    ...wardBump,
    wardPins: [{ sha: RELEASE, release: "v1.7.1", onMain: false }],
  });
  assert.equal(result.merge, false);
  assert.match(result.reason, /not on Ward's main/);
});

test("a Ward bump with no Ward pin in the diff waits for me", () => {
  const result = decide({ ...wardBump, wardPins: [] });
  assert.equal(result.merge, false);
  assert.match(result.reason, /no Ward pin/);
});

test("a Ward bump still needs the gate and Dependabot's own commits", () => {
  assert.equal(decide({ ...wardBump, requiredChecks: [] }).merge, false);
  assert.equal(decide({ ...wardBump, authors: [DEPENDABOT, "someone@example.com"] }).merge, false);
});

test("a Ward bump mixed with another dependency waits for me", () => {
  const result = decide({ ...wardBump, dependencies: [WARD_CODEQL, "actions/checkout"] });
  assert.equal(result.merge, false);
  assert.match(result.reason, /own PR/);
});

test("isReleaseTag takes vX.Y.Z only", () => {
  for (const name of ["v1.7.1", "v2.0.0", "v10.20.30"])
    assert.equal(isReleaseTag(name), true, name);
  for (const name of ["v1", "v1.7", "1.7.1", "v1.7.1-rc.1", "v1.7.1x", "release"]) {
    assert.equal(isReleaseTag(name), false, name);
  }
});

test("wardTargets reads the Ward SHAs a diff adds, not the ones it removes", () => {
  const diff = [
    "diff --git a/.github/workflows/ward.yml b/.github/workflows/ward.yml",
    `-    uses: ${WARD_CODEQL}@268e66a338df8b4b7f0b929e62243dfda07c8acb # v1.4.0`,
    `+    uses: ${WARD_CODEQL}@${MAIN_ONLY} # v1.4.0`,
    `-    uses: ${WARD_AUTOMERGE}@2e968236b033d738a637386491921ff39d071445 # v1.6.0`,
    `+    uses: ${WARD_AUTOMERGE}@${RELEASE} # v1.7.1`,
    "+    uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1",
    `+      - uses: "${WARD_CODEQL}@${RELEASE}"`,
  ].join("\n");
  assert.deepEqual(wardTargets(diff), [MAIN_ONLY, RELEASE]);
});

// GitHub's compare answer carries commits and file patches, and can pass 1 MiB.
// It was 1.5 MB for v1.12.0.
test("wardPinsOf reads only the status of a compare, however much main has moved", () => {
  const sha = "1f34f3f7681c391c46298a5c519d0e972fea5fd3";
  const comparison = { status: "ahead", files: [{ patch: "x".repeat(1_500_000) }] };
  let compareBytes = 0;
  const ghText = (...args) => {
    const call = args.join(" ");
    if (call.startsWith("pr diff")) {
      return `+    uses: malinfossum/ward/.github/workflows/dependabot-automerge.yml@${sha} # v1.12.0\n`;
    }
    if (call.includes("/tags")) return JSON.stringify([[{ name: "v1.12.0", commit: { sha } }]]);
    assert.ok(call.includes(`/compare/${sha}...main`), call);
    const text = call.endsWith("--jq .status")
      ? `${comparison.status}\n`
      : JSON.stringify(comparison);
    compareBytes = text.length;
    return text;
  };
  assert.deepEqual(wardPinsOf("https://github.com/o/r/pull/1", ghText), [
    { sha, release: "v1.12.0", onMain: true },
  ]);
  assert.ok(compareBytes < 100, `read ${compareBytes} characters of the compare answer`);

  // A bump judged before main moves past the release.
  comparison.status = "identical";
  assert.equal(wardPinsOf("https://github.com/o/r/pull/1", ghText)[0].onMain, true);
  comparison.status = "diverged";
  assert.equal(wardPinsOf("https://github.com/o/r/pull/1", ghText)[0].onMain, false);
});

test("wardPinsOf reports a SHA with no release tag without comparing it", () => {
  const sha = "0123456789abcdef0123456789abcdef01234567";
  const ghText = (...args) => {
    if (args[1] === "diff")
      return `+    uses: malinfossum/ward/.github/workflows/codeql.yml@${sha}\n`;
    assert.ok(args.at(-1).includes("/tags"), args.join(" "));
    return "[[]]";
  };
  assert.deepEqual(wardPinsOf("https://github.com/o/r/pull/1", ghText), [
    { sha, release: null, onMain: false },
  ]);
});

test("readText takes an answer larger than Node's 1 MiB default", () => {
  const size = 2 * 1024 * 1024;
  const print = `process.stdout.write("x".repeat(${size}))`;
  assert.equal(readText(process.execPath, ["-e", print]).length, size);
});

test("a look-alike of Ward never auto-merges", () => {
  const result = decide({
    ...ok,
    ecosystem: "github_actions",
    dependencies: ["malinfossum/ward-tools"],
  });
  assert.equal(result.merge, false);
  assert.match(result.reason, /look-alike of Ward/);
});

test("a major of a development dependency merges", () => {
  const result = decide({
    ...ok,
    updateType: "version-update:semver-major",
    dependencyType: "direct:development",
    dependencies: ["jsdom"],
  });
  assert.equal(result.merge, true);
  assert.match(result.reason, /development/);
});

test("a major of a production or indirect dependency waits for me", () => {
  for (const dependencyType of ["direct:production", "indirect", "", undefined]) {
    const result = decide({
      ...ok,
      updateType: "version-update:semver-major",
      dependencyType,
      dependencies: ["react"],
    });
    assert.equal(result.merge, false, String(dependencyType));
    assert.match(result.reason, /semver-major/);
  }
});

test("a development major of a runtime-bound .NET package still waits for me", () => {
  const result = decide({
    ...ok,
    ecosystem: "nuget",
    updateType: "version-update:semver-major",
    dependencyType: "direct:development",
    dependencies: ["Microsoft.EntityFrameworkCore.Design"],
  });
  assert.equal(result.merge, false);
  assert.match(result.reason, /runtime-bound/);
});

test("a development major of a third-party action still waits for me", () => {
  const result = decide({
    ...ok,
    ecosystem: "github_actions",
    updateType: "version-update:semver-major",
    dependencyType: "direct:development",
    dependencies: ["hadolint/hadolint-action"],
  });
  assert.equal(result.merge, false);
  assert.match(result.reason, /third-party action/);
});

test("a PR with a commit by someone else never auto-merges", () => {
  const result = decide({ ...ok, authors: [DEPENDABOT, "malinfossum.dev@proton.me"] });
  assert.equal(result.merge, false);
  assert.match(result.reason, /someone other than Dependabot/);
});

test("a repo without the required check never auto-merges", () => {
  const result = decide({ ...ok, requiredChecks: [] });
  assert.equal(result.merge, false);
  assert.match(result.reason, /does not require "ward \/ gate"/);
});

test("a missing ecosystem never auto-merges", () => {
  const result = decide({ ...ok, ecosystem: "", dependencies: ["hadolint/hadolint-action"] });
  assert.equal(result.merge, false);
  assert.match(result.reason, /missing Dependabot metadata/);
});

test("missing dependencies never auto-merges", () => {
  const result = decide({ ...ok, ecosystem: "nuget", dependencies: [] });
  assert.equal(result.merge, false);
  assert.match(result.reason, /missing Dependabot metadata/);
});

test("no authors at all never auto-merges", () => {
  const result = decide({ ...ok, authors: [] });
  assert.equal(result.merge, false);
  assert.match(result.reason, /someone other than Dependabot/);
});

test("requiredChecksFrom reads status-check rules", () => {
  const rules = [
    { type: "deletion" },
    {
      type: "required_status_checks",
      parameters: { required_status_checks: [{ context: "ward / gate" }, { context: "fixtures" }] },
    },
  ];
  assert.deepEqual(requiredChecksFrom(rules), ["ward / gate", "fixtures"]);
});

test("rulesOrNone: no rules where GitHub Free refuses them on a private repo", () => {
  const refused = Object.assign(
    new Error("Command failed: gh api repos/me/private/rules/branches/main"),
    {
      stderr:
        "gh: Upgrade to GitHub Pro or make this repository public to enable this feature. (HTTP 403)\n",
    },
  );
  assert.deepEqual(
    rulesOrNone(() => {
      throw refused;
    }),
    [],
  );
  assert.deepEqual(decide({ ...ok, requiredChecks: requiredChecksFrom([]) }).merge, false);
});

test("rulesOrNone: any other failure still throws", () => {
  const down = Object.assign(
    new Error("Command failed: gh api repos/me/repo/rules/branches/main"),
    {
      stderr: "gh: Server Error (HTTP 502)\n",
    },
  );
  assert.throws(
    () =>
      rulesOrNone(() => {
        throw down;
      }),
    /Command failed/,
  );
  assert.deepEqual(
    rulesOrNone(() => [{ type: "deletion" }]),
    [{ type: "deletion" }],
  );
});

const ME = "Malin Fossum <malinfossum.dev@proton.me>";
const URL = "https://github.com/me/repo/pull/7";
const HEAD = "1111111111111111111111111111111111111111";
const NEWER = "2222222222222222222222222222222222222222";
const dependabotBody = [
  "Bumps [vitest](https://github.com/vitest-dev/vitest) from 4.0.1 to 4.0.2.",
  "",
  "---",
  "updated-dependencies:",
  "- dependency-name: vitest",
  "...",
  "",
  "Signed-off-by: dependabot[bot] <support@github.com>",
].join("\n");

test("the merge call carries my co-author trailer in the squash body", () => {
  const args = mergeArgs(URL, [{ messageBody: dependabotBody }], ME, HEAD);
  assert.deepEqual(args.slice(0, 4), ["pr", "merge", "--auto", "--squash"]);
  assert.equal(args.at(-1), URL);
  const body = args[args.indexOf("--body") + 1];
  assert.match(body, /\nCo-authored-by: Malin Fossum <malinfossum\.dev@proton\.me>$/);
  assert.ok(!args.includes("--subject"), "the squash title stays GitHub's default");
});

test("the squash body keeps Dependabot's message and joins its trailer block", () => {
  assert.equal(
    squashBody([{ messageBody: dependabotBody }], ME),
    `${dependabotBody}\nCo-authored-by: ${ME}`,
  );
});

test("the trailer gets its own paragraph after prose", () => {
  const body = squashBody([{ messageBody: "Bumps x.\r\n" }], ME);
  assert.equal(body, `Bumps x.\n\nCo-authored-by: ${ME}`);
});

test("an empty commit body leaves only the trailer", () => {
  assert.equal(squashBody([{ messageBody: "" }, {}], ME), `Co-authored-by: ${ME}`);
});

test("no co-author leaves GitHub's default squash body", () => {
  const args = mergeArgs(URL, [{ messageBody: dependabotBody }], "", HEAD);
  assert.deepEqual(args, ["pr", "merge", "--auto", "--squash", "--match-head-commit", HEAD, URL]);
});

test("a co-author that is not Name <address> is refused", () => {
  const bad = ["malinfossum.dev@proton.me", "Malin <nope>", "Malin <a@b>\nCo-authored-by: X <x@y>"];
  for (const value of bad) {
    assert.throws(() => mergeArgs(URL, [], value, HEAD), /Name <address>/, value);
  }
});

test("Ward's identity check accepts the auto-merged squash commit", () => {
  const squash = {
    sha: "abc1234",
    author: DEPENDABOT,
    committer: GITHUB_WEB,
    subject: "Bump vitest from 4.0.1 to 4.0.2",
    body: squashBody([{ messageBody: dependabotBody }], ME),
  };
  const policy = { allowed: ["malinfossum.dev@proton.me"], allowHumanCoauthors: false };
  assert.deepEqual(commitProblems(squash, policy), []);
});

// What GitHub answers during one run. heads holds the PR's head at each read,
// the last one repeated; an Error instead of a head is a read that failed.
// lands is a merge call GitHub took although gh reported a failure.
function fakeGh({
  heads = [HEAD],
  on = false,
  author = DEPENDABOT,
  merges = true,
  lands = false,
  disables = true,
}) {
  const calls = [];
  let reads = 0;
  return {
    calls,
    read(...args) {
      if (args[0] === "api") return JSON.stringify(GATE);
      assert.deepEqual(args.slice(0, 3), ["pr", "view", URL]);
      const head = heads[Math.min(reads++, heads.length - 1)];
      if (head instanceof Error) throw head;
      return JSON.stringify({
        headRefOid: head,
        commits: [{ authors: [{ email: author }], messageBody: dependabotBody }],
        autoMergeRequest: on ? { mergeMethod: "SQUASH" } : null,
      });
    },
    run(...args) {
      const disable = args.includes("--disable-auto");
      calls.push(disable ? "disable" : "merge");
      if (!disable) assert.equal(args[args.indexOf("--match-head-commit") + 1], HEAD);
      if (!disable && lands) on = true;
      return disable ? disables : merges;
    },
  };
}

const GATE = [
  {
    type: "required_status_checks",
    parameters: { required_status_checks: [{ context: "ward / gate" }] },
  },
];
const EVENT = {
  ECOSYSTEM: "npm_and_yarn",
  UPDATE_TYPE: "version-update:semver-patch",
  DEPENDENCY_TYPE: "direct:production",
  DEPENDENCIES: "vitest",
  REQUIRED_CHECK: "ward / gate",
  CO_AUTHOR: ME,
  REPO: "me/repo",
  BRANCH: "main",
  PR_URL: URL,
  HEAD_SHA: HEAD,
};

function runAutoMerge(answers) {
  const gh = fakeGh(answers);
  const lines = [];
  const ok = autoMerge(EVENT, gh, (line) => lines.push(line));
  return { ok, calls: gh.calls, log: lines.join("\n") };
}

test("a safe bump turns auto-merge on for the commit that was judged", () => {
  const { ok, calls, log } = runAutoMerge({});
  assert.equal(ok, true);
  assert.deepEqual(calls, ["merge"]);
  assert.match(log, /^Auto-merge enabled: /);
});

// The newer run can have been canceled by this one, so nothing stays armed for it.
test("a push before the run read the PR turns auto-merge off for the newer run to decide", () => {
  for (const on of [true, false]) {
    const { ok, calls, log } = runAutoMerge({ heads: [NEWER], on });
    assert.equal(ok, true);
    assert.deepEqual(calls, on ? ["disable"] : []);
    // Turned off after the newer run finished, nothing turns it on again, so I have to see it.
    assert.match(log, on ? /^::warning::Auto-merge is off.*2222222/ : /^::notice::.*2222222/);
    assert.match(log, /newer run decides.*re-run it/);
  }
});

test("a moved PR whose auto-merge cannot be turned off fails the job", () => {
  const { ok, log } = runAutoMerge({ heads: [NEWER], on: true, disables: false });
  assert.equal(ok, false);
  assert.match(log, /::error::Failed to disable auto-merge/);
});

test("a push between the decision and the merge call is no failure", () => {
  const { ok, calls, log } = runAutoMerge({ heads: [HEAD, NEWER], on: true, merges: false });
  assert.equal(ok, true);
  assert.deepEqual(calls, ["merge", "disable"]);
  assert.match(log, /^::warning::.*newer run/);
});

test("a merge call that fails on the judged commit turns auto-merge off and fails", () => {
  const gh = fakeGh({ on: true, merges: false });
  assert.throws(() => autoMerge(EVENT, gh, () => {}), /gh pr merge failed/);
  assert.deepEqual(gh.calls, ["merge", "disable"]);
});

test("a merge call GitHub took although it reported a failure is turned off again", () => {
  const gh = fakeGh({ merges: false, lands: true });
  assert.throws(() => autoMerge(EVENT, gh, () => {}), /gh pr merge failed/);
  assert.deepEqual(gh.calls, ["merge", "disable"]);
  const moved = runAutoMerge({ heads: [HEAD, NEWER], merges: false, lands: true });
  assert.deepEqual(moved.calls, ["merge", "disable"]);
  // With no answer after the call, it counts as on.
  const unread = fakeGh({ heads: [HEAD, new Error("HTTP 502")], merges: false });
  assert.throws(() => autoMerge(EVENT, unread, () => {}), /HTTP 502/);
  assert.deepEqual(unread.calls, ["merge", "disable"]);
});

test("a merge call that fails with no answer about the head still turns auto-merge off", () => {
  const gh = fakeGh({ heads: [HEAD, new Error("HTTP 502")], on: true, merges: false });
  assert.throws(() => autoMerge(EVENT, gh, () => {}), /HTTP 502/);
  assert.deepEqual(gh.calls, ["merge", "disable"]);
});

test("auto-merge counts as on until GitHub has said it is off", () => {
  const gh = fakeGh({ heads: [new Error("HTTP 502")] });
  assert.throws(() => autoMerge(EVENT, gh, () => {}), /HTTP 502/);
  assert.deepEqual(gh.calls, ["disable"]);
});

test("a refusal turns off auto-merge an earlier run enabled, and only then", () => {
  const author = "someone@example.com";
  const on = runAutoMerge({ author, on: true });
  assert.equal(on.ok, true);
  assert.deepEqual(on.calls, ["disable"]);
  assert.match(on.log, /^::notice::Leaving this PR for review: /);
  assert.deepEqual(runAutoMerge({ author }).calls, []);
});

test("an ecosystem or a dependency name cannot break out of the refusal notice", () => {
  const forged = [
    { ECOSYSTEM: "pip%0A::error::forged" },
    { ECOSYSTEM: "nuget", DEPENDENCIES: "Microsoft.AspNetCore.X%0A::error::forged" },
    { ECOSYSTEM: "github_actions", DEPENDENCIES: "someone/action%0A::error::forged" },
  ];
  for (const event of forged) {
    const lines = [];
    autoMerge({ ...EVENT, ...event }, fakeGh({}), (line) => lines.push(line));
    assert.match(lines.join("\n"), /^::notice::.*%250A::error::forged/);
  }
});

test("a refusal that cannot turn auto-merge off fails the job", () => {
  const { ok, log } = runAutoMerge({ author: "someone@example.com", on: true, disables: false });
  assert.equal(ok, false);
  assert.match(log, /::error::Failed to disable auto-merge/);
});
