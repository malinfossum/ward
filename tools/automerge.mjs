// Decides whether a Dependabot PR may auto-merge: only Dependabot's own
// commits, patch or minor (or a major of a development dependency), only in an
// ecosystem a green gate covers, nothing bound to the .NET runtime, no
// third-party action, Ward itself only at a release tag, and only where the
// base branch requires Ward's gate. Without a required check, auto-merge would
// merge instantly.
import { execFileSync, spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { DEPENDABOT } from "./identity.mjs";
import { escapeData, oneLine } from "./log.mjs";

export const RUNTIME_BOUND = [
  /^Microsoft\.AspNetCore\./i,
  /^Microsoft\.EntityFrameworkCore/i,
  // The EF Core tool, versioned with EF Core.
  /^dotnet-ef$/i,
  /^Microsoft\.Extensions\./i,
  /^Microsoft\.NET(Core)?\./i,
  /^System\./i,
  /^dotnet-sdk$/i,
  // The image is the runtime, and CI never runs inside it: mcr.microsoft.com/dotnet/aspnet
  // and a registry-less name like dotnet/aspnet both refer to the same container image.
  /(^|\/)dotnet\//i,
];

// Ward's workflows hold write access in every repo that calls them, so the
// caller pins them to a SHA. A bump merges only when every SHA it moves to is
// the commit of a vX.Y.Z tag on Ward's main: a tag ruleset lets only me create
// or move those, so the tag is my review. Anything else named like Ward is a
// look-alike and waits.
export const WARD = /^malinfossum\/ward(\/|$)/i;
const LOOK_ALIKE = /^malinfossum\/ward/i;
export const WARD_REPO = "malinfossum/ward";

const RELEASE_TAG = /^v\d+\.\d+\.\d+$/;
export const isReleaseTag = (name) => RELEASE_TAG.test(name);

// The Ward SHAs a PR diff adds. fetch-metadata cannot give them: a SHA pin
// with a version comment reports the comment, and a SHA-to-SHA bump reads as
// a major.
export function wardTargets(diff) {
  const added = /^\+.*\buses:\s*["']?malinfossum\/ward\/[^@\s"']+@([0-9a-f]{40})\b/gim;
  return [...new Set([...diff.matchAll(added)].map((match) => match[1].toLowerCase()))];
}

// Actions from GitHub's own organizations. Any other action runs inside
// workflows that may hold deploy secrets, so it waits for my review.
export const FIRST_PARTY_ACTIONS = /^(actions|github|dependabot)\//i;

// Refused by ecosystem, whatever the dependency is called.
const RUNTIME_ECOSYSTEMS = new Set(["dotnet_sdk"]);

// The ecosystems a green gate says something about: the node and dotnet
// modules run what these packages do, and a workflow bump runs in its own PR.
// No module installs a Python package or runs a container image, so those wait.
const TESTED_ECOSYSTEMS = new Set(["npm_and_yarn", "nuget", "github_actions"]);

const SAFE = new Set(["version-update:semver-patch", "version-update:semver-minor"]);

export function requiredChecksFrom(rules) {
  return rules
    .filter((rule) => rule.type === "required_status_checks")
    .flatMap((rule) => rule.parameters.required_status_checks.map((check) => check.context));
}

// Rulesets need GitHub Pro on a private repo, so GitHub Free answers 403
// "Upgrade to GitHub Pro" for its branch rules. That is a branch with no
// rules, and the PR is left for review like any other without the required
// check; it is not a failure of this job. Every other refusal still throws.
const NEEDS_PRO = /upgrade to github pro/i;

export function rulesOrNone(readRules) {
  try {
    return readRules();
  } catch (error) {
    if (NEEDS_PRO.test(`${error.stderr ?? ""}\n${error.message}`)) return [];
    throw error;
  }
}

const MAJOR = "version-update:semver-major";
const DEVELOPMENT = "direct:development";

function decideWard(dependencies, wardPins) {
  if (dependencies.some((name) => !WARD.test(name))) {
    return { merge: false, reason: "a Ward bump arrives in its own PR; this one mixes in others" };
  }
  if (wardPins.length === 0) {
    return { merge: false, reason: "a Ward bump with no Ward pin in the diff" };
  }
  for (const pin of wardPins) {
    const short = pin.sha.slice(0, 7);
    if (!pin.release) return { merge: false, reason: `${short} is not a Ward release tag` };
    if (!pin.onMain) {
      return { merge: false, reason: `${pin.release} (${short}) is not on Ward's main` };
    }
  }
  const releases = [...new Set(wardPins.map((pin) => pin.release))];
  return { merge: true, reason: `Ward release ${releases.join(", ")}` };
}

export function decide({
  authors,
  ecosystem,
  updateType,
  dependencyType,
  dependencies,
  requiredChecks,
  requiredCheck,
  wardPins = [],
}) {
  const others = authors.filter((author) => author.toLowerCase() !== DEPENDABOT);
  if (others.length || authors.length === 0) {
    return { merge: false, reason: "the PR has commits by someone other than Dependabot" };
  }
  if (!requiredChecks.includes(requiredCheck)) {
    return { merge: false, reason: `the base branch does not require "${requiredCheck}"` };
  }
  if (!ecosystem || dependencies.length === 0) {
    return { merge: false, reason: "missing Dependabot metadata" };
  }
  const kind = ecosystem.replaceAll("-", "_");
  if (RUNTIME_ECOSYSTEMS.has(kind)) {
    return { merge: false, reason: `runtime-bound: the ${ecosystem} ecosystem` };
  }
  if (!TESTED_ECOSYSTEMS.has(kind)) {
    return { merge: false, reason: `no Ward module tests the ${ecosystem} ecosystem` };
  }
  const lookAlikes = dependencies.filter((name) => LOOK_ALIKE.test(name) && !WARD.test(name));
  if (lookAlikes.length) {
    return { merge: false, reason: `a look-alike of Ward: ${lookAlikes.join(", ")}` };
  }
  // Checked before the update type: fetch-metadata calls every SHA bump a major.
  if (dependencies.some((name) => WARD.test(name))) return decideWard(dependencies, wardPins);
  // fetch-metadata reports the most production-like type among the PR's
  // dependencies, so direct:development means every one of them is.
  const devMajor = updateType === MAJOR && dependencyType === DEVELOPMENT;
  if (!SAFE.has(updateType) && !devMajor) {
    return { merge: false, reason: `${updateType || "an unknown update type"} needs my review` };
  }
  const bound = dependencies.filter((name) => RUNTIME_BOUND.some((pattern) => pattern.test(name)));
  if (bound.length) {
    return { merge: false, reason: `runtime-bound: ${bound.join(", ")}` };
  }
  if (kind === "github_actions") {
    const thirdParty = dependencies.filter((name) => !FIRST_PARTY_ACTIONS.test(name));
    if (thirdParty.length) {
      return { merge: false, reason: `third-party action: ${thirdParty.join(", ")}` };
    }
  }
  const what = devMajor ? "development major" : updateType;
  return { merge: true, reason: `${what} of ${dependencies.join(", ")}` };
}

// The squash commit is Dependabot's, so GitHub credits it to no one else. A
// co-author trailer puts it on my contributions graph too. The body is
// GitHub's default for a squash of these commits plus the trailer, which joins
// Dependabot's Signed-off-by block. GitHub keeps a body set when auto-merge is
// enabled and uses it for the merge later.
const CO_AUTHOR = /^[^<>\r\n]+ <[^\s<>@]+@[^\s<>]+>$/;
const TRAILER = /^[\w-]+: \S/;

export function squashBody(commits, coAuthor) {
  const body = commits
    .map((commit) => (commit.messageBody ?? "").replaceAll("\r\n", "\n").trim())
    .filter(Boolean)
    .join("\n\n");
  const trailer = `Co-authored-by: ${coAuthor}`;
  if (!body) return trailer;
  const last = body
    .split(/\n\s*\n/)
    .at(-1)
    .split("\n");
  return `${body}${last.every((line) => TRAILER.test(line)) ? "\n" : "\n\n"}${trailer}`;
}

// Without a co-author, GitHub writes its default squash body. GitHub refuses
// the call when the PR's head is no longer the commit that was judged.
export function mergeArgs(prUrl, commits, coAuthor, head) {
  const args = ["pr", "merge", "--auto", "--squash", "--match-head-commit", head];
  if (coAuthor) {
    if (!CO_AUTHOR.test(coAuthor)) throw new Error("co-author must read Name <address>");
    args.push("--body", squashBody(commits, coAuthor));
  }
  return [...args, prUrl];
}

// Each Ward SHA the PR moves to, with the release tag that names it and
// whether Ward's main contains it. GitHub's tag list gives each tag's commit,
// annotated tags already peeled.
export function wardPinsOf(prUrl, ghText) {
  const shas = wardTargets(ghText("pr", "diff", prUrl));
  if (shas.length === 0) return [];
  const releases = new Map();
  const tags = `repos/${WARD_REPO}/tags?per_page=100`;
  const pages = JSON.parse(ghText("api", "--paginate", "--slurp", tags));
  for (const tag of pages.flat()) {
    if (isReleaseTag(tag.name) && !releases.has(tag.commit.sha)) {
      releases.set(tag.commit.sha, tag.name);
    }
  }
  return shas.map((sha) => {
    const release = releases.get(sha) ?? null;
    if (!release) return { sha, release, onMain: false };
    // The status alone: the full answer carries commits and file patches, and
    // can pass 1 MiB.
    const compare = `repos/${WARD_REPO}/compare/${sha}...main`;
    const status = ghText("api", compare, "--jq", ".status").trim();
    return { sha, release, onMain: status === "ahead" || status === "identical" };
  });
}

// Past the buffer a read throws ENOBUFS, and Node's default is 1 MiB.
export const readText = (command, args) =>
  execFileSync(command, args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });

// gh.read returns what a call prints and throws when it fails; gh.run says
// whether the call worked. The answer is false when auto-merge should be off
// and could not be turned off.
//
// A push while this runs starts a run of its own, and that run decides about
// the new commit, so finding one is not a failure. Auto-merge still goes off
// first: GitHub doesn't promise the order of queued runs, so this one can have
// canceled the newer run, and nothing would be left to refuse the new commit.
// When the newer run has finished, nothing turns it on again, hence the warning.
export function autoMerge(env, gh, log = console.log) {
  const json = (...args) => JSON.parse(gh.read(...args));
  const view = (fields) => json("pr", "view", env.PR_URL, "--json", fields);

  // Every refusal, failure and moved PR below turns off auto-merge that an
  // earlier run enabled, for example before I pushed a commit of my own onto
  // the PR. It counts as on until GitHub has said it is off.
  let autoMergeOn = true;
  const disableAutoMerge = () => {
    if (!autoMergeOn) return true;
    if (gh.run("pr", "merge", "--disable-auto", env.PR_URL)) return true;
    log(`::error::${escapeData(`Failed to disable auto-merge on ${env.PR_URL}`)}`);
    return false;
  };
  const leaveToNewerRun = (head) => {
    if (!disableAutoMerge()) return false;
    const next = `The PR has moved on to ${head.slice(0, 7)}, and its newer run decides. If that run has finished or was canceled, re-run it.`;
    log(
      autoMergeOn
        ? `::warning::${escapeData(`Auto-merge is off. ${next}`)}`
        : `::notice::${escapeData(next)}`,
    );
    return true;
  };

  try {
    const { headRefOid, commits, autoMergeRequest } = view("headRefOid,commits,autoMergeRequest");
    autoMergeOn = autoMergeRequest != null;
    if (headRefOid !== env.HEAD_SHA) return leaveToNewerRun(headRefOid);
    const rules = rulesOrNone(() => json("api", `repos/${env.REPO}/rules/branches/${env.BRANCH}`));
    const dependencies = (env.DEPENDENCIES ?? "")
      .split(",")
      .map((d) => d.trim())
      .filter(Boolean);
    const wardPins = dependencies.some((name) => WARD.test(name))
      ? wardPinsOf(env.PR_URL, gh.read)
      : [];
    const result = decide({
      authors: commits.flatMap((commit) => commit.authors.map((author) => author.email ?? "")),
      ecosystem: env.ECOSYSTEM ?? "",
      updateType: env.UPDATE_TYPE ?? "",
      dependencyType: env.DEPENDENCY_TYPE ?? "",
      dependencies,
      wardPins,
      requiredChecks: requiredChecksFrom(rules),
      requiredCheck: env.REQUIRED_CHECK,
    });
    if (!result.merge) {
      const off = disableAutoMerge();
      log(`::notice::${escapeData(`Leaving this PR for review: ${result.reason}`)}`);
      return off;
    }
    const coAuthor = (env.CO_AUTHOR ?? "").trim();
    if (!gh.run(...mergeArgs(env.PR_URL, commits, coAuthor, env.HEAD_SHA))) {
      // GitHub can have taken the call although its answer was lost.
      autoMergeOn = true;
      const now = view("headRefOid,autoMergeRequest");
      autoMergeOn = now.autoMergeRequest != null;
      if (now.headRefOid !== env.HEAD_SHA) return leaveToNewerRun(now.headRefOid);
      throw new Error("gh pr merge failed");
    }
    log(oneLine(`Auto-merge enabled: ${result.reason}`));
    return true;
  } catch (error) {
    disableAutoMerge();
    throw error;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const gh = {
    read: (...args) => readText("gh", args),
    run: (...args) => spawnSync("gh", args, { stdio: "inherit" }).status === 0,
  };
  if (!autoMerge(process.env, gh)) process.exitCode = 1;
}
