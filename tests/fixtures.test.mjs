import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { git, scrubbed } from "../tools/git.mjs";
import { BOM } from "../tools/json.mjs";

const ME = "malinfossum.dev@proton.me";

// `npm run test:fixtures` runs under `node --test`, which sets
// NODE_TEST_CONTEXT in this process's environment. A fixture command that
// itself runs `node --test` (node-ok's own test script, run through
// node-contract.mjs) would inherit that variable and see a test run already
// in progress, skip its test files, and exit 0. That would make "node-ok
// passes" vacuous, so it is stripped and a nested `node --test` actually runs.
// A GIT_DIR a hook exported would point identity.mjs at the hook's repo, so
// git's repo-local variables go too.
function fixtureEnv(env) {
  const merged = scrubbed({ ...process.env, ...env });
  delete merged.NODE_TEST_CONTEXT;
  return merged;
}

function run(script, args, { cwd, env = {} } = {}) {
  const result = spawnSync(process.execPath, [resolve("tools", script), ...args], {
    cwd,
    encoding: "utf8",
    env: fixtureEnv(env),
  });
  return { status: result.status, out: result.stdout + result.stderr };
}

const IDENTITY_ENV = {
  ALLOWED: ME,
  BASE: "",
  HEAD: "HEAD",
  PR_AUTHOR: "",
  PR_TITLE: "",
  PR_BODY: "",
  REF: "",
  DEFAULT_BRANCH: "",
};
// A push to the default branch, the only run that vouches for merged-in commits.
const MAIN_PUSH = { REF: "refs/heads/main", DEFAULT_BRANCH: "main" };
const KIM_NOREPLY = "4242+kim-dev@users.noreply.github.com";
const KIM_FORK_PR = {
  PR_AUTHOR: "kim-dev",
  PR_AUTHOR_ID: "4242",
  PR_HEAD_REPO: "kim-dev/repo",
  REPOSITORY: "owner/repo",
};

// A throwaway git repo for the identity CLI, with `build` making its commits.
function identityRepo(build, env) {
  const dir = mkdtempSync(join(tmpdir(), "ward-identity-"));
  try {
    const setup = (args, extraEnv) => {
      const options = extraEnv ? { env: { ...process.env, ...extraEnv } } : {};
      const result = git(dir, args, options);
      assert.equal(result.status, 0, `git ${args.join(" ")}: ${result.stderr}`);
      return result.stdout.trim();
    };
    const as = (email) => ["-c", "user.name=Fixture", "-c", `user.email=${email}`];
    setup(["init", "--quiet", "--initial-branch=main"]);
    const extra = build({ setup, as, dir });
    return run("identity.mjs", [], { cwd: dir, env: { ...IDENTITY_ENV, ...env, ...extra } });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// One commit, run through the identity CLI.
function identity(email, message, env = {}) {
  return identityRepo(({ setup, as }) => {
    setup([...as(email), "commit", "--quiet", "--allow-empty", "-m", message]);
  }, env);
}

// A merge that brings one branch commit onto main, checked the way the push run
// after it sees the range. GitHub makes its merge commits as noreply@github.com.
function identityAfterMerge({
  branchAuthor,
  subject,
  mergeCommitter = "noreply@github.com",
  mergeAuthor = ME,
  push = MAIN_PUSH,
}) {
  return identityRepo(
    ({ setup, as }) => {
      setup([...as(ME), "commit", "--quiet", "--allow-empty", "-m", "Base"]);
      const base = setup(["rev-parse", "HEAD"]);
      setup(["switch", "--quiet", "-c", "fork"]);
      setup([...as(branchAuthor), "commit", "--quiet", "--allow-empty", "-m", "Fix"]);
      setup(["switch", "--quiet", "main"]);
      const merge = [...as(mergeAuthor), "merge", "--quiet", "--no-ff", "-m", subject, "fork"];
      setup(merge, { GIT_COMMITTER_EMAIL: mergeCommitter });
      return { BASE: base };
    },
    { REPOSITORY: "owner/repo", ...push },
  );
}

// A fixture copied out of Ward and run through the node contract, in a git
// repo of its own with the fixture committed, or (repo: false) in no repo.
// Run in place, a fixture that rewrites files would dirty Ward's own tree,
// and the lint check would see any Ward file saved while the lint runs.
// The ceiling keeps git from finding a repo above the temp folder.
function copied(fixture, { repo = true, env: extra = {}, prepare } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "ward-node-"));
  try {
    cpSync(join("fixtures", fixture), dir, { recursive: true });
    prepare?.(dir);
    const env = { ...extra, GIT_CEILING_DIRECTORIES: dirname(dir) };
    if (repo) {
      const setup = (...args) => {
        const result = git(dir, args, { env: fixtureEnv(env) });
        assert.equal(result.status, 0, `git ${args.join(" ")}: ${result.stderr}`);
      };
      setup("init", "--quiet");
      setup("add", ".");
      const author = ["-c", "user.name=Fixture", "-c", `user.email=${ME}`];
      setup(...author, "commit", "--quiet", "-m", "Fixture");
    }
    const result = run("node-contract.mjs", [dir], { env });
    return { ...result, ran: existsSync(join(dir, ".lintcache")) };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("node-ok with a UTF-8 BOM in package.json passes, as npm ci does", () => {
  const { status, out } = copied("node-ok", {
    prepare: (dir) => {
      const manifest = join(dir, "package.json");
      writeFileSync(manifest, BOM + readFileSync(manifest, "utf8"));
    },
  });
  assert.equal(status, 0, out);
});

test("node-lint-fix passes outside a git repo, with a notice that the lint check was skipped", () => {
  const { status, out, ran } = copied("node-lint-fix", { repo: false });
  assert.equal(status, 0, out);
  assert.ok(ran, "the lint ran in the copy");
  assert.match(
    out,
    /::notice::git cannot read a work tree here \(fatal: not a git repository/,
    out,
  );
  assert.equal(
    readFileSync("fixtures/node-lint-fix/src.js", "utf8"),
    'export const greeting = "hi";\n',
    "Ward's own copy stays untouched",
  );
  assert.ok(!existsSync("fixtures/node-lint-fix/.lintcache"));
});

test("identity passes my own commit", () => {
  const { status, out } = identity(ME, "Fix");
  assert.equal(status, 0, out);
});

test("identity passes a fork PR author's own noreply address", () => {
  const { status, out } = identity(KIM_NOREPLY, "Fix", KIM_FORK_PR);
  assert.equal(status, 0, out);
});

test("identity points a fork contributor to the noreply address only for an address problem", () => {
  const address = identity("kim@example.com", "Fix", KIM_FORK_PR);
  assert.equal(address.status, 1, address.out);
  assert.match(address.out, /authored by <k…@example\.com>/, address.out);
  assert.match(address.out, /::notice::.*noreply address/, address.out);
  const attribution = identity(KIM_NOREPLY, "Fix\n\nClaude-Session: abc", KIM_FORK_PR);
  assert.equal(attribution.status, 1, attribution.out);
  assert.doesNotMatch(attribution.out, /::notice::/, attribution.out);
});

test("identity explains a fork PR's commit left on main by a squash or rebase merge", () => {
  const { status, out } = identity(KIM_NOREPLY, "Fix", MAIN_PUSH);
  assert.equal(status, 1, out);
  assert.match(out, /::notice::.*merge commit/, out);
});

test("identity gives the merge commit notice only for a person's noreply address", () => {
  const coauthor = identity(ME, `Fix\n\nCo-authored-by: Kim <${KIM_NOREPLY}>`, MAIN_PUSH);
  assert.equal(coauthor.status, 1, coauthor.out);
  assert.doesNotMatch(coauthor.out, /::notice::/, coauthor.out);
  const agent = identity("198982749+Copilot@users.noreply.github.com", "Fix", MAIN_PUSH);
  assert.equal(agent.status, 1, agent.out);
  assert.doesNotMatch(agent.out, /::notice::/, agent.out);
  const mergeItself = identityAfterMerge({
    branchAuthor: KIM_NOREPLY,
    subject: "Merge pull request #7 from kim-dev/fix/counts",
    mergeAuthor: "1+someone@users.noreply.github.com",
  });
  assert.equal(mergeItself.status, 1, mergeItself.out);
  assert.match(mergeItself.out, /authored by <1…@users\.noreply\.github\.com> \(Merge/);
  assert.doesNotMatch(mergeItself.out, /::notice::/, mergeItself.out);
});

test("identity points a fork contributor to the noreply address only for a real address", () => {
  const { status, out } = identity("77+someone@users.noreply.github.com", "Fix", KIM_FORK_PR);
  assert.equal(status, 1, out);
  assert.doesNotMatch(out, /::notice::/, out);
});

test("identity escapes a commit subject so it can't start a workflow command", () => {
  const { status, out } = identity("kim@example.com", "Fix\r::warning::forged");
  assert.equal(status, 1, out);
  assert.match(out, /\(Fix%0D::warning::forged\)/, out);
  assert.doesNotMatch(out, /\r/, out);
});

test("identity passes a fork's commit under a GitHub merge whose subject is the PR title", () => {
  const subject = "Name the counts for screen readers (#7)";
  const { status, out } = identityAfterMerge({ branchAuthor: KIM_NOREPLY, subject });
  assert.equal(status, 0, out);
});

test("identity passes a fork's commit that a GitHub merge brought onto main", () => {
  const subject = "Merge pull request #7 from kim-dev/fix/counts";
  const { status, out } = identityAfterMerge({ branchAuthor: KIM_NOREPLY, subject });
  assert.equal(status, 0, out);
});

// A pull request into `stack`, a branch cut before a fork's commit was merged
// onto main, from a branch cut after it: base..head holds that merged commit.
// With refFile, the feature branch also commits a file at the ref's own path.
function identityStacked(featureAuthor, { onOrigin = true, refFile = false } = {}) {
  return identityRepo(({ setup, as, dir }) => {
    setup([...as(ME), "commit", "--quiet", "--allow-empty", "-m", "Base"]);
    const base = setup(["rev-parse", "HEAD"]);
    setup(["switch", "--quiet", "-c", "fork"]);
    const other = "77+someone@users.noreply.github.com";
    setup([...as(other), "commit", "--quiet", "--allow-empty", "-m", "Theirs"]);
    setup(["switch", "--quiet", "main"]);
    const merge = [...as(ME), "merge", "--quiet", "--no-ff", "-m", "Merge", "fork"];
    setup(merge, { GIT_COMMITTER_EMAIL: "noreply@github.com" });
    if (onOrigin) setup(["update-ref", "refs/remotes/origin/main", "main"]);
    setup(["switch", "--quiet", "-c", "feature"]);
    if (refFile) {
      mkdirSync(join(dir, "refs", "remotes", "origin"), { recursive: true });
      writeFileSync(join(dir, "refs", "remotes", "origin", "main"), "x\n");
      setup(["add", "."]);
    }
    const commit = [...as(featureAuthor), "commit", "--quiet", "--allow-empty", "-m", "Mine"];
    setup(commit);
    return { BASE: base };
  }, SAME_REPO_PR);
}

// A pull request from a branch in the repo itself, into a branch other than main.
const SAME_REPO_PR = {
  PR_AUTHOR: "malinfossum",
  PR_AUTHOR_ID: "1",
  PR_HEAD_REPO: "owner/repo",
  REPOSITORY: "owner/repo",
  REF: "refs/pull/1/merge",
  DEFAULT_BRANCH: "main",
};

test("identity skips commits the default branch already holds on a stacked pull request", () => {
  const passes = identityStacked(ME);
  assert.equal(passes.status, 0, passes.out);
  assert.match(passes.out, /Every commit is authored/, passes.out);
  const own = identityStacked("kim@example.com");
  assert.equal(own.status, 1, own.out);
  assert.match(own.out, /authored by <k…@example\.com> \(Mine\)/, own.out);
  assert.doesNotMatch(own.out, /\(Theirs\)/, own.out);
});

test("identity reads the default branch as a ref even when the tree holds a file at its path", () => {
  const { status, out } = identityStacked(ME, { refFile: true });
  assert.equal(status, 0, out);
});

test("identity says so when a pull request run has no default branch to stop at", () => {
  const { status, out } = identityStacked(ME, { onOrigin: false });
  assert.equal(status, 1, out);
  assert.match(
    out,
    /::notice::refs\/remotes\/origin\/main wasn't found, so the range wasn't cut/,
    out,
  );
  assert.match(out, /\(Theirs\)/, out);
});

test("identity says so when the default branch leaves a pull request no commits to check", () => {
  const { status, out } = identityRepo(({ setup, as }) => {
    setup([...as(ME), "commit", "--quiet", "--allow-empty", "-m", "Base"]);
    const base = setup(["rev-parse", "HEAD"]);
    setup([...as(ME), "commit", "--quiet", "--allow-empty", "-m", "On main"]);
    setup(["update-ref", "refs/remotes/origin/main", "main"]);
    return { BASE: base };
  }, SAME_REPO_PR);
  assert.equal(status, 0, out);
  assert.match(out, /No commits to check\./, out);
});

test("identity never cuts a push run's range at the default branch", () => {
  const { status, out } = identityRepo(({ setup, as }) => {
    setup([...as("kim@example.com"), "commit", "--quiet", "--allow-empty", "-m", "Pushed"]);
    setup(["update-ref", "refs/remotes/origin/main", "main"]);
    return {};
  }, MAIN_PUSH);
  assert.equal(status, 1, out);
  assert.match(out, /authored by <k…@example\.com> \(Pushed\)/, out);
});

test("node-ok passes the contract", () => {
  const { status, out } = copied("node-ok");
  assert.equal(status, 0, out);
  assert.doesNotMatch(out, /::notice::git cannot read/, out);
  // Guards against NODE_TEST_CONTEXT leaking into the nested `npm test`: if
  // it leaked, node-ok's own `node --test` would skip its files and exit 0
  // without ever running "fixture passes", and this assertion would fail.
  assert.match(out, /fixture passes/, out);
});

test("dotnet-ok passes", () => {
  const { status, out } = run("dotnet-check.mjs", ["fixtures/dotnet-ok"]);
  assert.equal(status, 0, out);
});

test("dotnet-pick passes when given its solution file", () => {
  const { status, out } = run("dotnet-check.mjs", ["fixtures/dotnet-pick/Pick.slnx"]);
  assert.equal(status, 0, out);
});

const EF = { EF_PROJECT: "fixtures/dotnet-ef/src/Fixture.Data" };

test("dotnet-ef passes with a tool manifest and an EF path from the repo root", () => {
  const { status, out } = run("dotnet-check.mjs", ["fixtures/dotnet-ef"], { env: EF });
  assert.equal(status, 0, out);
  assert.match(out, /::group::tool restore/, out);
  assert.match(out, /::group::pending migrations/, out);
});

test("dotnet-ok runs no tool restore when there is no manifest", () => {
  const { out } = run("dotnet-check.mjs", ["fixtures/dotnet-ok"]);
  assert.doesNotMatch(out, /tool restore/, out);
});

test("powershell-ok passes under Pester 5", () => {
  const { status, out } = run("powershell-check.mjs", ["fixtures/powershell-ok"]);
  assert.equal(status, 0, out);
  assert.match(out, /fixture passes/, out);
});

// Every module in ci.yml needs a fixture it rejects: a check that never fails
// is untested. A new module adds its cases here.
const REJECTS = {
  identity: [
    {
      name: "a foreign author with a co-author trailer",
      run: () =>
        identity("someone@example.com", "Fix\n\nCo-authored-by: Someone <someone@example.com>"),
      expect: /authored by <s…@example\.com>[\s\S]*co-author line/,
    },
    {
      name: "a noreply address on a pull request from a branch in the same repo",
      run: () => identity(KIM_NOREPLY, "Fix", { ...KIM_FORK_PR, PR_HEAD_REPO: "owner/repo" }),
      expect: /authored by <4…@users\.noreply\.github\.com>/,
    },
    {
      name: "another account's commit that a GitHub merge brought into a fork PR",
      run: () =>
        identityRepo(
          ({ setup, as }) => {
            setup([...as(ME), "commit", "--quiet", "--allow-empty", "-m", "Base"]);
            const base = setup(["rev-parse", "HEAD"]);
            setup(["switch", "--quiet", "-c", "inner"]);
            const other = "77+someone@users.noreply.github.com";
            setup([...as(other), "commit", "--quiet", "--allow-empty", "-m", "Theirs"]);
            setup(["switch", "--quiet", "main"]);
            const merge = [
              ...as(KIM_NOREPLY),
              "merge",
              "--quiet",
              "--no-ff",
              "-m",
              "Merge",
              "inner",
            ];
            setup(merge, { GIT_COMMITTER_EMAIL: "noreply@github.com" });
            setup([...as(KIM_NOREPLY), "commit", "--quiet", "--allow-empty", "-m", "Fix"]);
            return { BASE: base };
          },
          { ...KIM_FORK_PR, ...MAIN_PUSH },
        ),
      expect: /authored by <7…@users\.noreply\.github\.com> \(Theirs\)/,
    },
    {
      name: "a real address that a GitHub merge brought onto main",
      run: () =>
        identityAfterMerge({
          branchAuthor: "kim@example.com",
          subject: "Merge pull request #7 from kim-dev/fix/counts",
        }),
      expect: /authored by <k…@example\.com> \(Fix\)/,
    },
    {
      name: "a fork's commit that a GitHub merge brought onto a branch other than the default",
      run: () =>
        identityAfterMerge({
          branchAuthor: KIM_NOREPLY,
          subject: "Merge pull request #7 from kim-dev/fix/counts",
          push: { REF: "refs/heads/stack", DEFAULT_BRANCH: "main" },
        }),
      expect: /authored by <4…@users\.noreply\.github\.com> \(Fix\)/,
    },
    {
      name: "a fork's commit under a merge GitHub did not make",
      run: () =>
        identityAfterMerge({
          branchAuthor: KIM_NOREPLY,
          subject: "Merge pull request #7 from kim-dev/fix/counts",
          mergeCommitter: ME,
        }),
      expect: /authored by <4…@users\.noreply\.github\.com> \(Fix\)/,
    },
  ],
  node: [
    {
      name: "node-broken: a missing test script and a failing lint",
      run: () => copied("node-broken"),
      expect: /no "test" script[\s\S]*::error::lint failed/,
    },
    {
      name: "node-ok in strict a11y mode without test:a11y",
      run: () => copied("node-ok", { env: { A11Y: "strict" } }),
      expect: /no "test:a11y" script/,
    },
    {
      name: "node-lint-fix: a lint that passes only because it rewrites a tracked file",
      run: () => copied("node-lint-fix"),
      expect: /::error::npm run lint changed tracked files: src\.js\. A lint that fixes/,
    },
  ],
  "a11y-part": [
    {
      name: "node-ok as one part of a split run without test:a11y",
      run: () => copied("node-ok", { env: { A11Y: "strict", A11Y_RUN: "part" } }),
      expect: /no "test:a11y" script/,
    },
  ],
  // The merge command comes with the package, which node-ok does not have.
  "a11y-merge": [
    {
      name: "node-ok without the package that holds the merge command",
      run: () => copied("node-ok", { env: { A11Y: "strict", A11Y_RUN: "merge" } }),
      expect: /::error::a11y merge failed/,
    },
  ],
  dotnet: [
    {
      name: "dotnet-broken: a warning fails the build",
      run: () => run("dotnet-check.mjs", ["fixtures/dotnet-broken"]),
      expect: /::error::build failed/,
    },
    {
      name: "dotnet-notests: no test project",
      run: () => run("dotnet-check.mjs", ["fixtures/dotnet-notests"]),
      expect: /No test project found/,
    },
    {
      name: "dotnet-ef: a model change without a migration",
      run: () =>
        run("dotnet-check.mjs", ["fixtures/dotnet-ef"], { env: { ...EF, FIXTURE_PENDING: "1" } }),
      expect: /::error::pending migrations failed/,
    },
  ],
  powershell: [
    {
      name: "powershell-broken: a failing test",
      run: () => run("powershell-check.mjs", ["fixtures/powershell-broken"]),
      expect: /::error::Pester failed: 1 of 2 tests/,
    },
    {
      name: "powershell-notests: scripts without a test file",
      run: () => run("powershell-check.mjs", ["fixtures/powershell-notests"]),
      expect: /::error::No Pester tests found/,
    },
  ],
};

for (const [module, cases] of Object.entries(REJECTS)) {
  for (const c of cases) {
    test(`${module} rejects ${c.name}`, () => {
      const { status, out } = c.run();
      assert.equal(status, 1, out);
      assert.match(out, c.expect);
    });
  }
}

test("every module in ci.yml has a fixture it rejects", () => {
  const jobs = readFileSync(".github/workflows/ci.yml", "utf8").split(/^jobs:$/m)[1];
  const modules = [...jobs.matchAll(/^ {2}([a-z][\w-]*):$/gm)]
    .map((m) => m[1])
    .filter((job) => job !== "gate");
  assert.deepEqual(modules.sort(), Object.keys(REJECTS).sort());
  for (const [module, cases] of Object.entries(REJECTS)) {
    assert.ok(cases.length > 0, `${module} has no rejecting case`);
  }
});
